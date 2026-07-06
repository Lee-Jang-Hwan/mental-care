"""베타 지표 — DB에서 리텐션·사용 통계 집계 (개인 내용은 절대 복호화하지 않음, 카운트만).

사용: cd backend && .venv/bin/python scripts/beta_stats.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db.database import get_conn  # noqa: E402


def main() -> None:
    db = get_conn()

    def q(sql: str) -> int:
        return db.execute(sql).fetchone()[0]

    print("=" * 46)
    print("🌱 위미 베타 지표")
    print("=" * 46)
    print(f"가입자: {q('SELECT COUNT(*) FROM users')}명")
    dau_sql = "SELECT COUNT(DISTINCT user_id) FROM checkins WHERE date(created_at) = date('now','localtime')"
    wau_sql = "SELECT COUNT(DISTINCT user_id) FROM checkins WHERE created_at >= datetime('now','localtime','-7 days')"
    print(f"오늘 활성(DAU): {q(dau_sql)}명")
    print(f"7일 활성(WAU): {q(wau_sql)}명")

    # 가입 코호트별 D1/D7 리텐션 (체크인 기준)
    print("\n[리텐션 (가입일 코호트)]")
    rows = db.execute(
        """
        SELECT u.id,
          EXISTS(SELECT 1 FROM checkins c WHERE c.user_id = u.id
                 AND date(c.created_at) = date(u.created_at, '+1 day')) AS d1,
          EXISTS(SELECT 1 FROM checkins c WHERE c.user_id = u.id
                 AND date(c.created_at) BETWEEN date(u.created_at, '+5 day')
                 AND date(u.created_at, '+9 day')) AS d7
        FROM users u
        WHERE date(u.created_at) <= date('now', 'localtime', '-1 day')
        """
    ).fetchall()
    if rows:
        d1 = sum(r["d1"] for r in rows)
        d7 = sum(r["d7"] for r in rows)
        n = len(rows)
        print(f"  대상 {n}명 — D1: {d1}명 ({d1 * 100 // n}%) / D7(±2일): {d7}명 ({d7 * 100 // n}%)")
    else:
        print("  (아직 코호트 없음)")

    print("\n[기능 사용 (누적)]")
    for label, sql in [
        ("체크인", "SELECT COUNT(*) FROM checkins"),
        ("대화 턴", "SELECT COUNT(*) FROM messages WHERE role='user'"),
        ("미션 완료", "SELECT COUNT(*) FROM missions WHERE status='done'"),
        ("주간 회고", "SELECT COUNT(*) FROM retros"),
        ("오늘의 동화", "SELECT COUNT(*) FROM tales"),
        ("웰빙 체크", "SELECT COUNT(*) FROM wellbeing"),
        ("좋은 순간", "SELECT COUNT(*) FROM good_moments"),
        ("배움", "SELECT COUNT(*) FROM learnings"),
    ]:
        print(f"  {label}: {q(sql)}")

    print("\n[안전 (건수만 — 내용은 보지 않음)]")
    crisis_sql = "SELECT COUNT(*) FROM checkins WHERE route LIKE 'crisis%'"
    print(f"  위기 라우팅: {q(crisis_sql)}건")
    corr = q("SELECT COUNT(*) FROM checkins WHERE route = 'correction'")
    corr_chat = q("SELECT COUNT(*) FROM messages WHERE route = 'correction' AND role='user'")
    print(f"  교정 발동: 체크인 {corr}건 + 대화 {corr_chat}건")

    trend = db.execute(
        "SELECT date(created_at) AS d, ROUND(AVG(score), 1) AS avg_score, COUNT(*) AS n"
        " FROM wellbeing GROUP BY d ORDER BY d DESC LIMIT 6"
    ).fetchall()
    if trend:
        print("\n[웰빙 평균 (익명)]")
        for r in reversed(trend):
            print(f"  {r['d']}: {r['avg_score']}점 (n={r['n']})")
    db.close()


if __name__ == "__main__":
    main()
