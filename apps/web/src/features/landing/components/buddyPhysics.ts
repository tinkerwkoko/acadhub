export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  r: number;
}

const GRAVITY = 2200;
const BOUNCE = 0.38;
const STEP = 1 / 120;

/** One fixed step for circles in a box with an open top. `held` is moved by the pointer, not by gravity. */
export function stepBalls(balls: Ball[], width: number, height: number, held = -1): void {
  balls.forEach((b, i) => {
    if (i !== held) {
      b.vy += GRAVITY * STEP;
      b.x += b.vx * STEP;
      b.y += b.vy * STEP;
    }
    // A light pull back upright, so faces are easy to read once things settle.
    b.spin += (-Math.sin(b.angle) * 44 - b.spin * 2.4) * STEP;
    b.angle += b.spin * STEP;
  });

  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < balls.length; i++) {
      for (let j = i + 1; j < balls.length; j++) {
        const a = balls[i]!;
        const b = balls[j]!;
        const dx = b.x - a.x || 0.01;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const overlap = a.r + b.r - dist;
        if (overlap <= 0) continue;
        const nx = dx / dist;
        const ny = dy / dist;
        const aShare = i === held ? 0 : j === held ? 1 : 0.5;
        a.x -= nx * overlap * aShare;
        a.y -= ny * overlap * aShare;
        b.x += nx * overlap * (1 - aShare);
        b.y += ny * overlap * (1 - aShare);
        const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (closing >= 0) continue;
        const push = -closing * (closing < -60 ? 1 + BOUNCE : 1);
        a.vx -= nx * push * aShare;
        a.vy -= ny * push * aShare;
        b.vx += nx * push * (1 - aShare);
        b.vy += ny * push * (1 - aShare);
        const slide = (b.vx - a.vx) * -ny + (b.vy - a.vy) * nx;
        a.spin += (slide / a.r) * 0.04;
        b.spin += (slide / b.r) * 0.04;
      }
    }
    balls.forEach((b) => {
      if (b.x < b.r || b.x > width - b.r) {
        b.x = Math.min(Math.max(b.x, b.r), Math.max(b.r, width - b.r));
        b.vx *= -BOUNCE;
      }
      if (b.y > height - b.r) {
        b.y = height - b.r;
        b.vy = b.vy > 60 ? -b.vy * BOUNCE : 0;
        b.vx *= 0.985;
        b.spin += (b.vx / b.r - b.spin) * 0.06;
      }
    });
  }
}

export function isResting(balls: Ball[]): boolean {
  return balls.every((b) => Math.abs(b.vx) < 6 && Math.abs(b.vy) < 24 && Math.abs(b.spin) < 0.08);
}

export { STEP };
