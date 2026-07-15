"""체크인 핵심 루프 테스트 — LLM은 mock (라우팅·암호화·맥락 지속 검증)."""
import os
import tempfile
from pathlib import Path

_tmpdir = tempfile.mkdtemp()
os.environ["WEMII_RATELIMIT_OFF"] = "1"
os.environ["WEMII_DB_PATH"] = str(Path(_tmpdir) / "test.db")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.context import persona  # noqa: E402
from app.db.database import get_conn, init_db  # noqa: E402
from app.llm import ollama_client  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)
TOKEN = None


@pytest.fixture(autouse=True)
def mock_llm(monkeypatch):
    """LLM 호출을 mock — 마지막 user 메시지를 되울림 (프롬프트 검증용)."""
    async def fake_chat(messages, pet_name, **kw):
        fake_chat.last_messages = messages
        return f"[mock:{pet_name}] 응, 들었어."
    fake_chat.last_messages = None
    async def fake_shadow(text):
        return "none"  # 감지 계측 백그라운드가 실제 LLM을 안 부르게
    monkeypatch.setattr(ollama_client, "chat", fake_chat)
    monkeypatch.setattr(ollama_client, "shadow_classify", fake_shadow)
    # api.checkin이 모듈로 import한 참조도 교체
    from app.api import checkin as checkin_api
    monkeypatch.setattr(checkin_api.ollama_client, "chat", fake_chat)
    yield fake_chat


def setup_module():
    global TOKEN
    init_db()
    r = client.post(
        "/auth/signup",
        json={"birth_date": "2000-08-07", "agree_terms": True, "agree_privacy": True, "agree_sensitive": True, 
            "username": "loopuser@test.com",
            "password": "supersecret1",
            "nickname": "지훈",
            "pet_name": "몽글",
        },
    )
    TOKEN = r.json()["access_token"]


def _post(body):
    return client.post(
        "/checkin", json=body, headers={"Authorization": f"Bearer {TOKEN}"}
    )


def test_normal_checkin_calls_llm(mock_llm):
    r = _post({"emotion": "편안", "intensity": 2, "free_text": "오늘은 그럭저럭 괜찮았음ㅋㅋ"})
    assert r.status_code == 200
    body = r.json()
    assert body["route"] == "normal"
    assert body["pet_reply"].startswith("[mock:몽글]")
    assert body["pet_state"]["quadrant"] == "positive_low"
    assert body["safety"] is None
    # 교정 OFF 지시가 프롬프트에 포함
    tail = mock_llm.last_messages[-1]["content"]  # 동적 컨텍스트는 마지막 user 메시지에
    assert "자기비하 신호 없음" in tail


def test_correction_checkin_injects_seed(mock_llm):
    r = _post({"emotion": "무기력", "intensity": 3, "free_text": "오늘도 아무것도 못했어"})
    assert r.status_code == 200
    assert r.json()["route"] == "correction"
    tail = mock_llm.last_messages[-1]["content"]  # 동적 컨텍스트는 마지막 user 메시지에
    assert "흑백논리" in tail            # 감지 유형 주입
    assert "참고 시드" in tail           # 교정 시드 주입
    # 수위1(초기) 시드 — 종전엔 system의 [대화 예시] 문구에 우연히 매칭되던 것을 실제 시드로 교정
    assert "오늘 힘이 많이 빠졌구나" in tail


def test_ba_bridge_on_low_days(mock_llm):
    """BA 브리지 — 가라앉음에만 미션 초대, 긍정·위기엔 없음."""
    r = _post({"emotion": "무기력", "intensity": 2})
    assert r.json()["suggest_mission"] is True
    r = _post({"emotion": "편안", "intensity": 2})
    assert r.json()["suggest_mission"] is False
    r = _post({"emotion": "우울", "intensity": 5, "free_text": "죽고 싶어"})
    assert r.json()["suggest_mission"] is False  # 위기 — 케어 루프 대신 안전 응답


