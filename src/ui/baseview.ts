/** The Dominion screen: the dome city, the building sheet and the Magma Core tier preview. */
import { BUILDINGS } from '../data/buildings';
import { PLOT_BY_ID } from '../data/dome';
import { RESOURCES } from '../data/resources';
import * as A from '../core/actions';
import * as E from '../core/economy';
import { fmtCompact, fmtTime } from '../core/format';
import * as P from '../core/progress';
import { type GameState } from '../core/state';
import { artThumb, buildingArt, buildingIcon, cityGround, domeScene } from './dome';
import { swimLayerHtml } from './domeswim';
import { costHtml, esc, sprite } from './html';
import { queueBox, tutClass } from './common';
import type { UiState } from './types';

/** Buildings that open their own screen from the building sheet. */
const BUILDING_SCREEN: Partial<Record<string, { act: string; v: string; label: string }>> = {
  barracks: { act: 'openfleet', v: 'drydock', label: 'Train Troops' }, dome: { act: 'openfleet', v: 'medbay', label: 'Repair Bay' },
  archive: { act: 'tab', v: 'research', label: '⚙ Trench Engineering' }, subdock: { act: 'tab', v: 'sublevel', label: 'Depths' },
  hall: { act: 'radar', v: '', label: '📡 Sonar Radar' }, relicbeacon: { act: 'tab', v: 'heroes', label: 'Heroes' },
};
const ICO = {
  power: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>',
  output: '<svg viewBox="0 0 24 24"><path d="M4 18h16M7 18V9M12 18V5M17 18v-6"/></svg>',
  capacity: '<svg viewBox="0 0 24 24"><path d="M4 7h16v12H4zM8 7V4h8v3"/></svg>',
  time: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/></svg>',
  heat: '<svg viewBox="0 0 24 24"><path d="M12 3c2 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-3 0-5 1-8z"/></svg>',
  level: '<svg viewBox="0 0 24 24"><path d="M12 3l9 6-9 6-9-6zM3 15l9 6 9-6"/></svg>',
  open: '<svg viewBox="0 0 24 24"><path d="M5 12h12M13 6l6 6-6 6"/></svg>',
};
const DOME_ICON = {
  backpack: '<path d="M7 8V6a5 5 0 0 1 10 0v2M5 8h14v13H5zM9 13h6"/>',
  raids: '<path d="M5 19L19 5M14 5h5v5M5 14l5 5M3 21l3-3"/>',
  repair: '<path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10zM12 9v6M9 12h6"/>',
};
const buildingPower = (l: number) => l * l * 30;
/** What a building holds or carries at level `l` (beds, protected stock, troops per fleet, fleets, storage). */
function capacityAt(s: GameState, b: string, l: number): { label: string; v: number } | null {
  const d = BUILDINGS[b as keyof typeof BUILDINGS];
  if (b === 'dome') return { label: 'Beds', v: Math.round(E.hospitalCap(s) * (250 + l * 160 + E.level(s, 'magmacore') * 40) / Math.max(1, 250 + E.level(s, 'dome') * 160 + E.level(s, 'magmacore') * 40)) };
  if (b === 'vault') return { label: 'Protected', v: 4000 + l * 5000 };
  if (b === 'barracks') return { label: 'Per fleet', v: 120 + l * 40 + E.level(s, 'subdock') * 60 };
  if (b === 'subdock') return { label: 'Fleets', v: 1 + (l > 0 ? 1 + Math.floor(l / 6) : 0) };
  if (d.storagePerLevel) return { label: 'Storage', v: d.storagePerLevel * l };
  return null;
}
const perHour = (b: string, l: number) => { const p = BUILDINGS[b as keyof typeof BUILDINGS].produces; return p ? p.perHour * l * (1 + 0.1 * (l - 1)) : 0; };
function upgradeRows(s: GameState, b: string, lv: number, canUp: boolean): { icon: string; label: string; cur: string; next: string }[] {
  const d = BUILDINGS[b as keyof typeof BUILDINGS], n = lv + 1;
  const rows = [{ icon: ICO.power, label: 'Power', cur: fmtCompact(buildingPower(lv)), next: fmtCompact(buildingPower(n)) }];
  if (d.produces) rows.push({ icon: ICO.output, label: `${RESOURCES[d.produces.resource].short}/hr`, cur: fmtCompact(perHour(b, lv)), next: fmtCompact(perHour(b, n)) });
  const c0 = capacityAt(s, b, lv), c1 = capacityAt(s, b, n);
  if (c0 && c1) rows.push({ icon: ICO.capacity, label: c0.label, cur: fmtCompact(c0.v), next: fmtCompact(c1.v) });
  if (d.heatPerLevel) rows.push({ icon: ICO.heat, label: 'Heat', cur: `+${d.heatPerLevel * lv}`, next: `+${d.heatPerLevel * n}` });
  if (canUp) rows.push({ icon: ICO.time, label: 'Time', cur: '', next: fmtTime(E.buildingTime(s, b as keyof typeof BUILDINGS, n)) });
  return rows;
}
/** Station names inside each building: the same few numbers as the sheet, as rooms of the structure. */
const ROOMS: Record<string, [string, string, string]> = {
  magmacore: ['Core Chamber', 'Plasma Conduits', 'Control Deck'], exchanger: ['Heat Coils', 'Coolant Loop', 'Valve Room'], dome: ['Recovery Ward', 'Bed Racks', 'Surgery Bay'],
  barracks: ['Dry Berths', 'Crew Quarters', 'Launch Rails'], quarry: ['Crusher Jaws', 'Ore Hoppers', 'Conveyor'], ventrig: ['Vent Taps', 'Gas Tanks', 'Pump Room'],
  kelpfarm: ['Grow Racks', 'Seed Vats', 'Light Array'], smeltery: ['Crucibles', 'Ingot Store', 'Pour Floor'], archive: ['Data Stacks', 'Study Hall', 'Engineering'],
  relicbeacon: ['Sonar Dish', 'Signal Room', 'Hero Hall'], vault: ['Strongroom', 'Lock Ring', 'Ledger'], temple: ['Altar', 'Relic Niche', 'Arch Gate'],
  subdock: ['Fleet Berths', 'Command Deck', 'Chart Room'], hall: ['Radar Dish', 'Plot Table', 'Signal Deck'], mirror: ['Mirror Field', 'Focus Lens', 'Heat Sink'],
};
/** The interior: the building large over its hall, and big-number station cards with one or two words each. */
function interiorView(s: GameState, b: string, lv: number, scr: { act: string; v: string; label: string } | undefined): string {
  const d = BUILDINGS[b as keyof typeof BUILDINGS], rooms = ROOMS[b] ?? ['Main Hall', 'Store', 'Deck'];
  const cap = capacityAt(s, b, lv), art = buildingArt(b as keyof typeof BUILDINGS);
  const cards: string[] = [
    `<div class="st-card"><i>${ICO.level}</i><b>Lv ${lv}</b><small>${rooms[0]}</small></div>`,
    `<div class="st-card"><i>${ICO.power}</i><b>${fmtCompact(buildingPower(lv))}</b><small>Power</small></div>`,
  ];
  if (d.produces) cards.push(`<div class="st-card"><i>${ICO.output}</i><b>${fmtCompact(perHour(b, lv))}</b><small>${RESOURCES[d.produces.resource].short}/hr</small></div>`);
  if (cap) cards.push(`<div class="st-card" title="${cap.label}"><i>${ICO.capacity}</i><b>${fmtCompact(cap.v)}</b><small>${rooms[1]}</small></div>`);
  if (d.heatPerLevel) cards.push(`<div class="st-card"><i>${ICO.heat}</i><b>+${d.heatPerLevel * lv}</b><small>Heat</small></div>`);
  if (scr && lv) cards.push(`<button class="st-card go" data-act="${scr.act}" data-v="${scr.v}"><i>${ICO.open}</i><b>${esc(scr.label.replace(/^\S+\s(?=[A-Z])/, ''))}</b><small>${rooms[2]}</small></button>`);
  return `<div class="int-view" style="--int:url('${sprite('dome_interior.jpg')}')">${art ? `<img class="int-art" src="${art}" alt="" draggable="false">` : ''}<span class="int-name">${esc(d.short)}</span></div>
    <div class="st-grid">${cards.join('')}</div>
    <div class="up-acts"><button class="btn big ghost" data-act="interior"><b>BACK</b><small>Upgrade</small></button></div>`;
}

