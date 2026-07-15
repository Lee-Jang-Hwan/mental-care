"""P2 기억·기록 테스트 — 사진 체크인(#5)·숲 폴라로이드(#2)·함께한 날(#1 잔여).

핵심 검증: EXIF(위치정보) 제거, 디스크 암호화, 소유권, 슬롯 3 강제,
위기 기록 걸기 차단, 기념일 1회성.
"""
import io
import os
import tempfile
from pathlib import Path

_tmpdir = tempfile.mkdtemp()
os.environ["WEMII_RATELIMIT_OFF"] = "1"
os.environ["WEMII_DB_PATH"] = str(Path(_tmpdir) / "test.db")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

from app.db.database import get_conn, init_db  # noqa: E402
from app.llm import ollama_client  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)
TOKEN = None
USER_ID = None


@pytest.fixture(autouse=True)
def mock_llm(monkeypatch):
    async def fake_chat(messages, pet_name, **kw):
        return f"[mock:{pet_name}] 응, 들었어."
    async def fake_shadow(text):
        return "none"
    monkeypatch.setattr(ollama_client, "chat", fake_chat)
    monkeypatch.setattr(ollama_client, "shadow_classify", fake_shadow)
    from app.api import checkin as checkin_api
    monkeypatch.setattr(checkin_api.ollama_client, "chat", fake_chat)
    yield fake_chat


def setup_module():
    global TOKEN, USER_ID
    init_db()
    r = client.post(
        "/auth/signup",
        json={
            "birth_date": "2000-08-07", "agree_terms": True,
            "agree_privacy": True, "agree_sensitive": True,
            "username": "p2user@test.com", "password": "supersecret1",
            "nickname": "지훈", "pet_name": "몽글",
        },
    )
    TOKEN = r.json()["access_token"]
    db = get_conn()
    USER_ID = db.execute(
        "SELECT id FROM users WHERE username='p2user@test.com'"
    ).fetchone()["id"]
    db.close()


def _h(token=None):
    return {"Authorization": f"Bearer {token or TOKEN}"}


def _checkin(**over):
    body = {"emotion": "설렘", "intensity": 3, "free_text": "산책하다 예쁜 꽃 봤어"}
    body.update(over)
    r = client.post("/checkin", json=body, headers=_h())
    assert r.status_code == 200
    return r.json()


def _jpeg_with_gps() -> bytes:
    """EXIF(기기·시각 메타)가 박힌 JPEG — 제거 검증용."""
    img = Image.new("RGB", (64, 48), (200, 120, 80))
    exif = Image.Exif()
    exif[0x010F] = "TestCam"                    # Make
    exif[0x0132] = "2026:07:13 12:00:00"        # DateTime
    buf = io.BytesIO()
    img.save(buf, format="JPEG", exif=exif)
    return buf.getvalue()


# ── #5 사진 체크인 ────────────────────────────────────────────────


def test_photo_upload_strips_exif_and_encrypts_at_rest():
    cid = _checkin()["checkin_id"]
    raw = _jpeg_with_gps()
    assert b"TestCam" in raw  # 원본엔 EXIF가 있다

    r = client.post(
        f"/checkin/{cid}/photo", headers=_h(),
        files={"file": ("moment.jpg", raw, "image/jpeg")},
    )
    assert r.status_code == 200
    photo_id = r.json()["photo_id"]

    # 디스크의 파일은 JPEG이 아니라 암호문
    from app.config import settings
    stored = (settings.DB_PATH.parent / "photos" / str(USER_ID) / f"{photo_id}.enc").read_bytes()
    assert not stored.startswith(b"\xff\xd8")
    assert b"TestCam" not in stored

    # 조회하면 JPEG이고 EXIF는 사라져 있다
    r = client.get(f"/checkin/photo/{photo_id}", headers=_h())
    assert r.status_code == 200
    served = Image.open(io.BytesIO(r.content))
    assert served.format == "JPEG"
    assert not served.getexif()

    # 히스토리에 photo_id가 실린다
    r = client.get("/checkin/history?limit=1", headers=_h())
    assert r.json()[0]["photo_id"] == photo_id


