"""미션 뱅크 — 감정 사분면별 초소형 행동 미션 (규칙 기반 선정, LLM 미사용).

근거: docs/아이템정의서_토닥.md §4-4(미션 제안 경량)·§5(자존감/감정표현/관계 미션)
설계 원칙:
- 부정·가라앉음 → 행동활성화(BA): 아주 작게, 실패 불가능한 크기
- 부정·긴장 → 진정(호흡·이완)
- 긍정 → 음미(savoring)·감사: 좋은 걸 늘리기
- 실패해도 죄책감 주지 않기 (스트릭 강요 금지)
"""
import random
import zlib

MISSION_BANK: dict[str, list[dict]] = {
    "positive_high": [
        {"key": "ph1", "title": "오늘 좋았던 순간, 사진이나 메모 한 장 남기기", "why": "좋은 기억은 붙잡아두면 더 오래가요"},
        {"key": "ph2", "title": "이 기분을 한 명에게 한 줄로 자랑하기", "why": "기쁨은 나누면 두 배"},
        {"key": "ph3", "title": "신나는 노래 1곡 크게 듣기", "why": "좋은 에너지를 만끽하기"},
    ],
    "positive_low": [
        {"key": "pl1", "title": "고마운 사람 1명 떠올리고 이름 적어보기", "why": "감사는 평온을 더 단단하게 해요"},
        {"key": "pl2", "title": "따뜻한 물 한 잔, 천천히 마시기", "why": "이 편안함을 몸으로 기억하기"},
        {"key": "pl3", "title": "지금 이 순간 좋은 것 3개 찾아보기", "why": "잔잔한 날의 보물찾기"},
    ],
    "negative_high": [
        {"key": "nh1", "title": "4초 들이쉬고 6초 내쉬기 × 5번", "why": "긴 날숨은 몸의 긴장을 풀어줘요"},
        {"key": "nh2", "title": "어깨에 힘 빼고 목 스트레칭 1분", "why": "긴장은 몸부터 풀면 마음도 따라와요"},
        {"key": "nh3", "title": "지금 걱정을 딱 한 문장으로 적어보기", "why": "적으면 머릿속보다 작아 보여요"},
    ],
    "negative_low": [
        {"key": "nl1", "title": "물 한 컵 마시기", "why": "아주 작은 것부터. 이거면 충분해요"},
        {"key": "nl2", "title": "창문 열고 바깥 공기 1분 쐬기", "why": "몸을 조금만 움직여도 마음이 따라와요"},
        {"key": "nl3", "title": "이불 한 번 정리하기", "why": "작은 해냄 하나가 오늘의 시작"},
        {"key": "nl4", "title": "좋아하는 노래 1곡만 듣기", "why": "무기력한 날엔 한 곡이면 돼요"},
    ],
    "neutral": [
        {"key": "nu1", "title": "오늘 기억에 남는 장면 하나 적어보기", "why": "무던한 하루에도 장면은 있어요"},
        {"key": "nu2", "title": "5분만 산책하기", "why": "몸이 움직이면 기분도 조금 움직여요"},
    ],
}

# 완료 시 펫의 축하 한마디 (고정 문구 로테이션)
CELEBRATIONS = [
    "해냈네! 나 지금 완전 뿌듯해 🎉",
    "오~ 진짜 했구나! 이런 게 쌓이는 거야",
    "봤지? 넌 마음만 먹으면 하는 사람이야",
    "작아 보여도 이게 제일 어려운 건데, 해냈어!",
    "오늘의 한 걸음 완료! 나랑 하이파이브 🙌",
]


def pick_mission(quadrant: str, exclude_keys: set[str] | None = None) -> dict:
    """사분면에 맞는 미션 1개 — 최근 수행한 것은 제외하고 무작위."""
    pool = MISSION_BANK.get(quadrant) or MISSION_BANK["neutral"]
    candidates = [m for m in pool if not exclude_keys or m["key"] not in exclude_keys]
    return random.choice(candidates or pool)


def celebration_for(mission_key: str) -> str:
    # hash()는 실행마다 달라짐(PYTHONHASHSEED) → crc32로 결정적 선택
    return CELEBRATIONS[zlib.crc32(mission_key.encode()) % len(CELEBRATIONS)]


# ── 코스튬 해금 (누적 미션 완료 수 — 스트릭 아님, 죄책감 없는 누적) ──
COSTUME_UNLOCKS: dict[str, int] = {
    "none": 0,
    "straw_hat": 3,
    "ribbon": 7,
    "worry_doll": 15,
    "crown": 30,
}

# 플러스 스페셜 코스튬 (2026-07-14) — 케어 질과 무관한 재미 요소 = 플러스 배치 가능
# (수익화 가드레일 준수). 베타 기간엔 전원 플러스 혜택으로 착용 가능.
PLUS_COSTUMES = ("halo", "flower_crown", "sprout_pin", "party_hat")


def unlocked_costumes(done_total: int) -> list[str]:
    return [k for k, need in COSTUME_UNLOCKS.items() if done_total >= need]


def newly_unlocked(before: int, after: int) -> str | None:
    """완료 수가 before→after로 늘 때 새로 열린 코스튬 (없으면 None)."""
    for key, need in COSTUME_UNLOCKS.items():
        if before < need <= after:
            return key
    return None
