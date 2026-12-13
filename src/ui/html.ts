import { RESOURCES, RESOURCE_IDS, type ResourceBag, type ResourceId } from '../data/resources';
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

/** UI art (badges, crate, currencies, chests, drydock chip) lives in public/sprites/ui. */
export const uiSprite = (key: string) => sprite(`ui/${key}`);

/** Next URL to try when a sprite fails: .webp → .png, then sprites/ui/x → sprites/x. Null when out of options. */
export function spriteFallback(url: string, tried: string[]): string | null {
  const opts: string[] = [];
  if (/\.webp(\?|$)/.test(url)) opts.push(url.replace(/\.webp/, '.png'));
  for (const u of [url, ...opts]) if (u.includes('/sprites/ui/')) opts.push(u.replace('/sprites/ui/', '/sprites/'));
  return opts.find((u) => !tried.includes(u)) ?? null;
}

/** One capture-phase listener walks every broken sprite <img> down the fallback chain, then hides it rather than showing a broken-image glyph. */
export function installSpriteFallback(root: Document = document): void {
  root.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.src.includes('/sprites/')) return;
    const tried = (img.dataset.fbTried ?? '').split('|').filter(Boolean).concat(img.src);
    const next = spriteFallback(tried[0] ?? img.src, tried);
    img.dataset.fbTried = tried.join('|');
    if (next) img.src = next; else img.classList.add('sprite-missing');
  }, true);
}

/** Resolve the first loadable URL in a sprite's fallback chain (for CSS custom properties, which can't fall back on their own). */
export function resolveSprite(url: string): Promise<string | null> {
  const tried: string[] = [];
  const attempt = (u: string | null): Promise<string | null> => u === null ? Promise.resolve(null) : new Promise((res) => {
    tried.push(u); const im = new Image();
    im.onload = () => res(u); im.onerror = () => res(attempt(spriteFallback(tried[0], tried)));
    im.src = u;
  });
  return attempt(url);
}

/** A painted crafting-material icon (MATERIALS[id].art), sized to the text around it. */
export const matIcon = (art: string, cls = 'ic-mat') => `<img class="${cls}" src="${uiSprite(art)}" alt="" draggable="false">`;

/** A painted Batch 6 consumable (public/sprites/ui/cons_*), inline with text like the material icons. */
export type ConsKey = 'battery_cell' | 'battery_pack' | 'skill_manual' | 'combat_manual' | 'pulse_filament' | 'ghost_veil' | 'searchlight_charge'
  | 'core_fuel_cell' | 'sortie_manual' | 'gear_blueprint' | 'teleport_exact' | 'teleport_random';
export const consIcon = (key: ConsKey, cls = 'ic-mat') =>
  `<img class="${cls}" src="${uiSprite(`cons_${key}`)}" alt="" draggable="false">`;
export const CELL = consIcon('battery_cell'), PACK = consIcon('battery_pack'), SKM = consIcon('skill_manual'), CBM = consIcon('combat_manual');
export const PFL = consIcon('pulse_filament'), GVL = consIcon('ghost_veil');
/** Oxygen (O₂): the energy hunts, rallies and sonar use (GameState.charge), shown as a small oxygen tank (styles.css .o2-ico). */
export const O2 = `<img class="o2-ico" src="${uiSprite('cons_o2')}" alt="" aria-hidden="true" draggable="false">`, SLC = O2;
export const FUEL = consIcon('core_fuel_cell'), SRM = consIcon('sortie_manual'), BPR = consIcon('gear_blueprint'), TPX = consIcon('teleport_exact'), TPR = consIcon('teleport_random');
/** Batch 9 store art (public/sprites/ui/prem_*). */
export const premIcon = (key: string, cls = 'ic-mat') => `<img class="${cls}" src="${uiSprite(`prem_${key}`)}" alt="" draggable="false">`;
export const GCH = premIcon('gear_chest'), PRS = premIcon('prestige'), DRN = premIcon('builder_drone'), RLP = premIcon('relic_pass'), DSP = premIcon('deep_sea_pass');
export const SUPC = premIcon('supply_card'), SUPE = premIcon('supply_card_elite');
/** The painted base-resource icons (Batch 7): top bar, costs and reward lines. */
export const RES_ART: Record<ResourceId, string> = { obsidian: 'res_ore', ventgas: 'res_gas', rations: 'res_kelp', orichalcum: 'res_alloy', isotope: 'res_isotope' };
export const resIcon = (r: ResourceId, cls = 'ic-mat') => `<img class="${cls}" src="${uiSprite(RES_ART[r])}" alt="" draggable="false">`;
/** "1,500 KELP" with its painted icon in front. */
export const resAmt = (r: ResourceId, n: number) => `${resIcon(r)}${fmtNum(n)} ${RESOURCES[r].short}`;

