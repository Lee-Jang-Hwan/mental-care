"""인증 흐름 테스트: 가입 → 로그인 → 내정보 → 프로필 수정 + 암호화 확인."""
import os
import tempfile
from pathlib import Path

# 테스트용 임시 DB로 격리 (import 전에 설정)
_tmpdir = tempfile.mkdtemp()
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
        json={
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
    payload = {"username": "dup_user@test.com", "password": "supersecret1"}
    assert client.post("/auth/signup", json=payload).status_code == 201
    assert client.post("/auth/signup", json=payload).status_code == 409


def test_wrong_password_401():
    client.post(
        "/auth/signup", json={"username": "tester2@test.com", "password": "supersecret1"}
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
    r = client.post("/auth/signup", json={"username": "plainname", "password": "supersecret1"})
    assert r.status_code == 400
    assert "이메일" in r.json()["detail"]
