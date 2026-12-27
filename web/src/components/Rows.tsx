import type { Deal, Spread, Card } from '../lib/types';
import { Link, setHero } from '../lib/router';
import { money, pct, multiple, cardHref, cardApi, signedMoney } from '../lib/format';
import { Thumb } from './Thumb';
import { Delta, GradeBadge, JumboBadge } from './ui';
import { Spark } from './Chart';

/**
 * A card row's second line: set · number · extra. The number never gets cut off: the extra
 * (printing) shrinks first, then the set name (docs/design/audit-add-card.md #2).
 */
export function CardSub({ c, extra }: { c: { set?: string | null; number?: string | null; total?: string | null }; extra?: string | null }) {
  const num = c.number ? (c.total ? `${c.number}/${c.total}` : `#${c.number}`) : '';
  return (
    <div class="row-sub split">
      {c.set && <span class="sub-set">{c.set}</span>}
      {num && <span class="sub-num">{c.set ? ' · ' : ''}{num}</span>}
      {extra && <span class="sub-extra"> · {extra}</span>}
    </div>
  );
}

export function dealReason(d: Deal): string {
  const x = d.data ?? {};
  switch (d.kind) {
    case 'listing': return x.title ? `eBay: ${x.title}` : 'eBay Buy It Now';
    // The discount is set large right beside this, so don't say it twice.
    case 'ask': return 'Lowest TCGplayer ask — check the condition';
    case 'dip': return `Down from a 30-day median of ${money(x.median30)}`;
    default: return d.kindLabel;
  }
}

const heroClick = (id: string) => () => setHero(id);

/**
 * One deal. The discount is the whole reason the row exists, so it's the one thing set large;
 * the two prices read as a line underneath rather than competing in their own columns.
 */
export function DealRow({ d, i = 0 }: { d: Deal; i?: number }) {
  const c = d.card;
  const graded = d.data?.grader;
  return (
    <Link href={cardHref(c.id)} prefetchUrl={cardApi(c.id)} class="row deal-row enter" style={{ '--i': i }} onClick={heroClick(c.id)}>
      <Thumb card={c} />
      <div class="row-main">
        <div class="row-title"><span class="t">{c.name}</span><JumboBadge set={c.set} />{graded && <GradeBadge grader={d.data.grader} grade={d.data.grade} />}</div>
        <CardSub c={c} extra={d.variantLabel} />
        {/* A low ask says the same sentence on every row, which reads as filler once it's the
            twentieth time; the badge and the prices already carry it. Dips and listings each say
            something of their own, so those keep the line. */}
        <div class="row-reason">
          <span class="badge kind">{d.kindLabel}</span>
          {d.kind !== 'ask' && <span class="ellipsis">{dealReason(d)}</span>}
        </div>
      </div>
      <div class="deal-off">
        <div class="off">−{pct(d.discount, { signed: false, digits: 0 })}</div>
        <div class="deal-money">{money(d.price)} <span class="muted deal-worth">· worth {money(d.value)}</span></div>
      </div>
    </Link>
  );
}

/**
 * The best thing on the page, given the room to say so. The card is shown at a size worth looking
 * at and the saving is written out in words, because "$675 under" is what a person actually wants
 * to know — not a score out of a hundred.
 */
export function DealLead({ d }: { d: Deal }) {
  const c = d.card;
  return (
    <Link href={cardHref(c.id)} prefetchUrl={cardApi(c.id)} class="deal-lead" onClick={heroClick(c.id)}>
      <Thumb card={c} size="lg" />
      <div class="deal-lead-main">
        <div class="deal-lead-kicker">{d.kindLabel} · best right now</div>
        <h2>{c.name}</h2>
        <CardSub c={c} extra={d.variantLabel} />
        <div class="deal-lead-off">−{pct(d.discount, { signed: false, digits: 0 })}</div>
        {/* A low ask is the cheapest copy listed, and nothing is known about that copy's condition
            — which is why the server caps its confidence. The sentence has to say so itself: it is
            the most prominent claim on the page, and the line below it is hidden on phones. */}
        <p class="deal-lead-line">
          Asking <b>{money(d.price)}</b>, worth <b>{money(d.value)}</b> — <b>{money(d.upside, { whole: true })}</b> under
          {d.kind === 'ask' ? ' if the condition is right.' : '.'}
        </p>
        {d.kind !== 'ask' && <p class="deal-lead-why">{dealReason(d)}</p>}
      </div>
    </Link>
  );
}

export function SpreadRow({ s, i = 0 }: { s: Spread; i?: number }) {
  const c = s.card;
  const be = s.breakEven;
  return (
    <Link href={cardHref(c.id)} prefetchUrl={cardApi(c.id)} class="row spread-row enter" style={{ '--i': i }} onClick={heroClick(c.id)}>
      <Thumb card={c} />
      <div class="row-main">
        <div class="row-title"><span class="t">{c.name}</span><JumboBadge set={c.set} /></div>
        <CardSub c={c} extra={s.variantLabel} />
        <div class="ladder" aria-hidden="true">
          <span>{money(s.raw)}</span>
          <svg width="14" height="8" viewBox="0 0 14 8"><path d="M1 4h11M9 1l3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" /></svg>
          {s.g9 != null && <><span class="muted">9 · {money(s.g9)}</span><span class="faint">/</span></>}
          <b>10 · {money(s.psa10)}</b>
        </div>
      </div>
      <div class="row-right sp-col">
        <div class="row-value">{multiple(s.multiple)}</div>
        <div class="row-meta">10 vs raw</div>
      </div>
      <div class="row-right sp-col sp-be">
        <div class="row-value">{be == null ? 'Never' : pct(be, { signed: false, digits: 0 })}</div>
        <div class="row-meta">{be == null ? 'even at 100% 10s' : be <= 0.005 ? 'no 10 needed' : '10s to break even'}</div>
      </div>
      <div class="row-right sp-profit">
        <div class={`row-value ${s.profit >= 0 ? 'up' : 'down'}`}>{signedMoney(s.profit)}</div>
        <div class="row-meta">EV · {pct(s.roi, { digits: 0 })}</div>
      </div>
    </Link>
  );
}

export function CardRow({ c, i = 0, right }: { c: Card; i?: number; right?: preact.ComponentChildren }) {
  return (
    <Link href={cardHref(c.id)} prefetchUrl={cardApi(c.id)} class="row card-row enter" style={{ '--i': i }} onClick={heroClick(c.id)}>
      <Thumb card={c} />
      <div class="row-main">
        <div class="row-title"><span class="t">{c.name}</span><JumboBadge set={c.set} /></div>
        <CardSub c={c} />
      </div>
      {c.spark && <Spark values={c.spark} />}
      {right ?? (
        <div class="row-right">
          <div class="row-value">{money(c.price)}</div>
          <Delta value={c.change7d} />
        </div>
      )}
    </Link>
  );
}
