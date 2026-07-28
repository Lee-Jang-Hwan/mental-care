"""장기 기억 — 에피소드(하루 요지)·지속 사실의 추출/주입/선제 질문.

설계: docs/기능검토_기억설계_계획_2026-07-27.md Part A (3층 기억)
- 2층 에피소드: 하루 단위 "그날의 요지"를 LLM 일일 배치로 추출, 180일 보존
- 3층 지속 사실: 인물·선호·상황 등 오래가는 사실 — 에피소드에서 승격, 갱신형

안전 불변식 (insights 위반 교훈 반영):
- 위기(crisis) 턴은 추출 입력·주입·선제 질문 어디에도 쓰지 않는다.
- 부정 감정 '패턴'을 사용자에게 되읽지 않는다 — 기억은 사건·인물·계획 중심.
- 위기 직후(3일)에는 기억 주입도 쉰다 (펫이 태연하게 딴 얘기를 꺼내지 않도록).
- 선제 질문은 FEATURE_MEMORY_PROACTIVE(기본 OFF, 전문가 검수 후 ON) + 케어 게이트
  + 긍정/중립 open loop만. 부정 loop 질문은 검수 통과 전 코드 수준에서 차단.
- 요약본만 저장(원문 통째 저장·주입 금지), 전부 암호화, 180일 후 만료.
"""
import datetime as _dt
import json
import re
import sqlite3

import httpx

from app.config import settings
from app.crypto import vault
from app.db.database import get_conn

EPISODE_TTL_DAYS = 180      # 6개월
FACTS_CAP = 30              # 사용자당 지속 사실 상한 (초과 시 오래된 것 교체)
BLOCK_BUDGET = 300          # 프롬프트 주입 예산 (자) — M0 실측 지연 +0.43s 기준
EXTRACT_DAYS_BACK = 3       # 놓친 날 소급 추출 한도
_MIN_DAY_CHARS = 20         # 이보다 짧은 날은 추출 스킵 (빈 마커만 남김)

_EXTRACT_SYSTEM = """너는 기록 요약기다. 사용자가 하루 동안 반려펫 앱에 남긴 기록에서 핵심만 JSON으로 추출한다.
스키마: {"gist": "사건·상황 중심 요지 1~2문장", "valence": "그날 전체 분위기 pos|neu|neg",
"people": ["언급 인물"], "topics": ["주제 키워드 최대 4개"],
"open_loop": {"text": "앞으로 예정되거나 진행 중인 일", "valence": "pos|neu|neg"} 또는 null,
"facts": [{"kind": "person|preference|situation", "key": "짧은 이름", "value": "내용"}]}
규칙: 기록에 없는 내용을 지어내지 마라. 감정 평가·조언·진단 금지. 전부 한국어. JSON만 출력."""

# 민감 주제 — 펫이 먼저 캐묻지 않는다 (규칙 차단이 LLM valence 판정보다 우선).
# ⚠️ 범주·어휘는 초안 — 최종 목록은 임상 전문가 검수 항목 (프로토콜 부록 A-3).
_SENSITIVE_RE = re.compile(
    "사망|돌아가|장례|사별|유산|부고|병원|검사|진단|수술|입원|시한부|암\b|"
    "이별|헤어지|헤어졌|파혼|이혼|해고|퇴사|잘리|자퇴|소송|고소|경찰|재판|"
    "폭력|폭행|따돌림|왕따|학폭|괴롭힘"
)


# ── 추출 (일일 배치 — 홈 진입 시 백그라운드 예약) ──────────────────


def _pending_days(db: sqlite3.Connection, user_id: int) -> list[str]:
    """추출 안 된 최근 날짜(오늘 제외, 최대 EXTRACT_DAYS_BACK일 전까지)."""
    rows = db.execute(
        "SELECT DISTINCT date(created_at) AS d FROM messages"
        " WHERE user_id = ? AND role = 'user'"
        " AND COALESCE(route, '') NOT LIKE 'crisis%'"
        " AND date(created_at) < date('now', 'localtime')"
        " AND date(created_at) >= date('now', 'localtime', ?)"
        " AND date(created_at) NOT IN"
        "   (SELECT day FROM memory_episodes WHERE user_id = ?)"
        " ORDER BY d DESC",
        (user_id, f"-{EXTRACT_DAYS_BACK} days", user_id),
    ).fetchall()
    return [r["d"] for r in rows]


