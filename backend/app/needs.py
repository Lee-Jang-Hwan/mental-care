"""필요 표출 — 펫의 필요 = 사용자가 자신에게 해주지 못하는 필요 (투영 돌봄의 심장).

근거: 전략보고_투영돌봄_마스터플랜 §3-3 층2.
사람은 자기 필요는 무시해도 아끼는 존재의 부탁은 들어준다 — 돌봄의 연습 → 내면화.

원칙:
- 하루 1개만, 그날 안에는 같은 필요 유지 (pet_needs 테이블에 고정)
- '아는 척'의 경계: 함께 있었던 것(체크인·대화 시각·감정)만 안다.
  수면 부족도 "요즘 밤이 길다"처럼 간접 표현 (확정 파라미터: 안전측)
"""
import sqlite3
import zlib

# 필요 종류별 대사 뱅크 (날짜×유저로 결정적 선택)
NEED_LINES: dict[str, list[str]] = {
    "sleep": [  # 새벽 활동 반복 → 잠의 필요를 '펫이' 느낀다
        "하암… 요즘 밤이 길다. 나 오늘은 일찍 자보려고.",
        "달을 너무 오래 봤더니 졸리네… 오늘은 폭 잘래.",
    ],
    "walk": [   # 부정 감정 연속 → 행동활성화를 '부탁'으로
        "나 산책 가고 싶어. 바람 쐬면 기분이 나아지거든. 같이 갈래?",
        "숲 끝까지 걸어보고 싶은 날이야. 손 잡고 가자.",
    ],
    "sweet": [  # 긍정 장기 부재 → 즐거움의 필요
        "맛있는 거 먹고 싶다… 달콤한 거. 너도 같이 먹으면 좋겠다.",
        "오랜만에 신나는 거 하고 싶어! 작은 거라도.",
    ],
}


def _pick(kind: str, user_id: int, date_key: str) -> str:
    bank = NEED_LINES[kind]
    return bank[zlib.crc32(f"{user_id}:{date_key}".encode()) % len(bank)]


def _detect(db: sqlite3.Connection, user_id: int) -> str | None:
    """신호 감지 — 우선순위: 잠 > 산책 > 달콤함."""
    # ① 잠: 최근 3일 중 2일 이상 새벽(0~4시) 활동
    row = db.execute(
        "SELECT COUNT(DISTINCT date(created_at)) AS d FROM ("
        "  SELECT created_at FROM checkins WHERE user_id = :u"
        "  UNION ALL SELECT created_at FROM messages WHERE user_id = :u"
        ") WHERE created_at >= datetime('now', 'localtime', '-3 days')"
        "  AND CAST(strftime('%H', created_at) AS INTEGER) < 5",
        {"u": user_id},
    ).fetchone()
    if row["d"] >= 2:
        return "sleep"

    # ② 산책: 최근 2일 연속, 그날 체크인의 과반이 부정(valence<0)
    days = db.execute(
        "SELECT date(created_at) AS day,"
        "  SUM(CASE WHEN valence < 0 THEN 1 ELSE 0 END) AS neg, COUNT(*) AS total"
        " FROM checkins WHERE user_id = ?"
        "  AND created_at >= datetime('now', 'localtime', '-2 days')"
        " GROUP BY day",
        (user_id,),
    ).fetchall()
    if len(days) >= 2 and all(d["neg"] * 2 > d["total"] for d in days):
        return "walk"

    # ③ 달콤함: 최근 7일 기록은 있는데 긍정(valence>0)이 하나도 없음
    row = db.execute(
        "SELECT COUNT(*) AS total,"
        "  SUM(CASE WHEN valence > 0 THEN 1 ELSE 0 END) AS pos"
        " FROM checkins WHERE user_id = ?"
        "  AND created_at >= datetime('now', 'localtime', '-7 days')",
        (user_id,),
    ).fetchone()
    if (row["total"] or 0) >= 3 and (row["pos"] or 0) == 0:
        return "sweet"
    return None


def today_need(db: sqlite3.Connection, user_id: int) -> dict | None:
    """오늘의 필요 (하루 1개 고정). 없으면 None. 커밋은 호출자가."""
    cached = db.execute(
        "SELECT kind FROM pet_needs WHERE user_id = ?"
        " AND need_date = date('now', 'localtime')",
        (user_id,),
    ).fetchone()
    if cached:
        kind = cached["kind"]
    else:
        kind = _detect(db, user_id) or "none"
        db.execute(
            "INSERT INTO pet_needs (user_id, need_date, kind) VALUES"
            " (?, date('now', 'localtime'), ?)",
            (user_id, kind),
        )
    if kind == "none":
        return None
    date_key = db.execute("SELECT date('now', 'localtime') AS d").fetchone()["d"]
    return {"kind": kind, "text": _pick(kind, user_id, date_key)}
