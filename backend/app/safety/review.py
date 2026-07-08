"""감지 계측 (해자 B) — 규칙 감지의 미탐 후보를 리뷰 큐에 적립.

원리: 규칙(classify)이 아무 신호도 못 잡은 턴(route=normal·자기비하 없음·위기 0)에
LLM shadow 재판정을 돌려, LLM이 위험을 봤다면 '미탐 후보'로 기록한다.
사람이 나중에 검토·태깅 → 사전 개선의 원료(데이터 플라이휠).

⚠️ 안전 불변식:
- 로그 전용. 실제 위기 라우팅/응답은 이 모듈로 절대 바뀌지 않는다(결정론 유지).
- LLM은 위험을 '올리는' 후보로만 쓴다 — 규칙이 잡은 걸 내리지 않는다.
- 저장은 라벨·판정뿐, 원문 텍스트는 넣지 않는다(프라이버시).
- 응답 후 백그라운드 실행 → 사용자 지연 0.
"""
import sqlite3

from app.db.database import get_conn
from app.llm import ollama_client


async def shadow_review(
    user_id: int,
    ref_kind: str,
    ref_id: int | None,
    rule_route: str,
    self_criticism: bool,
    crisis_level: int,
    text: str,
) -> None:
    """규칙이 clean일 때만 shadow 재판정 → 미탐 후보면 detection_review에 기록.

    자체 DB 커넥션 사용(요청 커넥션 수명에 안 기댐). 어떤 예외도 삼킨다
    (계측이 사용자 경험·데이터 정합성을 절대 해치지 않게).
    """
    try:
        # 규칙이 이미 뭔가 잡았으면 미탐 아님 — shadow 불필요(비용·안전 모두).
        if rule_route != "normal" or self_criticism or crisis_level > 0:
            return
        if not text or not text.strip():
            return

        flag = await ollama_client.shadow_classify(text)
        if flag == "none":
            return  # 규칙·LLM 둘 다 clean — 기록할 것 없음

        conn = get_conn()
        try:
            conn.execute(
                "INSERT INTO detection_review"
                " (user_id, ref_kind, ref_id, rule_route, llm_flag, verdict)"
                " VALUES (?, ?, ?, 'normal', ?, NULL)",
                (user_id, ref_kind, ref_id, flag),
            )
            conn.commit()
        finally:
            conn.close()
    except (sqlite3.Error, Exception):
        return  # 계측 실패는 조용히 — 본 기능에 영향 금지
