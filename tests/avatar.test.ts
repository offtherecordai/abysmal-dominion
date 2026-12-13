// Avatars: byte checks (magic numbers, metadata stripped, animation refused), the portrait command, and the
// server's flow (auto-approved on upload; three reports hide a photo and send it to the owners' review queue).
import { describe, expect, it } from 'vitest';
import { AVATAR_PNG_PREFIX, AVATAR_PREFIX, b64decode, b64encode, cleanAvatarUpload, cleanPng, cleanWebp, ownAvatar, publicAvatar } from '../src/core/avatar';
import { runCommand } from '../src/core/commands';
import { newGame } from '../src/core/state';
import { handleLoad, setupLeaderboards } from '../server/src/game';
import { handleAvatarQueue, handleAvatarReport, handleAvatarReview, handleAvatarSet } from '../server/src/avatar';
import { handleDev, handlePactCreate, handlePactJoin, handlePacts } from '../server/src/social';
import { FakeNakama, ctxFor } from './fakeNakama';

const T0 = 1_700_000_000_000;
const logger = { info() {}, warn() {}, error() {}, debug() {} };
const A = 'aaaaaaaa-0000-4000-8000-000000000001', B = 'bbbbbbbb-0000-4000-8000-000000000002', C = 'cccccccc-0000-4000-8000-000000000003', OWNER = 'eeeeeeee-0000-4000-8000-000000000005';

const ascii = (t: string) => [...t].map((c) => c.charCodeAt(0));
const le32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
const chunk = (id: string, data: number[]) => [...ascii(id), ...le32(data.length), ...data, ...(data.length & 1 ? [0] : [])];
function webp(...chunks: number[][]): Uint8Array {
  const body = [...ascii('WEBP'), ...chunks.flat()];
  return new Uint8Array([...ascii('RIFF'), ...le32(body.length), ...body]);
}
const be32 = (n: number) => [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
const pchunk = (id: string, data: number[]) => [...be32(data.length), ...ascii(id), ...data, 0, 0, 0, 0];
const png = (...chunks: number[][]) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunks.flat()]);
const VP8L = chunk('VP8L', Array.from({ length: 40 }, (_, i) => i));
const url = (b: Uint8Array) => AVATAR_PREFIX + b64encode(b);

describe('avatar bytes', () => {
  it('base64 round trip', () => {
    const b = new Uint8Array(Array.from({ length: 257 }, (_, i) => (i * 37) & 255));
    expect([...b64decode(b64encode(b))!]).toEqual([...b]);
    expect(b64decode('not base64!')).toBeNull();
  });
  it('WebP: magic bytes checked, EXIF and XMP stripped, animation refused', () => {
    const withExif = webp(chunk('VP8X', [0x0c, 0, 0, 0, 127, 0, 0, 127, 0, 0]), VP8L, chunk('EXIF', ascii('GPS 51.5N 0.1W')), chunk('XMP ', ascii('<x/>')));
    const c = cleanWebp(withExif);
    expect(c.ok).toBe(true);
    const out = (c as { bytes: Uint8Array }).bytes;
    const text = String.fromCharCode(...out);
    expect(text).not.toContain('EXIF'); expect(text).not.toContain('GPS'); expect(text).not.toContain('XMP');
    expect(out[20] & 0x0c).toBe(0); // the extended header no longer announces EXIF/XMP
    expect(cleanWebp(webp(chunk('ANIM', [0, 0, 0, 0, 0, 0])))).toMatchObject({ ok: false, reason: /Animated/ });
    expect(cleanWebp(new Uint8Array([...ascii('GIF89a'), ...new Array(30).fill(0)]))).toMatchObject({ ok: false });
    expect(cleanWebp(webp(chunk('ICCP', [1, 2, 3])))).toMatchObject({ ok: false }); // metadata only, no picture
  });
  it('PNG: text and EXIF chunks removed, APNG refused', () => {
    const ihdr = pchunk('IHDR', [0, 0, 0, 8, 0, 0, 0, 8, 8, 2, 0, 0, 0]);
    const p = png(ihdr, pchunk('tEXt', ascii('Author\0Someone')), pchunk('eXIf', ascii('GPS')), pchunk('IDAT', [1, 2, 3, 4]), pchunk('IEND', []));
    const c = cleanPng(p);
    expect(c.ok).toBe(true);
    const text = String.fromCharCode(...(c as { bytes: Uint8Array }).bytes);
    expect(text).not.toContain('Someone'); expect(text).not.toContain('GPS');
    expect(cleanPng(png(ihdr, pchunk('acTL', [0, 0, 0, 1, 0, 0, 0, 0]), pchunk('IDAT', [1]), pchunk('IEND', [])))).toMatchObject({ ok: false, reason: /Animated/ });
    expect(cleanAvatarUpload(AVATAR_PNG_PREFIX + b64encode(p)).ok).toBe(true);
  });
  it('only image data URLs pass; oversized uploads are refused', () => {
    expect(cleanAvatarUpload('data:text/html;base64,PGgxPg==')).toMatchObject({ ok: false });
    expect(cleanAvatarUpload('https://example.com/x.webp')).toMatchObject({ ok: false });
    expect(cleanAvatarUpload(AVATAR_PREFIX + 'A'.repeat(90_000))).toMatchObject({ ok: false, reason: /too large/ });
    expect(cleanAvatarUpload(url(webp(VP8L))).ok).toBe(true);
  });
  it('portraits are a validated command', () => {
    const s = newGame(T0);
    expect(runCommand(s, { t: 'avatar', a: ['p:03'] }).ok).toBe(true);
    expect(publicAvatar(s)).toBe('p:03');
    expect(runCommand(s, { t: 'avatar', a: ['javascript:alert(1)'] }).ok).toBe(false);
  });
});

