"""계정 공통 — 동의(연령 게이트) 기록과 완전 삭제 (admin·self 공용).

법적 근거:
- 만 14세 미만은 법정대리인 동의가 필요하므로 수집하지 않는다(연령 게이트).
  P1(2026-07-11)부터 생년월일 필수 → **정확한 만 나이**로 판정.
- 동의는 일시·버전을 보존한다 (분쟁 시 입증).
"""
import datetime as dt
import sqlite3

from fastapi import HTTPException

CONSENT_VERSION = "2026-07-15"  # 의견 보내기(선택) 수집 항목 신설
MIN_AGE = 14

UNDER_AGE_MSG = "지금은 만 14세 이상만 가입할 수 있어요. 조금만 기다려줘 — 그때 꼭 다시 만나."


def parse_birth_date(birth_date: str) -> dt.date:
    """YYYY-MM-DD 검증 — 실패 시 HTTPException(400)."""
    try:
        d = dt.date.fromisoformat(birth_date)
    except (ValueError, TypeError):
        raise HTTPException(400, "생년월일을 확인해주세요")
    if not (dt.date(1900, 1, 1) <= d <= dt.date.today()):
        raise HTTPException(400, "생년월일을 확인해주세요")
    return d


def exact_age(birth: dt.date, today: dt.date | None = None) -> int:
    today = today or dt.date.today()
    return today.year - birth.year - ((today.month, today.day) < (birth.month, birth.day))

# 탈퇴 시 삭제할 사용자 데이터 테이블 (users 제외 — 마지막에 본체 삭제)
USER_DATA_TABLES = [
    "checkins", "messages", "missions", "acorn_log", "learnings",
    "wellbeing", "tales", "good_moments", "retros", "pet_needs",
    "murmurs", "user_context", "detection_review", "decor_items",
    "plus_waitlist", "polaroids", "anniversaries",
]


def validate_consent(birth_date: str, agree_terms: bool, agree_privacy: bool,
                     agree_sensitive: bool) -> dt.date:
    """동의·연령 검증 — 통과 시 생년월일 반환, 실패 시 HTTPException(400)."""
    if not (agree_terms and agree_privacy and agree_sensitive):
        raise HTTPException(
            400, "이용약관·개인정보·민감정보(감정 기록) 동의가 모두 필요해요"
        )
    birth = parse_birth_date(birth_date)
    if exact_age(birth) < MIN_AGE:
        raise HTTPException(400, UNDER_AGE_MSG)
    return birth


def record_consent(db: sqlite3.Connection, user_id: int, birth: dt.date) -> None:
    """동의 일시·버전 기록. 커밋은 호출자가."""
    db.execute(
        "UPDATE users SET birth_date = ?, birth_year = ?,"
        " consented_at = datetime('now','localtime'), consent_version = ? WHERE id = ?",
        (birth.isoformat(), birth.year, CONSENT_VERSION, user_id),
    )


def is_birthday_today(user: sqlite3.Row) -> bool:
    """오늘이 사용자 생일인지 (birth_date 미수집 레거시 계정은 False)."""
    bd = user["birth_date"] if "birth_date" in user.keys() else None
    if not bd:
        return False
    try:
        b = dt.date.fromisoformat(bd)
    except ValueError:
        return False
    today = dt.date.today()
    return (b.month, b.day) == (today.month, today.day)


def delete_user_completely(db: sqlite3.Connection, user_id: int) -> bool:
    """모든 데이터 완전 삭제 (개인정보 파기). 커밋 포함. 없는 유저면 False."""
    from app import photos
    photos.delete_all_for_user(user_id)  # 암호화 사진 파일까지 파기
    for t in USER_DATA_TABLES:
        db.execute(f"DELETE FROM {t} WHERE user_id=?", (user_id,))
    cur = db.execute("DELETE FROM users WHERE id=?", (user_id,))
    db.commit()
    return cur.rowcount > 0
