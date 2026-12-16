// Horizontal rows (chips, segmented controls, card strips) hide their scrollbar,
// which left mouse and trackpad users with no way to move them. This adds:
//  - wheel (vertical) → sideways scroll when the row can scroll,
//  - click-and-drag with a mouse,
//  - edge fades that only show on the side that has more to see.
const SEL = '.scroll-chips, .seg.scroll, .tr-suggest-row, .toolbar .chips';

function fades(el: HTMLElement) {
  const max = el.scrollWidth - el.clientWidth;
  el.style.setProperty('--fade-l', max > 1 && el.scrollLeft > 1 ? '1' : '0');
  el.style.setProperty('--fade-r', max > 1 && el.scrollLeft < max - 1 ? '1' : '0');
}

export function initHScroll() {
  const refresh = () => document.querySelectorAll<HTMLElement>(SEL).forEach(fades);
  addEventListener('wheel', (e) => {
    const el = (e.target as Element | null)?.closest?.(SEL) as HTMLElement | null;
    if (!el || e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    const max = el.scrollWidth - el.clientWidth;
    if (max <= 1) return;
    const next = Math.max(0, Math.min(max, el.scrollLeft + e.deltaY));
    if (next === el.scrollLeft) return; // at the end: let the page scroll
    e.preventDefault();
    el.scrollLeft = next;
  }, { passive: false });

  let drag: { el: HTMLElement; x: number; left: number; moved: boolean } | null = null;
  addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const el = (e.target as Element).closest?.(SEL) as HTMLElement | null;
    if (el && el.scrollWidth > el.clientWidth + 1) drag = { el, x: e.clientX, left: el.scrollLeft, moved: false };
  });
  addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 5) return;
    drag.moved = true;
    drag.el.scrollLeft = drag.left - dx;
  });
  const end = () => { if (drag?.moved) { const el = drag.el; el.dataset.dragged = '1'; setTimeout(() => delete el.dataset.dragged, 0); } drag = null; };
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
  // A drag must not count as a click on the chip under the pointer.
  addEventListener('click', (e) => {
    const el = (e.target as Element).closest?.(SEL) as HTMLElement | null;
    if (el?.dataset.dragged) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  document.addEventListener('scroll', (e) => { const t = e.target; if (t instanceof HTMLElement && t.matches(SEL)) fades(t); }, true);
  addEventListener('resize', refresh);
  new MutationObserver(() => requestAnimationFrame(refresh)).observe(document.body, { childList: true, subtree: true });
  refresh();
}
