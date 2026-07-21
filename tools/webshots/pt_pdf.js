// 교육감 PT 슬라이드(HTML 1280x720) → 장별 PDF 렌더 (병합은 pypdf로)
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const files = process.argv.slice(2);
  if (!files.length) { console.error('usage: node pt_pdf.js <slide.html>...'); process.exit(1); }
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  for (const f of files) {
    await page.goto('file://' + path.resolve(f), { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    const out = f.replace(/\.html$/, '.pdf');
    await page.pdf({ path: out, width: '1280px', height: '720px', printBackground: true, pageRanges: '1' });
    console.log('rendered', out);
  }
  await browser.close();
})();
