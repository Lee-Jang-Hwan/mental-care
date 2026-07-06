"""펫과의 자유 대화 (멀티턴) + 홈 화면용 펫 상태.

설계 근거: docs/아이템정의서_토닥.md §4 (핵심 루프 = 체크인 + 대화형)
- 매 사용자 턴마다 안전 프리패스 (위기는 채팅에서도 동일하게 라우팅)
- 최근 대화 N턴 + 사용자 맥락(말투·요약·오늘감정)을 주입
- 모든 대화 내용은 암호화 저장
"""
import json
import sqlite3

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app import acorns
from app.auth.deps import get_current_user, get_db
from app.context import persona as persona_mod
from app.context import state as ctx
from app.crypto import vault
from app.emotions import pet_state_for
from app.llm import ollama_client
from app.prompt.assemble import build_messages
from app.safety.classify import classify, route
from app.safety.responses import crisis_response_for

router = APIRouter(tags=["chat"])

_HISTORY_TURNS = 4  # 프롬프트에 넣는 최근 대화 수 (길면 소형 모델 프리필 느려짐)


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
        )
        reply = await ollama_client.chat(
            messages,
            pet_name,
            allow_suggestion=bool(ollama_client.ASK_FOR_ADVICE.search(body.text)),
            expect_banmal=(user["speech_style"] or "반말") == "반말",
        )

    # 저장 (암호화) — 사용자 턴 + 펫 턴 (route는 쌍 모두 기록 → 위기쌍 필터 가능)
    db.execute(
        "INSERT INTO messages (user_id, role, content_enc, signals, route)"
        " VALUES (?, 'user', ?, ?, ?)",
        (
            user["id"],
            vault.encrypt(body.text),
            json.dumps(
                {"route": decision, "crisis_level": signal.crisis_level,
                 "self_criticism": signal.self_criticism, "distortions": signal.distortions},
                ensure_ascii=False,
            ),
            decision,
        ),
    )
    db.execute(
        "INSERT INTO messages (user_id, role, content_enc, route) VALUES (?, 'pet', ?, ?)",
        (user["id"], vault.encrypt(reply), decision),
    )

    # 말투 학습 (위기 턴 제외 — 스타일만, context는 로드된 경우 재사용)
    if not signal.is_crisis:
        context = context or ctx.load_context(db, user["id"])
        profile = persona_mod.update_profile(context["profile"], body.text)
        ctx.record_learnings(db, user["id"], profile)
        ctx.save_context(
            db, user["id"], profile, context["summary"], context["count"]
        )
    db.commit()

    return ChatResponse(reply=reply, route=decision, safety=safety_payload)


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


@router.get("/pet")
def pet_home(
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

    # 배움의 순간 — 아직 안 보여준 것 하나
    learning = db.execute(
        "SELECT id, item FROM learnings WHERE user_id = ? AND seen = 0"
        " ORDER BY id LIMIT 1",
        (user["id"],),
    ).fetchone()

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
    }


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
