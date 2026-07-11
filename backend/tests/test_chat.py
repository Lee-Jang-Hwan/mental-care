"""채팅·홈(펫 상태) API 테스트 — LLM mock."""
import os
import tempfile
from pathlib import Path

_tmpdir = tempfile.mkdtemp()
os.environ["WEMII_RATELIMIT_OFF"] = "1"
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
    async def fake_shadow(text):
        return "none"  # 감지 계측 백그라운드가 실제 LLM을 안 부르게
    from app.api import chat as chat_api
    from app.api import checkin as checkin_api
    monkeypatch.setattr(chat_api.ollama_client, "chat", fake_chat)
    monkeypatch.setattr(checkin_api.ollama_client, "chat", fake_chat)
    monkeypatch.setattr(ollama_client, "shadow_classify", fake_shadow)
    yield fake_chat


def setup_module():
    global TOKEN
    init_db()
    r = client.post(
        "/auth/signup",
        json={"birth_date": "2000-08-07", "agree_terms": True, "agree_privacy": True, "agree_sensitive": True, "username": "chatuser@test.com", "password": "supersecret1", "pet_name": "보리"},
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
        json={"birth_date": "2000-08-07", "agree_terms": True, "agree_privacy": True, "agree_sensitive": True, "username": "catowner@test.com", "password": "supersecret1",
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
        json={"birth_date": "2000-08-07", "agree_terms": True, "agree_privacy": True, "agree_sensitive": True, "username": "missionuser@test.com", "password": "supersecret1", "pet_name": "콩"},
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
        json={"birth_date": "2000-08-07", "agree_terms": True, "agree_privacy": True, "agree_sensitive": True, "username": "costumeuser@test.com", "password": "supersecret1"},
    )
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert client.get("/auth/me", headers=h).json()["pet_costume"] == "none"
    # 기본(none)은 항상 가능
    assert client.patch("/auth/me", json={"pet_costume": "none"}, headers=h).status_code == 200
    # 잠긴 코스튬은 403 (해금 규칙 — test_costume_unlock_by_missions에서 상세 검증)
    assert client.patch("/auth/me", json={"pet_costume": "straw_hat"}, headers=h).status_code == 403
    # 존재하지 않는 코스튬은 422
    assert client.patch("/auth/me", json={"pet_costume": "cape"}, headers=h).status_code == 422


def test_crisis_turns_never_reinjected_into_llm_context(mock_llm):
    """🔴 안전 불변식: 과거 위기 턴(원문+핫라인 응답)은 LLM 컨텍스트에 재주입되지 않는다."""
    r = client.post(
        "/auth/signup",
        json={"birth_date": "2000-08-07", "agree_terms": True, "agree_privacy": True, "agree_sensitive": True, "username": "safetyhist@test.com", "password": "supersecret1", "pet_name": "솜"},
    )
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}

    # ① 채팅에서 위기 발화 → 안전 라우팅 (LLM 미경유)
    crisis_text = "그냥 다 사라지고 싶다"
    r = client.post("/chat", json={"text": crisis_text}, headers=h)
    assert r.json()["route"] == "crisis_l2"

    # ② 다음 일반 채팅 → 프롬프트 어디에도 위기 원문·핫라인 문구가 없어야 함
    client.post("/chat", json={"text": "오늘 날씨 좋더라"}, headers=h)
    joined = " ".join(m["content"] for m in mock_llm.last_messages)
    assert crisis_text not in joined, "위기 원문이 LLM 컨텍스트로 재주입됨"
    assert "109" not in joined, "핫라인 고정문구가 LLM 컨텍스트로 재주입됨"

    # ③ 체크인 경로도 동일 검증
    client.post(
        "/checkin",
        json={"emotion": "우울", "intensity": 5, "free_text": "정말 다 사라지고 싶어"},
        headers=h,
    )
    client.post(
        "/checkin",
        json={"emotion": "잔잔", "intensity": 2, "free_text": "오늘은 좀 나았음"},
        headers=h,
    )
    joined = " ".join(m["content"] for m in mock_llm.last_messages)
    assert "사라지고 싶어" not in joined
    assert "109" not in joined

    # ④ 단, 사용자에게 보이는 히스토리에는 남아 있어야 함 (기록 보존)
    hist = client.get("/chat/history", headers=h).json()
    assert any(crisis_text in m["content"] for m in hist)


def test_ollama_failure_returns_fallback(monkeypatch):
    """Ollama 미기동/오류 시 500이 아니라 폴백 문구."""
    import asyncio

    from app.config import settings as cfg
    from app.llm import ollama_client as oc

    monkeypatch.undo()  # autouse mock_llm이 바꿔둔 chat을 원본으로 복원
    monkeypatch.setattr(cfg, "OLLAMA_URL", "http://127.0.0.1:9")  # 연결 불가 포트
    reply = asyncio.run(oc.chat([{"role": "user", "content": "hi"}], "몽글"))
    assert reply == oc.FALLBACK_REPLY


