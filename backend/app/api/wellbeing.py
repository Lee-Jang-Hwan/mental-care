"""K-WHO-5 웰빙 체크 — 케어가 실제로 되고 있는지의 유일한 측정 (프로토콜 §2).

- WHO-5 웰빙 지수: 비임상용 국제 표준 5문항, 지난 2주 기준, 0~25점 ×4 = 0~100
- 2주 간격, 체크인 3일 이상 쌓인 뒤에만 (신규 유저에게 설문부터 들이밀지 않기)
- ⚠️ 비임상 경계: 점수는 진단이 아니다 — 펫의 따뜻한 한마디 + 추이만.
  낮은 점수에 병명·치료 언급 금지 (위기 대응은 기존 안전 레이어 소관)
"""
import json
import sqlite3

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth.deps import get_current_user, get_db

router = APIRouter(prefix="/wellbeing", tags=["wellbeing"])

INTERVAL_DAYS = 14
MIN_CHECKIN_DAYS = 3

# K-WHO-5 문항 (지난 2주 동안…)
QUESTIONS = [
    "즐겁고 좋은 기분으로 지냈다",
    "차분하고 편안하게 지냈다",
    "활기차고 기운차게 지냈다",
    "아침에 일어날 때 상쾌하고 개운했다",
    "일상이 흥미로운 일들로 가득했다",
]
# 응답 선택지 (5→0)
CHOICES = ["항상", "거의 대부분", "절반 이상", "절반 이하", "가끔", "전혀 아님"]

# 점수대별 펫의 한마디 (진단 아님 — 따뜻한 반영만)
def _pet_comment(score: int, pet_name: str) -> str:
    if score >= 68:
        return "요즘 마음이 꽤 잘 지내고 있구나! 나도 덩달아 기분 좋아."
    if score >= 44:
        return "무난하게 지나가는 중이네. 좋은 날도 무거운 날도 다 여기 있어."
    if score >= 28:
        return "요즘 좀 무거웠구나... 알려줘서 고마워. 내가 더 옆에 붙어 있을게."
    return "많이 힘든 2주였구나. 혼자 버티지 않아도 돼 — 나한테 자주 들러줘. 토닥토닥."


class WellbeingSubmit(BaseModel):
    answers: list[int] = Field(min_length=5, max_length=5)


@router.get("/status")
def wellbeing_status(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    days = db.execute(
        "SELECT COUNT(DISTINCT date(created_at)) AS d FROM checkins WHERE user_id = ?",
        (user["id"],),
    ).fetchone()["d"]
    recent = db.execute(
        "SELECT 1 FROM wellbeing WHERE user_id = ?"
        " AND created_at >= datetime('now', 'localtime', ?) LIMIT 1",
        (user["id"], f"-{INTERVAL_DAYS} days"),
    ).fetchone()
    return {
        "available": days >= MIN_CHECKIN_DAYS and recent is None,
        "questions": QUESTIONS,
        "choices": CHOICES,
    }


@router.post("")
def submit_wellbeing(
    body: WellbeingSubmit,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    if any(a < 0 or a > 5 for a in body.answers):
        raise HTTPException(400, "응답 범위가 올바르지 않아요")
    score = sum(body.answers) * 4  # 0~100
    db.execute(
        "INSERT INTO wellbeing (user_id, score, answers) VALUES (?, ?, ?)",
        (user["id"], score, json.dumps(body.answers)),
    )
    db.commit()
    prev = db.execute(
        "SELECT score FROM wellbeing WHERE user_id = ? ORDER BY id DESC LIMIT 2",
        (user["id"],),
    ).fetchall()
    delta = score - prev[1]["score"] if len(prev) > 1 else None
    return {
        "score": score,
        "delta": delta,
        "pet_comment": _pet_comment(score, user["pet_name"] or "토리"),
    }


@router.get("/history")
def wellbeing_history(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    rows = db.execute(
        "SELECT score, created_at FROM wellbeing WHERE user_id = ?"
        " ORDER BY id DESC LIMIT 12",
        (user["id"],),
    ).fetchall()
    return [{"score": r["score"], "created_at": r["created_at"]} for r in reversed(rows)]
