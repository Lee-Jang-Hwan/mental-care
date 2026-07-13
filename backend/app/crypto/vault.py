"""민감 필드 암호화 (at-rest).

암호화 대상: 감정 자유텍스트, 펫 응답, 말투프로파일, 최근 요약 등 '알맹이' 텍스트.
평문 유지: 감정 좌표·강도·날짜 등 비식별 수치 (감정 추이 통계 쿼리에 필요).

방식: Fernet (AES-128-CBC + HMAC). 마스터키는 config가 .env에서 관리.
참고: Python 3.14에서 SQLCipher 바인딩 미지원이라 전체-DB 암호화 대신
필드 레벨 암호화를 채택 (로드맵의 대안 경로).
"""
from cryptography.fernet import Fernet

from app.config import settings

_fernet = Fernet(settings.MASTER_KEY.encode())


def encrypt(text: str | None) -> bytes | None:
    """평문 → 암호문(bytes). None/빈 문자열은 None으로."""
    if not text:
        return None
    return _fernet.encrypt(text.encode("utf-8"))


def decrypt(token: bytes | None) -> str | None:
    """암호문 → 평문. None은 None으로."""
    if token is None:
        return None
    return _fernet.decrypt(bytes(token)).decode("utf-8")


def encrypt_bytes(data: bytes) -> bytes:
    """바이너리(사진 파일 등) → 암호문. 감정 맥락 사진 = 민감정보 취급."""
    return _fernet.encrypt(data)


def decrypt_bytes(token: bytes) -> bytes:
    return _fernet.decrypt(bytes(token))
