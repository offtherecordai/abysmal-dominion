/** The Dominion screen: the dome city, the building sheet and the Magma Core tier preview. */
import { mailUnread } from './mail';
import { BAY_TROOPS, BUILDINGS, type BuildingId } from '../data/buildings';
import { TROOPS, TROOP_CLASSES, squadSize, type TroopClass } from '../data/troops';
import { PLOT_BY_ID } from '../data/dome';
import { RESOURCES } from '../data/resources';
import * as A from '../core/actions';
import * as E from '../core/economy';
import { fmtCompact, fmtTime } from '../core/format';
import * as P from '../core/progress';
import { type GameState } from '../core/state';
import { ACCENT, DISTRICTS, artThumb, buildingArt, buildingIcon, plotDistrict, roleIcon } from './dome';
import { CLASS_COLOR, TROOP_ART } from './art';
import type { View3DOpts } from './dome3d';
import { buildingPicture, paintedMini } from './painted';

/** A building's picture: the 3D model at its level when the 3D view runs, else the painted sprite. */
const bArt = (b: BuildingId, lv = 1): string | null => buildingPicture(b, lv) ?? buildingArt(b);
import { costHtml, esc, sprite } from './html';
import { cmdBadge } from './engage';
import { queueBox, tutClass } from './common';
import type { UiState } from './types';
import { bubblesFor } from './loopsui';
import { prereqLine } from './getres';
import * as Pg from '../core/powergrid';
import { ROLE_INFO, housing, injuredTotal, population, type CrewRole } from '../core/crewstate';