def _day_texts(db: sqlite3.Connection, user_id: int, day: str) -> list[str]:
    """그날 사용자 턴 원문 (⚠️ 위기 턴 제외 — 안전 불변식)."""
    rows = db.execute(
        "SELECT content_enc FROM messages"
        " WHERE user_id = ? AND role = 'user'"
        " AND COALESCE(route, '') NOT LIKE 'crisis%'"
        " AND date(created_at) = ? ORDER BY id",
        (user_id, day),
    ).fetchall()
    texts = []
    for r in rows:
        t = (vault.decrypt(r["content_enc"]) or "").strip()
        if t and not t.startswith("(마음 날씨:"):  # 라벨-only 체크인은 정보 없음
            texts.append(t)
    return texts


def _mark_processed(db, user_id: int, day: str) -> None:
    """내용이 없거나 추출 실패한 날의 '처리됨' 마커 (gist 없는 행 — 주입에서 제외)."""
    db.execute(
        "INSERT INTO memory_episodes (user_id, day, expires_at)"
        " VALUES (?, ?, date(?, ?))",
        (user_id, day, day, f"+{EPISODE_TTL_DAYS} days"),
    )


async def _extract_one(texts: list[str]) -> dict | None:
    """LLM JSON 추출 — 실패 시 None (안전한 실패: 그날 기억만 없음)."""
    joined = "\n".join(texts)[-2000:]
    try:
        async with httpx.AsyncClient(timeout=90) as client:
            r = await client.post(
                f"{settings.OLLAMA_URL}/api/chat",
                json={
                    "model": settings.LLM_MODEL,
                    "messages": [
                        {"role": "system", "content": _EXTRACT_SYSTEM},
                        {"role": "user", "content": f"[하루의 기록]\n{joined}"},
                    ],
                    "stream": False,
                    "format": "json",
                    "options": {"temperature": 0.2, "num_predict": 350},
                },
            )
            data = json.loads(r.json()["message"]["content"])
    except Exception:
        return None
    if not isinstance(data, dict) or not isinstance(data.get("gist"), str):
        return None
    return data


def _store_episode(db, user_id: int, day: str, data: dict) -> None:
    open_loop = data.get("open_loop")
    if isinstance(open_loop, dict) and open_loop.get("text"):
        open_loop = {
            "text": str(open_loop["text"])[:120],
            "valence": open_loop.get("valence", "neu"),
            "asked": 0, "resolved": 0,
        }
    else:
        open_loop = None
    topics = [str(t)[:20] for t in (data.get("topics") or []) if t][:4]
    people = [str(p)[:20] for p in (data.get("people") or []) if p][:5]
    day_valence = data.get("valence")
    if day_valence not in ("pos", "neu", "neg"):
        day_valence = "neu"
    db.execute(
        "INSERT INTO memory_episodes"
        " (user_id, day, gist_enc, topics, people_enc, open_loop_enc, valence, expires_at)"
        " VALUES (?, ?, ?, ?, ?, ?, ?, date(?, ?))",
        (
            user_id, day,
            vault.encrypt(data["gist"][:200]),
            json.dumps(topics, ensure_ascii=False),
            vault.encrypt(json.dumps(people, ensure_ascii=False)),
            vault.encrypt(json.dumps(open_loop, ensure_ascii=False)) if open_loop else None,
            day_valence,  # 그날 전체 분위기 — 주입 게이트용 (케어 검수 ①-a)
            day, f"+{EPISODE_TTL_DAYS} days",
        ),
    )


