/** Page numbers to show, with 'gap' where some are skipped: 1 … 4 5 6 … 20. */
export function pageWindow(current: number, total: number): (number | 'gap')[] {
  const keep = new Set([1, total, current - 1, current, current + 1]);
  const pages = Array.from({ length: total }, (_, i) => i + 1).filter((p) => total <= 5 || keep.has(p));
  return pages.flatMap((p, i) => (i > 0 && p - pages[i - 1]! > 1 ? ['gap' as const, p] : [p]));
}
