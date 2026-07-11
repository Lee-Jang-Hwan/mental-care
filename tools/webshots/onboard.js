/** 온보딩 슬라이드 캡처 — consent_required 계정으로 3단계 진행. */
const { chromium } = require("playwright");
const fs = require("fs");
const OUT = process.argv[2] || "/tmp/onboard-shots";
const shot = async (p, n) => { await p.waitForTimeout(1000); await p.screenshot({ path: `${OUT}/${n}.png` }); console.log("📸", n); };
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.goto("http://localhost:8081", { waitUntil: "networkidle", timeout: 120000 });
  await shot(p, "00-auth-social");
  await p.getByText("개발자 로그인", { exact: true }).click();
  await p.getByPlaceholder("아이디 (이메일)").fill("onboard-preview@wemii.kr");
  await p.getByPlaceholder("비밀번호 (8자 이상)").fill("Onboard!2026");
  await p.getByText("로그인", { exact: true }).click();
  await p.waitForTimeout(3500);
  await shot(p, "01-slide-consent");
  await p.getByText("모두 동의해요").click();
  await p.waitForTimeout(300);
  await p.getByText("동의하고 계속").click();
  await p.waitForTimeout(1500);
  await shot(p, "02-slide-nickname");
  await p.getByPlaceholder("닉네임 (예: 지훈)").fill("미리보기");
  await p.getByText("이렇게 불러줘").click();
  await p.waitForTimeout(800);
  await shot(p, "03-slide-pet");
  b.close();
})();
