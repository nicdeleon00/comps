// Hand-rolled SVG charts: one series, hairline grid, crosshair that snaps to
// the nearest day, a value-first tooltip, and an end dot with a surface ring.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { money, longDate } from '../lib/format';

export type Pt = { d: string; v: number };

/** Range picker options, the same on every chart (docs/design/charts.md). '0' is All. */
export const RANGES = [
  { value: '30', label: '1M', days: 30 },
  { value: '90', label: '3M', days: 90 },
  { value: '180', label: '6M', days: 180 },
  { value: '365', label: '1Y', days: 365 },
  { value: '0', label: 'All', days: 0 },
] as const;

/** Hide a range when there is less data than it needs (no 1Y for 40 days); All always stays. */
export function availableRanges(points: Pt[]) {
  if (points.length < 2) return RANGES.filter((r) => r.days === 0);
  const span = (Date.parse(points[points.length - 1].d) - Date.parse(points[0].d)) / 864e5;
  return RANGES.filter((r) => r.days === 0 || span >= r.days * 0.8);
}

/** Keep the points inside a range (days back from the last point). */
export function inRange(points: Pt[], days: number) {
  if (!days || points.length < 2) return points;
  const end = Date.parse(points[points.length - 1].d);
  return points.filter((p) => Date.parse(p.d) >= end - days * 864e5);
}

/** Y marks: low, middle, high of the shown points with 12% padding. */
function yMarks(min: number, max: number) {
  const pad = (max - min || Math.abs(max) || 1) * 0.12;
  const lo = min - pad, hi = max + pad;
  return { lo, hi, ticks: [lo, (lo + hi) / 2, hi] };
}

/** Whole dollars from $10, cents under $10, $12k style from $10,000. */
function axisMoney(v: number) {
  const a = Math.abs(v);
  if (a >= 10000) return '$' + new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: a >= 100000 ? 0 : 1 }).format(v).toLowerCase();
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: a >= 10 ? 0 : 2, maximumFractionDigits: a >= 10 ? 0 : 2 }).format(v);
}

