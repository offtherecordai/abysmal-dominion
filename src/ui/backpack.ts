/** The Backpack screen: five folders over a grid of square icons, and the small pop-up that uses an item. */
import * as E from '../core/economy';
import { PACK_TABS, packItem, packItems, type PackItem, type PackTab } from '../core/backpack';
import { fmtCompact, fmtNum, fmtTime } from '../core/format';
import type { GameState, QueueItem } from '../core/state';
import { BUILDINGS } from '../data/buildings';
import { RESEARCH_BY_ID } from '../data/research';
import { TROOPS, type TroopClass } from '../data/troops';
import { grantFace, subTabs, tabPane } from './compact';
import { esc } from './html';
import type { UiState } from './types';

const TAB_NAME: Record<PackTab, string> = { resources: 'Resources', accel: 'Accelerators', boosts: 'Boosts', gear: 'Gear', other: 'Other' };
const GO_LABEL: Record<NonNullable<PackItem['go']>, string> = { shop: 'GET MORE', relay: 'OPEN RELAY', heroes: 'HEROES', forge: 'SKILLS & FORGE', map: 'TRENCH MAP', events: 'EVENTS' };

function square(it: PackItem): string {
  const f = grantFace([it.grant]);
  return `<button class="bp-it t-${f.tier}" data-act="packitem" data-v="${esc(it.id)}" aria-label="${esc(`${it.name} ×${fmtNum(it.count)}`)}">${it.unit ? `<i class="bp-u">${esc(it.unit)}</i>` : ''}<span class="bp-i">${f.icon}</span><b>${fmtCompact(it.count)}</b></button>`;
}

export function backpackView(s: GameState, ui: UiState): string {
  const tab = ui.packTab ?? 'resources', all = packItems(s), q = (ui.packQuery ?? '').trim().toLowerCase();
  // A search looks through every tab at once.
  const items = q ? Object.values(all).flat().filter((it) => it.name.toLowerCase().includes(q)) : all[tab];
  const search = `<label class="bp-search"><span aria-hidden="true">🔍</span><input type="text" data-input="f-packq" value="${esc(ui.packQuery ?? '')}" placeholder="Search the Backpack" aria-label="Search the Backpack" autocomplete="off">${q ? '<button class="bp-clear" data-act="packclear" aria-label="Clear search">✕</button>' : ''}</label>`;
  const body = search + (items.length ? `${q ? `<p class="meta">${items.length} match${items.length === 1 ? '' : 'es'} in every tab</p>` : ''}<div class="bp-grid">${items.map(square).join('')}</div>` : q ? '<p class="meta">Nothing matches that search.</p>' : `<div class="shop-empty"><b>Nothing here yet</b><button class="btn glow" data-act="gotostore" data-v="stock">SHOP</button></div>`);
  return tabPane('Backpack', subTabs('packtab', tab, PACK_TABS.map((t) => [t, TAB_NAME[t]] as [string, string])), body, { back: true, cls: 'backpack' });
}

/** The timers a Hydro-Accelerator can be spent on. */
export function packQueues(s: GameState): { q: QueueItem; label: string }[] {
  return [
    ...s.queues.build.map((q) => ({ q, label: `${BUILDINGS[q.building!].name} → ${q.amount}` })),
    ...(s.queues.research ? [{ q: s.queues.research, label: RESEARCH_BY_ID[s.queues.research.target]?.name ?? 'Project' }] : []),
    ...(s.queues.train ? [{ q: s.queues.train, label: `${s.queues.train.amount}× ${TROOPS[s.queues.train.target as TroopClass]?.name ?? 'subs'}` }] : []),
    ...(s.queues.repair ? [{ q: s.queues.repair, label: `Repair ×${fmtNum(s.queues.repair.amount)}` }] : []),
  ].filter((x) => x.q.endAt > s.now);
}
/** The most of an item the pop-up's slider offers: all of them, or for an accelerator as many as its timer can take. */
export function packMax(s: GameState, it: PackItem, qid?: string): number {
  if (it.use === 'veil') return Math.min(1, it.count);
  if (it.use !== 'accel') return it.count;
  const q = packQueues(s).find((x) => x.q.id === qid)?.q;
  return q ? Math.max(1, Math.min(it.count, Math.ceil((q.endAt - s.now) / 60000 / it.minutes!))) : 0;
}

export function packModal(s: GameState, id: string, n: number, qid?: string): string {
  const it = packItem(s, id);
  if (!it) return `<h2>Backpack</h2><p class="meta">Used up.</p><div class="acts"><button class="btn" data-act="closemodal">OK</button></div>`;
  const f = grantFace([it.grant]);
  const head = `<div class="pk-top"><span class="bp-it t-${f.tier}">${it.unit ? `<i class="bp-u">${esc(it.unit)}</i>` : ''}<span class="bp-i">${f.icon}</span><b>${fmtCompact(it.count)}</b></span><div class="grow"><h3>${esc(it.name)}</h3><small>Owned: ${fmtNum(it.count)}</small></div></div>`;
  if (!it.use) {
    const cap = it.id.startsWith('res:') ? `<p class="meta">Storage: ${fmtNum(it.count)} / ${fmtNum(E.storageCap(s))}</p>` : '';
    return `${head}${cap}<div class="acts">${it.go ? `<button class="btn glow" data-act="packgo" data-v="${it.go}">${GO_LABEL[it.go]}</button>` : `<button class="btn" data-act="closemodal">OK</button>`}</div>`;
  }
  const qs = it.use === 'accel' ? packQueues(s) : [];
  const cur = qs.find((x) => x.q.id === qid) ?? qs[0];
  const max = packMax(s, it, cur?.q.id), use = Math.max(1, Math.min(n, max));
  const pick = it.use !== 'accel' ? '' : qs.length
    ? `<div class="pk-qs">${qs.map((x) => `<button class="${x.q.id === cur!.q.id ? 'on' : ''}" data-act="packq" data-v="${x.q.id}"><span>${esc(x.label)}</span><b data-until="${x.q.endAt}">${fmtTime((x.q.endAt - s.now) / 1000)}</b></button>`).join('')}</div>`
    : `<p class="meta">No timer is running.</p>`;
  const slider = max > 1 ? `<div class="fl-slider pk-slider"><span>Use</span><input type="range" min="1" max="${max}" value="${use}" data-input="packn" aria-label="How many to use"><b>${use}</b></div>` : '';
  return `${head}${pick}${slider}<div class="acts"><button class="btn glow pk-use" data-act="packuse" ${max > 0 ? '' : 'disabled'}>USE</button></div>`;
}
