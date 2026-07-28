"""펫과의 자유 대화 (멀티턴) + 홈 화면용 펫 상태.

설계 근거: docs/아이템정의서_토닥.md §4 (핵심 루프 = 체크인 + 대화형)
- 매 사용자 턴마다 안전 프리패스 (위기는 채팅에서도 동일하게 라우팅)
- 최근 대화 N턴 + 사용자 맥락(말투·요약·오늘감정)을 주입
- 모든 대화 내용은 암호화 저장
"""
import datetime as _dt
import json
import sqlite3

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app import account, acorns, aftercare, anniversary, decor, memory as memory_mod, needs
from app.auth.deps import get_current_user, get_db
from app.db.database import get_conn
from app.context import persona as persona_mod
from app.context import state as ctx
from app.config import settings
from app.crypto import vault
from app.emotions import pet_state_for
import asyncio

from app.llm import ollama_client
from app.prompt.assemble import build_messages
from app.safety.classify import classify, route
from app.safety.frequency import record_l2_repeat
from app.safety.responses import crisis_response_for
from app.safety.review import shadow_review

router = APIRouter(tags=["chat"])

# 프롬프트에 넣는 최근 대화 수 — 기억 M1에서 4→8 (M0 실측: 프리필 여유 있음.
# KV 프리픽스 캐시 덕에 히스토리는 재사용되어 체감 증가는 첫 턴뿐)
_HISTORY_TURNS = 8

# fire-and-forget 백그라운드 태스크 참조 보관 (GC로 중간에 취소되는 것 방지)
_bg_tasks: set[asyncio.Task] = set()


def _schedule_bg(coro) -> None:
    task = asyncio.create_task(coro)
    _bg_tasks.add(task)
    task.add_done_callback(_bg_tasks.discard)


class ChatRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)


class ChatResponse(BaseModel):
    reply: str
    route: str
    safety: dict | None = None


def _latest_emotion(db: sqlite3.Connection, user_id: int) -> tuple[str, int]:
    row = db.execute(
        "SELECT emotion, intensity FROM checkins"
        " WHERE user_id = ? ORDER BY id DESC LIMIT 1",
        (user_id,),
    ).fetchone()
    return (row["emotion"], row["intensity"] or 3) if row else ("그냥그럼", 3)


def _chat_turns(db: sqlite3.Connection, user_id: int, n: int) -> list[dict]:
    """최근 대화 N턴 — ⚠️ 위기(crisis) 턴은 user·pet 쌍째로 제외 (안전 불변식:
    위기 원문·핫라인 고정문구를 LLM 컨텍스트로 재주입하지 않는다)."""
    rows = db.execute(
        "SELECT role, content_enc, route FROM messages"
        " WHERE user_id = ?"
        " AND COALESCE(route, '') NOT LIKE 'crisis%'"
        " ORDER BY id DESC LIMIT ?",
        (user_id, n * 2),
    ).fetchall()
    turns: list[dict] = []
    for r in reversed(rows):
        content = vault.decrypt(r["content_enc"])
        if r["role"] == "user":
            turns.append({"user_text": content})
        elif turns and "pet_reply" not in turns[-1]:
            turns[-1]["pet_reply"] = content
        else:
            turns.append({"pet_reply": content})
    return turns