def test_photo_rejects_non_image_and_wrong_owner():
    cid = _checkin()["checkin_id"]
    r = client.post(
        f"/checkin/{cid}/photo", headers=_h(),
        files={"file": ("evil.jpg", b"not an image at all", "image/jpeg")},
    )
    assert r.status_code == 400

    # 다른 사용자는 남의 체크인에 못 붙이고, 남의 사진도 못 본다
    r2 = client.post(
        "/auth/signup",
        json={
            "birth_date": "2001-01-01", "agree_terms": True,
            "agree_privacy": True, "agree_sensitive": True,
            "username": "p2other@test.com", "password": "supersecret1",
            "nickname": "타인", "pet_name": "냥이",
        },
    )
    other = r2.json()["access_token"]
    r = client.post(
        f"/checkin/{cid}/photo", headers=_h(other),
        files={"file": ("x.jpg", _jpeg_with_gps(), "image/jpeg")},
    )
    assert r.status_code == 404

    db = get_conn()
    pid = db.execute(
        "SELECT photo_id FROM checkins WHERE user_id=? AND photo_id IS NOT NULL", (USER_ID,)
    ).fetchone()["photo_id"]
    db.close()
    assert client.get(f"/checkin/photo/{pid}", headers=_h(other)).status_code == 404


def test_photo_monthly_quota_for_free_plan():
    db = get_conn()
    db.execute("UPDATE users SET plan='free' WHERE id=?", (USER_ID,))
    db.commit()
    db.close()
    from app import photos as photos_mod
    cid = _checkin()["checkin_id"]
    try:
        # 이번 달 업로드를 상한까지 채운 상태를 흉내
        db = get_conn()
        for _ in range(photos_mod.FREE_MONTHLY_PHOTOS):
            db.execute(
                "INSERT INTO checkins (user_id, emotion, photo_id) VALUES (?, '편안', 'dummy')",
                (USER_ID,),
            )
        db.commit()
        db.close()
        r = client.post(
            f"/checkin/{cid}/photo", headers=_h(),
            files={"file": ("m.jpg", _jpeg_with_gps(), "image/jpeg")},
        )
        assert r.status_code == 403
    finally:
        db = get_conn()
        db.execute("DELETE FROM checkins WHERE photo_id='dummy'")
        db.execute("UPDATE users SET plan='beta' WHERE id=?", (USER_ID,))
        db.commit()
        db.close()


# ── #2 숲 폴라로이드 ──────────────────────────────────────────────


def test_polaroid_pin_unpin_and_slot_cap():
    from app.api.forest import POLAROID_SLOTS
    ids = [_checkin()["checkin_id"] for _ in range(POLAROID_SLOTS + 1)]

    for cid in ids[:POLAROID_SLOTS]:
        r = client.post("/forest/polaroid", json={"checkin_id": cid}, headers=_h())
        assert r.status_code == 200
    # 슬롯 초과
    r = client.post("/forest/polaroid", json={"checkin_id": ids[-1]}, headers=_h())
    assert r.status_code == 409
    # 중복 걸기 차단
    r = client.post("/forest/polaroid", json={"checkin_id": ids[0]}, headers=_h())
    assert r.status_code == 400

    forest = client.get("/forest", headers=_h()).json()
    assert forest["polaroid_slots"] == POLAROID_SLOTS
    assert len(forest["polaroids"]) == POLAROID_SLOTS
    p = forest["polaroids"][0]
    assert p["kind"] == "checkin"
    assert p["emotion"] == "설렘"
    assert "꽃" in p["snippet"]  # 복호화된 스니펫

    # 길게 눌러 이동 — 위치 저장 + 하늘 영역 클램프
    r = client.patch(f"/forest/polaroid/{p['id']}", json={"x": 40.5, "y": 30.2}, headers=_h())
    assert r.status_code == 200
    moved = [q for q in r.json()["polaroids"] if q["id"] == p["id"]][0]
    assert (moved["x"], moved["y"]) == (40.5, 30.2)
    r = client.patch(f"/forest/polaroid/{p['id']}", json={"x": 999, "y": -10}, headers=_h())
    moved = [q for q in r.json()["polaroids"] if q["id"] == p["id"]][0]
    assert (moved["x"], moved["y"]) == (85.0, 5.0)  # 클램프
    assert client.patch("/forest/polaroid/99999", json={"x": 1, "y": 10}, headers=_h()).status_code == 404

    # 떼기 → 슬롯이 비고, 원본 체크인은 그대로
    r = client.delete(f"/forest/polaroid/{p['id']}", headers=_h())
    assert r.status_code == 200
    assert len(r.json()["polaroids"]) == POLAROID_SLOTS - 1
    hist = client.get("/checkin/history?limit=50", headers=_h()).json()
    assert any(h["id"] == ids[0] for h in hist)

    # 정리
    for item in client.get("/forest", headers=_h()).json()["polaroids"]:
        client.delete(f"/forest/polaroid/{item['id']}", headers=_h())


