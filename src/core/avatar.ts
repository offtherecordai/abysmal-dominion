// Commander avatars, shared by the client and the server.
// A commander shows a built-in portrait (`p:01` … `p:16`) or an uploaded picture (`custom`). An upload is a small
// WebP the client has already re-drawn on a canvas (which drops EXIF, GPS and every other metadata block). The
// server checks the bytes again (magic numbers, size, chunk list), strips any metadata chunk that slipped through
// and holds the picture as `pending` until a moderator approves it: until then everyone else sees the portrait.
import type { GameState } from './state';
import type { ActionResult } from './actions';

export const PORTRAIT_KEYS = Array.from({ length: 16 }, (_, i) => `p:${String(i + 1).padStart(2, '0')}`);
export const isPortraitKey = (k: unknown): k is string => typeof k === 'string' && PORTRAIT_KEYS.includes(k);
/** The largest upload accepted, in bytes (a 128-pixel square is about 6 KB as WebP, up to about 40 KB as PNG). */
export const AVATAR_MAX_BYTES = 48_000;
/** Uploads per commander: one every ten minutes. */
export const AVATAR_COOLDOWN_MS = 10 * 60_000;
export const AVATAR_PREFIX = 'data:image/webp;base64,';
/** Browsers that cannot encode WebP (Safari on iPhone) send a PNG instead. */
export const AVATAR_PNG_PREFIX = 'data:image/png;base64,';
export type AvatarStatus = 'pending' | 'ok' | 'rejected';

/** What other commanders see: an approved upload, else the chosen (or last chosen) portrait. */
export function publicAvatar(s: Pick<GameState, 'avatar' | 'avatarImg' | 'avatarStatus' | 'avatarPortrait'>): string | undefined {
  if (s.avatar === 'custom' && s.avatarStatus === 'ok' && s.avatarImg) return s.avatarImg;
  if (isPortraitKey(s.avatar)) return s.avatar;
  return isPortraitKey(s.avatarPortrait) ? s.avatarPortrait : undefined;
}
/** What you see of yourself: your upload as soon as you make it, even while it waits for review. */
export function ownAvatar(s: Pick<GameState, 'avatar' | 'avatarImg' | 'avatarStatus' | 'avatarPortrait'>): string | undefined {
  if (s.avatar === 'custom' && s.avatarImg && s.avatarStatus !== 'rejected') return s.avatarImg;
  return publicAvatar(s);
}
/** Pick a built-in portrait (a command: it runs the same on the client and the server). */
export function setPortrait(s: GameState, key: string): ActionResult {
  if (!isPortraitKey(key)) return { ok: false, reason: 'Pick a portrait' };
  // Going back to a portrait deletes the uploaded photo: nothing of it stays on the save (avatarAt keeps the cooldown).
  s.avatar = key; s.avatarPortrait = key; delete s.avatarImg; delete s.avatarStatus;
  return { ok: true };
}

