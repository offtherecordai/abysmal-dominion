/**
 * Game feel: the rolling Power counter. When total Power rises (a building, research, training, a hero or the Pressure
 * Rig), the HUD number ticks up to the new figure and a glowing cyan "+1,450 POWER" flare flashes just beneath it.
 * Client-only: it reads the number after every render and animates the element in place (the flare lives outside
 * the re-rendered app, so a render mid-roll never cuts it short).
 */
import { fmtNum } from '../core/format';
import { playPowerUp } from '../platform/sfx';

const ROLL_MS = 750, FLARE_MS = 1700, BOOT_QUIET_MS = 2500;
const bootAt = typeof performance !== 'undefined' ? performance.now() : 0;
let target = -1, from = 0, t0 = 0, raf = 0, gained = 0, flareTimer = 0;
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const shown = (now: number) => (now - t0 >= ROLL_MS ? target : from + (target - from) * (1 - Math.pow(1 - (now - t0) / ROLL_MS, 3)));

function paint(now: number) {
  const el = document.querySelector<HTMLElement>('.hp-num b');
  if (el) el.textContent = fmtNum(Math.round(shown(now)));
  if (now - t0 < ROLL_MS) raf = requestAnimationFrame(paint); else raf = 0;
}
function flare(delta: number) {
  let b = document.querySelector<HTMLElement>('.pw-flare');
  if (!b) { b = document.createElement('div'); b.className = 'pw-flare'; b.setAttribute('aria-live', 'polite'); document.body.appendChild(b); }
  b.textContent = `+${fmtNum(delta)} POWER`;
  // Over a full-screen panel (Trench Engineering, a building sheet, a modal) the spot under the power badge is that
  // panel's title: the flare drops to the lower edge of the screen instead.
  b.classList.toggle('low', !!document.querySelector('#app .eng, #app .modal, #app .fl-ov, .modal-back'));
  b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
  clearTimeout(flareTimer);
  flareTimer = window.setTimeout(() => { b!.classList.remove('on'); gained = 0; }, FLARE_MS);
}
/** Call after every render with the current total Power. */
export function powerTick(power: number) {
  const now = performance.now();
  if (target < 0 || now - bootAt < BOOT_QUIET_MS || power < target) { target = power; from = power; t0 = now - ROLL_MS; return; }
  if (power === target) { if (raf) return; paint(now); return; }
  const delta = power - target;
  from = shown(now); target = power; t0 = reduced() ? now - ROLL_MS : now;
  gained += delta;
  flare(gained);
  playPowerUp();
  if (!raf) paint(now);
}
