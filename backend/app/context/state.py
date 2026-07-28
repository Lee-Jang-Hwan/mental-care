"""사용자 맥락 로드/갱신 — 세션을 넘어 이어지는 기억.

user_context 테이블: 말투프로파일(암호화) + 최근 요약(암호화) + 교정수위 + 체크인 수
매 체크인: 로드 → 프롬프트 주입 → 응답 후 갱신.
"""
import sqlite3

from app.context import persona
from app.crypto import vault
from app.emotions import EMOTIONS

# 교정 수위 자동 상승 (설계 §6: 사용 기간·기록량 기반, 급상승 금지)
_LEVEL_THRESHOLDS = [(0, 1), (7, 2), (25, 3)]  # (체크인 수 이상, 수위)


def level_for_count(count: int) -> int:
    level = 1
    for threshold, lv in _LEVEL_THRESHOLDS:
        if count >= threshold:
            level = lv
    return level


def load_context(db: sqlite3.Connection, user_id: int) -> dict:
    row = db.execute(
        "SELECT * FROM user_context WHERE user_id = ?", (user_id,)
    ).fetchone()
    if row is None:  # 방어적 생성 (가입 시 함께 만들지만)
        db.execute("INSERT INTO user_context (user_id) VALUES (?)", (user_id,))
        db.commit()
        return {"profile": persona.empty_profile(), "summary": "", "level": 1, "count": 0}
    return {
        "profile": persona.load_profile(vault.decrypt(row["persona_enc"])),
        "summary": vault.decrypt(row["summary_enc"]) or "",
        "level": row["correction_level"],
        "count": row["checkin_count"],
    }


def recent_turns(db: sqlite3.Connection, user_id: int, n: int = 3) -> list[dict]:
    """최근 체크인/펫응답 N개 — 대화 기억으로 프롬프트에 주입.

    ⚠️ 안전 불변식: 위기(crisis_l2/l3) 턴은 절대 LLM 컨텍스트로 재주입하지 않는다.
    (원문 위기 텍스트가 우회로로 LLM에 도달하거나, 고정 핫라인 응답을
    펫이 '말투'로 학습하는 것을 방지)
    """
    rows = db.execute(
        "SELECT emotion, intensity, free_text_enc, pet_reply_enc, created_at"
        " FROM checkins WHERE user_id = ?"
        " AND COALESCE(route, '') NOT LIKE 'crisis%'"
        " ORDER BY id DESC LIMIT ?",
        (user_id, n),
    ).fetchall()
    turns = []
    for r in reversed(rows):
        turns.append({
            "emotion": r["emotion"],
            "intensity": r["intensity"],
            "user_text": vault.decrypt(r["free_text_enc"]),
            "pet_reply": vault.decrypt(r["pet_reply_enc"]),
            "at": r["created_at"],
        })
    return turns


def build_summary(db: sqlite3.Connection, user_id: int) -> str:
    """최근 14건 감정 흐름 + 주요 맥락을 한 줄로 압축 (규칙 기반).

    기억 M1: 감정 라벨만으로는 '왜'가 없어 대화가 겉돌았다 — 최빈 맥락 태그를
    함께 넣는다. 구체 사건 기억은 memory_episodes(2층)가 담당.
    """
    rows = db.execute(
        "SELECT emotion, intensity, context_tag FROM checkins"
        " WHERE user_id = ? ORDER BY id DESC LIMIT 14",
        (user_id,),
    ).fetchall()
    if not rows:
        return ""
    counts: dict[str, int] = {}
    tag_counts: dict[str, int] = {}
    neg_high_intensity = 0
    for r in rows:
        counts[r["emotion"]] = counts.get(r["emotion"], 0) + 1
        tag = r["context_tag"] if "context_tag" in r.keys() else None
        if tag:
            tag_counts[tag] = tag_counts.get(tag, 0) + 1
        quadrant = EMOTIONS.get(r["emotion"], EMOTIONS["그냥그럼"])[0]
        if quadrant.startswith("negative") and (r["intensity"] or 3) >= 4:
            neg_high_intensity += 1
    top = sorted(counts.items(), key=lambda x: -x[1])[:2]
    summary = "최근 " + "·".join(f"{e}({c}회)" for e, c in top)
    if tag_counts:
        top_tag = max(tag_counts.items(), key=lambda x: x[1])
        if top_tag[1] >= 2:
            summary += f", 주로 '{top_tag[0]}' 상황"
    if neg_high_intensity >= 3:
        summary += ", 강한 부정감정이 이어지는 중"
    return summary


def save_context(
    db: sqlite3.Connection,
    user_id: int,
    profile: dict,
    summary: str,
    count: int,
) -> None:
    db.execute(
        "UPDATE user_context SET persona_enc = ?, summary_enc = ?,"
        " correction_level = ?, checkin_count = ?,"
        " updated_at = datetime('now', 'localtime') WHERE user_id = ?",
        (
            vault.encrypt(persona.dump_profile(profile)),
            vault.encrypt(summary),
            level_for_count(count),
            count,
            user_id,
        ),
    )


# 누구나 쓰는 일반 어미 — '배움의 순간'이 아니다 (ㅋㅋ·진짜·음 같은 개성만 배움)
_GENERIC_ITEMS = {"어", "아", "다", "지", "죠", "네", "요", "네요"}


def record_learnings(db, user_id: int, profile: dict) -> None:
    """update_profile이 남긴 _just_learned를 learnings에 기록 (정규화 중복 제거)."""
    items = profile.pop("_just_learned", None)
    if not items:
        return
    for item in items:
        norm = item.lstrip("~")
        if norm in _GENERIC_ITEMS:
            continue
        dup = db.execute(
            "SELECT 1 FROM learnings WHERE user_id = ? AND (item = ? OR item = ?)",
            (user_id, item, norm),
        ).fetchone()
        if not dup:
            db.execute(
                "INSERT INTO learnings (user_id, item) VALUES (?, ?)",
                (user_id, norm),
            )
