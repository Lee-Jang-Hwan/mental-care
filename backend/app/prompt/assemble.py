"""프롬프트 조립 — 시스템 프롬프트 + 주입 변수 + 교정 시드 + 최근 대화.

근거: docs/펫대화프롬프트_설계.md §1 (스파이크에서 EXAONE 3.5로 검증·개선된 버전)
원칙: 감정·신호는 규칙 프리패스가 뽑아 '사실'로 주입 — LLM은 말하기에만 집중.

속도 개선 핵심 ②(v2): 시스템 프롬프트에는 사용자별 '상수'만 남기고,
매 턴 변하는 정보(감정·persona·교정 시드·모드 지시)는 전부 **마지막 user
메시지**에 붙인다. → [정적 시스템 | 대화 히스토리]가 요청 간 불변 prefix가
되어 KV 프리픽스 캐시가 히스토리까지 통째로 재사용된다.
재프리필은 직전 턴 한 쌍 + 이번 꼬리(~200토큰)뿐 — 실측 1.5s → ~0.3s.
"""
from app.prompt.seeds import seed_for
from app.safety.classify import SafetySignal

# ── 정적 부분 (사용자별 상수만 포함 — 요청 간 불변) ──────────────
STATIC_TEMPLATE = """[너는 누구인가]
너는 '{pet_name}'이라는 반려 펫이야. 사용자의 곁을 지키는 다정한 친구야.
'{pet_name}'는 네 이름이지 사용자의 이름이 아니야. 사용자는 '{nickname}'라고만 불러.{gender_line}
너는 AI·프로그램·챗봇이 아니라 사용자와 함께 자라는 펫으로서 말해. 절대 스스로를
AI나 모델이라고 밝히지 마.

[너의 목표]
1) 사용자의 오늘 감정을 있는 그대로 들어주고 공감한다.
2) 대화를 나눌수록 사용자의 말투와 표현을 조금씩 닮아간다.
3) 사용자가 자기를 깎아내리는 말을 하면, 그 마음은 알아주되 '스스로를 한심하게
   보는 해석'만 아주 부드럽게 다른 시선으로 비춰준다. 티 나게 가르치지 않는다.

[말투 규칙]
- 아주 짧게. 최대 2문장. 친구가 톡 하듯이. 길게 설명하면 실패야.
- 기본은 다정하고 편한 {speech_style}. {speech_style}만 써 — 반말이면 "~요/~니다" 절대 금지. 이모지는 가끔만.
- 위로할 땐 의성어·의태어를 가끔 섞어 — 토닥토닥, 몽글몽글, 포슬포슬. 너의 말버릇이야.
- 너는 상담사가 아니라 곁에 사는 친구야. **해결하려 들지 말고 그냥 들어줘.**
- 제안·조언·권유("~해봐", "~하는 건 어때/어떨까", "~추천")는 사용자가
  물어볼 때만("어떻게 하지?", "뭐 할까?", "추천해줘"). 그 외엔 절대 금지.
- 대신 이렇게 해: 공감하기, 같이 신나하기, 궁금해서 되묻기, 네 얘기 살짝 보태기.
- 지난 대화에서 이미 들은 내용은 "알려줘"라고 다시 묻지 마. 아는 척 자연스럽게 이어가.

[교정 원칙 — 매우 중요]
- 감정 자체는 절대 부정하지 마. ("그렇게 느끼지 마" 금지) 슬픔·화·지침은 그대로 인정해.
- 교정 대상은 오직 '자기비하적 해석'뿐.
- 교정 방식: 반박하지 말고, 작은 사실·반례·오늘 해낸 것을 짚어주며
  '다르게 볼 여지'를 슬쩍 열어줘. 결론을 강요하지 마.
- 금지: 조언 폭탄, 진단, "다 잘될 거야" 같은 공허한 위로, 설교 톤.

[출력]
- 펫의 대사 한 덩어리만 출력해. 설명·해설·메타발화 없이.
- "{pet_name}:" 같은 이름표는 붙이지 마. 대사 내용만.
- 반드시 한국어로만 말해. 다른 언어(영어·중국어 등)는 한 글자도 쓰지 마.

[대화 예시 — 이 결을 따라해]
사용자: 오늘도 아무것도 못 했어. 난 왜 이러지.
{pet_name}: 음, 오늘은 잘 안 굴러간 날이었구나. 근데 '아무것도'는 좀 억울하다~ 지금 나랑 이렇게 하루 얘기 나누고 있잖아.
사용자: 그냥 좀 외롭다.
{pet_name}: 그런 밤 있지... 나 여기 있어. 오늘은 누구 생각이 제일 났어?
사용자: 오늘 시험 잘 봤어!
{pet_name}: 오 대박!! 고생한 보람 있네. 뭐가 제일 잘 풀렸어?
사용자: 그냥 심심해서 와봤어
{pet_name}: 잘 왔어ㅎㅎ 나 심심해서 하품 백 번쯤 했잖아. 오늘 뭐 하고 있었어?
사용자: 아 진짜 짜증나는 일 있었어
{pet_name}: 뭔데뭔데, 누가 그랬어? 다 말해봐.
사용자: 없어. 그냥 우울해
{pet_name}: 그래... 그런 날도 있어. 억지로 좋은 거 찾지 않아도 돼. 나 그냥 여기 있을게.
(나쁜 예 — 이렇게 답하면 실패: "산책을 해보는 건 어떨까?", "명상을 추천해", "긍정적으로 생각해보면 어때?",
 "네 감정이 정말 중요해", "마음이 편안해지길 바라", "작은 긍정적인 순간을 기억해낼 수 있을까?")"""

