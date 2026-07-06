"""숲 상호작용 — 도토리 잔액·간식 주기·숲 꾸미기 (Wave 2: 펫 3엔진의 성취·애정)."""
import json
import sqlite3

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app import acorns
from app.auth.deps import get_current_user, get_db

router = APIRouter(prefix="/forest", tags=["forest"])


def _items(user: sqlite3.Row) -> list[str]:
    try:
        v = json.loads(user["forest_items"] or "[]")
        return v if isinstance(v, list) else []
    except (json.JSONDecodeError, TypeError):
        return []


@router.get("")
def forest_status(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    return {
        "acorns": acorns.balance(db, user["id"]),
        "earned_today": acorns.earned_today(db, user["id"]),
        "daily_cap": acorns.DAILY_EARN_CAP,
        "items": _items(user),
        "catalog": {
            k: {"cost": c, "max": m} for k, (c, m) in acorns.DECOR_CATALOG.items()
        },
        "treat_cost": acorns.TREAT_COST,
    }


@router.post("/treat")
def give_treat(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """간식 주기 — 도토리 1개, 펫이 기뻐한다."""
    if not acorns.spend(db, user["id"], acorns.TREAT_COST, "treat"):
        raise HTTPException(400, "도토리가 부족해요")
    nth = db.execute(
        "SELECT COUNT(*) AS c FROM acorn_log WHERE user_id = ? AND reason = 'treat'",
        (user["id"],),
    ).fetchone()["c"]
    db.commit()
    return {
        "reaction": acorns.treat_reaction(user["id"], nth),
        "acorns": acorns.balance(db, user["id"]),
    }


class DecorateRequest(BaseModel):
    type: str


@router.post("/decorate")
def decorate(
    body: DecorateRequest,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """숲에 장식 놓기 — 카탈로그 가격만큼 도토리 사용."""
    if body.type not in acorns.DECOR_CATALOG:
        raise HTTPException(400, "없는 장식이에요")
    cost, max_count = acorns.DECOR_CATALOG[body.type]
    items = _items(user)
    if items.count(body.type) >= max_count:
        raise HTTPException(400, "이 장식은 더 놓을 수 없어요")
    if not acorns.spend(db, user["id"], cost, "decorate"):
        raise HTTPException(400, "도토리가 부족해요")
    items.append(body.type)
    db.execute(
        "UPDATE users SET forest_items = ? WHERE id = ?",
        (json.dumps(items), user["id"]),
    )
    db.commit()
    return {"items": items, "acorns": acorns.balance(db, user["id"])}
