export const LAST_STAGE = 3;

/**
 * Which stage one turn of the wheel should land on, or null to let the page scroll normally.
 * `start` is where the section pins, `step` the scroll distance between stages.
 */
export function wheelTarget(y: number, delta: number, start: number, step: number): number | null {
  const end = start + LAST_STAGE * step;
  const at = Math.round((y - start) / step);
  if (delta > 0) {
    if (y < start - 1) return y + delta >= start ? 0 : null;
    return y < end - 1 ? Math.min(LAST_STAGE, at + 1) : null;
  }
  if (delta < 0) {
    if (y > end + 1) return y + delta <= end ? LAST_STAGE : null;
    return y > start + 1 ? Math.max(0, at - 1) : null;
  }
  return null;
}
