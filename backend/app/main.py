"""위미(Wemii) 백엔드 — FastAPI 엔트리포인트.

실행 (backend/ 에서):
    .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
(0.0.0.0 바인딩: 같은 LAN의 폰/Expo Go에서 접근하기 위함)
"""
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI

import asyncio

from app.api.auth import router as auth_router
from app.api.chat import router as chat_router
from app.api.checkin import router as checkin_router
from app.api.forest import router as forest_router
from app.api.admin import router as admin_router
from app.api.insights import router as insights_router
from app.api.tale import router as tale_router
from app.api.wellbeing import router as wellbeing_router
from app.api.memory import router as memory_router
from app.api.mission import router as mission_router
from app.api.plus import router as plus_router
from app.api.aftercare import router as aftercare_router
from app.api.feedback import router as feedback_router
from app.api.report import router as report_router
from app.api.retro import router as retro_router
from app.api.social import router as social_router
from app.api.web import router as web_router
from app.config import settings
from app.db.database import init_db
from app.llm import ollama_client


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    # 모델 선로딩 (백그라운드) — 첫 요청이 모델 로딩을 기다리지 않게
    asyncio.create_task(ollama_client.warmup())
    yield


from fastapi.middleware.cors import CORSMiddleware

from app.ratelimit import rate_limit_middleware

app = FastAPI(title="Wemii API", version="0.1.0", lifespan=lifespan)
app.middleware("http")(rate_limit_middleware)
# 웹 프리뷰(expo start --web, 디자인 반복용) 전용 CORS — 로컬 개발 오리진만 허용
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:8081", "http://127.0.0.1:8081"],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(auth_router)
app.include_router(checkin_router)
app.include_router(forest_router)
app.include_router(wellbeing_router)
app.include_router(tale_router)
app.include_router(insights_router)
app.include_router(admin_router)
app.include_router(chat_router)
app.include_router(mission_router)
app.include_router(memory_router)
app.include_router(social_router)
app.include_router(retro_router)
app.include_router(plus_router)
app.include_router(report_router)
app.include_router(feedback_router)
app.include_router(aftercare_router)
app.include_router(web_router)  # wemii.kr 랜딩 (루트)


@app.get("/health")
async def health() -> dict:
    """앱 연결 확인용 + LLM(Ollama) 도달 여부."""
    llm = "unreachable"
    try:
        async with httpx.AsyncClient(timeout=2) as client:
            r = await client.get(f"{settings.OLLAMA_URL}/api/tags")
            if r.status_code == 200:
                models = [m["name"] for m in r.json().get("models", [])]
                llm = "ready" if settings.LLM_MODEL in models else "model_missing"
    except httpx.HTTPError:
        pass
    return {"status": "ok", "service": settings.SERVICE_NAME, "llm": llm}
