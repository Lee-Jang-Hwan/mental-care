"""위미 플러스 사전등록 (수익화 1단계 — 결제 없이 지불의향 검증).

원칙(수익화_실행계획.md):
- 케어 핵심은 영구 무료 — 플러스는 "더 예쁘고 풍성하게"만.
- 사용자가 스스로 여는 곳(상점·설정)에서만 노출. 팝업·푸시·힘든 날 노출 금지.
"""
import sqlite3

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth.deps import get_current_user, get_db

router = APIRouter(prefix="/plus", tags=["plus"])

# 앱 미리보기 화면과 동일한 혜택 목록 (단일 출처)
BENEFITS = [
    {"icon": "📮", "text": "매일 아침, 밤사이 쓰인 동화 편지 (무료는 주 1편)"},
    {"icon": "📷", "text": "마음 날씨 사진 무제한 (무료는 월 10장)"},
    {"icon": "🎀", "text": "스페셜·시즌 코스튬 — 천사링·꽃화관 등"},
    {"icon": "🌸", "text": "숲 테마 — 벚꽃숲·바닷가·눈숲"},
    {"icon": "📊", "text": "월간 마음 리포트 — 한 달의 돌봄 돌아보기"},
]
PRICE_OPTIONS = [2900, 3900, 4900]


class WaitlistRequest(BaseModel):
    price_pick: int | None = Field(default=None)
    source: str = Field(default="unknown", max_length=20)


@router.get("/status")
def plus_status(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    joined = db.execute(
        "SELECT 1 FROM plus_waitlist WHERE user_id = ?", (user["id"],)
    ).fetchone()
    return {
        "joined": joined is not None,
        "benefits": BENEFITS,
        "price_options": PRICE_OPTIONS,
    }


@router.post("/waitlist")
def join_waitlist(
    body: WaitlistRequest,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    if body.price_pick is not None and body.price_pick not in PRICE_OPTIONS:
        raise HTTPException(400, "price_pick이 올바르지 않아요")
    # 1인 1회 — 재등록은 조용히 성공 처리 (멱등)
    db.execute(
        "INSERT INTO plus_waitlist (user_id, price_pick, source) VALUES (?, ?, ?)"
        " ON CONFLICT(user_id) DO NOTHING",
        (user["id"], body.price_pick, body.source),
    )
    db.commit()
    return {"joined": True}
