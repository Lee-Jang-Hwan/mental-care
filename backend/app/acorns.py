"""도토리 경제 — 돌봄 행위가 화폐가 된다 (전략: 펫 3엔진 중 '성취').

원칙(확정_전략결정 §4 위임 파라미터):
- 적립: 케어 행위당 +1 (체크인·후속대화 첫 턴·미션 완료) / **일 상한 5개** (과몰입 방지)
- 사용: 간식 주기(1), 숲 장식(2~8) — 케어 품질과 무관한 재미 요소에만
"""
import sqlite3
import zlib

DAILY_EARN_CAP = 5

# 성장 단계 — 누적 돌봄 포인트(평생 적립 도토리, 사용해도 안 줄어듦)
# 알은 첫 돌봄 행위로 바로 부화 (온보딩의 마법 순간)
GROWTH_STAGES: list[tuple[str, int]] = [
    ("알", 0),
    ("아기", 1),
    ("어린이", 15),
    ("어른", 60),
    ("빛나는", 150),
]

# 숲 장식 카탈로그 — {타입: (가격, 최대 개수)}
DECOR_CATALOG: dict[str, tuple[int, int]] = {
    "flower": (2, 4),    # 🌼 들꽃
    "mushroom": (3, 3),  # 🍄 버섯
    "lantern": (5, 2),   # 🏮 랜턴
    "pond": (8, 1),      # 🪷 연못
}

TREAT_COST = 1
TREAT_BASKET_MAX = 5  # 바구니 최대 — 쟁여두기 과몰입 방지

# 오늘 첫 간식 답례 — 벌 없이 보상만 (다마고치식 압박 금지 원칙)
TREAT_GIFT_LINE = "헤헤, 잘 먹었습니다! …이 잎사귀, 오늘 숲에서 제일 반짝이던 건데 — 너 가져!"

# 간식 먹은 날 혼잣말 — 기억으로 남는 간식 (하루 1개, 날짜 로테이션)
TREAT_MURMURS = [
    "아까 그 간식, 아직 입안이 달콤해",
    "오늘 받은 간식 생각하면 자꾸 웃음이 나",
    "간식 먹었더니 괜히 콧노래가 나와~",
]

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


def award(db: sqlite3.Connection, user_id: int, reason: str, amount: int = 1) -> bool:
    """케어 행위 적립 (일 상한 내로 잘라서). 커밋은 호출자가."""
    room = DAILY_EARN_CAP - earned_today(db, user_id)
    grant = min(amount, room)
    if grant <= 0:
        return False
    db.execute(
        "INSERT INTO acorn_log (user_id, amount, reason) VALUES (?, ?, ?)",
        (user_id, grant, reason),
    )
    return True


def growth_points(db: sqlite3.Connection, user_id: int) -> int:
    """평생 적립 합 — 성장 연료 (사용액과 무관)."""
    row = db.execute(
        "SELECT COALESCE(SUM(amount), 0) AS p FROM acorn_log"
        " WHERE user_id = ? AND amount > 0",
        (user_id,),
    ).fetchone()
    return row["p"]


def stage_for(points: int) -> int:
    """포인트 → 단계 인덱스 (0=알 ~ 4=빛나는)."""
    idx = 0
    for i, (_, need) in enumerate(GROWTH_STAGES):
        if points >= need:
            idx = i
    return idx


def growth_info(db: sqlite3.Connection, user_id: int) -> dict:
    points = growth_points(db, user_id)
    stage = stage_for(points)
    next_at = GROWTH_STAGES[stage + 1][1] if stage + 1 < len(GROWTH_STAGES) else None
    return {
        "points": points,
        "stage": stage,
        "label": GROWTH_STAGES[stage][0],
        "next_at": next_at,
    }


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


def treat_murmur(user_id: int, day: str) -> str:
    """간식 먹은 날의 혼잣말 — 날짜별 결정적 로테이션."""
    idx = zlib.crc32(f"{user_id}:{day}".encode()) % len(TREAT_MURMURS)
    return TREAT_MURMURS[idx]
