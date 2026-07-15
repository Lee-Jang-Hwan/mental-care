"""숲 상호작용 — 도토리 잔액·간식 주기·숲 꾸미기 (Wave 2: 펫 3엔진의 성취·애정).

장식은 기억 오브젝트 (해자 A) — decor_items 테이블에 provenance와 함께 저장.
폴라로이드 (P2 #2)는 그 시각 확장 — 사용자가 직접 고른 기억을 숲에 건다.
"""
import sqlite3

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app import acorns, decor
from app.auth.deps import get_current_user, get_db
from app.crypto import vault

router = APIRouter(prefix="/forest", tags=["forest"])

POLAROID_SLOTS = 6  # 하늘에 걸 수 있는 장수 (설계 3 → 도그푸딩 피드백으로 6 확장)
_SNIPPET_LEN = 60


def _polaroid_list(db: sqlite3.Connection, user_id: int) -> list[dict]:
    """걸려 있는 폴라로이드 — 탭하면 그날을 되짚을 수 있게 원본을 요약해 담는다."""
    rows = db.execute(
        """
        SELECT p.id, p.created_at AS pinned_at, p.pos_x, p.pos_y,
               c.id AS checkin_id, c.created_at AS c_at, c.emotion AS c_emotion,
               c.free_text_enc, c.photo_id,
               g.id AS gm_id, g.created_at AS g_at, g.emotion AS g_emotion, g.text_enc
        FROM polaroids p
        LEFT JOIN checkins c ON c.id = p.checkin_id
        LEFT JOIN good_moments g ON g.id = p.good_moment_id
        WHERE p.user_id = ? ORDER BY p.id
        """,
        (user_id,),
    ).fetchall()
    out = []
    for r in rows:
        is_checkin = r["checkin_id"] is not None
        text = vault.decrypt(r["free_text_enc"] if is_checkin else r["text_enc"])
        out.append({
            "id": r["id"],
            "kind": "checkin" if is_checkin else "good_moment",
            "date": (r["c_at"] if is_checkin else r["g_at"]),
            "emotion": r["c_emotion"] if is_checkin else r["g_emotion"],
            "photo_id": r["photo_id"] if is_checkin else None,
            "snippet": (text[:_SNIPPET_LEN] if text else None),
            "x": r["pos_x"],  # null이면 앱의 기본 걸이 자리
            "y": r["pos_y"],
        })
    return out