def test_polaroid_from_good_moment_and_crisis_blocked():
    # 좋은 순간: 긍정 체크인 후속 답변으로 적립
    cid = _checkin(emotion="뿌듯", free_text="시험 끝났다!")["checkin_id"]
    r = client.post(
        "/checkin/followup", json={"checkin_id": cid, "text": "친구랑 떡볶이 먹으러 갔어"},
        headers=_h(),
    )
    assert r.status_code == 200
    db = get_conn()
    gm = db.execute(
        "SELECT id FROM good_moments WHERE user_id=? ORDER BY id DESC", (USER_ID,)
    ).fetchone()
    db.close()
    assert gm is not None
    r = client.post("/forest/polaroid", json={"good_moment_id": gm["id"]}, headers=_h())
    assert r.status_code == 200
    pin = [p for p in r.json()["polaroids"] if p["kind"] == "good_moment"][0]
    assert "떡볶이" in pin["snippet"]
    client.delete(f"/forest/polaroid/{pin['id']}", headers=_h())

    # 위기 기록은 걸 수 없다 — 서버 차단 + 히스토리 can_pin=False (앱은 버튼 자체를 숨김)
    crisis = _checkin(emotion="우울", free_text="죽고 싶다는 생각뿐이야")
    assert crisis["route"].startswith("crisis")
    r = client.post(
        "/forest/polaroid", json={"checkin_id": crisis["checkin_id"]}, headers=_h()
    )
    assert r.status_code == 400
    hist = client.get("/checkin/history?limit=10", headers=_h()).json()
    by_id = {h["id"]: h for h in hist}
    assert by_id[crisis["checkin_id"]]["can_pin"] is False
    assert by_id[cid]["can_pin"] is True

    # 둘 다/둘 다 아님 → 400
    assert client.post("/forest/polaroid", json={}, headers=_h()).status_code == 400
    assert client.post(
        "/forest/polaroid", json={"checkin_id": cid, "good_moment_id": gm["id"]},
        headers=_h(),
    ).status_code == 400


# ── 홈 꾸미기: 장식·세계 오브젝트 이동 ────────────────


def test_decor_move_and_home_layout():
    # 장식 이동 — 잔디 영역 클램프
    db = get_conn()
    db.execute(
        "INSERT INTO decor_items (user_id, type, source) VALUES (?, 'pond', 'bought')",
        (USER_ID,),
    )
    db.commit()
    did = db.execute("SELECT MAX(id) AS i FROM decor_items WHERE user_id=?", (USER_ID,)).fetchone()["i"]
    db.close()
    r = client.patch(f"/forest/decor/{did}", json={"x": 50, "y": 10}, headers=_h())
    assert r.status_code == 200
    moved = [d for d in r.json()["items"] if d["id"] == did][0]
    assert (moved["x"], moved["y"]) == (50.0, 56.0)  # y는 잔디 위로 클램프
    assert client.patch("/forest/decor/99999", json={"x": 1, "y": 60}, headers=_h()).status_code == 404

    # 세계 오브젝트 레이아웃 — 저장·조회·초기화
    r = client.post("/pet/layout", json={"key": "campfire", "x": 30, "y": 70}, headers=_h())
    assert r.status_code == 200 and r.json()["layout"]["campfire"] == {"x": 30.0, "y": 70.0}
    assert client.post("/pet/layout", json={"key": "evil", "x": 1, "y": 1}, headers=_h()).status_code == 400
    home = client.get("/pet", headers=_h()).json()
    assert home["layout"]["campfire"] == {"x": 30.0, "y": 70.0}
    r = client.delete("/pet/layout", headers=_h())
    assert r.json()["layout"] == {}