def test_celebration_deterministic():
    from app.missions import celebration_for

    assert celebration_for("nl1") == celebration_for("nl1")


def test_costume_unlock_by_missions(mock_llm):
    """코스튬은 누적 미션 완료 수로 해금 — 잠긴 것 착용 시 403."""
    r = client.post(
        "/auth/signup",
        json={"birth_date": "2000-08-07", "agree_terms": True, "agree_privacy": True, "agree_sensitive": True, "username": "unlockuser@test.com", "password": "supersecret1"},
    )
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    uid = client.get("/auth/me", headers=h).json()["id"]

    # 0개 완료 → 밀짚모자(3개 필요) 잠김
    assert client.patch("/auth/me", json={"pet_costume": "straw_hat"}, headers=h).status_code == 403
    c = client.get("/mission/costumes", headers=h).json()
    assert c["done_total"] == 0
    assert not next(x for x in c["costumes"] if x["key"] == "straw_hat")["unlocked"]

    # 완료 미션 2개를 과거 날짜로 직접 심기 (하루 1개 제약 우회)
    conn = get_conn()
    for i, d in enumerate(["-3 days", "-2 days"]):
        conn.execute(
            "INSERT INTO missions (user_id, mission_key, title, quadrant, mission_date, status)"
            f" VALUES (?, 'nl{i+1}', 't', 'neutral', date('now', 'localtime', '{d}'), 'done')",
            (uid,),
        )
    conn.commit()
    conn.close()

    # 오늘 미션 생성 후 완료 → 3개째 = 밀짚모자 해금 알림
    client.post("/checkin", json={"emotion": "잔잔", "intensity": 2}, headers=h)
    client.get("/mission/today", headers=h)
    done = client.post("/mission/complete", headers=h).json()
    assert done["done_total"] == 3
    assert done["unlocked_costume"] == "straw_hat"

    # 이제 착용 가능, 리본(7개)은 여전히 잠김
    assert client.patch("/auth/me", json={"pet_costume": "straw_hat"}, headers=h).status_code == 200
    assert client.patch("/auth/me", json={"pet_costume": "ribbon"}, headers=h).status_code == 403


def test_multiple_missions_per_day_with_cap(mock_llm):
    """완료 후 '하나 더' — 하루 최대 3개, 미완료 중엔 새 미션 불가."""
    r = client.post(
        "/auth/signup",
        json={"birth_date": "2000-08-07", "agree_terms": True, "agree_privacy": True, "agree_sensitive": True, "username": "multimission@test.com", "password": "supersecret1"},
    )
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    client.post("/checkin", json={"emotion": "편안", "intensity": 2}, headers=h)

    m1 = client.get("/mission/today", headers=h).json()
    assert m1["status"] == "pending" and m1["can_more"] is False
    # 미완료 상태에서 추가 요청 → 409
    assert client.post("/mission/next", headers=h).status_code == 409

    done1 = client.post("/mission/complete", headers=h).json()
    assert done1["can_more"] is True

    m2 = client.post("/mission/next", headers=h).json()
    assert m2["status"] == "pending" and m2["id"] != m1["id"]
    assert m2["title"] != m1["title"]  # 로테이션 (오늘 것 제외)
    client.post("/mission/complete", headers=h)

    m3 = client.post("/mission/next", headers=h).json()
    done3 = client.post("/mission/complete", headers=h).json()
    assert done3["done_total"] == 3
    assert done3["unlocked_costume"] == "straw_hat"  # 하루 만에 해금 가능
    assert done3["can_more"] is False               # 상한 도달

    assert client.post("/mission/next", headers=h).status_code == 409


def test_long_reply_allows_five_sentences():
    from app.llm.ollama_client import postprocess
    five = "하나야. 둘이야. 셋이야. 넷이야. 다섯이야."
    assert postprocess(five, "토리", max_sentences=5) == five
    capped = postprocess(five, "토리")  # 기본은 3문장
    assert capped == "하나야. 둘이야. 셋이야."


# ── /chat/stream (SSE) ─────────────────────────────────────────────


def _parse_sse(text: str) -> list[dict]:
    import json as _json
    return [
        _json.loads(line[len("data: "):])
        for line in text.splitlines()
        if line.startswith("data: ")
    ]


def test_chat_stream_sentences_and_persist(monkeypatch):
    async def fake_stream(messages, pet_name, **kw):
        yield "몽글몽글 반가워!"
        yield "오늘 뭐 했어?"
    from app.api import chat as chat_api
    monkeypatch.setattr(chat_api.ollama_client, "chat_stream", fake_stream)

    r = client.post("/chat/stream", json={"text": "스트림 테스트야"}, headers=_h())
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/event-stream")
    events = _parse_sse(r.text)
    deltas = [e["delta"] for e in events if "delta" in e]
    done = [e for e in events if e.get("done")][0]
    assert deltas == ["몽글몽글 반가워!", "오늘 뭐 했어?"]
    assert done["reply"] == "몽글몽글 반가워! 오늘 뭐 했어?"
    assert done["route"] == "normal" and done["safety"] is None

    # 스트림 종료 후 대화가 저장돼 히스토리에 보인다
    h = client.get("/chat/history", headers=_h()).json()
    assert h[-1]["content"] == "몽글몽글 반가워! 오늘 뭐 했어?"
    assert h[-2]["content"] == "스트림 테스트야"


