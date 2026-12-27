// The short moments after adding cards or recording a sale. Never in the way: clicks pass through,
// it removes itself in about a second, only transforms and opacity move (cheap to draw), and with
// "reduce motion" on nothing moves at all (the usual toast still says what happened).

const calm = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate;
const el = (cls: string, parent: Element) => { const n = document.createElement('div'); n.className = cls; parent.append(n); return n; };
const SPRING = 'cubic-bezier(0.2, 0.9, 0.25, 1.25)';

function stage() {
  document.querySelector('.fx')?.remove();
  const root = el('fx', document.body);
  root.setAttribute('aria-hidden', 'true');
  return root;
}
const leave = (root: HTMLElement, after: number) => {
  setTimeout(() => root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' }).finished.then(() => root.remove(), () => root.remove()), after);
};

/** Up to five cards fanning out of a stack, like a freshly opened pack. */
export function revealCards(images: (string | null | undefined)[]) {
  const art = images.slice(0, 5);
  if (calm() || !art.length) return;
  const root = stage();
  const n = art.length;
  art.forEach((src, i) => {
    const card = el('fx-card', root);
    if (src) { const img = document.createElement('img'); img.src = src; img.alt = ''; img.onerror = () => img.remove(); card.append(img); }
    el('fx-shine', card).animate([{ transform: 'translateX(-130%)' }, { transform: 'translateX(130%)' }], { duration: 600, delay: 250 + i * 70, easing: 'ease-out', fill: 'both' });
    const spread = i - (n - 1) / 2;
    card.animate([
      { transform: 'translate(-50%, -35%) rotateY(90deg) scale(0.7)', opacity: 0 },
      { transform: `translate(calc(-50% + ${spread * 46}px), calc(-50% + ${Math.abs(spread) * 10}px)) rotate(${spread * 9}deg) scale(1)`, opacity: 1 },
    ], { duration: 480, delay: i * 70, easing: SPRING, fill: 'both' });
  });
  leave(root, 950 + n * 70);
}

/** A burst and the amount, for a sale. */
export function celebrateSale(amount: string) {
  if (calm()) return;
  const root = stage();
  for (let i = 0; i < 16; i++) {
    const dot = el(`fx-dot ${i % 2 ? 'alt' : ''}`, root);
    const a = (i / 16) * Math.PI * 2;
    const r = 110 + (i % 3) * 30;
    dot.animate([
      { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * r}px), calc(-50% + ${Math.sin(a) * r}px)) scale(0.2)`, opacity: 0 },
    ], { duration: 700, easing: 'cubic-bezier(0.15, 0.7, 0.3, 1)', fill: 'both' });
  }
  const label = el('fx-amount', root);
  label.textContent = amount;
  label.animate([{ transform: 'translate(-50%, -50%) scale(0.4)', opacity: 0 }, { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 }], { duration: 420, easing: SPRING, fill: 'both' });
  leave(root, 1000);
}