/** The building sheet only slides up when it opens or the building changes. */
let sheetShown = '';

function buildingSheet(s: GameState, ui: UiState): string {
  if (!ui.sheet) { sheetShown = ''; return ''; }
  const pl = PLOT_BY_ID[ui.selectedPlot], st = s.plots[ui.selectedPlot];
  if (!pl || !st) return '';
  const enter = sheetShown === pl.id ? '' : ' enter';
  sheetShown = pl.id;
  const b = st.building ?? pl.fixed;
  const close = `<button class="bs-close" data-act="closesheet" aria-label="Close">✕</button>`;
  let head = '', body = '';
  if (!b) {
    const choices = A.openPlotChoices(s);
    head = `<div class="bs-ico pad">＋</div><div class="bs-title"><h3>Open plot</h3><span class="meta">Choose a structure for this plot</span></div>`;
    body = `<div class="bs-choices">${choices.map((c) => { const chk = A.buildCheck(s, pl.id, c); return `<div class="bs-choice">${buildingArt(c) ? `<img class="bs-art" src="${buildingArt(c)}" alt="" draggable="false">` : ''}<span class="bs-cinfo"><b>${esc(BUILDINGS[c].name)}</b><small class="bs-time">⏱ ${fmtTime(E.buildingTime(s, c, 1))}</small>${costHtml(s, E.buildingCost(c, 1))}</span>
      <button class="btn sm" data-act="buildnew" data-v="${pl.id}" data-b="${c}" title="${esc(BUILDINGS[c].description.split(/(?<=\.)\s/)[0])}" ${chk.ok || chk.short ? '' : 'disabled'}>Build</button></div>`; }).join('')}</div>`;
  } else {
    const d = BUILDINGS[b], next = st.level + 1, chk = A.buildCheck(s, pl.id);
    const canUp = next <= d.maxLevel;
    const busy = s.queues.build.find((q) => q.target === pl.id);
    const scr = BUILDING_SCREEN[b];
    const pv = b === 'magmacore' ? A.tierPreview(s) : null;
    const art = buildingArt(b), thumb = artThumb(pl.id);
    head = `${art ? `<img class="bs-ico sprite" src="${art}" alt="" draggable="false">` : thumb ? `<span class="bs-ico art" style="${thumb}" aria-hidden="true"></span>` : ''}<div class="bs-title"><h3>${esc(d.name)}</h3><span class="meta">Level ${st.level} / ${d.maxLevel}${busy ? ` · upgrading <b data-until="${busy.endAt}">${fmtTime((busy.endAt - s.now) / 1000)}</b>` : ''}</span></div>`;
    head += `<button class="i-btn bs-what" data-act="tip" data-v="${esc(d.description)}" aria-label="What it does" title="${esc(d.description)}">?</button>`;
    if (ui.interior) body = interiorView(s, b, st.level, scr);
    else {
      // Current → Next: Power, Output per hour, Capacity and Time, in big numbers.
      const rows = upgradeRows(s, b, st.level, canUp).map((r) => `<div class="up-row"><span class="up-l"><i aria-hidden="true">${r.icon}</i>${r.label}</span><b class="up-cur">${r.cur}</b>${canUp ? `<i class="up-arrow" aria-hidden="true">→</i><b class="up-next">${r.next}</b>` : ''}</div>`).join('');
      const upBtn = busy ? '' : canUp ? `<button class="btn big upg up-main${tutClass(ui, s, `build-${pl.id}`)}" data-act="build" data-v="${pl.id}" ${chk.ok || chk.short || chk.reason === 'All builders busy' ? '' : 'disabled'}><b>${st.level ? 'UPGRADE' : 'CONSTRUCT'}</b><small>Lv ${next}</small></button>` : '<span class="up-max">MAX LEVEL</span>';
      const boost = busy ? (s.acceleratorMinutes ? `<button class="btn big sapphire up-boost" data-act="accelerator" data-v="${busy.id}" data-min="60"><b>BOOST</b><small>−1h</small></button>` : `<button class="btn big sapphire up-boost" data-act="crystalfinish" data-v="${busy.id}"><b>BOOST</b><small><i class="cry" aria-hidden="true"></i> ${A.crystalsToFinish((busy.endAt - s.now) / 1000)}</small></button>`)
        : `<button class="btn big sapphire up-boost" disabled title="Boost speeds up an upgrade in progress"><b>BOOST</b><small>—</small></button>`;
      body = `<div class="up-grid">${rows}</div>
        ${busy ? `<div class="bs-busy">${queueBox(s, busy, st.level ? `Upgrading to Lv ${busy.amount}` : 'Under construction')}</div>` : canUp ? `<div class="bs-cost">${costHtml(s, E.buildingCost(b, next))}</div>` : ''}
        <div class="up-acts">${upBtn}${boost}<button class="btn big ghost up-inspect" data-act="interior"><b>INSPECT</b><small>Interior</small></button></div>
        <div class="bs-acts">${scr && st.level ? `<button class="btn sapphire" data-act="${scr.act}" data-v="${scr.v}">${scr.label}</button>` : ''}${pv?.next ? `<button class="btn ghost" data-act="preview" title="Next tier: ${esc(pv.next.name)} at Lv ${pv.next.minMagmaCore}">✦ Tier Preview</button>` : ''}</div>
        ${canUp && !chk.ok && !busy ? `<div class="reason">${esc(chk.reason)}</div>` : ''}`;
    }
  }
  return `<div class="sheet-scrim" data-act="closesheet" aria-hidden="true"></div>
    <section class="bsheet${enter}" aria-label="Building"><i class="bs-grip" aria-hidden="true"></i><header class="bs-head">${head}${close}</header><div class="bs-body" data-keep="sheet">${body}</div></section>`;
}

