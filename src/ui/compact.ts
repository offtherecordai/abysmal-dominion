/**
 * The icon-first kit the Quests, Covenant and Events tabs are built from: square reward icons with the amount in the
 * corner, a pane with a pinned sub-tab bar (and an optional pinned footer), the small [i] button that opens a rules
 * sheet, and a compact event header. Words live behind [i]; the screen itself is icons, numbers and buttons.
 */
import { GEAR_DEFS } from '../data/heroes';
import { MATERIALS } from '../data/materials';
import { RESOURCE_IDS, RESOURCES } from '../data/resources';
import { fmtCompact, fmtNum, fmtTime } from '../core/format';
import { heroPortrait } from './art';
import type { Grant } from '../monetization/catalog';
import { grantLabel, grantText, grantTier } from './common';
import { esc, haTime, resIcon } from './html';

/** The amount printed in a tile's corner: "150", "1h", "x1", "+5", "7d". */
function qty(g: Grant): string {
  switch (g.type) {
    case 'crystals': case 'pearls': case 'expManuals': case 'blueprints': case 'prestigePoints': return fmtNum(g.amount);
    case 'material': return fmtNum(g.amount);
    case 'acceleratorMinutes': return haTime(g.amount).replace(' ', '');
    case 'troops': return fmtNum(Object.values(g.squad).reduce((a, n) => a + (n ?? 0), 0));
    case 'builderDrone': return g.days === 'permanent' ? '∞' : `${g.days}d`;
    case 'marchQueue': return `+${g.amount}`;
    case 'monthlyCard': case 'autoPass': return `${g.days}d`;
    case 'shield': return `${g.hours}h`;
    case 'gear': case 'gearChest': return `+${g.level}`;
    case 'heroUnlock': case 'seasonPass': case 'depthPass': case 'skin': case 'frame': return '';
    case 'resources': return '';
    default: return 'amount' in g ? `x${fmtNum(g.amount)}` : '';
  }
}

/** The leading icon of a grant's label, or a short glyph when it has none (gear, heroes, frames, skins). */
function iconOf(g: Grant): string {
  const m = /^((?:<img[^>]*>|<i[^>]*><\/i>|<svg[\s\S]*?<\/svg>)+)/.exec(grantLabel(g));
  if (m) return m[1];
  const glyph = g.type === 'gear' ? GEAR_DEFS[g.slot].label.slice(0, 2) : g.type === 'heroUnlock' ? '★' : g.type === 'frame' ? '▣' : g.type === 'skin' ? '◍' : g.type === 'troops' ? '⚓' : '◆';
  return `<em class="t36-g">${esc(glyph)}</em>`;
}

/** One 36×36 reward tile. Tapping it names the reward in a toast. */
const tile = (icon: string, amount: string, tier: string, name: string) =>
  `<span class="t36 t-${tier}" data-act="tip" data-v="${esc(name)}" title="${esc(name)}" role="img" aria-label="${esc(name)}"><span class="t36-i">${icon}</span>${amount ? `<b>${esc(amount)}</b>` : ''}</span>`;

/** A row of reward icons. A resource bag splits into one tile per resource. `max` folds the rest into a "+n" tile. */
export function rIcons(gs: Grant[], max = 4): string {
  const out: string[] = [];
  for (const g of gs) {
    if (g.type === 'resources') { for (const r of RESOURCE_IDS) if (g.bag[r]) out.push(tile(resIcon(r), fmtNum(g.bag[r]!), 'common', `${fmtNum(g.bag[r]!)} ${RESOURCES[r].name}`)); }
    else if (g.type === 'material') out.push(tile(iconOf(g), qty(g), grantTier(g), `${fmtNum(g.amount)} ${MATERIALS[g.id].name}`));
    else out.push(tile(iconOf(g), qty(g), grantTier(g), grantText(g)));
  }
  // Past `max`, the last slot becomes a "+n" tile naming the rest; with max 1 only the first reward shows.
  const extra = max > 1 && out.length > max ? out.length - max + 1 : 0;
  const shown = extra ? out.slice(0, max - 1) : out.slice(0, max);
  const names = gs.map(grantText).join(' + ');
  return `<span class="t36s">${shown.join('')}${extra ? `<span class="t36 t-more" data-act="tip" data-v="${esc(names)}" title="${esc(names)}"><b>+${extra}</b></span>` : ''}</span>`;
}