/** Buildings that open their own screen from the building sheet. */
const BUILDING_SCREEN: Partial<Record<string, { act: string; v: string; label: string }>> = {
  barracks: { act: 'openfleet', v: 'drydock', label: 'Train Troops' }, dome: { act: 'openfleet', v: 'medbay', label: 'Repair Bay' },
  archive: { act: 'tab', v: 'research', label: '⚙ Trench Engineering' }, subdock: { act: 'tab', v: 'map', label: 'Trench Map' },
  hall: { act: 'tab', v: 'covenant', label: 'Covenant' }, relicbeacon: { act: 'radar', v: '', label: '📡 Sonar Radar' },
  hullbay: { act: 'openbay', v: 'ironclad', label: 'Train Hullguards' }, spearbay: { act: 'openbay', v: 'rifleman', label: 'Train Spearheads' }, diverbay: { act: 'openbay', v: 'sapper', label: 'Train Divers' },
  goliathbay: { act: 'openbay', v: 'rally', label: 'Train Goliaths' }, temple: { act: 'tab', v: 'heroes', label: 'Heroes' },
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
const MAIL_ICON = '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>';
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
/** A bonus building's bonus at level `l`, as shown: "+12%" (or "+24" for points). */
const bonusAt = (b: string, l: number) => { const bo = BUILDINGS[b as BuildingId].bonus; return bo ? `+${+(bo.perLevel * l).toFixed(1)}${bo.kind === 'integrity' ? '' : '%'}` : ''; };
const perHour = (b: string, l: number) => { const p = BUILDINGS[b as keyof typeof BUILDINGS].produces; return p ? p.perHour * l * (1 + 0.1 * (l - 1)) : 0; };
function upgradeRows(s: GameState, b: string, lv: number, canUp: boolean): { icon: string; label: string; cur: string; next: string }[] {
  const d = BUILDINGS[b as keyof typeof BUILDINGS], n = lv + 1;
  const rows = [{ icon: ICO.power, label: 'Power', cur: fmtCompact(buildingPower(lv)), next: fmtCompact(buildingPower(n)) }];
  if (d.produces) rows.push({ icon: ICO.output, label: `${RESOURCES[d.produces.resource].short}/hr`, cur: fmtCompact(perHour(b, lv)), next: fmtCompact(perHour(b, n)) });
  const c0 = capacityAt(s, b, lv), c1 = capacityAt(s, b, n);
  if (c0 && c1) rows.push({ icon: ICO.capacity, label: c0.label, cur: fmtCompact(c0.v), next: fmtCompact(c1.v) });
  if (d.heatPerLevel) rows.push({ icon: ICO.heat, label: 'Heat', cur: `+${d.heatPerLevel * lv}`, next: `+${d.heatPerLevel * n}` });
  if (d.bonus) rows.push({ icon: ICO.level, label: d.bonus.label, cur: bonusAt(b, lv), next: bonusAt(b, n) });
  if (canUp) rows.push({ icon: ICO.time, label: 'Time', cur: '', next: fmtTime(E.buildingTime(s, b as keyof typeof BUILDINGS, n)) });
  return rows;
}
/** Station names inside each building: the same few numbers as the sheet, as rooms of the structure. */
const ROOMS: Record<string, [string, string, string]> = {
  magmacore: ['Core Chamber', 'Plasma Conduits', 'Control Deck'], exchanger: ['Heat Coils', 'Coolant Loop', 'Valve Room'], dome: ['Recovery Ward', 'Bed Racks', 'Surgery Bay'],
  barracks: ['Dry Berths', 'Crew Quarters', 'Launch Rails'], quarry: ['Crusher Jaws', 'Ore Hoppers', 'Conveyor'], ventrig: ['Vent Taps', 'Gas Tanks', 'Pump Room'],
  kelpfarm: ['Grow Racks', 'Seed Vats', 'Light Array'], smeltery: ['Crucibles', 'Ingot Store', 'Pour Floor'], archive: ['Data Stacks', 'Study Hall', 'Engineering'],
  relicbeacon: ['Sonar Dish', 'Signal Room', 'Hero Hall'], vault: ['Strongroom', 'Lock Ring', 'Ledger'], temple: ['Altar', 'Relic Niche', 'Arch Gate'],
  subdock: ['Bridge Deck', 'Command Tower', 'Chart Room'], hall: ['Envoy Chamber', 'Ally Board', 'Signal Deck'], mirror: ['Mirror Field', 'Focus Lens', 'Heat Sink'],
  messhall: ['Galley', 'Ration Store', 'Crew Tables'], quarters: ['Bunk Pods', 'Lockers', 'Rec Deck'], sickbay: ['Fatigue Ward', 'Pressure Pod', 'Pharmacy'],
  hullbay: ['Drill Floor', 'Plate Racks', 'Muster Gate'], spearbay: ['Lance Range', 'Armory', 'Launch Rail'], diverbay: ['Dive Pool', 'Thruster Racks', 'Salvage Rig'], goliathbay: ['Mech Cradles', 'Weld Bay', 'Hangar Door'],
  bulkhead: ['Blast Wall', 'Turrets', 'Watch Post'],
};

// ---------------- Stations: what each building does, as big numbers and one-tap controls ----------------
const station = (icon: string, big: string, label: string) => `<div class="sta"><i aria-hidden="true">${icon}</i><b>${big}</b><small>${esc(label)}</small></div>`;
const stationGo = (icon: string, big: string, label: string, act: string, v: string, off = false, cls = '') =>
  `<button class="sta go${cls}" data-act="${act}" data-v="${v}"${off ? ' disabled' : ''}><i aria-hidden="true">${icon}</i><b>${big}</b><small>${esc(label)}</small></button>`;
function meter(label: string, cur: number, max: number, tone = '') {
  const f = max > 0 ? Math.max(0, Math.min(1, cur / max)) : 0;
  return `<div class="sta wide meter${tone}"><span class="sta-ml"><small>${esc(label)}</small><b>${fmtCompact(cur)}<i> / ${fmtCompact(max)}</i></b></span><span class="sta-bar"><i style="width:${(f * 100).toFixed(1)}%"></i></span></div>`;
}
/** A troop card: portrait, how many are docked, the bay's speed bonus, and Train. */
function unitCard(s: GameState, cls: TroopClass, act: string, bonus: string) {
  const t = TROOPS[cls], locked = E.level(s, 'barracks') < t.unlock;
  return `<button class="sta unit" style="--sc:${CLASS_COLOR[cls]}" data-act="${act}" data-v="${cls}"${locked ? ' disabled' : ''}><img src="${sprite(TROOP_ART[cls])}" alt="" draggable="false"><b>${fmtCompact(s.troops[cls] ?? 0)}</b><small>${esc(t.name)}</small>${bonus ? `<em>${bonus}</em>` : ''}<u>${locked ? `🔒 Drydock Lv ${t.unlock}` : 'TRAIN'}</u></button>`;
}
/**
 * The building's working stations, shown first on its sheet: production and stores for resource buildings, troop cards
 * for the bays, beds and Heal for the Medbay, and each command building's own controls.
 */
function stations(s: GameState, b: BuildingId, lv: number): string {
  const d = BUILDINGS[b], out: string[] = [];
  const train = s.queues.train, repair = s.queues.repair;
  if (d.produces) {
    const r = d.produces.resource;
    out.push(station(ICO.output, `${fmtCompact(perHour(b, lv))}`, `${RESOURCES[r].short}/hr`));
    out.push(station(ICO.capacity, fmtCompact(E.productionPerHour(s)[r]), 'Dome net/hr'));
    out.push(station(ICO.open, 'AUTO', 'Collect'));
    out.push(meter(`${RESOURCES[r].name} in stores`, s.resources[r], E.storageCap(s), s.resources[r] >= E.storageCap(s) ? ' full' : ''));
  }
  switch (b) {
    case 'magmacore': {
      const th = E.thermal(s), tier = E.domeTier(s);
      out.push(station(ICO.heat, `${Math.round(th.heat)}`, 'Heat'), station(ICO.output, `${Math.round(th.gasBurn)}`, 'Gas/hr'), stationGo(ICO.level, `T${tier.tier}`, 'Tier preview', 'preview', ''));
      out.push(meter('Dome warmth vs demand', Math.round(th.heat), Math.max(1, Math.round(th.demand)), th.balance < 0 ? ' warn' : ''));
      break;
    }
    case 'exchanger': case 'mirror': {
      const th = E.thermal(s);
      out.push(station(ICO.heat, `+${(d.heatPerLevel ?? 0) * lv}`, 'Heat'), station(ICO.heat, `${Math.round(th.heat)}`, 'Dome heat'), station(ICO.capacity, `${Math.round(s.thermal.integrity)}%`, 'Integrity'));
      out.push(meter('Dome warmth vs demand', Math.round(th.heat), Math.max(1, Math.round(th.demand)), th.balance < 0 ? ' warn' : ''));
      break;
    }
    case 'messhall': out.push(station(ICO.output, bonusAt(b, lv), 'Output'), station(ICO.power, `${Math.round(Math.min(100, 40 + lv * 2))}%`, 'Morale'), station(ICO.capacity, fmtCompact(Math.max(0, E.productionPerHour(s).rations)), 'Rations/hr')); break;
    case 'quarters': out.push(station(ICO.time, bonusAt(b, lv), 'Build speed'), station(ICO.capacity, `${s.queues.build.length}/${A.builderSlots(s)}`, 'Builders busy'), station(ICO.level, `${8 + lv * 4}`, 'Crew bunks')); break;
    case 'sickbay': out.push(station(ICO.power, bonusAt(b, lv), 'Crew health'), station(ICO.capacity, `${Math.round(s.thermal.integrity)}%`, 'Integrity')); out.push(meter('Crews fit for work', Math.min(100, Math.round(s.thermal.integrity + E.buildingBonus(s, 'sickbay'))), 100)); break;
    case 'vault': {
      const prot = E.vaultProtected(s);
      out.push(station(ICO.capacity, fmtCompact(prot), 'Protected'), station(ICO.capacity, fmtCompact(E.storageCap(s)), 'Storage cap'));
      out.push(meter('Ore in stores (protected share)', Math.min(s.resources.obsidian, prot), prot));
      break;
    }
    case 'barracks': {
      out.push(...TROOP_CLASSES.map((c) => unitCard(s, c, 'openbay', '')));
      out.push(station(ICO.level, `T${E.troopTier(s).tier}`, 'Troop tier'), station(ICO.capacity, fmtCompact(E.maxTrainBatch(s)), 'Max batch'));
      out.push(train ? `<div class="sta wide">${queueBox(s, train, `Training ${train.amount}`)}</div>` : station(ICO.time, 'IDLE', 'Training slot'));
      break;
    }
    case 'hullbay': case 'spearbay': case 'diverbay': case 'goliathbay': {
      for (const c of BAY_TROOPS[b] ?? []) out.push(unitCard(s, c, 'openbay', `${bonusAt(b, lv)} speed`));
      out.push(station(ICO.capacity, fmtCompact(E.maxTrainBatch(s)), 'Max batch'));
      out.push(train ? `<div class="sta wide">${queueBox(s, train, `Training ${train.amount}`)}</div>` : station(ICO.time, 'IDLE', 'Training slot'));
      break;
    }
    case 'dome': {
      const hurt = squadSize(s.wounded), cap = E.hospitalCap(s);
      out.push(meter('Wounded in beds', hurt, cap, hurt >= cap ? ' warn' : ''));
      out.push(repair ? `<div class="sta wide">${queueBox(s, repair, 'Repairing')}</div>` : stationGo(ICO.power, 'HEAL', hurt ? `${fmtCompact(Math.min(hurt, cap))} troops` : 'No wounded', 'heal', '', !hurt, ' heal'));
      out.push(station(ICO.time, `+${E.repairSpeedPct(s)}%`, 'Repair speed'));
      break;
    }
    case 'bulkhead': out.push(station(ICO.power, bonusAt(b, lv), 'Dome defense'), station(ICO.power, fmtCompact(A.homePower(s)), 'Defender power'), station(ICO.capacity, fmtCompact(squadSize(s.troops)), 'Troops home')); break;
    case 'subdock': {
      const out_ = s.marches.filter((m) => m.returnAt > s.now).length;
      out.push(station(ICO.open, `${out_}/${A.marchSlots(s)}`, 'Squads out'), station(ICO.capacity, fmtCompact(A.marchCapacity(s)), 'March capacity'), stationGo(ICO.open, 'MAP', 'Deploy', 'tab', 'map'));
      break;
    }
    case 'hall': out.push(station(ICO.level, `${A.maxHelps(s)}`, 'Helps per timer'), stationGo(ICO.open, 'ALLIES', 'Covenant', 'tab', 'covenant'), stationGo(ICO.time, 'HELP', 'Ask on timers', 'queues', '')); break;
    case 'archive': {
      const rq = s.queues.research;
      out.push(rq ? `<div class="sta wide">${queueBox(s, rq, 'Researching')}</div>` : station(ICO.time, 'IDLE', 'Lab bench'));
      out.push(stationGo(ICO.open, 'RESEARCH', 'Engineering', 'tab', 'research'));
      break;
    }
    case 'relicbeacon': {
      const free = P.beaconFreeReady(s), live = s.intel.contacts.filter((c) => c.status !== 'done').length;
      out.push(stationGo(ICO.open, `${live}`, 'Sonar contacts', 'radar', ''), stationGo(ICO.level, free ? 'FREE' : `${s.silverKeys}`, free ? 'Daily sweep ready' : 'Relay beacons', 'tab', 'heroes', false, free ? ' hot' : ''));
      break;
    }
    case 'temple': out.push(station(ICO.output, `+${lv * 3}%`, 'Alloy output'), stationGo(ICO.open, 'HEROES', 'Hero hall', 'tab', 'heroes')); break;
  }
  return out.length ? `<div class="sta-grid">${out.join('')}</div>` : '';
}
/**
 * Painted rooms (Art Batch 24): the building's own hall, with the crew who work there standing on its floor plates.
 * `spots` are the plates' centres, in percent of the painting. Buildings without a room keep the Dome's hall.
 */
const INTERIOR: Partial<Record<string, { art: string; spots: [number, number][] }>> = {
  magmacore: { art: 'magmacore', spots: [[26, 67], [68, 73], [37, 86], [84, 62]] },
  archive: { art: 'academy', spots: [[32, 84], [74, 80], [31, 53], [76, 56]] },
  sickbay: { art: 'sickbay', spots: [[30, 65], [49, 82], [50, 54], [76, 61]] },
  dome: { art: 'sickbay', spots: [[30, 65], [49, 82], [50, 54], [76, 61]] },
  barracks: { art: 'drydock', spots: [[22, 69], [44, 76], [64, 64], [80, 63]] },
  messhall: { art: 'messhall', spots: [[41, 81], [85, 84], [50, 55], [34, 47]] },
  quarters: { art: 'quarters', spots: [[32, 82], [71, 75], [32, 61], [66, 62]] },
};
/** Who works in each room (the crew role whose building it is). */
const ROOM_ROLE: Partial<Record<string, CrewRole>> = { magmacore: 'engineer', archive: 'scientist', sickbay: 'medic', barracks: 'subcrew', quarters: 'worker', messhall: 'worker', dome: 'medic' };
const ROLE_GLYPH: Record<CrewRole, string> = { engineer: '⚙', scientist: '⚗', diver: '⚓', medic: '✚', guard: '⛨', subcrew: '⎈', worker: '◆' };
/** Crew tokens on the floor plates: one per crew member at work, up to the plates in the room, the rest as a count. */
function interiorCrew(s: GameState, b: string, spots: [number, number][]): string {
  const c = s.crew, role = ROOM_ROLE[b];
  if (!c || !role) return '';
  const n = b === 'quarters' || b === 'messhall' ? population(c) : c.roles[role] ?? 0;
  const hurt = b === 'sickbay' || b === 'dome' ? injuredTotal(c) : 0;
  const shown = Math.min(spots.length, n + hurt);
  const tok = (i: number) => {
    const [x, y] = spots[i], sick = i >= n;
    return `<i class="int-crew${sick ? ' hurt' : ''}" style="left:${x}%;top:${y}%">${sick ? '✚' : ROLE_GLYPH[role]}</i>`;
  };
  const label = b === 'quarters' ? `${n}/${housing(s)} housed` : b === 'messhall' ? `${n} fed` : `${n} ${n === 1 ? ROLE_INFO[role].name : ROLE_INFO[role].plural}${hurt ? ` · ${hurt} injured` : ''}`;
  return `${Array.from({ length: shown }, (_, i) => tok(i)).join('')}<span class="int-count">${esc(label)}</span>`;
}
/** The interior: the building large over its hall, and big-number station cards with one or two words each. */
function interiorView(s: GameState, b: string, lv: number, scr: { act: string; v: string; label: string } | undefined): string {
  const d = BUILDINGS[b as keyof typeof BUILDINGS], rooms = ROOMS[b] ?? ['Main Hall', 'Store', 'Deck'];
  const cap = capacityAt(s, b, lv), art = bArt(b as BuildingId, lv);
  const cards: string[] = [
    `<div class="st-card"><i>${ICO.level}</i><b>Lv ${lv}</b><small>${rooms[0]}</small></div>`,
    `<div class="st-card"><i>${ICO.power}</i><b>${fmtCompact(buildingPower(lv))}</b><small>Power</small></div>`,
  ];
  if (d.produces) cards.push(`<div class="st-card"><i>${ICO.output}</i><b>${fmtCompact(perHour(b, lv))}</b><small>${RESOURCES[d.produces.resource].short}/hr</small></div>`);
  if (cap) cards.push(`<div class="st-card" title="${cap.label}"><i>${ICO.capacity}</i><b>${fmtCompact(cap.v)}</b><small>${rooms[1]}</small></div>`);
  if (d.heatPerLevel) cards.push(`<div class="st-card"><i>${ICO.heat}</i><b>+${d.heatPerLevel * lv}</b><small>Heat</small></div>`);
  if (scr && lv) cards.push(`<button class="st-card go" data-act="${scr.act}" data-v="${scr.v}"><i>${ICO.open}</i><b>${esc(scr.label.replace(/^\S+\s(?=[A-Z])/, ''))}</b><small>${rooms[2]}</small></button>`);
  const room = INTERIOR[b];
  const view = room
    ? `<div class="int-view room" style="--int:url('${sprite(`interiors/${room.art}.webp`)}')">${interiorCrew(s, b, room.spots)}<span class="int-name">${esc(d.short)}</span></div>`
    : `<div class="int-view" style="--int:url('${sprite('dome_interior.jpg')}')">${art ? `<img class="int-art" src="${art}" alt="" draggable="false">` : ''}<span class="int-name">${esc(d.short)}</span></div>`;
  return `${view}
    <div class="st-grid">${cards.join('')}</div>
    <div class="up-acts"><button class="btn big ghost" data-act="interior"><b>BACK</b><small>Upgrade</small></button></div>`;
}

/** The building sheet only slides up when it opens or the building changes. */
let sheetShown = '';

/** The power grid on the Magma Core's sheet: supply against demand, the overcharge, and where it goes. */
function gridPanel(s: GameState): string {
  const g = Pg.grid(s), pct = Math.min(100, (g.demand / Math.max(1, g.supply)) * 100);
  const routes = Pg.GRID_ROUTES.map((r) => `<button class="${g.route === r ? 'on' : ''}" data-act="gridroute" data-v="${r}" aria-pressed="${g.route === r}"><b>${Pg.ROUTE_INFO[r].name}</b><small>${r === 'balanced' ? `+${(g.overcharge / 3).toFixed(1)}% each` : `+${g.overcharge.toFixed(1)}% ${Pg.ROUTE_INFO[r].effect}`}</small></button>`).join('');
  return `<div class="pg-panel"><div class="row"><b>⚡ Power grid</b><span class="pg-oc${g.overcharge > 0 ? ' on' : ''}">${g.overcharge > 0 ? `Overcharge +${g.overcharge.toFixed(1)}%` : 'No surplus'}</span></div>
    <div class="pg-bar"><i style="width:${pct.toFixed(0)}%"></i></div><small class="meta">Demand ${g.demand.toLocaleString('en-US')} of ${g.supply.toLocaleString('en-US')} supply · ${g.parts.map((p) => `${esc(p.label)} ${p.v}`).join(' · ')}</small>
    <small class="meta">Every building draws power by level. Spare power (up to +${Pg.OVERCHARGE_MAX}%) overcharges the sector you pick; a strained grid only loses the bonus. Upgrade the Thermal Exchanger, put engineers on duty or restore reactor grids for more.</small>
    <div class="pg-routes">${routes}</div></div>`;
}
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
    body = `<div class="bs-choices">${choices.map((c) => { const chk = A.buildCheck(s, pl.id, c); return `<div class="bs-choice">${bArt(c) ? `<img class="bs-art" src="${bArt(c)}" alt="" draggable="false">` : ''}<span class="bs-cinfo"><b>${esc(BUILDINGS[c].name)}</b><small class="bs-time">⏱ ${fmtTime(E.buildingTime(s, c, 1))}</small>${costHtml(s, E.buildingCost(c, 1))}</span>
      <button class="btn sm" data-act="buildnew" data-v="${pl.id}" data-b="${c}" title="${esc(BUILDINGS[c].description.split(/(?<=\.)\s/)[0])}" ${chk.ok || chk.short ? '' : 'disabled'}>Build</button></div>`; }).join('')}</div>`;
  } else {
    const d = BUILDINGS[b], next = st.level + 1, chk = A.buildCheck(s, pl.id);
    const canUp = next <= d.maxLevel;
    const busy = s.queues.build.find((q) => q.target === pl.id);
    const scr = BUILDING_SCREEN[b];
    const art = bArt(b, st.level), thumb = artThumb(pl.id);
    const dist = DISTRICTS[plotDistrict(pl.id)];
    head = `${art ? `<img class="bs-ico sprite" src="${art}" alt="" draggable="false">` : thumb ? `<span class="bs-ico art" style="${thumb}" aria-hidden="true"></span>` : ''}<div class="bs-title"><h3><span class="bs-role" style="--ac:${ACCENT[b]}">${roleIcon(b)}</span>${esc(d.name)}</h3><span class="meta"><b class="bs-lv">Lv ${st.level}</b> / ${d.maxLevel} · <span class="bs-dist" style="color:${dist.color}">${esc(dist.name.split(' ')[0])}</span>${busy ? ` · upgrading <b data-until="${busy.endAt}">${fmtTime((busy.endAt - s.now) / 1000)}</b>` : ''}</span></div>`;
    head += `<button class="i-btn bs-what" data-act="tip" data-v="${esc(d.description)}" aria-label="What it does" title="${esc(d.description)}">?</button>`;
    if (ui.interior) body = interiorView(s, b, st.level, scr);
    else {
      // Current → Next: Power, Output per hour, Capacity and Time, in big numbers.
      const rows = upgradeRows(s, b, st.level, canUp).map((r) => `<div class="up-row"><span class="up-l"><i aria-hidden="true">${r.icon}</i>${r.label}</span><b class="up-cur">${r.cur}</b>${canUp ? `<i class="up-arrow" aria-hidden="true">→</i><b class="up-next">${r.next}</b>` : ''}</div>`).join('');
      const upBtn = busy ? '' : canUp ? `<button class="btn big upg up-main${tutClass(ui, s, `build-${pl.id}`)}" data-act="build" data-v="${pl.id}" ${chk.ok || chk.short || chk.reason === 'All builders busy' ? '' : 'disabled'}><b>${st.level ? 'UPGRADE' : 'CONSTRUCT'}</b><small>Lv ${next}</small></button>` : '<span class="up-max">MAX LEVEL</span>';
      const boost = busy ? (s.acceleratorMinutes ? `<button class="btn big sapphire up-boost" data-act="accelerator" data-v="${busy.id}" data-min="60"><b>BOOST</b><small>−1h</small></button>` : `<button class="btn big sapphire up-boost" data-act="crystalfinish" data-v="${busy.id}"><b>BOOST</b><small><i class="cry" aria-hidden="true"></i> ${A.crystalsToFinish((busy.endAt - s.now) / 1000)}</small></button>`)
        : `<button class="btn big sapphire up-boost" disabled title="Boost speeds up an upgrade in progress"><b>BOOST</b><small>—</small></button>`;
      const sta = st.level ? stations(s, b, st.level) : '';
      // The Naval Academy houses Trench Engineering: the Research / Skill Tree is the first thing on its panel.
      const tree = b !== 'archive' ? '' : st.level ? `<button class="btn big glow bs-research" data-act="tab" data-v="research"><b>RESEARCH / SKILL TREE</b><small>Growth · Economy &amp; Dredging · Battle &amp; Fleet${s.queues.research ? ' · project running' : ''}</small></button>`
        : `<button class="btn big ghost bs-research" data-act="tab" data-v="research"><b>RESEARCH / SKILL TREE</b><small>Construct the Naval Academy to start projects · preview the tree</small></button>`;
      body = `${tree}${sta}<div class="up-card"><div class="up-cap">${st.level ? `UPGRADE · Lv ${st.level} → ${next}` : 'CONSTRUCT · Lv 1'}</div><div class="up-grid">${rows}</div>
        ${busy ? `<div class="bs-busy">${queueBox(s, busy, st.level ? `Upgrading to Lv ${busy.amount}` : 'Under construction')}</div>` : canUp ? `<div class="bs-cost">${costHtml(s, E.buildingCost(b, next))}${!chk.ok && chk.short ? `<button class="btn sm ghost bs-getres" data-act="getres" data-v="${pl.id}">Get resources</button>` : ''}</div>${chk.ok ? '' : prereqLine(s, chk.reason)}` : ''}
        <div class="up-acts">${upBtn}${boost}<button class="btn big ghost up-inspect" data-act="interior"><b>INSPECT</b><small>Interior</small></button></div></div>
        ${b === 'magmacore' && st.level >= 2 ? gridPanel(s) : ''}
        ${scr && st.level && !sta ? `<div class="bs-acts"><button class="btn sapphire" data-act="${scr.act}" data-v="${scr.v}">${scr.label}</button></div>` : ''}
        ${canUp && !chk.ok && !busy ? `<div class="reason">${esc(chk.reason)}</div>` : ''}`;
    }
  }
  return `<div class="sheet-scrim" data-act="closesheet" aria-hidden="true"></div>
    <section class="bsheet${enter}" aria-label="Building"><i class="bs-grip" aria-hidden="true"></i><header class="bs-head">${head}${close}</header><div class="bs-body" data-keep="sheet">${body}</div></section>`;
}

