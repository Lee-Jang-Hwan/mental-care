"""주간 회고 테스트 — LLM mock."""
import os
import tempfile
from pathlib import Path

_tmpdir = tempfile.mkdtemp()
os.environ["WEMII_RATELIMIT_OFF"] = "1"
os.environ["WEMII_DB_PATH"] = str(Path(_tmpdir) / "test.db")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.db.database import get_conn, init_db  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)
TOKEN = None


@pytest.fixture(autouse=True)
def mock_llm(monkeypatch):
    async def fake_chat(messages, pet_name, **kw):
        fake_chat.last_messages = messages
        return "이번 주도 잘 버텼네, 대견해."
    fake_chat.last_messages = None
    from app.api import checkin as checkin_api
    from app.api import retro as retro_api
    monkeypatch.setattr(retro_api.ollama_client, "chat", fake_chat)
    monkeypatch.setattr(checkin_api.ollama_client, "chat", fake_chat)
    yield fake_chat


def setup_module():
    global TOKEN
    init_db()
    r = client.post(
        "/auth/signup",
        json={"birth_date": "2000-08-07", "agree_terms": True, "agree_privacy": True, "agree_sensitive": True, "username": "retrouser@test.com", "password": "supersecret1", "pet_name": "달"},
    )
    TOKEN = r.json()["access_token"]


def _h():
    return {"Authorization": f"Bearer {TOKEN}"}


def test_retro_unavailable_without_checkins():
    s = client.get("/retro/status", headers=_h()).json()
    assert s["available"] is False
    assert s["week"]["checkin_days"] == 0


def test_retro_flow_and_weekly_uniqueness(mock_llm):
    # 마음 날씨이 생기면 회고 열림
    client.post("/checkin", json={"emotion": "뿌듯", "intensity": 4}, headers=_h())
    s = client.get("/retro/status", headers=_h()).json()
    assert s["available"] is True
    assert s["question"]

    # 제출 → 펫 반응 + 프롬프트에 주간 요약·질문 포함
    r = client.post("/retro", json={"answer": "이번 주는 운동을 시작했어"}, headers=_h())
    assert r.status_code == 200
    assert r.json()["reply"] == "이번 주도 잘 버텼네, 대견해."
    tail = mock_llm.last_messages[-1]["content"]  # 동적 컨텍스트는 마지막 user 메시지에
    assert "주간 회고 시간" in tail
    assert "마음 날씨" in tail  # 주간 요약 주입

    # 같은 주 재제출 → 409, status는 done
    assert client.post("/retro", json={"answer": "또"}, headers=_h()).status_code == 409
    s = client.get("/retro/status", headers=_h()).json()
    assert s["available"] is False and s["done_this_week"] is True

    # 히스토리에 복호화되어 반환
    h = client.get("/retro/history", headers=_h()).json()
    assert len(h) == 1
    assert h[0]["answer"] == "이번 주는 운동을 시작했어"

    # DB에는 평문 없음
    conn = get_conn()
    row = conn.execute("SELECT answer_enc FROM retros").fetchone()
    conn.close()
    assert "운동".encode() not in bytes(row["answer_enc"])


def test_retro_crisis_routes_to_safety(mock_llm):
    """회고 답변에도 안전 프리패스 적용 — 위기면 LLM 미경유."""
    # 새 사용자 (주간 유니크 회피)
    r = client.post(
        "/auth/signup",
        json={"birth_date": "2000-08-07", "agree_terms": True, "agree_privacy": True, "agree_sensitive": True, "username": "retrocrisis@test.com", "password": "supersecret1"},
    )
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    client.post("/checkin", json={"emotion": "우울", "intensity": 5}, headers=h)

    r = client.post("/retro", json={"answer": "이번 주는... 그냥 다 사라지고 싶었어"}, headers=h)
    body = r.json()
    assert body["route"] == "crisis_l2"
    assert body["safety"] is not None
    assert "109" in body["reply"]
    assert body["reply"] != "이번 주도 잘 버텼네, 대견해."  # LLM 미경유