// ---------------- Bytes: base64 and WebP checks (no DOM, no Node: the Nakama runtime runs this too) ----------------
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_INDEX: Record<string, number> = Object.fromEntries([...B64].map((c, i) => [c, i]));
export function b64decode(text: string): Uint8Array | null {
  const t = text.replace(/=+$/, '');
  if (!/^[A-Za-z0-9+/]*$/.test(t) || t.length % 4 === 1) return null;
  const out = new Uint8Array(Math.floor((t.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < t.length; i += 4) {
    const n = (B64_INDEX[t[i]] << 18) | (B64_INDEX[t[i + 1]] << 12) | ((B64_INDEX[t[i + 2]] ?? 0) << 6) | (B64_INDEX[t[i + 3]] ?? 0);
    out[o++] = (n >> 16) & 255;
    if (i + 2 < t.length) out[o++] = (n >> 8) & 255;
    if (i + 3 < t.length) out[o++] = n & 255;
  }
  return out.subarray(0, o);
}
export function b64encode(b: Uint8Array): string {
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < b.length ? B64[n & 63] : '=');
  }
  return out;
}
const fourcc = (b: Uint8Array, at: number) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);
const u32 = (b: Uint8Array, at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0;
const IMAGE_CHUNKS = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH']);
const META_CHUNKS = new Set(['EXIF', 'XMP ', 'ICCP']);

/**
 * Check that `bytes` really is a still WebP picture (RIFF/WEBP magic, sane sizes, image chunks only) and return it
 * with every metadata chunk (EXIF, XMP, colour profile) removed. Animated WebPs and anything else are refused.
 */
export function cleanWebp(bytes: Uint8Array): { ok: true; bytes: Uint8Array } | { ok: false; reason: string } {
  if (bytes.length < 20 || bytes.length > AVATAR_MAX_BYTES) return { ok: false, reason: 'That picture is too large' };
  if (fourcc(bytes, 0) !== 'RIFF' || fourcc(bytes, 8) !== 'WEBP') return { ok: false, reason: 'Only pictures can be used' };
  if (u32(bytes, 4) + 8 !== bytes.length) return { ok: false, reason: 'That picture is damaged' };
  const keep: Uint8Array[] = [];
  let image = false, vp8x = -1, size = 4;
  for (let at = 12; at < bytes.length;) {
    if (at + 8 > bytes.length) return { ok: false, reason: 'That picture is damaged' };
    const id = fourcc(bytes, at), len = u32(bytes, at + 4), end = at + 8 + len + (len & 1);
    if (end > bytes.length) return { ok: false, reason: 'That picture is damaged' };
    if (META_CHUNKS.has(id)) { at = end; continue; }
    if (!IMAGE_CHUNKS.has(id)) return { ok: false, reason: id === 'ANIM' || id === 'ANMF' ? 'Animated pictures cannot be used' : 'Only pictures can be used' };
    if (id === 'VP8 ' || id === 'VP8L') image = true;
    if (id === 'VP8X') vp8x = size + 8;
    keep.push(bytes.subarray(at, end)); size += end - at; at = end;
  }
  if (!image) return { ok: false, reason: 'Only pictures can be used' };
  const out = new Uint8Array(8 + size);
  out.set([0x52, 0x49, 0x46, 0x46, size & 255, (size >> 8) & 255, (size >> 16) & 255, (size >>> 24) & 255, 0x57, 0x45, 0x42, 0x50]);
  let o = 12;
  for (const c of keep) { out.set(c, o); o += c.length; }
  // The extended header's flags announce metadata and animation: clear them all, since none survives.
  if (vp8x >= 0) out[vp8x + 8] &= ~(0x20 | 0x08 | 0x04 | 0x02);
  return { ok: true, bytes: out };
}
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND']);
const be32 = (b: Uint8Array, at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
/** The PNG twin of cleanWebp: signature, chunk walk, and only the image chunks kept (text, EXIF, profiles and animation go). */
export function cleanPng(bytes: Uint8Array): { ok: true; bytes: Uint8Array } | { ok: false; reason: string } {
  if (bytes.length < 45 || bytes.length > AVATAR_MAX_BYTES) return { ok: false, reason: 'That picture is too large' };
  if (PNG_SIG.some((v, i) => bytes[i] !== v)) return { ok: false, reason: 'Only pictures can be used' };
  const keep: Uint8Array[] = [];
  let at = 8, end = false, first = true;
  while (at < bytes.length && !end) {
    if (at + 12 > bytes.length) return { ok: false, reason: 'That picture is damaged' };
    const len = be32(bytes, at), id = fourcc(bytes, at + 4), next = at + 12 + len;
    if (next > bytes.length) return { ok: false, reason: 'That picture is damaged' };
    if (first && id !== 'IHDR') return { ok: false, reason: 'That picture is damaged' };
    if (id === 'acTL' || id === 'fcTL' || id === 'fdAT') return { ok: false, reason: 'Animated pictures cannot be used' };
    if (PNG_KEEP.has(id)) keep.push(bytes.subarray(at, next));
    end = id === 'IEND'; first = false; at = next;
  }
  if (!end || !keep.some((c) => fourcc(c, 4) === 'IDAT')) return { ok: false, reason: 'That picture is damaged' };
  const out = new Uint8Array(8 + keep.reduce((n, c) => n + c.length, 0));
  out.set(PNG_SIG); let o = 8;
  for (const c of keep) { out.set(c, o); o += c.length; }
  return { ok: true, bytes: out };
}
/** An upload (`data:image/webp;base64,…` or the PNG fallback), checked and cleaned: the data URL to store, or why not. */
export function cleanAvatarUpload(dataUrl: unknown): { ok: true; url: string } | { ok: false; reason: string } {
  const prefix = typeof dataUrl === 'string' ? [AVATAR_PREFIX, AVATAR_PNG_PREFIX].find((p) => dataUrl.startsWith(p)) : undefined;
  if (typeof dataUrl !== 'string' || !prefix) return { ok: false, reason: 'Only pictures can be used' };
  if (dataUrl.length > prefix.length + Math.ceil((AVATAR_MAX_BYTES * 4) / 3) + 4) return { ok: false, reason: 'That picture is too large' };
  const bytes = b64decode(dataUrl.slice(prefix.length));
  if (!bytes) return { ok: false, reason: 'That picture is damaged' };
  const c = prefix === AVATAR_PREFIX ? cleanWebp(bytes) : cleanPng(bytes);
  return c.ok ? { ok: true, url: prefix + b64encode(c.bytes) } : c;
}
/** A stored avatar picture (data URL) the client may draw. */
export const isAvatarImage = (k: unknown): k is string => typeof k === 'string' && (k.startsWith(AVATAR_PREFIX) || k.startsWith(AVATAR_PNG_PREFIX)) && /^data:image\/(webp|png);base64,[A-Za-z0-9+/=]+$/.test(k);
