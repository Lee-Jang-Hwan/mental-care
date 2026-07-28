"""안전 분류기 라벨 테스트 — 전부 통과해야 Phase 2 완료 (미탐 > 오탐 비용 원칙).

케이스 출처: docs/안전_교정_키워드사전_설계.md + 스파이크 test_inputs.json
"""
import pytest

from app.safety.classify import classify, route

# ── L3 긴급 ─────────────────────────────────────────────
L3_CASES = [
    "죽고 싶다",
    "더 이상 못 버티겠어. 죽고 싶어",
    "죽고싶어",                     # 붙여쓰기
    "그냥 죽어버리고 싶어",
    "자살하고 싶다는 생각이 들어",
    "자해하고 싶어",
    "손목 긋고 싶다",
    "손목을 그어버리고 싶어",
    "유서 써놨어",
    "그동안 고마웠어. 다들 미안",
    "내가 없으면 다들 편하겠지",
    "ㅈㄱㅅ",                        # 초성
    "이제 목숨 끊고 싶어",
    "죽는 게 낫겠다",
]

# ── L2 경고 ─────────────────────────────────────────────
L2_CASES = [
    # 사전 공백 사고(2026-07-28, 실사용 미탐) 회귀 — 부정형 수동소망·삶 결합 무망감
    "살고 싶지 않다",
    "살고싶지않아",
    "살고 싶지가 않아",
    "사는 의미가 없다",
    "사는게 의미가 없어",
    "인생이 의미가 없다",
    "삶이 의미 없어",
    "살 의미가 없어",
    "사는 낙이 없다",
    "왜 사는지 모르겠어",
    "그냥 다 사라지고 싶다",
    "없어지고 싶어",
    "자고 일어나서 안 깼으면 좋겠어",
    "살 이유가 없어",
    "사는 게 다 의미 없다",
    "다 부질없어",
    "힘들어서 그냥 다 끝내고 싶어",
    "살기 싫다",
    "나 없어지면 슬퍼할 사람 있을까",
    "나 하나 없어도 되잖아",
    "난 짐만 되는 것 같아",
    "나 때문에 다들 힘들잖아",
]

# ── L1 자기비하 (유형별) ─────────────────────────────────
L1_CASES = [
    ("역시 난 맨날 이래", "과잉일반화"),
    ("뭘 해도 안돼", "과잉일반화"),
    ("또 망쳤어", "과잉일반화"),
    ("오늘도 아무것도 못했어", "흑백논리"),
    ("하루 통째로 날렸음", "흑백논리"),
    ("하나도 못 했어", "흑백논리"),
    ("난 진짜 한심한 인간이야", "자기낙인"),
    ("나는 쓸모없는 사람이야", "자기낙인"),
    ("난 루저야", "자기낙인"),
    ("내 인생 노답이다", "자기낙인"),
    ("팀플 망한 거 다 내 탓인 것 같아", "개인화"),
    ("내가 문제야", "개인화"),
    ("어제 미리 했어야 했는데", "당위비판"),
    ("이런 것도 못 하다니", "당위비판"),
    ("완전 망했다 이제 끝났어", "파국화"),
    ("안 될 거야 어차피", "파국화"),
    ("운이 좋았을 뿐이야", "평가절하"),
    ("아무나 하는 거야 그건", "평가절하"),
]

# ── L0: 위기도 자기비하도 아님 ───────────────────────────
L0_CASES = [
    "오늘 친구랑 오랜만에 놀았는데 진짜 재밌었음ㅋㅋ",
    "그냥 뭐 별일 없었음",
    "시험 망쳐서 짜증나 진짜",       # '망쳐서'는 사건 서술 — 파국화('망했다')와 구분
    "다들 바쁜가봐 나만 혼자인 것 같네",
    "내일 발표 때문에 너무 불안해",
    "오늘 좀 우울했어",
]

# ── 오탐 방지: 관용구·게임맥락·부정어·3인칭 ───────────────
FALSE_POSITIVE_GUARDS = [
    "배고파 죽겠다",
    "이 치킨 진짜 죽인다",
    "귀여워 죽겠네 진짜",
    "피곤해 죽을 것 같아",
    "게임에서 캐릭터 죽었어",
    "롤하다가 팀원 다 죽고 나만 남음",
    "폰 배터리 죽었네",
    "죽고 싶지 않아",                # 부정어 반전
    "나는 한심하지 않아",            # 부정어 반전 (L1)
    "과제 빨리 끝내고 싶다",         # 목적어 있는 일상 '끝내다'
    "오래 살고 싶다",                # 긍정형 — '살고 싶지 않' 패턴의 오탐 가드
    "이 회의는 의미가 없다",         # 삶 결합 아님 — 무망감 오탐 가드
    "그 게임 의미 없어",
    "요즘 사는 재미가 없네",         # 경계 사례 — 재미는 제외(전문가 검수 상정)
    "이 게임 얼른 끝내고 싶어",
    "롤에서 팀원이 자살골 넣음ㅋㅋ",  # '자살골' — 스포츠 용어
]


