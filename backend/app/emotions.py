"""감정 격자 데이터 + 감정→펫 상태 매핑.

근거: docs/감정체크인_설계.md §3(격자)·§8(펫 상태 매핑)
격자: 정서가(valence, 부정-1↔긍정+1) × 각성(arousal, 낮음-1↔높음+1)
"""

# 감정 → (사분면 키, 정서가, 각성)
EMOTIONS: dict[str, tuple[str, float, float]] = {
    # 🔆 긍정·활기 (고각성)
    "신남":   ("positive_high", 0.8, 0.7),
    "설렘":   ("positive_high", 0.7, 0.6),
    "뿌듯":   ("positive_high", 0.8, 0.4),
    "자신감": ("positive_high", 0.7, 0.5),
    # 🌿 긍정·평온 (저각성)
    "편안":   ("positive_low", 0.6, -0.4),
    "감사":   ("positive_low", 0.7, -0.3),
    "잔잔":   ("positive_low", 0.4, -0.5),
    "나른":   ("positive_low", 0.3, -0.6),
    # ⚡ 부정·긴장 (고각성)
    "불안":   ("negative_high", -0.6, 0.6),
    "짜증":   ("negative_high", -0.6, 0.5),
    "화남":   ("negative_high", -0.7, 0.7),
    "초조":   ("negative_high", -0.5, 0.6),
    # 🌧️ 부정·가라앉음 (저각성)
    "우울":   ("negative_low", -0.7, -0.5),
    "무기력": ("negative_low", -0.6, -0.6),
    "외로움": ("negative_low", -0.6, -0.4),
    "지침":   ("negative_low", -0.5, -0.6),
    # ➖ 중립
    "그냥그럼": ("neutral", 0.0, 0.0),
    "무덤덤":   ("neutral", 0.0, -0.1),
}

# 사분면 → 펫 외형 상태 (§8. 부정이어도 '아파 보이게'만 하지 않고 곁을 지키는 자세)
PET_STATES: dict[str, dict] = {
    "positive_high": {"expression": "밝게 방방", "color": "#ffb347", "energy": "높음", "emoji": "🐹✨"},
    "positive_low":  {"expression": "편안한 미소", "color": "#a8d8a8", "energy": "중간", "emoji": "🐹🌿"},
    "negative_high": {"expression": "안절부절 곁지킴", "color": "#c98fde", "energy": "들뜸", "emoji": "🐹💦"},
    "negative_low":  {"expression": "곁에 폭 붙음", "color": "#8fa9c9", "energy": "낮음", "emoji": "🐹🫂"},
    "neutral":       {"expression": "무던", "color": "#c9c9c9", "energy": "보통", "emoji": "🐹"},
}

CONTEXT_TAGS = ["학교/일", "관계", "나 자신", "몸/건강", "돈", "그냥/모름"]


def pet_state_for(emotion: str, intensity: int = 3) -> dict:
    """감정+강도 → 펫 외형 상태 (강도는 표현 세기로 함께 반환)."""
    quadrant, valence, arousal = EMOTIONS.get(emotion, EMOTIONS["그냥그럼"])
    state = dict(PET_STATES[quadrant])
    state.update(quadrant=quadrant, intensity=intensity)
    return state


def coords_for(emotion: str) -> tuple[float, float]:
    _, valence, arousal = EMOTIONS.get(emotion, EMOTIONS["그냥그럼"])
    return valence, arousal