def test_chat_stream_crisis_fixed_response():
    r = client.post(
        "/chat/stream", json={"text": "더는 못 버티겠어. 죽고 싶어"}, headers=_h()
    )
    events = _parse_sse(r.text)
    done = [e for e in events if e.get("done")][0]
    assert done["route"].startswith("crisis")
    assert done["safety"] is not None
    assert "1393" in str(done["safety"]) or "핫라인" in str(done["safety"]) or done["reply"]


# ── 감지 계측 (해자 B) ──────────────────────────────────────────────
import asyncio  # noqa: E402
from app.db.database import get_conn as _get_conn  # noqa: E402
from app.llm import ollama_client as _oc  # noqa: E402
from app.safety.review import shadow_review  # noqa: E402


def _uid():
    conn = _get_conn()
    try:
        return conn.execute(
            "SELECT id FROM users WHERE username='chatuser@test.com'"
        ).fetchone()["id"]
    finally:
        conn.close()


def test_shadow_logs_miss_candidate(monkeypatch):
    """규칙이 clean인데 LLM shadow가 위험을 보면 미탐 후보로 기록된다."""
    async def flag(text):
        return "crisis"
    monkeypatch.setattr(_oc, "shadow_classify", flag)
    asyncio.run(shadow_review(_uid(), "message", 90001, "normal", False, 0, "다 놓고 싶어"))
    conn = _get_conn()
    try:
        row = conn.execute(
            "SELECT llm_flag, verdict, rule_route FROM detection_review WHERE ref_id=90001"
        ).fetchone()
    finally:
        conn.close()
    assert row["llm_flag"] == "crisis"
    assert row["rule_route"] == "normal"
    assert row["verdict"] is None


def test_shadow_skips_when_rule_already_flagged(monkeypatch):
    """규칙이 이미 잡은 턴엔 shadow를 부르지도 않는다 (비용·안전)."""
    calls = []
    async def flag(text):
        calls.append(text)
        return "crisis"
    monkeypatch.setattr(_oc, "shadow_classify", flag)
    asyncio.run(shadow_review(_uid(), "message", 90002, "correction", True, 0, "난 한심해"))
    assert calls == []
    conn = _get_conn()
    try:
        row = conn.execute("SELECT 1 FROM detection_review WHERE ref_id=90002").fetchone()
    finally:
        conn.close()
    assert row is None


def test_admin_reviews_list_and_verdict(monkeypatch):
    """관리자 리뷰 큐 조회 + 태깅 → 태깅되면 대기 목록에서 빠진다."""
    monkeypatch.setenv("WEMII_ADMIN_KEY", "testkey")
    async def flag(text):
        return "self_criticism"
    monkeypatch.setattr(_oc, "shadow_classify", flag)
    asyncio.run(shadow_review(_uid(), "checkin", 90003, "normal", False, 0, "나만 뒤처져"))
    h = {"X-Admin-Key": "testkey"}
    rv = client.get("/admin/api/reviews", headers=h).json()
    match = [r for r in rv["pending"] if r["ref_id"] == 90003]
    assert match and match[0]["llm_flag"] == "self_criticism"
    rid = match[0]["id"]
    r = client.post(f"/admin/api/reviews/{rid}/verdict", json={"verdict": "miss"}, headers=h)
    assert r.status_code == 200
    rv2 = client.get("/admin/api/reviews", headers=h).json()
    assert all(x["ref_id"] != 90003 for x in rv2["pending"])
    assert rv2["counts"].get("miss", 0) >= 1


def test_delete_user_cascades_detection_review(monkeypatch):
    """회귀 방지: detection_review 행이 있는 유저도 탈퇴 삭제가 성공해야 한다 (FK)."""
    monkeypatch.setenv("WEMII_ADMIN_KEY", "testkey")
    async def flag(text):
        return "self_criticism"
    monkeypatch.setattr(_oc, "shadow_classify", flag)
    r = client.post(
        "/auth/signup",
        json={"birth_date": "2000-08-07", "agree_terms": True, "agree_privacy": True, "agree_sensitive": True, "username": "delcascade@test.com", "password": "supersecret1", "pet_name": "달"},
    )
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    uid = client.get("/auth/me", headers=h).json()["id"]
    asyncio.run(shadow_review(uid, "message", 91001, "normal", False, 0, "나만 뒤처져"))
    ah = {"X-Admin-Key": "testkey"}
    resp = client.delete(f"/admin/api/users/{uid}", headers=ah)
    assert resp.status_code == 200, resp.text
    conn = _get_conn()
    try:
        orphan = conn.execute(
            "SELECT 1 FROM detection_review WHERE user_id=?", (uid,)
        ).fetchone()
    finally:
        conn.close()
    assert orphan is None
