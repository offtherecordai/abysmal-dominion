/**
 * What's missing for an upgrade, and where to get it: for each resource you are short of, the building that makes
 * it (one tap to its sheet), Dredging on the Trench Map, and the Exchange. Prerequisite buildings get a jump too.
 */
import { BUILDINGS, type BuildingId } from '../data/buildings';
import { PLOT_BY_ID } from '../data/dome';
import { RESOURCES, RESOURCE_IDS, type ResourceId } from '../data/resources';
import * as A from '../core/actions';
import * as E from '../core/economy';
import { fmtNum } from '../core/format';
import type { GameState } from '../core/state';
import { esc } from './html';

/** The plot that holds a building (its highest level, if several), or null. */
export function plotOf(s: GameState, b: BuildingId): string | null {
  let best: string | null = null, lv = -1;
  for (const [id, p] of Object.entries(s.plots)) { const kind = p.building ?? PLOT_BY_ID[id]?.fixed; if (kind === b && p.level > lv) { best = id; lv = p.level; } }
  return best;
}
/** The building that produces a resource, if any. */
const producerOf = (r: ResourceId): BuildingId[] => (Object.keys(BUILDINGS) as BuildingId[]).filter((b) => BUILDINGS[b].produces?.resource === r);

/** A prerequisite line ("Requires Magma Core Lv 6") with a jump to that building, or ''. */
export function prereqLine(s: GameState, reason: string | undefined): string {
  const m = /^Requires (Magma Core|Thermal Exchanger) Lv (\d+)/.exec(reason ?? '');
  if (!m) return '';
  const b: BuildingId = m[1] === 'Magma Core' ? 'magmacore' : 'exchanger', at = plotOf(s, b);
  return `<div class="bs-req"><span aria-hidden="true">🔒</span><span class="grow">${esc(reason!)}</span>${at ? `<button class="btn sm" data-act="resgo" data-v="plot:${at}">Go to ${esc(BUILDINGS[b].name)}</button>` : ''}</div>`;
}

export function getResModal(s: GameState, plotId: string): string {
  const st = s.plots[plotId], b = st?.building ?? PLOT_BY_ID[plotId]?.fixed;
  if (!st || !b) return '';
  const next = st.level + 1, cost = E.buildingCost(b, next), chk = A.buildCheck(s, plotId);
  const short = chk.ok ? {} : chk.short ?? {};
  const rows = RESOURCE_IDS.filter((r) => (short[r] ?? 0) > 0).map((r) => {
    const prod = producerOf(r).map((p) => ({ p, at: plotOf(s, p) })).filter((x) => x.at && s.plots[x.at].level > 0);
    const perHour = Math.round(E.productionPerHour(s)[r] ?? 0);
    return `<div class="gr-row"><div class="row"><b>${esc(RESOURCES[r].name)}</b><span class="gr-miss">−${fmtNum(Math.ceil(short[r]!))}</span></div>
      <small class="meta">Have ${fmtNum(Math.floor(s.resources[r]))} of ${fmtNum(cost[r] ?? 0)}${perHour > 0 ? ` · making ${fmtNum(perHour)}/h` : ''}</small>
      <div class="gr-acts">${prod.slice(0, 2).map((x) => `<button class="btn sm" data-act="resgo" data-v="plot:${x.at}">⬆ ${esc(BUILDINGS[x.p].name)}</button>`).join('')}
        <button class="btn sm ghost" data-act="resgo" data-v="map">⛏ Dredge</button><button class="btn sm ghost" data-act="resgo" data-v="exchange">⇄ Exchange</button></div></div>`;
  }).join('');
  return `<div class="getres"><h2>${esc(BUILDINGS[b].name)} Lv ${next}</h2>
    ${prereqLine(s, chk.ok ? '' : chk.reason)}
    ${rows || '<p class="meta">Nothing missing: you can upgrade now.</p>'}</div>`;
}