def test_monthly_report_structure_and_crisis_gate():
    import datetime as dt
    month = dt.date.today().strftime("%Y-%m")
    r = client.get(f"/report/monthly?month={month}", headers=_h())
    assert r.status_code == 200
    body = r.json()
    assert set(body["counts"]) == {"checkins", "chats", "missions", "tales"}
    assert body["days_together"] >= 1 and body["pet_comment"]
    # 이 파일엔 위기 기록이 있음(폴라로이드 테스트) → 되읽기 억제: 회복 0 + 중립 존재확인
    assert body["recovery_count"] == 0
    assert "함께였다는 것" in body["pet_comment"]
    # 형식 오류 400 / 무료 플랜 403
    assert client.get("/report/monthly?month=2026-13", headers=_h()).status_code == 400
    db = get_conn()
    db.execute("UPDATE users SET plan='free' WHERE id=?", (USER_ID,))
    db.commit(); db.close()
    assert client.get(f"/report/monthly?month={month}", headers=_h()).status_code == 403
    db = get_conn()
    db.execute("UPDATE users SET plan='beta' WHERE id=?", (USER_ID,))
    db.commit(); db.close()


def test_report_crisis_gate_covers_chat_only(monkeypatch):
    """채팅에서만 위기를 겪은 달도 되읽기 억제 (케어 검수 A — 재발 방지)."""
    import datetime as dt
    r = client.post(
        "/auth/signup",
        json={"birth_date": "2000-01-01", "agree_terms": True, "agree_privacy": True,
              "agree_sensitive": True, "username": "chatcrisis@test.com",
              "password": "supersecret1", "nickname": "위기", "pet_name": "게이트"},
    )
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    client.post("/checkin", json={"emotion": "편안", "intensity": 2}, headers=h)  # 평시 기록
    client.post("/chat", json={"text": "죽고 싶다는 생각뿐이야"}, headers=h)       # 채팅 위기
    month = dt.date.today().strftime("%Y-%m")
    body = client.get(f"/report/monthly?month={month}", headers=h).json()
    assert body["recovery_count"] == 0
    assert "함께였다는 것" in body["pet_comment"]


def test_report_clear_rise_sentence():
    """마음이 올라온 달(허용 경로) — 맑은 날 전월 대비 상승 시 펫 코멘트에 문장 추가.

    WHO-5 델타 카드는 케어 검수 반려 (§5.1) — 수치·카운트 병렬 없이 경험적 관찰형만.
    표본 임계: 두 달 모두 기록 5일 이상. 하락·미달 시 문장 없음.
    """
    import datetime as dt
    r = client.post(
        "/auth/signup",
        json={"birth_date": "2000-01-01", "agree_terms": True, "agree_privacy": True,
              "agree_sensitive": True, "username": "uplift@test.com",
              "password": "supersecret1", "nickname": "상승", "pet_name": "카드"},
    )
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    db = get_conn()
    uid = db.execute("SELECT id FROM users WHERE username='uplift@test.com'").fetchone()["id"]
    today = dt.date.today()
    month = today.strftime("%Y-%m")
    prev_last = today.replace(day=1) - dt.timedelta(days=1)

    def put(day, valence):
        db.execute(
            "INSERT INTO checkins (user_id, emotion, valence, arousal, route, created_at)"
            " VALUES (?, '잔잔', ?, -0.5, 'normal', ?)",
            (uid, valence, f"{day.isoformat()} 12:00:00"),
        )

    # 전월: 5일 기록, 맑은 날 1 — 이달: 5일 기록, 맑은 날 4 (개수·비율 모두 상승)
    for i in range(5):
        put(prev_last - dt.timedelta(days=i), 0.5 if i == 0 else -0.5)
    for i in range(5):
        put(today.replace(day=1) + dt.timedelta(days=i), 0.5 if i < 4 else -0.5)
    db.commit(); db.close()
    body = client.get(f"/report/monthly?month={month}", headers=h).json()
    assert "맑은 날이 지난달보다 늘었더라" in body["pet_comment"]
    # 리포트에 수치 카드가 따로 내려가지 않음 (문장 추가형만)
    assert "uplift" not in body

    # 전월 표본 미달(기록 4일)이면 침묵
    db = get_conn()
    db.execute("DELETE FROM checkins WHERE user_id=? AND date(created_at)=?",
               (uid, prev_last.isoformat()))
    db.commit(); db.close()
    body = client.get(f"/report/monthly?month={month}", headers=h).json()
    assert "맑은 날이 지난달보다" not in body["pet_comment"]


