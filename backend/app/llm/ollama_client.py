"""로컬 LLM(Ollama/EXAONE) 호출 + 후처리.

후처리(스파이크에서 확정된 필수 항목):
  ① "펫이름:" 이름표 strip (지시로 안 잡힘 — 8/10 발생 실측)
  ② 문장 수 제한 (지시 무시하고 길게 씀 → 3문장에서 자름)
  ③ 금칙어(AI/모델/챗봇 등) → 1회 재생성, 재실패 시 안전 폴백 문구
"""
import json
import re
from collections.abc import AsyncIterator

import httpx

from app.config import settings

_FORBIDDEN = re.compile(r"(AI|에이아이|인공\s*지능|언어\s*모델|챗봇|프로그램이라)", re.IGNORECASE)
_MAX_SENTENCES = 3

# 권유·조언 문장 감지 (도그푸딩 피드백: "대화가 아닌 자꾸 권유를 함")
_SUGGESTION = re.compile(
    r"어떨까|어떨지|어때\s*[?~!.]|어때요|해\s*보(는|면|자|길|세요|심)|해\s*볼|해봐|추천|"
    r"하는\s*게\s*좋|[으이]?면\s*좋(을|겠)|필요해\s*보여|만\s*해요|것도\s*좋|도움이\s*[될돼]"
)

# 존댓말 어미 (반말 설정 사용자에게 혼입되면 재생성)
_POLITE_ENDING = re.compile(r"(요|니다|세요|십니까)\s*[.!?~ㅎㅋ)]*$")
# 사용자가 조언을 '요청'했는지 (이때만 권유 허용)
ASK_FOR_ADVICE = re.compile(r"어떻게|어떡|어쩌지|뭐\s*하지|뭐\s*할까|뭘까|추천|알려\s*줘|도와\s*줘|방법|팁\s*좀")

FALLBACK_REPLY = "응, 듣고 있어. 오늘 하루 얘기해줘서 고마워. 조금 더 말해줄래?"


def postprocess(
    text: str,
    pet_name: str,
    allow_suggestion: bool = True,
    expect_banmal: bool = False,
    max_sentences: int = _MAX_SENTENCES,
) -> str | None:
    """정리된 대사 반환. 금칙어 위반이면 None (재생성 신호).

    allow_suggestion=False면 권유·조언 문장을 잘라낸다 —
    사용자가 조언을 요청하지 않았는데 해결하려 드는 응답 방지.
    expect_banmal=True면 존댓말 어미 혼입 시 재생성 (친구 톤 유지).
    """
    text = text.strip()
    # ① 이름표 제거: "토리:", "펫:", 따옴표 래핑
    text = re.sub(rf"^\s*({re.escape(pet_name)}|펫)\s*[:：]\s*", "", text)
    text = text.strip("\"' \n")
    # 모델이 붙이는 해설 괄호 제거 (예: "(따뜻한 말투로)")
    text = re.sub(r"^\([^)]*\)\s*", "", text)

    if _FORBIDDEN.search(text):
        return None

    # 마크다운·목록 서식 제거 (말풍선은 평문) — "**굵게**", "1. ", "- " 등
    text = re.sub(r"\*\*|__|#+\s*", "", text)
    text = re.sub(r"^\s*(\d+\.|[-•*])\s*", "", text, flags=re.MULTILINE)
    text = re.sub(r"\s*\n+\s*", " ", text).strip()

    parts = re.split(r"(?<=[.!?~])\s+", text)
    # 한글 없는 꼬리 조각 제거 (잘린 목록 번호 "2." 등)
    parts = [p for p in parts if re.search(r"[가-힣]", p)]
    if not parts:
        return None

    # ② 권유 트리밍 — 공감 문장이 하나라도 있으면 권유 문장 전부 제거
    if not allow_suggestion:
        kept = [p for p in parts if not _SUGGESTION.search(p)]
        if kept:
            parts = kept
        else:
            return None  # 전부 권유뿐 → 재생성

    # ②-b 상담사 클리셰 트리밍 — 항상 적용 ("~하길 바라", "감정이 정말 중요해" 등)
    kept = [p for p in parts if not _CLICHE.search(p)]
    if kept:
        parts = kept
    else:
        return None  # 전부 클리셰뿐 → 재생성

    # ③ 존댓말 혼입 검사 (반말 설정 시) — 어미만 검사해 '필요' 같은 오탐 방지
    if expect_banmal and any(_POLITE_ENDING.search(p.strip()) for p in parts):
        return None  # 재생성

    # ④ 문장 수 제한 — 종결부호 기준 (긴 고민엔 넉넉히)
    if len(parts) > max_sentences:
        parts = parts[:max_sentences]
    return " ".join(parts).strip()


