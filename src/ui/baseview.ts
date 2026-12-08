/** The Dominion screen: the dome city, the building sheet and the Magma Core tier preview. */
import { BUILDINGS } from '../data/buildings';
import { PLOT_BY_ID } from '../data/dome';
import { RESOURCES } from '../data/resources';
import * as A from '../core/actions';
import * as E from '../core/economy';
import { fmtCompact, fmtNum, fmtTime } from '../core/format';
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
    const stats: string[] = [];
    const canUp = next <= d.maxLevel;
    /** Current value, plus the next level's in cyan when an upgrade is available. */
    const stat = (label: string, at: (l: number) => string) => stats.push(`<span><small>${label}</small><b>${at(st.level)}${canUp ? ` <em class="bs-next">→ ${at(next)}</em>` : ''}</b></span>`);
    const out = (l: number) => d.produces!.perHour * l * (1 + 0.1 * (l - 1));
    if (d.produces) stat('Output', (l) => `${fmtNum(out(l))}${l === st.level ? ` ${RESOURCES[d.produces!.resource].short}/h` : ''}`);
    if (d.heatPerLevel) stat('Heat', (l) => `+${d.heatPerLevel! * l}`);
    if (d.storagePerLevel) stat('Storage', (l) => `+${fmtCompact(d.storagePerLevel! * l)}`);
    if (d.gasBurnPerLevel) stats.push(`<span><small>Gas burn</small><b>${d.gasBurnPerLevel * st.level}/h</b></span>`);
    if (next <= d.maxLevel) stats.push(`<span><small>Upgrade</small><b>${fmtTime(E.buildingTime(s, b, next))}</b></span>`);
    const busy = s.queues.build.find((q) => q.target === pl.id);
    const scr = BUILDING_SCREEN[b];
    const pv = b === 'magmacore' ? A.tierPreview(s) : null;
    const art = buildingArt(b), thumb = artThumb(pl.id);
    head = `${art ? `<img class="bs-ico sprite" src="${art}" alt="" draggable="false">` : thumb ? `<span class="bs-ico art" style="${thumb}" aria-hidden="true"></span>` : ''}<div class="bs-title"><h3>${esc(d.name)}</h3><span class="meta">Level ${st.level} / ${d.maxLevel}${busy ? ` · upgrading <b data-until="${busy.endAt}">${fmtTime((busy.endAt - s.now) / 1000)}</b>` : ''}</span></div>`;
    // A compact drawer: numbers and buttons only. The description sits behind the [?] in the header.
    head += `<button class="i-btn bs-what" data-act="tip" data-v="${esc(d.description)}" aria-label="What it does" title="${esc(d.description)}">?</button>`;
    body = `${stats.length ? `<div class="bs-stats">${stats.join('')}</div>` : ''}
      ${busy ? `<div class="bs-busy">${queueBox(s, busy, `🔨 ${st.level ? `Upgrading to Lv ${busy.amount}` : 'Under construction'}`)}</div>` : next <= d.maxLevel ? `<div class="bs-cost">${costHtml(s, E.buildingCost(b, next))}</div>` : ''}
      <div class="bs-acts">
        ${busy ? '' : canUp ? `<button class="btn upg${tutClass(ui, s, `build-${pl.id}`)}" data-act="build" data-v="${pl.id}" ${chk.ok || chk.short || chk.reason === 'All builders busy' ? '' : 'disabled'}>${st.level ? `▲ Upgrade · Lv ${next}` : 'Construct'}</button>` : '<span class="meta">Max level</span>'}
        ${scr && st.level ? `<button class="btn sapphire" data-act="${scr.act}" data-v="${scr.v}">${scr.label}</button>` : ''}
        ${pv?.next ? `<button class="btn ghost" data-act="preview" title="Next tier: ${esc(pv.next.name)} at Lv ${pv.next.minMagmaCore}">✦ Tier Preview</button>` : ''}
      </div>
      ${next <= d.maxLevel && !chk.ok && !busy ? `<div class="reason">${esc(chk.reason)}</div>` : ''}`;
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
  const side = ([['backpack', '🎒', 'Backpack'], ['raids', '🗡', 'Raids']] as const)
    .map(([tab, ico, label]) => `<button class="city-btn${!s.tutorial.done && P.TUTORIAL[s.tutorial.step]?.tab === tab ? ' tut-target' : ''}" data-act="tab" data-v="${tab}" title="${label}${badges[tab] ? ` · ${badges[tab]} new` : ''}"><span aria-hidden="true">${ico}</span><small>${label}</small>${badges[tab] ? '<i class="pip" aria-hidden="true"></i>' : ''}</button>`).join('');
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