/**
 * Large reward icons for the reward pop-up: the icon and a bold amount, nothing to read. A resource bag splits
 * into one icon per resource; a hero shows the portrait. `pts` adds an activity-points square.
 */
export function rewardIcons(gs: Grant[], pts = 0): string {
  const out: { icon: string; amount: string; tier: string; name: string }[] = [];
  for (const g of gs) {
    if (g.type === 'resources') { for (const r of RESOURCE_IDS) if (g.bag[r]) out.push({ icon: resIcon(r), amount: fmtCompact(g.bag[r]!), tier: 'common', name: `${fmtNum(g.bag[r]!)} ${RESOURCES[r].name}` }); }
    else if (g.type === 'heroUnlock') out.push({ icon: heroPortrait(g.heroId, 't64-hero'), amount: '', tier: 'legendary', name: grantText(g) });
    else if (g.type === 'material') out.push({ icon: iconOf(g), amount: fmtCompact(g.amount), tier: grantTier(g), name: `${fmtNum(g.amount)} ${MATERIALS[g.id].name}` });
    else out.push({ icon: iconOf(g), amount: qty(g), tier: grantTier(g), name: grantText(g) });
  }
  if (pts > 0) out.unshift({ icon: '', amount: `+${pts}`, tier: 'pts', name: `+${pts} activity points` });
  return `<div class="cel-grid n${Math.min(out.length, 9)}">${out.map((o, i) => `<span class="t36 t64 t-${o.tier}" style="--d:${Math.min(i, 8) * 40}ms" title="${esc(o.name)}" role="img" aria-label="${esc(o.name)}">${o.icon ? `<span class="t36-i">${o.icon}</span>` : ''}${o.amount ? `<b${o.tier === 'pts' ? ' class="pts"' : ''}>${esc(o.amount)}</b>` : ''}</span>`).join('')}</div>`;
}

/** The face of a reward on a shop card: the icon and amount of its first (or only) item, and what to call it. */
export function grantFace(gs: Grant[]): { icon: string; amount: string; tier: string; name: string } {
  const g = gs[0], name = gs.map(grantText).join(' + ');
  if (!g) return { icon: '', amount: '', tier: 'common', name };
  if (g.type === 'resources') { const r = RESOURCE_IDS.find((x) => g.bag[x]); return r ? { icon: resIcon(r), amount: fmtCompact(g.bag[r]!), tier: 'common', name } : { icon: '', amount: '', tier: 'common', name }; }
  if (g.type === 'heroUnlock') return { icon: heroPortrait(g.heroId, 't64-hero'), amount: '', tier: 'legendary', name };
  if (g.type === 'material') return { icon: iconOf(g), amount: fmtCompact(g.amount), tier: grantTier(g), name };
  return { icon: iconOf(g), amount: qty(g), tier: grantTier(g), name };
}

/** The small round [i] button: opens the rules sheet for `key` (screens.ts infoModal). */
export const infoBtn = (key: string) => `<button class="i-btn" data-act="info" data-v="${esc(key)}" aria-label="Rules" title="Rules">?</button>`;

