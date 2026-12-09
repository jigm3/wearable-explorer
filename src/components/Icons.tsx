// Inline SVG icons (no icon font or CDN). Stroke icons on a 24px grid.
import type { SVGProps } from 'react'

type P = SVGProps<SVGSVGElement> & { size?: number }
const base = (size = 18): SVGProps<SVGSVGElement> => ({
  width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
})

export const Logo = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="9" fill="var(--surface-2)" stroke="var(--border-strong)" />
    <path d="M5 17h5l2.5-6 4 12 3-9 2 3H27" fill="none" stroke="var(--heart)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
export const Moon = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" /></svg>
export const Sun = ({ size, ...p }: P) => <svg {...base(size)} {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
export const Heart = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M12 20s-7.5-4.6-9-9.5C2 7 4.2 4.5 7 4.5c2 0 3.3 1.1 5 3 1.7-1.9 3-3 5-3 2.8 0 5 2.5 4 6-1.5 4.9-9 9.5-9 9.5Z" /></svg>
export const Wave = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M2 12h3l2-5 3 10 3-12 3 9 2-2h4" /></svg>
export const Bed = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M3 18V7M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5" /><circle cx="7" cy="11" r="1.6" /></svg>
export const Bolt = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" /></svg>
export const Steps = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M8 4c1.7 0 2.5 2 2.5 4.5S9.5 13 8 13s-2.5-2-2.5-4.5S6.3 4 8 4ZM6 16.5h4M16 9c1.7 0 2.5 2 2.5 4.5S17.5 18 16 18s-2.5-2-2.5-4.5S14.3 9 16 9ZM14 21h4" /></svg>
export const Gauge = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M4 16a8 8 0 1 1 16 0" /><path d="m12 16 4-5" /><circle cx="12" cy="16" r="1" /></svg>
export const Shield = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M12 3 5 6v5c0 4.5 3 8.2 7 10 4-1.8 7-5.5 7-10V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></svg>
export const Lock = ({ size, ...p }: P) => <svg {...base(size)} {...p}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
export const Upload = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M12 15V4M7 9l5-5 5 5M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3" /></svg>
export const Sparkle = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" /></svg>
export const Info = ({ size, ...p }: P) => <svg {...base(size)} {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
export const Trash = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
export const Arrow = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M5 12h14M13 6l6 6-6 6" /></svg>
export const Back = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M19 12H5M11 18l-6-6 6-6" /></svg>
export const Up = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M12 19V5M6 11l6-6 6 6" /></svg>
export const Down = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M12 5v14M6 13l6 6 6-6" /></svg>
export const Flat = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M5 12h14" /></svg>
export const Check = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="m5 12 4.5 4.5L19 7" /></svg>
export const Book = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5Z" /><path d="M4 19a2 2 0 0 1 2-2h13" /></svg>
export const Image = ({ size, ...p }: P) => <svg {...base(size)} {...p}><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="9" cy="10" r="1.6" /><path d="m20.5 16-5-5-9 8.5" /></svg>
export const Download = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M12 4v11M7 10l5 5 5-5M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3" /></svg>
export const Flask = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3" /><path d="M7.5 15h9" /></svg>
export const Calendar = ({ size, ...p }: P) => <svg {...base(size)} {...p}><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
export const Cross = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M6 6l12 12M18 6 6 18" /></svg>
export const Coffee = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9ZM16 11h1.5a2.5 2.5 0 0 1 0 5H16M8 3v3M12 3v3" /></svg>
export const Glass = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M7 3h10l-1 8a4 4 0 0 1-8 0L7 3ZM12 15v6M8.5 21h7M7.5 7h9" /></svg>
export const Screen = ({ size, ...p }: P) => <svg {...base(size)} {...p}><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M11 18.5h2" /></svg>
export const Clock = ({ size, ...p }: P) => <svg {...base(size)} {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
export const Walk = ({ size, ...p }: P) => <svg {...base(size)} {...p}><circle cx="13" cy="4.5" r="1.8" /><path d="m9 21 2.5-6 2.5 2v4M8 11l2.5-3.5 3 1 2 3 2.5 1M11.5 7.5 10.5 13l3 2.5" /></svg>
export const Printer = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M7 8V3h10v5M7 17H4v-7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7h-3" /><rect x="7" y="14" width="10" height="7" rx="1" /></svg>
export const Palette = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M12 3a9 9 0 0 0 0 18c1.4 0 2-1 2-2s-1-1.5-1-2.5S14 15 15 15h2a4 4 0 0 0 4-4c0-4.4-4-8-9-8Z" /><circle cx="7.5" cy="11" r="1" /><circle cx="10" cy="7" r="1" /><circle cx="15" cy="7.5" r="1" /></svg>
