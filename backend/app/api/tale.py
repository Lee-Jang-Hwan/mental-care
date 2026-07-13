"""하루의 동화화 (한방 A) — 펫이 내 하루를 작은 동화로 살아낸다.

근거: 투영 돌봄 (self-distancing) — 내 하루를 3인칭 동화로 보면 아프지 않게 소화된다.
- ⚠️ 위기 체크인이 있는 날은 동화를 만들지 않는다 (위기 원문은 LLM 금지 + 미화 위험)
- 게이팅: 무료 = 주 1편 / 플러스·베타 = 매일 (확정_전략결정 §3)

'아침 도착' 프레임 (무디 편지 이식, 레퍼런스_분석 §6-1):
- 오늘의 기록은 밤사이 동화가 되어 **다음 날 아침** 벤치에 도착한다.
  즉 tale_date = 재료가 된 날(어제), 도착일 = 그 다음 날.
- 홈 진입 시 백그라운드로 미리 쓰고(즉시 도착 체감), 놓치면 열람 시점에 마저 쓴다.
- 죄책감 없이 기대감만: "N번 더 기록하면" 같은 조건 프레임 금지 — 기록이 있으면 온다.
"""
import datetime as dt
import json
import re
import sqlite3

from fastapi import APIRouter, Depends, HTTPException

from app.auth.deps import get_current_user, get_db
from app.crypto import vault
from app.db.database import get_conn
from app.llm import ollama_client

router = APIRouter(prefix="/tale", tags=["tale"])

_PLUS_PLANS = ("plus", "beta")  # 베타 기간엔 전원 플러스 혜택


def _is_plus(user: sqlite3.Row) -> bool:
    try:
        return (user["plan"] or "beta") in _PLUS_PLANS
    except (IndexError, KeyError):
        return True


def _yesterday() -> str:
    return (dt.date.today() - dt.timedelta(days=1)).isoformat()


def _day_material(db: sqlite3.Connection, user_id: int, day: str) -> dict:
    """하루의 동화 재료 — 위기 체크인은 재료에서 완전 제외."""
    rows = db.execute(
        "SELECT emotion, intensity, context_tag, free_text_enc, route FROM checkins"
        " WHERE user_id = ? AND date(created_at) = ?"
        " ORDER BY id",
        (user_id, day),
    ).fetchall()
    had_crisis = any((r["route"] or "").startswith("crisis") for r in rows)
    safe = [r for r in rows if not (r["route"] or "").startswith("crisis")]
    moments = []
    for r in safe:
        line = f"{r['emotion']}(강도{r['intensity']})"
        if r["context_tag"]:
            line += f", 맥락: {r['context_tag']}"
        text = vault.decrypt(r["free_text_enc"]) if r["free_text_enc"] else None
        if text:
            line += f" — \"{text[:80]}\""
        moments.append(line)
    return {"count": len(safe), "had_crisis": had_crisis, "moments": moments}


def _weekly_used(db: sqlite3.Connection, user_id: int) -> bool:
    row = db.execute(
        "SELECT 1 FROM tales WHERE user_id = ?"
        " AND tale_date >= date('now', 'localtime', 'weekday 0', '-6 days') LIMIT 1",
        (user_id,),
    ).fetchone()
    return row is not None


def _arrival_status(db: sqlite3.Connection, user: sqlite3.Row) -> dict:
    """오늘 아침 도착분(어제 재료) 상태 + 오늘 밤 예고(brewing)."""
    y = _yesterday()
    existing = db.execute(
        "SELECT title, body_enc FROM tales WHERE user_id = ? AND tale_date = ?",
        (user["id"], y),
    ).fetchone()
    # 오늘 기록이 있으면 '밤사이 동화가 되는 중' 예고 (조건 프레임 없이 — 있으면 온다)
    brewing = db.execute(
        "SELECT 1 FROM checkins WHERE user_id = ? AND date(created_at) = date('now','localtime')"
        " AND (route IS NULL OR route NOT LIKE 'crisis%') LIMIT 1",
        (user["id"],),
    ).fetchone() is not None

    if existing:
        return {
            "tale": {"title": existing["title"], "scenes": json.loads(vault.decrypt(existing["body_enc"]))},
            "tale_date": y,
            "reason": "arrived",
            "brewing": brewing,
        }
    material = _day_material(db, user["id"], y)
    if material["had_crisis"]:
        reason = "rest"            # 위기가 있던 날 — 동화 금지 (곁에 있는 것만으로 충분)
    elif material["count"] == 0:
        reason = "no_material"     # 어제 기록이 없었음
    elif not _is_plus(user) and _weekly_used(db, user["id"]):
        reason = "weekly_limit"    # 무료: 주 1편
    else:
        reason = "arriving"        # 재료 있음 — 아직 안 써졌으면 열람 시 마저 쓴다
    return {"tale": None, "tale_date": y, "reason": reason, "brewing": brewing}


