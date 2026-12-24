import { useEffect, useRef, useState } from 'preact/hooks';

/**
 * Shows a long list a page at a time, adding the next page as the end of the list comes into view.
 *
 * Returns the number of rows to show and a ref to put on the sentinel element after the last row.
 * `total` is how many rows there are in all, so the hook knows when there is nothing left to add.
 *
 * `reset` is the things that change what the list *is* — a filter, a sort, a search. When one of
 * them changes the list starts again from the first page, because row 400 of the old list has
 * nothing to do with the new one.
 */
export function usePaged(page: number, total: number, reset: unknown[]) {
  const [limit, setLimit] = useState(page);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => setLimit(page), reset);

  useEffect(() => {
    const el = end.current;
    if (!el) return;
    // The margin asks for the next page before the end is actually on screen, so the list stays
    // ahead of the scroll instead of stuttering at the bottom of each page.
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) setLimit((n) => n + page); }, { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [total > limit, ...reset]);

  return { limit, end };
}