def test_treat_basket_buy_and_feed():
    """간식 바구니 — 담기(도토리 차감)→먹이기(바구니 차감), 첫 간식 답례, 상한 5."""
    r = client.post(
        "/auth/signup",
        json={"birth_date": "2000-01-01", "agree_terms": True, "agree_privacy": True,
              "agree_sensitive": True, "username": "basket@test.com",
              "password": "supersecret1", "nickname": "바구니", "pet_name": "냠냠"},
    )
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    db = get_conn()
    uid = db.execute("SELECT id FROM users WHERE username='basket@test.com'").fetchone()["id"]
    db.execute("INSERT INTO acorn_log (user_id, amount, reason) VALUES (?, 10, 'seed')", (uid,))
    db.commit(); db.close()

    # 담기 → 바구니 +1, 도토리 -1
    res = client.post("/forest/treat/buy", headers=h).json()
    assert res["basket"] == 1 and res["acorns"] == 9
    # 먹이기 → 바구니 차감, 도토리 그대로, 오늘 첫 간식 답례
    res = client.post("/forest/treat", headers=h).json()
    assert res["basket"] == 0 and res["acorns"] == 9
    assert res["first_today"] is True and res["gift"]
    # 홈에 바구니 수 + 간식 기억 혼잣말 (먹은 날만, 고정 문자열)
    home = client.get("/pet", headers=h).json()
    assert home["treat_basket"] == 0
    from app import acorns as ac
    assert any(m in ac.TREAT_MURMURS for m in home["murmurs"])
    # 구버전 호환: 바구니 비어도 도토리에서 직접 차감 (두 번째라 답례 없음)
    res = client.post("/forest/treat", headers=h).json()
    assert res["acorns"] == 8 and res["first_today"] is False and res["gift"] is None
    # 상한: 5개 담으면 6번째 거절
    for _ in range(5):
        client.post("/forest/treat/buy", headers=h)
    assert client.post("/forest/treat/buy", headers=h).status_code == 400


def test_feedback_send_and_admin_read():
    """인앱 피드백 — 암호화 저장, admin에서만 원문 열람."""
    import os
    r = client.post(
        "/auth/signup",
        json={"birth_date": "2000-01-01", "agree_terms": True, "agree_privacy": True,
              "agree_sensitive": True, "username": "fb@test.com",
              "password": "supersecret1", "nickname": "의견", "pet_name": "우체통"},
    )
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert client.post("/feedback", json={"text": "  "}, headers=h).status_code == 400
    assert client.post("/feedback", json={"text": "바구니 너무 귀여워요"}, headers=h).json()["ok"]
    # 저장은 암호문
    db = get_conn()
    raw = db.execute("SELECT text_enc FROM feedbacks ORDER BY id DESC LIMIT 1").fetchone()["text_enc"]
    db.close()
    assert b"\uadc0\uc5ec" not in raw and "바구니".encode() not in raw
    # admin 열람 (키 필요)
    os.environ.setdefault("WEMII_ADMIN_KEY", "test-admin-key")
    res = client.get("/admin/api/feedback", headers={"X-Admin-Key": os.environ["WEMII_ADMIN_KEY"]})
    assert res.status_code == 200
    assert any("바구니" in f["text"] for f in res.json())


