"""소셜 로그인 엔드포인트 — 브라우저 OAuth → 우리 JWT → 딥링크로 앱 복귀.

흐름: 앱이 /auth/{provider}/start 를 브라우저로 염 → 제공자 로그인 →
/auth/{provider}/callback → 코드 교환·사용자 확인 → find-or-create →
wemii://auth?token={JWT} 로 리다이렉트 (앱이 받아서 저장).
"""
import logging
import sqlite3

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import RedirectResponse

from app.auth import social
from app.auth.deps import get_db
from app.auth.security import create_access_token

router = APIRouter(prefix="/auth", tags=["social"])
logger = logging.getLogger("wemii.social")

# 소셜 계정은 비밀번호가 없다 — argon2 형식이 아니므로 로그인 검증에 절대 통과 불가
_NO_PASSWORD = "!social-login-only"


def find_or_create_social_user(
    db: sqlite3.Connection, provider: str, uid: str, nickname: str | None
) -> int:
    row = db.execute(
        "SELECT id FROM users WHERE provider = ? AND provider_uid = ?",
        (provider, uid),
    ).fetchone()
    if row:
        return row["id"]

    username = f"{provider}_{uid}"
    cur = db.execute(
        "INSERT INTO users (username, password_hash, nickname, provider, provider_uid)"
        " VALUES (?, ?, ?, ?, ?)",
        (username, _NO_PASSWORD, nickname, provider, uid),
    )
    user_id = cur.lastrowid
    db.execute("INSERT INTO user_context (user_id) VALUES (?)", (user_id,))
    db.commit()
    return user_id


def _app_redirect(token: str) -> RedirectResponse:
    return RedirectResponse(f"{social.APP_SCHEME}://auth?token={token}", status_code=302)


@router.get("/kakao/start")
def kakao_start():
    if not social.kakao_configured():
        raise HTTPException(503, "카카오 로그인이 아직 설정되지 않았어요 (서버 .env)")
    return RedirectResponse(social.kakao_authorize_url(), status_code=302)


@router.get("/kakao/callback")
async def kakao_callback(code: str, db: sqlite3.Connection = Depends(get_db)):
    try:
        uid, nickname = await social.kakao_exchange(code)
    except Exception as e:
        detail = getattr(getattr(e, "response", None), "text", str(e))
        logger.error("kakao exchange failed: %s", detail[:500])
        raise HTTPException(400, "카카오 인증에 실패했어요. 다시 시도해주세요.")
    user_id = find_or_create_social_user(db, "kakao", uid, nickname)
    return _app_redirect(create_access_token(user_id))


@router.get("/google/start")
def google_start():
    if not social.google_configured():
        raise HTTPException(503, "구글 로그인이 아직 설정되지 않았어요 (서버 .env)")
    return RedirectResponse(social.google_authorize_url(), status_code=302)


@router.get("/google/callback")
async def google_callback(code: str, db: sqlite3.Connection = Depends(get_db)):
    try:
        uid, name = await social.google_exchange(code)
    except Exception as e:
        detail = getattr(getattr(e, "response", None), "text", str(e))
        logger.error("google exchange failed: %s", detail[:500])
        raise HTTPException(400, "구글 인증에 실패했어요. 다시 시도해주세요.")
    user_id = find_or_create_social_user(db, "google", uid, name)
    return _app_redirect(create_access_token(user_id))


@router.get("/naver/start")
def naver_start():
    if not social.naver_configured():
        raise HTTPException(503, "네이버 로그인이 아직 설정되지 않았어요 (서버 .env)")
    return RedirectResponse(social.naver_authorize_url(), status_code=302)


@router.get("/naver/callback")
async def naver_callback(code: str, state: str = "", db: sqlite3.Connection = Depends(get_db)):
    try:
        uid, nickname = await social.naver_exchange(code, state)
    except Exception as e:
        detail = getattr(getattr(e, "response", None), "text", str(e))
        logger.error("naver exchange failed: %s", detail[:500])
        raise HTTPException(400, "네이버 인증에 실패했어요. 다시 시도해주세요.")
    user_id = find_or_create_social_user(db, "naver", uid, nickname)
    return _app_redirect(create_access_token(user_id))


@router.get("/facebook/start")
def facebook_start():
    if not social.facebook_configured():
        raise HTTPException(503, "페이스북 로그인이 아직 설정되지 않았어요 (서버 .env)")
    return RedirectResponse(social.facebook_authorize_url(), status_code=302)


@router.get("/facebook/callback")
async def facebook_callback(code: str, db: sqlite3.Connection = Depends(get_db)):
    try:
        uid, name = await social.facebook_exchange(code)
    except Exception as e:
        detail = getattr(getattr(e, "response", None), "text", str(e))
        logger.error("facebook exchange failed: %s", detail[:500])
        raise HTTPException(400, "페이스북 인증에 실패했어요. 다시 시도해주세요.")
    user_id = find_or_create_social_user(db, "facebook", uid, name)
    return _app_redirect(create_access_token(user_id))


@router.get("/social/status")
def social_status():
    """앱이 소셜 버튼 표시 여부를 결정할 때 사용 (키가 설정된 제공자만 true)."""
    return {
        "kakao": social.kakao_configured(),
        "google": social.google_configured(),
        "naver": social.naver_configured(),
        "facebook": social.facebook_configured(),
    }