/** Small painted item icons (public/sprites/storm). */
export const itemIcon = (k: 'fuel_cell' | 'supply_crate') => `<img class="ic-item" src="${k === 'fuel_cell' ? uiSprite('cons_core_fuel_cell') : sprite(`storm/${k}.webp`)}" alt="" draggable="false">`;
/** Put the Core Fuel Cell and Covenant Supply Crate icons in front of their names in a line of (already escaped) log or chat HTML. */
export const withItemIcons = (html: string) => html.replace(/Covenant Supply (?:Crate|Beacon)/, (m) => `${itemIcon('supply_crate')}${m}`).replace(/Core Fuel Cell/, (m) => `${itemIcon('fuel_cell')}${m}`);

export function costHtml(state: GameState, cost: ResourceBag): string {
  const parts = RESOURCE_IDS.filter((r) => (cost[r] ?? 0) > 0).map((r) => {
    const short = state.resources[r] < (cost[r] ?? 0);
    return `<span class="${short ? 'short' : ''}" style="border-left:3px solid var(--${r})" title="${RESOURCES[r].name}">${resAmt(r, cost[r]!)}</span>`;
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
/**
 * Batch 8 action emblems (plus the Batch 9 hourglass and warning plate): the action and status emoji in visible text become painted icons (public/sprites/ui/act_*).
 * A glyph followed by U+FE0E (text presentation) is left alone, e.g. the Settings cog.
 */
const ACT_EMOJI: Record<string, string> = {
  '🎯': 'act_hunt', '📯': 'act_rally', '🐙': 'act_rally', '⚔': 'act_assault', '📡': 'act_scout', '🗡': 'act_raid', '⛏': 'act_dredge',
  '⚓': 'act_defend', '🤝': 'act_help', '✚': 'act_repair', '🔨': 'act_build', '⚒': 'act_build', '⚙': 'act_research', '🔒': 'icon_lock',
  '⏳': 'icon_wait', '⌛': 'icon_wait', '⚠': 'icon_alert', '🛒': 'act_store', '🧭': 'act_depths', '🏟': 'act_crucible', '🛟': 'act_rescue', '✉': 'icon_mail', '🏰': 'act_bastion', '🎣': 'act_lure', '📍': 'act_pin', '🐋': 'act_behemoth', '🎫': 'mat_transit_voucher', '⚡': 'cons_searchlight_charge', '🛡': 'cons_ghost_veil', '🛠': 'icon_drydock', '🔥': 'icon_alert', '⏩': 'icon_wait', '🏅': 'icon_milestone',
};
const ACT_RE = /(🎯|📯|🐙|⚔|📡|🗡|⛏|⚓|🤝|✚|🔨|⚒|⚙|🔒|⏳|⌛|⚠|🛒|🧭|🏟|🛟|✉|🏰|🎣|📍|🐋|🎫|⚡|🛡|🛠|🔥|⏩|🏅)(?!\uFE0E)\uFE0F? ?/u;
const ACT_SPLIT = /((?:🎯|📯|🐙|⚔|📡|🗡|⛏|⚓|🤝|✚|🔨|⚒|⚙|🔒|⏳|⌛|⚠|🛒|🧭|🏟|🛟|✉|🏰|🎣|📍|🐋|🎫|⚡|🛡|🛠|🔥|⏩|🏅)(?!\uFE0E)\uFE0F? ?)/u;
export const actIcon = (key: string, cls = 'ic-act') => `<img class="${cls}" src="${uiSprite(key)}" alt="" draggable="false">`;
function paintActionEmoji(root: ParentNode) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const hits: Text[] = [];
  while (walker.nextNode()) {
    const n = walker.currentNode as Text;
    if (ACT_RE.test(n.data) && !n.parentElement?.closest('script, style, textarea, option, title')) hits.push(n);
  }
  for (const n of hits) {
    const frag = document.createDocumentFragment();
    for (const part of n.data.split(ACT_SPLIT)) {
      if (!part) continue;
      const m = ACT_RE.exec(part);
      if (m && m.index === 0 && m[0] === part) {
        const img = document.createElement('img');
        img.className = 'ic-act'; img.src = uiSprite(ACT_EMOJI[m[1]]); img.alt = ''; img.draggable = false;
        frag.appendChild(img);
      } else frag.appendChild(document.createTextNode(part));
    }
    n.replaceWith(frag);
  }
}
export function tintWarmEmoji(root: ParentNode) {
  paintActionEmoji(root);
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
