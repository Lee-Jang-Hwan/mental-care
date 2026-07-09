"""계정 공통 — 동의(연령 게이트) 기록과 완전 삭제 (admin·self 공용).

법적 근거:
- 만 14세 미만은 법정대리인 동의가 필요하므로 수집하지 않는다(연령 게이트).
  생년만 받으므로 보수적으로 계산: (올해 - 생년 - 1) ≥ 14 — 생일 전이어도 통과되는
  만 13세가 없도록 안전측.
- 동의는 일시·버전을 보존한다 (분쟁 시 입증).
"""
import datetime as dt
import sqlite3

from fastapi import HTTPException

CONSENT_VERSION = "2026-07-09"
MIN_AGE = 14

# 탈퇴 시 삭제할 사용자 데이터 테이블 (users 제외 — 마지막에 본체 삭제)
USER_DATA_TABLES = [
    "checkins", "messages", "missions", "acorn_log", "learnings",
    "wellbeing", "tales", "good_moments", "retros", "pet_needs",
    "murmurs", "user_context", "detection_review", "decor_items",
    "plus_waitlist",
]


def validate_consent(birth_year: int, agree_terms: bool, agree_privacy: bool,
                     agree_sensitive: bool) -> None:
    """동의·연령 검증 — 실패 시 HTTPException(400)."""
    if not (agree_terms and agree_privacy and agree_sensitive):
        raise HTTPException(
            400, "이용약관·개인정보·민감정보(감정 기록) 동의가 모두 필요해요"
        )
    year_now = dt.date.today().year
    if not (1900 <= birth_year <= year_now):
        raise HTTPException(400, "태어난 해를 확인해주세요")
    if year_now - birth_year - 1 < MIN_AGE:  # 보수적 만 나이 (생일 미고려 안전측)
        raise HTTPException(
            400,
            "지금은 만 14세 이상만 가입할 수 있어요. 조금만 기다려줘 — 그때 꼭 다시 만나."
        )


def record_consent(db: sqlite3.Connection, user_id: int, birth_year: int) -> None:
    """동의 일시·버전 기록. 커밋은 호출자가."""
    db.execute(
        "UPDATE users SET birth_year = ?, consented_at = datetime('now','localtime'),"
        " consent_version = ? WHERE id = ?",
        (birth_year, CONSENT_VERSION, user_id),
    )


def delete_user_completely(db: sqlite3.Connection, user_id: int) -> bool:
    """모든 데이터 완전 삭제 (개인정보 파기). 커밋 포함. 없는 유저면 False."""
    for t in USER_DATA_TABLES:
        db.execute(f"DELETE FROM {t} WHERE user_id=?", (user_id,))
    cur = db.execute("DELETE FROM users WHERE id=?", (user_id,))
    db.commit()
    return cur.rowcount > 0