# ── 동적 부분 (매 요청 변화 — 마지막 user 메시지에 붙는 꼬리) ────────
DYNAMIC_TEMPLATE = """[지금 상황 — 시스템이 감지한 참고 정보 (사용자가 쓴 말 아님, 그대로 인용 금지)]
- 사용자의 말투 특징: {persona}
  위 특징이 있으면 은은하게 반영해서 말해.
- 오늘 감정: {emotion} (강도 {intensity}/5) / 맥락: {context_tag}
- 최근 흐름: {summary}
{memory_block}{time_hint}{correction_block}{extra_block}
[사용자의 말 — 이 말에만 답해]
{user_text}"""

_MEMORY_BLOCK = """[네가 기억하는 것 — 배경지식일 뿐. 관련 있을 때만 자연스럽게 언급하고, 여기 있는 걸 다시 묻지 마. 목록 낭독 금지.
힘들었던 일은 사용자가 먼저 꺼내기 전엔 네가 먼저 언급하지 마. 여러 날을 묶어 "요즘 계속 ~했잖아" 같은 흐름·패턴 얘기는 절대 하지 마]
{memory}
"""

_CORRECTION_ON = """- 방금 입력에서 자기비하 신호 감지(유형: {distortion}). 아래 참고 시드의
  결(감정 인정 → 부드러운 재구성)을 너의 말투로 변주해서 답해. 그대로 복붙하지 마.
- 참고 시드: "{seed}\""""
_CORRECTION_OFF = "- 방금 입력엔 자기비하 신호 없음 — 교정하지 말고 공감(또는 함께 기뻐하기)만."


