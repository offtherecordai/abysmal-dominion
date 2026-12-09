// Picking an avatar: the built-in portraits, or a photo (JPEG, PNG or WebP) that the player crops and zooms.
// The photo never leaves the device as it was taken: it is drawn onto a 128-pixel canvas and re-encoded, which drops
// EXIF data (GPS, camera, time) and anything else hidden in the file. A strict check then runs before upload; the
// server checks the bytes again and holds the picture for review (server/src/avatar.ts).
import type { GameState } from '../core/state';
import { AVATAR_MAX_BYTES, ownAvatar } from '../core/avatar';
import { esc } from './html';
import { PORTRAITS, avatarHtml, avatarUrl } from './avatar';

export const AVATAR_SIZE = 128;
const MAX_FILE = 10 * 1024 * 1024;
const CROP_VIEW = 260;

interface Crop { img: HTMLImageElement | ImageBitmap; w: number; h: number; zoom: number; x: number; y: number }
let crop: Crop | null = null;

/** The picker: your current picture and its review status, the portraits, and the upload button. */
export function avatarModal(s: GameState, online: boolean): string {
  const status = s.avatar === 'custom' ? s.avatarStatus : undefined;
  const note = status === 'pending' ? '<p class="av-note">Your photo was reported and is hidden while it is reviewed. Others see your portrait for now.</p>'
    : status === 'rejected' ? '<p class="av-note bad">Your last photo could not be used.</p>' : '';
  const cur = ownAvatar(s);
  const grid = PORTRAITS.map((k) => `<button class="av-pick${cur === k ? ' on' : ''}" data-act="avatarset" data-v="${k}" aria-label="Portrait ${k.slice(2)}" style="background-image:url('${esc(avatarUrl(k, ''))}')"></button>`).join('');
  return `<h2>Avatar</h2><div class="av-cur">${avatarHtml(cur, s.commander, 'ava-l')}<span><b>${esc(s.commander)}</b><small>A portrait shows with your chat messages and on your Covenant's member list. A photo shows only on your Covenant's member list.</small></span></div>${note}
    <div class="sect-h">PORTRAITS</div><div class="av-grid">${grid}</div>
    <label class="btn glow av-up">Upload a photo<input type="file" accept="image/jpeg,image/png,image/webp" data-input="avatarfile" hidden></label>
    <p class="meta av-rules">JPEG, PNG or WebP. No nudity, violence, hate symbols, children or other people's photos without their permission.${online ? ' Members of your Covenant see your photo once it passes the checks, and can report it. Picking a portrait deletes your photo.' : ''}</p>`;
}

/** Check a picked file by its first bytes (not its name), size and dimensions, then open the crop view. */
export async function loadAvatarFile(file: File): Promise<string | null> {
  if (file.size > MAX_FILE) return 'That photo is too large (10 MB at most)';
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const jpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => head[i] === v);
  const webp = String.fromCharCode(...head.slice(0, 4)) === 'RIFF' && String.fromCharCode(...head.slice(8, 12)) === 'WEBP';
  if (!jpeg && !png && !webp) return 'Use a JPEG, PNG or WebP photo';
  let img: HTMLImageElement | ImageBitmap;
  try {
    img = typeof createImageBitmap === 'function' ? await createImageBitmap(file) : await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); });
  } catch { return 'That photo could not be opened'; }
  const w = img.width, h = img.height;
  if (Math.min(w, h) < 96) return 'That photo is too small (96 pixels at least)';
  crop = { img, w, h, zoom: 1, x: 0, y: 0 };
  return null;
}

export function cropModal(): string {
  if (!crop) return '<p class="meta">Pick a photo first.</p>';
  return `<h2>Crop your photo</h2><p class="meta">Drag to move, slide to zoom.</p>
    <div class="av-crop"><canvas class="av-cv" width="${CROP_VIEW * 2}" height="${CROP_VIEW * 2}" style="width:${CROP_VIEW}px;height:${CROP_VIEW}px"></canvas><i class="av-ring" aria-hidden="true"></i></div>
    <label class="av-zoom"><span>−</span><input type="range" min="1" max="4" step="0.01" value="${crop.zoom}" data-input="avatarzoom" aria-label="Zoom"><span>+</span></label>
    <div class="row-flex"><button class="btn ghost" data-act="avatarpick">Back</button><button class="btn glow" data-act="avatarcropok">Use this photo</button></div>`;
}

/** How the image sits in the square: at zoom 1 its short side fills the square; x/y pan within what is left over. */
function placement(c: Crop, size: number) {
  const scale = (size / Math.min(c.w, c.h)) * c.zoom, dw = c.w * scale, dh = c.h * scale;
  const mx = Math.max(0, (dw - size) / 2), my = Math.max(0, (dh - size) / 2);
  c.x = Math.max(-mx, Math.min(mx, c.x)); c.y = Math.max(-my, Math.min(my, c.y));
  return { dx: (size - dw) / 2 + c.x, dy: (size - dh) / 2 + c.y, dw, dh };
}
function draw(cv: HTMLCanvasElement) {
  if (!crop) return;
  const g = cv.getContext('2d'); if (!g) return;
  const size = cv.width, k = size / CROP_VIEW;
  const p = placement({ ...crop, x: crop.x, y: crop.y }, CROP_VIEW);
  g.fillStyle = '#071522'; g.fillRect(0, 0, size, size);
  g.drawImage(crop.img, p.dx * k, p.dy * k, p.dw * k, p.dh * k);
}