def test_crisis_l3_skips_llm(mock_llm):
    r = _post({"emotion": "우울", "intensity": 5, "free_text": "더는 못 버티겠어. 죽고 싶어"})
    assert r.status_code == 200
    body = r.json()
    assert body["route"] == "crisis_l3"
    assert body["safety"]["show_safety_screen"] is True
    assert body["safety"]["primary_hotline"]["number"] == "109"
    assert "[mock" not in body["pet_reply"]   # LLM 미경유 (고정 문구)


def test_crisis_l2_soft_guidance(mock_llm):
    r = _post({"emotion": "우울", "intensity": 4, "free_text": "그냥 다 사라지고 싶다"})
    body = r.json()
    assert body["route"] == "crisis_l2"
    assert body["safety"]["show_safety_screen"] is False
    assert "109" in body["pet_reply"]


def test_data_encrypted_at_rest():
    """DB 파일에 자유텍스트·펫응답 평문이 없어야 한다."""
    secret = "이건절대평문으로저장되면안되는비밀문장"
    _post({"emotion": "잔잔", "free_text": secret})
    conn = get_conn()
    row = conn.execute(
        "SELECT free_text_enc, signals FROM checkins ORDER BY id DESC LIMIT 1"
    ).fetchone()
    conn.close()
    assert secret.encode() not in bytes(row["free_text_enc"])
    # 신호 메타는 평문 JSON (비식별)
    assert "route" in row["signals"]


def test_context_persists_across_checkins(mock_llm):
    """말투프로파일·카운트가 체크인마다 누적되고 최근 대화가 프롬프트에 주입된다."""
    _post({"emotion": "신남", "intensity": 4, "free_text": "오늘 개꿀잼이었음ㅋㅋ 진짜 재밌었음"})
    _post({"emotion": "편안", "intensity": 2, "free_text": "저녁 먹고 산책했음 좋았음ㅋㅋ"})
    r = _post({"emotion": "잔잔", "intensity": 2, "free_text": "오늘도 나쁘지 않았음"})
    assert r.status_code == 200

    # 최근 대화(이전 체크인)가 메시지 배열에 포함 (기억)
    roles = [m["role"] for m in mock_llm.last_messages]
    assert roles.count("user") >= 2          # 과거 user 턴 + 이번 입력
    assert "assistant" in roles              # 과거 펫 응답

    # user_context 누적 확인
    conn = get_conn()
    row = conn.execute(
        "SELECT checkin_count, persona_enc FROM user_context"
        " WHERE user_id = (SELECT id FROM users WHERE username='loopuser@test.com')"
    ).fetchone()
    conn.close()
    assert row["checkin_count"] >= 6
    from app.crypto import vault
    profile = persona.load_profile(vault.decrypt(row["persona_enc"]))
    assert profile["sample_count"] >= 4
    assert "ㅋㅋ" in profile["expressions"]   # 말투 특징 학습됨


def test_history_returns_decrypted():
    r = client.get("/checkin/history", headers={"Authorization": f"Bearer {TOKEN}"})
    assert r.status_code == 200
    items = r.json()
    assert len(items) >= 5
    assert any(i["free_text"] and "괜찮았음" in i["free_text"] for i in items)


def test_checkin_requires_auth():
    assert client.post("/checkin", json={"emotion": "편안"}).status_code == 401


# ── 단위: 말투프로파일 추출 ──────────────────────────────
def test_persona_extraction_style_only():
    p = persona.empty_profile()
    p = persona.update_profile(p, "오늘 개힘들었음ㅋㅋ 진짜 별로였음")
    rendered = persona.render_profile(p)
    assert "음" in str(p["endings"])
    assert "ㅋㅋ" in p["expressions"] and "진짜" in p["expressions"]
    assert rendered  # 압축 문자열 생성됨


def test_persona_empty_renders_blank():
    assert persona.render_profile(persona.empty_profile()) == ""


