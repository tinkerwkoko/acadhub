export type BuddyKind = 'bag' | 'book' | 'puff' | 'clock' | 'calc' | 'paper' | 'jollof' | 'mug' | 'eraser';
export type BuddyMood = 'happy' | 'smug' | 'shock' | 'worried' | 'sleepy';

// Brand colours, plus the honey accent and the browns of the food itself.
const INK = '#1D1917';
const CREAM = '#FCF9EF';
const OAT = '#EFE4CB';
const WINE = '#8E2D3E';
const OXBLOOD = '#5A1020';
const ROSE = '#DFBAC1';
const HONEY = '#E9B44C';
const CRUST = '#C98A3C';

const MOUTHS: Record<BuddyMood, React.ReactNode> = {
  happy: <path d="M-6 5Q0 13 6 5" />,
  smug: <path d="M-5 8Q2 11 7 5" />,
  shock: <ellipse cx="0" cy="9" rx="3" ry="3.8" fill={INK} stroke="none" />,
  worried: <path d="M-5 10Q0 5 5 10" />,
  sleepy: <path d="M-3 7Q0 9.5 3 7" />
};

/** Small, close-set eyes and warm cheeks. The eyes follow --look-x and --look-y (-1 to 1) when a parent sets them. */
function Face({ mood, y = 0, scale = 1 }: { mood: BuddyMood; y?: number; scale?: number }) {
  return (
    <g transform={`translate(0 ${y}) scale(${scale})`} fill="none" stroke={INK} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
      <g fill={WINE} stroke="none" opacity="0.28">
        <ellipse cx="-19" cy="5" rx="5" ry="3.4" />
        <ellipse cx="19" cy="5" rx="5" ry="3.4" />
      </g>
      {mood === 'sleepy' ? (
        <path d="M-15 -3Q-11 1 -7 -3M7 -3Q11 1 15 -3" />
      ) : (
        <>
          <g className="buddy-pupils" stroke="none">
            <g className="buddy-eyes">
              <ellipse cx="-11" cy="-3" rx="3.8" ry="4.8" fill={INK} />
              <ellipse cx="11" cy="-3" rx="3.8" ry="4.8" fill={INK} />
              <circle cx="-9.8" cy="-5" r="1.4" fill="#fff" />
              <circle cx="12.2" cy="-5" r="1.4" fill="#fff" />
            </g>
          </g>
          {mood === 'smug' ? <path d="M7 -13Q12 -16 16 -13" /> : null}
          {mood === 'worried' ? <path d="M-16 -11L-9 -14M9 -14L16 -11" /> : null}
        </>
      )}
      {MOUTHS[mood]}
    </g>
  );
}