@router.get("")
def forest_status(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    return {
        "acorns": acorns.balance(db, user["id"]),
        "earned_today": acorns.earned_today(db, user["id"]),
        "daily_cap": acorns.DAILY_EARN_CAP,
        "items": decor.list_items(db, user["id"]),  # [{type, source, emotion, note, created_at}]
        "catalog": {
            k: {"cost": c, "max": m} for k, (c, m) in acorns.DECOR_CATALOG.items()
        },
        "treat_cost": acorns.TREAT_COST,
        "treat_basket": _basket(db, user["id"]),
        "treat_basket_max": acorns.TREAT_BASKET_MAX,
        "polaroids": _polaroid_list(db, user["id"]),
        "polaroid_slots": POLAROID_SLOTS,
    }


def _basket(db: sqlite3.Connection, user_id: int) -> int:
    return db.execute(
        "SELECT treat_basket FROM users WHERE id = ?", (user_id,)
    ).fetchone()["treat_basket"]


@router.post("/treat/buy")
def buy_treat(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """간식 담기 — 도토리 1개로 바구니에 쌓아 둔다 (먹이기는 홈의 바구니에서)."""
    if _basket(db, user["id"]) >= acorns.TREAT_BASKET_MAX:
        raise HTTPException(400, f"바구니가 가득해요 (최대 {acorns.TREAT_BASKET_MAX}개)")
    if not acorns.spend(db, user["id"], acorns.TREAT_COST, "treat"):
        raise HTTPException(400, "도토리가 부족해요")
    db.execute(
        "UPDATE users SET treat_basket = treat_basket + 1 WHERE id = ?", (user["id"],)
    )
    db.commit()
    return {
        "basket": _basket(db, user["id"]),
        "acorns": acorns.balance(db, user["id"]),
    }


@router.post("/treat")
def give_treat(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """간식 먹이기 — 바구니에서 하나 꺼내 펫에게. 오늘 첫 간식엔 답례 (벌 없이 보상만).

    구버전(v10 이하) 호환: 바구니가 비어 있으면 예전처럼 도토리에서 바로 차감.
    reason='feed'(amount 0)로 먹인 기록을 남긴다 — 잔액에 영향 없음, 첫 간식 판정용.
    """
    if _basket(db, user["id"]) > 0:
        db.execute(
            "UPDATE users SET treat_basket = treat_basket - 1 WHERE id = ?", (user["id"],)
        )
    elif not acorns.spend(db, user["id"], acorns.TREAT_COST, "treat"):
        raise HTTPException(400, "바구니가 비어 있어요")
    first_today = db.execute(
        "SELECT COUNT(*) AS c FROM acorn_log WHERE user_id = ? AND reason = 'feed'"
        " AND date(created_at) = date('now', 'localtime')",
        (user["id"],),
    ).fetchone()["c"] == 0
    db.execute(
        "INSERT INTO acorn_log (user_id, amount, reason) VALUES (?, 0, 'feed')",
        (user["id"],),
    )
    nth = db.execute(
        "SELECT COUNT(*) AS c FROM acorn_log WHERE user_id = ? AND reason IN ('treat', 'feed')",
        (user["id"],),
    ).fetchone()["c"]
    db.commit()
    return {
        "reaction": acorns.treat_reaction(user["id"], nth),
        "acorns": acorns.balance(db, user["id"]),
        "basket": _basket(db, user["id"]),
        "first_today": first_today,
        "gift": acorns.TREAT_GIFT_LINE if first_today else None,
    }


class PolaroidRequest(BaseModel):
    checkin_id: int | None = None
    good_moment_id: int | None = None


@router.post("/polaroid")
def pin_polaroid(
    body: PolaroidRequest,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """기억을 숲에 걸기 — 반드시 사용자의 직접 행위 (자동 선정 금지, 설계 §2).

    위기 기록은 걸 수 없다 (되읽기 노출 방지 — C 설계의 위기 억제 게이트와 동일 원칙).
    """
    if (body.checkin_id is None) == (body.good_moment_id is None):
        raise HTTPException(400, "마음 날씨 기록이나 좋은 순간 중 하나를 골라주세요")

    if body.checkin_id is not None:
        src = db.execute(
            "SELECT id, route FROM checkins WHERE id = ? AND user_id = ?",
            (body.checkin_id, user["id"]),
        ).fetchone()
        if src is None:
            raise HTTPException(404, "기록을 찾을 수 없어요")
        if (src["route"] or "").startswith("crisis"):
            # 백스톱 — 앱은 can_pin으로 버튼 자체를 숨긴다. 이유(위기)는 되읽지 않는다.
            raise HTTPException(400, "이 기록은 여기 말고, 내가 따로 소중히 간직할게")
        dup = db.execute(
            "SELECT 1 FROM polaroids WHERE user_id = ? AND checkin_id = ?",
            (user["id"], body.checkin_id),
        ).fetchone()
    else:
        src = db.execute(
            "SELECT id FROM good_moments WHERE id = ? AND user_id = ?",
            (body.good_moment_id, user["id"]),
        ).fetchone()
        if src is None:
            raise HTTPException(404, "기록을 찾을 수 없어요")
        dup = db.execute(
            "SELECT 1 FROM polaroids WHERE user_id = ? AND good_moment_id = ?",
            (user["id"], body.good_moment_id),
        ).fetchone()
    if dup:
        raise HTTPException(400, "이미 숲에 걸려 있어요")

    count = db.execute(
        "SELECT COUNT(*) AS c FROM polaroids WHERE user_id = ?", (user["id"],)
    ).fetchone()["c"]
    if count >= POLAROID_SLOTS:
        raise HTTPException(
            409, f"폴라로이드는 {POLAROID_SLOTS}장까지 걸 수 있어요. 한 장을 떼면 새로 걸 수 있어요"
        )

    db.execute(
        "INSERT INTO polaroids (user_id, checkin_id, good_moment_id) VALUES (?, ?, ?)",
        (user["id"], body.checkin_id, body.good_moment_id),
    )
    db.commit()
    return {"polaroids": _polaroid_list(db, user["id"])}


class PolaroidMoveRequest(BaseModel):
    x: float
    y: float


@router.patch("/polaroid/{polaroid_id}")
def move_polaroid(
    polaroid_id: int,
    body: PolaroidMoveRequest,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """폴라로이드 옮기기 (길게 눌러 드래그) — 화면 % 좌표, 하늘 영역으로 클램프."""
    x = max(0.0, min(85.0, body.x))
    y = max(5.0, min(55.0, body.y))
    cur = db.execute(
        "UPDATE polaroids SET pos_x = ?, pos_y = ? WHERE id = ? AND user_id = ?",
        (x, y, polaroid_id, user["id"]),
    )
    if cur.rowcount == 0:
        raise HTTPException(404, "폴라로이드를 찾을 수 없어요")
    db.commit()
    return {"polaroids": _polaroid_list(db, user["id"])}


@router.delete("/polaroid/{polaroid_id}")
def unpin_polaroid(
    polaroid_id: int,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """폴라로이드 떼기 — 걸어둔 참조만 지운다 (원본 기록은 그대로)."""
    cur = db.execute(
        "DELETE FROM polaroids WHERE id = ? AND user_id = ?",
        (polaroid_id, user["id"]),
    )
    if cur.rowcount == 0:
        raise HTTPException(404, "폴라로이드를 찾을 수 없어요")
    db.commit()
    return {"polaroids": _polaroid_list(db, user["id"])}


@router.patch("/decor/{decor_id}")
def move_decor(
    decor_id: int,
    body: PolaroidMoveRequest,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """장식 옮기기 (길게 눌러 드래그) — 바닥 기준점 %, 잔디 영역으로 클램프."""
    x = max(4.0, min(96.0, body.x))
    y = max(56.0, min(97.0, body.y))
    cur = db.execute(
        "UPDATE decor_items SET pos_x = ?, pos_y = ? WHERE id = ? AND user_id = ?",
        (x, y, decor_id, user["id"]),
    )
    if cur.rowcount == 0:
        raise HTTPException(404, "장식을 찾을 수 없어요")
    db.commit()
    return {"items": decor.list_items(db, user["id"])}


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
    if decor.count_of(db, user["id"], body.type) >= acorns.DECOR_CATALOG[body.type][1]:
        raise HTTPException(400, "이 장식은 더 놓을 수 없어요")
    if not decor.buy(db, user["id"], body.type):
        raise HTTPException(400, "도토리가 부족해요")
    db.commit()
    return {
        "items": decor.list_items(db, user["id"]),
        "acorns": acorns.balance(db, user["id"]),
    }
