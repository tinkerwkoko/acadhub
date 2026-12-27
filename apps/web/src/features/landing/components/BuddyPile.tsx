import { useCallback, useEffect, useRef, useState } from 'react';
import { Buddy, type BuddyKind, type BuddyMood } from './Buddy';
import { STEP, isResting, stepBalls, type Ball } from './buddyPhysics';

const CAST: { kind: BuddyKind; mood: BuddyMood; size: number; says: string[] }[] = [
  { kind: 'book', mood: 'smug', size: 1.1, says: ['Open me. I dare you.', 'I miss you.'] },
  { kind: 'jollof', mood: 'happy', size: 1.06, says: ['One topic, then me.', 'Party jollof after exams.'] },
  { kind: 'clock', mood: 'shock', size: 1, says: ['25 minutes. Go!', 'Is that the time?!'] },
  { kind: 'puff', mood: 'happy', size: 0.86, says: ['Brain food.', 'Five for the pod?'] },
  { kind: 'calc', mood: 'smug', size: 1.06, says: ['Show your workings.', 'I only do the easy part.'] },
  { kind: 'mug', mood: 'sleepy', size: 0.94, says: ['8am lecture? Abeg.', 'Five more minutes…'] },
  { kind: 'paper', mood: 'worried', size: 1.04, says: ['Question 1 is compulsory.', 'I may come out again.'] },
  { kind: 'eraser', mood: 'happy', size: 0.84, says: ['Mistakes? What mistakes?', 'No wahala, start again.'] },
  { kind: 'bag', mood: 'happy', size: 0.98, says: ['Everything is in here. Somewhere.', 'New semester, new me.'] },
  { kind: 'clock', mood: 'happy', size: 0.8, says: ['You have time.', 'Tick tock.'] }
];

