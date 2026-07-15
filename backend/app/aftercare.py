"""위기 후 팔로업(caring contacts ①) + 걱정 주머니(worry postponement ②).

⚠️ 두 기능 모두 FEATURE_* 플래그 기본 OFF — 전문가 검수 통과 후에만 활성화한다.
공통 원칙: 푸시 없음(잠금화면 노출=아웃팅), 고정 템플릿(LLM 미경유), 응답은
라벨만 기록(원문 되읽기 금지), 펫은 걱정 내용을 해석·요약·재언급하지 않는다.
문구는 care-advisor 1차 검수 반영본 — 전문가 검수 패키지 상정 대상.
"""
import datetime as dt
import sqlite3

FOLLOWUP_DAYS = 3  # D+1 ~ D+3
WORRY_EVENING_HOUR = 20  # 꺼내기 시각 기본값 (사용자 설정은 활성화 단계에서)

# 무참조형 (검수: "무거웠지"는 단정형 부정 되읽기 + 오탐 위기에 감시감 —
# 위기 사건을 직접 언급하지 않는 비요구적 안부가 caring contacts 원형)
FOLLOWUP_INVITE = "그냥 네 생각이 나서. 오늘은 좀 어때? 나는 여기 있어."
FOLLOWUP_OK = "다행이야. 나 계속 여기 있을게."
FOLLOWUP_HARD = "응. 억지로 안 괜찮아도 돼. 내가 옆에 있을게."

WORRY_HELD = "응, 내가 잘 맡아둘게. 저녁에 같이 꺼내 보자."
WORRY_RETRIEVE = "네가 맡긴 거, 같이 꺼내 볼까?"  # 시제 중립 (D+1 낮 열람 가능)
WORRY_LIGHTER = "응, 시간이 조금 도와줬나 보다."
WORRY_STILL = "그럴 수 있어. 같이 있어 줄게."


def _latest_crisis_date(db: sqlite3.Connection, uid: int) -> str | None:
    dates = []
    for table in ("checkins", "messages"):
        row = db.execute(
            f"SELECT date(MAX(created_at)) AS d FROM {table}"
            " WHERE user_id = ? AND route LIKE 'crisis%'",
            (uid,),
        ).fetchone()
        if row["d"]:
            dates.append(row["d"])
    return max(dates) if dates else None


def followup_invite_and_mark(db: sqlite3.Connection, uid: int) -> str | None:
    """오늘의 팔로업 발화 — D+1~D+3, 하루 1회.

    중단은 [괜찮아지고 있어]('ok')만 — [아직 힘들어]엔 3일 한도까지 계속한다
    (아직 힘든 사람에게서 존재 확인을 거두지 않는다, 검수 명문화).
    이 표면은 펫 주도 표면 중 최상 우선일 뿐, safety/ 위기 프리패스(체크인·채팅
    라우팅)보다는 항상 아래다 — 위기 재발화 시 위기 플로우가 우선한다.
    followup_log는 insights 등 어떤 되읽기 파이프라인에도 유입 금지 (라벨 전용).
    새 위기 발생 시 D가 리셋되어도 하루 1회·3일 한도는 그대로 유지된다."""
    d = _latest_crisis_date(db, uid)
    if d is None:
        return None
    today = db.execute("SELECT date('now', 'localtime') AS t").fetchone()["t"]
    gap = (dt.date.fromisoformat(today) - dt.date.fromisoformat(d)).days
    if not (1 <= gap <= FOLLOWUP_DAYS):
        return None
    # '괜찮아지고 있어' 응답 이후엔 반복하지 않는다 (반복 = 감시)
    if db.execute(
        "SELECT 1 FROM followup_log WHERE user_id = ? AND action = 'ok'"
        " AND created_at >= ? LIMIT 1", (uid, d),
    ).fetchone():
        return None
    if db.execute(
        "SELECT 1 FROM followup_log WHERE user_id = ? AND action = 'shown'"
        " AND date(created_at) = date('now', 'localtime') LIMIT 1", (uid,),
    ).fetchone():
        return None
    db.execute(
        "INSERT INTO followup_log (user_id, action) VALUES (?, 'shown')", (uid,)
    )
    db.commit()
    return FOLLOWUP_INVITE


def expire_stale_worries(db: sqlite3.Connection, uid: int) -> None:
    """어제 이전에 맡긴 미회수 걱정은 소멸 — 이후 어떤 언급도 없다 (재노출 금지)."""
    db.execute(
        "DELETE FROM worries WHERE user_id = ? AND status = 'held'"
        " AND date(created_at) < date('now', 'localtime')",
        (uid,),
    )


def crisis_since(db: sqlite3.Connection, uid: int, since: str) -> bool:
    """L2 포함 모든 위기 route — 판정 기준(당일만 vs L2 포함)은 전문가 검수 항목."""
    for table in ("checkins", "messages"):
        if db.execute(
            f"SELECT 1 FROM {table} WHERE user_id = ? AND route LIKE 'crisis%'"
            " AND created_at >= ? LIMIT 1", (uid, since),
        ).fetchone():
            return True
    return False


def worry_state(db: sqlite3.Connection, uid: int) -> dict | None:
    """홈 진입 시 걱정 주머니 상태 — 저녁이면 꺼내기 초대.

    꺼내기 시점 위기 게이트 (검수 필수 지적): 맡긴 이후 위기 route가 발생했으면
    발화 없이 침묵하고 걱정을 소멸시킨다 — 위기 직후에 부정 원문을 재노출하지
    않는다. 무언 소멸 vs 신뢰 트레이드오프는 전문가 검수 쟁점."""
    expire_stale_worries(db, uid)
    db.commit()
    row = db.execute(
        "SELECT id, created_at FROM worries WHERE user_id = ? AND status = 'held'"
        " ORDER BY id DESC LIMIT 1", (uid,),
    ).fetchone()
    if row is None:
        return None
    if crisis_since(db, uid, row["created_at"]):
        db.execute("DELETE FROM worries WHERE id = ?", (row["id"],))
        db.commit()
        return None
    hour = dt.datetime.now().hour
    return {"held": True, "invite": WORRY_RETRIEVE if hour >= WORRY_EVENING_HOUR else None}
