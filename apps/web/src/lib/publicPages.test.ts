import { describe, expect, it } from 'vitest';
import { DEFAULT_TITLE, PUBLIC_PAGES, findPublicPage, titleForPath } from './publicPages';

describe('public pages', () => {
  it('gives every page its own path, title and description', () => {
    for (const key of ['path', 'title', 'description'] as const) {
      expect(new Set(PUBLIC_PAGES.map((page) => page[key])).size).toBe(PUBLIC_PAGES.length);
    }
  });

  it('finds a page with or without a trailing slash', () => {
    expect(findPublicPage('/about/')?.path).toBe('/about');
    expect(findPublicPage('/')?.path).toBe('/');
  });

  it('keeps the site title on signed-in, auth and unknown routes', () => {
    for (const path of ['/app/courses', '/auth/login', '/nope']) expect(titleForPath(path)).toBe(DEFAULT_TITLE);
  });
});
