// PT HTML 슬라이드 → PPTX 변환용 요소 추출
// 텍스트 블록(런 단위 스타일)·배경/테두리 도형·svg/img 이미지의 좌표를 JSON으로 덤프.
// 사용: node pt_extract.js <outdir> <slide.html>...
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

(async () => {
  const [outdir, ...files] = process.argv.slice(2);
  fs.mkdirSync(path.join(outdir, 'img'), { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

  for (const f of files) {
    const name = path.basename(f).replace(/\.html$/, '');
    await page.goto('file://' + path.resolve(f), { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(250);

    const items = await page.evaluate(() => {
      const out = [];
      let imgSeq = 0;
      const px = v => parseFloat(v) || 0;

      function parseColor(c) {
        const m = c && c.match(/rgba?\(([^)]+)\)/);
        if (!m) return null;
        const p = m[1].split(',').map(s => parseFloat(s));
        const a = p.length === 4 ? p[3] : 1;
        if (a === 0) return null;
        return { hex: '#' + p.slice(0, 3).map(n => Math.round(n).toString(16).padStart(2, '0')).join(''), a };
      }
      const bbox = el => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      };

      // 리프 블록 = 모든 자손이 인라인(또는 BR) → 하나의 텍스트 상자로
      function isLeaf(el) {
        for (const d of el.querySelectorAll('*')) {
          if (d.tagName.toLowerCase() === 'svg' || d.tagName === 'IMG' || d.ownerSVGElement) return false;
          const disp = getComputedStyle(d).display;
          if (d.tagName !== 'BR' && !disp.startsWith('inline')) return false;
        }
        return true;
      }

      // 인라인 런 수집. bg 있는 인라인 요소(칩 등)는 독립 아이템으로 분리.
      function collectRuns(el, runs) {
        const cs = getComputedStyle(el);
        for (const node of el.childNodes) {
          if (node.nodeType === Node.TEXT_NODE) {
            const t = node.textContent.replace(/\s+/g, ' ');
            if (t.trim()) runs.push({
              text: t, size: px(cs.fontSize), bold: px(cs.fontWeight) >= 600,
              color: (parseColor(cs.color) || { hex: '#000000' }).hex,
              italic: cs.fontStyle === 'italic', sup: false,
            });
          } else if (node.nodeType === Node.ELEMENT_NODE) {
            if (node.tagName === 'BR') { runs.push({ br: true }); continue; }
            const ncs = getComputedStyle(node);
            const nbg = parseColor(ncs.backgroundColor);
            if (nbg && node.textContent.trim()) { emitBox(node); continue; } // 칩 분리
            if (!node.textContent.trim() && nbg) { // 범례 색상 스와치
              runs.push({ text: '▬', size: px(cs.fontSize), bold: false, color: nbg.hex, italic: false, sup: false });
              continue;
            }
            if (px(ncs.marginLeft) >= 3) runs.push({ text: ' ', size: px(cs.fontSize), bold: false, color: '#000000', italic: false, sup: false });
            const child = [];
            collectRuns(node, child);
            const sup = node.tagName === 'SUP' || ncs.verticalAlign === 'super';
            for (const r of child) { if (sup && !r.br) r.sup = true; runs.push(r); }
          }
        }
      }

      function textAlign(cs, el) {
        if (cs.textAlign === 'center') return 'center';
        if (cs.textAlign === 'right' || cs.textAlign === 'end') return 'right';
        if (cs.display === 'flex' && cs.justifyContent === 'center') return 'center';
        return 'left';
      }
      const vAlign = cs => (cs.display === 'flex' && cs.alignItems === 'center') ? 'middle' : 'top';

      // 컨테이너 직속의 맨 텍스트 노드(블록 형제 사이에 낀 텍스트)도 텍스트 상자로
      function emitTextNode(node, cs) {
        const t = node.textContent.replace(/\s+/g, ' ').trim();
        if (!t) return;
        const range = document.createRange();
        range.selectNodeContents(node);
        const r = range.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return;
        const lineH = px(cs.lineHeight) || px(cs.fontSize) * 1.5;
        out.push({ type: 'box', x: r.x, y: r.y, w: r.width, h: r.height, radius: 0, fill: null, line: null,
          runs: [{ text: t, size: px(cs.fontSize), bold: px(cs.fontWeight) >= 600,
            color: (parseColor(cs.color) || { hex: '#000000' }).hex, italic: cs.fontStyle === 'italic', sup: false }],
          align: 'left', lineH: px(cs.lineHeight) || null, pad: [0, 0, 0, 0],
          noWrap: r.height <= lineH + 8, valign: 'top' });
      }

      // 도형(+내부 텍스트) 아이템 방출
      function emitBox(el) {
        const cs = getComputedStyle(el);
        const b = bbox(el);
        if (b.w < 1 || b.h < 1) return;
        const bg = parseColor(cs.backgroundColor);
        const sides = ['Top', 'Right', 'Bottom', 'Left'].map(s => ({
          w: px(cs['border' + s + 'Width']),
          c: cs['border' + s + 'Style'] !== 'none' ? parseColor(cs['border' + s + 'Color']) : null,
        }));
        const on = sides.filter(s => s.w > 0 && s.c);
        const uniform = on.length === 4 && on.every(s => s.w === on[0].w && s.c.hex === on[0].c.hex);
        const radius = px(cs.borderTopLeftRadius);
        const runs = [];
        if (isLeaf(el) && el.textContent.trim()) collectRuns(el, runs);
        const padT = px(cs.paddingTop), padB = px(cs.paddingBottom);
        const lines = runs.filter(r => r.br).length + 1;
        const lineH = px(cs.lineHeight) || px(cs.fontSize) * 1.5;
        const noWrap = runs.length > 0 && (b.h - padT - padB) <= lines * lineH + 8;
        const item = {
          type: 'box', ...b, radius: Math.min(radius, b.h / 2),
          fill: bg ? bg.hex : null,
          line: uniform ? { w: on[0].w, color: on[0].c.hex } : null,
          runs, align: textAlign(cs, el), lineH: px(cs.lineHeight) || null,
          pad: [padT, px(cs.paddingRight), padB, px(cs.paddingLeft)],
          valign: vAlign(cs), noWrap,
        };
        out.push(item);
        if (!uniform) { // 한쪽 테두리(액센트 바·구분선)는 얇은 사각형으로
          const names = ['Top', 'Right', 'Bottom', 'Left'];
          sides.forEach((s, i) => {
            if (!(s.w > 0 && s.c)) return;
            const r = { Top: { x: b.x, y: b.y, w: b.w, h: s.w }, Bottom: { x: b.x, y: b.y + b.h - s.w, w: b.w, h: s.w },
              Left: { x: b.x, y: b.y, w: s.w, h: b.h }, Right: { x: b.x + b.w - s.w, y: b.y, w: s.w, h: b.h } }[names[i]];
            out.push({ type: 'box', ...r, radius: 0, fill: s.c.hex, line: null, runs: [], pad: [0, 0, 0, 0], align: 'left', lineH: null });
          });
        }
      }

      function walk(el) {
        if (el.tagName === 'svg' || el.tagName === 'IMG') {
          const b = bbox(el);
          if (b.w >= 1 && b.h >= 1) out.push({ type: 'image', ...b, id: 'i' + (imgSeq++) });
          return;
        }
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        const bg = parseColor(cs.backgroundColor);
        const hasBorder = ['Top', 'Right', 'Bottom', 'Left'].some(s =>
          px(cs['border' + s + 'Width']) > 0 && cs['border' + s + 'Style'] !== 'none' && parseColor(cs['border' + s + 'Color']));
        const leaf = isLeaf(el);

        // ::before 장식 바(추진 일정 타임라인 등)
        const pcs = getComputedStyle(el, '::before');
        if (pcs.content === '""' && parseColor(pcs.backgroundColor) && pcs.position === 'absolute') {
          const b = bbox(el);
          const top = px(pcs.top), left = px(pcs.left), right = px(pcs.right), h = px(pcs.height);
          out.push({ type: 'box', x: b.x + left, y: b.y + top, w: b.w - left - right, h: h || 1,
            radius: 0, fill: parseColor(pcs.backgroundColor).hex, line: null, runs: [], pad: [0, 0, 0, 0], align: 'left', lineH: null });
        }

        if (bg || hasBorder) { emitBox(el); if (leaf) return; }
        else if (leaf) {
          if (el.textContent.trim()) {
            const runs = [];
            collectRuns(el, runs);
            const b = bbox(el);
            // 브라우저에서 소프트랩 없이 렌더된 상자는 PPT 자동 줄바꿈을 끈다
            // (폰트 치환 시 재줄바꿈으로 레이아웃 깨지는 것 방지)
            const lines = runs.filter(r => r.br).length + 1;
            const lineH = px(cs.lineHeight) || px(cs.fontSize) * 1.5;
            const noWrap = b.h <= lines * lineH + 8;
            out.push({ type: 'box', ...b, radius: 0, fill: null, line: null, runs,
              align: textAlign(cs, el), lineH: px(cs.lineHeight) || null, pad: [0, 0, 0, 0], noWrap,
              valign: vAlign(cs) });
          }
          return;
        }
        for (const node of el.childNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) walk(node);
          else if (node.nodeType === Node.TEXT_NODE) emitTextNode(node, cs);
        }
      }

      walk(document.querySelector('.slide'));
      return out;
    });

    // svg/img 요소 스크린샷 (DOM 순서와 동일한 순번)
    const handles = await page.$$('.slide svg, .slide img');
    let seq = 0;
    for (const it of items) {
      if (it.type !== 'image') continue;
      const file = path.join(outdir, 'img', `${name}-${it.id}.png`);
      await page.screenshot({ path: file, clip: { x: it.x, y: it.y, width: it.w, height: it.h } });
      it.file = file;
      seq++;
    }
    if (seq !== handles.length) console.warn(`${name}: image count mismatch dom=${handles.length} shot=${seq}`);

    fs.writeFileSync(path.join(outdir, name + '.json'), JSON.stringify(items, null, 1));
    console.log(name, items.length, 'items');
  }
  await browser.close();
})();
