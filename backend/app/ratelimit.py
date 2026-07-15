"""Rate limit 미들웨어 — 의존성 없는 인메모리 슬라이딩 윈도우 (보안_점검 High 대응).

- 단일 uvicorn 프로세스 전제 (현 배포 구조) — 분산 배포 시 Redis 등으로 교체.
- IP는 Cloudflare 터널이 전달하는 CF-Connecting-IP 우선 (없으면 소켓 IP).
- 방어 대상: 로그인 브루트포스 / 가입 남용·아이디 열거 속도 / LLM(챗·체크인) DoS.
- 테스트: WEMII_RATELIMIT_OFF=1 이면 비활성 (rate limit 자체 테스트는 일시 해제).
"""
import os
import time
from collections import defaultdict, deque

from fastapi import Request
from fastapi.responses import JSONResponse

# (경로 프리픽스, 메서드) → (허용 횟수, 윈도우 초)
# ⚠️ 사람의 폼 실수(동의 누락·중복 아이디 등 4xx)도 시도로 집계됨 — 정상 사용자가
#   몇 번 버벅여도 안 잠기게 여유를 둔다. 목적은 봇의 대량 시도 차단이지 감속이 아님.
RULES: list[tuple[str, str, int, int]] = [
    ("/auth/login", "POST", 8, 60),        # 브루트포스 (분당 8 — 사람 재시도 허용)
    ("/auth/signup", "POST", 10, 600),     # 가입 남용·열거 차단 (10분 10회)
    ("/chat", "POST", 20, 60),             # /chat·/chat/stream — LLM 보호
    ("/checkin", "POST", 20, 60),          # 체크인·후속대화 — LLM 보호
    ("/feedback", "POST", 5, 600),         # 의견 보내기 — 스팸 방지 (10분 5회)
]

_MSG = "요청이 너무 잦아요. 잠시 후 다시 시도해주세요."

# {(rule_idx, ip): deque[timestamps]}
_hits: dict[tuple[int, str], deque] = defaultdict(deque)


def _client_ip(request: Request) -> str:
    return (
        request.headers.get("cf-connecting-ip")
        or (request.client.host if request.client else "unknown")
    )


def _match(path: str, method: str) -> int | None:
    for i, (prefix, m, _, _) in enumerate(RULES):
        if method == m and path.startswith(prefix):
            return i
    return None


async def rate_limit_middleware(request: Request, call_next):
    if os.environ.get("WEMII_RATELIMIT_OFF") == "1":
        return await call_next(request)

    idx = _match(request.url.path, request.method)
    if idx is not None:
        _, _, limit, window = RULES[idx]
        key = (idx, _client_ip(request))
        now = time.monotonic()
        q = _hits[key]
        while q and now - q[0] > window:
            q.popleft()
        if len(q) >= limit:
            retry = int(window - (now - q[0])) + 1
            return JSONResponse(
                status_code=429,
                content={"detail": _MSG},
                headers={"Retry-After": str(retry)},
            )
        q.append(now)
    return await call_next(request)
