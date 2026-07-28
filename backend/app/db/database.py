"""SQLite 연결 및 스키마.

- 감정 데이터는 로컬에만 보관 (프라이버시 = 세일즈포인트)
- 민감 텍스트 컬럼(*_enc)은 crypto.vault로 암호화된 BLOB
- 스키마 근거: docs/감정체크인_설계.md §10 (체크인 1건 스키마)
"""
import json
import sqlite3
from pathlib import Path

from app.config import settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    nickname      TEXT,                          -- 펫이 부르는 호칭 (온보딩)
    pet_name      TEXT,                          -- 펫 이름 (사용자가 설정)
    pet_species   TEXT NOT NULL DEFAULT 'hamster', -- 펫 종류 (hamster/cat/dog/rabbit/penguin/chick)
    pet_costume   TEXT NOT NULL DEFAULT 'none',    -- 코스튬 (none/straw_hat/ribbon/scarf/crown)
    speech_style  TEXT DEFAULT '반말',            -- 펫 말투: 반말/존댓말
    provider      TEXT NOT NULL DEFAULT 'local',  -- local/kakao/google
    provider_uid  TEXT,                           -- 소셜 제공자 사용자 ID
    created_at    TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS checkins (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       INTEGER NOT NULL REFERENCES users(id),
    created_at    TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    emotion       TEXT NOT NULL,                 -- 격자에서 선택한 감정 (예: 무기력)
    valence       REAL,                          -- 정서가 좌표 (-1~1)
    arousal       REAL,                          -- 각성 좌표 (-1~1)
    intensity     INTEGER DEFAULT 3,             -- 강도 1~5
    context_tag   TEXT,                          -- 맥락 태그 (학교/일, 관계, 나 자신...)
    free_text_enc BLOB,                          -- 🔒 자유 한 줄 (암호화)
    signals       TEXT,                          -- 감지신호 JSON (Phase 2: 자기비하/위기)
    route         TEXT,                          -- normal|correction|crisis_l2|crisis_l3 (히스토리 필터용)
    pet_reply_enc BLOB,                          -- 🔒 펫 응답 (암호화, Phase 3)
    entered_chat  INTEGER DEFAULT 0,             -- 대화 진입 여부
    photo_id      TEXT                           -- 첨부 사진 (암호화 파일 참조, P2)
);
CREATE INDEX IF NOT EXISTS idx_checkins_user_time ON checkins(user_id, created_at);

