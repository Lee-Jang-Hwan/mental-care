"""신호 2층 — 반복·빈도 패턴 (PT 6장 '반복의 패턴' 정합 구현).

단발 판정(classify)이 놓치는 "며칠째 이어지는" 신호를 집계로 마킹한다.
⚠️ 내부 신호 전용 — 사용자에게 어떤 형태로도 노출·되읽기하지 않는다.
⚠️ 로그 전용 — 위기 라우팅/응답은 바뀌지 않는다 (detection_review와 동일 원칙).
마킹은 detection_review 큐에 남아 운영 검토·(추후 B2G) 연계 집계의 재료가 된다.
"""
import sqlite3

L2_WINDOW_DAYS = 7   # 집계 창
L2_THRESHOLD = 2     # 창 내 L2 회수 임계


def record_l2_repeat(db: sqlite3.Connection, user_id: int, ref_kind: str, ref_id: int) -> bool:
    """L2 위기 턴 발생 시 호출 — 7일 창에서 임계 도달 시 1일 1회 마킹.

    반환: 이번 호출로 마킹했는지. 커밋은 호출자가.
    """
    n = db.execute(
        "SELECT ("
        "  SELECT COUNT(*) FROM messages WHERE user_id = ? AND role = 'user'"
        "   AND route = 'crisis_l2'"
        "   AND created_at >= datetime('now','localtime', ?)"
        ") AS c",
        (user_id, f"-{L2_WINDOW_DAYS} days"),
    ).fetchone()["c"]
    if n < L2_THRESHOLD:
        return False
    marked_today = db.execute(
        "SELECT 1 FROM detection_review WHERE user_id = ?"
        " AND llm_flag = 'l2_repeat'"
        " AND date(created_at) = date('now','localtime') LIMIT 1",
        (user_id,),
    ).fetchone()
    if marked_today:
        return False
    db.execute(
        "INSERT INTO detection_review (user_id, ref_kind, ref_id, rule_route, llm_flag)"
        " VALUES (?, ?, ?, 'crisis_l2', 'l2_repeat')",
        (user_id, ref_kind, ref_id),
    )
    return True
