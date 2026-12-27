import { describe, expect, it } from 'vitest';
import { pageWindow } from './pagination';

describe('pageWindow', () => {
  it('lists every page while there are few', () => {
    expect(pageWindow(2, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageWindow(1, 1)).toEqual([1]);
  });

  it('stays short when the catalogue grows', () => {
    expect(pageWindow(1, 40)).toEqual([1, 2, 'gap', 40]);
    expect(pageWindow(20, 40)).toEqual([1, 'gap', 19, 20, 21, 'gap', 40]);
    expect(pageWindow(40, 40)).toEqual([1, 'gap', 39, 40]);
  });
});
