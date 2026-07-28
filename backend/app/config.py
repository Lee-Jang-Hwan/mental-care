"""위미(Wemii) 백엔드 설정.

비밀키는 backend/.env 에서 로드하며, 없으면 최초 실행 시 자동 생성해 저장한다.
(.env는 .gitignore로 커밋 제외 — 프라이버시/보안 원칙)

MVP 키관리: 로컬 단일 서버 전제의 마스터키 방식.
확장 시 사용자 파생키(비밀번호 기반) 필드 암호화로 강화 예정 — 로드맵 참고.
"""
import base64
import os
import secrets
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
ENV_PATH = BACKEND_DIR / ".env"

load_dotenv(ENV_PATH)


def _ensure_secret(name: str, generator) -> str:
    """환경변수가 없으면 생성해 .env에 추가하고 반환."""
    value = os.environ.get(name)
    if value:
        return value
    value = generator()
    with open(ENV_PATH, "a", encoding="utf-8") as f:
        f.write(f"{name}={value}\n")
    os.environ[name] = value
    return value


class Settings:
    SERVICE_NAME = "wemii"

    DB_PATH = Path(
        os.environ.get("WEMII_DB_PATH", str(BACKEND_DIR / "data" / "wemii.db"))
    )

    # 감정 데이터 필드 암호화용 마스터키 (Fernet, 32바이트 base64)
    MASTER_KEY: str = _ensure_secret(
        "WEMII_MASTER_KEY",
        lambda: base64.urlsafe_b64encode(secrets.token_bytes(32)).decode(),
    )

    # JWT 서명 비밀키
    JWT_SECRET: str = _ensure_secret("WEMII_JWT_SECRET", lambda: secrets.token_hex(32))
    JWT_ALGORITHM = "HS256"

    # 전문가 검수 대기 기능 (구현 완료·기본 비활성 — 검수 통과 후 .env에서 1로)
    FEATURE_CRISIS_FOLLOWUP = os.environ.get("WEMII_CRISIS_FOLLOWUP", "0") == "1"
    FEATURE_WORRY_POCKET = os.environ.get("WEMII_WORRY_POCKET", "0") == "1"
    # 기억 기반 선제 질문("어제 발표 어떻게 됐어?") — care-advisor·전문가 검수 후 ON
    FEATURE_MEMORY_PROACTIVE = os.environ.get("WEMII_MEMORY_PROACTIVE", "0") == "1"
    JWT_EXPIRES_DAYS = 30  # MVP: 도그푸딩 편의 우선

    # 로컬 LLM (Phase 3에서 사용)
    OLLAMA_URL = os.environ.get("WEMII_OLLAMA_URL", "http://localhost:11434")
    LLM_MODEL = os.environ.get("WEMII_LLM_MODEL", "exaone3.5:7.8b")


settings = Settings()
