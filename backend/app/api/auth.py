"""회원가입 / 로그인 / 내 정보(온보딩 프로필)."""
import re
import sqlite3

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app import account
from app.auth.deps import get_current_user, get_db
from app.auth.security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])


_EMAIL_RE = r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$"


class SignupRequest(BaseModel):
    username: str = Field(min_length=5, max_length=254)  # 이메일 형식 — signup에서 검증
    password: str = Field(min_length=8, max_length=128)
    # 법적 기초 — 연령 게이트(만 14세+, 정확 만나이) + 필수 동의 3종
    birth_date: str  # YYYY-MM-DD
    agree_terms: bool
    agree_privacy: bool
    agree_sensitive: bool
    nickname: str | None = Field(default=None, max_length=20)  # 펫이 부르는 호칭
    pet_name: str | None = Field(default=None, max_length=20)  # 펫 이름 (사용자 설정)
    pet_species: str = Field(default="hamster", pattern=r"^(hamster|cat|dog|rabbit|penguin|chick|redpanda|snowman|worrydoll)$")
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
    consent_required: bool = False  # 소셜 가입 등 미동의 계정 → 앱이 동의 게이트 표시


class ProfileUpdate(BaseModel):
    nickname: str | None = Field(default=None, max_length=20)
    pet_name: str | None = Field(default=None, max_length=20)
    pet_species: str | None = Field(default=None, pattern=r"^(hamster|cat|dog|rabbit|penguin|chick|redpanda|snowman|worrydoll)$")
    pet_costume: str | None = Field(default=None, pattern=r"^(none|straw_hat|ribbon|sunny_doll|crown|halo|flower_crown|sprout_pin|party_hat)$")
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
        consent_required=(
            "consented_at" in user.keys() and user["consented_at"] is None
        ),
    )


@router.post("/signup", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def signup(body: SignupRequest, db: sqlite3.Connection = Depends(get_db)):
    if not re.match(_EMAIL_RE, body.username):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "아이디는 이메일 주소 형식으로 입력해주세요 (예: name@example.com)",
        )
    birth = account.validate_consent(
        body.birth_date, body.agree_terms, body.agree_privacy, body.agree_sensitive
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
        account.record_consent(db, user_id, birth)
        db.commit()
    except sqlite3.IntegrityError:
        raise HTTPException(status.HTTP_409_CONFLICT, "이미 사용 중인 아이디예요")
    return TokenResponse(access_token=create_access_token(user_id))


class ConsentRequest(BaseModel):
    """소셜 가입 등 동의 없이 만들어진 계정의 사후 동의 (1회 게이트)."""
    birth_date: str  # YYYY-MM-DD
    agree_terms: bool
    agree_privacy: bool
    agree_sensitive: bool


@router.post("/consent")
def give_consent(
    body: ConsentRequest,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """사후 동의. ⚠️ 미성년 판정 시 이미 생성된 소셜 계정을 **즉시 삭제**
    (아동 개인정보 미수집 원칙 — 소셜은 OAuth 콜백에서 계정이 먼저 생기므로)."""
    try:
        birth = account.validate_consent(
            body.birth_date, body.agree_terms, body.agree_privacy, body.agree_sensitive
        )
    except HTTPException as e:
        if account.UNDER_AGE_MSG in str(e.detail):
            account.delete_user_completely(db, user["id"])
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                detail={"reason": "under_14", "message": account.UNDER_AGE_MSG},
            )
        raise
    account.record_consent(db, user["id"], birth)
    db.commit()
    return {"ok": True}


@router.delete("/me", status_code=status.HTTP_200_OK)
def delete_me(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """회원 탈퇴 — 모든 데이터 즉시·완전 파기 (인앱 계정삭제, Play 요건)."""
    account.delete_user_completely(db, user["id"])
    return {"ok": True, "deleted": True}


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
        from app.missions import COSTUME_UNLOCKS, PLUS_COSTUMES
        if updates["pet_costume"] in PLUS_COSTUMES:
            plan = user["plan"] if "plan" in user.keys() else "beta"
            if (plan or "beta") not in ("plus", "beta"):
                raise HTTPException(403, "위미 플러스의 스페셜 코스튬이에요")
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
