"""도토리 경제 — 돌봄 행위가 화폐가 된다 (전략: 펫 3엔진 중 '성취').

원칙(확정_전략결정 §4 위임 파라미터):
- 적립: 케어 행위당 +1 (체크인·후속대화 첫 턴·미션 완료) / **일 상한 5개** (과몰입 방지)
- 사용: 간식 주기(1), 숲 장식(2~8) — 케어 품질과 무관한 재미 요소에만
"""
import sqlite3
import zlib

DAILY_EARN_CAP = 5

# 숲 장식 카탈로그 — {타입: (가격, 최대 개수)}
DECOR_CATALOG: dict[str, tuple[int, int]] = {
    "flower": (2, 4),    # 🌼 들꽃
    "mushroom": (3, 3),  # 🍄 버섯
    "lantern": (5, 2),   # 🏮 랜턴
    "pond": (8, 1),      # 🪷 연못
}

TREAT_COST = 1
TREAT_REACTIONS = [
    "와아, 이거 내가 제일 좋아하는 건데! 냠냠",
    "헤헤 잘 먹겠습니다~ 오물오물",
    "달콤하다... 너랑 같이 먹으니까 더 맛있어",
    "냠냠, 힘이 몽글몽글 솟아나!",
    "이 맛이야~ 고마워, 최고다 진짜",
]


def balance(db: sqlite3.Connection, user_id: int) -> int:
    row = db.execute(
        "SELECT COALESCE(SUM(amount), 0) AS b FROM acorn_log WHERE user_id = ?",
        (user_id,),
    ).fetchone()
    return row["b"]


def earned_today(db: sqlite3.Connection, user_id: int) -> int:
    row = db.execute(
        "SELECT COALESCE(SUM(amount), 0) AS e FROM acorn_log"
        " WHERE user_id = ? AND amount > 0"
        " AND date(created_at) = date('now', 'localtime')",
        (user_id,),
    ).fetchone()
    return row["e"]


def award(db: sqlite3.Connection, user_id: int, reason: str) -> bool:
    """케어 행위 +1 (일 상한 내에서만). 커밋은 호출자가."""
    if earned_today(db, user_id) >= DAILY_EARN_CAP:
        return False
    db.execute(
        "INSERT INTO acorn_log (user_id, amount, reason) VALUES (?, 1, ?)",
        (user_id, reason),
    )
    return True


def spend(db: sqlite3.Connection, user_id: int, cost: int, reason: str) -> bool:
    """잔액 내 사용. 커밋은 호출자가."""
    if balance(db, user_id) < cost:
        return False
    db.execute(
        "INSERT INTO acorn_log (user_id, amount, reason) VALUES (?, ?, ?)",
        (user_id, -cost, reason),
    )
    return True


def treat_reaction(user_id: int, nth: int) -> str:
    """간식 반응 — 결정적 로테이션 (같은 순서엔 같은 반응)."""
    idx = zlib.crc32(f"{user_id}:{nth}".encode()) % len(TREAT_REACTIONS)
    return TREAT_REACTIONS[idx]