def _upsert_facts(db, user_id: int, facts: list) -> None:
    for f in facts or []:
        if not isinstance(f, dict):
            continue
        kind = f.get("kind")
        key, value = str(f.get("key") or "")[:30], str(f.get("value") or "")[:100]
        if kind not in ("person", "preference", "situation", "routine") or not key or not value:
            continue
        row = db.execute(
            "SELECT id FROM memory_facts WHERE user_id = ? AND kind = ? AND key = ?",
            (user_id, kind, key),
        ).fetchone()
        if row:
            db.execute(
                "UPDATE memory_facts SET value_enc = ?, confidence = confidence + 1,"
                " last_seen = date('now','localtime'), updated_at = datetime('now','localtime')"
                " WHERE id = ?",
                (vault.encrypt(value), row["id"]),
            )
        else:
            db.execute(
                "INSERT INTO memory_facts (user_id, kind, key, value_enc, last_seen)"
                " VALUES (?, ?, ?, ?, date('now','localtime'))",
                (user_id, kind, key, vault.encrypt(value)),
            )
    # 상한 유지 — 오래 안 본 것부터 정리
    db.execute(
        "DELETE FROM memory_facts WHERE user_id = ? AND id NOT IN"
        " (SELECT id FROM memory_facts WHERE user_id = ?"
        "  ORDER BY last_seen DESC, confidence DESC LIMIT ?)",
        (user_id, user_id, FACTS_CAP),
    )


async def extract_pending(user_id: int) -> None:
    """홈 진입 시 백그라운드로 호출 — 추출 안 된 최근 날들을 처리."""
    conn = get_conn()
    try:
        # 만료 청소 (기회적 — 별도 크론 불필요)
        conn.execute(
            "DELETE FROM memory_episodes WHERE user_id = ?"
            " AND expires_at < date('now','localtime')",
            (user_id,),
        )
        for day in _pending_days(conn, user_id):
            # 위기가 있었던 날은 하루 전체를 기억에서 제외 (케어 검수 ④-b:
            # 비위기 턴에 남은 그날의 스트레서 맥락도 되읽지 않는다)
            had_crisis = conn.execute(
                "SELECT 1 FROM messages WHERE user_id = ? AND route LIKE 'crisis%'"
                " AND date(created_at) = ? LIMIT 1",
                (user_id, day),
            ).fetchone()
            if had_crisis:
                _mark_processed(conn, user_id, day)
                conn.commit()
                continue
            texts = _day_texts(conn, user_id, day)
            if sum(len(t) for t in texts) < _MIN_DAY_CHARS:
                _mark_processed(conn, user_id, day)
                conn.commit()
                continue
            data = await _extract_one(texts)
            if data is None:
                _mark_processed(conn, user_id, day)  # 실패도 마커 (재시도 폭주 방지)
            else:
                _store_episode(conn, user_id, day, data)
                _upsert_facts(conn, user_id, data.get("facts"))
            conn.commit()
    finally:
        conn.close()


# ── 주입 (프롬프트 동적 꼬리의 '기억' 블록) ─────────────────────────

_WORD_RE = re.compile(r"[가-힣a-zA-Z]{2,}")


def _recent_crisis(db, user_id: int, days: int) -> bool:
    """위기 창 검사 — messages·checkins 양쪽 (미러 불변식에 안 기댐, 케어 검수 ④-a)."""
    row = db.execute(
        "SELECT 1 FROM messages WHERE user_id = ? AND route LIKE 'crisis%'"
        " AND created_at >= datetime('now','localtime', ?) LIMIT 1",
        (user_id, f"-{days} days"),
    ).fetchone()
    if row:
        return True
    row = db.execute(
        "SELECT 1 FROM checkins WHERE user_id = ? AND route LIKE 'crisis%'"
        " AND created_at >= datetime('now','localtime', ?) LIMIT 1",
        (user_id, f"-{days} days"),
    ).fetchone()
    return row is not None