export function baseView(s: GameState, ui: UiState, badges: Record<string, number> = {}): string {
  const tier = E.domeTier(s);
  const queueTargets = new Set(s.queues.build.map((q) => q.target));
  const upgradable = new Set(A.unlockedPlots(s).filter((p) => s.plots[p.id].building && A.buildCheck(s, p.id).ok).map((p) => p.id));
  const tut = !s.tutorial.done ? P.TUTORIAL[s.tutorial.step]?.target : undefined;
  const scene = domeScene(s, { tier, life: swimLayerHtml(), skin: s.skins.equipped, selectedPlot: ui.sheet ? ui.selectedPlot : null, tutTarget: ui.sheet && tut === `build-${ui.selectedPlot}` ? undefined : tut, queueTargets, upgradable });
  // A slim row on the empty dome glass, top-left: the two screens with neither a building in the city nor a place
  // on the dock (the Shop and the Depths are dock tabs; the Drydock and Archive open from their buildings).
  // Icon buttons with counters, the same as the Trench rail: Backpack, Raids and the Medbay's repairs.
  const hurt = Object.values(s.wounded).reduce((n, v) => n + (v ?? 0), 0);
  const tutTab = !s.tutorial.done ? P.TUTORIAL[s.tutorial.step]?.tab : undefined;
  const side = ([['tab', 'backpack', DOME_ICON.backpack, 'Backpack', badges.backpack ?? 0], ['tab', 'raids', DOME_ICON.raids, 'Raids', badges.raids ?? 0], ['openfleet', 'medbay', DOME_ICON.repair, 'Repair', hurt]] as const)
    .map(([act, v, ico, label, n]) => `<button class="rail-btn${tutTab === v ? ' tut-target' : ''}" data-act="${act}" data-v="${v}" title="${label}${n ? ` · ${n}` : ''}"><svg viewBox="0 0 24 24" aria-hidden="true">${ico}</svg><small>${label}</small>${n ? `<i class="dot">${n > 99 ? '99+' : n}</i>` : ''}</button>`).join('');
  const dropReady = P.supplyChestReady(s);
  const drop = s.tutorial.done ? `<button class="city-drop${dropReady ? ' ready' : ''}" data-act="supply" title="Free supply drop" aria-label="Free supply drop${dropReady ? ': ready' : ''}"><img src="${sprite('ui/crate_closed')}" alt="" draggable="false">${dropReady ? '<i class="dot">1</i>' : `<b data-until="${s.chests.supplyReadyAt}">${fmtTime((s.chests.supplyReadyAt - s.now) / 1000)}</b>`}</button>` : '';
  return `<div class="city-screen">
    <div class="city" data-keep="city">${cityGround(scene)}</div>
    <nav class="city-hud tl" aria-label="Shortcuts">${side}</nav>${drop}
    ${buildingSheet(s, ui)}
  </div>`;
}

