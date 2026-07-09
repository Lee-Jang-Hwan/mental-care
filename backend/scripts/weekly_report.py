"""베타 주간 리포트 — 매주 지표를 docs/베타_주간리포트.md에 적립하고 커밋.

LaunchAgent kr.wemii.weeklyreport가 매주 월요일 아침 실행.
수동 실행: .venv/bin/python scripts/weekly_report.py
개인 내용은 절대 복호화하지 않음 — 카운트·라벨만 (beta_stats와 동일 원칙).
"""
import datetime as dt
import io
import subprocess
import sys
from contextlib import redirect_stdout
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
REPO = BACKEND.parent
REPORT = REPO / "docs" / "베타_주간리포트.md"
sys.path.insert(0, str(BACKEND))

from app.db.database import get_conn  # noqa: E402


def _capture(script: str) -> str:
    """지표 스크립트를 같은 인터프리터로 실행해 출력 캡처."""
    r = subprocess.run(
        [sys.executable, str(BACKEND / "scripts" / script)],
        capture_output=True, text=True, timeout=120,
    )
    return (r.stdout or r.stderr).strip()


def _plus_stats() -> str:
    db = get_conn()
    try:
        n = db.execute("SELECT COUNT(*) FROM plus_waitlist").fetchone()[0]
        users = db.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        avg = db.execute(
            "SELECT ROUND(AVG(price_pick)) FROM plus_waitlist WHERE price_pick IS NOT NULL"
        ).fetchone()[0]
        rate = f" ({n / users:.0%} of 가입자)" if users else ""
        return f"플러스 사전등록: {n}명{rate}" + (f" / 가격의향 평균 ₩{avg:.0f}" if avg else "")
    finally:
        db.close()


def main() -> None:
    today = dt.date.today()
    week = today.isocalendar()
    section = [
        f"\n## {today} (W{week.week})\n",
        "```",
        _capture("beta_stats.py"),
        "",
        _plus_stats(),
        "```",
        "```",
        _capture("care_analytics.py"),
        "```",
    ]
    if not REPORT.exists():
        REPORT.write_text(
            "# 📈 베타 주간 리포트 (자동 적립)\n\n"
            "> LaunchAgent kr.wemii.weeklyreport — 매주 월요일 아침 자동 실행.\n"
            "> 해석·비교가 필요하면 Claude에게 이 파일을 읽혀 요약을 요청할 것.\n",
            encoding="utf-8",
        )
    with open(REPORT, "a", encoding="utf-8") as f:
        f.write("\n".join(section) + "\n")
    print(f"리포트 적립: {REPORT} ({today})")

    # 커밋 (repo 컨벤션: docs는 main 직접)
    subprocess.run(["git", "-C", str(REPO), "add", str(REPORT)], check=False)
    subprocess.run(
        ["git", "-C", str(REPO), "commit", "--quiet", "-m",
         f"docs: 베타 주간 리포트 {today} (자동)"],
        check=False,
    )


if __name__ == "__main__":
    main()
