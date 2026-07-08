"""패턴 노티싱 (A3 / C 투영 거울) — 펫이 알아챈 것들. 케어의 가시화.

전부 규칙 기반(LLM 없음) — 빠르고, 틀리지 않고, 원문 텍스트를 읽지 않는다
(감정 라벨·태그·신호 카운트만 사용).

⚠️ C 설계(docs/투영거울_C_설계.md) 안전 규칙:
- **부정 추세·부정 감정 되읽기 전면 금지** (CHI2024 피해근거 + 반추 연구).
  → 긍정 흐름은 '상승'만, 하락 분기 없음. 최빈 감정 정량 낙인 없음.
- **위기 억제 게이트(G4)**: 최근 위기 이력이 있으면 추세·패턴 되읽기 전면 억제,
  중립 존재확인('함께한 날')만 남긴다.
- **[전문가 검수 전 보류]** 자기비하 감소 되읽기(§5.3), 최빈 감정·트리거 상관(§5.4),
  WHO-5 정량(§5.1)은 검수 통과 전까지 넣지 않는다.
"""
import sqlite3

from fastapi import APIRouter, Depends

from app.auth.deps import get_current_user, get_db

router = APIRouter(prefix="/insights", tags=["insights"])

# [C 설계 §5.2 — 전문가 검수 대상] 최근 위기 이력이 있으면 되읽기를 억제하는 창(일).
_CRISIS_SUPPRESS_DAYS = 14


def _recent_crisis(db: sqlite3.Connection, user_id: int) -> bool:
    """최근 N일 내 위기 라우트가 있었는지 (체크인·대화 어느 쪽이든)."""
    win = f"-{_CRISIS_SUPPRESS_DAYS} days"
    for table in ("checkins", "messages"):
        row = db.execute(
            f"SELECT 1 FROM {table} WHERE user_id = ?"
            " AND COALESCE(route, '') LIKE 'crisis%'"
            " AND created_at >= datetime('now', 'localtime', ?) LIMIT 1",
            (user_id, win),
        ).fetchone()
        if row:
            return True
    return False


@router.get("")
def get_insights(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    uid = user["id"]
    out: list[dict] = []

    # 함께한 날 (누적, distinct date — 연속 스트릭 아님/죄책감 없음). 항상 하나는 보이게.
    days = db.execute(
        "SELECT COUNT(DISTINCT date(created_at)) AS d FROM checkins WHERE user_id = ?",
        (uid,),
    ).fetchone()["d"]
    days_item = (
        {"icon": "🌲", "text": f"우리가 함께 마음을 기록한 날, 벌써 {days}일이야."}
        if days > 0
        else None
    )

    # 위기 억제 게이트(G4) — 최근 위기 이력이면 추세·패턴 되읽기를 전면 억제,
    # 중립 존재확인만 남긴다.
    if _recent_crisis(db, uid):
        return [days_item] if days_item else []

    # 좋은 순간 되읽기 (음미 — 프로토콜 ④, 효과 작음: 긍정 정서 증폭이지 고통 완화 아님).
    # 이번 주 2건 이상일 때만 (G3: 사실 없으면 침묵).
    gm = db.execute(
        "SELECT COUNT(*) AS c FROM good_moments WHERE user_id = ?"
        " AND created_at >= datetime('now', 'localtime', '-7 days')",
        (uid,),
    ).fetchone()["c"]
    if gm >= 2:
        out.append({
            "icon": "🌼",
            "text": f"이번 주에 좋았던 순간을 {gm}번이나 적었더라. 그런 날들 모으는 거 좋다.",
        })

    # 긍정 흐름 — '상승'만 (G1). 하락 분기는 [C 설계] 부정 추세 발화 금지로 제거됨.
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
    if prev_n >= 3 and now_n >= 3 and now_ratio > prev_ratio + 0.15:
        out.append({"icon": "🌱", "text": "지난주보다 좋은 날이 늘고 있어. 나도 느껴져."})

    # [전문가 검수 전 보류 — C 설계 §5] 아래는 넣지 않는다:
    #  · 무거운 날 ↔ 맥락(트리거) 상관 (§5.4)
    #  · 자기비하 감소 되읽기 (§5.3 — 자기비판을 정체성으로 각인시킬 위험)
    #  · 최빈 감정 정량 (§5.4 + 부정 감정이면 낙인)

    if days_item:
        out.append(days_item)
    return out
