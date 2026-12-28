// SVG text is painted with `fill`, not `color`, so a probe that reads getComputedStyle().color
// never sees it. The chart's axis labels are prices and dates.
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const base = process.argv[2], tag = process.argv[3];
  const b = await chromium.launch();
  for (const theme of ['light', 'dark']) for (const W of [390, 1280]) {
    const ctx = await b.newContext({ viewport: { width: W, height: W === 390 ? 844 : 900 }, colorScheme: theme });
    const pg = await ctx.newPage();
    await pg.addInitScript(({ h, s }) => { localStorage.setItem('comps.holdings', h); localStorage.setItem('comps.snapshots', s); },
      { h: fs.readFileSync(__dirname + '/holdings.json', 'utf8'), s: fs.readFileSync(__dirname + '/snapshots.json', 'utf8') });
    let worst = null, n = 0;
    for (const p of ['/', '/card/tcg:126208', '/sealed', '/history', '/report', '/market']) {
      try { await pg.goto(base + p, { waitUntil: 'networkidle', timeout: 45000 }); } catch { continue; }
      await pg.waitForTimeout(2500);
      const r = await pg.evaluate(() => {
        const cv = document.createElement('canvas'); cv.width = cv.height = 1;
        const cx = cv.getContext('2d', { willReadFrequently: true });
        const res = (c) => { cx.clearRect(0,0,1,1); cx.fillStyle='#000'; cx.fillStyle=c; cx.fillRect(0,0,1,1);
          const d = cx.getImageData(0,0,1,1).data; return {r:d[0],g:d[1],b:d[2],a:d[3]/255}; };
        const lum = (c) => { const f=(v)=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4);};
          return 0.2126*f(c.r)+0.7152*f(c.g)+0.0722*f(c.b); };
        const ra = (a,b) => { const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p); return (x+0.05)/(y+0.05); };
        const out = [];
        for (const t of document.querySelectorAll('svg text')) {
          if (!(t.textContent||'').trim()) continue;
          const cs = getComputedStyle(t); const f = res(cs.fill);
          let bg = null;
          for (let nd = t.parentElement; nd; nd = nd.parentElement) { const c = res(getComputedStyle(nd).backgroundColor); if (c.a >= 0.999) { bg = c; break; } }
          if (!bg) bg = res(getComputedStyle(document.documentElement).backgroundColor);
          const size = parseFloat(cs.fontSize), weight = parseInt(cs.fontWeight) || 400;
          const need = size >= 24 || (size >= 18.66 && weight >= 700) ? 3 : 4.5;
          out.push({ text: t.textContent, ratio: Math.round(ra(f,bg)*100)/100, need, size });
        }
        return out;
      });
      n += r.length;
      for (const x of r) if (x.ratio + 0.005 < x.need && (!worst || x.ratio < worst.ratio)) worst = { ...x, page: p };
    }
    console.log(`${tag} ${theme} ${W}: ${n} svg text nodes, ${worst ? 'WORST ' + worst.ratio + ':1 need ' + worst.need + ' "' + worst.text + '" on ' + worst.page : 'all pass'}`);
    await ctx.close();
  }
  await b.close();
})();