/** X labels: `Mar 4` within 10 months, `Mar 2025` beyond that. */
function xLabel(d: string, long: boolean) {
  return new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', long ? { month: 'short', year: 'numeric', timeZone: 'UTC' } : { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

let gradId = 0;

export function AreaChart({ points, height = 240, tone = 'auto', step = false, onScrub, format = money, axisFormat = axisMoney, label }: {
  points: Pt[]; height?: number; tone?: 'auto' | 'up' | 'down' | 'accent'; /** Stepped line with no fill (Stock counts change in jumps). */ step?: boolean;
  onScrub?: (p: Pt | null) => void; format?: (v: number) => string; axisFormat?: (v: number) => string; label: string;
}) {
  const gid = useRef(`cg${++gradId}`).current;
  const [wrap, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const [len, setLen] = useState(0);
  const pad = { t: 12, r: 52, b: 26, l: 0 };
  const W = Math.max(0, width);
  const H = height;
  const iw = Math.max(1, W - pad.l - pad.r);
  const ih = H - pad.t - pad.b;

  const geo = useMemo(() => {
    if (!points.length || !W) return null;
    const vals = points.map((p) => p.v);
    const { lo, hi, ticks } = yMarks(Math.min(...vals), Math.max(...vals));
    const fmt = axisFormat;
    const x = (i: number) => pad.l + (points.length === 1 ? iw / 2 : (i / (points.length - 1)) * iw);
    const y = (v: number) => pad.t + ih - ((v - lo) / (hi - lo || 1)) * ih;
    let d = '';
    points.forEach((p, i) => { d += `${i ? (step ? `H${x(i).toFixed(1)}V` : 'L') : 'M'}${i && step ? '' : x(i).toFixed(1) + ','}${y(p.v).toFixed(1)}`; });
    const area = `${d}L${x(points.length - 1).toFixed(1)},${pad.t + ih}L${x(0).toFixed(1)},${pad.t + ih}Z`;
    return { x, y, d, area, ticks, lo, hi, fmt };
  }, [points, W, H]);

  const dataKey = points.length ? `${points[0].d}-${points.length}-${points[points.length - 1].v}` : '';
  useEffect(() => { if (pathRef.current) setLen(pathRef.current.getTotalLength()); }, [dataKey, W]);

  const first = points[0]?.v ?? 0;
  const last = points[points.length - 1]?.v ?? 0;
  const dir = step && tone === 'auto' ? 'accent' : tone === 'auto' ? (last >= first ? 'up' : 'down') : tone;
  const color = dir === 'up' ? 'var(--up)' : dir === 'down' ? 'var(--down)' : 'var(--accent)';

  const pick = (clientX: number) => {
    if (!geo || !wrap.current) return;
    const r = wrap.current.getBoundingClientRect();
    const rel = Math.min(Math.max(clientX - r.left - pad.l, 0), iw);
    const i = Math.round((rel / iw) * (points.length - 1));
    setHover(i);
    onScrub?.(points[i]);
  };
  const clear = () => { setHover(null); onScrub?.(null); };

  const xLabels = useMemo(() => {
    if (points.length < 2) return [];
    const idx = [0, Math.floor((points.length - 1) / 2), points.length - 1];
    const long = (Date.parse(points[points.length - 1].d) - Date.parse(points[0].d)) / 864e5 > 300;
    return idx.map((i) => ({ i, t: xLabel(points[i].d, long) }));
  }, [points]);

  const hp = hover != null ? points[hover] : null;
  const tipX = hover != null && geo ? geo.x(hover) : 0;

  return (
    <div class="chart" ref={wrap} style={{ height: H }}
      onPointerMove={(e) => pick(e.clientX)} onPointerDown={(e) => pick(e.clientX)} onPointerLeave={clear}
      tabIndex={0} role="img" aria-label={label}
      onKeyDown={(e) => {
        if (!points.length) return;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          const i = Math.min(points.length - 1, Math.max(0, (hover ?? points.length - 1) + (e.key === 'ArrowRight' ? 1 : -1)));
          setHover(i); onScrub?.(points[i]);
        }
      }}
      onBlur={clear}>
      {geo && (
        <svg width={W} height={H}>
          <g class="grid">
            {geo.ticks.map((t) => <line x1={pad.l} x2={pad.l + iw} y1={Math.round(geo.y(t)) + 0.5} y2={Math.round(geo.y(t)) + 0.5} />)}
          </g>
          <g class="axis">
            {geo.ticks.map((t) => <text x={W - 2} y={geo.y(t) + 4} text-anchor="end">{geo.fmt(t)}</text>)}
            {xLabels.map(({ i, t }, k) => <text x={geo.x(i)} y={H - 6} text-anchor={k === 0 ? 'start' : k === xLabels.length - 1 ? 'end' : 'middle'}>{t}</text>)}
          </g>
          {!step && <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color={color} stop-opacity="0.2" /><stop offset="1" stop-color={color} stop-opacity="0" /></linearGradient></defs>}
          {!step && <path class="area" d={geo.area} fill={`url(#${gid})`} key={'a' + dataKey} />}
          <path ref={pathRef} class={`line ${len ? 'draw' : ''}`} d={geo.d} stroke={color} key={'l' + dataKey} style={{ '--len': len }} />
          {hover == null && <circle class="end-dot" cx={geo.x(points.length - 1)} cy={geo.y(last)} r="4.5" fill={color} />}
          {hp && (
            <g>
              <line class="cross" x1={tipX} x2={tipX} y1={pad.t} y2={pad.t + ih} />
              <circle class="end-dot" cx={tipX} cy={geo.y(hp.v)} r="5" fill={color} />
            </g>
          )}
        </svg>
      )}
      {hp && (
        <div class="tip" style={{ left: Math.min(Math.max(tipX, 60), W - 60), top: -6 }}>
          <strong>{format(hp.v)}</strong>{longDate(hp.d)}
        </div>
      )}
    </div>
  );
}

export function Spark({ values, width = 64, height = 24 }: { values: number[]; width?: number; height?: number }) {
  if (!values || values.length < 2) return <svg width={width} height={height} aria-hidden="true" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * (width - 2) + 1).toFixed(1)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(1)}`).join(' ');
  const up = values[values.length - 1] >= values[0];
  return (
    <svg width={width} height={height} aria-hidden="true">
      <polyline points={pts} fill="none" stroke={up ? 'var(--up)' : 'var(--down)'} stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" />
    </svg>
  );
}

/** The same box for every chart's loading, empty and error states (docs/design/charts.md). */
export function ChartState({ kind, height = 240, onRetry }: { kind: 'loading' | 'empty' | 'range-empty' | 'error'; height?: number; onRetry?: () => void }) {
  if (kind === 'loading') return <div class="sk chart-state" style={{ height }} aria-busy="true" />;
  return (
    <div class="chart-empty chart-state" style={{ height }}>
      {kind === 'empty' && <div><div>Not enough history yet.</div><div class="muted sub">The chart fills in as prices are saved.</div></div>}
      {kind === 'range-empty' && <div>Nothing in this range.</div>}
      {kind === 'error' && <div>Couldn't load the chart. {onRetry && <button class="link-btn" onClick={onRetry}>Try again</button>}</div>}
    </div>
  );
}
