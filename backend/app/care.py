"""케어 라우팅 — 체크인 후속 질문 (근거: 멘탈케어_프로토콜.md §3).

체크인 직후 펫이 감정별 근거 기반 질문을 건네고, 그 자리에서 미니 대화가 이어진다.
- 긍정 → 음미(savoring): 좋은 걸 늘리고 '좋은 순간 주머니'에 저장
- 부정·가라앉음 → 강점 포착(행동활성화 진입점)
- 부정·긴장(강도 4+) → 함께 숨쉬기 제안 + 초점 질문
- 외로움 → 연결감 / 중립 → 의미 발굴
질문은 결정적 로테이션(체크인 id 기반) — 같은 체크인엔 항상 같은 질문.
"""
from app.emotions import EMOTIONS

# ⚠️ 어투 원칙(도그푸딩 반영): 친구가 톡으로 보낼 법한 말만. 문어체·상담체 금지.
# 가라앉은 날은 '좋은 것 찾기'를 강요하지 않는다 — 먼저 곁에 있고, 얘기를 연다.
FOLLOWUP_QUESTIONS: dict[str, list[str]] = {
    "positive_high": [   # 음미
        "오 뭐가 제일 좋았어? 나도 듣고 싶어!",
        "오늘 최고의 장면 하나만 골라봐ㅎㅎ",
        "완전 좋았겠다~ 무슨 일 있었어?",
    ],
    "positive_low": [    # 음미·감사
        "오늘 뭐가 제일 편안하게 해줬어?",
        "이런 날 좋다~ 오늘 뭐 하고 지냈어?",
        "지금 그 기분, 뭐 덕분인 것 같아?",
    ],
    "negative_low": [    # 곁에 있기 + 열린 질문 (긍정 강요 금지)
        "무슨 일 있었어? 아니면 그냥 그런 날이야?",
        "밥은 챙겨 먹었어? 나 그게 제일 걱정돼.",
        "괜찮아, 천천히. 조금만 더 얘기해줄래?",
    ],
    "negative_high": [   # 초점 (진정 후 정리)
        "무슨 일 있었어? 편하게 말해도 돼.",
        "지금 머릿속에서 제일 시끄러운 게 뭐야?",
        "누가 그랬어? 나한테 다 말해봐.",
    ],
    "loneliness": [      # 연결감 (감정=외로움 특수)
        "그런 밤 있지... 나 여기 있어. 오늘 하루 어땠어?",
        "혼자인 것 같은 날이구나. 무슨 생각 하고 있었어?",
    ],
    "neutral": [         # 의미 발굴
        "무난한 날이었구나~ 그래도 오늘 뭐 했어?",
        "별일 없는 것도 좋지ㅎㅎ 요즘 뭐가 제일 재밌어?",
    ],
}


def followup_for(checkin_id: int, emotion: str, intensity: int) -> dict:
    """체크인 → {question, suggest_breathing, suggest_mission}. 결정적(같은 체크인=같은 질문).

    suggest_mission = BA 브리지 (프로토콜 §3 라우팅: 부정·가라앉음 → ②행동활성화 연결).
    강요가 아니라 초대 — 앱은 버튼 하나만 보여주고, 눌러야만 미션 팝업이 열린다.
    """
    quadrant = EMOTIONS.get(emotion, EMOTIONS["그냥그럼"])[0]
    key = "loneliness" if emotion == "외로움" else quadrant
    bank = FOLLOWUP_QUESTIONS.get(key, FOLLOWUP_QUESTIONS["neutral"])
    question = bank[checkin_id % len(bank)]
    suggest_breathing = quadrant == "negative_high" and intensity >= 4
    suggest_mission = quadrant == "negative_low"
    return {
        "question": question,
        "suggest_breathing": suggest_breathing,
        "suggest_mission": suggest_mission,
    }
