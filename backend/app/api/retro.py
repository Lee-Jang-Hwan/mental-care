"""주간 회고 — 주 1회, 펫이 한 주를 함께 돌아보는 심화 질문.

근거: docs/감정체크인_설계.md §5 "주 1회 심화(회고)" 질문 로테이션.
- 체크인 기록이 있는 주에만 제안 (돌아볼 재료가 있을 때)
- 답변은 안전 프리패스 통과 (위기 → 핫라인 라우팅, 회고도 예외 없음)
- 펫 반응: 따뜻한 인정 + 이번 주 잘한 것 짚기, 조언 금지
"""
import datetime as dt
import json
import sqlite3

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app import acorns
from app.auth.deps import get_current_user, get_db
from app.context import persona as persona_mod
from app.context import state as ctx
from app.crypto import vault
from app.llm import ollama_client
from app.prompt.assemble import build_messages
from app.safety.classify import classify, route
from app.safety.responses import crisis_response_for

router = APIRouter(prefix="/retro", tags=["retro"])

# 설계 §5 심화 질문 + 같은 결의 확장 (주차 번호로 로테이션)
QUESTIONS = [
    "이번 주, 나 스스로 좀 대견했던 거 있어?",
    "요즘 나를 제일 지치게 하는 게 뭘까?",
    "한 달 전의 나랑 지금의 나, 뭐가 달라졌어?",
    "이번 주 제일 기억에 남는 장면은 뭐야?",
    "다음 주의 나에게 한마디 해준다면, 뭐라고 할래?",
]


def _week_key(today: dt.date | None = None) -> str:
    d = today or dt.date.today()
    year, week, _ = d.isocalendar()
    return f"{year}-W{week:02d}"


def _question_for_week(week_key: str) -> str:
    week_no = int(week_key.split("W")[1])
    return QUESTIONS[week_no % len(QUESTIONS)]


def _week_summary(db: sqlite3.Connection, user_id: int) -> dict:
    """최근 7일 요약 — 회고의 재료."""
    rows = db.execute(
        "SELECT emotion, intensity, date(created_at) AS day FROM checkins"
        " WHERE user_id = ? AND created_at >= datetime('now', 'localtime', '-7 days')",
        (user_id,),
    ).fetchall()
    counts: dict[str, int] = {}
    days = set()
    for r in rows:
        counts[r["emotion"]] = counts.get(r["emotion"], 0) + 1
        days.add(r["day"])
    top = sorted(counts.items(), key=lambda x: -x[1])[:3]
    missions = db.execute(
        "SELECT COUNT(*) AS c FROM missions WHERE user_id = ? AND status = 'done'"
        " AND mission_date >= date('now', 'localtime', '-7 days')",
        (user_id,),
    ).fetchone()
    return {
        "checkin_days": len(days),
        "top_emotions": [{"emotion": e, "count": c} for e, c in top],
        "missions_done": missions["c"] or 0,
    }


def _summary_text(s: dict) -> str:
    emo = "·".join(f"{e['emotion']}({e['count']}회)" for e in s["top_emotions"]) or "기록 없음"
    return f"마음 날씨 {s['checkin_days']}일, 주요 감정 {emo}, 미션 {s['missions_done']}개 완료"


class RetroSubmit(BaseModel):
    answer: str = Field(min_length=1, max_length=1000)


@router.get("/status")
def retro_status(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    week = _week_key()
    summary = _week_summary(db, user["id"])
    done = db.execute(
        "SELECT id FROM retros WHERE user_id = ? AND week_key = ?",
        (user["id"], week),
    ).fetchone()
    return {
        "available": done is None and summary["checkin_days"] > 0,
        "done_this_week": done is not None,
        "question": _question_for_week(week),
        "week": summary,
    }


@router.post("")
async def submit_retro(
    body: RetroSubmit,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    week = _week_key()
    if db.execute(
        "SELECT id FROM retros WHERE user_id = ? AND week_key = ?",
        (user["id"], week),
    ).fetchone():
        raise HTTPException(409, "이번 주 회고는 이미 남겼어요. 다음 주에 또 만나요!")

    question = _question_for_week(week)
    summary = _week_summary(db, user["id"])
    signal = classify(body.answer)
    decision = route(signal)

    safety_payload = crisis_response_for(decision, user["pet_name"] or "토리")
    if safety_payload:
        reply = safety_payload["message"]
    else:
        context = ctx.load_context(db, user["id"])
        messages = build_messages(
            pet_name=user["pet_name"] or "토리",
            nickname=user["nickname"] or "너",
            speech_style=user["speech_style"] or "반말",
            persona=persona_mod.render_profile(
                context["profile"], user["speech_style"] or "반말"
            ),
            emotion=(summary["top_emotions"][0]["emotion"] if summary["top_emotions"] else "그냥그럼"),
            intensity=3,
            context_tag="주간 회고",
            free_text=body.answer,
            summary=context["summary"],
            signal=signal,
            correction_level=context["level"],
            recent_turns=[],  # 회고는 독립된 시간 — 대화 기억 미주입
            gender=user["gender"] if "gender" in user.keys() else "none",
            extra_context=(
                "[주간 회고 시간]\n"
                f"- 이번 주 요약: {_summary_text(summary)}\n"
                f"- 네가 물었던 질문: \"{question}\"\n"
                "- 사용자의 답을 따뜻하게 받아주고, 이번 주 요약에서 잘한 점 하나를 구체적으로 짚어줘.\n"
                "- 한 주를 함께 마무리하는 느낌으로. 조언·계획 강요 금지. 최대 3문장."
            ),
        )
        reply = await ollama_client.chat(
            messages,
            user["pet_name"] or "토리",
            allow_suggestion=False,
            expect_banmal=(user["speech_style"] or "반말") == "반말",
        )

    db.execute(
        "INSERT INTO retros (user_id, week_key, question, answer_enc, pet_reply_enc, route)"
        " VALUES (?, ?, ?, ?, ?, ?)",
        (user["id"], week, question, vault.encrypt(body.answer),
         vault.encrypt(reply), decision),
    )
    acorns.award(db, user["id"], "retro", amount=3)  # 주 1회 회고 = +3 (일 상한 내)
    # 말투 학습 (위기 제외, 스타일만)
    if not signal.is_crisis:
        context = ctx.load_context(db, user["id"])
        profile = persona_mod.update_profile(context["profile"], body.answer)
        ctx.record_learnings(db, user["id"], profile)
        ctx.save_context(db, user["id"], profile, context["summary"], context["count"])
    db.commit()

    return {
        "reply": reply,
        "route": decision,
        "safety": safety_payload,
        "question": question,
    }


@router.get("/history")
def retro_history(
    limit: int = 12,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    rows = db.execute(
        "SELECT week_key, question, answer_enc, pet_reply_enc, created_at FROM retros"
        " WHERE user_id = ? ORDER BY id DESC LIMIT ?",
        (user["id"], min(limit, 50)),
    ).fetchall()
    return [
        {
            "week_key": r["week_key"],
            "question": r["question"],
            "answer": vault.decrypt(r["answer_enc"]),
            "pet_reply": vault.decrypt(r["pet_reply_enc"]),
            "created_at": r["created_at"],
        }
        for r in rows
    ]
