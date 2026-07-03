"""채팅·홈(펫 상태) API 테스트 — LLM mock."""
import os
import tempfile
from pathlib import Path

_tmpdir = tempfile.mkdtemp()
os.environ["WEMII_DB_PATH"] = str(Path(_tmpdir) / "test.db")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.db.database import get_conn, init_db  # noqa: E402
from app.llm import ollama_client  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)
TOKEN = None


@pytest.fixture(autouse=True)
def mock_llm(monkeypatch):
    async def fake_chat(messages, pet_name, **kw):
        fake_chat.last_messages = messages
        return "응 나 여기 있어!"
    fake_chat.last_messages = None
    from app.api import chat as chat_api
    from app.api import checkin as checkin_api
    monkeypatch.setattr(chat_api.ollama_client, "chat", fake_chat)
    monkeypatch.setattr(checkin_api.ollama_client, "chat", fake_chat)
    yield fake_chat


def setup_module():
    global TOKEN
    init_db()
    r = client.post(
        "/auth/signup",
        json={"username": "chatuser", "password": "supersecret1", "pet_name": "보리"},
    )
    TOKEN = r.json()["access_token"]


def _h():
    return {"Authorization": f"Bearer {TOKEN}"}


def test_chat_normal_and_history_roundtrip(mock_llm):
    r = client.post("/chat", json={"text": "보리야 뭐해?"}, headers=_h())
    assert r.status_code == 200
    assert r.json()["route"] == "normal"
    assert r.json()["reply"] == "응 나 여기 있어!"

    r = client.post("/chat", json={"text": "오늘 좀 피곤했어"}, headers=_h())
    assert r.status_code == 200

    # 히스토리: user/pet 턴이 순서대로
    h = client.get("/chat/history", headers=_h()).json()
    roles = [m["role"] for m in h]
    assert roles == ["user", "pet", "user", "pet"]
    assert h[0]["content"] == "보리야 뭐해?"

    # 두 번째 호출의 프롬프트에 첫 대화가 기억으로 포함됨
    joined = " ".join(m["content"] for m in mock_llm.last_messages)
    assert "보리야 뭐해?" in joined


def test_chat_crisis_l3_fixed_response(mock_llm):
    r = client.post("/chat", json={"text": "죽고 싶어"}, headers=_h())
    body = r.json()
    assert body["route"] == "crisis_l3"
    assert body["safety"]["show_safety_screen"] is True
    assert "109" in str(body["safety"]["hotlines"])
    assert body["reply"] != "응 나 여기 있어!"  # LLM 미경유


def test_chat_content_encrypted():
    secret = "채팅비밀문장절대평문금지"
    client.post("/chat", json={"text": secret}, headers=_h())
    conn = get_conn()
    rows = conn.execute("SELECT content_enc FROM messages").fetchall()
    conn.close()
    assert all(secret.encode() not in bytes(r["content_enc"]) for r in rows)


def test_pet_home_state(mock_llm):
    # 체크인 전: 기본 상태
    r = client.get("/pet", headers=_h()).json()
    assert r["pet_name"] == "보리"
    assert r["checked_in_today"] is False

    # 체크인 후: 감정 반영 + 오늘 완료
    client.post(
        "/checkin",
        json={"emotion": "뿌듯", "intensity": 4, "free_text": "오늘 할 일 다 했음"},
        headers=_h(),
    )
    r = client.get("/pet", headers=_h()).json()
    assert r["emotion"] == "뿌듯"
    assert r["pet_state"]["quadrant"] == "positive_high"
    assert r["checked_in_today"] is True
    assert r["checkin_count"] >= 1


def test_chat_requires_auth():
    assert client.post("/chat", json={"text": "hi"}).status_code == 401


def test_pet_species_in_signup_and_home():
    r = client.post(
        "/auth/signup",
        json={"username": "catowner", "password": "supersecret1",
              "pet_name": "나비", "pet_species": "cat"},
    )
    assert r.status_code == 201
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert client.get("/auth/me", headers=h).json()["pet_species"] == "cat"
    assert client.get("/pet", headers=h).json()["pet_species"] == "cat"
    # 종류 변경
    r = client.patch("/auth/me", json={"pet_species": "penguin"}, headers=h)
    assert r.json()["pet_species"] == "penguin"
    # 잘못된 종류 거부
    r = client.patch("/auth/me", json={"pet_species": "dragon"}, headers=h)
    assert r.status_code == 422


def test_mission_today_and_complete():
    r = client.post(
        "/auth/signup",
        json={"username": "missionuser", "password": "supersecret1", "pet_name": "콩"},
    )
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}

    # 체크인(가라앉음) 후 미션 생성 → 사분면 일치
    client.post("/checkin", json={"emotion": "무기력", "intensity": 3}, headers=h)
    m1 = client.get("/mission/today", headers=h).json()
    assert m1["quadrant"] == "negative_low"
    assert m1["status"] == "pending"

    # 같은 날 재요청 → 같은 미션 (하루 1개)
    m2 = client.get("/mission/today", headers=h).json()
    assert m2["id"] == m1["id"] and m2["title"] == m1["title"]

    # 완료 → 축하 문구 + 통계 반영
    done = client.post("/mission/complete", headers=h).json()
    assert done["status"] == "done"
    assert done["celebration"]
    assert client.get("/mission/stats", headers=h).json()["done_total"] == 1

    # 완료 후 재조회에도 celebration 유지
    m3 = client.get("/mission/today", headers=h).json()
    assert m3["status"] == "done" and m3["celebration"]


def test_mission_requires_auth():
    assert client.get("/mission/today").status_code == 401


def test_pet_costume_update():
    r = client.post(
        "/auth/signup",
        json={"username": "costumeuser", "password": "supersecret1"},
    )
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert client.get("/auth/me", headers=h).json()["pet_costume"] == "none"
    r = client.patch("/auth/me", json={"pet_costume": "straw_hat"}, headers=h)
    assert r.json()["pet_costume"] == "straw_hat"
    assert client.get("/pet", headers=h).json()["pet_costume"] == "straw_hat"
    assert client.patch("/auth/me", json={"pet_costume": "cape"}, headers=h).status_code == 422
