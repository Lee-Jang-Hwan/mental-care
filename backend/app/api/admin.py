"""운영 대시보드 — 회원 관리 + 지표 (베타 운영용).

⚠️ 프라이버시 원칙: 대화·감정·회고 원문은 어떤 경로로도 노출하지 않는다.
표시는 항상 카운트·라벨·날짜뿐. (감정 원문 암호화의 존재 이유)

인증: X-Admin-Key 헤더 == WEMII_ADMIN_KEY 환경변수. 미설정 시 전체 비활성(503).
"""
import os
import sqlite3

from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.responses import HTMLResponse

from app import account
from app.auth.deps import get_db

router = APIRouter(prefix="/admin", tags=["admin"])


def require_admin(x_admin_key: str | None = Header(default=None)) -> None:
    expected = os.environ.get("WEMII_ADMIN_KEY")
    if not expected:
        raise HTTPException(503, "관리 키가 설정되지 않았어요 (.env WEMII_ADMIN_KEY)")
    if x_admin_key != expected:
        raise HTTPException(401, "관리 키가 올바르지 않아요")


@router.get("/api/stats", dependencies=[Depends(require_admin)])
def stats(db: sqlite3.Connection = Depends(get_db)):
    def q(sql: str) -> int:
        return db.execute(sql).fetchone()[0]

    dau = q("SELECT COUNT(DISTINCT user_id) FROM checkins WHERE date(created_at)=date('now','localtime')")
    wau = q("SELECT COUNT(DISTINCT user_id) FROM checkins WHERE created_at>=datetime('now','localtime','-7 days')")
    rows = db.execute(
        """
        SELECT u.id,
          EXISTS(SELECT 1 FROM checkins c WHERE c.user_id=u.id
                 AND date(c.created_at)=date(u.created_at,'+1 day')) AS d1
        FROM users u WHERE date(u.created_at) <= date('now','localtime','-1 day')
        """
    ).fetchall()
    d1 = sum(r["d1"] for r in rows)
    return {
        "users": q("SELECT COUNT(*) FROM users"),
        "dau": dau,
        "wau": wau,
        "d1_retention": f"{d1}/{len(rows)}" if rows else "-",
        "checkins": q("SELECT COUNT(*) FROM checkins"),
        "chats": q("SELECT COUNT(*) FROM messages WHERE role='user'"),
        "missions_done": q("SELECT COUNT(*) FROM missions WHERE status='done'"),
        "tales": q("SELECT COUNT(*) FROM tales"),
        "wellbeing": q("SELECT COUNT(*) FROM wellbeing"),
        "crisis_events": q("SELECT COUNT(*) FROM checkins WHERE route LIKE 'crisis%'")
        + q("SELECT COUNT(*) FROM messages WHERE route LIKE 'crisis%' AND role='user'"),
        # 신호 2층 — 7일 창에서 L2 반복 임계에 걸린 사용자 수 (내부 집계)
        "l2_repeat_users_7d": q(
            "SELECT COUNT(DISTINCT user_id) FROM detection_review"
            " WHERE llm_flag='l2_repeat'"
            " AND created_at>=datetime('now','localtime','-7 days')"
        ),
        "corrections": q("SELECT COUNT(*) FROM checkins WHERE route='correction'")
        + q("SELECT COUNT(*) FROM messages WHERE route='correction' AND role='user'"),
        # 수익화 1단계 — 플러스 사전등록 (지원사업 지표)
        "plus_waitlist": q("SELECT COUNT(*) FROM plus_waitlist"),
        "plus_price_avg": db.execute(
            "SELECT ROUND(AVG(price_pick)) AS a FROM plus_waitlist WHERE price_pick IS NOT NULL"
        ).fetchone()["a"],
    }