describe('avatar review on the server', () => {
  const setup = () => {
    const nk = new FakeNakama(); setupLeaderboards(nk, logger);
    const now = () => T0, dev = { ALLOW_DEV_RESET: 'true', OWNER_USER_IDS: `${A};${B};${C}` };
    for (const id of [A, B, C, OWNER]) handleLoad(ctxFor(id, dev), nk, now);
    handleDev(ctxFor(A, dev), nk, JSON.stringify({ crystals: 1000 }), now);
    handlePactCreate(ctxFor(A), nk, JSON.stringify({ name: 'Founding Fathers', tag: 'USA' }), now);
    handlePactJoin(ctxFor(B), nk, JSON.stringify({ id: handlePacts(ctxFor(B), nk, now).open[0].id }), now);
    return { nk, now, owner: ctxFor(OWNER, { OWNER_USER_IDS: OWNER }) };
  };
  const rosterAvatar = (nk: FakeNakama, now: () => number) => handlePacts(ctxFor(B), nk, now).mine!.roster.find((r) => r.id === A)?.avatar;

  it('an upload that passes the checks shows to everyone at once, stripped of metadata', () => {
    const { nk, now, owner } = setup();
    handleAvatarSet(ctxFor(A), nk, JSON.stringify({ portrait: 'p:05' }), now, logger);
    const up = handleAvatarSet(ctxFor(A), nk, JSON.stringify({ image: url(webp(VP8L, chunk('EXIF', ascii('GPS')))) }), now, logger);
    expect(up.result.ok).toBe(true);
    const a = handleLoad(ctxFor(A), nk, now).state;
    expect(a.avatarStatus).toBe('ok');
    expect(String(a.avatarImg)).not.toContain(b64encode(new Uint8Array(ascii('GPS'))).slice(0, 3) + 'EXIF');
    expect(ownAvatar(a)).toBe(a.avatarImg);
    expect(rosterAvatar(nk, now)).toMatch(/^data:image\/webp;base64,/); // others see it straight away
    expect(() => handleAvatarQueue(ctxFor(B), nk, now)).toThrow(/Owners only/);
    expect(handleAvatarQueue(owner, nk, now).list).toEqual([]); // nothing waits for review
    expect(handleAvatarSet(ctxFor(A), nk, JSON.stringify({ image: url(webp(VP8L)) }), now, logger).result).toMatchObject({ ok: false, reason: /few minutes/ });
    expect(handleAvatarSet(ctxFor(C), nk, JSON.stringify({ image: 'data:image/webp;base64,AAAA' }), now, logger).result.ok).toBe(false);
    // Picking a portrait deletes the photo from the save; the upload cooldown still holds.
    handleAvatarSet(ctxFor(A), nk, JSON.stringify({ portrait: 'p:07' }), now, logger);
    const back = handleLoad(ctxFor(A), nk, now).state;
    expect(back.avatarImg).toBeUndefined(); expect(back.avatarStatus).toBeUndefined(); expect(back.avatar).toBe('p:07');
    expect(rosterAvatar(nk, now)).toBe('p:07');
    expect(handleAvatarSet(ctxFor(A), nk, JSON.stringify({ image: url(webp(VP8L)) }), now, logger).result).toMatchObject({ ok: false, reason: /few minutes/ });
  });
  it('three reports from different commanders send a photo back to review; a rejection restores the portrait', () => {
    const { nk, now, owner } = setup();
    handleAvatarSet(ctxFor(A), nk, JSON.stringify({ portrait: 'p:02' }), now, logger);
    handleAvatarSet(ctxFor(A), nk, JSON.stringify({ image: url(webp(VP8L)) }), now, logger);
    for (const who of [B, B, C]) handleAvatarReport(ctxFor(who), nk, JSON.stringify({ userId: A }), now, logger);
    expect(handleLoad(ctxFor(A), nk, now).state.avatarStatus).toBe('ok'); // two different reporters so far
    handleAvatarReport(owner, nk, JSON.stringify({ userId: A }), now, logger);
    expect(handleLoad(ctxFor(A), nk, now).state.avatarStatus).toBe('pending');
    expect(rosterAvatar(nk, now)).toBe('p:02');
    expect(handleAvatarQueue(owner, nk, now).list.map((x) => x.userId)).toEqual([A]);
    handleAvatarReview(owner, nk, JSON.stringify({ userId: A, ok: false }), now, logger);
    const a = handleLoad(ctxFor(A), nk, now).state;
    expect(a.avatarImg).toBeUndefined(); expect(a.avatar).toBe('p:02');
  });
});
