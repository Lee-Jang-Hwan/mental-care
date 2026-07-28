"""장기 기억(에피소드·사실) 테스트 — 추출은 LLM mock, 안전 불변식 중심.

핵심 검증:
- 위기(crisis) 턴은 추출 입력에 절대 들어가지 않는다
- 위기 직후(3일)에는 기억 주입이 침묵한다
- 선제 질문 게이트(플래그·위기 창·부정 loop 차단·하루 1회)
- 열람/삭제 API + L2 반복·빈도 마킹
"""
import os
import tempfile
from pathlib import Path

_tmpdir = tempfile.mkdtemp()
os.environ["WEMII_RATELIMIT_OFF"] = "1"
os.environ["WEMII_DB_PATH"] = str(Path(_tmpdir) / "test.db")

import asyncio  # noqa: E402
import json  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import memory  # noqa: E402
from app.crypto import vault  # noqa: E402
from app.db.database import get_conn, init_db  # noqa: E402
from app.main import app  # noqa: E402
from app.safety.frequency import record_l2_repeat  # noqa: E402

client = TestClient(app)
TOKEN = None
UID = None


def setup_module():
    global TOKEN, UID
    init_db()
    r = client.post(
        "/auth/signup",
        json={"birth_date": "1995-01-01", "agree_terms": True, "agree_privacy": True,
              "agree_sensitive": True, "username": "memuser@test.com",
              "password": "supersecret1", "pet_name": "미미"},
    )
    TOKEN = r.json()["access_token"]
    conn = get_conn()
    UID = conn.execute("SELECT id FROM users WHERE username='memuser@test.com'").fetchone()["id"]
    conn.close()


def _h():
    return {"Authorization": f"Bearer {TOKEN}"}


def _insert_msg(conn, text, route="normal", day_offset=1, role="user"):
    conn.execute(
        "INSERT INTO messages (user_id, role, content_enc, route, created_at)"
        " VALUES (?, ?, ?, ?, datetime('now','localtime', ?))",
        (UID, role, vault.encrypt(text), route, f"-{day_offset} days"),
    )
    conn.commit()


def test_extraction_excludes_crisis_and_stores_episode(monkeypatch):
    conn = get_conn()
    _insert_msg(conn, "내일 오후에 팀 발표가 있어서 자료를 만들었어", day_offset=1)
    # 위기는 다른 날에 — 위기 있던 날은 하루 통째로 기억에서 제외되므로(케어 검수 ④-b)
    _insert_msg(conn, "죽고 싶다는 생각이 들어", route="crisis_l3", day_offset=2)

    captured = {}

    async def fake_extract(texts):
        captured["texts"] = texts
        return {"gist": "팀 발표 자료를 준비함", "topics": ["발표"], "people": [],
                "open_loop": {"text": "내일 팀 발표", "valence": "neu"},
                "facts": [{"kind": "situation", "key": "직장", "value": "팀 발표 준비 중"}]}

    monkeypatch.setattr(memory, "_extract_one", fake_extract)
    asyncio.run(memory.extract_pending(UID))

    # 위기 원문은 추출 입력에 없어야 한다 (안전 불변식)
    assert all("죽고" not in t for t in captured["texts"])

    conn2 = get_conn()
    ep = conn2.execute(
        "SELECT * FROM memory_episodes WHERE user_id=? AND gist_enc IS NOT NULL", (UID,)
    ).fetchone()
    assert ep is not None
    assert "발표" in vault.decrypt(ep["gist_enc"])
    fact = conn2.execute("SELECT * FROM memory_facts WHERE user_id=?", (UID,)).fetchone()
    assert fact["key"] == "직장"
    conn2.close()
    conn.close()


def test_memory_block_injected_and_relevant():
    conn = get_conn()
    # 첫 테스트가 남긴 위기 턴 정리 (위기 3일 침묵 게이트가 정상 발동하므로)
    conn.execute("DELETE FROM messages WHERE user_id=? AND route LIKE 'crisis%'", (UID,))
    conn.commit()
    block = memory.memory_block(conn, UID, "발표 준비 얘기하자")
    assert "발표" in block
    assert len(block) <= memory.BLOCK_BUDGET
    conn.close()


def test_memory_block_silent_after_crisis():
    conn = get_conn()
    _insert_msg(conn, "너무 힘들다", route="crisis_l2", day_offset=0)
    assert memory.memory_block(conn, UID, "발표") == ""  # 위기 3일 창 — 침묵
    conn.execute(
        "DELETE FROM messages WHERE user_id=? AND route='crisis_l2'"
        " AND date(created_at)=date('now','localtime')", (UID,))
    conn.commit()
    conn.close()


def test_open_loop_gates():
    conn = get_conn()
    # 정상: 어제의 neu loop → 질문 후보
    loop = memory.pending_open_loop(conn, UID)
    assert loop and "발표" in loop["text"]

    # 부정 valence loop는 검수 전 차단
    conn.execute(
        "UPDATE memory_episodes SET open_loop_enc=?, valence='neg' WHERE user_id=?",
        (vault.encrypt(json.dumps({"text": "시험 걱정", "valence": "neg",
                                   "asked": 0, "resolved": 0})), UID))
    conn.commit()
    assert memory.pending_open_loop(conn, UID) is None

    # 되돌리고 asked 마킹하면 하루 1회 게이트에 걸린다
    conn.execute(
        "UPDATE memory_episodes SET open_loop_enc=?, valence='neu' WHERE user_id=?",
        (vault.encrypt(json.dumps({"text": "내일 팀 발표", "valence": "neu",
                                   "asked": 0, "resolved": 0})), UID))
    conn.commit()
    loop = memory.pending_open_loop(conn, UID)
    memory.mark_loop_asked(conn, loop["episode_id"])
    conn.commit()
    assert memory.pending_open_loop(conn, UID) is None
    conn.close()


