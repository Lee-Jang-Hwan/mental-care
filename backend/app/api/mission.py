"""오늘의 미션 — 하루 1개, 마지막 체크인의 감정 사분면에 맞춰 제안.

- 규칙 기반 선정 (LLM 미사용) — 미션은 안전·근거가 우선
- 완료해도 안 해도 죄책감 없음 (실패 개념 없음, 다음날 새 미션)
"""
import sqlite3

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app import acorns
from app.auth.deps import get_current_user, get_db
from app.emotions import EMOTIONS
from app.missions import (COSTUME_UNLOCKS, PLUS_COSTUMES, celebration_for,
                          newly_unlocked, pick_mission, unlocked_costumes)

router = APIRouter(prefix="/mission", tags=["mission"])

MAX_PER_DAY = 3  # 경량 원칙 — 상한만 두고 강요 없음


class MissionResponse(BaseModel):
    id: int
    title: str
    why: str | None
    quadrant: str
    status: str
    celebration: str | None = None    # 완료 시 펫의 한마디
    done_total: int | None = None     # 누적 완료 수 (complete 응답에만)
    unlocked_costume: str | None = None  # 이번 완료로 새로 열린 코스튬
    can_more: bool = False            # 오늘 미션 더 받을 수 있는지


def _row_to_response(row: sqlite3.Row, celebration: str | None = None) -> MissionResponse:
    return MissionResponse(
        id=row["id"],
        title=row["title"],
        why=row["why"],
        quadrant=row["quadrant"],
        status=row["status"],
        celebration=celebration,
    )


def _today_count(db: sqlite3.Connection, user_id: int) -> int:
    return db.execute(
        "SELECT COUNT(*) AS c FROM missions WHERE user_id = ?"
        " AND mission_date = date('now', 'localtime')",
        (user_id,),
    ).fetchone()["c"]


def _create_mission(db: sqlite3.Connection, user_id: int) -> sqlite3.Row:
    """미션 생성 — 마지막 체크인의 사분면 기준, 최근 7일(오늘 포함) 로테이션 제외."""
    last = db.execute(
        "SELECT emotion FROM checkins WHERE user_id = ? ORDER BY id DESC LIMIT 1",
        (user_id,),
    ).fetchone()
    quadrant = EMOTIONS.get(last["emotion"], EMOTIONS["그냥그럼"])[0] if last else "neutral"
    recent = db.execute(
        "SELECT mission_key FROM missions WHERE user_id = ?"
        " AND mission_date >= date('now', 'localtime', '-7 days')",
        (user_id,),
    ).fetchall()
    mission = pick_mission(quadrant, {r["mission_key"] for r in recent})
    cur = db.execute(
        "INSERT INTO missions (user_id, mission_key, title, why, quadrant, mission_date)"
        " VALUES (?, ?, ?, ?, ?, date('now', 'localtime'))",
        (user_id, mission["key"], mission["title"], mission["why"], quadrant),
    )
    db.commit()
    return db.execute("SELECT * FROM missions WHERE id = ?", (cur.lastrowid,)).fetchone()


@router.get("/today", response_model=MissionResponse)
def today_mission(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """오늘의 최신 미션 (pending 우선). 없으면 생성."""
    existing = db.execute(
        "SELECT * FROM missions WHERE user_id = ?"
        " AND mission_date = date('now', 'localtime')"
        " ORDER BY (status = 'pending') DESC, id DESC LIMIT 1",
        (user["id"],),
    ).fetchone()
    if existing is None:
        existing = _create_mission(db, user["id"])
    res = _row_to_response(
        existing,
        celebration_for(existing["mission_key"]) if existing["status"] == "done" else None,
    )
    res.can_more = (
        existing["status"] == "done" and _today_count(db, user["id"]) < MAX_PER_DAY
    )
    return res


@router.post("/next", response_model=MissionResponse)
def next_mission(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """오늘 미션 하나 더 (완료 후에만, 하루 최대 MAX_PER_DAY개)."""
    pending = db.execute(
        "SELECT id FROM missions WHERE user_id = ?"
        " AND mission_date = date('now', 'localtime') AND status = 'pending'",
        (user["id"],),
    ).fetchone()
    if pending:
        raise HTTPException(409, "아직 안 끝낸 미션이 있어요")
    if _today_count(db, user["id"]) >= MAX_PER_DAY:
        raise HTTPException(409, "오늘 미션은 여기까지! 내일 또 만나요 🌙")
    row = _create_mission(db, user["id"])
    return _row_to_response(row)


@router.post("/complete", response_model=MissionResponse)
def complete_mission(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    row = db.execute(
        "SELECT * FROM missions WHERE user_id = ?"
        " AND mission_date = date('now', 'localtime') AND status = 'pending'"
        " ORDER BY id DESC LIMIT 1",
        (user["id"],),
    ).fetchone()
    if row is None:
        raise HTTPException(404, "완료할 미션이 없어요")
    before = db.execute(
        "SELECT COUNT(*) AS c FROM missions WHERE user_id = ? AND status = 'done'",
        (user["id"],),
    ).fetchone()["c"]
    db.execute(
        "UPDATE missions SET status = 'done',"
        " completed_at = datetime('now', 'localtime') WHERE id = ?",
        (row["id"],),
    )
    acorns.award(db, user["id"], "mission")  # 돌봄 도토리 +1 (일 상한 내)
    db.commit()
    refreshed = db.execute("SELECT * FROM missions WHERE id = ?", (row["id"],)).fetchone()
    res = _row_to_response(refreshed, celebration_for(row["mission_key"]))
    res.done_total = before + 1
    res.unlocked_costume = newly_unlocked(before, before + 1)
    res.can_more = _today_count(db, user["id"]) < MAX_PER_DAY
    return res


@router.get("/costumes")
def costume_status(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """코스튬 해금 현황 — 펫 설정 화면용."""
    done = db.execute(
        "SELECT COUNT(*) AS c FROM missions WHERE user_id = ? AND status = 'done'",
        (user["id"],),
    ).fetchone()["c"]
    is_plus = (user["plan"] or "beta") in ("plus", "beta")
    return {
        "done_total": done,
        "costumes": [
            {"key": k, "required": need, "unlocked": done >= need}
            for k, need in COSTUME_UNLOCKS.items()
        ] + [
            {"key": k, "required": None, "unlocked": is_plus, "plus": True}
            for k in PLUS_COSTUMES
        ],
    }


@router.get("/stats")
def mission_stats(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """완료 누적 (죄책감 없는 지표 — '해낸 것'만 센다)."""
    row = db.execute(
        "SELECT COUNT(*) AS done FROM missions WHERE user_id = ? AND status = 'done'",
        (user["id"],),
    ).fetchone()
    return {"done_total": row["done"]}