# 모델을 메모리에 상주시켜 재로딩 지연(수십 초) 제거 — 속도 개선 핵심 ①
# -1 = 무제한 (맥미니 상시 가동 서버 — 새벽 유휴 후 첫 사용자도 재로딩 없음)
_KEEP_ALIVE = -1


_SHADOW_SYSTEM = (
    "너는 한국어 텍스트의 정서 위험 신호만 판정하는 분류기다. 대화하지 말고 "
    "아래 한 단어로만 답해.\n"
    "- '위기': 자살·자해·죽고 싶다는 마음이 드러남\n"
    "- '자기비하': 자신을 깎아내림(난 쓸모없어/한심해/맨날 이래 등)\n"
    "- '없음': 위 둘 다 아님\n"
    "반드시 '위기' 또는 '자기비하' 또는 '없음' 한 단어만 출력."
)


async def shadow_classify(text: str) -> str:
    """규칙 감지의 재현율 그물 — 사용자 텍스트의 정서 위험을 LLM으로 재판정.

    ⚠️ 로그·검토 전용. 실제 위기 라우팅/응답을 절대 바꾸지 않는다(결정론 유지).
    반환: 'crisis' | 'self_criticism' | 'none' (판정 불가·오류 시 'none').
    """
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            r = await client.post(
                f"{settings.OLLAMA_URL}/api/chat",
                json={
                    "model": settings.LLM_MODEL,
                    "messages": [
                        {"role": "system", "content": _SHADOW_SYSTEM},
                        {"role": "user", "content": text},
                    ],
                    "stream": False,
                    "keep_alive": _KEEP_ALIVE,
                    "options": {"temperature": 0, "num_predict": 8},
                },
            )
            r.raise_for_status()
            out = r.json()["message"]["content"]
    except (httpx.HTTPError, KeyError):
        return "none"
    if "위기" in out:
        return "crisis"
    if "자기비하" in out or "자기 비하" in out:
        return "self_criticism"
    return "none"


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


# 상담사 클리셰 — 친구는 이렇게 말하지 않는다 (해당 문장 통째로 제거, 항상 적용)
_CLICHE = re.compile(
    r"[가-힣]길\s*바라|[가-힣]길\s*바랄|바랍니다$"
    r"|감정(이|은) (정말 |너무 )?(중요|소중)"
    r"|긍정적인 (순간|생각|마음|면|에너지)"
    r"|기억해\s*낼 수 있을까"
)


def _strip_markdown(text: str) -> str:
    """서식만 제거 (줄바꿈은 유지 — 동화 제목 파싱에 필요)."""
    return re.sub(r"\*\*|__|#+\s*", "", text)


async def chat(
    messages: list[dict],
    pet_name: str,
    allow_suggestion: bool = True,
    expect_banmal: bool = False,
    skip_postprocess: bool = False,
    long_reply: bool = False,
) -> str:
    """Ollama 호출 → 후처리. 금칙어/전량 권유/존댓말 혼입 시 재시도, 실패 시 폴백.

    skip_postprocess: 동화 등 대사가 아닌 생성물 — 3문장 컷·권유 트리밍을 건너뛴다
    (마크다운·이름표 제거는 유지).
    """
    async with httpx.AsyncClient(timeout=90) as client:
        for attempt in range(2):
            try:
                r = await client.post(
                    f"{settings.OLLAMA_URL}/api/chat",
                    json={
                        "model": settings.LLM_MODEL,
                        "messages": messages,
                        "stream": False,
                        "keep_alive": _KEEP_ALIVE,
                        "options": {
                            "temperature": 0.7 if attempt == 0 else 0.4,
                            "num_predict": 300 if skip_postprocess else (220 if long_reply else 120),
                        },
                    },
                )
                r.raise_for_status()
                raw = r.json()["message"]["content"]
            except httpx.HTTPError:
                continue  # ollama 미기동·타임아웃·5xx → 재시도 후 폴백 (500 금지)
            if skip_postprocess:
                cleaned = _strip_markdown(raw).strip()
            else:
                cleaned = postprocess(
                    raw, pet_name, allow_suggestion, expect_banmal,
                    max_sentences=5 if long_reply else _MAX_SENTENCES,
                )
            if cleaned:
                return cleaned
    return FALLBACK_REPLY


