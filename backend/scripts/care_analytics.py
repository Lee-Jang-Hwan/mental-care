"""개입 ↔ WHO-5 상관 리포트 (해자 B — 데이터 플라이휠 분석).

각 체크인의 개입(route·감지 왜곡)과, 그 뒤 사용자의 WHO-5 웰빙 변화를 잇는다.
"어떤 상태에 어떤 개입이 반응 좋았나"의 첫 신호 — 라우팅 최적화의 원료.

⚠️ 관찰 데이터일 뿐 인과 아님 (대조군·무작위배정 없음 → 평균회귀·기대효과 통제 불가).
   '상관 신호'로만 읽고, 라우팅 자동변경은 데이터 축적 후 별도 검증.
⚠️ 라벨·점수만 사용 — 대화·감정 원문은 건드리지 않는다 (프라이버시).

실행: .venv/bin/python scripts/care_analytics.py
"""
import json
import sqlite3
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.config import settings  # noqa: E402


def _rows(conn: sqlite3.Connection):
    """(user_id, 체크인시각, route, distortions[], 직후 첫 WHO-5, 그 전 WHO-5) 산출.

    개입 '직후'란 체크인 이후 최초로 제출된 웰빙 응답. 그 직전 응답과의 delta로
    '이 개입 뒤 웰빙이 어떻게 움직였나'를 근사한다.
    """
    checkins = conn.execute(
        "SELECT user_id, created_at, route, signals FROM checkins ORDER BY user_id, created_at"
    ).fetchall()
    wb = defaultdict(list)
    for r in conn.execute(
        "SELECT user_id, score, created_at FROM wellbeing ORDER BY user_id, created_at"
    ):
        wb[r["user_id"]].append((r["created_at"], r["score"]))

    out = []
    for c in checkins:
        scores = wb.get(c["user_id"], [])
        after = next((s for (t, s) in scores if t > c["created_at"]), None)
        before = None
        for (t, s) in scores:
            if t <= c["created_at"]:
                before = s
            else:
                break
        if after is None or before is None:
            continue  # 개입 전후 웰빙 둘 다 있어야 delta 계산
        try:
            distortions = json.loads(c["signals"] or "{}").get("distortions") or []
        except (json.JSONDecodeError, TypeError):
            distortions = []
        out.append((c["route"] or "normal", distortions, after - before))
    return out


def main() -> None:
    conn = sqlite3.connect(settings.DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        data = _rows(conn)
    finally:
        conn.close()

    if not data:
        print("아직 상관을 낼 데이터가 없어요 (개입 전후로 WHO-5 응답이 둘 다 있는 체크인 필요).")
        return

    by_route = defaultdict(list)
    by_distortion = defaultdict(list)
    for route, distortions, delta in data:
        by_route[route].append(delta)
        for d in distortions:
            by_distortion[d].append(delta)

    def line(label: str, deltas: list[int]) -> str:
        avg = sum(deltas) / len(deltas)
        return f"  {label:<16} n={len(deltas):<3} 평균 WHO-5 변화 {avg:+.1f}"

    print(f"=== 개입 ↔ WHO-5 상관 (표본 {len(data)}) ===")
    print("※ 관찰 상관일 뿐 인과 아님 — 신호로만 읽을 것\n")
    print("[라우팅별]")
    for route, deltas in sorted(by_route.items(), key=lambda kv: -len(kv[1])):
        print(line(route, deltas))
    if by_distortion:
        print("\n[감지된 인지왜곡별]")
        for d, deltas in sorted(by_distortion.items(), key=lambda kv: -len(kv[1])):
            print(line(d, deltas))


if __name__ == "__main__":
    main()
