import { describe, expect, it } from 'vitest';
import { wheelTarget } from './semesterScroll';

const at = (y: number, delta: number) => wheelTarget(y, delta, 1000, 500);

describe('wheelTarget', () => {
  it('moves one stage per scroll, down and up', () => {
    expect([at(1000, 100), at(1500, 100), at(2000, 100)]).toEqual([1, 2, 3]);
    expect([at(2500, -100), at(2000, -100), at(1500, -100)]).toEqual([2, 1, 0]);
  });
  it('catches the visitor at the first and last stage on the way in', () => {
    expect(at(950, 100)).toBe(0);
    expect(at(2560, -100)).toBe(3);
  });
  it('leaves the page alone outside the section and on the way out', () => {
    expect([at(500, 100), at(3000, -100), at(2500, 100), at(1000, -100)]).toEqual([null, null, null, null]);
  });
});
