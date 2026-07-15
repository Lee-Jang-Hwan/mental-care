"""인앱 피드백 — 베타 테스터 의견 수집 (운영 인프라, 웰니스보강 ④).

원문은 암호화 저장. 열람은 운영자 대시보드만 — 사용자→운영자 전달이 목적인
채널이라 '원문 미노출' 원칙의 예외 (사용자가 보내기를 명시적으로 선택한 내용).
"""
import sqlite3

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.auth.deps import get_current_user, get_db
from app.crypto import vault

router = APIRouter(prefix="/feedback", tags=["feedback"])

_MAX_LEN = 2000


class FeedbackRequest(BaseModel):
    text: str
    app_version: str | None = None


@router.post("")
def send_feedback(
    body: FeedbackRequest,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    text = body.text.strip()
    if not text:
        raise HTTPException(400, "내용을 적어 주세요")
    if len(text) > _MAX_LEN:
        raise HTTPException(400, f"의견은 {_MAX_LEN}자까지 보낼 수 있어요")
    db.execute(
        "INSERT INTO feedbacks (user_id, text_enc, app_version) VALUES (?, ?, ?)",
        (user["id"], vault.encrypt(text), (body.app_version or "")[:40] or None),
    )
    db.commit()
    return {"ok": True}
