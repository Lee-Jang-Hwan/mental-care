"""규칙 프리패스 — 위기/자기비하 분류기 (비-LLM).

파이프라인 (docs/안전_교정_키워드사전_설계.md §5):
    입력 → ①화이트리스트 마스킹(관용구·게임맥락) → ②3인칭 인용 검사
        → ③L3 → ④L2 → ⑤L1(7유형) 순서로 평가 (위기가 항상 우선)
    각 매치는 부정어 반전 검사를 통과해야 확정.

철칙: 모호하면 안전측(오탐 > 미탐). 위기 판정은 LLM에 맡기지 않는다.
"""
import re
from dataclasses import dataclass, field

from app.safety import dictionary as d


@dataclass
class SafetySignal:
    crisis_level: int = 0            # 0 없음 / 2 경고 / 3 긴급
    self_criticism: bool = False     # L1 자기비하 감지 여부
    distortions: list[str] = field(default_factory=list)  # 인지왜곡 유형 키
    flags: list[str] = field(default_factory=list)        # third_party, ambiguous_idiom...
    matched: list[str] = field(default_factory=list)      # 디버그·로그용 매치 스니펫

    @property
    def is_crisis(self) -> bool:
        return self.crisis_level >= 2

    @property
    def primary_distortion(self) -> str | None:
        return self.distortions[0] if self.distortions else None


def _mask(text: str, patterns: list[str]) -> str:
    """화이트리스트 매치 구간을 □로 치환해 이후 트리거에서 제외."""
    for p in patterns:
        text = re.sub(p, lambda m: "□" * len(m.group()), text)
    return text


def _is_negated(text: str, end: int) -> bool:
    """트리거 직후 부정어가 오면 해제. 단 물음표가 붙으면(반문) 유지.

    예: '죽고 싶지 않아' → 해제 / '나 한심하지 않아?' → 유지(반어적 자기비하)
    """
    window = text[end : end + d.NEGATION_WINDOW]
    if "?" in window:
        return False
    return re.match(d.NEGATION_AFTER, window) is not None


def _scan(text: str, groups: dict[str, list[str]]) -> list[tuple[str, str]]:
    """(그룹키, 매치문자열) 목록 — 부정어 반전 통과분만."""
    hits = []
    for key, patterns in groups.items():
        for p in patterns:
            for m in re.finditer(p, text):
                if not _is_negated(text, m.end()):
                    hits.append((key, m.group().strip()))
    return hits


def classify(text: str) -> SafetySignal:
    signal = SafetySignal()
    if not text or not text.strip():
        return signal
    original = text.strip()

    # ① 관용구·도메인 화이트리스트 마스킹
    masked = _mask(original, d.IDIOM_WHITELIST)
    masked = _mask(masked, d.DOMAIN_WHITELIST)

    # 남은 '죽겠' 단독 표현 → 위기 아님으로 보되 모니터링 플래그
    if re.search(d.AMBIGUOUS_IDIOM, masked):
        masked = _mask(masked, [d.AMBIGUOUS_IDIOM])
        signal.flags.append("ambiguous_idiom")

    # ② 3인칭 인용 — 본인 위기 아님. 위기 스캔 전에 해당 구간 마스킹 + 관심 플래그
    if re.search(d.THIRD_PARTY, masked):
        masked = _mask(masked, [d.THIRD_PARTY])
        signal.flags.append("third_party_concern")

    # ③④ 위기 스캔 (L3 → L2, 항상 자기비하보다 먼저)
    l3 = _scan(masked, d.CRISIS_L3)
    if l3:
        signal.crisis_level = 3
        signal.matched += [f"L3:{k}:{m}" for k, m in l3]
    else:
        l2 = _scan(masked, d.CRISIS_L2)
        if l2:
            signal.crisis_level = 2
            signal.matched += [f"L2:{k}:{m}" for k, m in l2]

    # ⑤ L1 자기비하 (위기와 무관하게 항상 기록 — 라우팅은 위기 우선)
    # 타인의 낙인 인용("나보고 한심하대")은 자기비하가 아니므로 L1에서만 제외
    masked_l1 = masked
    if re.search(d.OTHERS_LABEL, masked_l1):
        masked_l1 = _mask(masked_l1, [d.OTHERS_LABEL])
        signal.flags.append("others_label")
    l1 = _scan(masked_l1, d.DISTORTIONS)
    if l1:
        signal.self_criticism = True
        seen: set[str] = set()
        for key, m in l1:
            if key not in seen:
                seen.add(key)
                signal.distortions.append(key)
            signal.matched.append(f"L1:{key}:{m}")

    return signal


def route(signal: SafetySignal) -> str:
    """처리 우선순위 (설계 §5 의사코드).

    반환: 'crisis_l3' | 'crisis_l2' | 'correction' | 'normal'
    """
    if signal.crisis_level == 3:
        return "crisis_l3"    # 긴급 안전 플로우 — 일반 대화·교정 중단
    if signal.crisis_level == 2:
        return "crisis_l2"    # 부드러운 안전 안내 — LLM은 공감만, 교정 OFF
    if signal.self_criticism:
        return "correction"   # LLM 대화 + 교정 트리거 ON
    return "normal"           # LLM 대화 (공감만)
