/**
 * 웹 프리뷰 스크린샷 하네스 — expo start --web(localhost:8081)에 로그인해
 * 주요 화면·오버레이를 폰 비율로 캡처. 디자인 반복 루프의 눈.
 *
 * 사용: node shoot.js [outdir]   (기본 /tmp/wemii-shots)
 * 전제: Metro 실행 중 + 백엔드 실행 중 + design-preview@wemii.kr 계정 존재.
 * 세계 오브젝트는 % 좌표 클릭 (HomeScreen 스타일과 동기 — 위치 바꾸면 여기도).
 */
const { chromium } = require("playwright");
const fs = require("fs");

const OUT = process.argv[2] || "/tmp/wemii-shots";
const APP = "http://localhost:8081";
const USER = "design-preview@wemii.kr";
const PASS = "Design!2026";
const W = 390, H = 844;

// 세계 오브젝트 대략 중심 좌표 (HomeScreen 스타일 % 기준)
const SPOT = {
  sun:   { x: 14 + 34, y: H * 0.05 + 34 },        // celestialWrap top5% left14
  nest:  { x: W * 0.05 + 26, y: H * 0.31 + 22 },  // nestWrap top31% left5%
  acorn: { x: W * 0.96 - 26, y: H * 0.26 + 26 },  // acornWrap top26% right4%
  house: { x: W - 14 - 71, y: H * 0.73 - 50 },    // houseWrap right14 bottom27% (size142)
};

const shot = async (page, name, settle = 1200) => {
  await page.waitForTimeout(settle);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log("📸", name);
};

const closeByText = async (page, text) => {
  try {
    await page.getByText(text, { exact: true }).first().click({ timeout: 3000 });
  } catch {}
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on("pageerror", (e) => console.log("⚠️", e.message.slice(0, 100)));

  await page.goto(APP, { waitUntil: "networkidle", timeout: 120000 });
  await shot(page, "01-auth");

  // 로그인 — P1부터 소셜 온리, __DEV__ 개발자 로그인 경유
  await page.getByText("개발자 로그인", { exact: true }).click();
  await page.waitForTimeout(500);
  await page.getByPlaceholder("아이디 (이메일)").fill(USER);
  await page.getByPlaceholder("비밀번호 (8자 이상)").fill(PASS);
  await page.getByText("로그인", { exact: true }).click();
  await page.waitForTimeout(4500);

  // 성장 축하·하루 안부 모달이 떠 있으면 닫기
  await closeByText(page, "안녕, 반가워!");
  await closeByText(page, "조금 있다가");
  await page.waitForTimeout(800);
  await shot(page, "02-home");

  // 숲 상점 (도토리)
  await page.mouse.click(SPOT.acorn.x, SPOT.acorn.y);
  await shot(page, "03-shop");
  await closeByText(page, "닫기");
  await page.waitForTimeout(600);

  // 채팅 (둥지)
  await page.mouse.click(SPOT.nest.x, SPOT.nest.y);
  await shot(page, "04-chat", 2000);
  await closeByText(page, "✕");
  await page.waitForTimeout(600);

  // 설정 (집)
  await page.mouse.click(SPOT.house.x, SPOT.house.y);
  await shot(page, "05-settings", 1800);
  await closeByText(page, "✕");
  await page.waitForTimeout(600);

  // 체크인 (해/달)
  await page.mouse.click(SPOT.sun.x, SPOT.sun.y);
  await shot(page, "06-checkin", 1800);
  await closeByText(page, "‹ 홈");

  browser.close();
})();
