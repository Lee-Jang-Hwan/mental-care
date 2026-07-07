"""펫과의 자유 대화 (멀티턴) + 홈 화면용 펫 상태.

설계 근거: docs/아이템정의서_토닥.md §4 (핵심 루프 = 체크인 + 대화형)
- 매 사용자 턴마다 안전 프리패스 (위기는 채팅에서도 동일하게 라우팅)
- 최근 대화 N턴 + 사용자 맥락(말투·요약·오늘감정)을 주입
- 모든 대화 내용은 암호화 저장
"""
import json
import sqlite3

from fastapi import APIRouter, BackgroundTasks, Depends
from pydantic import BaseModel, Field

from app import acorns, needs
from app.auth.deps import get_current_user, get_db
from app.db.database import get_conn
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
            gender=user["gender"] if "gender" in user.keys() else "none",
        )
        long_input = len(body.text.strip()) >= 80  # 긴 고민 — 성의 있는 길이로
        if long_input:
            messages[0]["content"] += (
                "\n- 사용자가 긴 이야기를 꺼냈어. 이번엔 2문장 제한을 풀고"
                " 3~5문장으로, 이야기의 구체적인 부분을 짚으며 성의 있게 답해."
            )
        reply = await ollama_client.chat(
            messages,
            pet_name,
            allow_suggestion=bool(ollama_client.ASK_FOR_ADVICE.search(body.text)),
            expect_banmal=(user["speech_style"] or "반말") == "반말",
            long_reply=long_input,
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

    # 필요 표출 (하루 1개 고정) — 투영 돌봄 층2
    need = needs.today_need(db, user["id"])
    db.commit()

    # 오늘의 개인화 혼잣말 (없으면 백그라운드 생성 예약)
    murmur_row = db.execute(
        "SELECT items FROM murmurs WHERE user_id = ?"
        " AND murmur_date = date('now', 'localtime')",
        (user["id"],),
    ).fetchone()
    day_murmurs = json.loads(murmur_row["items"]) if murmur_row else []
    if not murmur_row and (context["checkin_count"] if context else 0) > 0:
        background_tasks.add_task(
            _generate_murmurs, user["id"], user["pet_name"] or "토리"
        )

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
        "need": need,
        "murmurs": day_murmurs,
    }


async def _generate_murmurs(user_id: int, pet_name: str) -> None:
    """하루 1회, 최근 감정 통계로 개인화 혼잣말 3개 생성 (백그라운드).

    프라이버시: 사용자 원문 텍스트는 쓰지 않는다 — 감정 이름·횟수·맥락 태그만.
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
        stats = conn.execute(
            "SELECT emotion, COUNT(*) AS c FROM checkins WHERE user_id = ?"
            " AND created_at >= datetime('now', 'localtime', '-7 days')"
            " AND COALESCE(route,'') NOT LIKE 'crisis%'"
            " GROUP BY emotion ORDER BY c DESC LIMIT 3",
            (user_id,),
        ).fetchall()
        if not stats:
            return
        emo = ", ".join(f"{r['emotion']}({r['c']}회)" for r in stats)
        system = (
            f"너는 숲에 사는 작은 펫 {pet_name}야. 혼자 있을 때 중얼거리는 혼잣말을 만들어.\n"
            f"- 주인의 최근 일주일 감정: {emo}\n"
            "- 주인을 아끼는 마음이 묻어나는 혼잣말 3개. 각각 20자 이내, 반말.\n"
            "- 주인에게 직접 말 걸지 말고 혼잣말투로. ('주인이 요즘 지쳐 보이던데...' 같은)\n"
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
