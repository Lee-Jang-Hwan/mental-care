"""위기 후 팔로업·걱정 주머니 API — 플래그 뒤 (전문가 검수 후 활성화).

응답은 라벨만 기록. 걱정 원문은 본인 열람 전용(GET /worry) — 펫 무해석.
"""
import sqlite3

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app import aftercare
from app.auth.deps import get_current_user, get_db
from app.config import settings
from app.crypto import vault

router = APIRouter(tags=["aftercare"])


class FollowupResponse(BaseModel):
    response: str  # ok | hard


@router.post("/followup/respond")
def followup_respond(
    body: FollowupResponse,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    if not settings.FEATURE_CRISIS_FOLLOWUP:
        raise HTTPException(404, "준비 중이에요")
    if body.response not in ("ok", "hard"):
        raise HTTPException(400, "response는 ok/hard 중 하나예요")
    db.execute(
        "INSERT INTO followup_log (user_id, action) VALUES (?, ?)",
        (user["id"], body.response),
    )
    db.commit()
    from app.safety.responses import HOTLINES
    return {
        "reply": aftercare.FOLLOWUP_OK if body.response == "ok" else aftercare.FOLLOWUP_HARD,
        # '아직 힘들어'엔 핫라인 카드 재노출 (강요 없이 — 기존 SafetyCard 재사용)
        "safety": (
            {"type": "followup_hard", "show_safety_screen": False, "hotlines": HOTLINES[:2]}
            if body.response == "hard" else None
        ),
    }


class WorryRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)


@router.post("/worry")
def worry_hold(
    body: WorryRequest,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    if not settings.FEATURE_WORRY_POCKET:
        raise HTTPException(404, "준비 중이에요")
    # 위기 14일 창에선 보관 금지 (감사 억제와 동일 논리 — 창 길이는 전문가 검수)
    if aftercare.crisis_since(
        db, user["id"],
        db.execute("SELECT datetime('now', 'localtime', '-14 days') AS d").fetchone()["d"],
    ):
        raise HTTPException(400, "지금은 함께 있는 게 먼저예요")
    # 동시 보관 1개 — 걱정 목록화 방지
    db.execute("DELETE FROM worries WHERE user_id = ? AND status = 'held'", (user["id"],))
    db.execute(
        "INSERT INTO worries (user_id, text_enc) VALUES (?, ?)",
        (user["id"], vault.encrypt(body.text.strip())),
    )
    db.commit()
    return {"reply": aftercare.WORRY_HELD}


@router.get("/worry")
def worry_get(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    if not settings.FEATURE_WORRY_POCKET:
        raise HTTPException(404, "준비 중이에요")
    row = db.execute(
        "SELECT text_enc FROM worries WHERE user_id = ? AND status = 'held'"
        " ORDER BY id DESC LIMIT 1", (user["id"],),
    ).fetchone()
    if row is None:
        raise HTTPException(404, "맡아둔 걱정이 없어요")
    return {"text": vault.decrypt(row["text_enc"]), "invite": aftercare.WORRY_RETRIEVE}


class WorryResolve(BaseModel):
    response: str  # lighter | still


@router.post("/worry/resolve")
def worry_resolve(
    body: WorryResolve,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    if not settings.FEATURE_WORRY_POCKET:
        raise HTTPException(404, "준비 중이에요")
    if body.response not in ("lighter", "still"):
        raise HTTPException(400, "response는 lighter/still 중 하나예요")
    db.execute(
        "UPDATE worries SET status = 'resolved' WHERE user_id = ? AND status = 'held'",
        (user["id"],),
    )
    db.commit()
    return {
        "reply": aftercare.WORRY_LIGHTER if body.response == "lighter" else aftercare.WORRY_STILL,
        # '아직 걱정돼'엔 수다로 이어지는 선택 버튼 (강요 없이)
        "offer_chat": body.response == "still",
    }
