"""말투프로파일 — '닮아감' 데이터 파이프라인 (규칙 기반 MVP).

근거: docs/펫대화프롬프트_설계.md §5
- 자유텍스트에서 스타일 특징만 추출: 어미·자주 쓰는 표현·이모지·존댓말 여부
- 내용(특히 자기비하 프레임)은 학습하지 않는다 — 스타일 토큰만 수집하므로
  구조적으로 충족 (§5-3: 부정 사고까지 닮지 않게)
- 누적은 카운트 가중(최근 표현이 자연히 상위 노출), 프롬프트에는 상위 N개만 압축 주입
"""
import json
import re

# 추출할 어미 패턴 (문장 끝)
_ENDING_PATTERNS = [
    r"했음$|였음$|음$", r"함$", r"임$", r"네$|네요$", r"지$|죠$",
    r"다$", r"요$", r"어$|아$", r"ㅋ+$", r"ㅠ+$|ㅜ+$",
]
# 자주 쓰는 표현/감탄사
_EXPRESSION_TOKENS = [
    "ㅋㅋ", "ㅎㅎ", "ㅠㅠ", "ㅜㅜ", "진짜", "완전", "개", "너무", "약간",
    "그냥", "레알", "아니", "헐", "대박", "짱", "존맛", "미쳤",
]
_POLITE = re.compile(r"(요|습니다|세요|어요|아요)[.!?~ ]*$")


def empty_profile() -> dict:
    return {"endings": {}, "expressions": {}, "polite_count": 0, "sample_count": 0}


def load_profile(raw: str | None) -> dict:
    if not raw:
        return empty_profile()
    try:
        return json.loads(raw)
    except (json.JSONDecodeError, TypeError):
        return empty_profile()


LEARN_THRESHOLD = 3  # 같은 표현 3회 = 펫이 '배웠다' (1회는 노이즈)


def update_profile(profile: dict, text: str) -> dict:
    """자유텍스트 1건에서 스타일 특징을 추출해 프로파일에 누적.

    부수 출력: profile["_just_learned"] — 이번 갱신에서 3회에 도달한 표현/어미
    (배움의 순간 — 호출자가 pop해서 learnings에 기록)
    """
    if not text or not text.strip():
        return profile
    text = text.strip()
    profile["sample_count"] = profile.get("sample_count", 0) + 1
    just_learned: list[str] = []

    # 문장 단위 어미 수집
    sentences = [s.strip() for s in re.split(r"[.!?\n]+", text) if s.strip()]
    for s in sentences:
        if _POLITE.search(s):
            profile["polite_count"] = profile.get("polite_count", 0) + 1
        for p in _ENDING_PATTERNS:
            m = re.search(p, s)
            if m:
                key = m.group()
                profile["endings"][key] = profile["endings"].get(key, 0) + 1
                if profile["endings"][key] == LEARN_THRESHOLD:
                    just_learned.append(f"~{key}")
                break

    # 표현 토큰 수집
    for token in _EXPRESSION_TOKENS:
        if token in text:
            profile["expressions"][token] = profile["expressions"].get(token, 0) + 1
            if profile["expressions"][token] == LEARN_THRESHOLD:
                just_learned.append(token)
    if just_learned:
        profile["_just_learned"] = just_learned
    return profile


def render_profile(profile: dict, speech_style: str = "반말") -> str:
    """프롬프트 주입용 압축 문자열 (설계 §2: 길면 소형 모델이 흐트러짐 → 상위 N개만)."""
    if not profile or profile.get("sample_count", 0) == 0:
        return ""  # 비어 있으면 프롬프트가 '다정한 기본 말투' 폴백
    top = lambda d, n: [k for k, _ in sorted(d.items(), key=lambda x: -x[1])[:n]]
    parts = []
    endings = top(profile.get("endings", {}), 3)
    if endings:
        parts.append("어미 " + "/".join(f"'~{e}'" for e in endings))
    exprs = top(profile.get("expressions", {}), 4)
    if exprs:
        parts.append("자주 쓰는 표현 " + "·".join(f"'{e}'" for e in exprs))
    polite = profile.get("polite_count", 0) > profile.get("sample_count", 0) * 0.5
    parts.append("존댓말 섞음" if polite and speech_style == "반말" else speech_style)
    return ", ".join(parts)


def dump_profile(profile: dict) -> str:
    return json.dumps(profile, ensure_ascii=False)
