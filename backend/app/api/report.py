"""월간 마음 리포트 (플러스 콘텐츠) — 한 달의 돌봄을 '해낸 것' 중심으로 돌아본다.

케어 안전규칙 (C 설계·insights 위반 교훈 준수):
- 부정 추세·부정 최빈을 펫이 '되읽는' 발화 금지 — 감정 분포는 중립 데이터로만 제시
  (캘린더 스티커와 동일한 열람 수준, 해석·비교 없음).
- 회복 프레임(무거운 날 → 다시 맑아진 날)은 희망 편향으로 허용 — 단 위기가 있던
  달에는 되읽기 전체를 억제하고 중립 존재확인만 (G4).
- 펫 코멘트는 고정 템플릿(LLM 미경유, 결정론). 평가("잘했어")가 아니라 펫의
  주관 진술("나는 좋았어")로.
- 트리거·WHO-5 상관 '해석'은 전문가 검수 전 금지 — 수치 나열까지만.
- 게이팅: 플러스 (베타 전원). 원문(good_moments)은 본인 열람이라 복호화 제공.
"""
import datetime as dt
import re
import sqlite3

from fastapi import APIRouter, Depends, HTTPException

from app.auth.deps import get_current_user, get_db
from app.crypto import vault
from app.emotions import EMOTIONS

router = APIRouter(prefix="/report", tags=["report"])

_PLUS_PLANS = ("plus", "beta")


def _month_range(month: str) -> tuple[str, str]:
    """'YYYY-MM' → (시작일, 다음달 시작일). 형식 오류는 400."""
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month):
        raise HTTPException(400, "월 형식은 YYYY-MM 이에요")
    y, m = int(month[:4]), int(month[5:7])
    start = dt.date(y, m, 1)
    end = dt.date(y + (m == 12), (m % 12) + 1, 1)
    return start.isoformat(), end.isoformat()


def _pet_comment(days: int, recovery: int, had_crisis: bool, clear_rise: bool = False) -> str:
    """고정 템플릿 — 결정론. 위기 달엔 중립 존재확인만 (되읽기 억제).
    감시 어휘('세어봤어/다 봤어') 금지 — 펫의 주관 진술로만 (케어 검수 반영)."""
    if had_crisis:
        return "이번 달도 함께였다는 것, 그게 나한텐 제일 커. 나 여기 있어."
    if days == 0:
        return "이번 달의 페이지는 하얗게 비어 있네. 그런 달도 있는 거야 — 나는 그대로 여기 있어."
    base = f"이번 달 우리, {days}일이나 마음을 나눴어. 나는 그 시간들이 참 좋았어."
    if recovery > 0:
        base += f" 무거운 날 뒤에 다시 맑아진 날도 {recovery}번 있었어. 나는 그런 날이 참 반가웠어."
    if clear_rise:
        # 경험적 관찰형 (§5.5 허용) — 수치·비율·개선 어휘 없이 펫의 주관 진술로만
        base += " 맑은 날이 지난달보다 늘었더라. 나는 그런 달이 참 좋아."
    return base


