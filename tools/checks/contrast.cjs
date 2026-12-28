// Contrast of every visible run of text, both themes, both widths, every page.
//
// The backdrop is composited the whole way up: an element's own background sits UNDER its text,
// so the walk starts at the element itself and keeps going through every translucent layer until
// it reaches an opaque one. Stopping at the first background found is what made a chip whose
// background is its own text colour at 14% read as 1.00:1.
//
// Reports which custom property the colour came from, so a failing tier can be seen as a tier.
const { chromium } = require('playwright');
const fs = require('fs');

const PAGES = ['/', '/deals', '/stock', '/sets', '/mastersets', '/sealed', '/market', '/together',
  '/calc', '/history', '/sales', '/report', '/collectors', '/settings', '/watchlist', '/trade',
  '/binders', '/graded', '/card/tcg:126208', '/sets/sv3pt5'];

const PROBE = () => {
  const px = (s) => parseFloat(s) || 0;
  // Let the browser resolve the colour instead of parsing it. getComputedStyle hands back
  // `color(srgb 0.54 0.39 0.07 / 0.14)` for a color-mix and `oklab(...)` for other spaces, and a
  // regex that only knows rgba() drops those layers silently — which reads as MORE contrast than
  // there is, because the tint over the text goes missing. A 1x1 canvas resolves every syntax.
  const _cv = document.createElement('canvas'); _cv.width = _cv.height = 1;
  const _cx = _cv.getContext('2d', { willReadFrequently: true });
  const _memo = new Map();
  const parse = (c) => {
    c = String(c).trim();
    if (!c || c === 'none' || c === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    if (_memo.has(c)) return _memo.get(c);
    _cx.clearRect(0, 0, 1, 1);
    _cx.fillStyle = '#000';
    _cx.fillStyle = c;                      // invalid values leave fillStyle at #000
    if (_cx.fillStyle === '#000000' && !/^(#000000|#000|black|rgba?\(0,\s*0,\s*0)/i.test(c)) {
      _memo.set(c, null); return null;
    }
    _cx.fillRect(0, 0, 1, 1);
    const d = _cx.getImageData(0, 0, 1, 1).data;
    const v = { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
    _memo.set(c, v); return v;
  };
  const over = (fg, bg) => ({            // fg composited onto an opaque bg
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1,
  });
  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

  // Every translucent layer from this element outward, innermost first, down to the first opaque one.
  const backdrop = (el) => {
    const layers = []; let gradient = false;
    for (let n = el; n; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') gradient = true;
      const c = parse(cs.backgroundColor);
      if (!c || c.a === 0) continue;
      layers.push(c);
      if (c.a >= 0.999) break;
    }
    let base = layers.length && layers[layers.length - 1].a >= 0.999
      ? layers.pop()
      : parse(getComputedStyle(document.documentElement).backgroundColor) || { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);  // outermost first
    return { bg: base, gradient };
  };

  // Which token produced this colour? Compare against the resolved palette.
  const root = getComputedStyle(document.documentElement);
  const TOKENS = ['--label', '--label-2', '--label-3', '--accent', '--up', '--down', '--warn'];
  const palette = TOKENS.map((t) => [t, parse(root.getPropertyValue(t).trim())]).filter(([, v]) => v && v.a > 0);
  const tokenOf = (c) => {
    for (const [t, v] of palette) if (Math.abs(v.r - c.r) < 2 && Math.abs(v.g - c.g) < 2 && Math.abs(v.b - c.b) < 2) return t;
    return null;
  };

  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('.sr-only')) continue;
    // only elements that render their own text
    const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.data.trim()).map((n) => n.data.trim()).join(' ');
    if (!own) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || px(cs.opacity) < 0.1) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const fgRaw = parse(cs.color); if (!fgRaw) continue;
    const { bg, gradient } = backdrop(el);
    const fg = fgRaw.a < 0.999 ? over(fgRaw, bg) : fgRaw;
    const size = px(cs.fontSize), weight = parseInt(cs.fontWeight) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const need = large ? 3 : 4.5;
    const got = ratio(fg, bg);
    if (got + 0.005 < need) {
      out.push({ text: own.slice(0, 40), cls: (el.className || '').toString().slice(0, 42) || el.tagName,
        got: Math.round(got * 100) / 100, need, size, weight, token: tokenOf(fgRaw), gradient,
        fg: `${Math.round(fgRaw.r)},${Math.round(fgRaw.g)},${Math.round(fgRaw.b)}@${fgRaw.a}`,
        bg: `${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)}` });
    }
  }
  // how many elements were measured, for a denominator
  let n = 0;
  for (const el of document.querySelectorAll('body *'))
    if (!el.closest('.sr-only') && [...el.childNodes].some((x) => x.nodeType === 3 && x.data.trim())) n++;
  return { fails: out, measured: n };
};

(async () => {
  const base = process.argv[2], tag = process.argv[3] || 'run';
  const b = await chromium.launch();
  const all = [];
  let measured = 0;
  for (const theme of ['light', 'dark']) {
    for (const W of [390, 1280]) {
      const ctx = await b.newContext({ viewport: { width: W, height: W === 390 ? 844 : 900 }, colorScheme: theme });
      const pg = await ctx.newPage();
      await pg.addInitScript(({ h, s }) => { localStorage.setItem('comps.holdings', h); localStorage.setItem('comps.snapshots', s); },
        { h: fs.readFileSync(__dirname + '/holdings.json', 'utf8'), s: fs.readFileSync(__dirname + '/snapshots.json', 'utf8') });
      for (const p of PAGES) {
        try { await pg.goto(base + p, { waitUntil: 'networkidle', timeout: 45000 }); }
        catch { console.log(`[${theme} ${W}] ${p} LOAD FAILED`); continue; }
        await pg.waitForTimeout(2200);
        const r = await pg.evaluate(PROBE);
        measured += r.measured;
        for (const f of r.fails) all.push({ theme, W, page: p, ...f });
      }
      await ctx.close();
    }
  }
  // Collapse repeats: the same class+token+ratio on many rows is one fault.
  const key = (f) => [f.theme, f.cls, f.token, f.size, f.got].join('|');
  const seen = new Map();
  for (const f of all) { if (!seen.has(key(f))) seen.set(key(f), { ...f, pages: new Set(), widths: new Set(), n: 0 });
    const e = seen.get(key(f)); e.pages.add(f.page); e.widths.add(f.W); e.n++; }
  const rows = [...seen.values()].sort((a, b2) => a.got - b2.got);
  console.log(`${tag}: measured ${measured} text elements, ${all.length} failing instances, ${rows.length} distinct faults\n`);
  for (const r of rows)
    console.log(`${String(r.got).padStart(5)}:1 need ${r.need}  ${r.theme.padEnd(5)} ${String(r.size)}px/${r.weight} ${String(r.token || '(literal ' + r.fg + ')').padEnd(12)} .${r.cls}`
      + `\n          "${r.text}"  on ${r.bg}  ${r.n} inst, ${[...r.widths].join('+')}px, ${[...r.pages].slice(0, 5).join(' ')}${r.pages.size > 5 ? ' +' + (r.pages.size - 5) : ''}${r.gradient ? '  [has background-image]' : ''}`);
  await b.close();
})();
