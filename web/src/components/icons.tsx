// Line icons drawn on a 24px grid, 1.7px stroke, to sit next to SF text.
import type { JSX } from 'preact';

type P = JSX.SVGAttributes<SVGSVGElement> & { size?: number };

const make = (paths: JSX.Element, fill = false) => ({ size = 20, ...p }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke={fill ? 'none' : 'currentColor'}
    stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" {...p}>{paths}</svg>
);

export const IconMarket = make(<><path d="M3.5 19.5h17" /><path d="M5 15.5l4.2-4.6 3.6 3 6.2-7.4" /><path d="M15.6 6.5H19v3.4" /></>);
export const IconTag = make(<><path d="M3.8 12.7V5.3c0-.8.7-1.5 1.5-1.5h7.4c.4 0 .8.2 1.1.4l6.4 6.4c.6.6.6 1.5 0 2.1l-7.4 7.4c-.6.6-1.5.6-2.1 0l-6.4-6.4c-.3-.3-.5-.7-.5-1z" /><circle cx="8.3" cy="8.3" r="1.4" /></>);
export const IconFilter = make(<><path d="M3.6 5.4h16.8" /><path d="M6.6 12h10.8" /><path d="M9.8 18.6h4.4" /></>);
export const IconSlab = make(<><rect x="6" y="2.8" width="12" height="18.4" rx="2.2" /><path d="M8.6 6.2h6.8" /><rect x="8.6" y="9" width="6.8" height="9" rx="1" /></>);
export const IconStack = make(<><rect x="4" y="7" width="12" height="14" rx="2" /><path d="M8 4.2h9.8c1.2 0 2.2 1 2.2 2.2V17" /></>);
export const IconBinder = make(<><rect x="3.5" y="4" width="17" height="16" rx="2.2" /><path d="M12 4v16" /><rect x="6" y="7" width="3.5" height="4.6" rx=".6" /><rect x="14.5" y="7" width="3.5" height="4.6" rx=".6" /><rect x="6" y="13.2" width="3.5" height="4.6" rx=".6" /><rect x="14.5" y="13.2" width="3.5" height="4.6" rx=".6" /></>);
export const IconBell = make(<><path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></>);
export const IconStar = make(<path d="M12 3.6l2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.5l-5.1 2.7 1-5.6-4.1-4 5.7-.8z" />);
export const IconStarFill = make(<path d="M12 3.2l2.7 5.4 6 .9-4.3 4.2 1 5.9L12 16.8l-5.4 2.8 1-5.9-4.3-4.2 6-.9z" />, true);
export const IconGear = make(<><circle cx="12" cy="12" r="3" /><path d="M19.4 13.5a7.7 7.7 0 0 0 0-3l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.5A7.6 7.6 0 0 0 7 6.5l-2.4-1-2 3.4 2 1.6a7.7 7.7 0 0 0 0 3l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 2.6-1.5l2.4 1 2-3.4z" /></>);
export const IconSearch = make(<><circle cx="10.8" cy="10.8" r="6.3" /><path d="M15.6 15.6L20.5 20.5" /></>);
export const IconPlus = make(<path d="M12 5v14M5 12h14" />);
export const IconX = make(<path d="M6 6l12 12M18 6L6 18" />);
export const IconChevron = make(<path d="M9.5 5.5L16 12l-6.5 6.5" />);
export const IconBack = make(<path d="M14.5 5.5L8 12l6.5 6.5" />);
export const IconExternal = make(<><path d="M14 4h6v6" /><path d="M20 4l-9 9" /><path d="M18 14v4.5c0 .8-.7 1.5-1.5 1.5h-11c-.8 0-1.5-.7-1.5-1.5v-11C4 6.7 4.7 6 5.5 6H10" /></>);
export const IconRefresh = make(<><path d="M20 11.5A8 8 0 0 0 6.3 6.3L4 8.5" /><path d="M4 4v4.5h4.5" /><path d="M4 12.5a8 8 0 0 0 13.7 5.2L20 15.5" /><path d="M20 20v-4.5h-4.5" /></>);
export const IconChecklist = make(<><rect x="4" y="3.5" width="16" height="17" rx="2.6" /><path d="M7.8 9.2l1.7 1.7 3-3" /><path d="M14.8 9.6h1.8" /><path d="M7.8 15.2l1.7 1.7 3-3" /><path d="M14.8 15.6h1.8" /></>);
export const IconHistory = make(<><path d="M4.2 12a7.8 7.8 0 1 0 2.3-5.5" /><path d="M4 4.6v3.8h3.8" /><path d="M12 8v4.2l2.8 1.7" /></>);
export const IconDownload = make(<><path d="M12 4.5v10.5" /><path d="M7.5 10.5L12 15l4.5-4.5" /><path d="M5 19.5h14" /></>);
export const IconUpload = make(<><path d="M12 15V4.5" /><path d="M7.5 9L12 4.5 16.5 9" /><path d="M5 19.5h14" /></>);
export const IconStore = make(<><path d="M4 9.5l1.4-5h13.2l1.4 5" /><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" /><path d="M5.5 12v7.5h13V12" /><path d="M10 19.5v-4h4v4" /></>);
export const IconPin = make(<><path d="M12 21s6.5-5.6 6.5-10.6a6.5 6.5 0 1 0-13 0C5.500 15.4 12 21 12 21z" /><circle cx="12" cy="10.2" r="2.3" /></>);
export const IconGrid = make(<><rect x="4" y="4" width="6.6" height="6.6" rx="1.4" /><rect x="13.4" y="4" width="6.6" height="6.6" rx="1.4" /><rect x="4" y="13.4" width="6.6" height="6.6" rx="1.4" /><rect x="13.4" y="13.4" width="6.6" height="6.6" rx="1.4" /></>);
export const IconList = make(<><path d="M8.500 6.500h11.500M8.500 12h11.500M8.500 17.500h11.500" /><path d="M4.200 6.500h.1M4.200 12h.1M4.200 17.500h.1" /></>);
export const IconTrade = make(<><path d="M4 8.5h13.5" /><path d="M14 5l3.5 3.5L14 12" /><path d="M20 15.5H6.5" /><path d="M10 12l-3.5 3.5L10 19" /></>);
export const IconPeople = make(<><circle cx="9" cy="8.5" r="3.2" /><path d="M3.5 19c.6-3 2.8-4.8 5.5-4.8s4.9 1.8 5.5 4.8" /><circle cx="16.5" cy="9.5" r="2.5" /><path d="M16.2 14.3c2.3 0 3.9 1.5 4.3 4.2" /></>);
export const IconShare = make(<><path d="M12 3.8v11.4" /><path d="M8 7.6l4-3.8 4 3.8" /><path d="M7.5 10.5H6.3c-.8 0-1.5.7-1.5 1.5v6.7c0 .8.7 1.5 1.5 1.5h11.4c.8 0 1.5-.7 1.5-1.5V12c0-.8-.7-1.5-1.5-1.5h-1.2" /></>);
export const IconPencil = make(<><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></>);

/** The Comps mark: a graded slab with a price line in the window. */
export function Mark({ size = 26 }: { size?: number }) {
  // A card and the line of its price. Drawn, not filled: it sits beside the wordmark like a printer's
  // ornament rather than an app icon.
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <rect x="4.6" y="2.9" width="16.8" height="20.2" rx="2.4" stroke-width="1.5" />
      <path d="M7.9 16.6l3.4-4 2.6 2.1 4.2-5.4" stroke-width="1.5" />
      <path d="M7.9 19.9h4.4" stroke-width="1.5" opacity=".45" />
    </svg>
  );
}
