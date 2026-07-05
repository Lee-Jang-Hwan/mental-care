"""케어 라우팅 — 체크인 후속 질문 (근거: 멘탈케어_프로토콜.md §3).

체크인 직후 펫이 감정별 근거 기반 질문을 건네고, 그 자리에서 미니 대화가 이어진다.
- 긍정 → 음미(savoring): 좋은 걸 늘리고 '좋은 순간 주머니'에 저장
- 부정·가라앉음 → 강점 포착(행동활성화 진입점)
- 부정·긴장(강도 4+) → 함께 숨쉬기 제안 + 초점 질문
- 외로움 → 연결감 / 중립 → 의미 발굴
질문은 결정적 로테이션(체크인 id 기반) — 같은 체크인엔 항상 같은 질문.
"""
from app.emotions import EMOTIONS

FOLLOWUP_QUESTIONS: dict[str, list[str]] = {
    "positive_high": [   # 음미
        "뭐가 제일 좋았어? 자세히 듣고 싶어!",
        "그 순간 표정 어땠을지 궁금하다ㅎㅎ 어떤 기분이었어?",
        "오늘 그 기분, 한 장면으로 남긴다면 어떤 장면이야?",
    ],
    "positive_low": [    # 음미·감사
        "오늘 고마웠던 거 하나만 꼽으면 뭐야?",
        "이 편안함, 뭐 덕분인 것 같아?",
        "지금 이 순간 좋은 거 하나만 말해줘.",
    ],
    "negative_low": [    # 강점 포착 (행동활성화 진입점)
        "오늘 버티느라 애썼어. 그래도 아주 작게라도 해낸 거 하나 있어?",
        "힘든 날인데 여기까지 와줬네. 오늘 그나마 덜 무거웠던 순간 있어?",
        "천천히 해도 돼. 오늘 몸은 좀 어때?",
    ],
    "negative_high": [   # 초점 (진정 후 정리)
        "많이 신경 쓰였겠다. 지금 제일 걸리는 게 뭐야?",
        "그 마음, 머리에서 제일 크게 울리는 한 가지가 뭐야?",
        "지금 그 기분이 몸 어디에서 느껴져?",
    ],
    "loneliness": [      # 연결감 (감정=외로움 특수)
        "그런 밤 있지... 나 여기 있어. 오늘은 누구 생각이 제일 났어?",
        "혼자인 것 같을 때, 나한텐 뭐든 말해도 돼. 오늘 하루 어디에 있었어?",
    ],
    "neutral": [         # 의미 발굴
        "무던한 하루였구나. 그래도 기억에 남는 장면 하나 있어?",
        "별일 없는 날도 소중하지. 오늘 제일 오래 한 생각은 뭐야?",
    ],
}


def followup_for(checkin_id: int, emotion: str, intensity: int) -> dict:
    """체크인 → {question, suggest_breathing}. 결정적(같은 체크인=같은 질문)."""
    quadrant = EMOTIONS.get(emotion, EMOTIONS["그냥그럼"])[0]
    key = "loneliness" if emotion == "외로움" else quadrant
    bank = FOLLOWUP_QUESTIONS.get(key, FOLLOWUP_QUESTIONS["neutral"])
    question = bank[checkin_id % len(bank)]
    suggest_breathing = quadrant == "negative_high" and intensity >= 4
    return {"question": question, "suggest_breathing": suggest_breathing}