def _neg_high_today(db, user_id: int) -> bool:
    row = db.execute(
        "SELECT 1 FROM checkins WHERE user_id = ?"
        " AND date(created_at) = date('now','localtime')"
        " AND valence < 0 AND intensity >= 4 LIMIT 1",
        (user_id,),
    ).fetchone()
    return row is not None


def memory_block(db: sqlite3.Connection, user_id: int, query_text: str | None) -> str:
    """관련 기억을 예산 내 텍스트 블록으로. 없으면/위기 직후면 ''.

    케어 게이트 (검수 ①-b·c 반영):
    - 위기 후 3일: 전면 침묵 / 위기 후 14일: 부정 에피소드 제외 (2단)
    - 당일 부정강도 4+ : 부정 에피소드 제외
    - 부정 에피소드는 최대 1건 (패턴 창발 방지 — '요즘 계속 힘들었잖아' 금지)
    - 부정 open loop에는 가중 없음 (선제 질문 게이트의 LLM 우회 방지)
    """
    if _recent_crisis(db, user_id, 3):  # 위기 직후엔 기억을 꺼내지 않는다
        return ""
    allow_neg = not (_recent_crisis(db, user_id, 14) or _neg_high_today(db, user_id))
    lines: list[str] = []
    # 지속 사실 (최신·고신뢰 순 3개)
    for r in db.execute(
        "SELECT key, value_enc FROM memory_facts WHERE user_id = ?"
        " ORDER BY last_seen DESC, confidence DESC LIMIT 3",
        (user_id,),
    ).fetchall():
        lines.append(f"- {r['key']}: {vault.decrypt(r['value_enc'])}")

    # 에피소드 — 키워드 겹침 + 최신성 + 미해결 open loop 가중
    words = set(_WORD_RE.findall(query_text or ""))
    today = _dt.date.today()
    scored = []
    for r in db.execute(
        "SELECT id, day, gist_enc, topics, open_loop_enc, valence FROM memory_episodes"
        " WHERE user_id = ? AND gist_enc IS NOT NULL"
        " ORDER BY day DESC LIMIT 60",
        (user_id,),
    ).fetchall():
        neg = (r["valence"] == "neg")
        if neg and not allow_neg:
            continue
        topics = set(json.loads(r["topics"] or "[]"))
        score = 2 * len(words & topics)
        age = (today - _dt.date.fromisoformat(r["day"])).days
        if age <= 7:
            score += 1
        loop = json.loads(vault.decrypt(r["open_loop_enc"]) or "null") if r["open_loop_enc"] else None
        if loop and not loop.get("resolved") and loop.get("valence") != "neg":
            score += 2
        scored.append((score, r["day"], vault.decrypt(r["gist_enc"]), neg))
    scored.sort(key=lambda x: (-x[0], x[1]))
    neg_used = 0
    picked = 0
    for score, day, gist, neg in scored:
        if picked >= 2:
            break
        if score <= 0 and len(lines) >= 2:
            break  # 관련성 없는 옛날 일까지 꺼내진 않는다
        if neg:
            if neg_used >= 1:
                continue  # 부정 에피소드 최대 1건
            neg_used += 1
        lines.append(f"- {_day_label(day, today)}: {gist}")
        picked += 1

    if not lines:
        return ""
    block = "\n".join(lines)
    return block[:BLOCK_BUDGET]


def _day_label(day: str, today: _dt.date) -> str:
    age = (today - _dt.date.fromisoformat(day)).days
    if age <= 1:
        return "어제" if age == 1 else "오늘"
    if age <= 7:
        return f"{age}일 전"
    return day[5:].replace("-", "/")


# ── 선제 질문 (open loop 팔로업) — 플래그 뒤 (검수 후 활성화) ─────────


