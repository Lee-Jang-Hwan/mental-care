"""회원가입 / 로그인 / 내 정보(온보딩 프로필)."""
import re
import sqlite3

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.auth.deps import get_current_user, get_db
from app.auth.security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])


_EMAIL_RE = r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$"


class SignupRequest(BaseModel):
    username: str = Field(min_length=5, max_length=254)  # 이메일 형식 — signup에서 검증
    password: str = Field(min_length=8, max_length=128)
    nickname: str | None = Field(default=None, max_length=20)  # 펫이 부르는 호칭
    pet_name: str | None = Field(default=None, max_length=20)  # 펫 이름 (사용자 설정)
    pet_species: str = Field(default="hamster", pattern=r"^(hamster|cat|dog|rabbit|penguin|chick)$")
    speech_style: str = Field(default="반말", pattern=r"^(반말|존댓말)$")


class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class ProfileResponse(BaseModel):
    id: int
    username: str
    nickname: str | None
    pet_name: str | None
    pet_species: str
    pet_costume: str
    speech_style: str
    gender: str
    created_at: str


class ProfileUpdate(BaseModel):
    nickname: str | None = Field(default=None, max_length=20)
    pet_name: str | None = Field(default=None, max_length=20)
    pet_species: str | None = Field(default=None, pattern=r"^(hamster|cat|dog|rabbit|penguin|chick)$")
    pet_costume: str | None = Field(default=None, pattern=r"^(none|straw_hat|ribbon|scarf|crown)$")
    speech_style: str | None = Field(default=None, pattern=r"^(반말|존댓말)$")
    gender: str | None = Field(default=None, pattern=r"^(male|female|none)$")


def _profile(user: sqlite3.Row) -> ProfileResponse:
    return ProfileResponse(
        id=user["id"],
        username=user["username"],
        nickname=user["nickname"],
        pet_name=user["pet_name"],
        pet_species=user["pet_species"],
        pet_costume=user["pet_costume"],
        speech_style=user["speech_style"],
        gender=user["gender"] if "gender" in user.keys() else "none",
        created_at=user["created_at"],
    )


@router.post("/signup", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def signup(body: SignupRequest, db: sqlite3.Connection = Depends(get_db)):
    if not re.match(_EMAIL_RE, body.username):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "아이디는 이메일 주소 형식으로 입력해주세요 (예: name@example.com)",
        )
    try:
        cur = db.execute(
            "INSERT INTO users (username, password_hash, nickname, pet_name, pet_species, speech_style)"
            " VALUES (?, ?, ?, ?, ?, ?)",
            (
                body.username,
                hash_password(body.password),
                body.nickname,
                body.pet_name,
                body.pet_species,
                body.speech_style,
            ),
        )
        user_id = cur.lastrowid
        # 맥락 지속용 컨텍스트 행을 함께 생성 (Phase 3에서 채움)
        db.execute("INSERT INTO user_context (user_id) VALUES (?)", (user_id,))
        db.commit()
    except sqlite3.IntegrityError:
        raise HTTPException(status.HTTP_409_CONFLICT, "이미 사용 중인 아이디예요")
    return TokenResponse(access_token=create_access_token(user_id))


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, db: sqlite3.Connection = Depends(get_db)):
    user = db.execute(
        "SELECT * FROM users WHERE username = ?", (body.username,)
    ).fetchone()
    if user is None or not verify_password(user["password_hash"], body.password):
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED, "아이디 또는 비밀번호가 맞지 않아요"
        )
    return TokenResponse(access_token=create_access_token(user["id"]))


@router.get("/me", response_model=ProfileResponse)
def me(user: sqlite3.Row = Depends(get_current_user)):
    return _profile(user)


@router.patch("/me", response_model=ProfileResponse)
def update_me(
    body: ProfileUpdate,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    updates = {k: v for k, v in body.model_dump().items() if v is not None}
    # 잠긴 코스튬 착용 차단 (해금 = 누적 미션 완료 수)
    if "pet_costume" in updates:
        from app.missions import COSTUME_UNLOCKS
        done = db.execute(
            "SELECT COUNT(*) AS c FROM missions WHERE user_id = ? AND status = 'done'",
            (user["id"],),
        ).fetchone()["c"]
        need = COSTUME_UNLOCKS.get(updates["pet_costume"], 0)
        if done < need:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                f"아직 잠겨 있어요 — 미션 {need}개를 완료하면 열려요 (지금 {done}개)",
            )
    if updates:
        sets = ", ".join(f"{k} = ?" for k in updates)
        db.execute(
            f"UPDATE users SET {sets} WHERE id = ?", (*updates.values(), user["id"])
        )
        db.commit()
    refreshed = db.execute(
        "SELECT * FROM users WHERE id = ?", (user["id"],)
    ).fetchone()
    return _profile(refreshed)
