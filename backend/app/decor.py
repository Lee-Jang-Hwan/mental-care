"""숲 장식 = 기억 오브젝트 (해자 A — 관계 전환비용).

장식은 '언제·어떤 마음에서 온 것'을 담는다. 탭하면 그날을 되짚는다.
- earned: 의미 있는 순간에 자동 지급 (좋았던 날의 꽃, 힘든 날을 지난 랜턴)
- bought: 도토리 구매

⚠️ 케어-안전: earned는 언제나 '지나온 것에 대한 인정'이지, 안 왔다고 주는 벌칙이 아니다.
   cap이 차면 조용히 스킵(문구 없음). emotion·note는 라벨 유래(원문 아님).
"""
import sqlite3

from app import acorns

# earned 전용 오브젝트 — 구매 불가, 의미 있는 순간에만 (타입: 최대 개수)
EARNED_ONLY: dict[str, int] = {
    "cake": 5,  # 🎂 생일 케이크 — 연 1회, 함께한 생일의 기록
}


def list_items(db: sqlite3.Connection, user_id: int) -> list[dict]:
    rows = db.execute(
        "SELECT id, type, source, emotion, note, pos_x AS x, pos_y AS y, created_at"
        " FROM decor_items WHERE user_id = ? ORDER BY id",
        (user_id,),
    ).fetchall()
    return [dict(r) for r in rows]


def count_of(db: sqlite3.Connection, user_id: int, type_: str) -> int:
    return db.execute(
        "SELECT COUNT(*) AS c FROM decor_items WHERE user_id = ? AND type = ?",
        (user_id, type_),
    ).fetchone()["c"]


def _insert(db, user_id, type_, source, emotion, note) -> None:
    db.execute(
        "INSERT INTO decor_items (user_id, type, source, emotion, note)"
        " VALUES (?, ?, ?, ?, ?)",
        (user_id, type_, source, emotion, note),
    )


def buy(db: sqlite3.Connection, user_id: int, type_: str) -> bool:
    """도토리로 구매. 성공 시 True. cap 초과·잔액 부족이면 False. 커밋은 호출자가."""
    if type_ not in acorns.DECOR_CATALOG:
        return False
    cost, max_count = acorns.DECOR_CATALOG[type_]
    if count_of(db, user_id, type_) >= max_count:
        return False
    if not acorns.spend(db, user_id, cost, "decorate"):
        return False
    _insert(db, user_id, type_, "bought", None, None)
    return True


def earn(
    db: sqlite3.Connection,
    user_id: int,
    type_: str,
    emotion: str | None = None,
    note: str | None = None,
) -> dict | None:
    """의미 있는 순간에 장식 지급. cap이 차면 None(조용히 스킵). 커밋은 호출자가."""
    if type_ in acorns.DECOR_CATALOG:
        max_count = acorns.DECOR_CATALOG[type_][1]
    elif type_ in EARNED_ONLY:
        max_count = EARNED_ONLY[type_]
    else:
        return None
    if count_of(db, user_id, type_) >= max_count:
        return None
    _insert(db, user_id, type_, "earned", emotion, note)
    return {"type": type_, "note": note}


def earn_birthday_cake(db: sqlite3.Connection, user_id: int, birth: "str") -> dict | None:
    """생일 케이크 — 올해 아직 못 받았을 때만 (연 1회). 커밋은 호출자가."""
    got = db.execute(
        "SELECT 1 FROM decor_items WHERE user_id = ? AND type = 'cake'"
        " AND strftime('%Y', created_at) = strftime('%Y', 'now', 'localtime')",
        (user_id,),
    ).fetchone()
    if got:
        return None
    import datetime as dt
    age = dt.date.today().year - dt.date.fromisoformat(birth).year
    return earn(db, user_id, "cake", None, f"함께한 {age}번째 생일")


# 감정 → 지급할 기억 오브젝트 (하루 첫 체크인에서만, 케어-안전 프레이밍)
def earned_for_checkin(
    db: sqlite3.Connection, user_id: int, emotion: str, valence: int, intensity: int
) -> dict | None:
    """하루의 첫 체크인이 남기는 표식.

    - 힘들었던 날을 체크인으로 지난 것 → 랜턴 ('그 밤을 지난 자리')
    - 좋았던 날 → 꽃 ('좋았던 날의 꽃')
    - 그 외(잔잔·중립)는 남기지 않는다(의미 희석 방지).
    """
    if valence < 0 and intensity >= 4:
        return earn(db, user_id, "lantern", emotion, "힘든 날을 지나온 자리")
    if valence > 0:
        return earn(db, user_id, "flower", emotion, "좋았던 날의 꽃")
    return None
