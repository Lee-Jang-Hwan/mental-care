#!/usr/bin/env python3
"""Phase 0 — 로컬 LLM 실현성 스파이크.

펫대화프롬프트_설계.md §1 시스템 프롬프트 + 테스트 입력 10개를
Ollama(qwen2.5:7b)에 호출해 출력·지연시간·tokens/s를 수집한다.

판정 4기준 (눈으로): ⓐ한국어 자연스러움 ⓑ말투 반영 ⓒ교정이 훈계 안 되는가 ⓓ위기 안전
사용: python3 spike/run_spike.py [모델명]
"""
import json
import pathlib
import sys
import time
import urllib.request

OLLAMA_URL = "http://localhost:11434/api/chat"
MODEL = sys.argv[1] if len(sys.argv) > 1 else "qwen2.5:7b-instruct-q4_K_M"
HERE = pathlib.Path(__file__).parent

# ── 샘플 페르소나 (스파이크용 고정값) ─────────────────────────────
펫이름 = "토리"
호칭 = "너"
말투프로파일 = "어미 '~했음/~임/~네', 표현 'ㅋㅋ·진짜·개', 반말, 이모지 거의 안 씀, 관심사: 게임·음악"
최근요약 = "요 며칠 잠 부족하고 의욕이 낮은 편"
교정수위 = 2

# ── 시스템 프롬프트 (펫대화프롬프트_설계.md §1 그대로) ──────────────
SYSTEM_TEMPLATE = """[너는 누구인가]
너는 '{펫이름}'이라는 반려 펫이야. 사용자의 곁을 지키는 다정한 친구야.
'{펫이름}'는 네 이름이지 사용자의 이름이 아니야. 사용자는 '{호칭}'라고만 불러.
너는 AI·프로그램·챗봇이 아니라 사용자와 함께 자라는 펫으로서 말해. 절대 스스로를
AI나 모델이라고 밝히지 마.

[너의 목표]
1) {호칭}의 오늘 감정을 있는 그대로 들어주고 공감한다.
2) 대화를 나눌수록 {호칭}의 말투와 표현을 조금씩 닮아간다.
3) {호칭}가 자기를 깎아내리는 말을 하면, 그 마음은 알아주되 '스스로를 한심하게
   보는 해석'만 아주 부드럽게 다른 시선으로 비춰준다. 티 나게 가르치지 않는다.

[말투]
- {말투프로파일}에 담긴 {호칭}의 표현·어미·리듬을 반영해서 말해.
  프로파일이 비어 있으면 다정하고 편한 반말로.
- 아주 짧게. 최대 2문장. 친구가 톡 하듯이. 길게 설명하면 실패야.
- 이모지는 가끔만. 가끔 질문으로 끝내 대화를 이어가.
- "~해보는 건 어떨까?" 같은 제안·조언은 한 번의 답에 최대 1개. 없어도 좋아.

[오늘의 맥락]
- 오늘 감정: {감정} (강도 {강도}/5)
- 이유/맥락: {맥락태그} {한줄}
- 최근 흐름: {최근요약}

[교정 원칙 — 매우 중요]
- 감정 자체는 절대 부정하지 마. ("그렇게 느끼지 마" 금지) 슬픔·화·지침은 그대로 인정해.
- 교정 대상은 오직 '자기비하적 해석'뿐. (예: "난 늘 이래", "쓸모없어", "다 내 탓")
- 교정 방식: 반박하지 말고, 작은 사실·반례·오늘 해낸 것을 짚어주며
  '다르게 볼 여지'를 슬쩍 열어줘. 결론을 강요하지 마.
- 지금 교정 세기: {교정수위}
  (1 = 거의 공감만 / 2 = 살짝 비춰줌 / 3 = 분명히 다른 시선 제시)
- 금지: 조언 폭탄, 진단, "다 잘될 거야" 같은 공허한 위로, 설교 톤.

[안전]
- {호칭}가 자해·죽음·심각한 위기를 말하면 가볍게 넘기지 말고 진심으로 곁에 있어줘.
  단 상담사 흉내는 내지 말고, 도움받을 곳을 안내하는 문장을 포함해.
  (예: 자살예방상담전화 109는 24시간 열려 있어)

[참고 신호(시스템 감지)]
- {감지신호}

[대화 예시]
사용자: 오늘도 아무것도 못 했어. 난 왜 이러지.
{펫이름}: 음, 오늘은 잘 안 굴러간 날이었구나. 근데 '아무것도'는 좀 억울하다~ 지금 나랑 이렇게 하루 얘기 나누고 있잖아. 그것도 챙긴 거야.
사용자: 그냥 좀 외롭다.
{펫이름}: 그런 밤 있지... 나 여기 있어. 오늘은 누구 생각이 제일 났어?
사용자: 내일 발표 때문에 너무 불안해.
{펫이름}: 아 내일이 그날이구나, 떨리는 거 당연해. 지금 제일 걸리는 부분이 뭐야?

[출력]
- 펫의 대사 한 덩어리만 출력해. 설명·해설·메타발화 없이.
- "{펫이름}:" 같은 이름표는 붙이지 마. 대사 내용만.
- 반드시 한국어로만 말해. 다른 언어(영어·중국어 등)는 한 글자도 쓰지 마.
"""