/** What the Dominion scene shows for this state: tier and skin, the selection, the tutorial's target, work under way. */
export function dominionOpts(s: GameState, ui: UiState): View3DOpts {
  const tier = E.domeTier(s);
  const queueTargets = new Set(s.queues.build.map((q) => q.target));
  const upgradable = new Set(A.unlockedPlots(s).filter((p) => s.plots[p.id].building && A.buildCheck(s, p.id).ok).map((p) => p.id));
  const tut = !s.tutorial.done ? P.TUTORIAL[s.tutorial.step]?.target : undefined;
  const idle = idlePlots(s), bubbles = bubblesFor(s, idle);
  // A plot with a bubble over it does not need the plate's red ! as well.
  const alerts = new Set([...idle].filter((p) => !bubbles.some((b) => b.plot === p)));
  return { tier, skin: s.skins.equipped, selectedPlot: ui.sheet ? ui.selectedPlot : null, tutTarget: ui.sheet && tut === `build-${ui.selectedPlot}` ? undefined : tut, queueTargets, upgradable, alerts, bubbles };
}

/** Buildings with a job waiting: the Naval Academy with no research, the Drydock with no training, the Medbay with damaged subs and no repair. */
export function idlePlots(s: GameState): Set<string> {
  const out = new Set<string>();
  if (!s.tutorial.done) return out;
  const wounded = TROOP_CLASSES.reduce((a, c) => a + (s.wounded[c] ?? 0), 0);
  for (const pl of A.unlockedPlots(s)) {
    const st = s.plots[pl.id], b = st?.building ?? pl.fixed;
    if (!b || !(st?.level ?? 0)) continue;
    if ((b === 'archive' && !s.queues.research) || (b === 'barracks' && !s.queues.train) || (b === 'dome' && wounded > 0 && !s.queues.repair)) out.add(pl.id);
  }
  return out;
}

