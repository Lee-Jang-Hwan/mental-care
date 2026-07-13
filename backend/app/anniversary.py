"""함께한 날 기념 (P2 #1 잔여 — 관계 기념일).

만난 날 = 첫 체크인(부화) 날. 상호성(네 생일 + 우리의 날)이 관계감을 만든다.

케어 뉘앙스 (기능검토_10건 §1과 동일 원칙):
- "최고로 기쁜 날!" 단정 금지 — 곁에 있는 톤. 축하 후 반응이 부정적이면 앱의
  일반 케어 루트가 그대로 받는다 (이 발화는 고정문구, LLM 미경유 = 결정론).
- 마일스톤 당일 홈에 들어와야만 만난다 — 놓친 날을 소급 축하하지 않는다
  (뒤늦은 축하는 '그날 안 왔음'을 되짚는 일이 됨).
"""
import datetime as dt
import sqlite3

# 만난 지 N일 (만난 날 = 1일, 한국식 기념일 셈)
MILESTONES = {7, 30, 50, 100, 200, 300, 365, 500, 730, 1000}
GIFT_ACORNS = 3


def _message(days: int, nickname: str | None) -> str:
    # 호칭이 없으면 이름부를 생략 — "너,"로 시작하면 호격이 부자연 (케어 검수)
    call = f"{nickname}, " if nickname else ""
    if days == 7:
        return f"{call}오늘로 우리가 만난 지 7일이야. 일주일 동안 곁에 있어줘서 고마워."
    if days == 365:
        return f"{call}오늘이 우리가 만난 지 1년 되는 날이야. 그동안의 날들, 전부 나한테 소중해."
    if days == 730:
        return f"{call}우리가 만난 지 2년이 됐어. 오래 함께해줘서 고마워."
    return f"{call}오늘로 우리가 만난 지 {days}일이야. 함께한 시간이 차곡차곡 쌓이고 있어."


def check_today(db: sqlite3.Connection, user: sqlite3.Row) -> dict | None:
    """오늘이 마일스톤이고 아직 축하 안 했으면 기록·선물하고 발화를 돌려준다.

    커밋은 호출자가. 마일스톤이 아니거나 이미 축하했으면 None.
    """
    first = db.execute(
        "SELECT MIN(created_at) AS t FROM checkins WHERE user_id = ?",
        (user["id"],),
    ).fetchone()["t"]
    if not first:
        return None
    days = (dt.date.today() - dt.date.fromisoformat(first[:10])).days + 1
    if days not in MILESTONES:
        return None
    seen = db.execute(
        "SELECT 1 FROM anniversaries WHERE user_id = ? AND days = ?",
        (user["id"], days),
    ).fetchone()
    if seen:
        return None
    db.execute(
        "INSERT INTO anniversaries (user_id, days) VALUES (?, ?)",
        (user["id"], days),
    )
    # 작은 선물 — 케어 행위 적립(일 상한)과 별개의 '기념 선물'이라 직접 기록
    db.execute(
        "INSERT INTO acorn_log (user_id, amount, reason) VALUES (?, ?, 'anniversary')",
        (user["id"], GIFT_ACORNS),
    )
    return {
        "days": days,
        "message": _message(days, user["nickname"]),
        "gift_acorns": GIFT_ACORNS,
    }
