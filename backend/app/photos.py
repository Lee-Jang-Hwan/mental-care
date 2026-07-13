"""체크인 사진 저장 (P2 #5 — 기억·기록).

감정 맥락의 사진 = 민감정보 취급 (기능검토_10건 §5):
- 재인코딩으로 EXIF(위치정보 포함) 완전 제거 — Pillow가 메타데이터 없이 다시 그린다.
- 디스크에는 Fernet 암호문만 저장 (data/photos/{user_id}/{uuid}.enc) — 백업에도 원본 없음.
- 조회는 본인 인증 필수, 응답은 매번 복호화 (평문 캐시 파일 안 만든다).
"""
import io
import sqlite3
import uuid
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

from app.config import settings
from app.crypto import vault

MAX_UPLOAD_BYTES = 5 * 1024 * 1024
MAX_DIMENSION = 1600            # 저장 리사이즈 상한 (기록용으로 충분, 용량 절약)
JPEG_QUALITY = 85
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}

# 무료 플랜 월 장수 (베타·플러스는 무제한 — 케어 질이 아니라 저장 공간의 차이)
FREE_MONTHLY_PHOTOS = 10
UNLIMITED_PLANS = ("plus", "beta")


def _photos_dir(user_id: int) -> Path:
    # DB와 같은 데이터 루트 아래 — 테스트의 WEMII_DB_PATH 격리도 함께 따라온다
    return settings.DB_PATH.parent / "photos" / str(user_id)


def _path_for(user_id: int, photo_id: str) -> Path:
    return _photos_dir(user_id) / f"{photo_id}.enc"


def process_and_save(user_id: int, raw: bytes) -> str:
    """검증 → EXIF 제거 재인코딩 → 암호화 저장. photo_id 반환.

    ValueError: 형식·용량 문제 (호출자가 400으로 변환).
    """
    if len(raw) > MAX_UPLOAD_BYTES:
        raise ValueError("사진은 5MB까지 올릴 수 있어요")
    try:
        img = Image.open(io.BytesIO(raw))
        img.load()
    except (UnidentifiedImageError, OSError) as e:
        raise ValueError("이미지 파일이 아니에요 (jpg/png/webp)") from e
    if img.format not in ALLOWED_FORMATS:
        raise ValueError("jpg/png/webp 형식만 올릴 수 있어요")

    # EXIF 회전값은 픽셀에 반영한 뒤 버린다 (사진이 눕지 않게)
    img = ImageOps.exif_transpose(img)
    img.thumbnail((MAX_DIMENSION, MAX_DIMENSION))
    if img.mode != "RGB":
        img = img.convert("RGB")
    out = io.BytesIO()
    img.save(out, format="JPEG", quality=JPEG_QUALITY)  # 메타데이터 미전달 = EXIF 제거

    photo_id = uuid.uuid4().hex
    path = _path_for(user_id, photo_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(vault.encrypt_bytes(out.getvalue()))
    return photo_id


def load(user_id: int, photo_id: str) -> bytes | None:
    """복호화된 JPEG 바이트. 없으면 None."""
    path = _path_for(user_id, photo_id)
    if not path.is_file():
        return None
    return vault.decrypt_bytes(path.read_bytes())


def delete(user_id: int, photo_id: str | None) -> None:
    if not photo_id:
        return
    _path_for(user_id, photo_id).unlink(missing_ok=True)


def delete_all_for_user(user_id: int) -> None:
    """탈퇴 파기 — 사진 파일까지 전부 (개인정보 완전 삭제)."""
    d = _photos_dir(user_id)
    if not d.is_dir():
        return
    for f in d.iterdir():
        f.unlink(missing_ok=True)
    d.rmdir()


def month_uploads(db: sqlite3.Connection, user_id: int) -> int:
    return db.execute(
        "SELECT COUNT(*) AS c FROM checkins WHERE user_id = ? AND photo_id IS NOT NULL"
        " AND strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now', 'localtime')",
        (user_id,),
    ).fetchone()["c"]


def can_upload(db: sqlite3.Connection, user: sqlite3.Row) -> bool:
    if (user["plan"] or "beta") in UNLIMITED_PLANS:
        return True
    return month_uploads(db, user["id"]) < FREE_MONTHLY_PHOTOS