/** Study characters that drop in, pile up, and can be dragged, thrown and poked. Purely for fun. */
export function BuddyPile() {
  const boxRef = useRef<HTMLDivElement>(null);
  const nodes = useRef<(HTMLDivElement | null)[]>([]);
  const bubbleRef = useRef<HTMLParagraphElement>(null);
  const balls = useRef<Ball[]>([]);
  const held = useRef(-1);
  const size = useRef({ w: 0, h: 0 });
  const wake = useRef<() => void>(() => {});
  const speakingRef = useRef(-1);
  const [count, setCount] = useState(0);
  const [speech, setSpeech] = useState<{ who: number; text: string } | null>(null);

  const paint = useCallback(() => {
    balls.current.forEach((b, i) => {
      const node = nodes.current[i];
      if (node) node.style.transform = `translate3d(${b.x - b.r}px, ${b.y - b.r}px, 0) rotate(${b.angle}rad)`;
    });
    const talker = balls.current[speakingRef.current];
    const bubble = bubbleRef.current;
    if (talker && bubble) {
      const half = bubble.offsetWidth / 2;
      const x = Math.min(Math.max(talker.x, half + 8), size.current.w - half - 8);
      bubble.style.transform = `translate3d(${x - half}px, ${talker.y - talker.r - bubble.offsetHeight - 10}px, 0)`;
    }
  }, []);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    let last = 0;
    let onScreen = true;
    let calm = 0;

    const tick = (now: number) => {
      frame = 0;
      let left = Math.min((now - last) / 1000, 0.04);
      last = now;
      while (left > 0) {
        stepBalls(balls.current, size.current.w, size.current.h, held.current);
        left -= STEP;
      }
      paint();
      calm = isResting(balls.current) && held.current < 0 ? calm + 1 : 0;
      if (onScreen && calm < 40) frame = requestAnimationFrame(tick);
    };
    wake.current = () => {
      calm = 0;
      if (frame || !onScreen) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const layout = () => {
      const w = box.clientWidth;
      const h = box.clientHeight;
      const first = size.current.w === 0;
      const base = Math.max(38, Math.min(70, w * 0.049, h * 0.1));
      const n = w < 640 ? 7 : w < 1100 ? 8 : CAST.length;
      size.current = { w, h };
      if (first || balls.current.length !== n) {
        balls.current = CAST.slice(0, n).map((c, i) => ({
          x: ((i + 0.5) / n) * w + (i % 2 ? 14 : -14),
          y: -120 - ((i * 5) % n) * 90,
          vx: ((i * 37) % 9) * 30 - 120,
          vy: 0,
          angle: ((i * 13) % 7) / 3 - 1,
          spin: 0,
          r: base * c.size
        }));
        setCount(n);
      } else {
        balls.current.forEach((b, i) => {
          b.r = base * CAST[i]!.size;
        });
      }
      balls.current.forEach((b, i) => {
        const node = nodes.current[i];
        if (node) node.style.width = node.style.height = `${b.r * 2}px`;
      });
      if (still) {
        for (let i = 0; i < 900; i++) stepBalls(balls.current, w, h);
        paint();
      } else {
        wake.current();
      }
    };

    const resize = new ResizeObserver(layout);
    resize.observe(box);
    const seen = new IntersectionObserver(([entry]) => {
      onScreen = Boolean(entry?.isIntersecting);
      if (onScreen && !still) wake.current();
    });
    seen.observe(box);

    const look = (e: PointerEvent) => {
      if (!onScreen) return;
      const area = box.getBoundingClientRect();
      balls.current.forEach((b, i) => {
        const dx = e.clientX - area.left - b.x;
        const dy = e.clientY - area.top - b.y;
        const reach = Math.max(1, Math.hypot(dx, dy) / 3);
        const angle = Math.atan2(dy, dx) - b.angle;
        const pull = Math.min(1, reach / 20);
        nodes.current[i]?.style.setProperty('--look-x', String(Math.cos(angle) * pull));
        nodes.current[i]?.style.setProperty('--look-y', String(Math.sin(angle) * pull));
      });
    };
    window.addEventListener('pointermove', look, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      seen.disconnect();
      window.removeEventListener('pointermove', look);
    };
  }, [paint]);

  // Nodes appear after the first layout, so size them once they exist.
  useEffect(() => {
    balls.current.forEach((b, i) => {
      const node = nodes.current[i];
      if (node) node.style.width = node.style.height = `${b.r * 2}px`;
    });
    paint();
  }, [count, paint]);

  useEffect(() => {
    speakingRef.current = speech?.who ?? -1;
    paint();
    if (!speech) return;
    const id = window.setTimeout(() => setSpeech(null), 2600);
    return () => window.clearTimeout(id);
  }, [speech, paint]);

  const poke = (i: number) => {
    const b = balls.current[i];
    if (!b) return;
    const lines = CAST[i]!.says;
    b.vy = -760;
    b.vx += (Math.random() - 0.5) * 260;
    b.spin += (Math.random() - 0.5) * 14;
    setSpeech((prev) => ({ who: i, text: prev?.who === i && prev.text === lines[0] ? lines[1]! : lines[0]! }));
    wake.current();
  };

  const startDrag = (i: number, e: React.PointerEvent<HTMLDivElement>) => {
    const node = e.currentTarget;
    const box = boxRef.current;
    const b = balls.current[i];
    if (!box || !b || held.current >= 0 || e.button !== 0) return;
    const area = box.getBoundingClientRect();
    const grabX = e.clientX - area.left - b.x;
    const grabY = e.clientY - area.top - b.y;
    let prev = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    let moved = 0;
    node.setPointerCapture(e.pointerId);
    held.current = i;
    b.vx = b.vy = 0;

    const move = (ev: PointerEvent) => {
      const now = box.getBoundingClientRect();
      const dt = Math.max(ev.timeStamp - prev.t, 8) / 1000;
      const cap = (v: number) => Math.max(-1500, Math.min(1500, v));
      b.vx = cap((ev.clientX - prev.x) / dt);
      b.vy = cap((ev.clientY - prev.y) / dt);
      moved += Math.hypot(ev.clientX - prev.x, ev.clientY - prev.y);
      prev = { x: ev.clientX, y: ev.clientY, t: ev.timeStamp };
      b.x = Math.min(Math.max(ev.clientX - now.left - grabX, b.r), size.current.w - b.r);
      b.y = Math.min(Math.max(ev.clientY - now.top - grabY, b.r), size.current.h - b.r);
      paint();
      wake.current();
    };
    const end = (ev: PointerEvent) => {
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', end);
      node.removeEventListener('pointercancel', end);
      held.current = -1;
      if (ev.timeStamp - prev.t > 90) b.vx = b.vy = 0;
      if (ev.type === 'pointerup' && moved < 8) poke(i);
      else wake.current();
    };
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', end);
    node.addEventListener('pointercancel', end);
  };

  const shake = () => {
    balls.current.forEach((b) => {
      b.vy = -700 - Math.random() * 700;
      b.vx = (Math.random() - 0.5) * 1100;
      b.spin = (Math.random() - 0.5) * 20;
    });
    wake.current();
  };

  return (
    <>
      <div ref={boxRef} aria-hidden="true" className="absolute inset-0 pointer-events-none">
        {CAST.slice(0, count).map((c, i) => (
          <div
            key={i}
            ref={(node) => {
              nodes.current[i] = node;
            }}
            onPointerDown={(e) => startDrag(i, e)}
            className="buddy-drag absolute left-0 top-0 pointer-events-auto"
          >
            <Buddy kind={c.kind} mood={speech?.who === i ? 'happy' : c.mood} className="w-full h-full" />
          </div>
        ))}
        <p
          ref={bubbleRef}
          className={`absolute left-0 top-0 z-10 whitespace-nowrap rounded-full bg-ink px-4 py-2 text-sm font-semibold text-body transition-opacity ${speech ? 'opacity-100' : 'opacity-0'}`}
        >
          {speech?.text}
        </p>
      </div>
      <button type="button" onClick={shake} className="btn btn-sm btn-quiet absolute right-4 top-4 z-10 hidden sm:inline-flex">
        Shake the table
      </button>
    </>
  );
}