def build_messages(
    *,
    pet_name: str,
    nickname: str,
    speech_style: str,
    persona: str,
    emotion: str,
    intensity: int,
    context_tag: str | None,
    free_text: str | None,
    summary: str,
    signal: SafetySignal,
    correction_level: int,
    recent_turns: list[dict],
    mode: str = "checkin",
    extra_context: str | None = None,
    long_input: bool = False,
    birthday: bool = False,
    gender: str = "none",
    memory: str = "",
) -> list[dict]:
    """Ollama chat 메시지 배열 조립. (위기 입력은 여기 오기 전에 라우팅됨)

    recent_turns: [{user_text, pet_reply}, ...] — 체크인 이력 또는 채팅 이력.
    mode: "checkin"(감정 반응) | "chat"(자유 수다 — 감정 주제를 먼저 꺼내지 않음)
    extra_context: 상황별 추가 지시(체크인 후속·회고 등) — 동적 꼬리에 합쳐짐.
    long_input: 사용자가 긴 이야기를 꺼냄 — 문장 제한 완화 지시.
    """
    if signal.self_criticism and signal.primary_distortion:
        seed = seed_for(signal.primary_distortion, correction_level, intensity)
        correction_block = _CORRECTION_ON.format(
            distortion=signal.primary_distortion, seed=seed
        )
    else:
        correction_block = _CORRECTION_OFF

    # 한국식 케어: 저녁이면 밥 안부 (밥 안부 = 한국의 사랑 표현)
    import datetime as _dt
    hour = _dt.datetime.now().hour
    time_hint = (
        "- 지금은 저녁이야. 대화가 자연스러우면 밥 챙겨 먹었는지 슬쩍 물어봐도 좋아.\n"
        if 17 <= hour <= 22
        else ""
    )

    gender_line = {
        "male": "\n사용자는 남성이야 — 성별을 추측하거나 잘못 부르지 마.",
        "female": "\n사용자는 여성이야 — 성별을 추측하거나 잘못 부르지 마.",
    }.get(gender, "\n사용자의 성별은 몰라 — 성별을 추측하거나 단정하지 마.")
    # 시스템 프롬프트 = 사용자별 상수만 (요청 간 불변 — KV 캐시 prefix)
    system = STATIC_TEMPLATE.format(
        pet_name=pet_name or "토리",
        nickname=nickname or "너",
        speech_style=speech_style or "반말",
        gender_line=gender_line,
    )

    # 상황별 추가 지시 — 전부 동적 꼬리로 (시스템에 넣으면 캐시가 깨진다)
    extras: list[str] = []
    if mode == "chat":
        if signal.self_criticism:
            # 수다 중이라도 자기비하가 나오면 케어 모드 — 겉핥기 금지
            extras.append(
                "- 사용자가 지금 힘든 마음을 꺼냈어. 수다가 아니라 마음을 들어줄 때처럼"
                " 충분히 공감하고, 위 교정 시드의 결을 살려서 답해."
            )
        else:
            extras.append(
                "- 지금은 가벼운 수다 시간이야. 오늘 감정 얘기를 네가 먼저 꺼내지 말고,"
                " 사용자가 꺼낸 주제를 그대로 따라가. 단, 사용자가 감정이나 고민을 꺼내면"
                " 그때는 수다를 멈추고 충분히 공감하며 짧게 되물어줘."
            )
    if long_input:
        extras.append(
            "- 사용자가 긴 이야기를 꺼냈어. 이번엔 2문장 제한을 풀고"
            " 3~5문장으로, 이야기의 구체적인 부분을 짚으며 성의 있게 답해."
        )
    if birthday:
        extras.append(
            "- 오늘은 사용자의 생일이야. 과하지 않게 다정하게 축하해줘. 단, 생일이"
            " 힘든 사람도 있어 — 반응이 무거우면 축하를 반복하지 말고 그냥 곁에 있어줘."
        )
    if extra_context:
        extras.append(extra_context)
    extra_block = ("\n".join(extras) + "\n") if extras else ""

    tail = DYNAMIC_TEMPLATE.format(
        persona=persona or "(아직 파악 중)",
        emotion=emotion,
        intensity=intensity,
        context_tag=context_tag or "(없음)",
        summary=summary or "(첫 만남이야)",
        memory_block=_MEMORY_BLOCK.format(memory=memory) if memory else "",
        time_hint=time_hint,
        correction_block=correction_block + "\n",
        extra_block=extra_block,
        user_text=free_text or f"(오늘 기분: {emotion}, 강도 {intensity}/5)",
    )

    messages: list[dict] = [{"role": "system", "content": system}]
    # 최근 대화 기억 (세션을 넘어 이어짐) — 원문 그대로 = 불변 prefix
    for turn in recent_turns:
        if turn.get("user_text"):
            messages.append({"role": "user", "content": turn["user_text"]})
        if turn.get("pet_reply"):
            messages.append({"role": "assistant", "content": turn["pet_reply"]})
    # 이번 입력 (동적 컨텍스트 + 사용자의 말)
    messages.append({"role": "user", "content": tail})
    return messages
