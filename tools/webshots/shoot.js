/**
 * 웹 프리뷰 스크린샷 하네스 — expo start --web(localhost:8081)에 로그인해
 * 주요 화면을 폰 비율로 캡처. 디자인 반복 루프의 눈.
 *
 * 사용: node shoot.js [outdir]   (기본 /tmp/wemii-shots)
 * 전제: Metro 실행 중 + 백엔드 실행 중 + design-preview@wemii.kr 계정 존재.
 */
const { chromium } = require("playwright");
const fs = require("fs");

const OUT = process.argv[2] || "/tmp/wemii-shots";
const APP = "http://localhost:8081";
const USER = "design-preview@wemii.kr";
const PASS = "Design!2026";

const shot = async (page, name) => {
  await page.waitForTimeout(1200); // 애니메이션 정착
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log("📸", name);
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on("pageerror", (e) => console.log("⚠️ pageerror:", e.message.slice(0, 120)));

  await page.goto(APP, { waitUntil: "networkidle", timeout: 120000 });
  await shot(page, "01-auth");

  // 로그인 (SecureStore가 웹에 없어 세션 내 인메모리 토큰 — 같은 페이지에서 계속)
  await page.getByPlaceholder("아이디 (이메일)").fill(USER);
  await page.getByPlaceholder("비밀번호 (8자 이상)").fill(PASS);
  await page.getByText("로그인", { exact: true }).click();
  await page.waitForTimeout(4000); // 홈 로딩 (pet/forest fetch)
  await shot(page, "02-home");

  browser.close();
})();