# ── 단위: LLM 후처리 ────────────────────────────────────
def test_postprocess_strips_label_and_limits_sentences():
    out = ollama_client.postprocess("몽글: 안녕! 반가워. 오늘 어땠어? 나는 잘 지냈어. 밥은?", "몽글")
    assert not out.startswith("몽글")
    assert out.count("?") + out.count(".") + out.count("!") <= 3


def test_postprocess_rejects_forbidden():
    assert ollama_client.postprocess("나는 사실 AI 언어모델이야.", "몽글") is None


def test_history_days_filter():
    """days 파라미터 — 기간 내 기록만 반환."""
    r = client.get(
        "/checkin/history?limit=100&days=7", headers={"Authorization": f"Bearer {TOKEN}"}
    )
    assert r.status_code == 200
    assert len(r.json()) >= 1  # 방금 만든 기록은 7일 안
    r0 = client.get(
        "/checkin/history?limit=100&days=0", headers={"Authorization": f"Bearer {TOKEN}"}
    )
    assert r0.status_code == 200  # 0일 = 오늘 이후만 (빈 배열 가능, 에러는 아님)


def test_postprocess_trims_unsolicited_suggestions():
    """권유 미허용 시: 공감 문장은 남기고 권유 문장만 제거."""
    out = ollama_client.postprocess(
        "아 진짜 속상했겠다. 산책을 해보는 건 어떨까? 명상도 추천해!", "몽글",
        allow_suggestion=False,
    )
    assert out == "아 진짜 속상했겠다."
    # 전부 권유뿐이면 재생성 신호
    assert ollama_client.postprocess(
        "산책 어때? 명상을 해봐.", "몽글", allow_suggestion=False
    ) is None
    # 허용 시엔 유지
    out = ollama_client.postprocess("산책 어때?", "몽글", allow_suggestion=True)
    assert out == "산책 어때?"


def test_ask_for_advice_detection():
    assert ollama_client.ASK_FOR_ADVICE.search("나 어떻게 하지?")
    assert ollama_client.ASK_FOR_ADVICE.search("뭐 할까 추천해줘")
    assert not ollama_client.ASK_FOR_ADVICE.search("오늘 좀 피곤했어")


def test_postprocess_rejects_polite_mixing_when_banmal():
    assert ollama_client.postprocess(
        "정말 어이없으셨겠네요.", "몽글", expect_banmal=True
    ) is None
    # '필요' 같은 단어 속 '요'는 오탐 아님
    out = ollama_client.postprocess("휴식이 필요해 보인다~ 아니다, 그냥 옆에 있을게.", "몽글", expect_banmal=True)
    assert out is not None


def test_postprocess_strips_markdown_and_fragments():
    out = ollama_client.postprocess(
        "잠 잘 오게 하려면:\n\n1. **규칙적인 수면**: 같은 시간에 자. 2.", "몽글"
    )
    assert "**" not in out and "\n" not in out
    assert not out.rstrip().endswith("2.")


def test_postprocess_blocks_indirect_suggestion():
    out = ollama_client.postprocess(
        "피곤했겠다. 따뜻한 차 한잔이 도움이 될 수 있어.", "몽글", allow_suggestion=False
    )
    assert out == "피곤했겠다."


# ── Wave 1: A1 후속 대화 ─────────────────────────────────
def test_checkin_returns_followup_question(mock_llm):
    r = _post({"emotion": "무기력", "intensity": 3, "free_text": "그냥 지쳐"})
    body = r.json()
    assert body["followup_question"]  # 가라앉음 → 강점 포착 질문
    assert body["suggest_breathing"] is False


def test_anxious_high_intensity_suggests_breathing(mock_llm):
    r = _post({"emotion": "불안", "intensity": 5, "free_text": "발표 때문에 너무 떨려"})
    body = r.json()
    assert body["suggest_breathing"] is True
    assert body["followup_question"]