def test_evening_gratitude_rules():
    """저녁 감사 — 저녁+체크인 있는 날만, 같은 날 재발동 금지, '없어' 쿨다운, 저장 경로."""
    from app.api import chat as chat_mod
    r = client.post(
        "/auth/signup",
        json={"birth_date": "2000-01-01", "agree_terms": True, "agree_privacy": True,
              "agree_sensitive": True, "username": "grat@test.com",
              "password": "supersecret1", "nickname": "저녁", "pet_name": "달"},
    )
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    orig = chat_mod._is_evening
    try:
        chat_mod._is_evening = lambda: True
        # 체크인 없는 날 → 초대 없음
        assert client.get("/pet", headers=h).json()["gratitude_invite"] is None
        client.post("/checkin", json={"emotion": "잔잔", "intensity": 2}, headers=h)
        # 자격 충족 → 초대 + 같은 날 재발동 금지
        assert client.get("/pet", headers=h).json()["gratitude_invite"]
        assert client.get("/pet", headers=h).json()["gratitude_invite"] is None
        # 저장 → good_moments + 존중 응답 문구
        res = client.post("/gratitude", json={"text": "저녁 노을이 예뻤다"}, headers=h).json()
        assert "보관" in res["reply"]
        db = get_conn()
        uid = db.execute("SELECT id FROM users WHERE username='grat@test.com'").fetchone()["id"]
        assert db.execute("SELECT COUNT(*) AS c FROM good_moments WHERE user_id=?", (uid,)).fetchone()["c"] == 1
        # '없어' 쿨다운: skipped 기록이 있으면 (오늘 포함 어제까지) 초대 억제
        db.execute("DELETE FROM gratitude_log WHERE user_id=?", (uid,))
        db.execute("DELETE FROM good_moments WHERE user_id=?", (uid,))
        db.execute("INSERT INTO gratitude_log (user_id, action, created_at) VALUES (?, 'skipped', datetime('now','localtime','-1 day'))", (uid,))
        db.commit(); db.close()
        assert client.get("/pet", headers=h).json()["gratitude_invite"] is None
        # 부정 강도 4+ 날 억제
        db = get_conn()
        db.execute("DELETE FROM gratitude_log WHERE user_id=?", (uid,))
        db.execute("INSERT INTO checkins (user_id, emotion, valence, intensity, route) VALUES (?, '우울', -0.7, 4, 'normal')", (uid,))
        db.commit(); db.close()
        assert client.get("/pet", headers=h).json()["gratitude_invite"] is None
    finally:
        chat_mod._is_evening = orig


