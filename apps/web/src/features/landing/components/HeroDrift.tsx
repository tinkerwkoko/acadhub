import { useEffect, useRef } from 'react';

const LINE = { stroke: 'var(--color-oxblood)', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const WINE = 'var(--color-wine)';
const PINK = 'var(--color-wineMuted)';
const PAPER = '#fff';

const PLANE = (
  <svg viewBox="0 0 160 116" fill="none" {...LINE}>
    <path d="M6 106 C30 112 54 102 52 84 C50 70 30 72 33 86 C37 102 66 96 84 80" stroke={WINE} strokeDasharray="1 9" strokeWidth={4} />
    <path d="M152 12 L92 62 L95 92 L107 74 Z" fill={WINE} />
    <path d="M152 12 L54 44 L92 62 Z" fill={PAPER} />
    <path d="M152 12 L92 62 L128 82 Z" fill={PINK} />
  </svg>
);

const BOOK = (
  <svg viewBox="0 0 140 100" fill="none" {...LINE}>
    <path d="M4 26 V90 C28 82 54 84 70 95 C86 84 112 82 136 90 V26 Z" fill={WINE} />
    <path d="M70 24 C54 9 28 9 12 16 V79 C30 73 54 75 70 87 Z" fill={PAPER} />
    <path d="M70 24 C86 9 112 9 128 16 V79 C110 73 86 75 70 87 Z" fill={PAPER} />
    <path d="M25 32 C36 29 48 31 57 37 M25 46 C36 43 48 45 57 51 M25 60 C33 58 40 58 46 61" stroke={PINK} strokeWidth={4} />
    <path d="M83 37 C92 31 104 29 115 32 M83 51 C92 45 104 43 115 46" stroke={PINK} strokeWidth={4} />
  </svg>
);

const PENCIL = (
  <svg viewBox="0 0 150 40" fill="none" {...LINE}>
    <path d="M22 6 H14 C2 6 2 34 14 34 H22 Z" fill={PINK} />
    <path d="M22 6 H34 V34 H22 Z" fill="var(--color-oatDeep)" />
    <path d="M34 6 H112 V34 H34 Z" fill={WINE} />
    <path d="M34 20 H112" />
    <path d="M112 6 L146 20 L112 34 Z" fill={PAPER} />
    <path d="M136 16 L146 20 L136 24 Z" fill="var(--color-oxblood)" />
  </svg>
);

const HEADPHONES = (
  <svg viewBox="0 0 110 104" fill="none" {...LINE}>
    <path d="M18 66 V52 A37 37 0 0 1 92 52 V66" strokeWidth={15} />
    <path d="M18 66 V52 A37 37 0 0 1 92 52 V66" stroke={PINK} strokeWidth={9} />
    <rect x="6" y="58" width="26" height="42" rx="12" fill={WINE} />
    <rect x="78" y="58" width="26" height="42" rx="12" fill={WINE} />
  </svg>
);

/** 5.00 is the top of the Nigerian grade point scale. */
const CALCULATOR = (
  <svg viewBox="0 0 92 122" fill="none" {...LINE}>
    <rect x="3" y="3" width="86" height="116" rx="16" fill={PINK} />
    <rect x="14" y="15" width="64" height="30" rx="7" fill={PAPER} />
    <text x="71" y="38" textAnchor="end" fontSize="22" fontWeight="700" fill="var(--color-oxblood)" stroke="none">
      5.00
    </text>
    {[22, 46, 70].map((x) => [60, 80, 100].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="6.5" fill={x === 70 && y === 100 ? WINE : PAPER} strokeWidth={2.5} />))}
  </svg>
);

const MUG = (
  <svg viewBox="0 0 112 116" fill="none" {...LINE}>
    <path d="M34 28 C26 20 42 14 34 5 M56 28 C48 20 64 14 56 5" stroke={WINE} strokeWidth={4} />
    <path d="M80 54 H90 C110 54 110 88 90 88 H78" strokeWidth={13} />
    <path d="M80 54 H90 C110 54 110 88 90 88 H78" stroke={PAPER} strokeWidth={7} />
    <path d="M8 40 H82 V92 C82 104 75 112 63 112 H27 C15 112 8 104 8 92 Z" fill={PAPER} />
    <path d="M9.5 62 H80.5 V82 H9.5 Z" fill={WINE} stroke="none" />
  </svg>
);

const SIDES = [
  { side: 'left', items: { plane: PLANE, book: BOOK, pencil: PENCIL } },
  { side: 'right', items: { headphones: HEADPHONES, calculator: CALCULATOR, mug: MUG } }
];

/** Study things drifting either side of the headline, leaning a little towards the mouse. Decoration only. */
export function HeroDrift() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    const hero = el?.parentElement;
    if (!el || !hero || !window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) return;
    const move = (e: PointerEvent) => {
      el.style.setProperty('--lean-x', String(e.clientX / window.innerWidth - 0.5));
      el.style.setProperty('--lean-y', String(e.clientY / window.innerHeight - 0.5));
    };
    hero.addEventListener('pointermove', move, { passive: true });
    return () => hero.removeEventListener('pointermove', move);
  }, []);

  return (
    <div ref={ref} aria-hidden="true" className="hero-drift">
      {SIDES.map(({ side, items }) => (
        <div key={side} className={`drift-side drift-${side}`}>
          {Object.entries(items).map(([name, art]) => (
            <span key={name} data-name={name} className="drift">
              <span className="drift-bob">{art}</span>
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
