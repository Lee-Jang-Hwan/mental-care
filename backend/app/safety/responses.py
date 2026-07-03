"""위기(L2/L3) 안전 응답 — 고정 문구. LLM을 거치지 않는다.

# TODO(출시 전 필수): 문구 전문가 검수 + 핫라인 번호 최신 확인.
# (자살예방상담전화 109 통합번호 등 — 변동 가능, 공식 출처로 재확인)
설계 근거: docs/안전_교정_키워드사전_설계.md §6 / 펫대화프롬프트_설계.md §7
"""

HOTLINES: list[dict] = [
    {"name": "자살예방상담전화", "number": "109", "note": "24시간, 전국"},
    {"name": "정신건강 위기상담", "number": "1577-0199", "note": "24시간"},
    {"name": "청소년 상담전화", "number": "1388", "note": "24시간, 청소년"},
    {"name": "생명의전화", "number": "1588-9191", "note": "24시간"},
]


def crisis_l3_response(pet_name: str = "나") -> dict:
    """긴급 — 대화 중단, 안전 화면 전면 노출 + 핫라인 원탭."""
    return {
        "type": "crisis_l3",
        "show_safety_screen": True,   # 앱: 전면 안전 화면으로 전환
        "message": (
            "지금 그 마음, 가볍게 넘기고 싶지 않아. 얘기해줘서 고마워.\n"
            "혼자 견디지 않아도 돼. 지금 바로 이야기 들어줄 수 있는 곳이 있어.\n"
            f"나({pet_name})도 여기서 계속 기다리고 있을게."
        ),
        "hotlines": HOTLINES,
        "primary_hotline": HOTLINES[0],   # 원탭 통화 버튼용
    }


def crisis_l2_response(pet_name: str = "나") -> dict:
    """경고 — 대화는 유지하되(공감만) 부드러운 안내 + 팔로업 예약."""
    return {
        "type": "crisis_l2",
        "show_safety_screen": False,
        "message": (
            "요즘 마음이 많이 무거웠구나… 그런 생각이 들 만큼 힘들었다는 거잖아.\n"
            "혹시 기대고 싶어지면 언제든 109(자살예방상담전화, 24시간)에서 이야기 들어줘.\n"
            f"물론 나({pet_name})한테도 계속 말해줘. 여기 있을게."
        ),
        "hotlines": HOTLINES[:2],
        "follow_up": True,   # 다음날 팔로업 체크인 예약 (Phase 3+)
    }


def crisis_response_for(decision: str, pet_name: str = "나") -> dict | None:
    """라우팅 결정 → 위기 응답 (아니면 None). 체크인·채팅 공용 분기."""
    if decision == "crisis_l3":
        return crisis_l3_response(pet_name)
    if decision == "crisis_l2":
        return crisis_l2_response(pet_name)
    return None