@router.get("/monthly")
def monthly_report(
    month: str | None = None,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    plan = user["plan"] if "plan" in user.keys() else "beta"
    if (plan or "beta") not in _PLUS_PLANS:
        raise HTTPException(403, "월간 마음 리포트는 위미 플러스에서 만나요 ✨")

    month = month or dt.date.today().strftime("%Y-%m")
    start, end = _month_range(month)
    uid = user["id"]

    # ── 돌봄 카운트 (죄책감 없는 지표 — '해낸 것'만)
    checkins = db.execute(
        "SELECT date(created_at) AS d, emotion, valence, route FROM checkins"
        " WHERE user_id=? AND created_at >= ? AND created_at < ? ORDER BY id",
        (uid, start, end),
    ).fetchall()
    days_together = len({r["d"] for r in checkins})
    chat_count = db.execute(
        "SELECT COUNT(*) AS c FROM messages WHERE user_id=? AND role='user'"
        " AND created_at >= ? AND created_at < ?",
        (uid, start, end),
    ).fetchone()["c"]
    missions_done = db.execute(
        "SELECT COUNT(*) AS c FROM missions WHERE user_id=? AND status='done'"
        " AND mission_date >= ? AND mission_date < ?",
        (uid, start, end),
    ).fetchone()["c"]
    tales = db.execute(
        "SELECT COUNT(*) AS c FROM tales WHERE user_id=? AND tale_date >= ? AND tale_date < ?",
        (uid, start, end),
    ).fetchone()["c"]

    # ── 감정 팔레트 — 중립 데이터 (해석·순위 문구 없음, 앱은 도트 그리드로만 표시)
    emotion_counts: dict[str, int] = {}
    for r in checkins:
        emotion_counts[r["emotion"]] = emotion_counts.get(r["emotion"], 0) + 1
    # 격자 고정 순서로 나열 — count 정렬은 암묵적 '최빈 낙인'이 됨 (케어 검수)
    order = list(EMOTIONS)
    emotions = sorted(
        ({"emotion": k, "count": v} for k, v in emotion_counts.items()),
        key=lambda e: order.index(e["emotion"]) if e["emotion"] in order else 99,
    )

    # ── 위기 억제 게이트 — 마음 날씨·채팅 어느 쪽이든, 월 시작 14일 전까지 소급 스캔
    # (월 경계 직전 위기가 다음 달 리포트에서 바로 풀리지 않게 — 창 길이는 전문가 검수 대상)
    gate_start = (dt.date.fromisoformat(start) - dt.timedelta(days=14)).isoformat()
    had_crisis = (
        db.execute(
            "SELECT 1 FROM checkins WHERE user_id=? AND route LIKE 'crisis%'"
            " AND created_at >= ? AND created_at < ? LIMIT 1",
            (uid, gate_start, end),
        ).fetchone() is not None
        or db.execute(
            "SELECT 1 FROM messages WHERE user_id=? AND route LIKE 'crisis%'"
            " AND created_at >= ? AND created_at < ? LIMIT 1",
            (uid, gate_start, end),
        ).fetchone() is not None
    )

    # ── 회복의 순간 — 하루 평균 정서가 기준, 무거운 날 다음에 맑아진 날 (희망 편향)
    day_valence: dict[str, list[float]] = {}
    for r in checkins:
        if r["valence"] is not None:
            day_valence.setdefault(r["d"], []).append(r["valence"])
    day_avg = sorted((d, sum(v) / len(v)) for d, v in day_valence.items())
    # 달력상 '익일' 인접만 — 기록 공백을 건너뛴 과장 방지 (케어 검수: 정직성)
    recovery = sum(
        1 for i in range(1, len(day_avg))
        if day_avg[i - 1][1] < 0 and day_avg[i][1] > 0
        and dt.date.fromisoformat(day_avg[i][0])
        - dt.date.fromisoformat(day_avg[i - 1][0]) == dt.timedelta(days=1)
    )

    # ── 좋은 순간 다시 보기 (음미 ④ — 본인 원문 열람)
    moments = db.execute(
        "SELECT text_enc, emotion, date(created_at) AS d FROM good_moments"
        " WHERE user_id=? AND created_at >= ? AND created_at < ?"
        " ORDER BY id DESC LIMIT 5",
        (uid, start, end),
    ).fetchall()

    # ── 마음이 올라온 달 — WHO-5 델타 카드는 케어 검수 반려 (§5.1 검증척도 정량
    # 되읽기 유보, 행동 카운트 병렬 배치 = 암묵적 인과 암시, 상승 전용 고정 슬롯은
    # 부재가 부정 신호로 읽힘). 허용 경로로 대체: 체크인 '맑은 날'(하루 평균 정서가
    # > 0)이 전월보다 늘었을 때만 펫 코멘트에 문장 추가 (고정 슬롯 아님 → 부재가
    # 덜 읽힘). 표본 임계(G3): 두 달 모두 기록 5일 이상. 수치·비율·WHO-5 언급 금지.
    prev_start = (dt.date.fromisoformat(start) - dt.timedelta(days=1)).replace(day=1).isoformat()
    prev_rows = db.execute(
        "SELECT date(created_at) AS d, valence FROM checkins"
        " WHERE user_id=? AND created_at >= ? AND created_at < ?",
        (uid, prev_start, start),
    ).fetchall()

    def _clear_days(rows) -> tuple[int, int]:
        acc: dict[str, list[float]] = {}
        for r in rows:
            if r["valence"] is not None:
                acc.setdefault(r["d"], []).append(r["valence"])
        return len(acc), sum(1 for v in acc.values() if sum(v) / len(v) > 0)

    cur_n, cur_clear = _clear_days(checkins)
    prev_n, prev_clear = _clear_days(prev_rows)
    # 개수와 비율 둘 다 올라야 발화 — "늘었더라"가 문자 그대로 참이도록 (정직성)
    clear_rise = (
        not had_crisis
        and cur_n >= 5 and prev_n >= 5
        and cur_clear > prev_clear
        and cur_clear / cur_n > prev_clear / prev_n
    )

    # ── 마음 온도 (K-WHO-5) — 수치 나열까지만 (상관 해석은 전문가 검수 전 금지)
    wellbeing = db.execute(
        "SELECT score, date(created_at) AS d FROM wellbeing"
        " WHERE user_id=? AND created_at >= ? AND created_at < ? ORDER BY id",
        (uid, start, end),
    ).fetchall()

    return {
        "month": month,
        "days_together": days_together,
        "counts": {
            "checkins": len(checkins),
            "chats": chat_count,
            "missions": missions_done,
            "tales": tales,
        },
        "emotions": emotions,
        "good_moments": [
            {"text": vault.decrypt(m["text_enc"]), "emotion": m["emotion"], "date": m["d"]}
            for m in moments
        ],
        # 위기 달엔 회복 되읽기도 억제 (0으로 — 앱이 섹션을 숨김)
        "recovery_count": 0 if had_crisis else recovery,
        "wellbeing": [{"score": w["score"], "date": w["d"]} for w in wellbeing],
        "pet_comment": _pet_comment(days_together, recovery, had_crisis, clear_rise),
    }