const BODIES: Record<BuddyKind, { art: React.ReactNode; faceY?: number; faceScale?: number }> = {
  bag: {
    art: (
      <>
        <path d="M-13 -36v-3a13 11 0 0 1 26 0v3" stroke={OXBLOOD} strokeWidth="6" fill="none" />
        <rect x="-46" y="-2" width="14" height="38" rx="7" fill={OXBLOOD} />
        <rect x="32" y="-2" width="14" height="38" rx="7" fill={OXBLOOD} />
        <path d="M-38 -8a28 28 0 0 1 28 -28h20a28 28 0 0 1 28 28v40a14 14 0 0 1 -14 14h-48a14 14 0 0 1 -14 -14z" fill={WINE} />
        <path d="M-24 -18h48" stroke={ROSE} strokeWidth="3.5" strokeLinecap="round" />
        <path d="M18 -18v7" stroke={HONEY} strokeWidth="5" strokeLinecap="round" />
        <rect x="-29" y="-6" width="58" height="43" rx="13" fill={CREAM} />
      </>
    ),
    faceY: 14
  },
  book: {
    art: (
      <>
        <rect x="-38" y="-44" width="78" height="88" rx="12" fill={OXBLOOD} />
        <rect x="-32" y="32" width="70" height="9" rx="4" fill={CREAM} />
        <rect x="-38" y="-44" width="74" height="78" rx="12" fill={WINE} />
        <rect x="-29" y="-24" width="56" height="42" rx="12" fill={CREAM} />
        <path d="M15 -44h10v18l-5 -5l-5 5z" fill={HONEY} />
      </>
    ),
    faceY: -4
  },
  puff: {
    art: (
      <>
        <path d="M-45 4C-47 -24 -26 -45 2 -45C30 -44 46 -24 45 2C44 30 25 45 -2 45C-28 44 -43 28 -45 4Z" fill={CRUST} />
        <path d="M-41 1C-42 -23 -24 -41 1 -41C26 -40 40 -23 40 -1C39 24 22 37 -2 37C-26 36 -39 22 -41 1Z" fill="#E3AC62" />
        <g fill="#fff" opacity="0.75">
          <circle cx="-15" cy="-29" r="2" />
          <circle cx="-4" cy="-34" r="1.6" />
          <circle cx="9" cy="-29" r="2" />
          <circle cx="20" cy="-23" r="1.6" />
          <circle cx="-26" cy="-20" r="1.6" />
        </g>
      </>
    ),
    faceY: 1
  },
  clock: {
    art: (
      <>
        <circle cx="-26" cy="-34" r="13" fill={HONEY} />
        <circle cx="26" cy="-34" r="13" fill={HONEY} />
        <path d="M-24 34L-32 46M24 34L32 46" stroke={HONEY} strokeWidth="9" strokeLinecap="round" />
        <circle r="41" fill={WINE} />
        <circle r="32" fill={CREAM} />
        <g stroke={HONEY} strokeWidth="3.5" strokeLinecap="round">
          <path d="M0 -28v4M0 28v-3M-28 0h2M28 0h-2" />
        </g>
      </>
    ),
    faceScale: 0.92
  },
  calc: {
    art: (
      <>
        <rect x="-35" y="-46" width="70" height="92" rx="14" fill={OXBLOOD} />
        <rect x="-28" y="-39" width="56" height="48" rx="9" fill={OAT} />
        <g fill={ROSE}>
          <rect x="-27" y="16" width="14" height="10" rx="4" />
          <rect x="-7" y="16" width="14" height="10" rx="4" />
          <rect x="-27" y="30" width="14" height="10" rx="4" />
          <rect x="-7" y="30" width="14" height="10" rx="4" />
        </g>
        <rect x="13" y="16" width="14" height="24" rx="5" fill={HONEY} />
      </>
    ),
    faceY: -16
  },
  paper: {
    art: (
      <>
        <path d="M-26 -45h38l24 23v57a10 10 0 0 1 -10 10h-52a10 10 0 0 1 -10 -10v-70a10 10 0 0 1 10 -10z" fill="#fff" />
        <path d="M12 -45l24 23h-16a8 8 0 0 1 -8 -8z" fill={ROSE} />
        <path d="M-26 27h38M-26 36h26" stroke={OAT} strokeWidth="4" strokeLinecap="round" />
        <path d="M-25 -28l4 4l8 -9" stroke={WINE} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </>
    ),
    faceY: 2
  },
  jollof: {
    art: (
      <>
        <path d="M-40 -2Q-34 -40 0 -40Q34 -40 40 -2Z" fill="#C4552D" />
        <g fill={HONEY}>
          <ellipse cx="-20" cy="-18" rx="5" ry="2.5" transform="rotate(-24 -20 -18)" />
          <ellipse cx="4" cy="-30" rx="5" ry="2.5" transform="rotate(12 4 -30)" />
          <ellipse cx="22" cy="-15" rx="5" ry="2.5" transform="rotate(34 22 -15)" />
          <ellipse cx="-6" cy="-19" rx="5" ry="2.5" transform="rotate(-8 -6 -19)" />
        </g>
        <path d="M-46 -6h92Q44 44 0 44Q-44 44 -46 -6Z" fill={ROSE} />
        <rect x="-48" y="-10" width="96" height="10" rx="5" fill={WINE} />
      </>
    ),
    faceY: 18
  },
  mug: {
    art: (
      <>
        <path d="M30 -14h6a14 14 0 0 1 0 32h-8" stroke={CRUST} strokeWidth="9" fill="none" />
        <rect x="-40" y="-32" width="72" height="74" rx="16" fill={HONEY} />
        <ellipse cx="-4" cy="-31" rx="36" ry="9" fill="#F7E6BF" />
        <ellipse cx="-4" cy="-30" rx="29" ry="6" fill="#5B3420" />
      </>
    ),
    faceY: 7
  },
  eraser: {
    art: (
      <>
        <rect x="-44" y="-34" width="88" height="68" rx="20" fill={WINE} />
        <path d="M-24 -34h48a20 20 0 0 1 20 20v28a20 20 0 0 1 -20 20h-48z" fill={ROSE} />
      </>
    ),
    faceY: 0
  }
};

export function Buddy({
  kind,
  mood = 'happy',
  className = '',
  style
}: {
  kind: BuddyKind;
  mood?: BuddyMood;
  className?: string;
  style?: React.CSSProperties;
}) {
  const body = BODIES[kind];
  return (
    <svg viewBox="-50 -50 100 100" aria-hidden="true" className={`overflow-visible ${className}`} style={style}>
      {body.art}
      {/* The mug, eraser and book are not symmetrical, so their faces sit off the middle. */}
      <g transform={`translate(${{ mug: -4, eraser: 9, book: -1 }[kind as string] ?? 0} 0)`}>
        <Face mood={mood} y={body.faceY} scale={body.faceScale} />
      </g>
    </svg>
  );
}