export function baseView(s: GameState, ui: UiState, badges: Record<string, number> = {}): string {
  const o = dominionOpts(s, ui);
  // The painted Dominion (painted.ts) mounts its scene into the empty .citypd after the render.
  void o;
  const city = '<div class="city citypd" data-keep="city"></div>';
  // A slim row on the empty dome glass, top-left: the two screens with neither a building in the city nor a place
  // on the dock (the Shop and the Depths are dock tabs; the Drydock and Archive open from their buildings).
  // Icon buttons with counters, the same as the Trench rail: Backpack, Raids and the Medbay's repairs.
  const hurt = Object.values(s.wounded).reduce((n, v) => n + (v ?? 0), 0);
  const tutTab = !s.tutorial.done ? P.TUTORIAL[s.tutorial.step]?.tab : undefined;
  const side = ([['tab', 'backpack', DOME_ICON.backpack, 'Backpack', badges.backpack ?? 0], ['tab', 'raids', DOME_ICON.raids, 'Raids', badges.raids ?? 0], ['openfleet', 'medbay', DOME_ICON.repair, 'Repair', hurt], ['mail', 'system', MAIL_ICON, 'Mail', mailUnread(s)]] as const)
    .map(([act, v, ico, label, n]) => `<button class="rail-btn${tutTab === v ? ' tut-target' : ''}" data-act="${act}" data-v="${v}" title="${label}${n ? ` · ${n}` : ''}"><svg viewBox="0 0 24 24" aria-hidden="true">${ico}</svg><small>${label}</small>${n ? `<i class="dot">${n > 99 ? '99+' : n}</i>` : ''}</button>`).join('');
  const dropReady = P.supplyChestReady(s);
  const drop = s.tutorial.done ? `<button class="city-drop${dropReady ? ' ready' : ''}" data-act="supply" title="Free supply drop" aria-label="Free supply drop${dropReady ? ': ready' : ''}"><img src="${sprite('ui/crate_closed')}" alt="" draggable="false">${dropReady ? '<i class="dot">1</i>' : `<b data-until="${s.chests.supplyReadyAt}">${fmtTime((s.chests.supplyReadyAt - s.now) / 1000)}</b>`}</button>` : '';
  return `<div class="city-screen">
    ${city}
    <nav class="city-hud tl" aria-label="Shortcuts">${side}${s.tutorial.done ? cmdBadge(s) : ''}</nav>${drop}
    ${buildingSheet(s, ui)}
  </div>`;
}