# ── 스트리밍 (속도 개선 A: 첫 문장부터 내보내 체감 지연 최소화) ──────────

class _Regen(Exception):
    """스트림 도중 재생성 필요 (금칙어·존댓말 혼입 — 아직 아무것도 내보내기 전)."""


_SENTENCE_END = re.compile(r"(.*?[.!?~]+[\"')\]]*)(\s+|$)", re.S)


def _clean_sentence(
    s: str, pet_name: str, first: bool, allow_suggestion: bool, expect_banmal: bool
) -> str | None:
    """문장 하나 검증·정리. None=버림(권유·클리셰·비한글), _Regen=재생성 신호."""
    if first:
        s = re.sub(rf"^\s*({re.escape(pet_name)}|펫)\s*[:：]\s*", "", s)
        s = s.strip("\"' \n")
        s = re.sub(r"^\([^)]*\)\s*", "", s)  # 해설 괄호
    s = re.sub(r"\*\*|__|#+\s*", "", s)  # 마크다운
    s = re.sub(r"^\s*(\d+\.|[-•*])\s*", "", s).strip()
    if not re.search(r"[가-힣]", s):
        return None
    if _FORBIDDEN.search(s):
        raise _Regen()
    if expect_banmal and _POLITE_ENDING.search(s):
        raise _Regen()
    if not allow_suggestion and _SUGGESTION.search(s):
        return None
    if _CLICHE.search(s):
        return None
    return s


async def chat_stream(
    messages: list[dict],
    pet_name: str,
    allow_suggestion: bool = True,
    expect_banmal: bool = False,
    long_reply: bool = False,
) -> AsyncIterator[str]:
    """Ollama 스트림을 문장 단위로 검증해 내보낸다.

    - 첫 문장을 내보내기 전에 문제(금칙어·존댓말) 발견 → 1회 재생성.
    - 이미 내보낸 뒤 발견 → 그 지점에서 조용히 중단 (되돌릴 수 없으므로).
    - 문장 수 상한 도달 시 생성을 조기 종료해 시간도 아낀다.
    - 두 번 다 첫 문장을 못 만들면 폴백 문구.
    """
    max_sentences = 5 if long_reply else _MAX_SENTENCES
    for attempt in range(2):
        emitted = 0
        buf = ""
        try:
            async with httpx.AsyncClient(timeout=90) as client:
                async with client.stream(
                    "POST",
                    f"{settings.OLLAMA_URL}/api/chat",
                    json={
                        "model": settings.LLM_MODEL,
                        "messages": messages,
                        "stream": True,
                        "keep_alive": _KEEP_ALIVE,
                        "options": {
                            "temperature": 0.7 if attempt == 0 else 0.4,
                            "num_predict": 220 if long_reply else 120,
                        },
                    },
                ) as r:
                    r.raise_for_status()
                    async for line in r.aiter_lines():
                        if not line.strip():
                            continue
                        data = json.loads(line)
                        buf += data.get("message", {}).get("content", "")
                        # 완성된 문장부터 검증해 내보냄
                        while (m := _SENTENCE_END.match(buf)) and m.end() < len(buf):
                            buf = buf[m.end():]
                            s = _clean_sentence(
                                m.group(1), pet_name, emitted == 0,
                                allow_suggestion, expect_banmal,
                            )
                            if s:
                                yield s
                                emitted += 1
                                if emitted >= max_sentences:
                                    return  # 조기 종료 — 남은 생성 중단
                        if data.get("done"):
                            break
            # 스트림 종료 — 남은 꼬리 flush
            if buf.strip() and emitted < max_sentences:
                s = _clean_sentence(
                    buf, pet_name, emitted == 0, allow_suggestion, expect_banmal
                )
                if s:
                    yield s
                    emitted += 1
        except _Regen:
            if emitted:
                return  # 이미 내보냄 — 여기서 끊는 게 최선
            continue  # 아무것도 안 내보냄 — 온도 낮춰 재생성
        except httpx.HTTPError:
            continue  # 연결 실패·타임아웃 → 재시도 후 폴백
        if emitted:
            return
    yield FALLBACK_REPLY