/** 14px stat icons: power (fist), people, level. A stat is an icon and a number, never a word. */
export const POW = '<svg class="st14" viewBox="0 0 16 16" aria-label="Power"><path d="M4 6.6V4.2a1 1 0 0 1 2 0V6V3.2a1 1 0 0 1 2 0V6V3.6a1 1 0 0 1 2 0V6.2V4.8a1 1 0 0 1 2 0V10a4 4 0 0 1-4 4H7.6A3.6 3.6 0 0 1 4 10.4V9.2L2.9 8.1a1 1 0 0 1 1.4-1.4z"/></svg>';
export const PPL = '<svg class="st14" viewBox="0 0 16 16" aria-label="Members"><circle cx="8" cy="4.8" r="3"/><path d="M2.2 15a5.8 5.8 0 0 1 11.6 0z"/></svg>';
export const LVL = '<svg class="st14" viewBox="0 0 16 16" aria-label="Magma Core level"><path d="M8 1.5c.8 2.6 4.5 4.4 4.5 8a4.5 4.5 0 0 1-9 0c0-2 1.2-3.2 2.1-4.2.2 1.3.9 2 1.6 2.3C6.8 5.3 7.3 3.3 8 1.5z"/></svg>';
export const stat = (icon: string, n: string, cls = '') => `<span class="st${cls ? ` ${cls}` : ''}">${icon}<b>${n}</b></span>`;

/** A row of sub-tabs pinned under the pane title. Each item: [value, label, dot?]. */
export function subTabs(act: string, cur: string, items: [string, string, boolean?][]): string {
  return `<nav class="sub-tabs" style="--n:${items.length}">${items.map(([v, l, dot]) => `<button class="${cur === v ? 'on' : ''}" data-act="${act}" data-v="${v}">${l}${dot ? '<i class="pip"></i>' : ''}</button>`).join('')}</nav>`;
}

/** A pane whose title, sub-tab bar and (optional) footer stay put; only the body between them scrolls. `fill`: the body
 *  is a flex column that does not scroll itself (chat feeds manage their own scroll). */
export function tabPane(title: string, tabs: string, body: string, opts: { footer?: string; fill?: boolean; back?: boolean; cls?: string; right?: string } = {}): string {
  const back = opts.back ? `<button class="ph-back" data-act="tab" data-v="base" title="Back to your Dominion" aria-label="Back">«</button>` : '';
  return `<div class="pane cpane ${opts.cls ?? ''}"><header class="pane-head cp-head">${back}<div class="ph-t"><h2>${title}</h2></div>${opts.right ?? ''}</header>${tabs}
    <div class="pane-body cp-body${opts.fill ? ' fill' : ''}" data-keep="pane">${body}</div>${opts.footer ? `<div class="cp-foot">${opts.footer}</div>` : ''}</div>`;
}

/** The compact header at the top of one event: title, LIVE/SOON tag, countdown, score and [i]. */
export function evHead(o: { title: string; live: boolean; tag?: string; until: number; now: number; label: string; pts?: string; info: string; icon?: string; bg?: string }): string {
  return `<div class="ev-ban${o.live ? ' live' : ''}"${o.bg ? ` style="--ban:url(${o.bg})"` : ''}>${o.icon ? `<span class="ev-ico">${o.icon}</span>` : ''}
    <div class="grow"><div class="ev-t"><b>${esc(o.title)}</b><span class="tag${o.live ? ' live' : ''}">${o.tag ?? (o.live ? 'LIVE' : 'SOON')}</span></div>
      <div class="ev-m"><span>${o.label} <b data-until="${o.until}">${fmtTime(Math.max(0, o.until - o.now) / 1000)}</b></span>${o.pts !== undefined ? `<span class="ev-pts">Pts: <b>${o.pts}</b></span>` : ''}</div></div>${infoBtn(o.info)}</div>`;
}

/** A single milestone row: "50 pts" (or any label), the reward rIcons, and a claim button or a ✓. */
export function tierRow(label: string, pct: number, gs: Grant[], state: 'claimed' | 'ready' | 'locked', act: string, attrs: string, tut = ''): string {
  return `<div class="crow tier ${state}" style="--p:${Math.min(100, Math.max(0, pct)).toFixed(1)}%"><b class="cr-l">${label}</b>${rIcons(gs)}
    ${state === 'claimed' ? '<span class="cr-done" aria-label="Claimed">✓</span>' : `<button class="btn sm cr-btn${state === 'ready' ? ' glow' : ''}${tut}" data-act="${act}" ${attrs} ${state === 'ready' ? '' : 'disabled'}>CLAIM</button>`}</div>`;
}
