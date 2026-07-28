"""감정 체크인 — 위미의 하루 핵심 루프.

흐름 (docs/아이템정의서_토닥.md §4, 안전_교정_키워드사전_설계.md §5):
    입력 → 규칙 프리패스(안전) → 분기
      crisis_l3 → 고정 안전 응답(핫라인) — LLM 미경유, 대화 중단
      crisis_l2 → 고정 부드러운 안내      — LLM 미경유(MVP 안전측)
      correction → LLM (교정 시드 ON)
      normal     → LLM (공감만)
    → 암호화 저장 → 맥락 갱신(말투·요약·수위) → {펫응답, 펫상태, 안전정보}
"""
import json
import sqlite3

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.auth.deps import get_current_user, get_db
from app import account, acorns, decor, memory as memory_mod, photos
from app.api.chat import _chat_turns
from app.care import followup_for
from app.context import persona as persona_mod
from app.context import state as ctx
from app import aftercare
from app.config import settings
from app.crypto import vault
from app.emotions import EMOTIONS, coords_for, pet_state_for
from app.llm import ollama_client
from app.prompt.assemble import build_messages
from app.safety.classify import classify, route
from app.safety.frequency import record_l2_repeat
from app.safety.responses import crisis_response_for
from app.safety.review import shadow_review

router = APIRouter(prefix="/checkin", tags=["checkin"])


class CheckinRequest(BaseModel):
    emotion: str = Field(description="격자에서 선택한 감정")
    intensity: int = Field(default=3, ge=1, le=5)
    context_tag: str | None = Field(default=None, max_length=20)
    free_text: str | None = Field(default=None, max_length=500)


class CheckinResponse(BaseModel):
    checkin_id: int
    route: str                    # normal | correction | crisis_l2 | crisis_l3
    pet_reply: str
    pet_state: dict
    safety: dict | None = None            # 위기 시 핫라인 등
    followup_question: str | None = None  # A1 — 감정별 근거 기반 후속 질문
    suggest_breathing: bool = False       # A2 — 함께 숨쉬기 제안 (긴장 4+)
    suggest_mission: bool = False         # BA 브리지 — 가라앉은 날, 초소형 미션 초대
    suggest_worry: bool = False           # ② 걱정 주머니 제안 (반추 감지 + 비위기, 플래그 뒤)
    earned_decor: dict | None = None      # 해자 A — 하루 첫 체크인이 남긴 기억 오브젝트


