"""소셜 로그인 (카카오·구글) — OAuth 코드 교환 + 사용자 정보 조회.

키는 전부 서버(.env)에만 보관 — 앱에는 어떤 키도 넣지 않는다.
필요 환경변수 (backend/.env):
    WEMII_PUBLIC_URL          이 백엔드의 외부 접근 URL (터널/도메인) — redirect_uri의 베이스
    WEMII_KAKAO_REST_KEY      카카오 developers > 앱 > REST API 키
    WEMII_KAKAO_CLIENT_SECRET (선택) 카카오 보안 > Client Secret
    WEMII_GOOGLE_CLIENT_ID    구글 클라우드 > OAuth 웹 클라이언트 ID
    WEMII_GOOGLE_CLIENT_SECRET
    WEMII_NAVER_CLIENT_ID     네이버 개발자센터 > 애플리케이션 > Client ID
    WEMII_NAVER_CLIENT_SECRET
    WEMII_FACEBOOK_CLIENT_ID     Meta for Developers > 앱 ID
    WEMII_FACEBOOK_CLIENT_SECRET
"""
import os

import httpx

PUBLIC_URL = os.environ.get("WEMII_PUBLIC_URL", "").rstrip("/")
APP_SCHEME = os.environ.get("WEMII_APP_SCHEME", "wemii")

KAKAO_REST_KEY = os.environ.get("WEMII_KAKAO_REST_KEY", "")
KAKAO_CLIENT_SECRET = os.environ.get("WEMII_KAKAO_CLIENT_SECRET", "")
GOOGLE_CLIENT_ID = os.environ.get("WEMII_GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET = os.environ.get("WEMII_GOOGLE_CLIENT_SECRET", "")
NAVER_CLIENT_ID = os.environ.get("WEMII_NAVER_CLIENT_ID", "")
NAVER_CLIENT_SECRET = os.environ.get("WEMII_NAVER_CLIENT_SECRET", "")
FACEBOOK_CLIENT_ID = os.environ.get("WEMII_FACEBOOK_CLIENT_ID", "")
FACEBOOK_CLIENT_SECRET = os.environ.get("WEMII_FACEBOOK_CLIENT_SECRET", "")

# CSRF state — 서버가 세션을 안 두므로 고정값(형식 요건 충족용). 콜백 검증은 안 함.
_STATE = "wemii"


def kakao_configured() -> bool:
    return bool(KAKAO_REST_KEY and PUBLIC_URL)


def google_configured() -> bool:
    return bool(GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET and PUBLIC_URL)


def naver_configured() -> bool:
    return bool(NAVER_CLIENT_ID and NAVER_CLIENT_SECRET and PUBLIC_URL)


def facebook_configured() -> bool:
    return bool(FACEBOOK_CLIENT_ID and FACEBOOK_CLIENT_SECRET and PUBLIC_URL)


def kakao_redirect_uri() -> str:
    return f"{PUBLIC_URL}/auth/kakao/callback"


def google_redirect_uri() -> str:
    return f"{PUBLIC_URL}/auth/google/callback"


def naver_redirect_uri() -> str:
    return f"{PUBLIC_URL}/auth/naver/callback"


def facebook_redirect_uri() -> str:
    return f"{PUBLIC_URL}/auth/facebook/callback"


def naver_authorize_url() -> str:
    return (
        "https://nid.naver.com/oauth2.0/authorize"
        f"?client_id={NAVER_CLIENT_ID}"
        f"&redirect_uri={naver_redirect_uri()}"
        "&response_type=code"
        f"&state={_STATE}"
    )


def facebook_authorize_url() -> str:
    return (
        "https://www.facebook.com/v19.0/dialog/oauth"
        f"?client_id={FACEBOOK_CLIENT_ID}"
        f"&redirect_uri={facebook_redirect_uri()}"
        "&response_type=code"
        "&scope=public_profile"
    )


def kakao_authorize_url() -> str:
    return (
        "https://kauth.kakao.com/oauth/authorize"
        f"?client_id={KAKAO_REST_KEY}"
        f"&redirect_uri={kakao_redirect_uri()}"
        "&response_type=code"
    )


def google_authorize_url() -> str:
    return (
        "https://accounts.google.com/o/oauth2/v2/auth"
        f"?client_id={GOOGLE_CLIENT_ID}"
        f"&redirect_uri={google_redirect_uri()}"
        "&response_type=code"
        "&scope=openid%20profile"
    )


async def kakao_exchange(code: str) -> tuple[str, str | None]:
    """인가 코드 → (provider_uid, 닉네임)."""
    async with httpx.AsyncClient(timeout=15) as client:
        data = {
            "grant_type": "authorization_code",
            "client_id": KAKAO_REST_KEY,
            "redirect_uri": kakao_redirect_uri(),
            "code": code,
        }
        if KAKAO_CLIENT_SECRET:
            data["client_secret"] = KAKAO_CLIENT_SECRET
        token_res = await client.post("https://kauth.kakao.com/oauth/token", data=data)
        token_res.raise_for_status()
        access_token = token_res.json()["access_token"]

        me = await client.get(
            "https://kapi.kakao.com/v2/user/me",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        me.raise_for_status()
        body = me.json()
        uid = str(body["id"])
        nickname = (body.get("properties") or {}).get("nickname")
        return uid, nickname


async def google_exchange(code: str) -> tuple[str, str | None]:
    """인가 코드 → (provider_uid, 이름)."""
    async with httpx.AsyncClient(timeout=15) as client:
        token_res = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "grant_type": "authorization_code",
                "client_id": GOOGLE_CLIENT_ID,
                "client_secret": GOOGLE_CLIENT_SECRET,
                "redirect_uri": google_redirect_uri(),
                "code": code,
            },
        )
        token_res.raise_for_status()
        access_token = token_res.json()["access_token"]

        me = await client.get(
            "https://openidconnect.googleapis.com/v1/userinfo",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        me.raise_for_status()
        body = me.json()
        return str(body["sub"]), body.get("name")


async def naver_exchange(code: str, state: str) -> tuple[str, str | None]:
    """인가 코드 → (provider_uid, 닉네임)."""
    async with httpx.AsyncClient(timeout=15) as client:
        token_res = await client.post(
            "https://nid.naver.com/oauth2.0/token",
            data={
                "grant_type": "authorization_code",
                "client_id": NAVER_CLIENT_ID,
                "client_secret": NAVER_CLIENT_SECRET,
                "code": code,
                "state": state,
            },
        )
        token_res.raise_for_status()
        access_token = token_res.json()["access_token"]

        me = await client.get(
            "https://openapi.naver.com/v1/nid/me",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        me.raise_for_status()
        resp = me.json().get("response") or {}
        return str(resp["id"]), resp.get("nickname") or resp.get("name")


async def facebook_exchange(code: str) -> tuple[str, str | None]:
    """인가 코드 → (provider_uid, 이름)."""
    async with httpx.AsyncClient(timeout=15) as client:
        token_res = await client.get(
            "https://graph.facebook.com/v19.0/oauth/access_token",
            params={
                "client_id": FACEBOOK_CLIENT_ID,
                "client_secret": FACEBOOK_CLIENT_SECRET,
                "redirect_uri": facebook_redirect_uri(),
                "code": code,
            },
        )
        token_res.raise_for_status()
        access_token = token_res.json()["access_token"]

        me = await client.get(
            "https://graph.facebook.com/me",
            params={"fields": "id,name", "access_token": access_token},
        )
        me.raise_for_status()
        body = me.json()
        return str(body["id"]), body.get("name")
