// PT용 홈(펫·숲) 화면 캡처 — shoot.js 로그인 플로 재사용, 2x 해상도
const { chromium } = require('playwright');
const fs = require('fs');

const OUT = process.argv[2] || '/tmp/pt-assets';
const APP = 'http://localhost:8081';
const USER = 'design-preview@wemii.kr';
const PASS = 'Design!2026';
const W = 390, H = 844;

const closeByText = async (page, text) => {
  try {
    await page.getByText(text, { exact: true }).first().click({ timeout: 3000 });
  } catch {}
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
  await page.goto(APP, { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForTimeout(1500);
  await page.getByText('개발자 로그인', { exact: true }).click();
  await page.waitForTimeout(500);
  await page.getByPlaceholder('아이디 (이메일)').fill(USER);
  await page.getByPlaceholder('비밀번호 (8자 이상)').fill(PASS);
  await page.getByText('로그인', { exact: true }).click();
  await page.waitForTimeout(5000);
  await closeByText(page, '안녕, 반가워!');
  await closeByText(page, '조금 있다가');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/phone-home.png` });
  console.log('captured phone-home');
  await browser.close();
})();
