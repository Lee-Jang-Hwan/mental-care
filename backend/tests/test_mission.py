"""도토리 경제 테스트 — 적립 상한·간식·장식 (Wave 2)."""
import os
import tempfile
from pathlib import Path

_tmpdir = tempfile.mkdtemp()
os.environ["WEMII_DB_PATH"] = str(Path(_tmpdir) / "test.db")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.db.database import init_db  # noqa: E402
from app.llm import ollama_client  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)
TOKEN = None


@pytest.fixture(autouse=True)
def mock_llm(monkeypatch):
    async def fake_chat(messages, pet_name, **kw):
        return "응, 들었어."
    monkeypatch.setattr(ollama_client, "chat", fake_chat)
    from app.api import checkin as checkin_api
    monkeypatch.setattr(checkin_api.ollama_client, "chat", fake_chat)
    yield


def setup_module():
    global TOKEN
    init_db()
    client.post("/auth/signup", json={
        "username": "acorntester", "password": "test-pass-123",
        "nickname": "도토리", "pet_name": "다람이",
    })
    r = client.post("/auth/login", json={"username": "acorntester", "password": "test-pass-123"})
    TOKEN = r.json()["access_token"]

def _forest():
    return client.get("/forest", headers={"Authorization": f"Bearer {TOKEN}"}).json()


def test_acorns_awarded_and_capped():
    start = _forest()["acorns"]
    # 체크인 적립
    client.post("/checkin", json={"emotion": "편안", "intensity": 3},
                headers={"Authorization": f"Bearer {TOKEN}"})
    assert _forest()["acorns"] == start + 1
    # 일 상한 5 — 초과 적립 안 됨
    for _ in range(8):
        client.post("/checkin", json={"emotion": "편안", "intensity": 3},
                    headers={"Authorization": f"Bearer {TOKEN}"})
    f = _forest()
    assert f["earned_today"] <= f["daily_cap"] == 5


def test_treat_spends_and_reacts():
    for _ in range(3):  # 적립 확보 (상한 내)
        client.post("/checkin", json={"emotion": "편안", "intensity": 3},
                    headers={"Authorization": f"Bearer {TOKEN}"})
    before = _forest()["acorns"]
    if before < 1:
        return  # 상한 소진 시 스킵 (다른 테스트와 날짜 공유)
    r = client.post("/forest/treat", headers={"Authorization": f"Bearer {TOKEN}"})
    body = r.json()
    assert r.status_code == 200 and body["reaction"]
    assert body["acorns"] == before - 1


def test_decorate_respects_catalog():
    r = client.post("/forest/decorate", json={"type": "없는거"},
                    headers={"Authorization": f"Bearer {TOKEN}"})
    assert r.status_code == 400