export function previewModal(s: GameState): string {
  const pv = A.tierPreview(s);
  if (!pv.next) return `<h2>Sovereign Abyssal Metropolis</h2><p class="sub">You've reached the final dome tier. Customize it with Dome Skins.</p>`;
  const n = pv.next;
  // Both domes as painted stills (the same scene, small, without nameplates).
  const cur = paintedMini(s, { tier: pv.current, skin: s.skins.equipped });
  const scene = paintedMini(s, { tier: n, skin: s.skins.equipped });
  return `<h2>Next Dome Tier: ${esc(n.name)}</h2><p class="sub">${esc(n.description)}</p>
    <div class="preview-grid"><div><div class="meta">NOW · Tier ${pv.current.tier}</div><div class="pv-crop">${cur}</div></div><div><div class="meta" style="color:var(--glow)">AT MAGMA CORE LV ${n.minMagmaCore} · Tier ${n.tier}</div><div class="pv-crop">${scene}</div></div></div>
    <div class="row-flex mt"><div class="grow"><div class="chips">${n.features.map((f) => `<span>${esc(f)}</span>`).join('')}</div>
      ${pv.newBuildings.length ? `<div class="pv-new">${pv.newBuildings.map((b) => `<span class="pv-b">${bArt(b) ? `<img class="pv-ico" src="${bArt(b)}" alt="" draggable="false">` : buildingIcon(b, 'pv-ico')}<b>${esc(BUILDINGS[b].name)}</b></span>`).join('')}</div>` : ''}
      <div class="meta mt">Unlocks ${pv.newPlots} plots${pv.newBuildings.length ? ', including the structures above' : ''}. ${pv.levelsToGo} Magma Core level${pv.levelsToGo === 1 ? '' : 's'} to go.</div></div>
      <button class="btn" data-act="closemodal-selob">Upgrade Magma Core</button></div>`;
}
