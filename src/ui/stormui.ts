/** Abyssal Pressure Storm: the HUD pill, the Events card, the map gauge and the info sheet (rules, Core Overdrive, Surge Supply). */
import { COVENANT_CRATE, LOW_FUEL, LOW_HEAT_SLOW_PCT, MAX_FREE_CELLS, OVERDRIVE, STORM_GAS_PCT, STORM_MARCH_SLOW_PCT, SURGE_NODE, SURGE_PACKS, lowHeat, overdriveOn, stormInfo, stormOf, stormReward, type StormInfo } from '../core/storm';
import type { GameState } from '../core/state';
import { SKU_BY_ID } from '../monetization/catalog';
import type { StoreService } from '../monetization/store';
import { SEA_MONSTERS } from '../data/content';
import { monsterArt, surgeAura } from './art';
import { chips } from './common';
import { esc, itemIcon, priceHtml, sprite } from './html';

/** HH:MM (or MM:SS inside the last hour), the format the storm herald counts down in. */
export function stormClock(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000)), p = (n: number) => String(n).padStart(2, '0');
  return sec >= 3600 ? `${p(Math.floor(sec / 3600))}:${p(Math.floor((sec % 3600) / 60))}` : `${p(Math.floor(sec / 60))}:${p(sec % 60)}`;
}
const clock = (s: GameState, until: number) => `<b data-until="${until}" data-fmt="hm">${stormClock(until - s.now)}</b>`;
const LABEL = { forecast: 'Pressure surge in', active: 'Pressure storm', cooldown: 'Storm passed · next forecast in' } as const;
const icon = '<svg class="st-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9c3-3 6 3 9 0s6 3 9 0M3 14c3-3 6 3 9 0s6 3 9 0M3 19c3-3 6 3 9 0s6 3 9 0"/></svg>';

/** The compact pill in the alert bar: forecast countdown, live storm, or a quiet recovery marker. */
export function stormChip(s: GameState): string {
  const i = stormInfo(s);
  const text = i.phase === 'forecast' ? 'Pressure surge in' : i.phase === 'active' ? 'Storm' : 'Calm';
  return `<button class="ab-chip storm ph-${i.phase}" data-act="storm" title="Abyssal Pressure Storm: ${LABEL[i.phase]} ${stormClock(i.until - s.now)}">${icon}<small>${text}</small>${i.phase === 'cooldown' ? '' : clock(s, i.until)}${overdriveOn(s) ? '<i class="st-od" title="Core Overdrive is running">OD</i>' : ''}</button>`;
}

/** The same pill for the Dominion and the Trench Map, where alerts ride the rail on the right edge. */
export function stormRailChip(s: GameState): string {
  const i = stormInfo(s);
  return `<button class="al-chip storm ph-${i.phase}" data-act="storm" title="Abyssal Pressure Storm: ${LABEL[i.phase]} ${stormClock(i.until - s.now)}"><span class="al-ico" aria-hidden="true">${icon}</span>${clock(s, i.until)}<small>${i.phase === 'forecast' ? 'Surge in' : i.phase === 'active' ? 'Storm' : 'Calm'}</small></button>`;
}

/** Trench Map gauge: the forecast countdown, then the live storm. Hidden during recovery. */
export function stormGauge(s: GameState): string {
  const i = stormInfo(s);
  if (i.phase === 'cooldown' || !s.tutorial.done) return '';
  const tag = overdriveOn(s) ? '<em>Overdrive</em>' : i.phase === 'active' && lowHeat(s) ? '<em>Low heat</em>' : '';
  return `<button class="storm-gauge ph-${i.phase}${lowHeat(s) ? ' low' : ''}" data-act="storm" title="Abyssal Pressure Storm: tap for details">${icon}<span><small>${i.phase === 'active' ? 'Pressure storm' : 'Pressure surge in'}</small>${clock(s, i.until)}</span>${tag}</button>`;
}

function statusLine(s: GameState, i: StormInfo): string {
  if (i.phase === 'forecast') return `<p class="sm-status ph-forecast"><b>PRESSURE SURGE IN ${clock(s, i.until)}</b><span>Forecast: the storm lasts 2 hours once it arrives. Marches will sail ${STORM_MARCH_SLOW_PCT}% slower.</span></p>`;
  if (i.phase === 'active') return `<p class="sm-status ph-active"><b>STORM OVERHEAD · ${clock(s, i.until)} LEFT</b><span>${lowHeat(s) ? `Low-Heat Conservation: new build and training jobs run ${LOW_HEAT_SLOW_PCT}% slower until Gas and Kelp are back above ${LOW_FUEL}.` : `The Magma Core is holding. High winds and violent currents: marches sail ${STORM_MARCH_SLOW_PCT}% slower.`}</span></p>`;
  return `<p class="sm-status ph-cooldown"><b>RECOVERY · next forecast in ${clock(s, i.until)}</b><span>The trench is calm. Rewards from the last storm are in your log.</span></p>`;
}