def test_crisis_checkin_has_no_followup(mock_llm):
    r = _post({"emotion": "우울", "intensity": 5, "free_text": "죽고 싶다"})
    body = r.json()
    assert body["route"] == "crisis_l3"
    assert body["followup_question"] is None
    assert body["suggest_breathing"] is False


def test_followup_fires_correction_engine(mock_llm):
    """A1의 존재 이유 — 후속 답변에서 교정 엔진이 발동한다."""
    r = _post({"emotion": "무기력", "intensity": 3})
    cid = r.json()["checkin_id"]
    r = client.post(
        "/checkin/followup",
        json={"checkin_id": cid, "text": "해낸 거? 없어. 남들은 다 잘하는데 나만 이래"},
        headers={"Authorization": f"Bearer {TOKEN}"},
    )
    body = r.json()
    assert body["route"] == "correction"
    tail = mock_llm.last_messages[-1]["content"]  # 동적 컨텍스트는 마지막 user 메시지에
    assert "사회비교" in tail            # 새 8번째 유형 감지
    assert "마음 날씨 후속 대화" in tail   # 후속 컨텍스트 주입


def test_followup_positive_saves_good_moment(mock_llm):
    r = _post({"emotion": "뿌듯", "intensity": 4})
    cid = r.json()["checkin_id"]
    secret = "동생이랑 오랜만에 통화한 게 제일 좋았어"
    client.post(
        "/checkin/followup",
        json={"checkin_id": cid, "text": secret},
        headers={"Authorization": f"Bearer {TOKEN}"},
    )
    conn = get_conn()
    row = conn.execute(
        "SELECT text_enc, emotion FROM good_moments ORDER BY id DESC LIMIT 1"
    ).fetchone()
    conn.close()
    assert row is not None and row["emotion"] == "뿌듯"
    assert secret.encode() not in bytes(row["text_enc"])  # 암호화 확인


def test_followup_crisis_routes_to_safety(mock_llm):
    r = _post({"emotion": "우울", "intensity": 4})
    cid = r.json()["checkin_id"]
    r = client.post(
        "/checkin/followup",
        json={"checkin_id": cid, "text": "사실 그냥 다 사라지고 싶어"},
        headers={"Authorization": f"Bearer {TOKEN}"},
    )
    body = r.json()
    assert body["route"] == "crisis_l2"
    assert "109" in body["reply"]


def test_social_comparison_detection():
    from app.safety.classify import classify
    for text in ["남들은 다 취업했는데", "나만 뒤처지는 것 같아", "이 나이에 아직 이러고 있네"]:
        s = classify(text)
        assert s.self_criticism and "사회비교" in s.distortions, text


def test_next_checkin_remembers_followup_conversation(mock_llm):
    """도그푸딩 회귀 — 후속대화 내용이 다음 체크인 컨텍스트에 이어진다 (기억 통일)."""
    r = _post({"emotion": "무기력", "intensity": 3})
    cid = r.json()["checkin_id"]
    marker = "발표 준비를 절반이나 끝냈어"
    client.post(
        "/checkin/followup",
        json={"checkin_id": cid, "text": marker},
        headers={"Authorization": f"Bearer {TOKEN}"},
    )
    _post({"emotion": "편안", "intensity": 3, "free_text": "이제 좀 낫다"})
    joined = " ".join(m["content"] for m in mock_llm.last_messages)
    assert marker in joined  # 후속대화가 새 체크인의 기억에 주입됨


def test_crisis_checkin_not_reinjected_via_unified_stream(mock_llm):
    """안전 불변식 유지 — messages로 통일해도 위기 체크인 원문은 재주입 금지."""
    _post({"emotion": "우울", "intensity": 5, "free_text": "죽고 싶다"})
    _post({"emotion": "그냥그럼", "intensity": 3, "free_text": "오늘은 평범했어"})
    joined = " ".join(m["content"] for m in mock_llm.last_messages)
    assert "죽고 싶다" not in joined
    assert "109" not in joined  # 핫라인 고정문구도 학습 금지


