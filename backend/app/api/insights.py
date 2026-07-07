"""패턴 노티싱 (A3) — 펫이 알아챈 것들. 케어의 가시화.

근거: 전략보고 §진단③ "상담자가 하는 일의 절반은 패턴을 비춰주는 것".
전부 규칙 기반(LLM 없음) — 빠르고, 틀리지 않고, 원문 텍스트를 읽지 않는다
(감정 라벨·태그·신호 카운트만 사용).
"""
import sqlite3

from fastapi import APIRouter, Depends

from app.auth.deps import get_current_user, get_db

router = APIRouter(prefix="/insights", tags=["insights"])


def _self_criticism_count(db: sqlite3.Connection, user_id: int, frm: str, to: str) -> int:
    """기간 내 자기비하 신호 수 (체크인+대화, 내용은 안 봄 — 신호 플래그만)."""
    total = 0
    for table in ("checkins", "messages"):
        row = db.execute(
            f"SELECT COUNT(*) AS c FROM {table}"
            " WHERE user_id = ? AND json_extract(signals, '$.self_criticism') = 1"
            f" AND created_at >= datetime('now', 'localtime', ?)"
            f" AND created_at < datetime('now', 'localtime', ?)",
            (user_id, frm, to),
        ).fetchone()
        total += row["c"] or 0
    return total


@router.get("")
def get_insights(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    uid = user["id"]
    out: list[dict] = []

    # ① 무거운 날 ↔ 맥락 연결 (최근 14일, 부정 체크인의 최다 태그 3회 이상)
    row = db.execute(
        "SELECT context_tag, COUNT(*) AS c FROM checkins"
        " WHERE user_id = ? AND valence < 0 AND context_tag IS NOT NULL"
        " AND created_at >= datetime('now', 'localtime', '-14 days')"
        " GROUP BY context_tag ORDER BY c DESC LIMIT 1",
        (uid,),
    ).fetchone()
    if row and row["c"] >= 3:
        out.append({
            "icon": "🌧️",
            "text": f"요즘 마음이 무거운 날엔 '{row['context_tag']}' 얘기가 자주 있었어.",
        })

    # ② 자기비하 추세 — 이번 7일 vs 그 전 7일 (충분한 표본일 때만)
    prev = _self_criticism_count(db, uid, "-14 days", "-7 days")
    now = _self_criticism_count(db, uid, "-7 days", "+1 day")
    if prev >= 3 and now < prev:
        out.append({
            "icon": "💛",
            "text": "스스로를 깎아내리는 말이 지난주보다 줄었어. 나, 그거 알아챘다?",
        })

    # ③ 긍정 흐름 — 이번 7일 vs 그 전 7일 긍정 비율 (각 3건 이상)
    def ratio(frm: str, to: str) -> tuple[float, int]:
        r = db.execute(
            "SELECT COUNT(*) AS total,"
            " SUM(CASE WHEN valence > 0 THEN 1 ELSE 0 END) AS pos"
            " FROM checkins WHERE user_id = ?"
            " AND created_at >= datetime('now', 'localtime', ?)"
            " AND created_at < datetime('now', 'localtime', ?)",
            (uid, frm, to),
        ).fetchone()
        total = r["total"] or 0
        return ((r["pos"] or 0) / total if total else 0.0, total)

    prev_ratio, prev_n = ratio("-14 days", "-7 days")
    now_ratio, now_n = ratio("-7 days", "+1 day")
    if prev_n >= 3 and now_n >= 3:
        if now_ratio > prev_ratio + 0.15:
            out.append({"icon": "🌱", "text": "지난주보다 좋은 날이 늘고 있어. 나도 느껴져."})
        elif now_ratio < prev_ratio - 0.15:
            out.append({"icon": "🫂", "text": "요즘 조금 무거운 흐름이야. 그래도 내가 옆에 있을게."})

    # ④ 가장 자주 온 감정 (최근 14일, 3회 이상)
    row = db.execute(
        "SELECT emotion, COUNT(*) AS c FROM checkins"
        " WHERE user_id = ? AND created_at >= datetime('now', 'localtime', '-14 days')"
        " GROUP BY emotion ORDER BY c DESC LIMIT 1",
        (uid,),
    ).fetchone()
    if row and row["c"] >= 3:
        out.append({
            "icon": "🫧",
            "text": f"지난 2주 동안 '{row['emotion']}'(이)가 제일 자주 다녀갔어. ({row['c']}번)",
        })

    # ⑤ 함께한 날 (누적 — 항상 하나는 보이게)
    days = db.execute(
        "SELECT COUNT(DISTINCT date(created_at)) AS d FROM checkins WHERE user_id = ?",
        (uid,),
    ).fetchone()["d"]
    if days > 0:
        out.append({"icon": "🌲", "text": f"우리가 함께 마음을 기록한 날, 벌써 {days}일이야."})

    return out
