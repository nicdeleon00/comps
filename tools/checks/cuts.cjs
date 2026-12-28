// Looks for numbers that are cut, in the ways a "cut inside a run of digits" test does not see.
// Each class is reported separately so a hit can be judged rather than counted.
//
//   A  clip with no ellipsis   overflow:hidden + text-overflow:clip. No "…" to key on, and what
//                              is left can be a whole, plausible, wrong number ("$1,250" -> "$1,2").
//   B  cut before a digit      "$841.75" -> "$…". The cut lands on the "$", not inside digits.
//   C  clipped by an ancestor  the element's own scrollWidth fits; a clipping ancestor cuts its box.
//   D  cut vertically          overflow hidden or -webkit-line-clamp on a line holding a number.
//   E  SVG text past its box   chart axis labels; scrollWidth does not apply to SVG text.
const { chromium } = require('playwright');

const PAGES = ['/', '/deals', '/stock', '/sets', '/mastersets', '/sealed', '/together', '/trade',
  '/market', '/settings', '/history', '/binders', '/graded', '/sales', '/watchlist',
  '/card/tcg:126208', '/set/sv3pt5'];

const DIGITS = /\d/;

async function probe(pg) {
  return pg.evaluate(() => {
    const out = { A: [], B: [], C: [], D: [], E: [] };
    const txt = (e) => (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 70);
    const hasNum = (s) => /\d/.test(s);
    const scrolls = (e) => {
      for (let p = e.parentElement; p; p = p.parentElement) {
        const o = getComputedStyle(p);
        if (/auto|scroll/.test(o.overflowX) && p.scrollWidth > p.clientWidth + 1) return true;
      }
      return false;
    };
    const sr = (e) => e.closest('.sr-only') || e.classList.contains('sr-only');

    for (const e of document.querySelectorAll('body *')) {
      if (sr(e) || e.children.length > 3) continue;
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const t = txt(e);
      if (!t || !hasNum(t)) continue;
      const clipX = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
      const over = e.scrollWidth > e.clientWidth + 1;

      // A: it is cut and nothing says so.
      if (clipX && over && cs.textOverflow !== 'ellipsis' && !scrolls(e) && e.children.length === 0)
        out.A.push({ sel: e.className || e.tagName, text: t, want: e.scrollWidth, got: e.clientWidth });

      // B: ellipsis, and the visible part stops before any digit of a number it contains.
      if (cs.textOverflow === 'ellipsis' && over && !scrolls(e)) {
        const r = document.createRange();
        const n = [...e.childNodes].find((x) => x.nodeType === 3 && /\d/.test(x.data));
        if (n) {
          // Where does the box end, in characters?
          let cut = n.data.length;
          for (let i = 0; i <= n.data.length; i++) {
            r.setStart(n, 0); r.setEnd(n, i);
            if (r.getBoundingClientRect().width > e.clientWidth) { cut = Math.max(0, i - 1); break; }
          }
          const shown = n.data.slice(0, cut);
          const hidden = n.data.slice(cut);
          // A currency or number symbol survived but its digits did not.
          if (/[$€£]\s*\d*$/.test(shown) && /\d/.test(hidden) && !/\d\d/.test(shown.split(/[$€£]/).pop() || ''))
            out.B.push({ sel: e.className || e.tagName, shown: shown.slice(-24), hidden: hidden.slice(0, 16) });
        }
      }

      // C: this element is not cutting itself; an ancestor is cutting its box.
      if (!over && e.children.length === 0) {
        const mine = e.getBoundingClientRect();
        if (mine.width > 1) {
          for (let p = e.parentElement; p; p = p.parentElement) {
            const o = getComputedStyle(p);
            if (!(o.overflowX === 'hidden' || o.overflowX === 'clip')) continue;
            const pr = p.getBoundingClientRect();
            if (mine.right > pr.right + 1 || mine.left < pr.left - 1) {
              out.C.push({ sel: e.className || e.tagName, text: t, by: p.className || p.tagName,
                past: Math.round(Math.max(mine.right - pr.right, pr.left - mine.left)) });
            }
            break;
          }
        }
      }

      // D: cut top or bottom.
      const clipY = cs.overflowY === 'hidden' || cs.overflowY === 'clip' || cs.webkitLineClamp !== 'none';
      if (clipY && e.scrollHeight > e.clientHeight + 1 && e.clientHeight > 0 && e.children.length <= 1)
        out.D.push({ sel: e.className || e.tagName, text: t, want: e.scrollHeight, got: e.clientHeight });
    }

    // E: SVG text outside the svg's own box.
    for (const s of document.querySelectorAll('svg')) {
      const sb = s.getBoundingClientRect();
      for (const t of s.querySelectorAll('text')) {
        const tb = t.getBoundingClientRect();
        if (!tb.width || !/\d/.test(t.textContent || '')) continue;
        if (tb.right > sb.right + 0.5 || tb.left < sb.left - 0.5 || tb.bottom > sb.bottom + 0.5)
          out.E.push({ text: t.textContent, past: Math.round(Math.max(tb.right - sb.right, sb.left - tb.left, tb.bottom - sb.bottom)) });
      }
    }
    return out;
  });
}

(async () => {
  const base = process.argv[2];
  const tag = process.argv[3] || 'run';
  const b = await chromium.launch();
  const totals = { A: 0, B: 0, C: 0, D: 0, E: 0 };
  for (const W of [390, 1280]) {
    const ctx = await b.newContext({ viewport: { width: W, height: W === 390 ? 844 : 900 } });
    const pg = await ctx.newPage();
    await pg.addInitScript(({ h, s }) => {
      localStorage.setItem('comps.holdings', h);
      localStorage.setItem('comps.snapshots', s);
    }, { h: require('fs').readFileSync(__dirname + '/holdings.json', 'utf8'),
         s: require('fs').readFileSync(__dirname + '/snapshots.json', 'utf8') });
    for (const p of PAGES) {
      try {
        await pg.goto(base + p, { waitUntil: 'networkidle', timeout: 45000 });
      } catch { console.log(`[${W}] ${p} LOAD FAILED`); continue; }
      await pg.waitForTimeout(2200);
      const r = await probe(pg);
      for (const k of 'ABCDE') {
        if (!r[k].length) continue;
        totals[k] += r[k].length;
        console.log(`[${W}] ${p}  ${k} x${r[k].length}`);
        for (const x of r[k].slice(0, 6)) console.log('      ', JSON.stringify(x));
      }
    }
    await ctx.close();
  }
  console.log(tag, 'TOTALS', JSON.stringify(totals));
  await b.close();
})();
