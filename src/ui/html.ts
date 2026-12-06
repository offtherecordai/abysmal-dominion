import { RESOURCES, RESOURCE_IDS, type ResourceBag } from '../data/resources';
import { fmtNum } from '../core/format';
import type { GameState } from '../core/state';

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** Art in public/sprites. Keys without an extension are .png; photos carry their own (e.g. "hero_rory_shaw.jpg"). */
/** The Crystals currency icon (a glowing cyan crystal). */
export const CRY = '<i class="cry" aria-hidden="true"></i>';
/** The Abyssal Pearl icon, shown wherever Pearls are paid or priced (Crystals have CRY). */
export const PRL = '<i class="prl" aria-hidden="true"></i>';
/** Hydro-Accelerator and BioTag icons (painted, like CRY and PRL). */
export const HYD = '<i class="hyd" aria-hidden="true"></i>';
export const BTG = '<i class="btg" aria-hidden="true"></i>';
/** Standard and Deep-Pulse Relay Beacon icons (one family: teal, and the grander violet). */
export const BCN = '<i class="bcn" aria-hidden="true"></i>';
export const BCD = '<i class="bcn deep" aria-hidden="true"></i>';
/** Hydro-Accelerator time the same way everywhere: 15m, 1h, 1h 30m. */
export const haTime = (minutes: number) => { const m = Math.max(0, Math.round(minutes)), h = Math.floor(m / 60), r = m % 60; return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${m}m`; };
/** A store price as HTML: Crystal prices get the crystal icon. */
export const priceHtml = (text: string) => text.replace(/^(\d[\d,]*) Crystals$/, `${CRY}$1`);

/**
 * URL of a file in public/sprites. Sprites ship as WebP (tools/sprites-webp.py converts PNG art), so a bare key or a
 * `.png` key resolves to the `.webp` file; `.jpg` and `.webp` keys are used as written.
 */
export const sprite = (key: string) => `${import.meta.env.BASE_URL}sprites/${key.includes('.') ? key.replace(/\.png$/, '.webp') : `${key}.webp`}`;

/** Small painted item icons (public/sprites/storm). */
export const itemIcon = (k: 'fuel_cell' | 'supply_crate') => `<img class="ic-item" src="${sprite(`storm/${k}.webp`)}" alt="" draggable="false">`;
/** Put the Core Fuel Cell and Covenant Supply Crate icons in front of their names in a line of (already escaped) log or chat HTML. */
export const withItemIcons = (html: string) => html.replace(/Covenant Supply (?:Crate|Beacon)/, (m) => `${itemIcon('supply_crate')}${m}`).replace(/Core Fuel Cell/, (m) => `${itemIcon('fuel_cell')}${m}`);

export function costHtml(state: GameState, cost: ResourceBag): string {
  const parts = RESOURCE_IDS.filter((r) => (cost[r] ?? 0) > 0).map((r) => {
    const short = state.resources[r] < (cost[r] ?? 0);
    return `<span class="${short ? 'short' : ''}" style="border-left:3px solid var(--${r})" title="${RESOURCES[r].name}">${fmtNum(cost[r]!)} ${RESOURCES[r].short}</span>`;
  });
  return `<div class="cost">${parts.join('')}</div>`;
}

export function stars(n: number, max = 6) {
  return `<span class="stars">${'★'.repeat(n)}<span class="off">${'★'.repeat(Math.max(0, max - n))}</span></span>`;
}

/**
 * The UI has no yellow, gold or amber, but emoji such as lightning, flame, lock and trident render warm.
 * Wrap those in <i class="emo">, which a CSS filter tints ocean blue. Runs on text nodes only, after a render.
 */
const WARM_EMOJI = '⚡|🔥|📣|🔒|🔓|⭐|🌟|✨|🏆|💰|🪙|🔦|🎁|⏳|⌛|⏱|👑|🎖|💡|🔔|📜|🗝|🔑|💛|🧡|🟡|🟠|🥇|🎉|🎊|💥|🔱|🔋|🍞|🌾|☀|🕯|🏅|📯|🧈|🍺|🎺|🪔|🦺';
const WARM_TEST = new RegExp(`(?:${WARM_EMOJI})`, 'u');
const WARM_SPLIT = new RegExp(`((?:${WARM_EMOJI})\uFE0F?)`, 'u');
export function tintWarmEmoji(root: ParentNode) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const hits: Text[] = [];
  while (walker.nextNode()) {
    const n = walker.currentNode as Text;
    if (WARM_TEST.test(n.data) && !n.parentElement?.closest('.emo, script, style, textarea, option')) hits.push(n);
  }
  for (const n of hits) {
    const frag = document.createDocumentFragment();
    for (const part of n.data.split(WARM_SPLIT)) {
      if (!part) continue;
      if (WARM_TEST.test(part)) { const i = document.createElement('i'); i.className = 'emo'; i.textContent = part; frag.appendChild(i); }
      else frag.appendChild(document.createTextNode(part));
    }
    n.replaceWith(frag);
  }
}
