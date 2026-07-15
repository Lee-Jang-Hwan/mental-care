"""wemii.kr 랜딩 페이지 — 소개·사용방법·FAQ (정적 HTML 서빙).

터널이 wemii.kr(루트)과 api.wemii.kr을 모두 이 서버로 보내므로 GET /가 랜딩이 된다.
디자인은 앱 테마(크림 #FAF6EE·웜브라운 #4A4238·숲 그린)와 하트나무 로고를 공유.
"""
from pathlib import Path

from fastapi import APIRouter
from fastapi.responses import FileResponse

router = APIRouter(tags=["web"])

_WEB_DIR = Path(__file__).resolve().parents[1] / "web"


@router.get("/", include_in_schema=False)
def landing():
    return FileResponse(_WEB_DIR / "landing.html", media_type="text/html")


@router.get("/download/wemii.apk", include_in_schema=False)
def download_apk():
    """베타 APK 직접 배포 — EAS 무료 빌드 소진 시 로컬 빌드를 여기서 서빙한다.
    releases/wemii.apk 심볼릭/복사본이 항상 '최신 배포 판'."""
    apk = _WEB_DIR / "releases" / "wemii.apk"
    if not apk.exists():
        return FileResponse(_WEB_DIR / "landing.html", media_type="text/html")
    return FileResponse(
        apk,
        media_type="application/vnd.android.package-archive",
        filename="wemii.apk",
        # CF 엣지 캐시 금지 — 대용량 캐시필 중 Range 꼬임 + 파일 교체 시 구버전 서빙 방지
        headers={"Cache-Control": "no-store"},
    )


@router.get("/privacy", include_in_schema=False)
def privacy():
    return FileResponse(_WEB_DIR / "privacy.html", media_type="text/html")


@router.get("/terms", include_in_schema=False)
def terms():
    return FileResponse(_WEB_DIR / "terms.html", media_type="text/html")