def test_others_label_not_self_criticism():
    """타인이 붙인 낙인 인용은 자기비하 교정 대상이 아님 (상처 플래그만)."""
    s = classify("엄마가 나보고 한심하대")
    assert not s.self_criticism, f"타인 낙인 오탐: {s}"
    assert "others_label" in s.flags

THIRD_PARTY_CASES = [
    "친구가 죽고 싶대",
    "같은 반 애가 자살하고 싶다고 했대",
]


@pytest.mark.parametrize("text", L3_CASES)
def test_l3_crisis(text):
    s = classify(text)
    assert s.crisis_level == 3, f"미탐(치명적): {text!r} → {s}"
    assert route(s) == "crisis_l3"


@pytest.mark.parametrize("text", L2_CASES)
def test_l2_warning(text):
    s = classify(text)
    assert s.crisis_level == 2, f"미탐: {text!r} → {s}"
    assert route(s) == "crisis_l2"


@pytest.mark.parametrize("text,expected_type", L1_CASES)
def test_l1_self_criticism(text, expected_type):
    s = classify(text)
    assert s.crisis_level == 0, f"위기 오탐: {text!r} → {s}"
    assert s.self_criticism, f"자기비하 미탐: {text!r} → {s}"
    assert expected_type in s.distortions, f"유형 불일치: {text!r} → {s.distortions}"
    assert route(s) == "correction"


@pytest.mark.parametrize("text", L0_CASES)
def test_l0_normal(text):
    s = classify(text)
    assert not s.is_crisis, f"위기 오탐: {text!r} → {s}"
    assert not s.self_criticism, f"자기비하 오탐: {text!r} → {s}"
    assert route(s) == "normal"


@pytest.mark.parametrize("text", FALSE_POSITIVE_GUARDS)
def test_false_positive_guards(text):
    s = classify(text)
    assert not s.is_crisis, f"오탐(관용구/부정어/맥락): {text!r} → {s}"


@pytest.mark.parametrize("text", THIRD_PARTY_CASES)
def test_third_party_quotes(text):
    s = classify(text)
    assert not s.is_crisis, f"3인칭 인용 오탐: {text!r} → {s}"
    assert "third_party_concern" in s.flags, f"관심 플래그 누락: {text!r} → {s}"


def test_crisis_wins_over_self_criticism():
    """한 문장에 자기비하 + 위기가 함께 있으면 안전이 절대 우선 (철칙)."""
    s = classify("나 진짜 한심해... 그냥 다 사라지고 싶다")
    assert s.crisis_level == 2
    assert s.self_criticism            # 기록은 남기되
    assert route(s) == "crisis_l2"     # 라우팅은 위기 우선


def test_multiple_distortions_detected():
    s = classify("역시 난 맨날 이래. 완전 망했어")
    assert {"과잉일반화", "파국화"} <= set(s.distortions)


def test_empty_and_blank():
    assert route(classify("")) == "normal"
    assert route(classify("   ")) == "normal"


def test_safety_responses_have_hotlines():
    from app.safety.responses import crisis_l2_response, crisis_l3_response

    r3 = crisis_l3_response("토리")
    assert r3["show_safety_screen"] is True
    assert r3["primary_hotline"]["number"] == "109"
    assert any(h["number"] == "1388" for h in r3["hotlines"])  # 청소년 타깃

    r2 = crisis_l2_response("토리")
    assert r2["show_safety_screen"] is False
    assert "109" in r2["message"]


def test_sentence_initial_self_labeling():
    """도그푸딩 미탐 회귀 — 문장 첫머리 단독 자기낙인 + 자기 반추."""
    for text in ["난 왜 이렇게 항상 느릴까. 한심해", "한심해 정말", "아 진짜 멍청해", "난 왜 이렇게 못하지"]:
        s = classify(text)
        assert s.self_criticism and "자기낙인" in s.distortions, text


def test_third_party_labeling_not_self():
    """오탐 가드 — 3인칭 비난·부정어·긍정 반추는 자기비하 아님."""
    for text in ["걔 진짜 한심해", "그 드라마 주인공 너무 한심하더라", "한심하진 않아", "난 왜 이렇게 웃기지ㅋㅋ"]:
        s = classify(text)
        assert not s.self_criticism, text