@router.post("", response_model=CheckinResponse)
async def create_checkin(
    body: CheckinRequest,
    background: BackgroundTasks,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    emotion = body.emotion if body.emotion in EMOTIONS else "그냥그럼"
    pet_name = user["pet_name"] or "토리"

    # ① 규칙 프리패스 — 위기 판정은 LLM에 맡기지 않는다
    signal = classify(body.free_text or "")
    decision = route(signal)

    # ② 분기 (맥락은 요청당 1회만 로드)
    context = ctx.load_context(db, user["id"])
    safety_payload = crisis_response_for(decision, pet_name)
    if safety_payload:
        pet_reply = safety_payload["message"]
    else:
        messages = build_messages(
            pet_name=pet_name,
            nickname=user["nickname"] or "너",
            speech_style=user["speech_style"] or "반말",
            persona=persona_mod.render_profile(
                context["profile"], user["speech_style"] or "반말"
            ),
            emotion=emotion,
            intensity=body.intensity,
            context_tag=body.context_tag,
            free_text=body.free_text,
            summary=context["summary"],
            signal=signal,
            correction_level=context["level"],
            recent_turns=_chat_turns(db, user["id"], 3),  # 통합 기억 — 체크인·후속·채팅 한 흐름
            birthday=account.is_birthday_today(user),
            gender=user["gender"] if "gender" in user.keys() else "none",
            memory=memory_mod.memory_block(db, user["id"], body.free_text),
        )
        pet_reply = await ollama_client.chat(
            messages,
            pet_name,
            allow_suggestion=bool(
                body.free_text and ollama_client.ASK_FOR_ADVICE.search(body.free_text)
            ),
            expect_banmal=(user["speech_style"] or "반말") == "반말",
        )

    # ③ 저장 (민감 텍스트는 암호화) — 위기 로그 포함 (설계 §6: 로그·팔로업)
    valence, arousal = coords_for(emotion)
    cur = db.execute(
        "INSERT INTO checkins (user_id, emotion, valence, arousal, intensity,"
        " context_tag, free_text_enc, signals, route, pet_reply_enc, entered_chat)"
        " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (
            user["id"], emotion, valence, arousal, body.intensity,
            body.context_tag,
            vault.encrypt(body.free_text),
            json.dumps({
                "route": decision,
                "crisis_level": signal.crisis_level,
                "self_criticism": signal.self_criticism,
                "distortions": signal.distortions,
                "flags": signal.flags,
            }, ensure_ascii=False),
            decision,
            vault.encrypt(pet_reply),
            0,
        ),
    )
    checkin_id = cur.lastrowid

    # 통합 대화 스트림에도 기록 — 다음 체크인·채팅·후속대화가 이 교환을 기억한다
    # (위기 턴은 route로 저장되어 _chat_turns가 컨텍스트 재주입에서 걸러냄)
    db.execute(
        "INSERT INTO messages (user_id, role, content_enc, signals, route)"
        " VALUES (?, 'user', ?, ?, ?)",
        (
            user["id"],
            vault.encrypt(body.free_text or f"(마음 날씨: {emotion}, 강도 {body.intensity}/5)"),
            json.dumps({"kind": "checkin", "route": decision}, ensure_ascii=False),
            decision,
        ),
    )
    db.execute(
        "INSERT INTO messages (user_id, role, content_enc, route) VALUES (?, 'pet', ?, ?)",
        (user["id"], vault.encrypt(pet_reply), decision),
    )

    # 돌봄 도토리 +1 (일 상한 내)
    acorns.award(db, user["id"], "checkin")

    # 기억 오브젝트 (해자 A) — 하루 첫 체크인이 숲에 남기는 표식 (위기 제외)
    today_count = db.execute(
        "SELECT COUNT(*) AS c FROM checkins WHERE user_id = ?"
        " AND date(created_at) = date('now', 'localtime')",
        (user["id"],),
    ).fetchone()["c"]
    earned_decor = None
    if not signal.is_crisis and today_count == 1:
        earned_decor = decor.earned_for_checkin(
            db, user["id"], emotion, valence, body.intensity
        )

    # ④ 맥락 갱신 — 말투 학습(스타일만) + 요약 + 교정수위 (①에서 로드한 context 재사용)
    profile = context["profile"]
    if body.free_text and not signal.is_crisis:
        profile = persona_mod.update_profile(profile, body.free_text)
        ctx.record_learnings(db, user["id"], profile)
    new_count = context["count"] + 1
    ctx.save_context(db, user["id"], profile, ctx.build_summary(db, user["id"]), new_count)
    db.commit()

    # 신호 2층 — L2 반복·빈도 마킹 (내부 전용, 사용자 노출 없음)
    if decision == "crisis_l2":
        if record_l2_repeat(db, user["id"], "checkin", checkin_id):
            db.commit()

    # 감지 계측(해자 B) — 자유텍스트가 있을 때만, 응답 후 백그라운드로 미탐 검토
    if body.free_text:
        background.add_task(
            shadow_review, user["id"], "checkin", checkin_id,
            decision, signal.self_criticism, signal.crisis_level, body.free_text,
        )

    care = (
        followup_for(checkin_id, emotion, body.intensity)
        if not signal.is_crisis
        else {"question": None, "suggest_breathing": False, "suggest_mission": False}
    )
    return CheckinResponse(
        checkin_id=checkin_id,
        route=decision,
        pet_reply=pet_reply,
        pet_state=pet_state_for(emotion, body.intensity),
        safety=safety_payload,
        followup_question=care["question"],
        suggest_breathing=care["suggest_breathing"],
        suggest_mission=care.get("suggest_mission", False),
        # 위기 14일 창에선 제안 억제 (L2 포함 — 감사 억제와 동일 논리)
        suggest_worry=(
            settings.FEATURE_WORRY_POCKET and not signal.is_crisis
            and bool(body.free_text) and signal.self_criticism
            and not aftercare.crisis_since(
                db, user["id"],
                db.execute("SELECT datetime('now','localtime','-14 days') AS d").fetchone()["d"],
            )
        ),
        earned_decor=earned_decor,
    )


class FollowupRequest(BaseModel):
    checkin_id: int
    text: str = Field(min_length=1, max_length=500)


