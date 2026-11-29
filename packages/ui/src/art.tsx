/**
 * Small illustrations for empty screens, drawn from the palette in solid shapes. They tell
 * people what will appear here once there is something to show.
 */
const frame = 'h-28 w-36';

/** A day sheet with booking slots, one being placed. */
export const CalendarArt = () => (
  <svg viewBox="0 0 144 112" className={frame} aria-hidden>
    <rect x="18" y="14" width="96" height="86" rx="14" fill="#21277b" />
    <rect x="18" y="14" width="96" height="22" rx="14" fill="#006ad7" />
    <rect x="18" y="26" width="96" height="10" fill="#006ad7" />
    <circle cx="40" cy="25" r="3.5" fill="#9ad9ea" />
    <circle cx="92" cy="25" r="3.5" fill="#9ad9ea" />
    <rect x="30" y="46" width="44" height="9" rx="4.5" fill="#9ad9ea" />
    <rect x="30" y="62" width="30" height="9" rx="4.5" fill="#5f83b1" />
    <rect x="30" y="78" width="54" height="9" rx="4.5" fill="#5f83b1" />
    <g className="origin-center animate-pop" style={{ animationDelay: '200ms' }}>
      <rect x="84" y="56" width="46" height="30" rx="10" fill="#ffffff" />
      <rect
        x="84"
        y="56"
        width="46"
        height="30"
        rx="10"
        fill="none"
        stroke="#006ad7"
        strokeWidth="3"
      />
      <path
        d="m98 71 5 5 11-11"
        fill="none"
        stroke="#006ad7"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  </svg>
);

/** Two client cards stacked, for client and team lists. */
export const PeopleArt = () => (
  <svg viewBox="0 0 144 112" className={frame} aria-hidden>
    <rect x="34" y="18" width="92" height="40" rx="12" fill="#5f83b1" />
    <rect x="18" y="44" width="100" height="50" rx="14" fill="#21277b" />
    <circle cx="44" cy="69" r="13" fill="#9ad9ea" />
    <rect x="64" y="60" width="40" height="8" rx="4" fill="#ffffff" />
    <rect x="64" y="74" width="26" height="7" rx="3.5" fill="#5f83b1" />
    <circle cx="112" cy="40" r="12" fill="#006ad7" />
    <path d="M112 34v12M106 40h12" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
  </svg>
);

/** Rising bars, for reports with nothing in range yet. */
export const ChartArt = () => (
  <svg viewBox="0 0 144 112" className={frame} aria-hidden>
    <rect x="14" y="14" width="116" height="84" rx="14" fill="#21277b" />
    {[
      [30, 58, '#5f83b1'],
      [50, 44, '#5f83b1'],
      [70, 64, '#9ad9ea'],
      [90, 34, '#006ad7'],
    ].map(([x, h, c], i) => (
      <rect
        key={i}
        x={x as number}
        y={86 - (h as number)}
        width="14"
        height={h as number}
        rx="4"
        fill={c as string}
        className="origin-bottom animate-grow-y"
        style={{ transformBox: 'fill-box', animationDelay: `${i * 90}ms` }}
      />
    ))}
    <rect x="26" y="86" width="92" height="3" rx="1.5" fill="#5f83b1" />
  </svg>
);

/** A tag with a percent mark, for promo codes. */
export const TagArt = () => (
  <svg viewBox="0 0 144 112" className={frame} aria-hidden>
    <path d="M30 30h52l34 34-30 30-56-56z" fill="#21277b" />
    <circle cx="46" cy="46" r="7" fill="#9ad9ea" />
    <path d="m68 78 22-22" stroke="#9ad9ea" strokeWidth="5" strokeLinecap="round" />
    <circle cx="70" cy="60" r="4.5" fill="#fff" />
    <circle cx="88" cy="76" r="4.5" fill="#fff" />
    <circle cx="112" cy="30" r="12" fill="#006ad7" />
  </svg>
);
