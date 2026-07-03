"""로컬 LLM(Ollama/EXAONE) 호출 + 후처리.

후처리(스파이크에서 확정된 필수 항목):
  ① "펫이름:" 이름표 strip (지시로 안 잡힘 — 8/10 발생 실측)
  ② 문장 수 제한 (지시 무시하고 길게 씀 → 3문장에서 자름)
  ③ 금칙어(AI/모델/챗봇 등) → 1회 재생성, 재실패 시 안전 폴백 문구
"""
import re

import httpx

from app.config import settings

_FORBIDDEN = re.compile(r"(AI|에이아이|인공\s*지능|언어\s*모델|챗봇|프로그램이라)", re.IGNORECASE)
_MAX_SENTENCES = 3

FALLBACK_REPLY = "응, 듣고 있어. 오늘 하루 얘기해줘서 고마워. 조금 더 말해줄래?"


def postprocess(text: str, pet_name: str) -> str | None:
    """정리된 대사 반환. 금칙어 위반이면 None (재생성 신호)."""
    text = text.strip()
    # ① 이름표 제거: "토리:", "펫:", 따옴표 래핑
    text = re.sub(rf"^\s*({re.escape(pet_name)}|펫)\s*[:：]\s*", "", text)
    text = text.strip("\"' \n")
    # 모델이 붙이는 해설 괄호 제거 (예: "(따뜻한 말투로)")
    text = re.sub(r"^\([^)]*\)\s*", "", text)

    if _FORBIDDEN.search(text):
        return None

    # ② 문장 수 제한 — 종결부호 기준 앞 3문장
    parts = re.split(r"(?<=[.!?~])\s+", text)
    if len(parts) > _MAX_SENTENCES:
        text = " ".join(parts[:_MAX_SENTENCES])
    return text.strip()


# 모델을 메모리에 상주시켜 재로딩 지연(수십 초) 제거 — 속도 개선 핵심 ①
_KEEP_ALIVE = "4h"


async def warmup() -> None:
    """서버 기동 시 모델 선로딩 (첫 요청이 로딩을 기다리지 않게)."""
    try:
        async with httpx.AsyncClient(timeout=120) as client:
            await client.post(
                f"{settings.OLLAMA_URL}/api/generate",
                json={"model": settings.LLM_MODEL, "keep_alive": _KEEP_ALIVE},
            )
    except httpx.HTTPError:
        pass  # ollama 미기동 시 /health가 unreachable로 알려줌


async def chat(messages: list[dict], pet_name: str) -> str:
    """Ollama 호출 → 후처리. 금칙어 시 1회 재시도, 실패 시 폴백."""
    async with httpx.AsyncClient(timeout=90) as client:
        for attempt in range(2):
            r = await client.post(
                f"{settings.OLLAMA_URL}/api/chat",
                json={
                    "model": settings.LLM_MODEL,
                    "messages": messages,
                    "stream": False,
                    "keep_alive": _KEEP_ALIVE,
                    "options": {
                        "temperature": 0.7 if attempt == 0 else 0.4,
                        "num_predict": 120,
                    },
                },
            )
            r.raise_for_status()
            raw = r.json()["message"]["content"]
            cleaned = postprocess(raw, pet_name)
            if cleaned:
                return cleaned
    return FALLBACK_REPLY
