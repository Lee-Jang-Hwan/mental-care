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


@router.get("/privacy", include_in_schema=False)
def privacy():
    return FileResponse(_WEB_DIR / "privacy.html", media_type="text/html")


@router.get("/terms", include_in_schema=False)
def terms():
    return FileResponse(_WEB_DIR / "terms.html", media_type="text/html")
