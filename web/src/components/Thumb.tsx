import { useState, useRef, useEffect } from 'preact/hooks';
import type { Card } from '../lib/types';
import { isJumbo } from '../lib/format';

const GAME_VAR: Record<string, string> = { pokemon: 'var(--c-pokemon)', mtg: 'var(--c-mtg)', yugioh: 'var(--c-yugioh)', sports: 'var(--c-sports)', other: 'var(--c-other)' };

type ThumbCard = Pick<Card, 'name' | 'game'> & Partial<Pick<Card, 'image' | 'imageLarge' | 'set' | 'number' | 'year' | 'id'>>;

/**
 * Card image with a typeset fallback (sports cards and anything without art
 * get a slab-label style tile instead of a broken image).
 */
/** `banner` writes a band across the card ("Chinese"). */
export function Thumb({ card, size = 'sm', large = false, hero = false, eager = false, banner }: { card: ThumbCard; size?: 'sm' | 'md' | 'lg'; large?: boolean; hero?: boolean; eager?: boolean; banner?: string }) {
  const src = large ? card.imageLarge ?? card.image : card.image;
  const [state, setState] = useState<'loading' | 'ok' | 'err'>(src ? 'loading' : 'err');
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    setState(src ? 'loading' : 'err');
  }, [src]);
  useEffect(() => {
    // Cached images can finish before hydration attaches onLoad.
    if (img.current?.complete && img.current.naturalWidth) setState('ok');
  }, [src]);
  const showPh = state !== 'ok';
  return (
    <div class={`thumb ${size === 'sm' ? '' : size} ${size === 'sm' ? 'sm-hide' : ''}`} style={{ '--g': GAME_VAR[card.game] ?? 'var(--c-other)', ...(hero ? { viewTransitionName: 'hero' } : {}) }}>
      {showPh && (
        <div class="ph" aria-hidden="true">
          <div class="ph-label">
            <span class="ph-set">{[card.year, card.set].filter(Boolean).join(' ')}</span>
            {card.number && <span class="ph-num">#{card.number}</span>}
          </div>
          <div class="ph-mono">{(card.name.match(/[\p{L}\p{N}]/u)?.[0] ?? '?').toUpperCase()}</div>
          <div class="ph-name">{card.name}</div>
        </div>
      )}
      {src && state !== 'err' && (
        <img ref={img} src={src} alt={card.name} loading={eager ? 'eager' : 'lazy'} decoding="async" class={state === 'ok' ? 'ok' : ''}
          onLoad={() => setState('ok')} onError={() => setState('err')} />
      )}
      {banner && <span class="thumb-banner">{banner}</span>}
      {/* Grid tiles have no name beside them, so Jumbo cards get a corner tag (docs/design/jumbo.md). */}
      {size === 'lg' && !large && isJumbo(card.set) && <span class="jumbo-tag"><span aria-hidden="true">JUMBO</span><span class="sr-only">Jumbo card</span></span>}
    </div>
  );
}

/** How far a finger has to travel before it's turning the card rather than scrolling the page. */
const GRAB = 8;
const clamp = (n: number) => Math.max(-0.5, Math.min(0.5, n));

/** Large card you can turn to look at, under a light that moves with it. */
export function TiltCard({ card, hero }: { card: ThumbCard; hero?: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  /** The finger that has hold of the card, once it's clear it means to turn it. */
  const grab = useRef<{ id: number; x: number; y: number; held: boolean } | null>(null);

  /** `x`/`y` run -0.5…0.5 from the middle of the card. Held, it turns further and lifts. */
  const turn = (x: number, y: number, held: boolean) => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      const s = el.current?.style;
      if (!s) return;
      const deg = held ? 30 : 14;
      s.transition = held ? 'none' : 'transform 120ms ease-out';
      s.transform = `perspective(900px) rotateY(${x * deg}deg) rotateX(${-y * deg}deg) scale(${held ? 1.05 : 1.02})`;
      s.setProperty('--mx', `${(x + 0.5) * 100}%`);
      s.setProperty('--my', `${(y + 0.5) * 100}%`);
      s.setProperty('--sheen', '1');
    });
  };

  /** Lay it flat again. */
  const leave = () => {
    cancelAnimationFrame(raf.current);
    const s = el.current?.style;
    if (!s) return;
    s.transition = 'transform var(--spring-dur) var(--spring)';
    s.transform = '';
    s.setProperty('--sheen', '0');
  };

  // A mouse tilts the card by hovering over it, the way it has always worked.
  const hover = (e: PointerEvent) => {
    const r = el.current!.getBoundingClientRect();
    turn((e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5, false);
  };

  // A finger picks the card up and turns it. `touch-action: pan-y` on `.tilt` leaves up-and-down to
  // the page, so the browser hands us a sideways drag whole and scrolling is never in the way.
  const down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') return;
    grab.current = { id: e.pointerId, x: e.clientX, y: e.clientY, held: false };
  };
  const drag = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') { hover(e); return; }
    const g = grab.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.held) {
      if (Math.abs(dx) < GRAB && Math.abs(dy) < GRAB) return;
      // Mostly up or down: it's a scroll, let the page have it.
      if (Math.abs(dx) <= Math.abs(dy)) { grab.current = null; return; }
      g.held = true;
      el.current?.setPointerCapture(e.pointerId);
    }
    turn(clamp(dx / 260), clamp(dy / 320), true);
  };
  const up = () => { if (grab.current) leave(); grab.current = null; };

  return (
    <div class="tilt" ref={el}
      onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up} onPointerLeave={up}>
      <Thumb card={card} size="lg" large hero={hero} eager />
      <div class="sheen" aria-hidden="true" />
    </div>
  );
}
