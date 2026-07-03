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

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.auth.deps import get_current_user, get_db
from app.context import persona as persona_mod
from app.context import state as ctx
from app.crypto import vault
from app.emotions import EMOTIONS, coords_for, pet_state_for
from app.llm import ollama_client
from app.prompt.assemble import build_messages
from app.safety.classify import classify, route
from app.safety.responses import crisis_l2_response, crisis_l3_response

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
    safety: dict | None = None    # 위기 시 핫라인 등


@router.post("", response_model=CheckinResponse)
async def create_checkin(
    body: CheckinRequest,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    emotion = body.emotion if body.emotion in EMOTIONS else "그냥그럼"
    pet_name = user["pet_name"] or "토리"

    # ① 규칙 프리패스 — 위기 판정은 LLM에 맡기지 않는다
    signal = classify(body.free_text or "")
    decision = route(signal)

    # ② 분기
    safety_payload = None
    if decision == "crisis_l3":
        safety_payload = crisis_l3_response(pet_name)
        pet_reply = safety_payload["message"]
    elif decision == "crisis_l2":
        safety_payload = crisis_l2_response(pet_name)
        pet_reply = safety_payload["message"]
    else:
        context = ctx.load_context(db, user["id"])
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
            recent_turns=ctx.recent_turns(db, user["id"], n=3),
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
        " context_tag, free_text_enc, signals, pet_reply_enc, entered_chat)"
        " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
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
            vault.encrypt(pet_reply),
            0,
        ),
    )
    checkin_id = cur.lastrowid

    # ④ 맥락 갱신 — 말투 학습(스타일만) + 요약 + 교정수위
    context = ctx.load_context(db, user["id"])
    profile = context["profile"]
    if body.free_text and not signal.is_crisis:
        profile = persona_mod.update_profile(profile, body.free_text)
    new_count = context["count"] + 1
    ctx.save_context(db, user["id"], profile, ctx.build_summary(db, user["id"]), new_count)
    db.commit()

    return CheckinResponse(
        checkin_id=checkin_id,
        route=decision,
        pet_reply=pet_reply,
        pet_state=pet_state_for(emotion, body.intensity),
        safety=safety_payload,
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
        " free_text_enc, pet_reply_enc FROM checkins WHERE user_id = ?"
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
            "valence": r["valence"],
            "arousal": r["arousal"],
            "intensity": r["intensity"],
            "context_tag": r["context_tag"],
            "free_text": vault.decrypt(r["free_text_enc"]),
            "pet_reply": vault.decrypt(r["pet_reply_enc"]),
        }
        for r in rows
    ]
