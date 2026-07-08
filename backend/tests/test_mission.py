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
        "username": "acorntester@test.com", "password": "test-pass-123",
        "nickname": "도토리", "pet_name": "다람이",
    })
    r = client.post("/auth/login", json={"username": "acorntester@test.com", "password": "test-pass-123"})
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


# ── Wave 3: 성장·배움·웰빙 ─────────────────────────────
def test_growth_stages():
    from app.acorns import stage_for
    assert stage_for(0) == 0    # 알
    assert stage_for(1) == 1    # 아기 (첫 돌봄에 부화)
    assert stage_for(15) == 2 and stage_for(59) == 2
    assert stage_for(60) == 3 and stage_for(150) == 4


def test_pet_home_has_growth_and_grew_flag():
    r = client.get("/pet", headers={"Authorization": f"Bearer {TOKEN}"}).json()
    g = r["growth"]
    assert set(g) >= {"points", "stage", "label", "next_at", "grew"}
    if g["grew"]:
        client.post("/pet/stage-seen", headers={"Authorization": f"Bearer {TOKEN}"})
        r2 = client.get("/pet", headers={"Authorization": f"Bearer {TOKEN}"}).json()
        assert r2["growth"]["grew"] is False


def test_learning_moment_flow():
    for _ in range(3):  # 같은 표현 3회 → 배움
        client.post("/chat", json={"text": "오늘 완전 재밌었어 ㅋㅋ"},
                    headers={"Authorization": f"Bearer {TOKEN}"})
    r = client.get("/pet", headers={"Authorization": f"Bearer {TOKEN}"}).json()
    nl = r["new_learning"]
    assert nl and nl["item"]
    client.post(f"/pet/learning-seen/{nl['id']}", headers={"Authorization": f"Bearer {TOKEN}"})


def test_wellbeing_flow():
    st = client.get("/wellbeing/status", headers={"Authorization": f"Bearer {TOKEN}"}).json()
    assert len(st["questions"]) == 5 and len(st["choices"]) == 6
    r = client.post("/wellbeing", json={"answers": [3, 4, 2, 3, 3]},
                    headers={"Authorization": f"Bearer {TOKEN}"})
    body = r.json()
    assert body["score"] == 60 and body["pet_comment"]
    # 제출 직후엔 2주간 다시 안 물음
    st2 = client.get("/wellbeing/status", headers={"Authorization": f"Bearer {TOKEN}"}).json()
    assert st2["available"] is False
    hist = client.get("/wellbeing/history", headers={"Authorization": f"Bearer {TOKEN}"}).json()
    assert hist[-1]["score"] == 60


# ── Wave 5: 필요 표출 ─────────────────────────────────
def test_need_detection_negative_streak():
    """이틀 연속 부정 과반 → 펫이 산책의 필요를 내비친다 (격리 유저)."""
    from app.db.database import get_conn
    from app.needs import today_need
    client.post("/auth/signup", json={
        "username": "needtester@test.com", "password": "test-pass-123",
        "nickname": "니드", "pet_name": "니디",
    })
    conn = get_conn()
    uid = conn.execute("SELECT id FROM users WHERE username='needtester@test.com'").fetchone()["id"]
    for day in ("-1 days", "0 days"):  # 정오 고정 — 새벽 실행 시 sleep 우선순위에 걸리지 않게
        conn.execute(
            "INSERT INTO checkins (user_id, emotion, valence, arousal, intensity, created_at)"
            " VALUES (?, '우울', -0.7, -0.5, 3, date('now', 'localtime', ?) || ' 12:00:00')",
            (uid, day),
        )
    conn.commit()
    need = today_need(conn, uid)
    conn.commit()
    assert need is not None and need["kind"] == "walk"
    need2 = today_need(conn, uid)  # 같은 날엔 같은 필요 (고정)
    assert need2 == need
    conn.close()


def test_pet_home_includes_need_and_murmurs():
    r = client.get("/pet", headers={"Authorization": f"Bearer {TOKEN}"}).json()
    assert "need" in r and "murmurs" in r
    assert isinstance(r["murmurs"], list)


# ── 해자 A: 기억 오브젝트 ───────────────────────────────
def test_decor_items_are_objects_with_provenance():
    """/forest items는 provenance 담긴 객체 배열이다 (문자열 배열 아님)."""
    f = _forest()
    assert isinstance(f["items"], list)
    for it in f["items"]:
        assert set(it) >= {"type", "source", "emotion", "note", "created_at"}


def test_hard_day_checkin_earns_lantern():
    """힘든 날(부정·강도4+) 첫 체크인 → 랜턴 기억 오브젝트 (earned)."""
    r = client.post("/auth/signup", json={
        "username": "decor-hard@test.com", "password": "test-pass-123", "pet_name": "등"})
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    body = client.post("/checkin", json={"emotion": "우울", "intensity": 5,
                                         "free_text": "너무 지친 하루였어"}, headers=h).json()
    assert body["earned_decor"] and body["earned_decor"]["type"] == "lantern"
    items = client.get("/forest", headers=h).json()["items"]
    lantern = [i for i in items if i["type"] == "lantern"]
    assert lantern and lantern[0]["source"] == "earned" and lantern[0]["note"]


def test_good_day_earns_flower_once_per_day():
    """좋은 날 첫 체크인 → 꽃. 같은 날 두 번째 체크인은 추가 지급 안 함."""
    r = client.post("/auth/signup", json={
        "username": "decor-good@test.com", "password": "test-pass-123", "pet_name": "꽃"})
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    b1 = client.post("/checkin", json={"emotion": "뿌듯", "intensity": 4}, headers=h).json()
    assert b1["earned_decor"] and b1["earned_decor"]["type"] == "flower"
    b2 = client.post("/checkin", json={"emotion": "행복", "intensity": 4}, headers=h).json()
    assert b2["earned_decor"] is None  # 하루 한 번만
    flowers = [i for i in client.get("/forest", headers=h).json()["items"] if i["type"] == "flower"]
    assert len(flowers) == 1


def test_bought_decor_recorded_as_bought(monkeypatch):
    """구매 장식은 source='bought'로 기록되고 도토리를 쓴다."""
    r = client.post("/auth/signup", json={
        "username": "decor-buy@test.com", "password": "test-pass-123", "pet_name": "삽"})
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    # 도토리 확보: 체크인 몇 번 (일 상한 내)
    for _ in range(3):
        client.post("/checkin", json={"emotion": "편안", "intensity": 3}, headers=h)
    before = client.get("/forest", headers=h).json()["acorns"]
    if before < 2:
        return
    r = client.post("/forest/decorate", json={"type": "flower"}, headers=h)
    assert r.status_code == 200
    bought = [i for i in r.json()["items"] if i["type"] == "flower" and i["source"] == "bought"]
    assert bought and r.json()["acorns"] == before - 2


def test_crisis_checkin_earns_nothing():
    """위기 체크인은 기억 오브젝트를 남기지 않는다 (게임화 금지)."""
    r = client.post("/auth/signup", json={
        "username": "decor-crisis@test.com", "password": "test-pass-123", "pet_name": "밤"})
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    body = client.post("/checkin", json={"emotion": "우울", "intensity": 5,
                                         "free_text": "다 사라지고 싶어"}, headers=h).json()
    assert body["route"].startswith("crisis")
    assert body["earned_decor"] is None