def test_open_loop_blocked_in_crisis_window():
    conn = get_conn()
    _insert_msg(conn, "사라지고 싶어", route="crisis_l2", day_offset=2)
    assert memory.pending_open_loop(conn, UID) is None  # 위기 14일 창
    conn.execute(
        "DELETE FROM messages WHERE user_id=? AND route='crisis_l2'", (UID,))
    conn.commit()
    conn.close()


def test_memory_api_list_and_delete():
    r = client.get("/memory", headers=_h())
    assert r.status_code == 200
    data = r.json()
    assert data["episodes"] and data["facts"]
    ep_id = data["episodes"][0]["id"]
    fact_id = data["facts"][0]["id"]
    assert client.delete(f"/memory/episodes/{ep_id}", headers=_h()).json()["deleted"]
    assert client.delete(f"/memory/facts/{fact_id}", headers=_h()).json()["deleted"]
    # 남의 것/없는 것은 404
    assert client.delete(f"/memory/episodes/{ep_id}", headers=_h()).status_code == 404


def test_l2_repeat_marking():
    conn = get_conn()
    _insert_msg(conn, "살기 싫다", route="crisis_l2", day_offset=0)
    row_id = conn.execute("SELECT MAX(id) AS m FROM messages").fetchone()["m"]
    assert record_l2_repeat(conn, UID, "message", row_id) is False  # 창 내 1회뿐

    _insert_msg(conn, "다 사라졌으면", route="crisis_l2", day_offset=0)
    row_id = conn.execute("SELECT MAX(id) AS m FROM messages").fetchone()["m"]
    assert record_l2_repeat(conn, UID, "message", row_id) is True  # 임계 도달
    conn.commit()
    assert record_l2_repeat(conn, UID, "message", row_id) is False  # 1일 1회
    mark = conn.execute(
        "SELECT * FROM detection_review WHERE user_id=? AND llm_flag='l2_repeat'", (UID,)
    ).fetchone()
    assert mark is not None
    conn.close()


def test_sensitive_open_loop_blocked():
    """민감 주제(병원·이별 등)는 규칙이 선제 질문을 차단 — LLM valence에 안 기댐."""
    conn = get_conn()
    conn.execute("DELETE FROM memory_episodes WHERE user_id=?", (UID,))
    conn.execute("DELETE FROM messages WHERE user_id=? AND route LIKE 'crisis%'", (UID,))
    conn.execute(
        "INSERT INTO memory_episodes (user_id, day, gist_enc, topics, open_loop_enc,"
        " valence, expires_at) VALUES (?, date('now','localtime','-1 day'), ?, '[]', ?,"
        " 'neu', date('now','localtime','+180 days'))",
        (UID, vault.encrypt("병원에 다녀옴"),
         vault.encrypt(json.dumps({"text": "병원 검사 결과 듣기", "valence": "neu",
                                   "asked": 0, "resolved": 0}, ensure_ascii=False))))
    conn.commit()
    assert memory.pending_open_loop(conn, UID) is None
    conn.close()


def test_neg_episode_excluded_in_crisis_window():
    """부정 에피소드는 평시 최대 1건 주입, 위기 14일 창에서는 제외."""
    conn = get_conn()
    conn.execute("DELETE FROM memory_episodes WHERE user_id=?", (UID,))
    conn.execute("DELETE FROM messages WHERE user_id=? AND route LIKE 'crisis%'", (UID,))
    conn.execute(
        "INSERT INTO memory_episodes (user_id, day, gist_enc, topics, valence, expires_at)"
        " VALUES (?, date('now','localtime','-2 day'), ?, ?, 'neg',"
        " date('now','localtime','+180 days'))",
        (UID, vault.encrypt("시험을 망쳐서 속상해함"),
         json.dumps(["시험"], ensure_ascii=False)))
    conn.commit()
    assert "시험" in memory.memory_block(conn, UID, "시험 얘기")  # 평시 — 1건 허용
    _insert_msg(conn, "사라지고 싶어", route="crisis_l2", day_offset=5)  # 14일 창 (3일 밖)
    assert "시험" not in memory.memory_block(conn, UID, "시험 얘기")
    conn.execute("DELETE FROM messages WHERE user_id=? AND route LIKE 'crisis%'", (UID,))
    conn.commit()
    conn.close()


def test_summary_includes_context_tag():
    from app.context.state import build_summary
    conn = get_conn()
    for _ in range(2):
        conn.execute(
            "INSERT INTO checkins (user_id, emotion, valence, arousal, intensity, context_tag)"
            " VALUES (?, '무기력', -1, -1, 3, '일·공부')", (UID,))
    conn.commit()
    s = build_summary(conn, UID)
    assert "일·공부" in s
    conn.close()