@router.get("/today")
def tale_today(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    return _arrival_status(db, user)


async def _write_tale(
    db: sqlite3.Connection, user: sqlite3.Row, day: str
) -> dict | None:
    """day의 재료로 동화를 쓰고 저장. 재료 없음/파싱 실패면 None. 커밋 포함."""
    material = _day_material(db, user["id"], day)
    if material["had_crisis"] or material["count"] == 0:
        return None
    pet_name = user["pet_name"] or "토리"
    nickname = user["nickname"] or "주인"

    system = (
        "너는 짧은 동화 작가야. 숲에 사는 작은 펫이 주인공인 3~4문장 동화를 써.\n"
        f"- 주인공: {pet_name} (숲에 사는 작은 동물)\n"
        f"- 재료: {nickname}의 지난 하루 기록이야. 그 하루를 {pet_name}가 숲에서 겪는"
        " 하루로 은유해서 다시 써줘. (예: 힘든 일 → 가시덤불, 좋은 일 → 볕 드는 언덕)\n"
        "- 규칙: 3인칭('~했어요'체), 각 문장은 하나의 장면, 마지막 문장은 반드시 따뜻하게.\n"
        "- 사람 이름·앱·체크인 같은 단어는 쓰지 마. 오직 숲 이야기로만.\n"
        "- 출력 형식: 첫 줄에 '제목: ○○○' 그리고 다음 줄부터 본문 3~4문장. 다른 말은 하지 마.\n"
        f"[지난 하루의 기록]\n" + "\n".join(f"- {m}" for m in material["moments"])
    )
    raw = await ollama_client.chat(
        [{"role": "system", "content": system},
         {"role": "user", "content": f"{pet_name}의 동화를 써줘."}],
        pet_name,
        allow_suggestion=True,   # 동화체는 채팅 후처리(권유 트리밍) 대상 아님
        expect_banmal=False,
        skip_postprocess=True,
    )

    # 파싱: 제목 줄 + 문장 장면들
    lines = [l.strip() for l in raw.strip().splitlines() if l.strip()]
    title = f"{pet_name}의 하루"
    body_lines = lines
    if lines and (m := re.match(r"^제목\s*[:：]\s*(.+)$", lines[0])):
        title = m.group(1).strip().strip("\"'“”")[:40]
        body_lines = lines[1:]
    text = " ".join(body_lines)
    scenes = [s.strip() for s in re.split(r"(?<=[.!?요])\s+", text) if len(s.strip()) > 3][:5]
    if not scenes:
        return None

    # 동시 생성 레이스 대비 — 먼저 쓴 쪽이 이긴다 (UNIQUE 인덱스 + IGNORE)
    db.execute(
        "INSERT OR IGNORE INTO tales (user_id, tale_date, title, body_enc) VALUES (?, ?, ?, ?)",
        (user["id"], day, title, vault.encrypt(json.dumps(scenes, ensure_ascii=False))),
    )
    db.commit()
    return {"title": title, "scenes": scenes}


async def ensure_arrival(user_id: int) -> None:
    """아침 도착분을 백그라운드로 미리 쓴다 (홈 진입 시 예약 — 열람 시 즉시 도착 체감).

    murmur 패턴: 백그라운드라 요청 커넥션 대신 자체 커넥션 사용.
    """
    conn = get_conn()
    try:
        user = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if user is None:
            return
        status = _arrival_status(conn, user)
        if status["reason"] != "arriving":
            return
        await _write_tale(conn, user, _yesterday())
    finally:
        conn.close()


@router.post("/generate")
async def generate_tale(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """도착분이 아직 안 써졌을 때 열람 시점에 마저 쓰기 (백그라운드 미스 폴백)."""
    status = _arrival_status(db, user)
    if status["tale"]:
        return status
    if status["reason"] != "arriving":
        raise HTTPException(409, "지금은 도착할 이야기가 없어요")
    tale = await _write_tale(db, user, _yesterday())
    if tale is None:
        raise HTTPException(502, "동화가 잘 만들어지지 않았어요. 잠시 후 다시 시도해주세요")
    return _arrival_status(db, user)


@router.get("/history")
def tale_history(
    limit: int = 14,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    rows = db.execute(
        "SELECT tale_date, title, body_enc FROM tales WHERE user_id = ?"
        " ORDER BY tale_date DESC LIMIT ?",
        (user["id"], min(limit, 60)),
    ).fetchall()
    return [
        {
            "date": r["tale_date"],
            "title": r["title"],
            "scenes": json.loads(vault.decrypt(r["body_enc"])),
        }
        for r in rows
    ]
