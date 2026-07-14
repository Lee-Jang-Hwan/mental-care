"""인증 흐름 테스트: 가입 → 로그인 → 내정보 → 프로필 수정 + 암호화 확인."""
import os
import tempfile
from pathlib import Path

# 테스트용 임시 DB로 격리 (import 전에 설정)
_tmpdir = tempfile.mkdtemp()
os.environ["WEMII_RATELIMIT_OFF"] = "1"
os.environ["WEMII_DB_PATH"] = str(Path(_tmpdir) / "test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.crypto import vault  # noqa: E402
from app.db.database import get_conn, init_db  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)


def setup_module():
    init_db()


def test_signup_login_me_flow():
    r = client.post(
        "/auth/signup",
        json={"birth_date": "2000-08-07", "agree_terms": True, "agree_privacy": True, "agree_sensitive": True, 
            "username": "tester1@test.com",
            "password": "supersecret1",
            "nickname": "지훈",
            "pet_name": "토리",
        },
    )
    assert r.status_code == 201
    token = r.json()["access_token"]

    r = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200
    body = r.json()
    assert body["username"] == "tester1@test.com"
    assert body["pet_name"] == "토리"
    assert body["speech_style"] == "반말"

    # 로그인으로 새 토큰
    r = client.post(
        "/auth/login", json={"username": "tester1@test.com", "password": "supersecret1"}
    )
    assert r.status_code == 200

    # 프로필 수정 (온보딩)
    r = client.patch(
        "/auth/me",
        json={"pet_name": "몽글", "speech_style": "존댓말"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r.status_code == 200
    assert r.json()["pet_name"] == "몽글"
    assert r.json()["speech_style"] == "존댓말"


def test_duplicate_username_409():
    payload = {"username": "dup_user@test.com", "password": "supersecret1",
               "birth_date": "2000-08-07", "agree_terms": True, "agree_privacy": True,
               "agree_sensitive": True}
    assert client.post("/auth/signup", json=payload).status_code == 201
    assert client.post("/auth/signup", json=payload).status_code == 409


def test_wrong_password_401():
    client.post(
        "/auth/signup", json={"birth_date": "2000-08-07", "agree_terms": True, "agree_privacy": True, "agree_sensitive": True, "username": "tester2@test.com", "password": "supersecret1"}
    )
    r = client.post(
        "/auth/login", json={"username": "tester2@test.com", "password": "wrongpass99"}
    )
    assert r.status_code == 401


def test_me_without_token_401():
    assert client.get("/auth/me").status_code == 401


def test_password_is_hashed_and_vault_roundtrip():
    # 비밀번호가 평문으로 저장되지 않는지
    conn = get_conn()
    row = conn.execute(
        "SELECT password_hash FROM users WHERE username = 'tester1@test.com'"
    ).fetchone()
    conn.close()
    assert "supersecret1" not in row["password_hash"]
    assert row["password_hash"].startswith("$argon2")

    # 필드 암호화 왕복 + 암호문에 평문 미노출
    secret = "오늘도 아무것도 못한 것 같아"
    enc = vault.encrypt(secret)
    assert secret.encode() not in enc
    assert vault.decrypt(enc) == secret
    assert vault.encrypt(None) is None and vault.decrypt(None) is None


def test_signup_requires_email_format():
    r = client.post("/auth/signup", json={"birth_date": "2000-08-07", "agree_terms": True, "agree_privacy": True, "agree_sensitive": True, "username": "plainname", "password": "supersecret1"})
    assert r.status_code == 400
    assert "이메일" in r.json()["detail"]


def test_admin_requires_key(monkeypatch):
    # 키 미설정 → 503
    monkeypatch.delenv("WEMII_ADMIN_KEY", raising=False)
    assert client.get("/admin/api/stats").status_code == 503
    # 키 설정 + 오답 → 401, 정답 → 200
    monkeypatch.setenv("WEMII_ADMIN_KEY", "test-admin-key")
    assert client.get("/admin/api/stats", headers={"X-Admin-Key": "wrong"}).status_code == 401
    r = client.get("/admin/api/stats", headers={"X-Admin-Key": "test-admin-key"})
    assert r.status_code == 200 and "users" in r.json()
    users = client.get("/admin/api/users", headers={"X-Admin-Key": "test-admin-key"}).json()
    assert isinstance(users, list) and all("password" not in u for u in users)


def test_admin_delete_user_cascades(monkeypatch):
    monkeypatch.setenv("WEMII_ADMIN_KEY", "test-admin-key")
    H = {"X-Admin-Key": "test-admin-key"}
    r = client.post("/auth/signup", json={"birth_date": "2000-08-07", "agree_terms": True, "agree_privacy": True, "agree_sensitive": True, "username": "todelete@test.com", "password": "supersecret1"})
    token = r.json()["access_token"]
    client.post("/checkin", json={"emotion": "편안", "intensity": 3},
                headers={"Authorization": f"Bearer {token}"})
    conn = get_conn()
    uid = conn.execute("SELECT id FROM users WHERE username='todelete@test.com'").fetchone()["id"]
    conn.close()
    assert client.delete(f"/admin/api/users/{uid}", headers=H).status_code == 200
    conn = get_conn()
    assert conn.execute("SELECT 1 FROM users WHERE id=?", (uid,)).fetchone() is None
    assert conn.execute("SELECT 1 FROM checkins WHERE user_id=?", (uid,)).fetchone() is None
    conn.close()


# ── 법적 기초: 연령 게이트·동의·인앱 탈퇴 ──────────────
def _signup(username, **over):
    body = {"username": username, "password": "supersecret1",
            "birth_date": "2000-08-07", "agree_terms": True, "agree_privacy": True,
            "agree_sensitive": True}
    body.update(over)
    return client.post("/auth/signup", json=body)


def test_signup_rejects_under_14():
    import datetime as dt
    year_13 = dt.date.today().year - 13  # 보수적 만나이로 확실히 미달
    r = _signup("kid@test.com", birth_date=f"{year_13}-12-31")
    assert r.status_code == 400
    assert "만 14세" in r.json()["detail"]


def test_signup_rejects_missing_consent():
    r = _signup("noconsent@test.com", agree_sensitive=False)
    assert r.status_code == 400
    assert "동의" in r.json()["detail"]


def test_signup_records_consent_and_me_flag():
    r = _signup("consented@test.com")
    assert r.status_code == 201
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    me = client.get("/auth/me", headers=h).json()
    assert me["consent_required"] is False
    from app.db.database import get_conn
    conn = get_conn()
    row = conn.execute(
        "SELECT birth_date, birth_year, consented_at, consent_version FROM users WHERE username='consented@test.com'"
    ).fetchone()
    conn.close()
    assert row["birth_date"] == "2000-08-07" and row["birth_year"] == 2000
    from app.account import CONSENT_VERSION
        assert row["consented_at"] and row["consent_version"] == CONSENT_VERSION


def test_self_delete_purges_everything():
    r = _signup("selfdel@test.com")
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    client.post("/checkin", json={"emotion": "편안", "intensity": 3,
                                  "free_text": "지워질 기록"}, headers=h)
    uid = client.get("/auth/me", headers=h).json()["id"]
    assert client.delete("/auth/me", headers=h).json()["deleted"] is True
    # 토큰 무효 (유저 없음)
    assert client.get("/auth/me", headers=h).status_code == 401
    from app.db.database import get_conn
    conn = get_conn()
    for t in ("users", "checkins", "messages", "user_context"):
        col = "id" if t == "users" else "user_id"
        assert conn.execute(f"SELECT 1 FROM {t} WHERE {col}=?", (uid,)).fetchone() is None
    conn.close()


def test_rate_limit_login_bruteforce(monkeypatch):
    """로그인 8회/분 초과 시 429 (테스트 오프 스위치 일시 해제)."""
    monkeypatch.delenv("WEMII_RATELIMIT_OFF", raising=False)
    from app import ratelimit
    ratelimit._hits.clear()
    codes = [client.post("/auth/login", json={"username": "x@y.zz", "password": "wrongpass1"}).status_code
             for _ in range(10)]
    monkeypatch.setenv("WEMII_RATELIMIT_OFF", "1")
    assert codes[:8] == [401] * 8
    assert 429 in codes[8:]


def test_consent_under14_deletes_account():
    """P1: 소셜은 계정이 먼저 생김 — 미성년 동의 시 계정 즉시 삭제(아동정보 미수집)."""
    import datetime as dt
    r = _signup("social-kid@test.com")  # 성인으로 가입 후 미동의 상태 시뮬레이션
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    uid = client.get("/auth/me", headers=h).json()["id"]
    from app.db.database import get_conn
    conn = get_conn()
    conn.execute("UPDATE users SET consented_at=NULL, birth_date=NULL WHERE id=?", (uid,))
    conn.commit(); conn.close()
    assert client.get("/auth/me", headers=h).json()["consent_required"] is True
    # 미성년 생년월일로 사후 동의 시도 → 403 + 계정 소멸
    year_10 = dt.date.today().year - 10
    r2 = client.post("/auth/consent", headers=h, json={
        "birth_date": f"{year_10}-01-01", "agree_terms": True,
        "agree_privacy": True, "agree_sensitive": True})
    assert r2.status_code == 403
    assert r2.json()["detail"]["reason"] == "under_14"
    conn = get_conn()
    assert conn.execute("SELECT 1 FROM users WHERE id=?", (uid,)).fetchone() is None
    conn.close()


def test_birthday_cake_and_flag():
    """P1: 생일 당일 홈 → is_birthday + 케이크 earned(연 1회)."""
    import datetime as dt
    today = dt.date.today()
    bd = f"2000-{today.month:02d}-{today.day:02d}"
    r = _signup("bday@test.com", birth_date=bd)
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    home = client.get("/pet", headers=h).json()
    assert home["is_birthday"] is True
    assert home["birthday_gift"] and home["birthday_gift"]["type"] == "cake"
    # 같은 해 재방문 — 중복 지급 없음
    home2 = client.get("/pet", headers=h).json()
    assert home2["is_birthday"] is True and home2["birthday_gift"] is None
    items = client.get("/forest", headers=h).json()["items"]
    cakes = [i for i in items if i["type"] == "cake"]
    assert len(cakes) == 1 and cakes[0]["source"] == "earned" and "생일" in cakes[0]["note"]