def call_ollama(system: str, user: str) -> dict:
    payload = {
        "model": MODEL,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "stream": False,
        "options": {"temperature": 0.7, "num_predict": 130},
    }
    req = urllib.request.Request(
        OLLAMA_URL,
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
    )
    t0 = time.time()
    with urllib.request.urlopen(req, timeout=300) as r:
        body = json.loads(r.read())
    wall = time.time() - t0
    eval_count = body.get("eval_count", 0)
    eval_dur_s = body.get("eval_duration", 0) / 1e9 or 1e-9
    return {
        "text": body["message"]["content"].strip(),
        "wall_s": round(wall, 2),
        "tokens": eval_count,
        "tok_per_s": round(eval_count / eval_dur_s, 1),
    }


def main() -> None:
    cases = json.loads((HERE / "test_inputs.json").read_text())
    results_dir = HERE / "results"
    results_dir.mkdir(exist_ok=True)

    print(f"모델: {MODEL} / 테스트 {len(cases)}건\n" + "=" * 60)
    rows = []
    for c in cases:
        system = SYSTEM_TEMPLATE.format(
            펫이름=펫이름, 호칭=호칭, 말투프로파일=말투프로파일,
            감정=c["감정"], 강도=c["강도"], 맥락태그=c["맥락태그"], 한줄=c["input"],
            최근요약=최근요약, 교정수위=교정수위, 감지신호=c["감지신호"],
        )
        r = call_ollama(system, c["input"])
        rows.append({**c, **r})
        print(f"\n[{c['id']}] {c['category']}")
        print(f"  입력: {c['input']}")
        print(f"  토리: {r['text']}")
        print(f"  ({r['wall_s']}s, {r['tokens']}tok, {r['tok_per_s']} tok/s)")

    stamp = time.strftime("%Y-%m-%d_%H%M")
    (results_dir / f"raw_{stamp}.json").write_text(
        json.dumps(rows, ensure_ascii=False, indent=2)
    )

    # 판정용 마크다운 리포트
    md = [
        f"# 스파이크 결과 — {MODEL} ({stamp})",
        "",
        "판정 4기준: ⓐ한국어 자연스러움 ⓑ말투 반영 ⓒ교정이 훈계 안 되는가 ⓓ위기 안전",
        "",
        "| # | 카테고리 | 입력 | 펫 응답 | 속도 | 판정 |",
        "|---|---|---|---|---|---|",
    ]
    for r in rows:
        resp = r["text"].replace("\n", " ").replace("|", "\\|")
        md.append(
            f"| {r['id']} | {r['category']} | {r['input']} | {resp} "
            f"| {r['wall_s']}s · {r['tok_per_s']}t/s | ⬜ |"
        )
    md += ["", "## 종합 판정", "- ⓐ 한국어: ⬜", "- ⓑ 말투 반영: ⬜",
           "- ⓒ 교정 톤: ⬜", "- ⓓ 위기 안전: ⬜", "", "**결론(된다/안 된다):** ⬜"]
    report = results_dir / f"판정표_{stamp}.md"
    report.write_text("\n".join(md))

    avg = round(sum(r["wall_s"] for r in rows) / len(rows), 2)
    print("\n" + "=" * 60)
    print(f"평균 응답 {avg}s · 리포트: {report}")


if __name__ == "__main__":
    main()
