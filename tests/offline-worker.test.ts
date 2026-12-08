import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const SW = readFileSync('public/sw.js', 'utf8');

describe('offline worker', () => {
  it('asks the server for the page on every launch, so an update shows the next time the game is opened', () => {
    const nav = SW.slice(SW.indexOf("req.mode === 'navigate'"));
    // Without this the browser may reuse its stored page for hours: the game server sets no time limit on it.
    expect(nav).toMatch(/fetch\(req\.url, \{ cache: 'no-cache'/);
    // With no connection the stored page still opens.
    expect(nav.slice(0, nav.indexOf('return;'))).toContain(".catch(() => caches.match('/'))");
  });
  it('fetches its own list of files fresh when it installs', () => {
    expect(SW).toContain("fetch('/', { cache: 'no-cache' })");
    expect(SW).toContain("fetch('/precache.json', { cache: 'no-cache' })");
  });
});
