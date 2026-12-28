// The probe has to get the known answers right before a zero from it means anything.
const { chromium } = require('playwright');
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/contrast.cjs', 'utf8');
const body = src.slice(src.indexOf('const PROBE = () => {'), src.indexOf('(async () => {'))
  .replace('const PROBE = () => {', '').replace(/};\s*$/, '');
(async () => {
  const b = await chromium.launch();
  const pg = await (await b.newContext({ viewport: { width: 800, height: 700 } })).newPage();
  await pg.setContent(`<style>
:root{--label:#1a1613;--label-2:#6b6158;--label-3:#9c948a;--accent:#1b3c6e;--up:#1a7f4b;--down:#a3312a;--warn:#8a6514}
html,body{background:#faf8f4;margin:0;font:15px system-ui}
.pill{background:color-mix(in srgb, #8a6514 14%, transparent);color:#8a6514;padding:4px 8px;display:inline-block;font-size:13px}
.ok{color:var(--label);font-size:15px}
.faint{color:var(--label-3);font-size:12px}
.nested{background:rgba(0,0,0,.04)}.nested .inner{background:rgba(0,0,0,.04);color:var(--label-3);font-size:13px}
.big{color:var(--label-3);font-size:30px;font-weight:700}
.alpha{color:rgba(26,22,19,.35);font-size:15px}
.oklab{color:oklab(0.72 -0.01 -0.05);font-size:13px}
.lbl2{color:var(--label-2);font-size:13px}
</style>
<div class=pill>1 on hand</div><div class=ok>readable ink</div><div class=faint>faint 12px</div>
<div class=nested><span class=inner>twice-tinted</span></div><div class=big>Big faint</div>
<div class=alpha>35% ink</div><div class=oklab>oklab text</div><div class=lbl2>label-2 13px</div>`);
  await pg.waitForTimeout(200);
  const r = await pg.evaluate(new Function(body));
  console.log('measured', r.measured, '/ expected 8');
  const f = Object.fromEntries(r.fails.map((x) => [x.cls, x]));
  const expect = [
    ['pill', true, 'the warn-tinted chip: the tint must be composited, not dropped'],
    ['ok', false, 'near-black ink on paper'],
    ['faint', true, '--label-3 at 12px'],
    ['inner', true, 'two 4% layers, both counted'],
    ['big', true, '--label-3 at 30px bold needs only 3'],
    ['alpha', true, '35% ink composited'],
    ['oklab', true, 'an oklab colour must still be read'],
    ['lbl2', false, '--label-2 at 13px is the tier that passes'],
  ];
  let bad = 0;
  for (const [cls, shouldFail, why] of expect) {
    const got = !!f[cls], ok = got === shouldFail;
    if (!ok) bad++;
    console.log(`${ok ? 'ok  ' : 'BAD '} .${cls.padEnd(7)} ${got ? f[cls].got + ':1 need ' + f[cls].need + ' tok=' + f[cls].token + ' bg=' + f[cls].bg : 'passes'}   ${why}`);
  }
  console.log(bad ? `\n${bad} SELF-TEST FAILURES` : '\nself-test clean');
  await b.close();
})();