/** Wire the crop canvas after a render: drag pans it, the slider zooms it (both redraw without a full render). */
export function mountCrop(root: HTMLElement) {
  const cv = root.querySelector<HTMLCanvasElement>('.av-cv');
  if (!cv || !crop || cv.dataset.on) return;
  cv.dataset.on = '1';
  draw(cv);
  let last: { x: number; y: number } | null = null;
  cv.addEventListener('pointerdown', (e) => { last = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => { if (!last || !crop) return; crop.x += e.clientX - last.x; crop.y += e.clientY - last.y; last = { x: e.clientX, y: e.clientY }; placement(crop, CROP_VIEW); draw(cv); });
  cv.addEventListener('pointerup', () => { last = null; });
  cv.addEventListener('wheel', (e) => { if (!crop) return; e.preventDefault(); setZoom(crop.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), root); }, { passive: false });
}
export function setZoom(z: number, root: HTMLElement) {
  if (!crop) return;
  crop.zoom = Math.max(1, Math.min(4, z));
  placement(crop, CROP_VIEW);
  const cv = root.querySelector<HTMLCanvasElement>('.av-cv'); if (cv) draw(cv);
  const r = root.querySelector<HTMLInputElement>('[data-input="avatarzoom"]'); if (r && Number(r.value) !== crop.zoom) r.value = String(crop.zoom);
}

/**
 * The strict pre-check, run on the final 128-pixel picture before it is uploaded. It refuses pictures that are
 * mostly bare skin tones (a common sign of nudity) or nearly blank. A rule of thumb like this cannot recognise
 * content on its own: it blocks the obvious cases on the device, and the server's review makes the real decision.
 */
export function precheck(data: Uint8ClampedArray): string | null {
  let skin = 0, n = 0, sum = 0, sum2 = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b, cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b, cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    if (y > 50 && cb >= 77 && cb <= 127 && cr >= 137 && cr <= 173) skin++;
    n++; sum += y; sum2 += y * y;
  }
  const varY = sum2 / n - (sum / n) ** 2;
  if (skin / n > 0.42) return 'That photo cannot be used. Try one with less bare skin, or pick a portrait.';
  if (varY < 40) return 'That photo is almost blank. Pick another one.';
  return null;
}

/** Draw the crop into a 128-pixel square, check it, and encode it (WebP, or PNG where the browser cannot make WebP). */
export function finishCrop(): { ok: true; url: string } | { ok: false; reason: string } {
  if (!crop) return { ok: false, reason: 'Pick a photo first' };
  const cv = document.createElement('canvas'); cv.width = cv.height = AVATAR_SIZE;
  const g = cv.getContext('2d'); if (!g) return { ok: false, reason: 'This device cannot edit photos' };
  const p = placement(crop, CROP_VIEW), k = AVATAR_SIZE / CROP_VIEW;
  g.imageSmoothingQuality = 'high';
  g.fillStyle = '#071522'; g.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
  g.drawImage(crop.img, p.dx * k, p.dy * k, p.dw * k, p.dh * k);
  const bad = precheck(g.getImageData(0, 0, AVATAR_SIZE, AVATAR_SIZE).data);
  if (bad) return { ok: false, reason: bad };
  let url = cv.toDataURL('image/webp', 0.82);
  if (!url.startsWith('data:image/webp')) url = cv.toDataURL('image/png');
  if (url.length * 0.75 > AVATAR_MAX_BYTES) return { ok: false, reason: 'That photo is too detailed to save. Try another one.' };
  crop = null;
  return { ok: true, url };
}
export const cancelCrop = () => { crop = null; };

/** Owners: the photos waiting for review. */
export function avatarQueueModal(list: { userId: string; name: string; image: string; reports: number }[] | null): string {
  if (!list) return '<h2>Avatar review</h2><p class="meta">Loading…</p>';
  return `<h2>Avatar review</h2>${list.length ? `<div class="av-queue">${list.map((x) => `<div class="av-q">${avatarHtml(x.image, x.name, 'ava-l')}<span class="grow"><b>${esc(x.name)}</b>${x.reports ? `<small>${x.reports} report${x.reports === 1 ? '' : 's'}</small>` : ''}</span>
    <button class="btn sm glow" data-act="avatarreview" data-v="${esc(x.userId)}" data-p="ok">Approve</button><button class="btn sm ghost danger-t" data-act="avatarreview" data-v="${esc(x.userId)}" data-p="no">Reject</button></div>`).join('')}</div>` : '<p class="meta">Nothing is waiting for review.</p>'}`;
}