export function previewModal(s: GameState): string {
  const pv = A.tierPreview(s);
  if (!pv.next) return `<h2>Sovereign Abyssal Metropolis</h2><p class="sub">You've reached the final dome tier. Customize it with Dome Skins.</p>`;
  const n = pv.next;
  const scene = domeScene(s, { tier: n, skin: s.skins.equipped, preview: true });
  const cur = domeScene(s, { tier: pv.current, skin: s.skins.equipped, preview: true, markNew: false });
  return `<h2>Next Dome Tier: ${esc(n.name)}</h2><p class="sub">${esc(n.description)}</p>
    <div class="preview-grid"><div><div class="meta">NOW · Tier ${pv.current.tier}</div><div class="pv-crop">${cityGround(cur, true)}</div></div><div><div class="meta" style="color:var(--glow)">AT MAGMA CORE LV ${n.minMagmaCore} · Tier ${n.tier}</div><div class="pv-crop">${cityGround(scene, true)}</div></div></div>
    <div class="row-flex mt"><div class="grow"><div class="chips">${n.features.map((f) => `<span>${esc(f)}</span>`).join('')}</div>
      ${pv.newBuildings.length ? `<div class="pv-new">${pv.newBuildings.map((b) => `<span class="pv-b">${buildingIcon(b, 'pv-ico')}<b>${esc(BUILDINGS[b].name)}</b></span>`).join('')}</div>` : ''}
      <div class="meta mt">Unlocks ${pv.newPlots} plots${pv.newBuildings.length ? ', including the structures above' : ''}. ${pv.levelsToGo} Magma Core level${pv.levelsToGo === 1 ? '' : 's'} to go.</div></div>
      <button class="btn" data-act="closemodal-selob">Upgrade Magma Core</button></div>`;
}
