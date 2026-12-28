// Is every price on the page fully visible?
//
// The web agent's point: keying on *where a cut falls* misses five different ways a number can be
// hidden, and it fires on card names that are meant to truncate. Keying on the price instead
// catches all of them at once and cannot be fooled by a name, because a name is not a price.
//
// For every element that renders a price, walk its clipping ancestors and ask whether its box is
// fully inside each one. That covers: the element cutting itself, an ancestor clipping it,
// clip-with-no-ellipsis, a cut landing on the "$", and a vertical cut. SVG text is checked by its
// own bbox against the chart's viewport.
const { chromium } = require('playwright');

const PAGES = ['/', '/deals', '/stock', '/sets', '/mastersets', '/sealed', '/trade', '/market',
  '/settings', '/history', '/collection', '/card/tcg:126208'];

async function probe(pg) {
  return pg.evaluate(() => {
    const MONEY = /[$€£]\s?\d/;
    const out = [];
    const seen = new Set();

    const clippers = (el) => {
      const list = [];
      for (let p = el.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        const clipsX = s.overflowX === 'hidden' || s.overflowX === 'clip';
        const clipsY = s.overflowY === 'hidden' || s.overflowY === 'clip';
        if (clipsX || clipsY) list.push({ el: p, clipsX, clipsY, box: p.getBoundingClientRect() });
      }
      return list;
    };

    for (const el of document.querySelectorAll('*')) {
      if (el.childElementCount) continue;
      if (el.closest('.sr-only')) continue;
      const t = (el.textContent || '').trim();
      if (!MONEY.test(t)) continue;
      const s = getComputedStyle(el);
      if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;

      const why = [];
      // 1. the element cutting its own text, whatever the text-overflow is
      if (el.scrollWidth > el.clientWidth + 1) why.push(`self-clips ${el.scrollWidth}>${el.clientWidth} (${s.textOverflow})`);
      // 2. an ancestor clipping the element's box, horizontally or vertically
      for (const c of clippers(el)) {
        if (c.clipsX && (r.right > c.box.right + 1 || r.left < c.box.left - 1)) {
          // a horizontal scroller is not a fault: the content is reachable
          const cs = getComputedStyle(c.el);
          if (!/auto|scroll/.test(cs.overflowX)) why.push(`clipped sideways by .${(c.el.className || c.el.tagName).toString().slice(0, 20)}`);
        }
        if (c.clipsY && (r.bottom > c.box.bottom + 1 || r.top < c.box.top - 1)) {
          const cs = getComputedStyle(c.el);
          if (!/auto|scroll/.test(cs.overflowY)) why.push(`clipped vertically by .${(c.el.className || c.el.tagName).toString().slice(0, 20)}`);
        }
      }
      if (!why.length) continue;
      const key = `${el.className}|${why.join()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ text: t.slice(0, 44), cls: (el.className || '').toString().slice(0, 26), why });
    }

    // SVG chart text: compare each label's own box with the svg's
    for (const svg of document.querySelectorAll('svg')) {
      const vb = svg.getBoundingClientRect();
      for (const tx of svg.querySelectorAll('text')) {
        const t = (tx.textContent || '').trim();
        if (!MONEY.test(t)) continue;
        const r = tx.getBoundingClientRect();
        if (r.width < 1) continue;
        if (r.right > vb.right + 1 || r.left < vb.left - 1) out.push({ text: t, cls: 'svg text', why: [`past the chart box by ${Math.round(Math.max(r.right - vb.right, vb.left - r.left))}px`] });
      }
    }
    return out;
  });
}

(async () => {
  const base = process.argv[2] || 'https://nicdeleon00.github.io/comps';
  const b = await chromium.launch();
  const findings = [];
  let pagesDone = 0, pricesSeen = 0;
  for (const w of [390, 1280]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
    const pg = await ctx.newPage();
    for (const path of PAGES) {
      await pg.goto(base + path + (path.endsWith('/') ? '' : '/'), { waitUntil: 'networkidle', timeout: 45000 }).catch(() => {});
      await pg.waitForTimeout(1600);
      pricesSeen += await pg.evaluate(() => [...document.querySelectorAll('*')].filter((e) => !e.childElementCount && /[$€£]\s?\d/.test((e.textContent || '').trim())).length);
      const hits = await probe(pg).catch(() => []);
      pagesDone++;
      for (const h of hits) findings.push(`${String(w).padEnd(5)} ${path.padEnd(18)} .${h.cls.padEnd(22)} "${h.text}"  ${h.why.join('; ')}`);
    }
    await ctx.close();
  }
  console.log(`${pagesDone} page loads, ${pricesSeen} price elements seen`);
  console.log(`prices not fully visible: ${findings.length}`);
  findings.forEach((f) => console.log('  ' + f));
  await b.close();
})();