@router.post("/chat", response_model=ChatResponse)
async def chat(
    body: ChatRequest,
    background: BackgroundTasks,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    pet_name = user["pet_name"] or "토리"
    signal = classify(body.text)
    decision = route(signal)

    context = None
    safety_payload = crisis_response_for(decision, pet_name)
    if safety_payload:
        reply = safety_payload["message"]
    else:
        context = ctx.load_context(db, user["id"])
        emotion, intensity = _latest_emotion(db, user["id"])
        long_input = len(body.text.strip()) >= 80  # 긴 고민 — 성의 있는 길이로
        messages = build_messages(
            pet_name=pet_name,
            nickname=user["nickname"] or "너",
            speech_style=user["speech_style"] or "반말",
            persona=persona_mod.render_profile(
                context["profile"], user["speech_style"] or "반말"
            ),
            emotion=emotion,
            intensity=intensity,
            context_tag=None,
            free_text=body.text,
            summary=context["summary"],
            signal=signal,
            correction_level=context["level"],
            recent_turns=_chat_turns(db, user["id"], _HISTORY_TURNS),
            mode="chat",
            long_input=long_input,
            birthday=account.is_birthday_today(user),
            gender=user["gender"] if "gender" in user.keys() else "none",
            memory=memory_mod.memory_block(db, user["id"], body.text),
        )
        reply = await ollama_client.chat(
            messages,
            pet_name,
            allow_suggestion=bool(ollama_client.ASK_FOR_ADVICE.search(body.text)),
            expect_banmal=(user["speech_style"] or "반말") == "반말",
            long_reply=long_input,
        )

    msg_id = _persist_turn(db, user, body.text, reply, signal, decision, context)
    # 신호 2층 — L2 반복·빈도 마킹 (내부 전용, 사용자 노출 없음)
    if decision == "crisis_l2":
        if record_l2_repeat(db, user["id"], "message", msg_id):
            db.commit()
    # 감지 계측(해자 B) — 응답 후 백그라운드로 미탐 후보 검토 (사용자 지연 0)
    background.add_task(
        shadow_review, user["id"], "message", msg_id,
        decision, signal.self_criticism, signal.crisis_level, body.text,
    )
    return ChatResponse(reply=reply, route=decision, safety=safety_payload)


def _persist_turn(db, user, text, reply, signal, decision, context=None) -> int:
    """대화 한 쌍 저장(암호화) + 말투 학습 + 커밋 — /chat과 /chat/stream 공용.

    반환: 사용자 턴 message 행 id (감지 계측의 ref_id).
    """
    cur = db.execute(
        "INSERT INTO messages (user_id, role, content_enc, signals, route)"
        " VALUES (?, 'user', ?, ?, ?)",
        (
            user["id"],
            vault.encrypt(text),
            json.dumps(
                {"route": decision, "crisis_level": signal.crisis_level,
                 "self_criticism": signal.self_criticism, "distortions": signal.distortions},
                ensure_ascii=False,
            ),
            decision,
        ),
    )
    user_msg_id = cur.lastrowid
    db.execute(
        "INSERT INTO messages (user_id, role, content_enc, route) VALUES (?, 'pet', ?, ?)",
        (user["id"], vault.encrypt(reply), decision),
    )
    # 말투 학습 (위기 턴 제외 — 스타일만, context는 로드된 경우 재사용)
    if not signal.is_crisis:
        context = context or ctx.load_context(db, user["id"])
        profile = persona_mod.update_profile(context["profile"], text)
        ctx.record_learnings(db, user["id"], profile)
        ctx.save_context(
            db, user["id"], profile, context["summary"], context["count"]
        )
    db.commit()
    return user_msg_id


def _sse(payload: dict) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


@router.post("/chat/stream")
async def chat_stream(
    body: ChatRequest,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """문장 단위 SSE 스트리밍 채팅 — 첫 문장부터 표시해 체감 지연 최소화.

    이벤트: {"delta": 문장} ×N → {"done": true, "reply", "route", "safety"}.
    (구 빌드 호환을 위해 기존 /chat은 그대로 유지)
    저장은 스트림 종료 후 새 커넥션으로 — 요청 커넥션 수명에 안 기댐.
    """
    pet_name = user["pet_name"] or "토리"
    signal = classify(body.text)
    decision = route(signal)
    safety_payload = crisis_response_for(decision, pet_name)
    sse_headers = {"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}

    if safety_payload:
        async def crisis_gen():
            reply = safety_payload["message"]
            yield _sse({"delta": reply})
            conn = get_conn()
            try:
                msg_id = _persist_turn(conn, user, body.text, reply, signal, decision)
                if decision == "crisis_l2":
                    if record_l2_repeat(conn, user["id"], "message", msg_id):
                        conn.commit()
            finally:
                conn.close()
            yield _sse({"done": True, "reply": reply, "route": decision,
                        "safety": safety_payload})
        return StreamingResponse(
            crisis_gen(), media_type="text/event-stream", headers=sse_headers
        )

    context = ctx.load_context(db, user["id"])
    emotion, intensity = _latest_emotion(db, user["id"])
    long_input = len(body.text.strip()) >= 80
    messages = build_messages(
        pet_name=pet_name,
        nickname=user["nickname"] or "너",
        speech_style=user["speech_style"] or "반말",
        persona=persona_mod.render_profile(
            context["profile"], user["speech_style"] or "반말"
        ),
        emotion=emotion,
        intensity=intensity,
        context_tag=None,
        free_text=body.text,
        summary=context["summary"],
        signal=signal,
        correction_level=context["level"],
        recent_turns=_chat_turns(db, user["id"], _HISTORY_TURNS),
        mode="chat",
        long_input=long_input,
        birthday=account.is_birthday_today(user),
        gender=user["gender"] if "gender" in user.keys() else "none",
        memory=memory_mod.memory_block(db, user["id"], body.text),
    )

    async def gen():
        parts: list[str] = []
        async for sentence in ollama_client.chat_stream(
            messages,
            pet_name,
            allow_suggestion=bool(ollama_client.ASK_FOR_ADVICE.search(body.text)),
            expect_banmal=(user["speech_style"] or "반말") == "반말",
            long_reply=long_input,
        ):
            parts.append(sentence)
            yield _sse({"delta": sentence})
        reply = " ".join(parts)
        conn = get_conn()
        try:
            msg_id = _persist_turn(conn, user, body.text, reply, signal, decision, context)
        finally:
            conn.close()
        yield _sse({"done": True, "reply": reply, "route": decision, "safety": None})
        # 감지 계측(해자 B) — 스트림 종료 후 fire-and-forget (사용자 지연 0)
        _schedule_bg(
            shadow_review(user["id"], "message", msg_id,
                          decision, signal.self_criticism, signal.crisis_level, body.text)
        )

    return StreamingResponse(gen(), media_type="text/event-stream", headers=sse_headers)


@router.get("/chat/history")
def chat_history(
    limit: int = 30,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    rows = db.execute(
        "SELECT id, role, content_enc, created_at FROM messages"
        " WHERE user_id = ? ORDER BY id DESC LIMIT ?",
        (user["id"], min(limit, 200)),
    ).fetchall()
    return [
        {
            "id": r["id"],
            "role": r["role"],
            "content": vault.decrypt(r["content_enc"]),
            "created_at": r["created_at"],
        }
        for r in reversed(rows)
    ]


# ── 저녁 감사 한 줄 (웰니스보강 ③, 케어 검수 2026-07-15 반영) ─────────────
# 근거: 프로토콜 ④ 음미 (g=0.19 — 긍정정서 증진·참여 기능으로만, 효과 주장 금지).
# 규칙: 저녁(18~23시)·오늘 체크인 있음·오늘 좋은 순간 없음·최근 14일 위기 없음(G4)·
# 오늘 부정 강도 4+ 없음·주 3회 상한·'없어' 다음날 쿨다운·같은 날 재발동 금지.
# '없어' 횟수·연속 기록은 어떤 표면에도 노출 금지 (리포트 포함).
GRATITUDE_INVITE = "오늘 하루 중에, 작게라도 좋았던 순간 하나만 나한테 들려줄래?"
GRATITUDE_SAVED = "오 좋다, 그 순간. 내가 잘 보관해 둘게."
GRATITUDE_SKIPPED = "응, 그런 날도 있지. 솔직하게 말해줘서 좋아."


def _is_evening() -> bool:
    return 18 <= _dt.datetime.now().hour <= 23


def _gratitude_eligible(db: sqlite3.Connection, uid: int) -> bool:
    if not _is_evening():
        return False
    # 오늘 체크인 있음 (재료 있는 날만) + 부정 강도 4+ 억제 (그날은 A1이 케어 담당)
    today_rows = db.execute(
        "SELECT valence, intensity FROM checkins WHERE user_id = ?"
        " AND date(created_at) = date('now', 'localtime')",
        (uid,),
    ).fetchall()
    if not today_rows:
        return False
    if any(r["valence"] is not None and r["valence"] < 0 and (r["intensity"] or 3) >= 4
           for r in today_rows):
        return False
    # 오늘 이미 저장된 좋은 순간이 있으면 중복 초대 안 함
    if db.execute(
        "SELECT 1 FROM good_moments WHERE user_id = ?"
        " AND date(created_at) = date('now', 'localtime') LIMIT 1", (uid,)
    ).fetchone():
        return False
    # 최근 14일 위기 억제 — G4 (창 길이는 전문가 검수 패키지에 상정)
    for table in ("checkins", "messages"):
        if db.execute(
            f"SELECT 1 FROM {table} WHERE user_id = ? AND route LIKE 'crisis%'"
            " AND created_at >= datetime('now', 'localtime', '-14 days') LIMIT 1", (uid,)
        ).fetchone():
            return False
    # 같은 날 재발동 금지 (오늘 이미 초대함 — '없어'도 소진)
    if db.execute(
        "SELECT 1 FROM gratitude_log WHERE user_id = ? AND action = 'shown'"
        " AND date(created_at) = date('now', 'localtime') LIMIT 1", (uid,)
    ).fetchone():
        return False
    # '없어' 다음날 쿨다운 — 바로 다음날 다시 물으면 존중이 무효가 된다
    if db.execute(
        "SELECT 1 FROM gratitude_log WHERE user_id = ? AND action = 'skipped'"
        " AND date(created_at) >= date('now', 'localtime', '-1 day') LIMIT 1", (uid,)
    ).fetchone():
        return False
    # 주간 상한 3회 (매일은 '저녁 숙제'가 된다)
    weekly = db.execute(
        "SELECT COUNT(*) AS c FROM gratitude_log WHERE user_id = ? AND action = 'shown'"
        " AND created_at >= datetime('now', 'localtime', '-7 days')", (uid,)
    ).fetchone()["c"]
    return weekly < 3


def _gratitude_invite_and_mark(db: sqlite3.Connection, uid: int) -> str | None:
    """오늘의 초대 — 자격이 되면 초대 문구를 주고 'shown'으로 소진 처리."""
    if not _gratitude_eligible(db, uid):
        return None
    db.execute("INSERT INTO gratitude_log (user_id, action) VALUES (?, 'shown')", (uid,))
    db.commit()
    return GRATITUDE_INVITE


class GratitudeRequest(BaseModel):
    text: str = Field(min_length=1, max_length=300)


@router.post("/gratitude")
def gratitude_save(
    body: GratitudeRequest,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    db.execute(
        "INSERT INTO good_moments (user_id, text_enc) VALUES (?, ?)",
        (user["id"], vault.encrypt(body.text.strip())),
    )
    db.execute(
        "INSERT INTO gratitude_log (user_id, action) VALUES (?, 'saved')", (user["id"],)
    )
    db.commit()
    return {"reply": GRATITUDE_SAVED}


@router.post("/gratitude/skip")
def gratitude_skip(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    db.execute(
        "INSERT INTO gratitude_log (user_id, action) VALUES (?, 'skipped')", (user["id"],)
    )
    db.commit()
    return {"reply": GRATITUDE_SKIPPED}


@router.get("/pet")
def pet_home(
    background_tasks: BackgroundTasks,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """홈 화면 — 펫의 현재 상태 (마지막 체크인 기반 거울)."""
    row = db.execute(
        "SELECT emotion, intensity, created_at FROM checkins"
        " WHERE user_id = ? ORDER BY id DESC LIMIT 1",
        (user["id"],),
    ).fetchone()
    context = db.execute(
        "SELECT checkin_count, correction_level FROM user_context WHERE user_id = ?",
        (user["id"],),
    ).fetchone()
    today = db.execute(
        "SELECT COUNT(*) AS c FROM checkins WHERE user_id = ?"
        " AND date(created_at) = date('now', 'localtime')",
        (user["id"],),
    ).fetchone()

    emotion = row["emotion"] if row else None
    intensity = (row["intensity"] or 3) if row else 3

    # 살아있는 숲 (해자 A) — 힘든 시기를 지나 올라오는 '회복 궤적'을 숲에 비춘다.
    # 희망 편향: 부정→긍정 전환일 때만 켠다 (가라앉음은 오늘 mood 레이어가 이미 표현).
    vals = [
        r["v"] for r in db.execute(
            "SELECT valence AS v FROM checkins WHERE user_id = ? ORDER BY id DESC LIMIT 5",
            (user["id"],),
        ).fetchall()
    ]
    forest_arc = None
    if len(vals) >= 3 and vals[0] > 0:
        earlier = vals[1:]
        if sum(earlier) / len(earlier) < 0:  # 직전 흐름은 무거웠는데 지금 올라옴
            forest_arc = "recovering"

    # 성장 (Wave 3) — grew는 마지막으로 본 단계보다 올라갔을 때
    growth = acorns.growth_info(db, user["id"])
    grew = growth["stage"] > (user["last_seen_stage"] or 0)
    care_stats = None
    if grew:
        done = db.execute(
            "SELECT COUNT(*) AS c FROM missions WHERE user_id = ? AND status = 'done'",
            (user["id"],),
        ).fetchone()["c"]
        care_stats = {
            "checkins": context["checkin_count"] if context else 0,
            "missions": done,
        }

    # 생일 스페셜 (P1) — 당일 첫 방문에 케이크 지급(연 1회), 발화는 앱이 처리
    is_birthday = False
    birthday_gift = None
    bd = user["birth_date"] if "birth_date" in user.keys() else None
    if bd:
        import datetime as _dt
        today_d = _dt.date.today()
        b = _dt.date.fromisoformat(bd)
        is_birthday = (b.month, b.day) == (today_d.month, today_d.day)
        if is_birthday:
            birthday_gift = decor.earn_birthday_cake(db, user["id"], bd)

    # 함께한 날 기념 (P2) — 마일스톤 당일 첫 방문에 1회, 고정문구(LLM 미경유)
    anniv = anniversary.check_today(db, user)

    # 필요 표출 (하루 1개 고정) — 투영 돌봄 층2
    need = needs.today_need(db, user["id"])
    db.commit()

    # 동화 아침 도착 — 도착분이 아직 안 써졌으면 백그라운드로 미리 쓴다
    from app.api import tale as tale_mod
    background_tasks.add_task(tale_mod.ensure_arrival, user["id"])

    # 오늘의 개인화 혼잣말 (없으면 백그라운드 생성 예약)
    murmur_row = db.execute(
        "SELECT items FROM murmurs WHERE user_id = ?"
        " AND murmur_date = date('now', 'localtime')",
        (user["id"],),
    ).fetchone()
    day_murmurs = json.loads(murmur_row["items"]) if murmur_row else []
    # 간식 먹은 날의 기억 혼잣말 — 고정 문자열(LLM 미경유), 안 먹은 날엔 침묵 (G3)
    fed_today = db.execute(
        "SELECT 1 FROM acorn_log WHERE user_id = ? AND reason = 'feed'"
        " AND date(created_at) = date('now', 'localtime') LIMIT 1",
        (user["id"],),
    ).fetchone()
    if fed_today:
        today_str = db.execute("SELECT date('now', 'localtime') AS d").fetchone()["d"]
        day_murmurs = day_murmurs + [acorns.treat_murmur(user["id"], today_str)]
    if not murmur_row and (context["checkin_count"] if context else 0) > 0:
        background_tasks.add_task(
            _generate_murmurs, user["id"], user["pet_name"] or "토리"
        )

    # 장기 기억 — 추출 안 된 최근 날들을 백그라운드로 처리 (사용자 지연 0)
    background_tasks.add_task(memory_mod.extract_pending, user["id"])

    # 위기 후 팔로업(①)·걱정 주머니(②) — 플래그 뒤 (전문가 검수 후 활성화).
    # 발화 우선순위: 팔로업 > 걱정 꺼내기 > 감사 (세션당 펫 주도 표면 1개)
    crisis_followup = (
        aftercare.followup_invite_and_mark(db, user["id"])
        if settings.FEATURE_CRISIS_FOLLOWUP else None
    )
    worry = (
        aftercare.worry_state(db, user["id"])
        if settings.FEATURE_WORRY_POCKET and not crisis_followup else None
    )

    # 배움의 순간 — 아직 안 보여준 것 하나
    learning = db.execute(
        "SELECT id, item FROM learnings WHERE user_id = ? AND seen = 0"
        " ORDER BY id LIMIT 1",
        (user["id"],),
    ).fetchone()

    # 감사 초대 (기존 우선순위: 팔로업 > 걱정 > 감사)
    gratitude = (
        None if crisis_followup or worry
        else _gratitude_invite_and_mark(db, user["id"])
    )

    # 기억 기반 선제 질문("어제 발표 어떻게 됐어?") — 플래그 OFF 기본.
    # 케어 게이트는 pending_open_loop 안에서 전부 검사. 펫 주도 표면은 세션당 1개 원칙.
    memory_question = None
    if (settings.FEATURE_MEMORY_PROACTIVE
            and not crisis_followup and not worry and not gratitude):
        loop = memory_mod.pending_open_loop(db, user["id"])
        if loop:
            memory_mod.mark_loop_asked(db, loop["episode_id"])
            db.commit()
            # 결과 '보고' 압박을 빼는 문구 (케어 검수 ② — 최종 문구는 전문가 검수)
            memory_question = {
                "question": (
                    f"그러고 보니 {loop['text']}, 그거 어떻게 됐어?"
                    " 말하기 귀찮으면 패스해도 돼ㅎㅎ"
                ),
                "day": loop["day"],
            }

    return {
        "pet_name": user["pet_name"] or "토리",
        "pet_species": user["pet_species"],
        "pet_costume": user["pet_costume"],
        "speech_style": user["speech_style"] or "반말",
        "nickname": user["nickname"],
        "emotion": emotion,
        "pet_state": pet_state_for(emotion or "그냥그럼", intensity),
        "last_checkin_at": row["created_at"] if row else None,
        "checked_in_today": (today["c"] or 0) > 0,
        "checkin_count": context["checkin_count"] if context else 0,
        "growth": {**growth, "grew": grew, "care_stats": care_stats},
        "new_learning": {"id": learning["id"], "item": learning["item"]} if learning else None,
        "need": need,
        "murmurs": day_murmurs,
        "crisis_followup": crisis_followup,
        "worry": worry,
        "gratitude_invite": gratitude,
        "memory_question": memory_question,  # 플래그 OFF 동안 항상 None
        "treat_basket": db.execute(
            "SELECT treat_basket FROM users WHERE id = ?", (user["id"],)
        ).fetchone()["treat_basket"],
        "forest_arc": forest_arc,  # 해자 A — "recovering" | None
        "is_birthday": is_birthday,           # P1 생일 스페셜
        "birthday_gift": birthday_gift,       # 케이크 새 지급 시에만 값 존재
        "anniversary": anniv,                 # P2 함께한 날 — {days, message, gift_acorns} | None
        # 홈 꾸미기 — 사용자가 옮긴 세계 오브젝트 위치 ({key: {x,y}} %, 없으면 기본 배치)
        "layout": json.loads(user["home_layout"]) if ("home_layout" in user.keys() and user["home_layout"]) else {},
        "forest_theme": user["forest_theme"] if "forest_theme" in user.keys() else "default",
    }


# 숲 테마 (플러스 콘텐츠 — 베타 전원 사용 가능)
_THEMES = {"default", "sakura", "beach", "snow"}


class ThemeSet(BaseModel):
    theme: str


@router.post("/pet/theme")
def set_theme(
    body: ThemeSet,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    if body.theme not in _THEMES:
        raise HTTPException(400, "없는 테마예요")
    if body.theme != "default":
        plan = user["plan"] if "plan" in user.keys() else "beta"
        if (plan or "beta") not in ("plus", "beta"):
            raise HTTPException(403, "위미 플러스의 숲 테마예요")
    db.execute("UPDATE users SET forest_theme = ? WHERE id = ?", (body.theme, user["id"]))
    db.commit()
    return {"forest_theme": body.theme}


# 이동 가능한 세계 오브젝트 키 (홈 꾸미기)
_LAYOUT_KEYS = {"celestial", "nest", "acorn", "board", "house", "campfire", "patch", "bench", "basket"}


class LayoutMove(BaseModel):
    key: str
    x: float
    y: float


@router.post("/pet/layout")
def set_layout(
    body: LayoutMove,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """세계 오브젝트 위치 저장 (길게 눌러 드래그) — 화면 % 좌표, 클램프."""
    if body.key not in _LAYOUT_KEYS:
        raise HTTPException(400, "옮길 수 없는 오브젝트예요")
    layout = json.loads(user["home_layout"]) if user["home_layout"] else {}
    layout[body.key] = {
        "x": max(0.0, min(88.0, body.x)),
        "y": max(2.0, min(90.0, body.y)),
    }
    db.execute(
        "UPDATE users SET home_layout = ? WHERE id = ?",
        (json.dumps(layout), user["id"]),
    )
    db.commit()
    return {"layout": layout}


@router.delete("/pet/layout")
def reset_layout(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """홈 배치 초기화 — 전부 기본 자리로."""
    db.execute("UPDATE users SET home_layout = NULL WHERE id = ?", (user["id"],))
    db.commit()
    return {"layout": {}}


async def _generate_murmurs(user_id: int, pet_name: str) -> None:
    """하루 1회, 곁에 있는 다정한 혼잣말 3개 생성 (백그라운드).

    ⚠️ C 설계: 주인의 감정 상태를 관찰해 되읊지 않는다(부정 되읽기 금지).
    방어적으로 감정 통계 자체를 프롬프트에 넣지 않는다 — 순수 애정·존재 혼잣말만.
    프라이버시: 사용자 원문 텍스트는 쓰지 않는다.
    """
    conn = get_conn()
    try:
        done = conn.execute(
            "SELECT 1 FROM murmurs WHERE user_id = ?"
            " AND murmur_date = date('now', 'localtime')",
            (user_id,),
        ).fetchone()
        if done:
            return
        system = (
            f"너는 숲에 사는 작은 펫 {pet_name}야. 혼자 있을 때 중얼거리는 혼잣말을 만들어.\n"
            "- 주인을 아끼고 곁에 있는 마음이 묻어나는 혼잣말 3개. 각각 20자 이내, 반말.\n"
            "- 주인에게 직접 말 걸지 말고 혼잣말투로. ('오늘도 곁에 있어서 좋다...' 같은)\n"
            "- ⚠️ 주인의 힘든 감정·상태를 들춰 말하지 마 ('지쳐 보이던데', '요즘 우울한가' 금지).\n"
            "  관찰·평가·계량('세어보니') 말고, 그냥 함께 있는 따뜻한 혼잣말만.\n"
            "- 위기·죽음·비하 단어 금지. 조언 금지.\n"
            "- 출력: 한 줄에 하나씩 3줄만. 번호·기호 없이."
        )
        raw = await ollama_client.chat(
            [{"role": "system", "content": system},
             {"role": "user", "content": "혼잣말 3개를 써줘."}],
            pet_name,
            allow_suggestion=True,
            skip_postprocess=True,
        )
        items = []
        for line in raw.splitlines():
            line = line.strip().strip("-•*1234567890. ").strip("\"'")
            if 2 <= len(line) <= 30 and not ollama_client._FORBIDDEN.search(line):
                items.append(line)
        if items:
            conn.execute(
                "INSERT INTO murmurs (user_id, murmur_date, items) VALUES"
                " (?, date('now', 'localtime'), ?)",
                (user_id, json.dumps(items[:3], ensure_ascii=False)),
            )
            conn.commit()
    finally:
        conn.close()


@router.post("/pet/stage-seen")
def stage_seen(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """성장 축하를 봤음 — 다음부터 grew=false."""
    stage = acorns.growth_info(db, user["id"])["stage"]
    db.execute(
        "UPDATE users SET last_seen_stage = ? WHERE id = ?", (stage, user["id"])
    )
    db.commit()
    return {"ok": True}


@router.post("/pet/learning-seen/{learning_id}")
def learning_seen(
    learning_id: int,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    db.execute(
        "UPDATE learnings SET seen = 1 WHERE id = ? AND user_id = ?",
        (learning_id, user["id"]),
    )
    db.commit()
    return {"ok": True}
