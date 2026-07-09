"""소셜 로그인 테스트 — 제공자 교환은 mock."""
import os
import tempfile
from pathlib import Path

_tmpdir = tempfile.mkdtemp()
os.environ["WEMII_RATELIMIT_OFF"] = "1"
os.environ["WEMII_DB_PATH"] = str(Path(_tmpdir) / "test.db")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.auth import social  # noqa: E402
from app.db.database import init_db  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)


def setup_module():
    init_db()


def test_social_status_unconfigured_by_default(monkeypatch):
    monkeypatch.setattr(social, "KAKAO_REST_KEY", "")
    monkeypatch.setattr(social, "PUBLIC_URL", "")
    r = client.get("/auth/social/status")
    assert r.status_code == 200
    assert r.json()["kakao"] is False


def test_kakao_start_503_when_unconfigured(monkeypatch):
    monkeypatch.setattr(social, "KAKAO_REST_KEY", "")
    assert client.get("/auth/kakao/start", follow_redirects=False).status_code == 503


def test_kakao_callback_creates_user_and_deep_links(monkeypatch):
    async def fake_exchange(code):
        return "99001122", "장환"
    monkeypatch.setattr(social, "kakao_exchange", fake_exchange)
    monkeypatch.setattr(social, "APP_SCHEME", "wemii")

    r = client.get("/auth/kakao/callback?code=abc", follow_redirects=False)
    assert r.status_code == 302
    location = r.headers["location"]
    assert location.startswith("wemii://auth?token=")
    token = location.split("token=")[1]

    # 발급된 JWT로 인증 동작 + 프로필 확인
    me = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["username"] == "kakao_99001122"
    assert me.json()["nickname"] == "장환"

    # 같은 uid 재로그인 → 새 계정이 아니라 기존 계정
    r2 = client.get("/auth/kakao/callback?code=xyz", follow_redirects=False)
    token2 = r2.headers["location"].split("token=")[1]
    me2 = client.get("/auth/me", headers={"Authorization": f"Bearer {token2}"})
    assert me2.json()["id"] == me.json()["id"]


def test_google_callback_creates_user(monkeypatch):
    async def fake_exchange(code):
        return "g-777", "JH Lee"
    monkeypatch.setattr(social, "google_exchange", fake_exchange)

    r = client.get("/auth/google/callback?code=abc", follow_redirects=False)
    assert r.status_code == 302
    token = r.headers["location"].split("token=")[1]
    me = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.json()["username"] == "google_g-777"


def test_social_account_cannot_password_login():
    """소셜 계정은 비밀번호 로그인 불가 (500이 아니라 401)."""
    r = client.post(
        "/auth/login", json={"username": "kakao_99001122@test.com", "password": "anything123"}
    )
    assert r.status_code == 401


def test_provider_exchange_failure_returns_400(monkeypatch):
    async def broken(code):
        raise RuntimeError("provider down")
    monkeypatch.setattr(social, "kakao_exchange", broken)
    r = client.get("/auth/kakao/callback?code=bad", follow_redirects=False)
    assert r.status_code == 400