function packs(store: StoreService): string {
  return `<div class="sm-packs">${SURGE_PACKS.map((id) => { const k = SKU_BY_ID[id];
    return `<div class="sm-pack"><img class="sm-pack-art" src="${sprite(`storm/${k.sku}.webp`)}" alt="" draggable="false"><b>${esc(k.name)}</b>${chips(k.grants)}<button class="btn sm" data-act="buy" data-v="${k.sku}">${priceHtml(store.displayPrice(k))}</button></div>`; }).join('')}</div>
    <p class="meta">Optional, with no purchase limits. Buying either pack lights the <b>Covenant Supply Beacon</b>: every other member of your Covenant gets a ${itemIcon('supply_crate')}Covenant Supply Crate (+${COVENANT_CRATE.ventgas} GAS, +${COVENANT_CRATE.rations} KELP, +${COVENANT_CRATE.charge} Searchlight Charge). Crates only come from purchased packs.</p>`;
}
const bossList = () => `<div class="sm-bosses">${SEA_MONSTERS.filter((b) => b.storm).map((b) => `<div class="sm-boss"><span class="md-art-wrap"><img src="${sprite(monsterArt(b))}" alt="" draggable="false">${surgeAura(b)}</span><div><b>${esc(b.name)}</b><small>${esc(b.storm!.title)} · Lv ${b.level} · ${b.rally ? 'Covenant rally' : 'solo hunt'}</small><small class="sb-lore">${esc(b.storm!.lore)}</small><small><em>${esc(b.storm!.ability)}:</em> ${esc(b.storm!.note)}</small></div></div>`).join('')}</div>`;

/** Body of the info sheet. `dev` adds the playtest phase buttons. */
export function stormModal(s: GameState, store: StoreService, dev: boolean): string {
  const i = stormInfo(s), st = stormOf(s), od = overdriveOn(s), r3 = stormReward(3);
  const odBtn = od ? `<button class="btn" disabled>Overdrive running · ${clock(s, st.overdriveUntil)}</button>`
    : `<button class="btn sm-od" data-act="overdrive" ${i.phase === 'active' && st.fuelCells > 0 ? '' : 'disabled'}>${i.phase !== 'active' ? 'Available during the storm' : st.fuelCells > 0 ? 'Light Core Overdrive · 1 Fuel Cell' : 'Needs 1 Core Fuel Cell'}</button>`;
  return `<div class="storm-sheet"><h2>Abyssal Pressure Storm</h2>${statusLine(s, i)}
    <h4>How it works</h4>
    <ul class="sm-rules">
      <li>Once a week (Saturday 18:00 UTC) trench pressure surges for <b>2 hours</b>. The Magma Core burns ${STORM_GAS_PCT}% more Hydrothermal Gas while it lasts.</li>
      <li><b>High Winds and Violent Currents:</b> every march sails ${STORM_MARCH_SLOW_PCT}% slower during the storm.</li>
      <li><b>Nothing is ever lost.</b> If Gas or Kelp runs under ${LOW_FUEL}, the dome enters Low-Heat Conservation: new build and training jobs take ${LOW_HEAT_SLOW_PCT}% longer until you restock. No buildings, troops or progress are harmed.</li>
      <li><b>Storm bosses</b> surface on the Trench Map only while the storm is overhead, and are gone when it ends. Each drops Pulse Filaments, hero XP and a Core Fuel Cell. Exposed Thermal Vents and Sunken Salvage Pods gather ${SURGE_NODE.speedPct}% faster for ${SURGE_NODE.yieldPct}% more.</li>
      <li>When it passes, the recovery log pays Gas and Kelp for every storm boss beaten and surge pocket dredged (3 targets: +${r3.ventgas} GAS, +${r3.rations} KELP, +${r3.filament} Pulse Filament, +${r3.cells} Core Fuel Cell).</li>
    </ul>
    <h4>Storm bosses</h4>${bossList()}
    <h4>Prepare for free</h4>
    <p class="meta">Keep ${LOW_FUEL}+ Gas and Kelp in store, and have a fleet home. Each forecast issues one free Core Fuel Cell (while you hold fewer than ${MAX_FREE_CELLS}), and surge targets drop more.</p>
    <div class="sm-od-box${od ? ' on' : ''}"><div class="grow"><b>Core Overdrive</b><small>2 hours: +${OVERDRIVE.marchPct}% march speed · +${OVERDRIVE.yieldPct}% hunt and dredging yield · Searchlight recharges ${Math.round((OVERDRIVE.chargeMult - 1) * 100)}% faster</small><small>${itemIcon('fuel_cell')}Core Fuel Cells: <b>${st.fuelCells}</b></small></div>${odBtn}</div>
    <h4>Surge Supply</h4>${packs(store)}
    ${dev ? `<div class="sm-dev"><small>Playtest: jump to</small>${(['forecast', 'active', 'cooldown'] as const).map((p) => `<button class="btn sm ghost" data-act="stormdebug" data-v="${p}">${p === 'cooldown' ? 'Recovery' : p === 'active' ? 'Active storm' : 'Forecast'}</button>`).join('')}<button class="btn sm ghost" data-act="stormdebug" data-v="cell">+1 Fuel Cell</button></div>` : ''}</div>`;
}

/** The card at the top of the Events tab. */
export function stormCard(s: GameState): string {
  const i = stormInfo(s), st = stormOf(s);
  return `<div class="card storm-card ph-${i.phase}"><div class="row-flex">${icon}<div class="grow"><h3>Abyssal Pressure Storm ${i.phase === 'active' ? '<span class="tag live">LIVE</span>' : i.phase === 'forecast' ? '<span class="tag">FORECAST</span>' : '<span class="tag">RECOVERY</span>'}</h3>
    <div class="meta">${i.phase === 'forecast' ? 'PRESSURE SURGE IN' : i.phase === 'active' ? 'Storm ends in' : 'Next forecast in'} ${clock(s, i.until)} · Core Fuel Cells: <b>${st.fuelCells}</b>${overdriveOn(s) ? ' · <b>Core Overdrive running</b>' : ''}${i.phase === 'active' ? ` · Surge targets cleared: <b>${st.scoreFor === i.id ? st.score : 0}</b>` : ''}</div></div>
    <button class="btn sm" data-act="storm">${i.phase === 'active' ? 'Storm status' : 'Rules & rewards'}</button></div></div>`;
}