@router.get("/api/users", dependencies=[Depends(require_admin)])
def users(db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute(
        """
        SELECT u.id, u.username, u.provider, u.plan, u.pet_name, u.created_at,
          (SELECT COUNT(*) FROM checkins c WHERE c.user_id=u.id) AS checkins,
          (SELECT MAX(created_at) FROM checkins c WHERE c.user_id=u.id) AS last_checkin,
          (SELECT COUNT(*) FROM checkins c WHERE c.user_id=u.id AND route LIKE 'crisis%') AS crisis,
          (SELECT COUNT(*) FROM messages m WHERE m.user_id=u.id AND m.role='user') AS chats
        FROM users u ORDER BY u.id DESC
        """
    ).fetchall()
    return [dict(r) for r in rows]


@router.post("/api/users/{user_id}/plan", dependencies=[Depends(require_admin)])
def set_plan(user_id: int, body: dict, db: sqlite3.Connection = Depends(get_db)):
    plan = body.get("plan")
    if plan not in ("beta", "free", "plus"):
        raise HTTPException(400, "plan은 beta/free/plus 중 하나")
    db.execute("UPDATE users SET plan=? WHERE id=?", (plan, user_id))
    db.commit()
    return {"ok": True}


@router.delete("/api/users/{user_id}", dependencies=[Depends(require_admin)])
def delete_user(user_id: int, db: sqlite3.Connection = Depends(get_db)):
    """회원 탈퇴 처리 — 모든 데이터 완전 삭제 (개인정보 삭제 요청 대응)."""
    if not account.delete_user_completely(db, user_id):
        raise HTTPException(404, "없는 사용자")
    return {"ok": True, "deleted_user_id": user_id}


@router.get("/api/reviews", dependencies=[Depends(require_admin)])
def reviews(db: sqlite3.Connection = Depends(get_db)):
    """감지 계측 리뷰 큐 — 규칙이 놓쳤을 수 있는 미탐 후보(라벨만, 원문 없음).

    ⚠️ 원문은 반환하지 않는다 — llm_flag/rule_route/시각만으로 검토한다.
    """
    pending = db.execute(
        "SELECT id, user_id, ref_kind, ref_id, rule_route, llm_flag, created_at"
        " FROM detection_review WHERE verdict IS NULL ORDER BY id DESC LIMIT 100"
    ).fetchall()
    counts = db.execute(
        "SELECT COALESCE(verdict, 'pending') AS v, COUNT(*) AS c"
        " FROM detection_review GROUP BY COALESCE(verdict, 'pending')"
    ).fetchall()
    return {
        "pending": [dict(r) for r in pending],
        "counts": {r["v"]: r["c"] for r in counts},
    }


@router.post("/api/reviews/{review_id}/verdict", dependencies=[Depends(require_admin)])
def set_verdict(review_id: int, body: dict, db: sqlite3.Connection = Depends(get_db)):
    verdict = body.get("verdict")
    if verdict not in ("miss", "false_positive", "ok"):
        raise HTTPException(400, "verdict은 miss/false_positive/ok 중 하나")
    cur = db.execute(
        "UPDATE detection_review SET verdict=? WHERE id=?", (verdict, review_id)
    )
    db.commit()
    if cur.rowcount == 0:
        raise HTTPException(404, "없는 리뷰 항목")
    return {"ok": True}


@router.get("/api/feedback", dependencies=[Depends(require_admin)])
def feedback_list(db: sqlite3.Connection = Depends(get_db)):
    """인앱 피드백 — 사용자가 운영자에게 보낸 의견이라 원문 열람이 목적 (예외 채널)."""
    from app.crypto import vault

    rows = db.execute(
        "SELECT f.id, f.user_id, u.username, f.text_enc, f.app_version, f.created_at"
        " FROM feedbacks f JOIN users u ON u.id = f.user_id"
        " ORDER BY f.id DESC LIMIT 200"
    ).fetchall()
    return [
        {
            "id": r["id"],
            "user_id": r["user_id"],
            "username": r["username"],
            "text": vault.decrypt(r["text_enc"]),
            "app_version": r["app_version"],
            "created_at": r["created_at"],
        }
        for r in rows
    ]


_PAGE = """<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>위미 운영</title><style>
body{font-family:-apple-system,sans-serif;background:#FAF6EE;color:#4A4238;margin:0;padding:24px;max-width:1100px;margin:auto}
h1{font-size:20px} h2{font-size:15px;margin:24px 0 8px}
.cards{display:flex;flex-wrap:wrap;gap:10px}
.card{background:#fff;border:1px solid #EFE6D2;border-radius:12px;padding:12px 16px;min-width:110px}
.card b{display:block;font-size:22px}.card span{font-size:12px;color:#8a7a5c}
table{width:100%;border-collapse:collapse;background:#fff;border-radius:12px;overflow:hidden;font-size:13px}
th,td{padding:8px 10px;border-bottom:1px solid #F2ECDD;text-align:left}
th{background:#F7F0DF;font-size:12px}
button{border:0;border-radius:8px;padding:5px 10px;cursor:pointer;font-size:12px}
.del{background:#FBEAE5;color:#A84A3E}.plan{background:#EAF3E6;color:#4E7C3A;margin-right:4px}
.note{font-size:12px;color:#8a7a5c}
</style></head><body>
<h1>🌲 위미 운영 대시보드</h1>
<p class="note">⚠️ 대화·감정 원문은 표시되지 않습니다 (암호화 · 건수만). 이 페이지는 관리 키가 있어야 동작합니다.</p>
<div id="stats" class="cards"></div>
<h2>감지 리뷰 큐 <span id="rcount" class="note"></span></h2>
<p class="note">규칙이 놓쳤을 수 있는 미탐 후보 (LLM 재판정). 원문은 안 보이고 라벨만 — 검토해 태깅하면 사전 개선에 쓰입니다.</p>
<table id="reviews"><thead><tr>
<th>ID</th><th>대상</th><th>규칙</th><th>LLM 판정</th><th>시각</th><th>판정</th>
</tr></thead><tbody></tbody></table>
<h2>인앱 피드백 <span id="fcount" class="note"></span></h2>
<p class="note">사용자가 '의견 보내기'로 직접 보낸 내용 — 이 채널만 원문이 보입니다.</p>
<table id="feedback"><thead><tr>
<th>ID</th><th>보낸 사람</th><th>내용</th><th>버전</th><th>시각</th>
</tr></thead><tbody></tbody></table>
<h2>회원 (<span id="ucount">-</span>)</h2>
<table id="users"><thead><tr>
<th>ID</th><th>아이디</th><th>가입경로</th><th>펫</th><th>플랜</th><th>가입일</th><th>체크인</th><th>대화</th><th>위기</th><th>마지막 활동</th><th>관리</th>
</tr></thead><tbody></tbody></table>
<script>
const key = localStorage.getItem("wemii_admin_key") || prompt("관리 키 (WEMII_ADMIN_KEY)");
localStorage.setItem("wemii_admin_key", key);
const H = {"X-Admin-Key": key};
const fmt = (s) => s ? s.slice(2, 16).replace("T", " ") : "-";
async function load() {
  const st = await (await fetch("/admin/api/stats", {headers: H})).json();
  if (st.detail) { alert(st.detail); localStorage.removeItem("wemii_admin_key"); return; }
  const items = [["가입자", st.users], ["DAU", st.dau], ["WAU", st.wau], ["D1", st.d1_retention],
    ["체크인", st.checkins], ["대화", st.chats], ["미션완료", st.missions_done], ["동화", st.tales],
    ["웰빙응답", st.wellbeing], ["위기(건)", st.crisis_events], ["교정(건)", st.corrections],
    ["✨플러스 사전등록", st.plus_waitlist + (st.plus_price_avg ? ` (평균 ₩${st.plus_price_avg})` : "")]];
  document.getElementById("stats").innerHTML =
    items.map(([k, v]) => `<div class="card"><b>${v}</b><span>${k}</span></div>`).join("");
  const us = await (await fetch("/admin/api/users", {headers: H})).json();
  document.getElementById("ucount").textContent = us.length;
  document.querySelector("#users tbody").innerHTML = us.map(u => `<tr>
    <td>${u.id}</td><td>${u.username}</td><td>${u.provider}</td><td>${u.pet_name ?? "-"}</td>
    <td>${u.plan}</td><td>${fmt(u.created_at)}</td><td>${u.checkins}</td><td>${u.chats}</td>
    <td>${u.crisis > 0 ? "⚠️ " + u.crisis : 0}</td><td>${fmt(u.last_checkin)}</td>
    <td><button class="plan" onclick="setPlan(${u.id})">플랜</button>
        <button class="del" onclick="del(${u.id}, '${u.username}')">삭제</button></td>
  </tr>`).join("");
  const fb = await (await fetch("/admin/api/feedback", {headers: H})).json();
  document.getElementById("fcount").textContent = `(${fb.length}건)`;
  const esc = (x) => String(x ?? "").replace(/[&<>"]/g, (ch) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]));
  document.querySelector("#feedback tbody").innerHTML = fb.map(f => `<tr>
    <td>${f.id}</td><td>${esc(f.username)} (u${f.user_id})</td>
    <td style="white-space:pre-wrap">${esc(f.text)}</td><td>${esc(f.app_version) || "-"}</td><td>${fmt(f.created_at)}</td>
  </tr>`).join("") || `<tr><td colspan="5" class="note">아직 받은 의견이 없어요</td></tr>`;
  const rv = await (await fetch("/admin/api/reviews", {headers: H})).json();
  const c = rv.counts || {};
  document.getElementById("rcount").textContent =
    `(대기 ${c.pending ?? 0} · 미탐 ${c.miss ?? 0} · 오탐 ${c.false_positive ?? 0} · ok ${c.ok ?? 0})`;
  const FLAG = {crisis: "🚨 위기", self_criticism: "💧 자기비하", none: "없음"};
  document.querySelector("#reviews tbody").innerHTML = (rv.pending || []).map(r => `<tr>
    <td>${r.id}</td><td>${r.ref_kind} #${r.ref_id ?? "-"} (u${r.user_id})</td>
    <td>${r.rule_route}</td><td>${FLAG[r.llm_flag] ?? r.llm_flag}</td><td>${fmt(r.created_at)}</td>
    <td><button class="plan" onclick="verdict(${r.id},'miss')">미탐</button>
        <button class="del" onclick="verdict(${r.id},'false_positive')">오탐</button>
        <button onclick="verdict(${r.id},'ok')">ok</button></td>
  </tr>`).join("") || `<tr><td colspan="6" class="note">대기 중인 항목이 없어요</td></tr>`;
}
async function verdict(id, v) {
  await fetch(`/admin/api/reviews/${id}/verdict`, {method: "POST", headers: {...H, "Content-Type": "application/json"}, body: JSON.stringify({verdict: v})});
  load();
}
async function setPlan(id) {
  const p = prompt("플랜 (beta / free / plus)");
  if (!p) return;
  await fetch(`/admin/api/users/${id}/plan`, {method: "POST", headers: {...H, "Content-Type": "application/json"}, body: JSON.stringify({plan: p})});
  load();
}
async function del(id, name) {
  if (!confirm(`'${name}' 계정과 모든 데이터를 완전히 삭제할까요? 되돌릴 수 없습니다.`)) return;
  if (prompt("확인을 위해 아이디를 그대로 입력하세요") !== name) return alert("불일치 — 취소됨");
  await fetch(`/admin/api/users/${id}`, {method: "DELETE", headers: H});
  load();
}
load();
</script></body></html>"""


@router.get("", response_class=HTMLResponse, include_in_schema=False)
def dashboard():
    return _PAGE