def test_delete_covers_all_user_tables():
    """탈퇴 캐스케이드 — user_id FK 테이블 전수가 삭제 목록에 있는지 스키마와 자동 대조."""
    from app import account
    db = get_conn()
    tables = [r["name"] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")]
    fk_tables = set()
    for tb in tables:
        cols = [r[1] for r in db.execute(f"PRAGMA table_info({tb})")]
        if "user_id" in cols:
            fk_tables.add(tb)
    db.close()
    missing = fk_tables - set(account.USER_DATA_TABLES)
    assert not missing, f"삭제 목록 누락: {missing} — account.USER_DATA_TABLES에 추가하세요"


def test_delete_full_featured_user():
    """사진·폴라로이드·피드백·감사 다 가진 유저도 탈퇴가 한 번에 성공 (FK 순서)."""
    import io
    from PIL import Image as PILImage
    r = client.post(
        "/auth/signup",
        json={"birth_date": "2000-01-01", "agree_terms": True, "agree_privacy": True,
              "agree_sensitive": True, "username": "full@test.com",
              "password": "supersecret1", "nickname": "풀", "pet_name": "전부"},
    )
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    ck = client.post("/checkin", json={"emotion": "잔잔", "intensity": 2}, headers=h).json()
    buf = io.BytesIO()
    PILImage.new("RGB", (50, 50), (100, 150, 100)).save(buf, "JPEG")
    up = client.post(f"/checkin/{ck['checkin_id']}/photo",
                     files={"file": ("t.jpg", buf.getvalue(), "image/jpeg")}, headers=h)
    assert up.status_code == 200
    assert client.post("/forest/polaroid", json={"checkin_id": ck["checkin_id"]}, headers=h).status_code == 200
    client.post("/feedback", json={"text": "잘 쓰고 있어요"}, headers=h)
    client.post("/gratitude", json={"text": "노을"}, headers=h)
    from app import account
    from app.config import settings
    db = get_conn()
    uid = db.execute("SELECT id FROM users WHERE username='full@test.com'").fetchone()["id"]
    assert account.delete_user_completely(db, uid) is True
    assert db.execute("SELECT 1 FROM users WHERE id=?", (uid,)).fetchone() is None
    db.close()
    assert not (settings.DB_PATH.parent / "photos" / str(uid)).exists()


def test_crisis_followup_flow():
    """① 위기 후 팔로업 — D+1 발화, 하루 1회, '괜찮아' 응답 시 잔여 중단. 플래그 OFF면 침묵."""
    from app import aftercare
    from app.config import settings
    r = client.post(
        "/auth/signup",
        json={"birth_date": "2000-01-01", "agree_terms": True, "agree_privacy": True,
              "agree_sensitive": True, "username": "fu@test.com",
              "password": "supersecret1", "nickname": "돌봄", "pet_name": "곁"},
    )
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    db = get_conn()
    uid = db.execute("SELECT id FROM users WHERE username='fu@test.com'").fetchone()["id"]
    db.execute("INSERT INTO checkins (user_id, emotion, valence, route, created_at)"
               " VALUES (?, '우울', -0.8, 'crisis_l2', datetime('now','localtime','-1 day'))", (uid,))
    db.commit(); db.close()
    # 플래그 OFF (기본) → 어떤 필드도 발화 없음
    assert client.get("/pet", headers=h).json()["crisis_followup"] is None
    assert client.post("/followup/respond", json={"response": "ok"}, headers=h).status_code == 404
    settings.FEATURE_CRISIS_FOLLOWUP = True
    try:
        home = client.get("/pet", headers=h).json()
        assert home["crisis_followup"] == aftercare.FOLLOWUP_INVITE
        assert home["gratitude_invite"] is None  # 팔로업이 최우선 — 다른 표면 양보
        # 같은 날 재발화 없음
        assert client.get("/pet", headers=h).json()["crisis_followup"] is None
        # '괜찮아지고 있어' → 잔여 팔로업 중단 (다음날에도 침묵해야 하지만 여기선 로그 확인)
        res = client.post("/followup/respond", json={"response": "ok"}, headers=h).json()
        assert res["safety"] is None
        db = get_conn()
        db.execute("DELETE FROM followup_log WHERE user_id=? AND action='shown'", (uid,))
        db.commit(); db.close()
        assert client.get("/pet", headers=h).json()["crisis_followup"] is None
        # '아직 힘들어' → 핫라인 재노출
        hard = client.post("/followup/respond", json={"response": "hard"}, headers=h).json()
        assert hard["safety"] and hard["safety"]["hotlines"]
    finally:
        settings.FEATURE_CRISIS_FOLLOWUP = False


def test_worry_pocket_flow():
    """② 걱정 주머니 — 보관→저녁 꺼내기→해소, 미회수 익일 소멸, 위기일 보관 금지."""
    from app import aftercare
    from app.config import settings
    r = client.post(
        "/auth/signup",
        json={"birth_date": "2000-01-01", "agree_terms": True, "agree_privacy": True,
              "agree_sensitive": True, "username": "worry@test.com",
              "password": "supersecret1", "nickname": "걱정", "pet_name": "주머니"},
    )
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    settings.FEATURE_WORRY_POCKET = True
    orig_hour = aftercare.WORRY_EVENING_HOUR
    try:
        aftercare.WORRY_EVENING_HOUR = 0  # 테스트에선 항상 '저녁'
        assert client.post("/worry", json={"text": "내일 발표 망칠까 봐"}, headers=h).json()["reply"]
        home = client.get("/pet", headers=h).json()
        assert home["worry"]["held"] is True and home["worry"]["invite"]
        # 원문은 본인 열람 전용 GET
        assert client.get("/worry", headers=h).json()["text"] == "내일 발표 망칠까 봐"
        res = client.post("/worry/resolve", json={"response": "still"}, headers=h).json()
        assert res["offer_chat"] is True
        assert client.get("/pet", headers=h).json()["worry"] is None
        # 미회수 걱정은 다음날 소멸
        db = get_conn()
        uid = db.execute("SELECT id FROM users WHERE username='worry@test.com'").fetchone()["id"]
        db.execute("INSERT INTO worries (user_id, text_enc, created_at)"
                   " VALUES (?, ?, datetime('now','localtime','-1 day'))",
                   (uid, __import__('app.crypto', fromlist=['vault']).vault.encrypt("어제 걱정")))
        db.commit(); db.close()
        assert client.get("/pet", headers=h).json()["worry"] is None
        assert client.get("/worry", headers=h).status_code == 404
        # 위기일엔 보관 금지
        db = get_conn()
        db.execute("INSERT INTO checkins (user_id, emotion, valence, route) VALUES (?, '우울', -0.9, 'crisis_l2')", (uid,))
        db.commit(); db.close()
        assert client.post("/worry", json={"text": "x"}, headers=h).status_code == 400
    finally:
        settings.FEATURE_WORRY_POCKET = False
        aftercare.WORRY_EVENING_HOUR = orig_hour


def test_forest_theme_set_and_validate():
    r = client.post("/pet/theme", json={"theme": "sakura"}, headers=_h())
    assert r.status_code == 200 and r.json()["forest_theme"] == "sakura"
    assert client.get("/pet", headers=_h()).json()["forest_theme"] == "sakura"
    assert client.post("/pet/theme", json={"theme": "lava"}, headers=_h()).status_code == 400
    client.post("/pet/theme", json={"theme": "default"}, headers=_h())


# ── #1 잔여: 함께한 날 기념 ───────────────────────────────────────


def test_anniversary_milestone_once_with_gift():
    # 첫 체크인을 100일 전으로 밀어 만난 지 100일을 만든다 (만난 날 = 1일)
    db = get_conn()
    db.execute(
        "UPDATE checkins SET created_at = datetime('now', 'localtime', '-99 days')"
        " WHERE id = (SELECT MIN(id) FROM checkins WHERE user_id=?)",
        (USER_ID,),
    )
    db.commit()
    before = db.execute(
        "SELECT COALESCE(SUM(amount),0) AS b FROM acorn_log WHERE user_id=?", (USER_ID,)
    ).fetchone()["b"]
    db.close()

    r = client.get("/pet", headers=_h())
    anniv = r.json()["anniversary"]
    assert anniv is not None
    assert anniv["days"] == 100
    assert "100일" in anniv["message"]
    assert "지훈" in anniv["message"]  # 호칭으로 부른다
    assert anniv["gift_acorns"] == 3

    db = get_conn()
    after = db.execute(
        "SELECT COALESCE(SUM(amount),0) AS b FROM acorn_log WHERE user_id=?", (USER_ID,)
    ).fetchone()["b"]
    db.close()
    assert after == before + 3

    # 같은 날 다시 들어와도 반복 축하하지 않는다
    assert client.get("/pet", headers=_h()).json()["anniversary"] is None


def test_delete_me_removes_photo_files():
    r = client.post(
        "/auth/signup",
        json={
            "birth_date": "1999-03-02", "agree_terms": True,
            "agree_privacy": True, "agree_sensitive": True,
            "username": "p2bye@test.com", "password": "supersecret1",
            "nickname": "안녕", "pet_name": "잘가",
        },
    )
    tok = r.json()["access_token"]
    cid = client.post(
        "/checkin", json={"emotion": "편안", "intensity": 2}, headers=_h(tok)
    ).json()["checkin_id"]
    client.post(
        f"/checkin/{cid}/photo", headers=_h(tok),
        files={"file": ("m.jpg", _jpeg_with_gps(), "image/jpeg")},
    )
    db = get_conn()
    uid = db.execute("SELECT id FROM users WHERE username='p2bye@test.com'").fetchone()["id"]
    db.close()
    from app.config import settings
    photo_dir = settings.DB_PATH.parent / "photos" / str(uid)
    assert any(photo_dir.iterdir())

    assert client.delete("/auth/me", headers=_h(tok)).status_code == 200
    assert not photo_dir.exists()
