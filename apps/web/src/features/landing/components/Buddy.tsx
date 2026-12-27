export type BuddyKind = 'book' | 'puff' | 'clock' | 'calc' | 'paper' | 'jollof' | 'mug' | 'eraser';
export type BuddyMood = 'happy' | 'smug' | 'shock' | 'worried' | 'sleepy';

const INK = '#1D1917';
const CREAM = '#FFF9EA';

const MOUTHS: Record<BuddyMood, React.ReactNode> = {
  happy: <path d="M-8 9Q0 20 8 9Z" fill={INK} />,
  smug: <path d="M-7 11Q2 17 9 8" />,
  shock: <ellipse cx="0" cy="13" rx="4.5" ry="6" fill={INK} />,
  worried: <path d="M-8 14Q-4 9 0 13T8 12" />,
  sleepy: <path d="M-4 12Q0 15 4 12" />
};

/** Pupils follow --look-x and --look-y (-1 to 1) when a parent sets them. */
function Face({ mood, y = 0, scale = 1 }: { mood: BuddyMood; y?: number; scale?: number }) {
  return (
    <g transform={`translate(0 ${y}) scale(${scale})`} fill="none" stroke={INK} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
      {mood === 'sleepy' ? (
        <path d="M-17 -3Q-12 2 -7 -3M7 -3Q12 2 17 -3" />
      ) : (
        <>
          <g className="buddy-eyes" stroke="none">
            <circle cx="-12" cy="-4" r="8" fill="#fff" />
            <circle cx="12" cy="-4" r="8" fill="#fff" />
            <g className="buddy-pupils" fill={INK}>
              <circle cx="-12" cy="-4" r="4.2" />
              <circle cx="12" cy="-4" r="4.2" />
            </g>
          </g>
          {mood === 'smug' ? <path d="M-19 -15L-7 -12M7 -17Q13 -21 19 -17" /> : null}
          {mood === 'worried' ? <path d="M-19 -14L-9 -18M9 -18L19 -14" /> : null}
        </>
      )}
      {MOUTHS[mood]}
    </g>
  );
}

const BODIES: Record<BuddyKind, { art: React.ReactNode; faceY?: number; faceScale?: number }> = {
  book: {
    art: (
      <>
        <rect x="-38" y="-44" width="78" height="88" rx="12" fill="#6E1F2D" />
        <rect x="-32" y="32" width="70" height="9" rx="4" fill={CREAM} />
        <rect x="-38" y="-44" width="74" height="78" rx="12" fill="#B5384D" />
        <path d="M18 -44h11v28l-5.5 -6l-5.5 6z" fill="#FFC53D" />
      </>
    ),
    faceY: 0
  },
  puff: {
    art: (
      <>
        <circle r="46" fill="#C9772B" />
        <circle r="41" cx="-2" cy="-3" fill="#E29A45" />
        <path d="M-30 -20Q-22 -34 -8 -36" stroke="#F6C67F" strokeWidth="6" strokeLinecap="round" fill="none" />
        <g fill="#B9661F">
          <circle cx="28" cy="16" r="2.5" />
          <circle cx="20" cy="27" r="2" />
          <circle cx="-27" cy="20" r="2.5" />
        </g>
      </>
    )
  },
  clock: {
    art: (
      <>
        <circle cx="-26" cy="-34" r="13" fill="#1B4DB3" />
        <circle cx="26" cy="-34" r="13" fill="#1B4DB3" />
        <path d="M-24 34L-32 46M24 34L32 46" stroke="#1B4DB3" strokeWidth="9" strokeLinecap="round" />
        <circle r="41" fill="#2F6FE4" />
        <circle r="32" fill={CREAM} />
        <g stroke="#2F6FE4" strokeWidth="3.5" strokeLinecap="round">
          <path d="M0 -28v4M0 28v-3M-28 0h3M28 0h-3" />
        </g>
      </>
    ),
    faceScale: 0.86
  },
  calc: {
    art: (
      <>
        <rect x="-35" y="-46" width="70" height="92" rx="14" fill="#1F8A5B" />
        <rect x="-28" y="-39" width="56" height="48" rx="9" fill="#C8F2D0" />
        <g fill={CREAM}>
          <rect x="-27" y="16" width="14" height="10" rx="4" />
          <rect x="-7" y="16" width="14" height="10" rx="4" />
          <rect x="-27" y="30" width="14" height="10" rx="4" />
          <rect x="-7" y="30" width="14" height="10" rx="4" />
        </g>
        <rect x="13" y="16" width="14" height="24" rx="5" fill="#FF7B47" />
      </>
    ),
    faceY: -16,
    faceScale: 0.88
  },
  paper: {
    art: (
      <>
        <path d="M-26 -45h38l24 23v57a10 10 0 0 1 -10 10h-52a10 10 0 0 1 -10 -10v-70a10 10 0 0 1 10 -10z" fill="#fff" />
        <path d="M12 -45l24 23h-16a8 8 0 0 1 -8 -8z" fill="#E7D9F7" />
        <path d="M-26 27h38M-26 36h26" stroke="#CDB6EA" strokeWidth="4" strokeLinecap="round" />
        <path d="M-25 -28l4 4l8 -9" stroke="#1F8A5B" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </>
    )
  },
  jollof: {
    art: (
      <>
        <path d="M-40 -2Q-34 -40 0 -40Q34 -40 40 -2Z" fill="#F0642B" />
        <g fill="#FFB45C">
          <ellipse cx="-20" cy="-18" rx="5" ry="2.5" transform="rotate(-24 -20 -18)" />
          <ellipse cx="4" cy="-30" rx="5" ry="2.5" transform="rotate(12 4 -30)" />
          <ellipse cx="22" cy="-15" rx="5" ry="2.5" transform="rotate(34 22 -15)" />
        </g>
        <circle cx="-8" cy="-22" r="4" fill="#1F8A5B" />
        <circle cx="14" cy="-24" r="3.5" fill="#1F8A5B" />
        <path d="M-46 -6h92Q44 44 0 44Q-44 44 -46 -6Z" fill="#7B4FD0" />
        <rect x="-48" y="-10" width="96" height="10" rx="5" fill="#9A73E4" />
      </>
    ),
    faceY: 18,
    faceScale: 0.82
  },
  mug: {
    art: (
      <>
        <path d="M30 -14h6a14 14 0 0 1 0 32h-8" stroke="#E0467C" strokeWidth="9" fill="none" />
        <rect x="-40" y="-32" width="72" height="74" rx="16" fill="#FF6E9F" />
        <ellipse cx="-4" cy="-31" rx="36" ry="9" fill="#FFD0E0" />
        <ellipse cx="-4" cy="-30" rx="29" ry="6" fill="#6B3A22" />
      </>
    ),
    faceY: 8,
    faceScale: 0.95
  },
  eraser: {
    art: (
      <>
        <rect x="-44" y="-34" width="88" height="68" rx="20" fill="#FFF" />
        <path d="M-24 -34h48a20 20 0 0 1 20 20v28a20 20 0 0 1 -20 20h-48z" fill="#39B7C9" />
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
      <Face mood={mood} y={body.faceY} scale={body.faceScale} />
    </svg>
  );
}