CREATE TABLE IF NOT EXISTS messages (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    role        TEXT NOT NULL CHECK (role IN ('user','pet')),
    content_enc BLOB NOT NULL,                 -- 🔒 대화 내용 (암호화)
    signals     TEXT,                          -- 사용자 턴의 감지신호 JSON
    route       TEXT,                          -- 위기 턴 필터용 (user·pet 쌍 모두 기록)
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_messages_user_time ON messages(user_id, id);

CREATE TABLE IF NOT EXISTS missions (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      INTEGER NOT NULL REFERENCES users(id),
    mission_key  TEXT NOT NULL,
    title        TEXT NOT NULL,
    why          TEXT,
    quadrant     TEXT NOT NULL,
    mission_date TEXT NOT NULL,                 -- YYYY-MM-DD (하루 최대 3개 — 코드에서 제한)
    status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done')),
    created_at   TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_missions_user_date ON missions(user_id, mission_date);

CREATE TABLE IF NOT EXISTS acorn_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    amount      INTEGER NOT NULL,              -- +적립 / -사용
    reason      TEXT NOT NULL,                 -- checkin | mission | followup | treat | decorate
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_acorn_user_day ON acorn_log(user_id, created_at);

CREATE TABLE IF NOT EXISTS learnings (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    item        TEXT NOT NULL,                 -- 배운 표현/어미
    seen        INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS wellbeing (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    score       INTEGER NOT NULL,              -- 0~100 (WHO-5 ×4)
    answers     TEXT NOT NULL,                 -- [0~5] ×5
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS tales (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    tale_date   TEXT NOT NULL,                 -- YYYY-MM-DD (하루 1편)
    title       TEXT NOT NULL,
    body_enc    BLOB NOT NULL,                 -- 🔒 동화 본문 (체크인 유래라 암호화)
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_tales_user_date ON tales(user_id, tale_date);

CREATE TABLE IF NOT EXISTS pet_needs (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id),
    need_date  TEXT NOT NULL,                  -- 하루 1개 고정
    kind       TEXT NOT NULL,                  -- sleep | walk | sweet | none
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_needs_user_date ON pet_needs(user_id, need_date);

CREATE TABLE IF NOT EXISTS murmurs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    murmur_date TEXT NOT NULL,                 -- 하루 1배치
    items       TEXT NOT NULL,                 -- JSON 배열 (감정 통계 유래 — 원문 미사용)
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_murmurs_user_date ON murmurs(user_id, murmur_date);

CREATE TABLE IF NOT EXISTS good_moments (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    text_enc    BLOB NOT NULL,                 -- 🔒 좋은 순간 한 줄 (암호화)
    emotion     TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS followup_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    action      TEXT NOT NULL,                 -- shown | ok | hard (라벨만 — 되읽기 금지)
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS worries (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    text_enc    BLOB NOT NULL,                 -- 🔒 걱정 원문 (본인 열람 전용, 펫 무해석)
    status      TEXT NOT NULL DEFAULT 'held',  -- held | resolved (미회수는 행 삭제로 소멸)
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS gratitude_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    action      TEXT NOT NULL,                 -- shown | saved | skipped
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS feedbacks (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    text_enc    BLOB NOT NULL,                 -- 🔒 의견 원문 (암호화 — 열람은 운영자 대시보드만)
    app_version TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS retros (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       INTEGER NOT NULL REFERENCES users(id),
    week_key      TEXT NOT NULL,                 -- ISO 주 (예: 2026-W27) — 주 1회
    question      TEXT NOT NULL,
    answer_enc    BLOB,                          -- 🔒 회고 답변 (암호화)
    pet_reply_enc BLOB,                          -- 🔒 펫 반응 (암호화)
    route         TEXT,                          -- 위기 턴 필터용
    created_at    TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    UNIQUE (user_id, week_key)
);

CREATE TABLE IF NOT EXISTS user_context (
    user_id          INTEGER PRIMARY KEY REFERENCES users(id),
    persona_enc      BLOB,                       -- 🔒 말투프로파일 (암호화)
    summary_enc      BLOB,                       -- 🔒 최근 흐름 요약 (암호화)
    correction_level INTEGER NOT NULL DEFAULT 1, -- 교정 수위 1~3 (씨앗/비춤/제시)
    checkin_count    INTEGER NOT NULL DEFAULT 0,
    updated_at       TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- 장기 기억 (docs/기능검토_기억설계_계획_2026-07-27.md Part A)
-- 에피소드 = 하루 요지(180일 보존), 사실 = 오래가는 정보(갱신형).
-- ⚠️ 위기(crisis) 턴은 추출 입력에서 제외 — 여기로 절대 유입되지 않는다.
CREATE TABLE IF NOT EXISTS memory_episodes (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       INTEGER NOT NULL REFERENCES users(id),
    day           TEXT NOT NULL,                 -- 'YYYY-MM-DD'
    gist_enc      BLOB,                          -- 그날 요지 (NULL = 내용 없음/실패 마커)
    topics        TEXT,                          -- 키워드 JSON (주입 후보 선택용)
    people_enc    BLOB,                          -- 언급 인물 JSON
    open_loop_enc BLOB,                          -- 진행 중인 일 {text,valence,asked,resolved}
    valence       TEXT,                          -- pos|neu|neg (게이트용 — 사용자 노출 금지)
    loop_asked_at TEXT,                          -- 선제 질문한 날 (하루 1회 게이트)
    created_at    TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    expires_at    TEXT NOT NULL,                 -- day + 180일
    UNIQUE(user_id, day)
);
CREATE INDEX IF NOT EXISTS idx_memep_user_day ON memory_episodes(user_id, day);

CREATE TABLE IF NOT EXISTS memory_facts (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    kind        TEXT NOT NULL,                   -- person|preference|situation|routine
    key         TEXT NOT NULL,
    value_enc   BLOB NOT NULL,
    confidence  INTEGER NOT NULL DEFAULT 1,
    last_seen   TEXT,
    updated_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_memfact_user ON memory_facts(user_id, last_seen);

-- 감지 계측 (해자 B): 규칙 감지의 미탐/오탐 후보를 사람이 검토·태깅하는 큐.
-- ⚠️ 라벨·판정만 저장 — 원문 텍스트는 넣지 않는다 (프라이버시 원칙: 라벨 not 원문).
-- ⚠️ 로그 전용 — 실제 위기 라우팅/응답은 이 표로 절대 바뀌지 않는다 (결정론 유지).
CREATE TABLE IF NOT EXISTS detection_review (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    ref_kind    TEXT NOT NULL,                  -- 'checkin' | 'message'
    ref_id      INTEGER,                        -- 원본 행 id (원문 조회는 별도 동의 필요)
    rule_route  TEXT,                           -- 규칙 라우팅 결과 (normal|correction|crisis_*)
    llm_flag    TEXT,                           -- LLM shadow 판정 (crisis|self_criticism|none)
    verdict     TEXT,                           -- null|miss|false_positive|ok (검토자 태깅)
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_review_pending ON detection_review(verdict, created_at);

-- 숲 장식 = 기억 오브젝트 (해자 A): 코스메틱이 아니라 '언제·어떤 마음에서 온 것'.
-- source='earned'는 의미 있는 순간에 자동 지급(좋았던 날의 꽃, 힘든 날을 지난 랜턴),
-- 'bought'는 도토리 구매. 탭하면 note/emotion으로 그날을 되짚는다.
-- emotion·note는 라벨 유래(원문 아님) — 프라이버시 원칙 유지.
CREATE TABLE IF NOT EXISTS decor_items (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    type        TEXT NOT NULL,                 -- flower|mushroom|lantern|pond
    source      TEXT NOT NULL DEFAULT 'bought',-- 'bought' | 'earned'
    emotion     TEXT,                          -- 획득 순간 감정 라벨
    note        TEXT,                          -- 그날을 되짚는 짧은 메모
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_decor_user ON decor_items(user_id);

-- 숲 폴라로이드 (P2 #2 — 기억의 시각 확장): 사용자가 '직접' 골라 숲에 거는 기억.
-- 자동 선정 금지(알고리즘이 고른 '특별함'은 틀리면 상처) — 걸기/떼기 모두 사용자 행위.
-- 슬롯 3개 고정은 API에서 강제. 원문은 원본 행(checkin/good_moment)에만 — 여기는 참조만.
CREATE TABLE IF NOT EXISTS polaroids (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id        INTEGER NOT NULL REFERENCES users(id),
    checkin_id     INTEGER REFERENCES checkins(id),      -- 사진 체크인에서 걸기
    good_moment_id INTEGER REFERENCES good_moments(id),  -- 좋은 순간에서 걸기
    pos_x          REAL,                                 -- 사용자가 옮긴 위치 (화면 %, null=기본 걸이)
    pos_y          REAL,
    created_at     TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_polaroids_user ON polaroids(user_id);

-- 함께한 날 기념 (P2 #1 잔여 — 부화일 기념일): 마일스톤 축하 1회성 기록.
CREATE TABLE IF NOT EXISTS anniversaries (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    days        INTEGER NOT NULL,                -- 만난 지 N일
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    UNIQUE (user_id, days)
);

-- 위미 플러스 사전등록 (수익화 1단계) — 결제 없이 지불의향 측정.
-- 지원사업 지표: 사전등록 전환율·가격 의향 분포·진입 맥락(source).
CREATE TABLE IF NOT EXISTS plus_waitlist (
    user_id     INTEGER PRIMARY KEY REFERENCES users(id),  -- 1인 1회
    price_pick  INTEGER,                       -- 의향 가격(원) — 선택 응답
    source      TEXT,                          -- 'shop' | 'settings' 등 진입 맥락
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
"""


def get_conn(db_path: Path | None = None) -> sqlite3.Connection:
    path = db_path or settings.DB_PATH
    path.parent.mkdir(parents=True, exist_ok=True)
    # check_same_thread=False: FastAPI는 sync 의존성을 threadpool에서 만들고
    # async 엔드포인트는 이벤트 루프에서 사용한다. 커넥션은 요청당 1개라 안전.
    conn = sqlite3.connect(path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


# 기존 DB에 컬럼 추가하는 경량 마이그레이션 (duplicate column만 무시 — 그 외 오류는 표면화)
_MIGRATIONS = [
    "ALTER TABLE users ADD COLUMN pet_species TEXT NOT NULL DEFAULT 'hamster'",
    "ALTER TABLE users ADD COLUMN pet_costume TEXT NOT NULL DEFAULT 'none'",
    "ALTER TABLE checkins ADD COLUMN route TEXT",
    "ALTER TABLE messages ADD COLUMN route TEXT",
    "ALTER TABLE users ADD COLUMN forest_items TEXT",
    "ALTER TABLE users ADD COLUMN last_seen_stage INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE users ADD COLUMN plan TEXT NOT NULL DEFAULT 'beta'",
    "ALTER TABLE users ADD COLUMN gender TEXT NOT NULL DEFAULT 'none'",
    "ALTER TABLE users ADD COLUMN provider TEXT NOT NULL DEFAULT 'local'",
    "ALTER TABLE users ADD COLUMN provider_uid TEXT",
    # 법적 기초 (2026-07-09): 연령 확인·동의 이력 (개인정보보호법 — 동의 일시·버전 보존)
    "ALTER TABLE users ADD COLUMN birth_year INTEGER",
    "ALTER TABLE users ADD COLUMN consented_at TEXT",
    "ALTER TABLE users ADD COLUMN consent_version TEXT",
    # P1 (2026-07-11): 생년월일 필수 — 정확한 만 나이 + 생일 챙김 (YYYY-MM-DD)
    "ALTER TABLE users ADD COLUMN birth_date TEXT",
    # P2 (2026-07-13): 체크인 사진 첨부 — 파일은 암호화 디스크, 여기엔 id만
    "ALTER TABLE checkins ADD COLUMN photo_id TEXT",
    # P2 (2026-07-13): 폴라로이드 길게 눌러 이동 — 위치 저장
    "ALTER TABLE polaroids ADD COLUMN pos_x REAL",
    # 간식 바구니 (2026-07-15): 상점에서 담아 두고 홈에서 꺼내 먹인다
    "ALTER TABLE users ADD COLUMN treat_basket INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE polaroids ADD COLUMN pos_y REAL",
    # 동화 아침 도착 (2026-07-14): 백그라운드 생성 레이스 대비 — 하루 1편 강제
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_tales_user_date_uniq"
    " ON tales(user_id, tale_date)",
    # 홈 꾸미기 (2026-07-14): 장식·세계 오브젝트 길게 눌러 이동 — 위치 저장
    "ALTER TABLE decor_items ADD COLUMN pos_x REAL",
    "ALTER TABLE decor_items ADD COLUMN pos_y REAL",
    "ALTER TABLE users ADD COLUMN home_layout TEXT",  # {key: {x,y}} JSON — null=기본 배치
    # 숲 테마 (2026-07-14): 플러스 콘텐츠 — default/sakura/beach/snow
    "ALTER TABLE users ADD COLUMN forest_theme TEXT NOT NULL DEFAULT 'default'",
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_provider"
    " ON users(provider, provider_uid) WHERE provider_uid IS NOT NULL",
]

# 과거 행 보정 (best-effort — signals JSON에서 route 복원, 위기 히스토리 필터가 소급 적용되게)
_BACKFILLS = [
    "UPDATE checkins SET route = json_extract(signals, '$.route')"
    " WHERE route IS NULL AND signals IS NOT NULL",
    "UPDATE messages SET route = json_extract(signals, '$.route')"
    " WHERE route IS NULL AND signals IS NOT NULL",
]


def _drop_missions_unique(conn: sqlite3.Connection) -> None:
    """기존 DB의 UNIQUE(user_id, mission_date) 해제 — 하루 여러 미션 허용.

    SQLite는 제약 삭제가 안 되므로 재구축. UNIQUE 자동 인덱스가 있을 때만 1회 실행.
    """
    has_unique = conn.execute(
        "SELECT 1 FROM pragma_index_list('missions')"
        " WHERE \"unique\" = 1 AND origin = 'u'"
    ).fetchone()
    if not has_unique:
        return
    conn.executescript("""
        ALTER TABLE missions RENAME TO missions_old;
        CREATE TABLE missions (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id      INTEGER NOT NULL REFERENCES users(id),
            mission_key  TEXT NOT NULL,
            title        TEXT NOT NULL,
            why          TEXT,
            quadrant     TEXT NOT NULL,
            mission_date TEXT NOT NULL,
            status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done')),
            created_at   TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
            completed_at TEXT
        );
        INSERT INTO missions SELECT * FROM missions_old;
        DROP TABLE missions_old;
        CREATE INDEX IF NOT EXISTS idx_missions_user_date ON missions(user_id, mission_date);
    """)


def _backfill_acorns(conn: sqlite3.Connection) -> None:
    """acorn_log 도입 전의 돌봄 기록(체크인·완료 미션)을 성장 포인트로 소급 적립.

    1회성 — 'backfill' 행이 이미 있으면 건너뜀. 일 상한(5)을 소급에도 적용.
    기존 유저의 펫이 '알'로 퇴행하지 않게 하는 장치.
    """
    done = conn.execute(
        "SELECT 1 FROM acorn_log WHERE reason = 'backfill' LIMIT 1"
    ).fetchone()
    if done:
        return
    conn.execute(
        """
        INSERT INTO acorn_log (user_id, amount, reason, created_at)
        SELECT user_id, MIN(5, COUNT(*)), 'backfill', DATE(created_at) || ' 12:00:00'
        FROM checkins c
        WHERE NOT EXISTS (
            SELECT 1 FROM acorn_log a
            WHERE a.user_id = c.user_id AND date(a.created_at) = date(c.created_at)
        )
        GROUP BY user_id, DATE(created_at)
        """
    )


def _backfill_decor(conn: sqlite3.Connection) -> None:
    """기존 users.forest_items(JSON 배열)을 decor_items 행으로 1회 이관.

    decor_items가 이미 있으면 건너뜀. 이관분은 provenance 없는 'bought'로.
    """
    if conn.execute("SELECT 1 FROM decor_items LIMIT 1").fetchone():
        return
    for u in conn.execute(
        "SELECT id, forest_items FROM users WHERE forest_items IS NOT NULL"
    ).fetchall():
        try:
            items = json.loads(u["forest_items"] or "[]")
        except (json.JSONDecodeError, TypeError):
            items = []
        for t in items:
            if isinstance(t, str):
                conn.execute(
                    "INSERT INTO decor_items (user_id, type, source) VALUES (?, ?, 'bought')",
                    (u["id"], t),
                )


def init_db(db_path: Path | None = None) -> None:
    conn = get_conn(db_path)
    try:
        conn.executescript(SCHEMA)
        _drop_missions_unique(conn)
        for stmt in _MIGRATIONS:
            try:
                conn.execute(stmt)
            except sqlite3.OperationalError as e:
                if "duplicate column" not in str(e).lower():
                    raise  # 진짜 오류는 삼키지 않는다
        for stmt in _BACKFILLS:
            try:
                conn.execute(stmt)
            except sqlite3.OperationalError:
                pass  # json_extract 미지원 등 — 신규 행부터는 route 직접 기록됨
        _backfill_acorns(conn)
        _backfill_decor(conn)
        conn.commit()
    finally:
        conn.close()
