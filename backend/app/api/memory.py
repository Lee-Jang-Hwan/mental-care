"""기억 열람·삭제 API (M4 — 백엔드 우선, 설정 UI는 후순위).

사용자 통제권: 펫이 기억하는 것(에피소드 요지·지속 사실)을 본인이 보고 지울 수 있다.
"""
import sqlite3

from fastapi import APIRouter, Depends, HTTPException

from app import memory
from app.auth.deps import get_current_user, get_db

router = APIRouter(prefix="/memory", tags=["memory"])


@router.get("")
def list_my_memories(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    return memory.list_memories(db, user["id"])


@router.delete("/episodes/{episode_id}")
def remove_episode(
    episode_id: int,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    if not memory.delete_episode(db, user["id"], episode_id):
        raise HTTPException(404, "없는 기억이에요")
    db.commit()
    return {"deleted": True}


@router.delete("/facts/{fact_id}")
def remove_fact(
    fact_id: int,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    if not memory.delete_fact(db, user["id"], fact_id):
        raise HTTPException(404, "없는 기억이에요")
    db.commit()
    return {"deleted": True}
