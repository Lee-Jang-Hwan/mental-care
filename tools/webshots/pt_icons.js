// icons.html의 각 svg[id]를 3x PNG로 렌더 (PPT용 아이콘)
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

(async () => {
  const outdir = process.argv[2] || '/tmp/pt-assets';
  fs.mkdirSync(outdir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 3 });
  await page.goto('file://' + path.resolve(__dirname, 'icons.html'));
  await page.waitForTimeout(200);
  const ids = await page.$$eval('svg[id]', els => els.map(e => e.id));
  for (const id of ids) {
    await page.locator(`#${id}`).screenshot({ path: `${outdir}/${id}.png`, omitBackground: true });
    console.log(id);
  }
  await browser.close();
})();