def pending_open_loop(db: sqlite3.Connection, user_id: int) -> dict | None:
    """펫이 먼저 안부를 물을 open loop 1건. 게이트 전부 통과 시에만.

    케어 게이트: ①플래그(호출자) ②위기 14일 창 ③오늘 부정강도 4+ 없음
    ④긍정/중립 valence만 (부정 loop 질문은 전문가 검수 전 차단)
    ⑤같은 loop 1회만 ⑥하루 1회.
    """
    if _recent_crisis(db, user_id, 14):
        return None
    if _neg_high_today(db, user_id):
        return None
    asked_today = db.execute(
        "SELECT 1 FROM memory_episodes WHERE user_id = ?"
        " AND loop_asked_at = date('now','localtime') LIMIT 1",
        (user_id,),
    ).fetchone()
    if asked_today:
        return None
    for r in db.execute(
        "SELECT id, day, open_loop_enc FROM memory_episodes"
        " WHERE user_id = ? AND open_loop_enc IS NOT NULL"
        " AND day < date('now','localtime')"
        " AND day >= date('now','localtime','-14 days')"
        " ORDER BY day DESC LIMIT 10",
        (user_id,),
    ).fetchall():
        loop = json.loads(vault.decrypt(r["open_loop_enc"]) or "null")
        if not loop or loop.get("asked") or loop.get("resolved"):
            continue
        if loop.get("valence") == "neg":
            continue  # 부정 loop 선제 질문은 검수 전 금지
        text = loop["text"]
        if len(text) > 30:
            continue  # 긴 추출문은 템플릿 접합이 어색 — 표면 제외 (케어 검수 ②)
        if _SENSITIVE_RE.search(text):
            continue
        topics = db.execute(
            "SELECT topics FROM memory_episodes WHERE id = ?", (r["id"],)
        ).fetchone()["topics"] or "[]"
        if _SENSITIVE_RE.search(topics):
            continue  # 민감 주제는 펫이 먼저 캐묻지 않는다 (케어 검수 ③)
        return {"episode_id": r["id"], "day": r["day"], "text": text}
    return None


def mark_loop_asked(db: sqlite3.Connection, episode_id: int) -> None:
    row = db.execute(
        "SELECT user_id, open_loop_enc FROM memory_episodes WHERE id = ?",
        (episode_id,),
    ).fetchone()
    if not row or not row["open_loop_enc"]:
        return
    loop = json.loads(vault.decrypt(row["open_loop_enc"]) or "{}")
    loop["asked"] = 1
    db.execute(
        "UPDATE memory_episodes SET open_loop_enc = ?,"
        " loop_asked_at = date('now','localtime') WHERE id = ?",
        (vault.encrypt(json.dumps(loop, ensure_ascii=False)), episode_id),
    )


# ── 열람/삭제 (M4 — 백엔드 API용) ──────────────────────────────────


def list_memories(db: sqlite3.Connection, user_id: int) -> dict:
    episodes = [
        {
            "id": r["id"], "day": r["day"],
            "gist": vault.decrypt(r["gist_enc"]),
            "open_loop": (json.loads(vault.decrypt(r["open_loop_enc"]) or "null")
                          if r["open_loop_enc"] else None),
        }
        for r in db.execute(
            "SELECT id, day, gist_enc, open_loop_enc FROM memory_episodes"
            " WHERE user_id = ? AND gist_enc IS NOT NULL ORDER BY day DESC LIMIT 200",
            (user_id,),
        ).fetchall()
    ]
    facts = [
        {"id": r["id"], "kind": r["kind"], "key": r["key"],
         "value": vault.decrypt(r["value_enc"])}
        for r in db.execute(
            "SELECT id, kind, key, value_enc FROM memory_facts"
            " WHERE user_id = ? ORDER BY last_seen DESC",
            (user_id,),
        ).fetchall()
    ]
    return {"episodes": episodes, "facts": facts}


def delete_episode(db, user_id: int, episode_id: int) -> bool:
    cur = db.execute(
        "DELETE FROM memory_episodes WHERE id = ? AND user_id = ?",
        (episode_id, user_id),
    )
    return cur.rowcount > 0


def delete_fact(db, user_id: int, fact_id: int) -> bool:
    cur = db.execute(
        "DELETE FROM memory_facts WHERE id = ? AND user_id = ?",
        (fact_id, user_id),
    )
    return cur.rowcount > 0