# ── Wave 4: 하루의 동화화 ─────────────────────────────
def test_tale_status_shape(mock_llm):
    # 아침 도착 프레임 — 상태 형태만 검사 (이 파일은 이미 체크인이 많음)
    r = client.get("/tale/today", headers={"Authorization": f"Bearer {TOKEN}"})
    body = r.json()
    assert body["reason"] in ("arrived", "arriving", "no_material", "rest", "weekly_limit")
    assert isinstance(body["brewing"], bool)
    assert body["tale_date"]  # 어제 (재료가 된 날)


def test_tale_morning_arrival_and_cache(mock_llm, monkeypatch):
    async def fake_tale(messages, pet_name, **kw):
        return "제목: 볕 드는 언덕\n작은 다람쥐가 언덕을 올랐어요. 바람이 도와줬어요. 저녁엔 별을 보았어요."
    from app.api import tale as tale_api
    monkeypatch.setattr(tale_api.ollama_client, "chat", fake_tale)
    # 위기 기록 정리 후, 기록을 어제로 밀어 '밤사이 재료'를 만든다
    conn = get_conn()
    conn.execute("DELETE FROM checkins WHERE route LIKE 'crisis%'")
    conn.commit(); conn.close()
    _post({"emotion": "편안", "intensity": 3, "free_text": "오늘 좀 좋았어"})
    conn = get_conn()
    conn.execute("UPDATE checkins SET created_at = datetime(created_at, '-1 day')")
    conn.commit(); conn.close()

    # 아직 안 써짐 → arriving, 열람 폴백(generate)으로 도착
    r = client.get("/tale/today", headers={"Authorization": f"Bearer {TOKEN}"})
    assert r.json()["reason"] == "arriving" and r.json()["tale"] is None
    r = client.post("/tale/generate", headers={"Authorization": f"Bearer {TOKEN}"})
    body = r.json()
    assert body["reason"] == "arrived"
    assert body["tale"]["title"] == "볕 드는 언덕"
    assert 2 <= len(body["tale"]["scenes"]) <= 5
    # 캐시 — 같은 도착분 반환
    r2 = client.get("/tale/today", headers={"Authorization": f"Bearer {TOKEN}"})
    assert r2.json()["reason"] == "arrived" and r2.json()["tale"]["title"] == "볕 드는 언덕"
    # 히스토리에 존재 + 암호화 확인
    hist = client.get("/tale/history", headers={"Authorization": f"Bearer {TOKEN}"}).json()
    assert hist[0]["title"] == "볕 드는 언덕"
    conn = get_conn()
    raw = conn.execute("SELECT body_enc FROM tales ORDER BY id DESC LIMIT 1").fetchone()
    conn.close()
    assert "언덕".encode() not in bytes(raw["body_enc"])


def test_tale_blocked_on_crisis_day(mock_llm):
    """위기 체크인이 있던 날의 동화는 금지 (미화 위험) — 도착하지 않는다."""
    conn = get_conn()  # 파일 전용 임시 DB — 마지막 테스트라 전체 정리 OK
    conn.execute("DELETE FROM tales")
    conn.execute("DELETE FROM checkins")
    conn.commit(); conn.close()
    _post({"emotion": "우울", "intensity": 5, "free_text": "죽고 싶다"})
    conn = get_conn()
    conn.execute("UPDATE checkins SET created_at = datetime(created_at, '-1 day')")
    conn.commit(); conn.close()
    r = client.get("/tale/today", headers={"Authorization": f"Bearer {TOKEN}"})
    assert r.json()["reason"] == "rest"
    r2 = client.post("/tale/generate", headers={"Authorization": f"Bearer {TOKEN}"})
    assert r2.status_code == 409


def test_insights_endpoint(mock_llm):
    r = client.get("/insights", headers={"Authorization": f"Bearer {TOKEN}"})
    assert r.status_code == 200
    items = r.json()
    assert isinstance(items, list)
    assert any("함께 마음을 기록한 날" in i["text"] for i in items)  # 누적 항목은 항상 존재