@router.post("/followup")
async def checkin_followup(
    body: FollowupRequest,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """A1 미니 대화 — 후속 질문에 대한 답을 받아 짧게 마무리.

    핵심: 여기서 나오는 자유발화가 교정 엔진의 주 발동 지점이다 (프로토콜 §3).
    답변은 안전 프리패스 통과, 긍정 감정의 답은 '좋은 순간 주머니'에 저장.
    """
    checkin = db.execute(
        "SELECT * FROM checkins WHERE id = ? AND user_id = ?",
        (body.checkin_id, user["id"]),
    ).fetchone()
    if checkin is None:
        raise HTTPException(404, "기록을 찾을 수 없어요")

    pet_name = user["pet_name"] or "토리"
    signal = classify(body.text)
    decision = route(signal)
    emotion = checkin["emotion"]
    quadrant = EMOTIONS.get(emotion, EMOTIONS["그냥그럼"])[0]

    safety_payload = crisis_response_for(decision, pet_name)
    if safety_payload:
        reply = safety_payload["message"]
    else:
        care = followup_for(body.checkin_id, emotion, checkin["intensity"] or 3)
        context = ctx.load_context(db, user["id"])
        messages = build_messages(
            pet_name=pet_name,
            nickname=user["nickname"] or "너",
            speech_style=user["speech_style"] or "반말",
            persona=persona_mod.render_profile(
                context["profile"], user["speech_style"] or "반말"
            ),
            emotion=emotion,
            intensity=checkin["intensity"] or 3,
            context_tag=checkin["context_tag"],
            free_text=body.text,
            summary=context["summary"],
            signal=signal,
            correction_level=context["level"],
            recent_turns=_chat_turns(db, user["id"], 3),
            birthday=account.is_birthday_today(user),
            gender=user["gender"] if "gender" in user.keys() else "none",
            long_input=len(body.text.strip()) >= 80,
            extra_context=(
                "[마음 날씨 후속 대화]\n"
                f"- 사용자가 오늘 마음 날씨를 '{emotion}'(이)라고 알려줬고, 네가 이렇게 물었어: \"{care['question']}\"\n"
                "- 그 질문에서 이어지는 대화야. 친구처럼 자연스럽게 받아줘.\n"
                "- 사용자가 '없어', '몰라', '그냥'이라고 하면 그 답을 그대로 존중해 —"
                " 같은 질문을 다시 묻거나 좋은 점을 찾아보라고 하지 마."
                " '그래, 그런 날도 있지' 하고 그냥 곁에 있어줘.\n"
                "- 축원으로 끝내지 마('~하길 바라' 금지). 친구가 톡 보내듯 끝내.\n"
                "- 흐름이 자연스러우면 짧게 되물어도 좋아."
            ),
        )
        long_input = len(body.text.strip()) >= 80
        reply = await ollama_client.chat(
            messages,
            pet_name,
            allow_suggestion=False,
            expect_banmal=(user["speech_style"] or "반말") == "반말",
            long_reply=long_input,
        )

    # 대화 스트림(messages)에 저장 — 채팅 히스토리에서도 이어져 보임
    db.execute(
        "INSERT INTO messages (user_id, role, content_enc, signals, route)"
        " VALUES (?, 'user', ?, ?, ?)",
        (
            user["id"],
            vault.encrypt(body.text),
            json.dumps(
                {"route": decision, "crisis_level": signal.crisis_level,
                 "self_criticism": signal.self_criticism,
                 "distortions": signal.distortions, "kind": "checkin_followup"},
                ensure_ascii=False,
            ),
            decision,
        ),
    )
    db.execute(
        "INSERT INTO messages (user_id, role, content_enc, route) VALUES (?, 'pet', ?, ?)",
        (user["id"], vault.encrypt(reply), decision),
    )

    # 긍정 감정의 답 = 좋은 순간 → 주머니에 저장 (음미의 자원화, 프로토콜 ④)
    good_moment_id = None
    if quadrant.startswith("positive") and not signal.is_crisis:
        cur = db.execute(
            "INSERT INTO good_moments (user_id, text_enc, emotion) VALUES (?, ?, ?)",
            (user["id"], vault.encrypt(body.text), emotion),
        )
        good_moment_id = cur.lastrowid

    # 말투 학습 (위기 제외)
    if not signal.is_crisis:
        context = ctx.load_context(db, user["id"])
        profile = persona_mod.update_profile(context["profile"], body.text)
        ctx.record_learnings(db, user["id"], profile)
        ctx.save_context(db, user["id"], profile, context["summary"], context["count"])

    # 돌봄 도토리 +1 — 체크인당 첫 후속 답변만 (일 상한 내)
    reason = f"followup:{body.checkin_id}"
    already = db.execute(
        "SELECT 1 FROM acorn_log WHERE user_id = ? AND reason = ?",
        (user["id"], reason),
    ).fetchone()
    if not already and not signal.is_crisis:
        acorns.award(db, user["id"], reason)
    db.commit()

    # good_moment_id — 앱이 "이 순간을 숲에 걸어둘래?"를 제안할 수 있게 (P2 폴라로이드)
    return {
        "reply": reply, "route": decision, "safety": safety_payload,
        "good_moment_id": good_moment_id,
    }


@router.post("/{checkin_id}/photo")
async def attach_photo(
    checkin_id: int,
    file: UploadFile,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """체크인에 사진 붙이기 (P2 #5) — 선택 기능, 강요 없음.

    EXIF(위치정보) 제거 후 암호화 저장. 무료 플랜은 월 장수 제한(저장 공간의
    차이일 뿐 케어 질은 가르지 않는다 — 수익화 가드레일).
    """
    checkin = db.execute(
        "SELECT id, photo_id FROM checkins WHERE id = ? AND user_id = ?",
        (checkin_id, user["id"]),
    ).fetchone()
    if checkin is None:
        raise HTTPException(404, "기록을 찾을 수 없어요")
    if checkin["photo_id"] is None and not photos.can_upload(db, user):
        raise HTTPException(
            403, f"이번 달 사진은 {photos.FREE_MONTHLY_PHOTOS}장까지 담을 수 있어요"
        )

    raw = await file.read(photos.MAX_UPLOAD_BYTES + 1)
    try:
        photo_id = photos.process_and_save(user["id"], raw)
    except ValueError as e:
        raise HTTPException(400, str(e))

    photos.delete(user["id"], checkin["photo_id"])  # 교체 시 이전 파일 정리
    db.execute(
        "UPDATE checkins SET photo_id = ? WHERE id = ?", (photo_id, checkin_id)
    )
    db.commit()
    return {"photo_id": photo_id}


@router.get("/photo/{photo_id}")
def get_photo(
    photo_id: str,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """사진 조회 — 본인 것만, 매 요청 복호화 (평문 캐시 없음)."""
    owned = db.execute(
        "SELECT 1 FROM checkins WHERE photo_id = ? AND user_id = ?",
        (photo_id, user["id"]),
    ).fetchone()
    data = photos.load(user["id"], photo_id) if owned else None
    if data is None:
        raise HTTPException(404, "사진을 찾을 수 없어요")
    return Response(
        content=data,
        media_type="image/jpeg",
        headers={"Cache-Control": "private, max-age=3600"},
    )


@router.get("/history")
def history(
    limit: int = 14,
    days: int | None = None,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """감정 추이용 최근 기록 (복호화된 본문 포함 — 본인만).

    days 지정 시 해당 기간(오늘부터 N일 전까지)으로 필터링.
    """
    query = (
        "SELECT id, created_at, emotion, valence, arousal, intensity, context_tag,"
        " free_text_enc, pet_reply_enc, photo_id, route FROM checkins WHERE user_id = ?"
    )
    params: list = [user["id"]]
    if days is not None:
        query += " AND created_at >= datetime('now', 'localtime', ?)"
        params.append(f"-{min(days, 365)} days")
    query += " ORDER BY id DESC LIMIT ?"
    params.append(min(limit, 500))
    rows = db.execute(query, params).fetchall()
    return [
        {
            "id": r["id"],
            "created_at": r["created_at"],
            "emotion": r["emotion"],
            "quadrant": EMOTIONS.get(r["emotion"], EMOTIONS["그냥그럼"])[0],
            "valence": r["valence"],
            "arousal": r["arousal"],
            "intensity": r["intensity"],
            "context_tag": r["context_tag"],
            "free_text": vault.decrypt(r["free_text_enc"]),
            "pet_reply": vault.decrypt(r["pet_reply_enc"]),
            "photo_id": r["photo_id"],
            # 걸기 버튼 노출용 — route 원값 대신 boolean (부정 라벨 프론트 유출 방지)
            "can_pin": not (r["route"] or "").startswith("crisis"),
        }
        for r in rows
    ]
