// PT 네이티브 PPTX용 차트·이미지 에셋을 2x 해상도로 추출
// 사용: node pt_assets.js <outdir>
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const JOBS = [
  { html: 's01_표지.html', shots: [{ sel: '.bars svg', name: 'cover-bars' }] },
  { html: 's02_문제.html', shots: [
    { sel: '.grid .chart:nth-of-type(2)', name: 'chart-trend' },
    { sel: '.grid .chart:nth-of-type(3)', name: 'chart-grade' },
  ] },
  { html: 's03_사각지대.html', shots: [{ sel: '.kpi svg', name: 'chart-mini' }] },
  { html: 's05_학생경험.html', shots: [
    { sel: '.phones .ph:nth-child(1) .frame', name: 'phone-1' },
    { sel: '.phones .ph:nth-child(2) .frame', name: 'phone-2' },
    { sel: '.phones .ph:nth-child(3) .frame', name: 'phone-3' },
  ] },
  { html: 's11_시범사업.html', shots: [
    { sel: '.widgets .wg:nth-child(1) svg', name: 'widget-1' },
    { sel: '.widgets .wg:nth-child(2) svg', name: 'widget-2' },
    { sel: '.widgets .wg:nth-child(3) svg', name: 'widget-3' },
  ] },
];

(async () => {
  const outdir = process.argv[2];
  fs.mkdirSync(outdir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  const meta = {};
  for (const job of JOBS) {
    await page.goto('file://' + path.resolve(__dirname, '../../docs/pt', job.html), { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(250);
    for (const s of job.shots) {
      const el = page.locator(s.sel);
      const box = await el.boundingBox();
      await el.screenshot({ path: path.join(outdir, s.name + '.png') });
      meta[s.name] = { w: box.width, h: box.height };
      console.log(s.name, Math.round(box.width) + 'x' + Math.round(box.height));
    }
  }
  fs.writeFileSync(path.join(outdir, 'meta.json'), JSON.stringify(meta, null, 1));
  await browser.close();
})();
