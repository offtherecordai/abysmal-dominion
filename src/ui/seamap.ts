import { CREATOR_NAMEPLATE, CREATOR_SKIN } from '../core/creator';
import { SKIN_BY_ID } from '../data/dome';
import { SURGE_NODE_NAME, isSurgeNode, isSurgeSpawn } from '../core/storm';
import { TUTORIAL } from '../core/progress';
import { reignTitle } from '../core/wars';
import { outpostOf } from '../core/outposts';
import { accordChip, accordClass, paintTerritory, pinGlyph, structureArt, territoryObjs, territoryShapes, type TerrShapes } from './territory';
import { spotCheck } from '../core/territory';
import { garrisonsSent, tetherPath, threats, threatPath } from '../core/sonar';
import { ownerTag as pactTag, ownTag, terr } from '../core/accord';
import { OUTPOST_BUFF_NAME, PIN_NAME } from '../data/territory';
import { SEA_MONSTERS, type SeaMonsterDef } from '../data/content';
import type { GameState, March } from '../core/state';
import { SCAN_COST, SCAN_SECONDS, SWEEP_COST, chargeCap, chargeTimers } from '../core/economy';
import { dredgeLine, fmtClock, fmtNum } from '../core/format';
import { homeTile, tileById, type Tile, type WorldState } from '../core/world';
import { NODE_NAME, NODE_RES, nodeAnchor, occupantAt, type NodeKind, type PocketOccupant, type ResourceNode } from '../core/gather';
import { squadCargo } from '../data/troops';
import { RESOURCES, RESOURCE_IDS } from '../data/resources';
import { grantText } from './common';
import type { CombatReport } from '../core/reports';
import { SUB_ABILITY, type SubAbilityId } from '../data/submarines';
import { playBattleCue } from '../platform/sfx';
import type { Grant } from '../monetization/catalog';
import { setBiomeClear, setSeabedGesture } from './terrain';
import { composeSeabed, drawSeabed, redrawSeabed, redrawSeabedPins, refreshSeabedMarks, seabedHtml, setCaustics, setSeabedMarks, setSeabedPins, setSeabedStrategic, viewH, viewW, setSeabedDark, setSeabedLabels, setSeabedOverlay } from './terrain';
import { BIOME_BY_ID, BIOME_FIELDS, pocketBiome } from '../core/biomes';
import { lookOf } from '../core/fleetlook';
import { CENTER, GRID, MAP_SCALE, PAD, R_CITADEL_CORE, R_CORE, R_DEAD, R_MID, centerDist, fromCoord, hash01, intelPos, nodePos, placeName, tilePos, toCoord, UNIT, worldSize } from '../core/mapgeo';
import { BATTLE_NAME, CITADEL_NAME, LORD_TITLE, citadelStatus, citadelTile, landingCheck, stagedDomes } from '../core/citadel';
import { tileVeil, veilClock } from '../core/veil';
import { VEIL_FIT, veilDome, veilIcon } from './veilfx';
import { youAreLordAbyss } from '../core/reign';
import { fmtTime } from '../core/format';
import { liveMonsters, monsterWidth, spawnById, spawnDef } from '../core/spawns';
import { leveledMonster } from '../core/stateage';
import { POCKET_KINDS, type SearchQuery } from './sonarsearch';
import { INTEL_ART, KRAKEN_ART, NODE_COLOR, hasArt, heroShort, monsterArt, nodeArtUrl, nodeSvg, surgeAura } from './art';
export { INTEL_ART };
import { esc, sprite } from './html';
import { coordText, inGrid, parseCoords, parseSpot } from './coords';
export { parseSpot };
import { domeSiege } from '../core/siege';
import { plumeIcon, thermalBreach } from './thermal';
import { tileBreach } from '../core/breach';
import { breachArt, breachPin, breachPlate, breachSwapped } from './breach';
import { crownIcon } from './icons';
import { domeName, equippedSkin } from '../core/profile';
import * as Wd from '../core/warden';
import { pvpTargets } from '../core/pvp';
import { guardIcon, nameplateAttrs, predatorIcon, skinCrest, skinTint } from './profile';
import { skinArtUrl, skinFxLayer, skinMapScale } from './skinfx';

/**
 * Open-ocean Trench Map: one continuous deep-sea floor, several screens across, that the player
 * drags and zooms. Locations, Leviathans and Trench Krakens stand on the seabed as free objects (no grid).
 *
 * Outside the light the water is a translucent depth fog (deep cobalt to midnight teal, with slow depth variation)
 * over the painted seabed (ui/terrain.ts: a shelf of rippled blue sediment and the open trench), with drifting mist and marine snow on top.
 * Targets in the dark are completely invisible: no silhouette, nameplate or faction ring. They appear only
 * inside a SCAN pulse (a wide circle of light that blooms out round the centre of the view and holds for a
 * while) or for a moment after a long-range SWEEP ping washes over them. Every target a pulse reaches is listed
 * in the Nearby Radar drawer (cities, monsters, nodes); tapping an entry glides the camera there and opens its
 * action card. Zoomed far out, the map switches to the strategic Trench World Map: rival domes, Covenant
 * territory, The Sunken Citadel and the bosses show as fixed-size pins with level, tag and distance.
 *
 * The world is a 600 × 600 coordinate grid (X 0-599, Y 0-599; one coordinate is ten world units). A chip under
 * the top bar reads out the (X, Y) and depth ring at the centre of the view while you pan and zoom; tapping it
 * opens the coordinate jump. Three depth rings radiate from The Sunken Citadel at (300, 300): the Abysmal Core,
 * the Mid-Trench and the Outer Shelf. Round the Citadel lies the Dead Zone, a flat barren staging ground where
 * domes teleport in for the Battle Of The Abyss; its inner core ring blocks teleports. Tapping open seabed picks
 * that spot (coordinates, ring, and a dome teleport).
 *
 * The Searchlight runs on Charge (GameState.charge), like stamina: +1 every 5 minutes up to the cap, with
 * fixed costs and no drain. Both pulses are spent through the `searchlight` command, so the server keeps the
 * same pool. Battery Cells, Heavy Packs and Crystal Refills top it up.
 */

// ---------------- Layout (shared with the game core: src/core/mapgeo.ts) ----------------
export { intelPos, nodePos, tilePos, worldSize };

export interface MonsterSpawnView { key: string; id: string; def: SeaMonsterDef; x: number; y: number }

/** The live Leviathans and Krakens on the map (src/core/spawns.ts keeps the population, spacing and respawns). */
export function monsterSpawns(s: GameState): MonsterSpawnView[] {
  return liveMonsters(s).flatMap((sp) => {
    const def = spawnDef(sp); if (!def) return []; // at its own level (State Age)
    return [{ key: `monster:${def.id}:${sp.id}`, id: sp.id, def, x: sp.x, y: sp.y }];
  });
}

/**
 * Monsters a fleet has just reached: the core marks one defeated the moment the fleet arrives, but it stays drawn
 * (full body, not a portrait) through the on-map strike and the battle scene, and only leaves once that is over.
 */
const engaged = new Set<string>();
/** A fleet that has just arrived keeps its monster drawn this long even before the encounter starts. */
const ENGAGE_GRACE = 4000;
function engagedMonsters(s: GameState): MonsterSpawnView[] {
  const ids = new Set(engaged);
  for (const m of s.marches) if (m.target.type === 'monster' && m.spawn && s.now >= m.arriveAt && s.now < m.arriveAt + ENGAGE_GRACE) ids.add(m.spawn);
  return [...ids].flatMap((id) => {
    const sp = spawnById(s, id); if (!sp || sp.diedAt === undefined) return [];
    const def = spawnDef(sp); if (!def) return [];
    return [{ key: `monster:${def.id}:${sp.id}`, id: sp.id, def, x: sp.x, y: sp.y }];
  });
}

// ---------------- Sonar Radar Intel contacts ----------------
/** Contacts the radar has pointed out this session: they stay visible with their target ring. */
const located = new Set<string>();
let pendingFocus: { x: number; y: number } | null = null;
/** From the Sonar Radar: pan the camera onto a contact (now, or on the next map render) and keep it lit. No Charge is spent. */
export function locateIntel(s: GameState, id: string) {
  const c = s.intel.contacts.find((x) => x.id === id); if (!c) return;
  const p = intelPos(s.world, c); if (!p) return;
  located.add(id); beam.used = true; // the dark-map hint has done its job
  pendingFocus = p;
  if (viewport() && cam.ready) { focus(p.x, p.y); pendingFocus = null; }
}
/** From the Hunts list: the nearest live monster of that kind (its selection key), panned to and kept lit. */
export function locateMonster(s: GameState, defId: string): string | null {
  const h = tilePos(homeTile(s.world)), d = (b: MonsterSpawnView) => Math.hypot(b.x - h.x, b.y - h.y);
  const b = monsterSpawns(s).filter((x) => x.def.id === defId).sort((a, c) => d(a) - d(c))[0];
  if (!b) return null;
  located.add(b.key); beam.used = true;
  pendingFocus = b;
  if (viewport() && cam.ready) { focus(b.x, b.y); pendingFocus = null; }
  return b.key;
}
// ---------------- Sonar Search ----------------
/** The target the last Sonar Search found: its ring pulses cyan for a while (and it stays lit). */
let foundKey = '', foundAt = 0;
const FOUND_PULSE_MS = 9000;
/**
 * Sonar Search: the nearest target of the kind and level asked for, counted from your Home Dome (`q.n` past the
 * nearest, so searching again moves on to the next one). No exact match: the nearest level there is. The camera glides
 * to it, above the drawer, and it is lit with a pulsing cyan ring, ready to tap for Hunt, Rally or Dredge.
 */
export function sonarSearch(s: GameState, q: SearchQuery): { note: string; next: number } {
  const home = tilePos(homeTile(s.world)), dist = (p: { x: number; y: number }) => Math.hypot(p.x - home.x, p.y - home.y);
  const cands: { key: string; x: number; y: number; lv: number; name: string }[] = q.tab === 'pocket'
    ? pockets.filter((p) => p.kind === q.kind).map((p) => ({ key: p.key, x: p.x, y: p.y, lv: p.level, name: p.label }))
    : monsterSpawns(s).filter((b) => b.def.id === q.kind).map((b) => ({ key: b.key, x: b.x, y: b.y, lv: b.def.level, name: b.def.name }));
  const kindName = q.tab === 'pocket' ? (POCKET_KINDS.find((k) => k.id === q.kind)?.name ?? 'Strata Pocket') : SEA_MONSTERS.find((d) => d.id === q.kind)?.name ?? 'target';
  if (!cands.length) return { note: `No ${kindName} in the trench right now${q.tab === 'pocket' ? '' : ': one will surface shortly'}.`, next: 0 };
  let lv = q.lv, pool = cands.filter((c) => c.lv === lv), miss = '';
  if (!pool.length) {
    lv = cands.map((c) => c.lv).sort((a, b) => Math.abs(a - q.lv) - Math.abs(b - q.lv) || a - b)[0];
    pool = cands.filter((c) => c.lv === lv);
    miss = `No Lv ${q.lv} ${kindName} out there: `;
  }
  pool.sort((a, b) => dist(a) - dist(b));
  const k = q.n % pool.length, t = pool[k];
  // Light it and mark it found (the ring pulses), dropping the last one's mark.
  const vp = viewport();
  if (foundKey && foundKey !== t.key) { vp?.querySelector(`.sea-obj[data-v="${CSS.escape(foundKey)}"]`)?.classList.remove('found'); pocketEls.get(foundKey)?.classList.remove('found'); }
  foundKey = t.key; foundAt = performance.now();
  located.add(t.key);
  const o = objs.find((x) => x.key === t.key); if (o) { o.el.classList.add('located', 'found'); }
  const el = vp?.querySelector(`.sea-obj[data-v="${CSS.escape(t.key)}"]`); el?.classList.add('located', 'found');
  pocketEls.get(t.key)?.classList.add('located', 'found');
  redrawSeabedPins();
  // Glide there, close enough to tap, with it in the upper part of the view (the drawer covers the bottom).
  if (vp && cam.ready) camTo(t.x, t.y, cam.z < TACT_Z ? 0.72 : cam.z, 0.3, 650); else pendingFocus = t;
  return { note: `${miss}Lv ${t.lv} ${t.name} · ${meters(t.x, t.y)} from your dome${pool.length > 1 ? ` · ${k + 1} of ${pool.length} at Lv ${t.lv}` : ''}`, next: q.n + 1 };
}
/** From the Strata Pocket list: pan to a node and keep it lit. */
export function locateNode(s: GameState, id: string) {
  const n = s.gather?.nodes.find((x) => x.id === id); if (!n) return;
  const p = nodePos(s.world, n); if (!p) return;
  located.add(`node:${id}`); beam.used = true;
  pendingFocus = p;
  if (viewport() && cam.ready) { focus(p.x, p.y); pendingFocus = null; }
}
/** Pan to a dome / vent / ruin and keep it lit. */
export function locateTile(s: GameState, id: string) {
  const t = tileById(s.world, id); if (!t) return;
  const p = tilePos(t);
  located.add(id); beam.used = true;
  pendingFocus = p;
  if (viewport() && cam.ready) { focus(p.x, p.y); pendingFocus = null; }
}

/** Raids on other commanders are not map locations: their subs head for a stable spot out in open water. */
function offMapPos(w: WorldState, id: string, from: { x: number; y: number }) {
  const size = worldSize(w);
  const ang = hash01(id, 3) * Math.PI * 2, dist = 500 + hash01(id, 4) * 500;
  const clamp = (v: number) => Math.max(PAD, Math.min(size - PAD, v));
  return { x: clamp(from.x + Math.cos(ang) * dist), y: clamp(from.y + Math.sin(ang) * dist) };
}

const ART: Partial<Record<Tile['kind'], { key: string; w: number }>> = {
  vent: { key: 'map_vent', w: 124 },
  ruin: { key: 'map_ruin', w: 128 },
  citadel: { key: 'map/citadel.webp', w: 560 },
  home: { key: 'map_dome_home', w: 160 },
  rival: { key: 'map_dome_rival', w: 160 },
};
/** Native facing of each sub picture (1 = nose points right). */
const SUBS = { breach: { key: 'map_sub_breach', face: 1 }, recon: { key: 'map_sub_recon', face: 1 }, salvage: { key: 'map_sub_salvage', face: 1 } };

// ---------------- Searchlight pulse geometry ----------------
/** World units a SCAN lights round the centre of the view. */
export let SCAN_RADIUS = 600 * MAP_SCALE;
/** The Bathymetric Nautilus Drone widens every scan (percent; core/systems/benthicProbes.ts). */
export function setScanBonus(pct: number) { SCAN_RADIUS = Math.round(600 * MAP_SCALE * (1 + Math.max(0, pct) / 100)); }
const SCAN_GROW_MS = 900, SCAN_FADE_MS = 1400;
/** The Scan eases the camera out no further than this, so the lit seabed keeps room between its targets. */
const SCAN_FIT_MIN = 0.34; // just above the strategic view: on the 600 × 600 map more of the lit circle shows

/** True when world point (x, y) lies within `r` of (ox, oy). */
export function inCircle(ox: number, oy: number, x: number, y: number, r = SCAN_RADIUS): boolean {
  return Math.hypot(x - ox, y - oy) <= r;
}

/** The live SCAN: its centre, when it fired and when its light goes out. `used`: the player has pulsed at least once. */
const beam = { on: false, x: 0, y: 0, t0: 0, until: 0, used: false };
/** Radius lit right now: it blooms out over SCAN_GROW_MS, then holds. */
const scanRadius = (now: number) => SCAN_RADIUS * (1 - (1 - Math.min(1, (now - beam.t0) / SCAN_GROW_MS)) ** 3);
/** 1 while lit, easing to 0 over the final SCAN_FADE_MS. */
const scanAlpha = (now: number) => Math.max(0, Math.min(1, (beam.until - now) / SCAN_FADE_MS));

// ---------------- Radar Contacts: everything SCAN and SWEEP found stays on the map ----------------
// A contact is a target a Searchlight pulse reached. It stays drawn on the Trench Map (target ring and name) and
// listed in the RADAR drawer until it is defeated, drained, gone from the map, its CONTACT_TTL runs out, or the
// player clears the list. Kept per save in localStorage, so a reload or a re-render never drops it.
type RGroup = 'city' | 'monster' | 'node';
type RFilter = RGroup | 'all' | 'pin';
interface RadarHit { key: string; grp: RGroup; sub: string; name: string; lv: number; icon: string; x: number; y: number }
export const CONTACT_TTL = 60 * 60_000;
interface Contact { key: string; at: number; until: number }
const contacts = { id: '', map: new Map<string, Contact>() };
/** `open`: the drawer is showing. `fresh`: contacts added since the drawer was last opened (the button's pulse). */
const radar = { hits: [] as RadarHit[], open: false, fresh: 0, filter: 'all' as RFilter };
const GROUPS: [RFilter, string][] = [['all', 'All'], ['monster', 'Monsters'], ['node', 'Pockets'], ['pin', 'Pins']];
let homeAt = { x: 0, y: 0 };
let selKey: string | null = null;
/** Sailing distance from your Home Dome, as shown on badges and in the radar list. */
const meters = (x: number, y: number) => `${Math.max(50, Math.round((Math.hypot(x - homeAt.x, y - homeAt.y) * 2) / 50) * 50)}m`;

function loadContacts(s: GameState) {
  const id = `abysmal-dominion.contacts.${s.createdAt}`;
  if (contacts.id === id) return;
  contacts.id = id; contacts.map = new Map();
  try {
    const raw = globalThis.localStorage?.getItem(id), now = Date.now();
    const list = raw ? (JSON.parse(raw) as Contact[]) : [];
    for (const c of list) if (c && typeof c.key === 'string' && c.until > now) contacts.map.set(c.key, c);
  } catch { /* private mode or a damaged entry: start empty */ }
}
function saveContacts() {
  if (!contacts.id) return;
  try { globalThis.localStorage?.setItem(contacts.id, JSON.stringify([...contacts.map.values()])); } catch { /* quota: ignore */ }
}
const tracked = (key: string) => { const c = contacts.map.get(key); return !!c && c.until > Date.now(); };
/** Log targets as Radar Contacts (a target found again has its timer renewed). Returns how many are new. */
function addContacts(keys: string[]): number {
  const now = Date.now(); let fresh = 0;
  for (const key of keys) {
    if (!key) continue;
    const had = tracked(key);
    contacts.map.set(key, { key, at: had ? contacts.map.get(key)!.at : now, until: now + CONTACT_TTL });
    if (!had) fresh++;
  }
  if (keys.length) saveContacts();
  radar.fresh += fresh;
  return fresh;
}
/** Forget contacts that are no longer on the map: defeated, drained or despawned (only after a full render). */
function pruneContacts() {
  if (!objs.length) return;
  const live = new Set(objs.filter((o) => !o.el.classList.contains('drained') && !o.el.classList.contains('engaged')).map((o) => o.key));
  let changed = false;
  for (const [k, c] of contacts.map) if (!live.has(k) || c.until <= Date.now()) { contacts.map.delete(k); changed = true; }
  if (changed) saveContacts();
}
/** The list the drawer shows: tracked contacts that are on the map now, nearest your Home Dome first. */
function refreshHits() {
  const d = (h: RadarHit) => Math.hypot(h.x - homeAt.x, h.y - homeAt.y);
  radar.hits = objs.filter((o) => o.target && o.key && tracked(o.key) && !o.el.classList.contains('engaged'))
    .map((o): RadarHit => ({ key: o.key, grp: o.grp, sub: o.sub, name: o.label, lv: o.lv, icon: o.icon, x: o.x, y: o.y }))
    .sort((a, b) => d(a) - d(b));
}

/** Log every target within `r` of (x, y) as a Radar Contact, and show it from now on. */
function collectHits(x: number, y: number, r: number) {
  const found = objs.filter((o) => o.target && o.key && inCircle(x, y, o.x, o.y, r));
  const fresh = addContacts(found.map((o) => o.key));
  found.forEach(syncObj);
  return fresh;
}

const COMPASS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
/** Compass bearing from your Home Dome (north is up the map). */
const bearing = (x: number, y: number) => COMPASS[(Math.round(Math.atan2(y - homeAt.y, x - homeAt.x) / (Math.PI / 4)) + 8) % 8];
/** What a contact pays out, in a few words: resources, BioTags, manuals, Rig Plating. */
function rewardBits(key: string): string[] {
  const s = getState?.(); if (!s) return [];
  const res = (gs: Grant[]) => gs.flatMap((g) => g.type === 'resources' ? RESOURCE_IDS.filter((r) => g.bag[r]).map((r) => `${fmtNum(g.bag[r]!)} ${RESOURCES[r].short}`) : [grantText(g)]);
  const [kind, a, spawnKey] = key.split(':');
  if (kind === 'monster') {
    const sp = spawnById(s, spawnKey), def = sp ? spawnDef(sp) : SEA_MONSTERS.find((d) => d.id === a); if (!def) return [];
    return [...res(def.reward), 'BioTags', 'Combat Manuals'];
  }
  if (kind === 'intel') { const c = s.intel.contacts.find((x) => x.id === key.slice(6)); return c ? res(c.reward) : []; }
  if (kind === 'node') { const n = s.gather?.nodes.find((x) => x.id === key.slice(5)); return n ? [`${fmtNum(n.amount)} ${RESOURCES[NODE_RES[n.kind]].short} left`] : []; }
  if (kind === 'wd' || kind === 'rd') return ['Raid haul'];
  const t = s.world.cells.find((x) => x.id === key);
  if (t?.kind === 'rival') return ['Raid haul'];
  return t ? RESOURCE_IDS.filter((r) => t.income[r]).map((r) => `+${fmtNum(t.income[r]!)} ${RESOURCES[r].short}/h`) : [];
}

const radarButton = () => `<button class="sea-rbtn${radar.open ? ' on' : ''}${radar.fresh ? ' fresh' : ''}" data-radar="toggle" aria-expanded="${radar.open}" title="Radar Contacts: every target your sonar found"><span class="rl-ping" aria-hidden="true"></span><b>Radar</b><em>${radar.hits.length}</em></button>`;
function radarHtml(): string {
  if (!radar.open) return '';
  // The Covenant's Tactical Pins ride the drawer too (their own tab, and first under All).
  const st = getState?.(), pins = st ? [...(terr(st)?.pins ?? [])].sort((a, b) => b.at - a.at) : [];
  const count = (g: RFilter) => (g === 'all' ? radar.hits.length + pins.length : g === 'pin' ? pins.length : radar.hits.filter((h) => h.grp === g).length);
  const pinRows = radar.filter === 'all' || radar.filter === 'pin' ? pins.map((p) => {
    const w = fromCoord(p.X, p.Y), key = `pin:${p.id}`;
    return `<div class="rl-item g-pin k-${p.kind}${key === selKey ? ' sel' : ''}"><span class="rl-ico" aria-hidden="true">${pinGlyph(p.kind)}</span>
      <span class="rl-txt"><small>Tactical Pin · ${esc(p.by)}</small><b>${PIN_NAME[p.kind]}${p.label ? `: ${esc(p.label)}` : ''}</b><span>(${p.X}, ${p.Y}) · ${meters(w.x, w.y)} ${bearing(w.x, w.y)} of Home Dome</span></span>
      <span class="rl-acts"><button class="rl-btn" data-radar="locate" data-v="${key}" data-rx="${w.x.toFixed(0)}" data-ry="${w.y.toFixed(0)}">Locate</button><button class="rl-btn go" data-radar="launch" data-act="seltile" data-v="${key}" data-rx="${w.x.toFixed(0)}" data-ry="${w.y.toFixed(0)}">Open</button></span></div>`;
  }).join('') : '';
  const tabs = GROUPS.map(([g, label]) => `<button class="rl-chip${radar.filter === g ? ' on' : ''}" data-radar="filter" data-v="${g}" aria-pressed="${radar.filter === g}"><small>${label}</small><b>${count(g)}</b></button>`).join('');
  const rows = pinRows + radar.hits.filter((h) => radar.filter === 'all' || h.grp === radar.filter).map((h) => {
    const c = toCoord(h.x, h.y), bits = rewardBits(h.key).slice(0, 4);
    const name = h.lv && !/^Lv /.test(h.name) ? `Lv. ${h.lv} ${h.name}` : h.name;
    return `<div class="rl-item g-${h.grp}${h.key === selKey ? ' sel' : ''}">
      <span class="rl-ico" aria-hidden="true">${h.icon}</span>
      <span class="rl-txt"><small>${esc(h.sub)}</small><b>${esc(name)}</b><span>(${c.X}, ${c.Y}) · ${meters(h.x, h.y)} ${bearing(h.x, h.y)} of Home Dome</span>${bits.length ? `<span class="rl-loot">${bits.map((t) => `<i>${esc(t)}</i>`).join('')}</span>` : ''}</span>
      <span class="rl-acts"><button class="rl-btn" data-radar="locate" data-v="${esc(h.key)}" data-rx="${h.x.toFixed(0)}" data-ry="${h.y.toFixed(0)}">Locate</button><button class="rl-btn go" data-radar="launch" data-act="seltile" data-v="${esc(h.key)}" data-rx="${h.x.toFixed(0)}" data-ry="${h.y.toFixed(0)}">Launch Sub</button></span></div>`;
  }).join('');
  const empty = radar.filter === 'pin' ? 'No Tactical Pins: Covenant officers drop them on the Trench Map.' : radar.hits.length ? 'No contacts of this kind yet.' : `No contacts yet. Use <b>Scan</b> (${SCAN_COST}) or <b>Sweep</b> (${SWEEP_COST}) to find Sea Monsters, Leviathans and Strata Pockets: whatever they reach stays on the map.`;
  return `<aside class="rl open" aria-label="Radar Contacts">
    <header class="rl-head"><span class="rl-ping" aria-hidden="true"></span><b>Radar Contacts</b><em>${radar.hits.length}</em>${radar.hits.length ? '<button class="rl-clear" data-radar="clear" title="Clear the list: contacts drop back into the dark">Clear</button>' : ''}<button class="rl-x" data-radar="toggle" aria-label="Close Radar Contacts">✕</button></header>
    <div class="rl-body"><div class="rl-chips" role="tablist">${tabs}</div><div class="rl-list">${rows || `<p class="rl-empty">${empty}</p>`}</div>
      <p class="rl-foot">Contacts stay on the Trench Map for ${Math.round(CONTACT_TTL / 60_000)} minutes, or until defeated or drained.</p></div>
  </aside>`;
}
function syncRadar(vp: HTMLElement) {
  refreshHits();
  const btn = vp.querySelector<HTMLElement>('.sea-rbtn');
  if (btn) btn.outerHTML = radarButton();
  const slot = vp.querySelector<HTMLElement>('.rl-slot'); if (!slot) return;
  const keep = slot.querySelector('.rl-list')?.scrollTop ?? 0;
  slot.innerHTML = radarHtml();
  const list = slot.querySelector('.rl-list'); if (list) list.scrollTop = keep;
}
/** LOCATE: glide onto a contact and pulse a target ring round it. */
function locateContact(key: string, x: number, y: number) {
  located.add(key);
  const o = objs.find((q) => q.key === key); if (o) o.el.classList.add('located');
  camTo(x, y, Math.max(cam.z, TACT_Z), 0.5, 600);
  const world = viewport()?.querySelector('.sea-world'); if (!world) return;
  const w = o ? Math.max(90, o.el.offsetWidth * 1.4) : 140;
  const ring = document.createElement('div');
  ring.className = 'sea-locring';
  ring.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${w}px`;
  ring.innerHTML = '<i></i><i></i><i></i>';
  world.appendChild(ring); window.setTimeout(() => ring.remove(), 3200);
}

// ---------------- Searchlight Charge ----------------
export interface SeaHooks { spend(kind: 'scan' | 'sweep'): Promise<boolean> }
let hooks: SeaHooks = { spend: async () => false };
let spending = false;

const charge = () => (getState ? getState().charge : 0);
function shake(vp: HTMLElement, sel: string) {
  const b = vp.querySelector(sel); b?.classList.add('shake'); window.setTimeout(() => b?.classList.remove('shake'), 600);
}

/** Light (or put out) the SCAN circle round world point `at`, keeping the buttons and the lit-zone ring in step. */
function setBeam(on: boolean, at?: { x: number; y: number }) {
  const vp = viewport(), now = performance.now();
  if (on && at) Object.assign(beam, { on: true, x: at.x, y: at.y, t0: now, until: now + SCAN_SECONDS * 1000, used: true });
  else { beam.on = false; beam.until = 0; }
  if (!vp) return;
  vp.classList.toggle('beam-on', beam.on);
  vp.querySelector('[data-sea="scan"]')?.classList.toggle('on', beam.on);
  vp.querySelector('.sea-scan-zone')?.remove();
  const world = vp.querySelector('.sea-world');
  if (beam.on && world) {
    world.insertAdjacentHTML('beforeend', scanZoneHtml());
    const ring = document.createElement('div');
    ring.className = 'sea-scan-ring';
    ring.style.cssText = `left:${beam.x}px;top:${beam.y}px;width:${SCAN_RADIUS * 2}px;height:${SCAN_RADIUS * 2}px`;
    world.appendChild(ring); window.setTimeout(() => ring.remove(), 1400);
  }
  lastKey = ''; updateCharted(); chargeShown = ''; updateCharge(vp);
}
const scanZoneHtml = () => `<div class="sea-scan-zone" style="left:${beam.x.toFixed(0)}px;top:${beam.y.toFixed(0)}px;width:${SCAN_RADIUS * 2}px;height:${SCAN_RADIUS * 2}px" aria-hidden="true"></div>`;

/** SCAN: spend 10 Charge on a circular pulse that lights a wide area round the centre of the view and lists what is in it. */
async function scan(vp: HTMLElement) {
  if (beam.on) { radar.open = true; radar.fresh = 0; syncRadar(vp); return; } // already lit: bring up the list
  if (spending) return;
  if (charge() < SCAN_COST) shake(vp, '[data-sea="scan"]');
  spending = true;
  const ok = await hooks.spend('scan').finally(() => { spending = false; });
  if (!ok) return;
  const v = viewport() ?? vp, at = probePos(v);
  setBeam(true, at);
  // Ease out toward the lit circle, but not so far that the seabed crowds: below SCAN_FIT_MIN the circle runs past
  // the screen's edges (every target in it is in the radar list either way).
  const fit = (Math.min(v.clientWidth, v.clientHeight * 0.7) * 0.98) / (2 * SCAN_RADIUS);
  if (cam.z > fit) camTo(at.x, at.y, Math.max(STRAT_Z + 0.02, SCAN_FIT_MIN, fit), 0.5, 700);
  collectHits(at.x, at.y, SCAN_RADIUS);
  syncRadar(v); chargeShown = ''; updateCharge(v);
}
/** SWEEP: spend 20 Charge on a long-range 360° ping: every target it reaches becomes a Radar Contact and stays on the map. */
async function sweep(vp: HTMLElement) {
  if (spending || sonar) return;
  if (charge() < SWEEP_COST) shake(vp, '[data-sea="sweep"]');
  spending = true;
  const ok = await hooks.spend('sweep').finally(() => { spending = false; });
  if (!ok) return;
  const v = viewport() ?? vp;
  pulse(v); // contacts are logged as the ring reaches them (updateSonar)
}

let chargeShown = '';
/** SEARCHLIGHT 87/120 meter: cyan bar, countdown to the next +1 and the full-recharge ETA (or the Scan window left). */
function updateCharge(vp: HTMLElement) {
  const s = getState?.(); if (!s) return;
  const cap = chargeCap(s), c = Math.floor(s.charge), t = chargeTimers(s);
  const left = beam.on ? Math.max(0, Math.ceil((beam.until - performance.now()) / 1000)) : 0;
  const sub = beam.on ? `Scan active · ${radar.hits.length} radar contact${radar.hits.length === 1 ? '' : 's'} · ${left}s` : s.charge > cap ? `Over the cap · regen resumes below ${cap}` : s.charge >= cap ? '' : `+1 in ${fmtClock(t.next)}`;
  const items = s.batteryCells + s.batteryPacks;
  const key = `${c}|${cap}|${sub}|${items}`;
  if (key === chargeShown && vp.dataset.batt === '1') return;
  chargeShown = key; vp.dataset.batt = '1';
  const m = vp.querySelector<HTMLElement>('.sea-meter');
  if (m) {
    m.querySelector<HTMLElement>('.sl-bar i')!.style.width = `${Math.min(100, (s.charge / cap) * 100)}%`;
    m.querySelector('.sl-num')!.innerHTML = `<b>${c}</b>/${cap}`;
    m.querySelector('.sl-sub')!.textContent = sub;
    m.dataset.level = c < SCAN_COST ? 'flat' : c < cap * 0.2 ? 'low' : 'ok';
    m.classList.toggle('over', s.charge > cap);
  }
  const sc = vp.querySelector<HTMLElement>('[data-sea="scan"] em');
  if (sc) sc.textContent = beam.on ? `${left}s` : `${SCAN_COST}`;
  const plus = vp.querySelector<HTMLElement>('.sea-plus em');
  if (plus) plus.textContent = items ? `×${items}` : '';
}

// ---------------- Darkness & the sonar log (contacts kept per save in localStorage) ----------------
const FOG = 70 * MAP_SCALE; // world units per darkness cell (grown with the map, so a save's charted cells still line up)
const RES = 0.25 / MAP_SCALE; // darkness canvas pixels per world unit
const HOME_GLOW = 190 * MAP_SCALE; // radius of the small permanent glow round your Home Dome
const DARK_A = 0.05; // opacity of the depth fog outside the light: a thin veil, so the painted seabed keeps its own colour and light (targets stay hidden by the game, not by the fog)
const DARK_VAR = 0.07; // how much thicker the fog gets over the deep patches

/** Smooth value noise in 0..1 over darkness cells, for slow variations in depth. */
function depthNoise(cx: number, cy: number, scale = 9): number {
  const x = cx / scale, y = cy / scale, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const v = (i: number, j: number) => hash01(`${i},${j}`, 77);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = v(x0, y0) + (v(x0 + 1, y0) - v(x0, y0)) * sx, b = v(x0, y0 + 1) + (v(x0 + 1, y0 + 1) - v(x0, y0 + 1)) * sx;
  return a + (b - a) * sy;
}
interface Fog { id: string; n: number; bits: Uint8Array; light: Float32Array; dirty: boolean }
let fog: Fog | null = null;
let fogTimer = 0;
let base: HTMLCanvasElement | null = null;
let baseDirty = true;

function ensureFog(s: GameState): Fog {
  const id = `abysmal-dominion.sonar.${s.createdAt}`, n = Math.ceil(worldSize(s.world) / FOG);
  if (fog && fog.id === id && fog.n === n) return fog;
  const bits = new Uint8Array(n * n);
  try {
    const raw = globalThis.localStorage?.getItem(id);
    if (raw) { const b = atob(raw); if (b.length === bits.length) for (let i = 0; i < b.length; i++) bits[i] = b.charCodeAt(i); }
  } catch { /* private mode: charting just resets */ }
  fog = { id, n, bits, light: new Float32Array(n * n), dirty: false };
  baseDirty = true;
  return fog;
}
function saveFogSoon() {
  if (fogTimer || !fog) return;
  fogTimer = window.setTimeout(() => {
    fogTimer = 0;
    if (!fog?.dirty) return;
    try { globalThis.localStorage?.setItem(fog.id, btoa(String.fromCharCode(...fog.bits))); fog.dirty = false; } catch { /* quota: ignore */ }
  }, 1500);
}
function fogCell(f: Fog, x: number, y: number) {
  const cx = Math.min(f.n - 1, Math.max(0, Math.floor(x / FOG))), cy = Math.min(f.n - 1, Math.max(0, Math.floor(y / FOG)));
  return cy * f.n + cx;
}
const seen = (f: Fog, x: number, y: number) => f.bits[fogCell(f, x, y)] === 1;

const CITADEL_GLOW = 380 * MAP_SCALE; // the plasma vortex lights The Sunken Citadel and its core ring for everyone
/** The permanent lights: a tight glow round your Home Dome, and the Citadel's plasma vortex. Swept water never stays lit. */
function computeLights(s: GameState) {
  const f = fog; if (!f) return;
  const h = tilePos(homeTile(s.world));
  const glow = (d: number, r: number) => { const k = Math.min(1, Math.max(0, (r - d) / (r * 0.45))); return k * k * (3 - 2 * k); };
  for (let i = 0; i < f.light.length; i++) {
    const mx = ((i % f.n) + 0.5) * FOG, my = (Math.floor(i / f.n) + 0.5) * FOG;
    f.light[i] = Math.max(glow(Math.hypot(mx - h.x, my - h.y), HOME_GLOW), glow(centerDist(mx, my), CITADEL_GLOW));
  }
  baseDirty = true;
}

/** One pixel per darkness cell (plus a pitch-black border ring), scaled up smoothly over the world. */
function buildBase() {
  const f = fog; if (!f) return;
  const N = f.n + 2;
  base ??= document.createElement('canvas');
  if (base.width !== N) { base.width = N; base.height = N; }
  const ctx = base.getContext('2d'); if (!ctx) return;
  const img = ctx.createImageData(N, N);
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const cx = px - 1, cy = py - 1, inside = cx >= 0 && cy >= 0 && cx < f.n && cy < f.n;
    const l = inside ? f.light[cy * f.n + cx] : 0;
    // Depth fog: deep cobalt in the trenches, lifting to midnight teal over the shelves, densest in the deep patches.
    const d = depthNoise(cx, cy) * 0.75 + depthNoise(cx, cy, 3) * 0.25;
    const o = (py * N + px) * 4;
    img.data[o] = Math.round(4 + 8 * d); img.data[o + 1] = Math.round(18 + 30 * d); img.data[o + 2] = Math.round(42 + 26 * d);
    img.data[o + 3] = Math.round(Math.min(1, DARK_A + DARK_VAR * (1 - d)) * (1 - l) * 255);
  }
  ctx.putImageData(img, 0, 0);
  baseDirty = false;
}

// ---------------- Objects on the map: found by the beam or sonar, marked only by a cyan target ring ----------------
/**
 * The few element features the map's object code uses (its state classes and its width), for pins that are drawn
 * rather than built as page elements: the Strata Pockets. A change to a state class repaints the pocket canvas.
 */
class PinFlags {
  private on = new Set<string>();
  contains(c: string) { return this.on.has(c); }
  add(...cs: string[]) { let ch = false; for (const c of cs) if (!this.on.has(c)) { this.on.add(c); ch ||= c !== 'culled'; } if (ch) redrawSeabedPins(); }
  remove(...cs: string[]) { let ch = false; for (const c of cs) if (this.on.delete(c)) ch ||= c !== 'culled'; if (ch) redrawSeabedPins(); }
  toggle(c: string, force?: boolean) { const want = force ?? !this.on.has(c); if (want) this.add(c); else this.remove(c); return want; }
  replace(a: string, b: string) { if (!this.on.has(a)) return false; this.remove(a); this.add(b); return true; }
}
class VirtualPin { readonly classList = new PinFlags(); constructor(public offsetWidth: number) {} }
type PinEl = HTMLElement | VirtualPin;

interface Obj {
  el: PinEl; x: number; y: number; cell: number; name: string; target: boolean; hostile: boolean; known: boolean; lit: boolean; on: boolean; sonarUntil: number; intel: boolean;
  /** For the radar list: selection key, group, small heading, plain name, level and icon markup. */
  key: string; grp: RGroup; sub: string; label: string; lv: number; icon: string;
}
let objs: Obj[] = [];

function indexObjects(vp: HTMLElement) {
  objs = [];
  if (getState) loadContacts(getState());
  const f = fog, world = vp.querySelector('.sea-world'); if (!f || !world) return;
  for (const el of vp.querySelectorAll<HTMLElement>('.sea-obj[data-x]')) {
    const x = Number(el.dataset.x), y = Number(el.dataset.y), cell = fogCell(f, x, y);
    const lit = f.light[cell] > 0.5, target = !el.classList.contains('home');
    const hostile = el.classList.contains('monster') || el.classList.contains('rival');
    const intel = el.classList.contains('intel');
    const pic = el.querySelector(':scope > img')?.getAttribute('src'), svg = el.querySelector(':scope > svg')?.outerHTML;
    const o: Obj = {
      el, x, y, cell, name: el.dataset.name ?? '', target, hostile, known: el.classList.contains('known') || lit || intel, lit, on: false, sonarUntil: 0, intel,
      key: el.dataset.v ?? '', grp: (el.dataset.grp as RGroup) ?? 'node', sub: el.dataset.sub ?? '', label: el.dataset.label ?? el.dataset.name ?? '', lv: Number(el.dataset.lv) || 0,
      icon: pic ? `<img src="${pic}" alt="" draggable="false">` : svg ?? '',
    };
    if (lit && !f.bits[cell]) { f.bits[cell] = 1; f.dirty = true; }
    el.classList.toggle('lit', lit); el.classList.toggle('known', o.known);
    objs.push(o);
  }
  // The Strata Pockets: drawn, not page elements; indexed the same way (radar list, Scan, sonar, culling).
  for (const pk of pockets) {
    const cell = fogCell(f, pk.x, pk.y), lit = f.light[cell] > 0.5, el = pk.el;
    const o: Obj = {
      el, x: pk.x, y: pk.y, cell, name: pk.name, target: true, hostile: false, known: el.classList.contains('known') || lit, lit, on: false, sonarUntil: 0, intel: false,
      key: pk.key, grp: 'node', sub: pk.sub, label: pk.label, lv: pk.level, icon: `<img src="${pk.art}" alt="" draggable="false">`,
    };
    if (lit && !f.bits[cell]) { f.bits[cell] = 1; f.dirty = true; }
    el.classList.toggle('lit', lit); el.classList.toggle('known', o.known);
    objs.push(o);
  }
  pruneContacts();
  objs.forEach(syncObj);
  refreshHits();
  indexChunks(vp);
  cullFx(vp);
}
/**
 * Pins well outside the view stop their looping effects. A running effect holds a graphics layer even off screen,
 * and the Citadel's vortex, a Ghost Veil and a breach's plumes are dozens of them: on a phone that used up the
 * graphics memory and the map and its buttons blinked. The margin is wide, so an effect is running before it scrolls in.
 */
// ---------------- Chunks: only what the camera can see is on the page ----------------
/**
 * Map entities filed by 20 × 20-coordinate chunk (200 world units). Each camera move asks only for the chunks in view
 * plus CHUNK_MARGIN around them; everything in other chunks is `culled` (display: none), so the browser neither lays
 * it out, styles it, paints it nor runs its animations. Only a chunk crossing changes anything on the page.
 */
export const CHUNK = 20 * UNIT;
/** Chunks kept on past each edge of the view: big pictures (domes, bosses) reach well past their own spot. */
export const CHUNK_MARGIN = 2;
export const chunkOf = (x: number, y: number) => ({ cx: Math.floor(x / CHUNK), cy: Math.floor(y / CHUNK) });
const chunkKey = (cx: number, cy: number) => (cy + 64) * 4096 + (cx + 64);
/** The chunks a camera view needs (inclusive ranges). */
export function chunksInView(cam: { x: number; y: number; z: number }, vw: number, vh: number, margin = CHUNK_MARGIN) {
  const z = cam.z > 0 ? cam.z : 1, x0 = -cam.x / z, y0 = -cam.y / z;
  const a = chunkOf(x0, y0), b = chunkOf(x0 + vw / z, y0 + vh / z);
  return { cx0: a.cx - margin, cy0: a.cy - margin, cx1: b.cx + margin, cy1: b.cy + margin };
}
const chunks = new Map<number, PinEl[]>();
let shownChunks = new Set<number>();
/** File the world layer's pinned entities by chunk, all culled until the camera shows them. The Citadel always stands. */
function indexChunks(vp: HTMLElement) {
  chunks.clear(); shownChunks = new Set();
  const file = (el: PinEl, x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || el.classList.contains('citadel')) return;
    const { cx, cy } = chunkOf(x, y), k = chunkKey(cx, cy);
    (chunks.get(k) ?? chunks.set(k, []).get(k)!).push(el);
    el.classList.add('culled');
  };
  for (const o of objs) file(o.el, o.x, o.y);
  for (const el of vp.querySelectorAll<HTMLElement>('.sea-world > .sea-crew')) file(el, parseFloat(el.style.left), parseFloat(el.style.top));
  // The biome names, their swimming creatures and the Home Dome decorations: only the ones in view are drawn. (All 18
  // creatures animating at once, across the whole world, cost every frame a compositor layer each.)
  for (const el of vp.querySelectorAll<HTMLElement>('.sea-world > .sea-critter, .sea-world > .sea-biome, .sea-world > .sea-deco')) file(el, parseFloat(el.style.left), parseFloat(el.style.top));
}
function cullFx(vp: HTMLElement) {
  const v = chunksInView(cam, viewW(vp), viewH(vp)), want = new Set<number>();
  for (let cy = v.cy0; cy <= v.cy1; cy++) for (let cx = v.cx0; cx <= v.cx1; cx++) { const k = chunkKey(cx, cy); if (chunks.has(k)) want.add(k); }
  for (const k of shownChunks) if (!want.has(k)) for (const el of chunks.get(k)!) el.classList.add('culled');
  for (const k of want) if (!shownChunks.has(k)) for (const el of chunks.get(k)!) el.classList.remove('culled');
  shownChunks = want;
}
function syncObj(o: Obj) {
  const t = tracked(o.key);
  o.el.classList.toggle('tracked', t);
  o.el.classList.toggle('sonar', !t && o.sonarUntil > performance.now() && !o.on && !o.lit);
}

/** Light reached an object this frame: show it (with its target ring), and if it was never found before, log it. */
function lightObj(o: Obj, on: boolean) {
  if (o.on === on) return;
  o.on = on;
  o.el.classList.toggle('inbeam', on);
  if (on) discover(o);
  syncObj(o);
}
function discover(o: Obj) {
  if (!o.known && !o.intel) {
    o.known = true; o.el.classList.add('known');
    const f = fog; if (f && !f.bits[o.cell]) { f.bits[o.cell] = 1; charted(1); } // log the contact's coordinates
    updateCharted();
  }
}

// ---------------- SWEEP: 360° pulse ring ----------------
export const SWEEP_RANGE = 1300 * MAP_SCALE; // world units the long-range ping reaches from the centre of the view
const SONAR_MS = 1300, SONAR_HOLD = 4200;
let sonar: { x: number; y: number; t0: number } | null = null;

/** Send the pulse from the centre of the view: everything it washes over shows (with its target ring) for a few seconds. */
function pulse(vp: HTMLElement) {
  const now = performance.now(), p = probePos(vp);
  sonar = { x: p.x, y: p.y, t0: now };
  beam.used = true; vp.querySelector('.sea-hint')?.classList.add('gone');
  vp.querySelector('[data-sea="sweep"]')?.classList.add('on');
  const world = vp.querySelector('.sea-world');
  if (world) {
    const ring = document.createElement('div');
    ring.className = 'sea-sonar-ring';
    ring.style.cssText = `left:${p.x}px;top:${p.y}px;width:${SWEEP_RANGE * 2}px;height:${SWEEP_RANGE * 2}px;animation-duration:${SONAR_MS}ms`;
    world.appendChild(ring); window.setTimeout(() => ring.remove(), SONAR_MS + 200);
  }
}
/** Each frame: reveal what the expanding ring has reached, and let earlier returns fade. */
function updateSonar(vp: HTMLElement, now: number) {
  if (sonar) {
    const k = Math.min(1, (now - sonar.t0) / SONAR_MS), r = SWEEP_RANGE * (1 - (1 - k) ** 2);
    for (const o of objs) {
      if (!o.target || o.sonarUntil > now) continue;
      if (Math.hypot(o.x - sonar.x, o.y - sonar.y) <= r) { o.sonarUntil = now + SONAR_HOLD; discover(o); if (addContacts([o.key])) syncRadar(vp); syncObj(o); }
    }
    if (k >= 1) { sonar = null; vp.querySelector('[data-sea="sweep"]')?.classList.remove('on'); syncRadar(vp); }
  }
  for (const o of objs) if (o.el.classList.contains('sonar') && o.sonarUntil <= now) syncObj(o);
}

// ---------------- Radar (sonar memory lives here, not on the dark map) ----------------
const RADAR_RANGE = 1500 * MAP_SCALE;
function drawRadar(vp: HTMLElement, t: number) {
  const cv = vp.querySelector<HTMLCanvasElement>('.sea-radar canvas'); if (!cv) return;
  const ctx = cv.getContext('2d'); if (!ctx) return;
  const W = cv.width, c = W / 2, R = c - 4, p = probePos(vp), s = R / RADAR_RANGE;
  ctx.clearRect(0, 0, W, W);
  ctx.save(); ctx.beginPath(); ctx.arc(c, c, R, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#031426'; ctx.fillRect(0, 0, W, W);
  ctx.strokeStyle = 'rgba(56,189,248,.28)'; ctx.lineWidth = 1.5;
  for (const f of [0.33, 0.66, 1]) { ctx.beginPath(); ctx.arc(c, c, R * f - 1, 0, Math.PI * 2); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(c - R, c); ctx.lineTo(c + R, c); ctx.moveTo(c, c - R); ctx.lineTo(c, c + R); ctx.stroke();
  // Rotating sweep wedge.
  const a = (t * 1.6) % (Math.PI * 2);
  const g = ctx.createRadialGradient(c, c, 0, c, c, R);
  g.addColorStop(0, 'rgba(0,180,255,.55)'); g.addColorStop(1, 'rgba(0,180,255,.08)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, R, a - 0.7, a); ctx.closePath(); ctx.fill();
  // The lit SCAN circle, when on.
  if (beam.on) {
    ctx.fillStyle = 'rgba(167,243,208,.14)'; ctx.strokeStyle = 'rgba(167,243,208,.6)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(c + (beam.x - p.x) * s, c + (beam.y - p.y) * s, scanRadius(performance.now()) * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  // Logged contacts (and home).
  for (const o of objs) {
    if (!o.known) continue;
    const dx = (o.x - p.x) * s, dy = (o.y - p.y) * s;
    if (dx * dx + dy * dy > R * R) continue;
    const col = o.intel ? '#5ff3ff' : !o.target ? '#e6f8ff' : o.hostile ? '#ff5c8a' : '#38bdf8';
    ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = o.intel ? 10 : 6;
    ctx.beginPath();
    if (o.intel) { const r = 4.5; ctx.moveTo(c + dx, c + dy - r); ctx.lineTo(c + dx + r, c + dy); ctx.lineTo(c + dx, c + dy + r); ctx.lineTo(c + dx - r, c + dy); ctx.closePath(); } // Intel contact: a rhombus
    else ctx.arc(c + dx, c + dy, o.target ? 3 : 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
  if (sonar) { const k = Math.min(1, (performance.now() - sonar.t0) / SONAR_MS); ctx.strokeStyle = `rgba(125,211,252,${(1 - k).toFixed(2)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(c, c, SWEEP_RANGE * s * (1 - (1 - k) ** 2), 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
  ctx.fillStyle = '#e6f8ff'; ctx.beginPath(); ctx.arc(c, c, 3, 0, Math.PI * 2); ctx.fill();
}

function charted(fresh: number) {
  if (!fresh || !fog) return;
  fog.dirty = true; saveFogSoon(); updateCharted();
}

/** A hostile fleet this close to its target (map units) drops its nameplate: the target's own plate reads there. */
export const FOE_PLATE_HIDE_UNITS = 1.5;
/** How far from a hostile sub's centre a tap still lands on it (screen pixels): a 56px+ target at any zoom. */
const FOE_HIT_PX = 40;
function foeAt(vp: HTMLElement, cx: number, cy: number): string | null {
  let best: string | null = null, bd = FOE_HIT_PX;
  for (const el of vp.querySelectorAll<HTMLElement>('.sea-sub.foe')) {
    const r = el.getBoundingClientRect(), d = Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy);
    if (d < bd) { bd = d; best = el.dataset.foe ?? null; }
  }
  return best;
}
const foeNear = (p: { pos: { X: number; Y: number }; to: { X: number; Y: number } }) => Math.hypot(p.pos.X - p.to.X, p.pos.Y - p.to.Y) < FOE_PLATE_HIDE_UNITS;

/**
 * Label de-clutter, a few times a second: nameplates that would print over one another give way by priority.
 * The Home Dome's plate and the selected object's always show; then hostile fleet pills, Covenant escorts and the
 * status plates of squads dredging a Strata Pocket; then other dome, pocket and creature plates. A plate that collides
 * first tries its compact form (level, tag or name only), and hides only if even that still overlaps something more
 * important. A dredging status plate never hides while its squad is docked: at worst it shows its name line.
 *
 * Steady by construction: every pass measures each label in its full form, whatever it showed after the last pass (the
 * compact form is worked out from that measurement), so a label is never judged smaller than it stands and flipped back
 * and forth. A label steps up to a fuller form only with a few pixels to spare, so one that only just fits does not
 * toggle as its numbers tick. With the camera, the labels, the selection and the searchlight all unchanged, the last
 * result simply holds.
 */
const DC_SPARE = 6;
let dcSig = '', dcAt = 0;
/**
 * The Sunken Citadel's herald plate is anchored under the fortress, so near a screen edge it was cut off. It slides
 * sideways (never past the fortress's own centre by more than its half width) to stay fully on screen.
 */
function keepCitPlate(vp: HTMLElement) {
  const cp = vp.querySelector<HTMLElement>('.cit-plate'); if (!cp) return;
  const n = Number(cp.dataset.nx || 0), r = cp.getBoundingClientRect(), v = vp.getBoundingClientRect();
  if (r.bottom < v.top || r.top > v.bottom) return;
  const l = r.left - n, w = r.width, pad = 10;
  let want = 0;
  if (l < v.left + pad) want = v.left + pad - l; else if (l + w > v.right - pad) want = v.right - pad - (l + w);
  want = Math.max(-w / 2, Math.min(w / 2, want));
  if (Math.abs(want - n) < 1) return;
  cp.dataset.nx = String(Math.round(want));
  cp.style.setProperty('--nx', `${(want / cam.z).toFixed(1)}px`);
}
function declutter(vp: HTMLElement, force = false) {
  keepCitPlate(vp);
  const els = [...vp.querySelectorAll<HTMLElement>('.sea-obj:not(.culled) .sea-tag, .foe-tag, .ally-tag, .sea-crew:not(.culled) .crew-plate')];
  const moving = els.some((el) => el.classList.contains('foe-tag') || el.classList.contains('ally-tag'));
  // A pan moves every label together, so their overlaps stay as they were: the labels are judged again only when the
  // view has slid a good way (new labels come into it) or the zoom changed. Mid-gesture, and while hostile subs move,
  // a pass runs at most every 120 ms: each pass lays out every label, and doing that every frame was the main cost
  // of dragging the map.
  const sig = `${Math.round(cam.x / 160)},${Math.round(cam.y / 160)},${cam.z.toFixed(3)},${viewW(vp)}x${viewH(vp)},${els.length},${selKey ?? ''},${lastKey}`;
  const t = performance.now();
  if (!force && !moving && sig === dcSig && t - dcAt < 1000) return;
  if (!force && (touching > 0 || moving) && t - dcAt < 120) return;
  dcSig = sig; dcAt = t;
  const box = vp.getBoundingClientRect();
  const prio = (el: HTMLElement) => {
    if (el.classList.contains('foe-tag')) return el.closest('.near') ? -1 : 2;
    if (el.classList.contains('ally-tag') || el.classList.contains('crew-plate')) return 2;
    const o = el.closest('.sea-obj')!;
    return o.classList.contains('home') || o.classList.contains('sel') ? 0 : o.classList.contains('pinned') ? 1 : 3;
  };
  // Every label in its full form for measuring (one layout). Nothing is painted until the classes are set again below.
  const was = new Map<HTMLElement, number>();
  for (const el of els) {
    was.set(el, el.classList.contains('dc-hide') ? 2 : el.classList.contains('dc-compact') ? 1 : 0);
    if (el.classList.contains('dc-compact')) el.classList.remove('dc-compact');
  }
  type R = { left: number; right: number; top: number; bottom: number };
  const items = els.flatMap((el) => {
    const p = prio(el);
    if (p < 0 || getComputedStyle(el).visibility === 'hidden') return [];
    const r = el.getBoundingClientRect();
    if (!r.width || r.right < box.left || r.left > box.right || r.bottom < box.top || r.top > box.bottom) return [];
    const k = el.offsetWidth ? r.width / el.offsetWidth : 1; // screen pixels per layout pixel (zoom and label scale)
    const cx = (r.left + r.right) / 2;
    // A label's Covenant chip counts as part of it.
    const chip = el.parentElement?.querySelector<HTMLElement>(':scope > .acc-chip')?.getBoundingClientRect();
    const grow = (q: R): R => chip?.width ? { left: Math.min(q.left, chip.left), right: Math.max(q.right, chip.right), top: Math.min(q.top, chip.top), bottom: Math.max(q.bottom, chip.bottom) } : q;
    const full = grow({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    // The compact form (styles.css .dc-compact): at most 9em wide, centred the same way. A dredging status plate keeps
    // only its name line, and stands on the same bottom edge (it hangs above its pocket).
    let cw = Math.min(r.width, (parseFloat(getComputedStyle(el).fontSize) * 9 + 18) * k), top = r.top;
    const plate = el.classList.contains('crew-plate');
    if (plate) {
      const name = el.querySelector<HTMLElement>(':scope > b');
      if (name) { cw = Math.min(cw, (name.offsetWidth + 20) * k); top = r.bottom - (name.offsetHeight + 9) * k; }
    }
    const small = grow({ left: cx - cw / 2, right: cx + cw / 2, top, bottom: r.bottom });
    return [{ el, p, full, small, was: was.get(el)!, plate }];
  }).sort((a, b) => a.p - b.p || a.full.top - b.full.top);
  const placed: R[] = [];
  const hits = (r: R, spare: number) => placed.some((q) => r.left < q.right + 2 + spare && r.right > q.left - 2 - spare && r.top < q.bottom + 1 + spare && r.bottom > q.top - 1 - spare);
  const set = (el: HTMLElement, compact: boolean, hide: boolean) => {
    if (el.classList.contains('dc-compact') !== compact) el.classList.toggle('dc-compact', compact);
    if (el.classList.contains('dc-hide') !== hide) el.classList.toggle('dc-hide', hide);
  };
  const seen = new Set<HTMLElement>();
  for (const it of items) {
    seen.add(it.el);
    // Stepping up to a fuller form than the label showed last needs a few pixels to spare.
    if (it.p === 0 || !hits(it.full, it.was > 0 ? DC_SPARE : 0)) { placed.push(it.full); set(it.el, false, false); }
    else if (it.plate || !hits(it.small, it.was > 1 ? DC_SPARE : 0)) { placed.push(it.small); set(it.el, true, false); }
    else set(it.el, true, true);
  }
  // Labels out of view or unlit this pass keep the form they had.
  for (const el of els) if (!seen.has(el) && was.get(el)! > 0) el.classList.add('dc-compact');
}

function updateCharted() {
  const vp = viewport(), el = vp?.querySelector('.sea-charted'); if (!el || !fog) return;
  const targets = objs.filter((o) => o.target && !o.intel), found = targets.filter((o) => o.known).length;
  el.innerHTML = `<b>${found}</b>/${targets.length}`;
  vp!.querySelector('.sea-hint')?.classList.toggle('gone', beam.used && found >= 3);
}

// ---------------- Camera (kept outside the HTML so pan/zoom survive re-renders) ----------------
interface Cam { x: number; y: number; z: number; ready: boolean }
const cam: Cam = { x: 0, y: 0, z: 1, ready: false };
const Z_MIN = 0.1, Z_MAX = 1.4;

// The guide card on the map: closing it is remembered on this device.
const HINT_KEY = 'ad.map.hint.off';
let hintOff = (() => { try { return globalThis.localStorage?.getItem(HINT_KEY) === '1'; } catch { return false; } })();
/** The guide's words (also read by tests). The zoom line names the controls the map really has. */
export const MAP_HINT = { zoom: 'Pinch to zoom; the globe shows the whole trench.', zoomPointer: 'Scroll to zoom; the globe shows the whole trench.' };
function hintHtml(): string {
  if (hintOff) return '';
  return `<div class="sea-hint${beam.used ? ' gone' : ''}" role="note"><p>Targets lurk unseen in the murk. <b>SEARCH</b> (the magnifier) finds the nearest Leviathan, Kraken or Strata Pocket of the level you want. <b>SONAR SCAN</b> (${SCAN_COST} O₂) lights a wide circle round the view; <b>SWEEP</b> (${SWEEP_COST} O₂) pings much farther. <span class="sh-touch">${MAP_HINT.zoom}</span><span class="sh-pointer">${MAP_HINT.zoomPointer}</span></p><button class="sh-x" data-sea="hint" aria-label="Close this guide" title="Close">✕</button></div>`;
}
/** Below this zoom the map switches to the strategic Trench World Map overview. */
export const STRAT_Z = 0.3;
/** Below this zoom the "Edge of the charted trench" labels grow longer than the gap between them: only the middle one per side is painted. */
const EDGE_FAR_Z = 0.55;
/** Zoom a tap on a world-map pin glides in to (the close tactical view). */
const TACT_Z = 0.55;

function viewport(): HTMLElement | null { return document.querySelector<HTMLElement>('.seamap'); }

/**
 * The one transform that moves the map. Everything that belongs to the world (seabed, depth rings and their labels,
 * domes, monster pins, fog, routes, fleets) is a child of `.sea-world`, so a single composited layer pans and zooms
 * the lot together. The translation is snapped to whole device pixels so the layer never lands between two.
 */
export function camTransform(x: number, y: number, z: number, dpr = globalThis.devicePixelRatio || 1): string {
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  return `translate3d(${snap(x)}px, ${snap(y)}px, 0) scale(${z})`;
}
/**
 * The world point under a tap, measured against the map exactly as it is drawn: the world layer's offset is snapped to
 * whole device pixels (camTransform), so the tap is too. Working from the unsnapped camera picked the neighbouring
 * coordinate for a tap right on the line between two.
 */
export function tapWorld(r: { left: number; top: number }, clientX: number, clientY: number, c: { x: number; y: number; z: number } = cam, dpr = globalThis.devicePixelRatio || 1) {
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  return { x: (clientX - r.left - snap(c.x)) / c.z, y: (clientY - r.top - snap(c.y)) / c.z };
}
/** The camera (for tests). */
export const camera = cam;

/**
 * The trench is vast: zoomed all the way out, the seabed is still this many screens across (measured on the
 * screen's short side), so the whole plateau never shrinks into one view. Two screens leaves room to pull back from
 * the opening view on every screen size (at 3.5 a desktop window opened already at the limit, so zooming out did nothing).
 */
export const WORLD_SCREENS = 2;
export const zoomFloor = (vw: number, vh: number, size: number) => Math.min(0.9, Math.max(Z_MIN, (WORLD_SCREENS * Math.min(vw, vh)) / size));
/** How far past the grid's edge the centre of the view may travel, as a share of the view: enough to bring an edge tile clear of the HUD. */
export const OVERSCROLL = { x: 0.12, y: 0.24 };
/**
 * Keep the camera on the map. The rule is about the centre of the view: at every zoom it can reach every
 * coordinate from 0 to GRID - 1 on both axes, plus a margin of overscroll, so a tile on any edge can be centred
 * and then lifted above the bottom controls or dropped below the Searchlight header. Past the painted seabed the
 * view shows dark open water.
 */
export function clampCam(vw: number, vh: number, size: number) {
  // Read the view's centre before touching the zoom, so pulling the zoom back into range keeps that centre in
  // place instead of scaling the view about the world's (0, 0) corner.
  const z0 = cam.z > 0 ? cam.z : 1, wx = (vw / 2 - cam.x) / z0, wy = (vh / 2 - cam.y) / z0;
  cam.z = Math.min(Z_MAX, Math.max(zoomFloor(vw, vh, size), cam.z));
  // The grid runs from coordinate 0 to GRID - 1; the bounds are the centres of those edge coordinates.
  const lo = fromCoord(0, 0).x, hi = fromCoord(GRID - 1, GRID - 1).x, ox = (vw * OVERSCROLL.x) / cam.z, oy = (vh * OVERSCROLL.y) / cam.z;
  const cx = Math.min(hi + ox, Math.max(lo - ox, wx)), cy = Math.min(hi + oy, Math.max(lo - oy, wy));
  cam.x = vw / 2 - cx * cam.z; cam.y = vh / 2 - cy * cam.z;
}

function applyCam() {
  const vp = viewport(), world = vp?.querySelector<HTMLElement>('.sea-world');
  if (!vp || !world) return;
  clampCam(viewW(vp), viewH(vp), Number(world.dataset.size));
  world.style.transform = camTransform(cam.x, cam.y, cam.z);
  drawSeabed(vp, cam, Number(world.dataset.size));
  cullFx(vp);
  // While the zoom is moving, the frame is nothing but that one transform: the compositor scales the layer it
  // already has. Everything that depends on the zoom level (pin and label sizes, the strategic view, sharper
  // terrain cells) restyles and repaints the whole map, so it waits until the zoom rests, or has moved a long way.
  const zooming = cam.z !== lastZ; lastZ = cam.z;
  if (zooming && detail.z && (cam.z >= detail.z ? cam.z / detail.z < DETAIL_DRIFT : detail.z / cam.z < ZOOM_OUT_DRIFT)) {
    if (!vp.classList.contains('zooming')) vp.classList.add('zooming');
    clearTimeout(detail.timer);
    detail.timer = setTimeout(settleZoom, ZOOM_REST_MS);
  } else if (zooming || !detail.z) applyDetail(vp, world);
  syncCoord(vp);
}
/** The zoom the map's zoom-dependent styling was last worked out for. */
const detail: { z: number; timer: ReturnType<typeof setTimeout> | undefined } = { z: 0, timer: undefined };
let lastZ = 0;
/** A zoom gesture counts as over this long after its last change. */
const ZOOM_REST_MS = 130;
/** Past this much zoom change since the last restyle, pins are resized mid-gesture so they never look far off. */
const DETAIL_DRIFT = 1.7;
/**
 * Zooming out, the layer is redrawn sooner. Mid-gesture it stays at the resolution of the zoom it started at while
 * more of the map comes into view: graphics memory grows with the square of the drift, and past about 1.5× a phone
 * ran out of it (blank cells across the map and the HUD).
 */
const ZOOM_OUT_DRIFT = 1.2;
/** The zoom-dependent styling to write into freshly built map HTML: what is on screen now, not a half-finished pinch. */
const detailZ = () => detail.z || cam.z;
function applyDetail(vp: HTMLElement, world: HTMLElement) {
  clearTimeout(detail.timer);
  detail.z = cam.z;
  world.style.setProperty('--iz', (1 / cam.z).toFixed(3));
  vp.classList.toggle('strategic', cam.z < STRAT_Z);
  setSeabedStrategic(cam.z < STRAT_Z);
  redrawSeabed(); // the darkness is lighter on the strategic view
  vp.classList.remove('zooming');
}
function settleZoom() {
  const vp = viewport(), world = vp?.querySelector<HTMLElement>('.sea-world');
  if (vp && world) applyDetail(vp, world);
}

// ---------------- Coordinates: live (X, Y) readout and the coordinate jump ----------------
/** The jump panel's state lives here: the map's HTML is rebuilt on every render. */
const jump = { open: false, x: '', y: '', err: '', note: '' };
/** The sonar ping that marks a coordinate the player just jumped to. It fades after a few seconds and reveals nothing. */
export const PING_MS = 3600;
let ping: { X: number; Y: number; t0: number } | null = null;
/** Starts a moment late, so the pulse begins as the camera glide arrives. */
export function pingCoord(X: number, Y: number) { ping = { X, Y, t0: performance.now() + 350 }; }
function pingHtml(): string {
  if (!ping) return '';
  const age = performance.now() - ping.t0;
  if (age >= PING_MS) { ping = null; return ''; }
  const p = ping.X === GRID / 2 && ping.Y === GRID / 2 ? { x: CENTER, y: CENTER } : fromCoord(ping.X, ping.Y);
  // The map's HTML is rebuilt on every render: a negative delay keeps the pulse where it was instead of restarting it.
  return `<div class="sea-cping" style="left:${p.x}px;top:${p.y}px;--age:${Math.round(-age)}ms" aria-hidden="true"><i></i><i></i><i></i><b></b></div>`;
}
let coordShown = '';
/** World position of the selected target (its card is open), and the selection the camera last made room for. */
let selPos: { x: number; y: number } | null = null, liftedFor: string | null = null;
const viewCoord = (vp: HTMLElement) => toCoord((viewW(vp) / 2 - cam.x) / cam.z, (viewH(vp) / 2 - cam.y) / cam.z);
/** Refresh the readout chip with the coordinate and depth ring at the centre of the view. */
function syncCoord(vp: HTMLElement) {
  const chip = vp.querySelector<HTMLElement>('.sea-coord'); if (!chip) return;
  // With a target card open the chip names that target's coordinate; otherwise the centre of the view.
  const c = selPos ? toCoord(selPos.x, selPos.y) : viewCoord(vp), key = `${c.X},${c.Y}`;
  if (key === coordShown && chip.dataset.k === key) return;
  coordShown = key; chip.dataset.k = key;
  const p = fromCoord(c.X, c.Y), place = placeName(p.x, p.y);
  chip.querySelector('.sc-xy')!.textContent = `X ${c.X} · Y ${c.Y}`;
  chip.querySelector('.sc-zone')!.textContent = place;
  chip.dataset.zone = place.split(' ')[0].toLowerCase();
}
/** What is wrong with the typed coordinates, or '' when the map can jump there. */
function jumpError(): string {
  const x = jump.x.trim(), y = jump.y.trim();
  if (!/^\d+$/.test(x) || !/^\d+$/.test(y)) return `Enter both X and Y (0 to ${GRID - 1}).`;
  const off = [inGrid(Number(x)) ? '' : `X ${x}`, inGrid(Number(y)) ? '' : `Y ${y}`].filter(Boolean);
  return off.length ? `${off.join(' and ')} ${off.length > 1 ? 'are' : 'is'} off the map. Use 0 to ${GRID - 1}.` : '';
}
/** One bookmark on the Trench Map (the ★ on the coordinate pill), kept per device. */
const MARK_KEY = 'ad.sea.mark';
function markAt(): { X: number; Y: number } | null {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(MARK_KEY) ?? 'null');
    if (!v || !Number.isInteger(v.X) || !Number.isInteger(v.Y)) return null;
    // Set before the map grew to 600 × 600: the same spot is at twice the coordinates now.
    if (v.grid !== GRID) { const m = { X: Math.min(GRID - 1, v.X * MAP_SCALE), Y: Math.min(GRID - 1, v.Y * MAP_SCALE) }; setMark(m); return m; }
    return v;
  } catch { return null; }
}
function setMark(c: { X: number; Y: number }) { try { globalThis.localStorage?.setItem(MARK_KEY, JSON.stringify({ X: c.X, Y: c.Y, grid: GRID })); } catch { /* private mode */ } }
function jumpHtml(home: { X: number; Y: number }): string {
  const field = (k: 'x' | 'y') => `<label><span>${k.toUpperCase()}</span><input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="24" autocomplete="off" data-input="jump-${k}" data-jump="${k}" value="${esc(jump[k])}" placeholder="0-${GRID - 1}" aria-label="${k.toUpperCase()} coordinate (0 to ${GRID - 1})"></label>`;
  return `<button class="sea-coord" data-sea="coord" aria-expanded="${jump.open}" title="Coordinates at the centre of the view. Tap to jump to a coordinate."><i class="sc-ret" aria-hidden="true"></i><b class="sc-xy">X - · Y -</b><span class="sc-zone"></span><i class="sc-find" aria-hidden="true"></i></button><button class="sea-star${markAt() ? ' on' : ''}" data-sea="star" title="${markAt() ? 'Go to your bookmark (hold the jump panel to change it)' : 'Bookmark the centre of the view'}" aria-label="Bookmark">★</button>
    ${jump.open ? `<div class="sea-jump" role="dialog" aria-label="Jump to coordinates">
      <div class="sj-row">${field('x')}${field('y')}<button class="sj-go" data-sea="go">Go</button></div>
      ${jump.err ? `<p class="sj-err" role="alert">${esc(jump.err)}</p>` : jump.note ? `<p class="sj-note" role="status">${esc(jump.note)}</p>` : `<p class="sj-note">X and Y from 0 to ${GRID - 1}. You can paste both at once, like "45, 62".</p>`}
      <div class="sj-quick"><button data-sea="jcopy" class="sj-copy"><b>Copy coordinates</b><em>to share in chat</em></button><button data-sea="jcit"><b>${CITADEL_NAME}</b><em>(${GRID / 2}, ${GRID / 2})</em></button><button data-sea="jhome"><b>Home Dome</b><em>(${home.X}, ${home.Y})</em></button>${markAt() ? `<button data-sea="jmark"><b>★ Bookmark</b><em>(${markAt()!.X}, ${markAt()!.Y})</em></button><button data-sea="jmarkset"><b>★ Move bookmark here</b><em>centre of the view</em></button>` : ''}</div>
    </div>` : ''}`;
}
function syncJump(vp: HTMLElement) {
  const slot = vp.querySelector<HTMLElement>('.sj-slot'); if (!slot || !getState) return;
  const h = tilePos(homeTile(getState().world));
  slot.innerHTML = jumpHtml(toCoord(h.x, h.y));
  coordShown = ''; syncCoord(vp);
  if (jump.open) slot.querySelector<HTMLInputElement>('[data-jump="x"]')?.focus();
}
/** Glide the camera onto a coordinate (now, or on the next map render). */
/**
 * The dome has just landed somewhere new: light the Searchlight's SCAN circle round it for free, so the water in
 * radar range is revealed and its targets are listed. Call after the map has been re-rendered.
 */
export function revealArrival(s: GameState) {
  const vp = viewport(); if (!vp) return;
  const h = tilePos(homeTile(s.world));
  setBeam(true, h);
  collectHits(h.x, h.y, SCAN_RADIUS);
  syncRadar(vp);
}

export function locateCoord(X: number, Y: number, card = true) {
  const p = X === GRID / 2 && Y === GRID / 2 ? { x: CENTER, y: CENTER } : fromCoord(X, Y);
  beam.used = true;
  // With a card about to open the spot rides above it; otherwise it sits under the reticle.
  if (viewport() && cam.ready) camTo(p.x, p.y, Math.max(cam.z, TACT_Z), card ? 0.34 : 0.5);
  else pendingFocus = p;
}

/** The glide after a flick: screen pixels per millisecond, fading with this time constant. */
let inertia: { vx: number; vy: number; t: number } | null = null;
const GLIDE_MS = 320;
const reducedMotion = () => { try { return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
/** A camera glide in progress: from one view centre and zoom to another, eased, with zoom interpolated in log space. */
let tween: { fx: number; fy: number; fz: number; tx: number; ty: number; tz: number; oy: number; t0: number; dur: number } | null = null;
/** Glide so world point (x, y) ends `oy` of the way down the view (0.5 = centred) at zoom `z`. */
function camTo(x: number, y: number, z = cam.z, oy = 0.5, dur = 560) {
  const vp = viewport(); if (!vp) return;
  inertia = null;
  const vw = viewW(vp), vh = viewH(vp);
  tween = { fx: (vw / 2 - cam.x) / cam.z, fy: (vh * oy - cam.y) / cam.z, fz: cam.z, tx: x, ty: y, tz: allowedZoom(vp, z), oy, t0: performance.now(), dur };
}
function stepTween(vp: HTMLElement, now: number) {
  if (!tween) return;
  const t = tween, k = Math.min(1, (now - t.t0) / t.dur), e = 1 - (1 - k) ** 3;
  const z = Math.exp(Math.log(t.fz) + (Math.log(t.tz) - Math.log(t.fz)) * e);
  cam.z = z;
  cam.x = viewW(vp) / 2 - (t.fx + (t.tx - t.fx) * e) * z;
  cam.y = viewH(vp) * t.oy - (t.fy + (t.ty - t.fy) * e) * z;
  applyCam();
  if (k >= 1) tween = null;
}

/** Centre the camera on a world point. */
function focus(x: number, y: number) {
  const vp = viewport(); if (!vp) return;
  cam.x = viewW(vp) / 2 - x * cam.z;
  cam.y = viewH(vp) / 2 - y * cam.z;
  applyCam();
}

/**
 * The zoom the view will really end up at. Anchor math must use this, not a looser range: computing the pan for a
 * zoom the clamp then refuses leaves the pan and the zoom out of step, and the view slides toward (0, 0).
 */
function allowedZoom(vp: HTMLElement, z: number) {
  const size = Number(vp.querySelector<HTMLElement>('.sea-world')?.dataset.size) || 0;
  return Math.min(Z_MAX, Math.max(size ? zoomFloor(viewW(vp), viewH(vp), size) : Z_MIN, z));
}

/** Zoom by `factor`, keeping the world point under view position (px, py) where it is. */
function zoomAt(factor: number, px: number, py: number) {
  const vp = viewport(); if (!vp) return;
  const z = allowedZoom(vp, cam.z * factor);
  cam.x = px - ((px - cam.x) * z) / cam.z;
  cam.y = py - ((py - cam.y) * z) / cam.z;
  cam.z = z;
  applyCam();
}

/** The searchlight probe rides at the centre of the view. */
function probePos(vp: HTMLElement) { return { x: (viewW(vp) / 2 - cam.x) / cam.z, y: (viewH(vp) / 2 - cam.y) / cam.z }; }

// ---------------- Marches → submarine positions ----------------
interface SubPlan { id: string; sub: keyof typeof SUBS; x: number; y: number; flip: boolean; /** Sailing toward the left of the map. */ left: boolean; /** Degrees the hull is turned so its bow points along the course. */ rot: number; from: { x: number; y: number }; to: { x: number; y: number }; out: boolean; /** Docked on its Strata Pocket, dredging. */ anchored: boolean;
  /** Out of sight: docked inside its Strata Pocket ('pocket') or back inside the Home Dome ('home'); `since` is how long ago, in ms. */
  hidden: '' | 'pocket' | 'home'; since: number }

function marchTarget(s: GameState, m: March, home: { x: number; y: number }) {
  if (m.target.type === 'intel') { const c = s.intel.contacts.find((x) => x.id === m.target.id); const p = c && intelPos(s.world, c); if (p) return p; }
  if (m.target.type === 'node') { const n = s.gather?.nodes.find((x) => x.id === m.target.id); const p = n && nodePos(s.world, n); if (p) return p; }
  if (m.target.type === 'dome') { const d = Wd.domeById(s, m.target.id); if (d) return Wd.domePos(d); if (m.guard?.at) return m.guard.at; }
  if (m.target.type === 'tile') { const t = s.world.cells.find((x) => x.id === m.target.id); if (t) return tilePos(t); }
  if (m.target.type === 'monster') {
    const sp = spawnById(s, m.spawn); if (sp) return sp; // stays put even after it is defeated, for the trip home
    const d = (b: MonsterSpawnView) => Math.hypot(b.x - home.x, b.y - home.y);
    const near = monsterSpawns(s).filter((b) => b.def.id === m.target.id).sort((a, b) => d(a) - d(b))[0];
    if (near) return near;
  }
  return offMapPos(s.world, `${m.target.type}:${m.target.id}`, home);
}

/**
 * A hunting fleet stops short of the monster, on its side of the course, instead of sailing into the sprite:
 * the gap is where the on-map strike plays out.
 */
function standOff(m: March, home: { x: number; y: number }, target: { x: number; y: number }) {
  if (m.target.type === 'node') return pocketBerth(target, home, pocketWidth(m.target.id));
  if (m.target.type !== 'monster') return target;
  const def = leveledMonster(m.target.id, m.lv); if (!def) return target;
  const gap = monsterWidth(def) * 0.55 + 34, dx = target.x - home.x, dy = target.y - home.y, len = Math.hypot(dx, dy);
  if (len < gap * 1.6) return target;
  return { x: target.x - (dx / len) * gap, y: target.y - (dy / len) * gap };
}
/** Drawn width of a Strata Pocket's formation. */
let pocketLevels = new Map<string, number>();

// ---------------- Strata Pockets, drawn on the pocket canvas ----------------
interface PocketPin { key: string; kind: NodeKind; level: number; x: number; y: number; w: number; surge: boolean; fill: number; name: string; label: string; sub: string; el: VirtualPin; /** Its painting: the kind's, or a biome's deposit (core/biomes.ts). */ art: string }
let pockets: PocketPin[] = [];
/** Each pocket's state flags, kept across renders (the Scan and the sonar set them as they find pockets). */
const pocketEls = new Map<string, VirtualPin>();
/** Pocket paintings, and a dimmed grey copy of each for a drained pocket (made once, when it loads). */
const pocketArt = new Map<string, { im: HTMLImageElement; grey?: HTMLCanvasElement }>();
function pocketPic(src: string, grey: boolean): CanvasImageSource | null {
  let a = pocketArt.get(src);
  if (!a) { const im = new Image(); im.decoding = 'async'; im.onload = () => redrawSeabedPins(); im.src = src; a = { im }; pocketArt.set(src, a); }
  if (!a.im.complete || !a.im.naturalWidth) return null;
  if (!grey) return a.im;
  if (!a.grey) {
    const c = document.createElement('canvas'); c.width = a.im.naturalWidth; c.height = a.im.naturalHeight;
    const g = c.getContext('2d'); if (!g) return a.im;
    g.drawImage(a.im, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height), px = d.data;
    for (let i = 0; i < px.length; i += 4) { const l = 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]; for (let k = 0; k < 3; k++) px[i + k] = (px[i + k] * 0.3 + l * 0.7) * 0.6; }
    g.putImageData(d, 0, 0); a.grey = c;
  }
  return a.grey;
}
/**
 * A pocket painting shrunk once to the size it is drawn at (in canvas pixels, in steps of 8), so a repaint (the Scan
 * repaints as its light reaches pocket after pocket) copies small pictures instead of shrinking 512-pixel ones.
 */
const pocketSmall = new Map<string, HTMLCanvasElement>();
function pocketScaled(src: string, grey: boolean, px: number): CanvasImageSource | null {
  const im = pocketPic(src, grey); if (!im) return null;
  const base = pocketArt.get(src)!.im, w = Math.max(8, Math.ceil(px / 8) * 8), key = `${src}|${grey ? 1 : 0}|${w}`;
  let c = pocketSmall.get(key);
  if (!c) {
    if (pocketSmall.size > 120) pocketSmall.clear(); // zoom levels come and go
    c = document.createElement('canvas'); c.width = w; c.height = Math.max(1, Math.round((w * base.naturalHeight) / base.naturalWidth));
    const g = c.getContext('2d'); if (!g) return im;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height);
    pocketSmall.set(key, c);
  }
  return c;
}
/** Whether a pocket shows on the tactical view (as the page elements did: lit, in the Searchlight, picked, or at work). */
const pocketShown = (f: PinFlags) => f.contains('lit') || f.contains('inbeam') || f.contains('located') || f.contains('sel');
/** A pocket's drawn box at this size: the painting stands on its point, 78% of the way down (as the pins do). */
function pocketBox(p: PocketPin) {
  const a = pocketArt.get(p.art)?.im, h = a?.naturalWidth ? (p.w * a.naturalHeight) / a.naturalWidth : p.w;
  return { left: p.x - p.w / 2, top: p.y - 0.78 * h, h };
}
let pocketFont = '';
/**
 * Paint the pockets in a world rectangle (the pocket canvas's), back to front: on the World Map a coloured dot for
 * each charted one; close in the painting (greyed when drained), its fill gauge, the ring and name plate when it is
 * lit by the Searchlight, picked or at work, and a pick for your squad's. Text and rings keep their size on screen.
 */
function paintPockets(ctx: CanvasRenderingContext2D, z: number, r: { x0: number; y0: number; x1: number; y1: number }) {
  const strat = z < STRAT_Z, iz = 1 / Math.max(0.05, z), dpk = ctx.getTransform().a / Math.max(0.05, z); // canvas pixels per CSS pixel
  pocketFont ||= getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() || 'sans-serif';
  const inView = pockets.filter((p) => p.x > r.x0 - 120 && p.x < r.x1 + 120 && p.y > r.y0 - 80 && p.y < r.y1 + 160).sort((a, b) => a.y - b.y);
  for (const p of inView) {
    const f = p.el.classList, sel = f.contains('sel'), located = f.contains('located');
    if (strat) {
      if (!f.contains('known') && !located) continue;
      ctx.fillStyle = NODE_COLOR[p.kind]; ctx.beginPath(); ctx.arc(p.x, p.y, 6 * iz, 0, Math.PI * 2); ctx.fill();
      continue;
    }
    if (!pocketShown(f)) continue;
    const im = pocketScaled(p.art, f.contains('drained'), p.w * z * dpk), { left, top, h } = pocketBox(p);
    const ring = sel || located || f.contains('inbeam') || f.contains('sonar');
    if (ring) {
      ctx.strokeStyle = sel ? '#a5f3fc' : 'rgba(165,243,252,0.55)'; ctx.lineWidth = (sel ? 2 : 1.3) * iz;
      ctx.beginPath(); ctx.arc(p.x, top + 0.52 * h, p.w * 0.56, 0, Math.PI * 2); ctx.stroke();
    }
    if (f.contains('found')) {
      // the Sonar Search's find: a cyan ring that pulses for a while (the animation loop repaints), then holds
      const t = performance.now() - foundAt, a = t < FOUND_PULSE_MS ? 0.55 + 0.45 * Math.sin(t / 160) : 0.9;
      ctx.globalAlpha = a; ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 3 * iz;
      ctx.beginPath(); ctx.arc(p.x, top + 0.52 * h, p.w * 0.66, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (im) ctx.drawImage(im, left, top, p.w, h);
    // fill gauge along the foot of the formation
    const gx = left + p.w * 0.22, gw = p.w * 0.56, gy = top + h - 6;
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(gx, gy, gw, 4);
    ctx.fillStyle = NODE_COLOR[p.kind]; ctx.fillRect(gx, gy, gw * Math.max(0, Math.min(1, p.fill)), 4);
    if (f.contains('working')) { ctx.font = '14px sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'top'; ctx.fillText('⛏', left + p.w - 4, top - 6); }
    if (!ring) continue;
    // Lit by the Searchlight or the sonar: just its level, in a badge at its foot (hundreds of name plates would
    // bury the map); the picked pocket and one at work get the full plate.
    if (!sel && !located) {
      ctx.save(); ctx.translate(p.x, top + h + 1 * iz); ctx.scale(iz, iz);
      ctx.fillStyle = '#2563eb'; ctx.beginPath(); ctx.arc(0, 9, 9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(219,234,254,0.7)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 10px ${pocketFont}`; ctx.fillText(String(p.level), 0, 9.5);
      ctx.restore();
      continue;
    }
    // the name plate under it: a level badge and the pocket's name, 11 screen pixels high
    ctx.save(); ctx.translate(p.x, top + h + 2 * iz); ctx.scale(iz, iz);
    ctx.font = `700 11px ${pocketFont}`; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(p.label).width, badge = 19, pw = badge + 5 + tw + 10, ph = 20;
    ctx.fillStyle = 'rgba(0,0,0,0.8)'; ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 1;
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(-pw / 2, 0, pw, ph, ph / 2); else ctx.rect(-pw / 2, 0, pw, ph); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2563eb'; ctx.beginPath(); ctx.arc(-pw / 2 + 1 + badge / 2, ph / 2, badge / 2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(219,234,254,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = `800 10px ${pocketFont}`; ctx.fillText(String(p.level), -pw / 2 + 1 + badge / 2, ph / 2 + 0.5);
    ctx.textAlign = 'left'; ctx.font = `700 11px ${pocketFont}`; ctx.fillStyle = '#e6f7ff'; ctx.fillText(p.label, -pw / 2 + badge + 6, ph / 2 + 0.5);
    ctx.restore();
  }
}
/** The pocket under a world point, if one is showing there (the front one where they overlap). */
function pocketAt(wx: number, wy: number): PocketPin | null {
  const strat = cam.z < STRAT_Z;
  let hit: PocketPin | null = null;
  for (const p of pockets) {
    const f = p.el.classList;
    if (strat) { if ((f.contains('known') || f.contains('located')) && Math.hypot(p.x - wx, p.y - wy) < 16 / cam.z && (!hit || p.y > hit.y)) hit = p; continue; }
    if (!pocketShown(f)) continue;
    const { left, top, h } = pocketBox(p);
    if (wx >= left && wx <= left + p.w && wy >= top && wy <= top + h && (!hit || p.y > hit.y)) hit = p;
  }
  return hit;
}
const pocketWidth = (id: string) => 74 + (pocketLevels.get(id) ?? 1) * 4;
/** Drawn width of a submarine docked on a pocket, yours or another captain's (styles.css .crew-sub, .sea-sub.anchored). */
const DOCKED_SUB_W = 92;
/**
 * Where a squad docks on a Strata Pocket: against the formation's rim on the side facing your Home Dome, level with its
 * base, about a third of the hull over the pocket's edge. The same spot for your squad and anyone else's.
 */
function pocketBerth(p: { x: number; y: number }, home: { x: number; y: number }, width: number) {
  const side = home.x < p.x ? -1 : 1;
  return { x: p.x + side * ((width + DOCKED_SUB_W) / 2 - Math.min(width, DOCKED_SUB_W) * 0.3), y: p.y - width * 0.16 };
}
function subPlan(s: GameState, m: March, now: number): SubPlan {
  const home = tilePos(homeTile(s.world));
  // During a pocket contest the arriving squad holds a little further out: the rival's submarine has the berth.
  const e = encFor(m.id);
  const target = e?.hold ? e.hold : standOff(m, home, marchTarget(s, m, home));
  // During its on-map strike the fleet holds at the stand-off point, bow on the monster.
  if (e) now = Math.min(now, m.arriveAt - 1);
  // A dredging squad counts as 'out' until it lifts anchor: it holds at its berth, bow on the pocket.
  const out = now < (m.target.type === 'node' && m.holdUntil ? m.holdUntil : m.arriveAt);
  // A rally waits at home until it launches; a dredging fleet holds at its pocket until its cargo holds are full.
  const turn = m.recall ? (() => { const k = m.recall.k * m.recall.k * (3 - 2 * m.recall.k); return { x: home.x + (target.x - home.x) * k, y: home.y + (target.y - home.y) * k }; })() : target;
  const [a, b, t0, t1] = out ? [home, target, m.departAt, m.arriveAt] : [turn, home, m.recall?.at ?? m.holdUntil ?? m.arriveAt, m.returnAt];
  const raw = Math.min(1, Math.max(0, (now - t0) / Math.max(1, t1 - t0)));
  const k = raw * raw * (3 - 2 * raw); // ease out of the dock and into the target
  const sub: keyof typeof SUBS = !out ? 'salvage' : m.target.type === 'monster' || m.target.type === 'node' ? 'recon' : 'breach';
  const goingRight = b.x >= a.x, x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k;
  // Arrived on a Strata Pocket, or within a whisker of its berth: docked. It stops steering, sits level with its bow on
  // the pocket and stays planted on the berth until it lifts anchor (holdUntil), then sails home.
  if (out && m.target.type === 'node' && !m.recall && !e && (now >= m.arriveAt || Math.hypot(b.x - x, b.y - y) < ARRIVE_EPS)) {
    // It glides off its berth into the pocket over DOCK_MS while it fades and shrinks (styles.css .sea-sub.docked),
    // then stays out of sight until it lifts anchor: the pocket shows the squad at work instead.
    const pocket = marchTarget(s, m, home), faceRight = pocket.x >= b.x, since = Math.max(0, now - m.arriveAt), d = Math.min(1, since / DOCK_MS);
    // (Within a whisker of the berth but not yet due, it sits there level and in sight.)
    const due = now >= m.arriveAt;
    return { id: m.id, sub, x: b.x + (pocket.x - b.x) * d, y: b.y + (pocket.y - b.y) * d, flip: faceRight !== (SUBS[sub].face === 1), left: !faceRight, rot: 0, from: { x: a.x, y: a.y }, to: { x: b.x, y: b.y }, out, anchored: true, hidden: due ? 'pocket' : '', since };
  }
  // The last DOCK_MS of the trip home: it fades into the Home Dome and is gone.
  const homing = !out && now >= t1 - DOCK_MS;
  return { id: m.id, sub, x, y, flip: goingRight !== (SUBS[sub].face === 1), left: !goingRight, rot: hullTurn(a, b), from: { x: a.x, y: a.y }, to: { x: b.x, y: b.y }, out, anchored: false, hidden: homing ? 'home' : '', since: homing ? now - (t1 - DOCK_MS) : 0 };
}
/** A dredging squad this close to its berth (world units) counts as arrived. */
const ARRIVE_EPS = 2;
/** How long a sub takes to dock into its Strata Pocket, or into the Home Dome at the end of its trip (ms). */
export const DOCK_MS = 300;
/**
 * How far to turn a sub's side-on sprite so its bow points from `a` to `b`. The art is drawn facing right, and a
 * sub sailing left is mirrored first, so the turn never exceeds a quarter circle and the hull is never upside down:
 * straight right or left is 0, straight down is +90 going right, straight up is -90.
 */
export function subHeading(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (!dx && !dy) return 0;
  // Clockwise is positive. A right-facing bow dips with a positive turn; a mirrored, left-facing bow dips with a negative one.
  return ((Math.atan2(dy, Math.abs(dx)) * 180) / Math.PI) * (dx >= 0 ? 1 : -1);
}
/** The submarine paintings are drawn three-quarter view, bow already this many degrees down from level. */
export const SUB_ART_TILT = 24;
/**
 * The turn that points a painted hull along its course: the course's own angle less the tilt drawn into the art, so a
 * sub sailing level sits a little bow-up from its picture and one diving steeply is not turned past the vertical. Never
 * more than about three-quarters of a right angle either way, so a hull is never seen upside down.
 */
export function hullTurn(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const h = subHeading(a, b), sign = b.x - a.x >= 0 ? 1 : -1, dip = h * sign;
  return Math.max(-72, Math.min(66, dip - SUB_ART_TILT)) * sign;
}
/** The sub's centre sits exactly on its course line; the turn is applied about that centre. */
const subTransform = (p: { x: number; y: number }, rot = 0) => `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${rot.toFixed(1)}deg)`;
/** The transform last written to each sub's element (a docked sub's does not change from frame to frame). */
const subTf = new WeakMap<HTMLElement, string>();
/** The heading each sub is drawn at: it swings toward a new course over a moment instead of snapping (a recall, a turn for home). */
const subRot = new Map<string, number>();
function easedRot(id: string, want: number, snap = false): number {
  const have = subRot.get(id);
  const next = have === undefined || snap || Math.abs(want - have) < 0.3 ? want : have + (want - have) * 0.14;
  subRot.set(id, next);
  return next;
}

// ---------------- Tapping a submarine: its mission card ----------------
/** March whose card is open (tap a moving sub to open it, tap anywhere else to close it). */
let subPop: string | null = null;
/** Recallable fleets: mirrors core canRecall (no rallies, no raids, only while sailing out or loading cargo). */
const recallable = (m: March, now: number) => !m.rally && m.target.type !== 'player' && m.target.type !== 'realplayer'
  && now >= m.departAt && m.returnAt > now && (now < m.arriveAt || (!!m.holdUntil && now < m.holdUntil));
/** Clock with two-digit minutes: 07:14, or 1:07:14 past an hour. */
const clock = (sec: number) => { const c = fmtClock(sec); return c.length < 5 ? `0${c}` : c; };

/** What the fleet is doing right now, the time left on that phase, and what that time runs until. */
function subPhase(s: GameState, m: March, now: number): { mission: string; left: number; until: string } {
  if (m.rally && now < m.departAt) return { mission: 'Rally', left: (m.departAt - now) / 1000, until: 'until launch' };
  if (now < m.arriveAt) {
    const t = m.target;
    const c = t.type === 'intel' ? s.intel.contacts.find((x) => x.id === t.id) : undefined;
    const mission = m.rally ? 'Rally' : t.type === 'dome' ? (m.guard?.mode === 'strike' ? 'Strike' : 'Guard') : t.type === 'node' ? 'Dredging' : t.type === 'monster' ? 'Hunt' : t.type === 'tile' ? 'Assault'
      : t.type === 'player' || t.type === 'realplayer' ? 'Raid'
      : c ? ({ rescue: 'Rescue', salvage: 'Recon', hunt: 'Hunt', kraken: 'Rally' } as Record<string, string>)[c.kind] ?? 'Recon' : 'Recon';
    return { mission, left: (m.arriveAt - now) / 1000, until: 'until arrival' };
  }
  if (m.holdUntil && now < m.holdUntil) return m.target.type === 'dome' ? { mission: 'Guarding', left: (m.holdUntil - now) / 1000, until: 'until the watch ends' } : { mission: 'Dredging', left: (m.holdUntil - now) / 1000, until: 'until holds are full' };
  return { mission: m.recall ? 'Recalled' : 'Returning', left: (m.returnAt - now) / 1000, until: 'until home' };
}

/** The target's name and a small picture of it. */
function subTarget(s: GameState, m: March): { name: string; icon: string } {
  const t = m.target, img = (key: string) => `<img src="${sprite(key)}" alt="" draggable="false">`;
  if (t.type === 'node') {
    const n = s.gather?.nodes.find((x) => x.id === t.id);
    return n ? { name: `Lv ${n.level} ${NODE_NAME[n.kind]}`, icon: nodeSvg(n.kind) } : { name: 'Strata Pocket', icon: '' };
  }
  if (t.type === 'intel') { const c = s.intel.contacts.find((x) => x.id === t.id); return c ? { name: c.name, icon: img(INTEL_ART(c)) } : { name: 'Sonar contact', icon: '' }; }
  if (t.type === 'monster') { const b = leveledMonster(t.id, m.lv); return b ? { name: `Lv ${b.level} ${b.name}`, icon: img(monsterArt(b)) } : { name: 'Sea monster', icon: '' }; }
  if (t.type === 'dome') { const d = Wd.domeById(s, t.id); return { name: d ? `[${d.tag}] ${d.name}` : m.targetName ?? 'Dome', icon: img(d?.role === 'small' ? 'map_dome_home' : 'map_dome_rival') }; }
  if (t.type === 'tile') { const tile = tileById(s.world, t.id); const art = tile && ART[tile.kind]; return { name: tile?.name ?? 'Trench', icon: art ? img(art.key) : '' }; }
  return { name: m.targetName ?? 'Rival dome', icon: img('map_dome_rival') };
}

function subPopHtml(s: GameState, m: March, now: number): string {
  const ph = subPhase(s, m, now), tg = subTarget(s, m), canRecall = recallable(m, now);
  return `<div class="sub-pop" data-pop="${esc(m.id)}" role="dialog" aria-label="Fleet mission">
    <div class="sp-head"><b>Time Remaining</b><button class="sp-x" data-subpop="close" aria-label="Close">✕</button></div>
    <dl>
      <dt>Mission</dt><dd class="sp-mission">${esc(ph.mission)}</dd>
      <dt>Time Left</dt><dd><span class="sp-left">${clock(ph.left)}</span><small class="sp-until">${ph.until}</small></dd>
      <dt>Target</dt><dd class="sp-target"><span class="sp-ico" aria-hidden="true">${tg.icon}</span><span>${esc(tg.name)}</span></dd>
      <dt>Quick Action</dt><dd class="sp-acts">${canRecall ? `<button class="sp-btn recall" data-act="recall" data-v="${esc(m.id)}"><span class="sp-bi" aria-hidden="true">⟲</span>Recall</button>` : ''}<button class="sp-btn center" data-subpop="center"><span class="sp-bi" aria-hidden="true">◎</span>${canRecall ? 'Target' : 'Center on Target'}</button></dd>
    </dl>
  </div>`;
}

/** Keep the open card beside its sub (screen space) and its clock ticking; close it once the fleet is home. */
function updateSubPop(vp: HTMLElement, s: GameState, now: number) {
  const pop = vp.querySelector<HTMLElement>('.sub-pop');
  if (!subPop) { pop?.remove(); return; }
  const m = s.marches.find((x) => x.id === subPop);
  if (!m || m.returnAt <= now) { subPop = null; pop?.remove(); return; }
  if (!pop) return;
  const p = subPlan(s, m, now);
  const sx = cam.x + p.x * cam.z, sy = cam.y + p.y * cam.z, w = pop.offsetWidth, h = pop.offsetHeight;
  const gap = 34 * Math.max(0.6, cam.z * 1.6);
  const below = sy - gap - h < 70; // no room above (under the top HUD): open below the sub
  // Stay clear of the quick-action rail on the right edge.
  const left = Math.min(viewW(vp) - w - 58, Math.max(8, sx - w / 2));
  const top = below ? sy + gap : sy - gap - h;
  pop.style.transform = `translate3d(${left.toFixed(0)}px, ${top.toFixed(0)}px, 0)`;
  pop.classList.toggle('below', below);
  pop.style.setProperty('--tip', `${Math.min(w - 18, Math.max(18, sx - left)).toFixed(0)}px`);
  const ph = subPhase(s, m, now), txt = clock(ph.left);
  const el = pop.querySelector('.sp-left'); if (el && el.textContent !== txt) el.textContent = txt;
  const mi = pop.querySelector('.sp-mission'); if (mi && mi.textContent !== ph.mission) {
    mi.textContent = ph.mission;
    const u = pop.querySelector('.sp-until'); if (u) u.textContent = ph.until;
    if (!recallable(m, now)) pop.querySelector('.sp-btn.recall')?.remove();
  }
}
function openSubPop(vp: HTMLElement, s: GameState, id: string, now: number) {
  const m = s.marches.find((x) => x.id === id); if (!m) return;
  subPop = id;
  vp.querySelector('.sub-pop')?.remove();
  vp.insertAdjacentHTML('beforeend', subPopHtml(s, m, now));
  updateSubPop(vp, s, now);
}

// ---------------- Drawing the darkness and the light ----------------
const toC = (v: number) => (v + FOG) * RES; // world units → darkness canvas pixels
interface Lit { x: number; y: number; r: number; a: number }

/** The depth fog over everything, with a soft-edged circle cleared where the SCAN is lit (the home glow is baked into `base`). */
/**
 * The darkness and the glow are drawn off screen at a quarter of a pixel per world unit, then painted into the
 * seabed canvas under every pin (terrain.ts). Pins outside the light are hidden anyway; one that shows sits in light.
 */
// The darkness reaches one cell past every edge of the world, so no strip of seabed ever shows unlit.
const offCanvas = () => (typeof document === 'undefined' ? ({ width: 0, height: 0, getContext: () => null } as unknown as HTMLCanvasElement) : document.createElement('canvas'));
const darkCv = offCanvas(), glowCv = offCanvas();
let glowOn = false;
function paintDark(ctx: CanvasRenderingContext2D) {
  if (!darkCv.width || !fog) return;
  const span = darkCv.width / RES, strategic = !!viewport()?.classList.contains('strategic');
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.globalAlpha = strategic ? 0.45 : 1;
  ctx.drawImage(darkCv, -FOG, -FOG, span, span);
  if (glowOn) { ctx.globalAlpha = strategic ? 0.5 : 1; ctx.globalCompositeOperation = 'screen'; ctx.drawImage(glowCv, -FOG, -FOG, span, span); }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

/**
 * "Edge of the charted trench" along all four sides, just outside the grid, at a steady 15 screen pixels. Painted
 * with the seabed: as rotated text in the world layer they split it into dozens of separate graphics layers.
 */
let edgeFont = '';
function edgeLabels(ctx: CanvasRenderingContext2D, zoom: number) {
  const size = Number(viewport()?.querySelector<HTMLElement>('.sea-world')?.dataset.size); if (!size) return;
  edgeFont ||= `600 15px ${getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() || 'sans-serif'}`;
  const z = zoom > 0 ? zoom : 1, off = 23 / z;
ctx.font = edgeFont; ctx.fillStyle = '#7fd0f5cc'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0.26em';
  const text = 'EDGE OF THE CHARTED TRENCH', ats = z < EDGE_FAR_Z ? [0.5] : [0.08, 0.29, 0.5, 0.71, 0.92];
  for (const [side, rot] of [['n', 0], ['e', Math.PI / 2], ['s', 0], ['w', -Math.PI / 2]] as const) for (const at of ats) {
    const x = side === 'n' || side === 's' ? at * size : side === 'w' ? -off : size + off;
    const y = side === 'w' || side === 'e' ? at * size : side === 'n' ? -off : size + off;
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(1 / z, 1 / z); ctx.fillText(text, 0, 0); ctx.restore();
  }
}

function drawDark(canvas: HTMLCanvasElement, lit: Lit | null) {
  const ctx = canvas.getContext('2d'); if (!ctx || !base) return;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(base, 0, 0, canvas.width, canvas.height);
  if (lit && lit.r > 1) {
    const x = toC(lit.x), y = toC(lit.y), r = lit.r * RES, g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(0,0,0,${lit.a})`); g.addColorStop(0.8, `rgba(0,0,0,${lit.a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
}

/** The light itself: a faint cool wash inside the circle and a glowing rim where it meets the dark. */
function drawGlow(canvas: HTMLCanvasElement, lit: Lit | null) {
  const ctx = canvas.getContext('2d'); if (!ctx) return;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!lit || lit.r < 1) return;
  const x = toC(lit.x), y = toC(lit.y), r = lit.r * RES, g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(160,230,255,${(0.17 * lit.a).toFixed(3)})`);
  g.addColorStop(0.7, `rgba(120,210,255,${(0.1 * lit.a).toFixed(3)})`);
  g.addColorStop(0.92, `rgba(125,220,255,${(0.45 * lit.a).toFixed(3)})`);
  g.addColorStop(1, 'rgba(125,220,255,0)');
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
}

// ---------------- Marine snow ----------------
/**
 * Specks drifting down over the whole view, painted into one small canvas each frame. As 46 separately animated
 * elements they were 46 composited layers, and every panel and pin drawn over them needed a layer of its own too:
 * on a phone that ran out of graphics memory and panels blinked out.
 */
const SNOW = Array.from({ length: 46 }, (_, i) => {
  const k = `s${i}`, dur = 16 + hash01(k, 22) * 22;
  return { x: hash01(k, 23), r: (1 + hash01(k, 21) * 2.4) / 2, a: 0.12 + hash01(k, 24) * 0.3, dur, off: hash01(k, 25) * dur };
});
/** The fall of one speck per cycle, in CSS pixels (the old keyframes: 30 across, 720 down, from 10 above the top). */
const SNOW_FALL = { dx: 30, dy: 720 };
function drawSnow(vp: HTMLElement, tSec: number) {
  const cv = vp.querySelector<HTMLCanvasElement>('canvas.sea-snow'); if (!cv) return;
  const vw = viewW(vp), vh = viewH(vp); if (!vw || !vh) return;
  // One canvas pixel per CSS pixel: the specks are soft dots a few pixels wide.
  if (cv.width !== vw || cv.height !== vh) { cv.width = vw; cv.height = vh; }
  const ctx = cv.getContext('2d'); if (!ctx) return;
  ctx.clearRect(0, 0, vw, vh);
  // The dark band under the HUD at the top of the map (it was a screen-wide element and a layer of its own).
  const fade = ctx.createLinearGradient(0, 0, 0, 132);
  fade.addColorStop(0, '#04101ff5'); fade.addColorStop(76 / 132, '#04101ff0'); fade.addColorStop(96 / 132, '#04101f99'); fade.addColorStop(1, '#04101f00');
  ctx.fillStyle = fade; ctx.fillRect(0, 0, vw, 132);
  const still = reducedMotion();
  for (const f of SNOW) {
    const p = still ? f.off / f.dur : ((tSec + f.off) % f.dur) / f.dur;
    const x = f.x * vw + p * SNOW_FALL.dx, y = -10 + p * SNOW_FALL.dy;
    if (y > vh + 4) continue;
    ctx.globalAlpha = f.a * 0.6; ctx.fillStyle = '#9fd8ff';
    ctx.beginPath(); ctx.arc(x, y, f.r + 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = f.a; ctx.fillStyle = '#cfe9ff';
    ctx.beginPath(); ctx.arc(x, y, f.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---------------- On-map encounters: battles fought where the target is ----------------
/**
 * Fleets fighting right now (march id → encounter). Each sub holds at its stand-off point while its battle plays;
 * a contest keeps its rival on the berth for the whole fight, even once the squad has turned for home.
 */
interface Enc { march: string; hold?: { x: number; y: number }; node?: string; rival?: PocketOccupant | null }
const encs = new Map<string, Enc>();
export const encounterActive = () => encs.size > 0;
const encFor = (marchId: string) => encs.get(marchId);
const encOnNode = (nodeId: string) => { for (const e of encs.values()) if (e.node === nodeId) return e; return undefined; };

/** What the app hears when a battle on the map has finished playing (the outcome itself was settled long before). */
export interface MapBattleHooks { done: (r: CombatReport) => void }
const HP_PER_SUB = 100;
/** Effects are only spawned for battles within this many screen pixels of the view (the rest just keep their clock). */
const ENC_CULL_PX = 260;
const squadTotal = (q: Partial<Record<string, number>>) => Object.values(q).reduce<number>((a, n) => a + (n ?? 0), 0);
/**
 * A hunt (or a rally on a monster, or a Strata Pocket contest) plays out where it happens on the Trench Map. Nothing
 * takes over the screen: the camera stays where the player put it, no panel or card covers the map, and the player can
 * pan away, open menus, send other fleets or leave the map. Several battles can play at once.
 *
 * The outcome is not decided here: the game settled it when the fleet arrived (the same combat engine as ever, on the
 * server for online players), and this only shows the battle report: small health bars over both sides, every round
 * as a torpedo volley and the target's answer with damage numbers, hero skills over the fleet, the squadron's ability
 * effect (Art Batch 24), then the target's defeat and its rewards floating over the spot. Effects are drawn only
 * near the view and use a handful of pooled-size elements; a battle far off screen just runs its clock.
 */
export function mapEncounter(s: GameState, m: March, r: CombatReport, hooks: MapBattleHooks): boolean {
  if (encs.has(m.id) || !cam.ready) return false;
  const home = tilePos(homeTile(s.world)), pocket = m.target.type === 'node';
  const def = pocket ? undefined : leveledMonster(m.target.id, m.lv);
  if (!pocket && !def) return false;
  const b = r.battle, rounds = b.rounds;
  let mon = marchTarget(s, m, home), sub = standOff(m, home, mon), hold: { x: number; y: number } | undefined;
  if (pocket) {
    // The rival's submarine sits on the berth; the challenger stops further out along the same line.
    const p = mon, be = pocketBerth(p, home, pocketWidth(m.target.id)), dx = be.x - p.x, dy = be.y - p.y, len = Math.hypot(dx, dy) || 1;
    mon = be; hold = { x: be.x + (dx / len) * 150, y: be.y + (dy / len) * 110 }; sub = hold;
  }
  const mw = def ? monsterWidth(def) : 92;
  // Bigger, stronger monsters get bigger blasts.
  const heft = def ? Math.min(1.8, 0.85 + def.level * 0.04 + (mw > 160 ? 0.3 : 0)) : 1;
  encs.set(m.id, { march: m.id, hold, node: pocket ? m.target.id : undefined, rival: pocket ? rivalAt(s, m) : undefined });
  if (m.spawn && !pocket) engaged.add(m.spawn);
  const foeName = pocket ? (r.scene?.name ?? 'Rival squad') : def!.name;
  const youStart = squadTotal(b.attackerStart) * HP_PER_SUB, foeStart = squadTotal(b.defenderStart) * HP_PER_SUB;
  let youHp = youStart, foeHp = foeStart;
  // One layer per battle, over the map but under every panel and menu, and never taking a tap.
  const layer = document.createElement('div');
  layer.className = 'se-enc'; layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = `<div class="mb-hp foe"><i><u></u><s></s></i><em>${pocket ? '' : `Lv ${def!.level} `}${esc(foeName)}</em></div>
    <div class="mb-hp you"><i><u></u><s></s></i></div><div class="mb-calls"></div>`;
  const hpFoe = layer.querySelector<HTMLElement>('.mb-hp.foe')!, hpYou = layer.querySelector<HTMLElement>('.mb-hp.you')!, calls = layer.querySelector<HTMLElement>('.mb-calls')!;
  const bars = () => {
    for (const [el, hp, max] of [[hpYou, youHp, youStart], [hpFoe, foeHp, foeStart]] as const) {
      const k = Math.max(0, Math.min(1, hp / Math.max(1, max)));
      el.querySelector<HTMLElement>('u')!.style.width = `${(k * 100).toFixed(1)}%`;
      const trail = el.querySelector<HTMLElement>('s')!; window.setTimeout(() => { trail.style.width = `${(k * 100).toFixed(1)}%`; }, 350);
    }
  };
  bars();
  const monEl = () => (pocket ? viewport()?.querySelector<HTMLElement>(`.sea-crew[data-v="node:${CSS.escape(m.target.id)}"] .crew-sub`) : viewport()?.querySelector<HTMLElement>(`.sea-obj.monster[data-v="monster:${def!.id}:${m.spawn}"]`)) ?? null;
  const subEl = () => viewport()?.querySelector<HTMLElement>(`.sea-sub[data-march="${CSS.escape(m.id)}"]`);
  // The layer lives in the map viewport (over the seabed and pins, under the map's own buttons), in its pixels.
  let rc: { w: number; h: number } | null = null;
  const scr = (p: { x: number; y: number }) => (rc ? { x: cam.x + p.x * cam.z, y: cam.y + p.y * cam.z } : { x: -9999, y: -9999 });
  /** Is the battle near enough the view to draw? */
  const near = () => {
    if (!rc) return false;
    const a = scr(sub), c = scr(mon), pad = ENC_CULL_PX + mw * cam.z;
    const x0 = Math.min(a.x, c.x) - pad, x1 = Math.max(a.x, c.x) + pad, y0 = Math.min(a.y, c.y) - pad, y1 = Math.max(a.y, c.y) + pad;
    return x1 > 0 && x0 < rc.w && y1 > 0 && y0 < rc.h;
  };
  const sc = () => Math.max(0.45, Math.min(1.2, cam.z));
  interface Fx { t0: number; dur: number; step: (k: number) => void; end?: () => void }
  let fx: Fx[] = [], raf = 0, over = false, clock = 0, last = performance.now(), shown = true, cued = false;
  const events: { at: number; run: () => void }[] = [];
  const at = (ms: number, fn: () => void) => events.push({ at: ms, run: fn });
  const later = (ms: number, fn: () => void) => at(clock + ms, fn);
  const anim = (dur: number, step: (k: number) => void, end?: () => void) => fx.push({ t0: clock, dur, step, end });
  /** Effects are only made near the view; far away a battle runs silently, and its health bars still track. */
  const live = () => shown && near();
  const MAX_FX = 40;
  const put = (cls: string, html = '') => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; layer.appendChild(e); return e; };
  const place = (e: HTMLElement, p: { x: number; y: number }, rot = 0, k = 1) => { e.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${rot.toFixed(1)}deg) scale(${k.toFixed(3)})`; };
  const jitter = (p: { x: number; y: number }, rr: number) => ({ x: p.x + (Math.random() - 0.5) * rr, y: p.y + (Math.random() - 0.5) * rr * 0.6 });
  function splash(w: { x: number; y: number }, cls: string, big = 1) {
    if (!live() || fx.length > MAX_FX) return;
    for (const [d, k0] of [[0, 1], [90, 0.7]] as const) later(d, () => { const e = put(`se-splash ${cls}`); anim(560, (k) => { place(e, scr(w), 0, (0.3 + k * 1.5) * k0 * big * sc()); e.style.opacity = `${1 - k}`; }, () => e.remove()); });
    const f = put(`se-flash ${cls}`); anim(260, (k) => { place(f, scr(w), 0, (0.6 + k) * big * sc()); f.style.opacity = `${1 - k}`; }, () => f.remove());
    // a ring of pressure and a few rising bubbles
    const ring = put('se-shock'); anim(520, (k) => { place(ring, scr(w), 0, (0.2 + k * 1.8) * big * sc()); ring.style.opacity = `${(1 - k) * 0.7}`; }, () => ring.remove());
    for (let i = 0; i < 3; i++) { const bub = put('se-bub'), dx = (Math.random() - 0.5) * 40; anim(900 + i * 120, (k) => { const p = scr(w); place(bub, { x: p.x + dx * k, y: p.y - k * 60 * sc() }, 0, sc()); bub.style.opacity = `${(1 - k) * 0.8}`; }, () => bub.remove()); }
  }
  function number(w: { x: number; y: number }, v: number, cls: string) {
    if (!live()) return;
    const e = put(`se-dmg ${cls}`, `-${fmtNum(Math.max(1, Math.round(v)))}`), dx = (Math.random() - 0.5) * 30;
    anim(1000, (k) => { const p = scr(w); place(e, { x: p.x + dx * k, y: p.y - 18 - k * 46 }, 0, (k < 0.15 ? 0.6 + k * 4 : 1.2 - k * 0.2) * Math.max(0.7, sc())); e.style.opacity = `${k < 0.7 ? 1 : (1 - k) / 0.3}`; }, () => e.remove());
  }
  function hitFlash(el: HTMLElement | null | undefined) { if (!el) return; el.classList.remove('se-hit'); void el.offsetWidth; el.classList.add('se-hit'); }
  function torpedo(a: { x: number; y: number }, bb: { x: number; y: number }, cls: string, dur: number, arc: number, onHit: () => void) {
    if (!live()) { later(dur, onHit); return; }
    const head = put(`se-torp ${cls}`, '<i></i>'), trail: HTMLElement[] = Array.from({ length: 5 }, () => put(`se-trail ${cls}`));
    const pts: { x: number; y: number }[] = [];
    anim(dur, (k) => {
      const e = k * k * (3 - 2 * k) * 0.35 + k * 0.65, w = { x: a.x + (bb.x - a.x) * e, y: a.y + (bb.y - a.y) * e - Math.sin(e * Math.PI) * arc };
      const p = scr(w), q = pts[pts.length - 1] ?? p;
      place(head, p, (Math.atan2(p.y - q.y, p.x - q.x) * 180) / Math.PI, sc());
      pts.push(p); if (pts.length > 10) pts.shift();
      trail.forEach((t, i) => { const tp = pts[Math.max(0, pts.length - 1 - (i + 1) * 2)] ?? p; place(t, tp, 0, (1 - i / 6) * sc()); t.style.opacity = `${(1 - i / 5) * 0.8}`; });
    }, () => { head.remove(); trail.forEach((t) => t.remove()); onHit(); });
  }
  const muzzle = (w: { x: number; y: number }) => { if (!live()) return; const e = put('se-muzzle'); anim(220, (k) => { place(e, scr(w), 0, (0.5 + k) * sc()); e.style.opacity = `${1 - k}`; }, () => e.remove()); };
  /** A short call-out over the fleet (hero skills, squadron abilities). */
  function callout(text: string, cls = '') {
    if (!live() || cam.z < 0.42) return; // zoomed far out, call-outs would only clutter the map
    const e = document.createElement('div'); e.className = `mb-call ${cls}`; e.textContent = text; calls.appendChild(e);
    while (calls.children.length > 2) calls.firstElementChild!.remove();
    later(2000, () => { e.classList.add('out'); later(400, () => e.remove()); });
  }
  const abilityShown = new Set<SubAbilityId>();
  function ability(id: SubAbilityId) {
    const a = Object.values(SUB_ABILITY).find((x) => x.id === id); if (!a) return;
    if (!abilityShown.has(id)) { abilityShown.add(id); callout(`◈ ${a.name}${a.damagePct ? ` +${a.damagePct}%` : a.exposePct ? ` −${a.exposePct}% defence` : a.shieldPct ? ` ${a.shieldPct}% shield` : ''}`, 'ab'); }
    if (!live()) return;
    const onFoe = id === 'salvo' || id === 'flare', w = onFoe ? mon : sub;
    const e = put(`mb-fx fx-${id}`); e.style.backgroundImage = `url("${sprite(`fx/${id}.webp`)}")`;
    anim(id === 'beacon' ? 1100 : 820, (k) => { const size = (onFoe ? mw * 1.6 : 150) * sc(); e.style.width = e.style.height = `${size.toFixed(0)}px`; place(e, scr(w)); e.style.backgroundPosition = `${(Math.min(7, Math.floor(k * 8)) / 7) * 100}% 0`; }, () => e.remove());
  }
  // ---- The rounds ----
  const nose = (k: number) => ({ x: sub.x + (mon.x - sub.x) * k, y: sub.y + (mon.y - sub.y) * k });
  const hide = () => jitter({ x: mon.x - (mon.x - sub.x) * (mw * 0.18) / Math.max(1, Math.hypot(mon.x - sub.x, mon.y - sub.y)), y: mon.y }, mw * 0.4);
  const START = 500, ROUND = 1150;
  at(START - 120, () => { if (!live()) return; const e = put('se-ping'); anim(900, (k) => { place(e, scr(sub), 0, (0.2 + k * 2.6) * sc()); e.style.opacity = `${(1 - k) * 0.8}`; }, () => e.remove()); });
  rounds.forEach((rd, idx) => {
    const t = START + idx * ROUND, n = idx + 1, out = squadTotal(rd.defenderLosses) * HP_PER_SUB, inn = squadTotal(rd.attackerLosses) * HP_PER_SUB;
    const lastRound = n === rounds.length;
    for (const u of (b.subFx ?? []).filter((x) => x.round === n)) at(t - 60, () => ability(u.id));
    for (const u of (b.bursts ?? []).filter((x) => x.round === n)) at(t, () => callout(`✦ ${heroShort(u.hero)} · ${u.skill} +${u.pct}%`));
    const shots = 3;
    for (let k = 0; k < shots; k++) at(t + k * 150, () => {
      muzzle(nose(0.06)); const tg = hide(), heavy = lastRound && r.won && k === shots - 1;
      torpedo(nose(0.06), tg, heavy ? 'you heavy' : 'you', 420, 18 + k * 9, () => {
        splash(tg, heavy ? 'you big' : 'you', heavy ? heft * 1.3 : heft); foeHp = Math.max(0, foeHp - out / shots); bars();
        if (out > 0) number(tg, out / shots, heavy ? 'crit' : 'out'); hitFlash(monEl());
      });
    });
    // The answer: the monster lunges and strikes back (a rival squad fires back).
    if (inn > 0 || !lastRound || !r.won) at(t + 560, () => {
      const el = live() ? monEl() : null;
      if (el && !pocket) { el.style.setProperty('--lx', `${(sub.x - mon.x) > 0 ? 1 : -1}`); el.classList.remove('se-lunge'); void el.offsetWidth; el.classList.add('se-lunge'); }
      const kind = pocket ? 'foe rival' : 'foe';
      for (const [d, arc] of [[140, 26], [290, 12]] as const) later(d, () => {
        const from = jitter(nose(0.82), 8), to = jitter(sub, 14);
        torpedo(from, to, kind, 380, arc, () => { splash(to, 'foe'); youHp = Math.max(0, youHp - inn / 2); bars(); if (inn > 0) number(to, inn / 2, 'in'); hitFlash(subEl()); });
      });
    });
  });
  at(START + rounds.length * ROUND + 300, () => finale());
  function finale() {
    youHp = Math.round(squadTotal(rounds[rounds.length - 1]?.attackerLeft ?? b.attackerStart) * HP_PER_SUB);
    foeHp = Math.round(squadTotal(rounds[rounds.length - 1]?.defenderLeft ?? b.defenderStart) * HP_PER_SUB); bars();
    if (r.won) {
      monEl()?.classList.add('mb-down');
      splash(mon, 'you big', heft * 1.5); later(160, () => splash(jitter(mon, mw * 0.3), 'you big', heft));
    }
    // The rewards rise over the spot for a moment (the report keeps them).
    if (r.won && r.loot.length && live()) {
      const e = put('mb-loot-float', grantChips(r.loot.slice(0, 4)));
      anim(3200, (k) => { const p = scr(mon); place(e, { x: p.x, y: p.y - (mw * 0.6 + 20 + k * 26) * Math.max(0.6, cam.z) }); e.style.opacity = `${k < 0.1 ? k * 10 : k > 0.8 ? (1 - k) / 0.2 : 1}`; }, () => e.remove());
    }
    const verdict = put(`mb-verdict ${r.won ? 'win' : 'lose'}`, `<b>${r.won ? (pocket ? 'Pocket won' : 'Slain') : pocket ? 'Retreating' : 'Breaking off'}</b>`);
    anim(2200, (k) => { const p = scr(mon); place(verdict, { x: p.x, y: p.y - mw * 0.45 * Math.max(0.6, cam.z) }, 0, 0.9 + Math.min(0.2, k)); verdict.style.opacity = `${k > 0.75 ? (1 - k) / 0.25 : 1}`; }, () => verdict.remove());
    later(3300, () => close());
  }
  function close() {
    if (over) return;
    over = true; cancelAnimationFrame(raf); fx = []; events.length = 0;
    layer.remove(); encs.delete(m.id);
    monEl()?.classList.remove('se-lunge', 'se-hit');
    if (m.spawn && !pocket) engaged.delete(m.spawn);
    hooks.done(r);
  }
  const loop = (now: number) => {
    if (over) return;
    const vp = viewport();
    // Off the map (another tab, a menu over it): the battle keeps its clock and finishes in the background.
    shown = !!vp && !document.hidden;
    rc = vp ? { w: viewW(vp), h: viewH(vp) } : null;
    // A full re-render of the map, or a return to it, gives a new viewport: the layer moves into it.
    if (vp && layer.parentElement !== vp) vp.appendChild(layer);
    layer.style.display = shown ? '' : 'none';
    // Its opening sounds only when the player can see it.
    if (!cued) { cued = true; if (shown && near()) playBattleCue(); }
    const dt = Math.min(64, now - last); last = now; clock += dt;
    events.sort((x, y) => x.at - y.at);
    while (events.length && events[0].at <= clock) events.shift()!.run();
    const running = fx; fx = [];
    for (const f of running) { const k = Math.min(1, (clock - f.t0) / f.dur); f.step(k); if (k >= 1) f.end?.(); else fx.push(f); }
    // The health bars ride over both sides (hidden when the battle is out of sight).
    const on = shown && near();
    hpFoe.hidden = hpYou.hidden = calls.hidden = !on;
    if (on) {
      const z = Math.max(0.6, cam.z), pf = scr(mon), py = scr(sub);
      place(hpFoe, { x: pf.x, y: pf.y - (mw * 0.55 + 14) * z }, 0, Math.min(1, z));
      place(hpYou, { x: py.x, y: py.y + 34 * z }, 0, Math.min(1, z));
      // Call-outs stand beside the fleet, on the side away from the target, so they never cover the fight itself.
      const away = pf.x >= py.x ? -1 : 1;
      calls.style.transform = `translate3d(${(py.x + away * 46 * z).toFixed(1)}px, ${(py.y + 18 * z).toFixed(1)}px, 0) translate(${away < 0 ? '-100%' : '0'}, -100%) scale(${Math.min(1, Math.max(0.75, z)).toFixed(2)})`;
      calls.style.alignItems = away < 0 ? 'flex-end' : 'flex-start';
    }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return true;
}
const grantChips = (gs: Grant[]) => `<div class="chips">${gs.map((g) => `<span>${esc(grantText(g))}</span>`).join('')}</div>`;
/** The battle scene for this monster has closed: it can leave the map now. */
export function releaseEngaged(spawnId?: string) { if (spawnId) engaged.delete(spawnId); else engaged.clear(); }

// ---------------- Strata Pocket occupants: berth, ring, tether, nameplate ----------------
interface Crew { side: 'you' | 'ally' | 'rival'; html: string; tether: MapLine | null }
/**
 * Live cargo line: lifted so far / hold, and the yield per hour. Written into the markup as it stands, so a plate never
 * shows up without it; the animation loop then updates the text in place (the element itself stays).
 */
const cargoSpan = (from: number, perMs: number, total: number, now: number) => `<em class="crew-cargo" data-a="${from}" data-r="${perMs}" data-t="${total}">${dredgeLine(from, perMs, total, now)}</em>`;
function cargoText(el: HTMLElement, now: number) {
  const txt = dredgeLine(Number(el.dataset.a), Number(el.dataset.r), Number(el.dataset.t), now);
  if (el.textContent !== txt) el.textContent = txt;
}
/** The rival squad your contest march fought on arrival at its pocket. */
function rivalAt(s: GameState, m: March): PocketOccupant | null {
  const n = s.gather.nodes.find((x) => x.id === m.target.id);
  return n ? occupantAt(s, n, m.arriveAt - 1, true, true) : null;
}
/** The squad anchored on pocket `n`: yours (blue ring), a Covenant ally's (green) or a rival's (red). */
function pocketCrew(s: GameState, n: ResourceNode, p: { x: number; y: number }, home: { x: number; y: number }): Crew | null {
  // While a contest plays on the map, the rival stays on the berth (even if the battle already drove them off).
  const en = encOnNode(n.id);
  if (en) return en.rival ? crewHtml(s, n, p, home, null, en.rival, true) : null;
  const mine = nodeAnchor(s, n), occ = mine ? null : occupantAt(s, n);
  if (!mine && !occ) return null;
  return crewHtml(s, n, p, home, mine ?? null, occ);
}
/**
 * A squad at work on a pocket. Its submarine is docked inside (out of sight), so the pocket itself shows it: a pulsing
 * ring round the formation in the squad's colour and the status plate above it, with your own squad's time left.
 * Only while a contest plays on the map does the rival's submarine sit visibly on the berth, for the fight.
 */
function crewHtml(s: GameState, n: ResourceNode, p: { x: number; y: number }, home: { x: number; y: number }, mine: March | null, occ: PocketOccupant | null, berthed = false): Crew {
  const side: Crew['side'] = mine ? 'you' : occ!.side;
  const w = 74 + n.level * 4, b = berthed ? pocketBerth(p, home, w) : p;
  const tag = mine ? (s.covenant?.id ? s.covenant.tag : '') : occ!.tag;
  const name = mine ? s.commander : occ!.name;
  const cargo = mine ? cargoSpan(mine.arriveAt, (mine.gather?.amount ?? 0) / Math.max(1, (mine.holdUntil ?? mine.arriveAt) - mine.arriveAt), mine.gather?.amount ?? 0, s.now)
    : cargoSpan(occ!.from, occ!.rate / 1000, Math.min(n.amount, Math.floor(squadCargo(occ!.squad))), s.now);
  const eta = mine?.holdUntil ? `<em class="crew-eta" data-u="${mine.holdUntil}">${etaText(mine.holdUntil, s.now)}</em>` : '';
  const face = p.x >= b.x ? '' : ' flip';
  const sub = berthed ? `<img class="crew-sub${face}" src="${sprite(SUBS.recon.key)}" alt="" draggable="false">` : '';
  // The status plate floats just above the formation, centred on the pocket (the pocket's own name tag sits below it).
  const plate = `left:${(p.x - b.x).toFixed(1)}px;top:${(p.y - w * 0.78 - 6 - b.y).toFixed(1)}px`;
  return {
    side,
    tether: berthed ? { x1: p.x, y1: p.y, x2: b.x, y2: b.y, k: side === 'you' ? 'crew-you' : side === 'ally' ? 'crew-ally' : 'crew-rival' } : null,
    html: `<div class="sea-crew s-${side}${berthed ? ' berthed' : ' docked-in'}${accordClass(s, tag)}" data-v="node:${esc(n.id)}" style="left:${b.x.toFixed(1)}px;top:${b.y.toFixed(1)}px;z-index:${Math.round(p.y) + (berthed ? 1 : -1)};--rw:${(w * 1.18).toFixed(0)}px"><i class="crew-ring" aria-hidden="true"></i>${sub}
      <span class="crew-plate" style="${plate}"><b>${mine ? '' : '<i class="npc-tag">NPC</i>'}${tag ? `[${esc(tag)}] ` : ''}${esc(name)}</b>${cargo}${eta}${tag ? accordChip(s, tag) : ''}</span></div>`,
  };
}
/** Time left on a dredge, for the pocket's plate. */
const etaText = (until: number, now: number) => `⏱ ${clock(Math.max(0, (until - now) / 1000))} left`;

// ---------------- Animation loop ----------------
// Game time advances in 250 ms ticks; subs are drawn every frame between them.
let syncNow = 0, syncWall = 0, frame = 0, lastKey = '', contactCheckAt = 0, cargoAt = 0, declutterAt = 0, radarAt = 0, snowAt = 0, bgAt = 0, pulseAt = 0;
let getState: (() => GameState) | null = null;
let getScale: () => number = () => 1;

function animate(tNow: number) {
  const vp = viewport();
  if (!vp || !getState) { frame = 0; return; }
  const s = getState();
  const now = syncNow + Math.min(2000, performance.now() - syncWall) * getScale();

  for (const el of vp.querySelectorAll<HTMLElement>('.sea-sub')) {
    const m = s.marches.find((x) => x.id === el.dataset.march); if (!m) continue;
    const p = subPlan(s, m, now);
    // Read before the hull is swapped below: that resets the element's classes.
    const wasDocked = el.classList.contains('docked'), surfacing = wasDocked && !p.hidden;
    if (el.dataset.kind !== p.sub) { el.dataset.kind = p.sub; el.className = `sea-sub ${p.sub}${wasDocked ? ' docked' : ''}`; el.querySelector('img')!.src = sprite(SUBS[p.sub].key); }
    // Turning for home mirrors the hull: the heading carries straight over, so only a real change of course swings.
    const mirrored = el.classList.contains('left') !== p.left;
    // Lifting anchor (surfacing): it reappears at the pocket already pointed at home (no swing from its docked heading).
    if (el.classList.contains('still') && !surfacing) el.classList.remove('still'); // from here on its changes animate
    el.classList.toggle('flip', p.flip);
    el.classList.toggle('left', p.left);
    el.classList.toggle('anchored', p.anchored);
    if (wasDocked !== !!p.hidden) {
      el.classList.toggle('docked', !!p.hidden);
      const line = mapLines.find((l) => l.m === m.id);
      if (line) { line.gone = !!p.hidden; if (surfacing && line.k === 'out') line.k = 'back'; marksKey = ''; refreshSeabedMarks(); } // the same water, sailed home now
    }
    el.classList.toggle('sel', el.dataset.march === subPop);
    const tf = subTransform(p, easedRot(m.id, p.rot, mirrored || surfacing));
    if (subTf.get(el) !== tf) { subTf.set(el, tf); el.style.transform = tf; } // a docked sub is left alone
  }
  // Hostile submarines close in on their target.
  const foeEls = vp.querySelectorAll<HTMLElement>('.sea-sub.foe');
  if (foeEls.length) {
    const live = threats({ ...s, now } as GameState);
    for (const el of foeEls) {
      const t = live.find((x) => x.id === el.dataset.foe), pth = t && threatPath(t, now);
      if (!pth) { el.remove(); continue; }
      el.style.transform = subTransform(fromCoord(pth.pos.X, pth.pos.Y), 0);
      el.classList.toggle('near', foeNear(pth));
    }
  }
  // Tether Support escorts glide in and then hold station.
  const allyEls = vp.querySelectorAll<HTMLElement>('.sea-sub.ally');
  if (allyEls.length) {
    const st = { ...s, now } as GameState, list = garrisonsSent(st);
    for (const el of allyEls) {
      const g = list.find((x) => `${x.for}:${x.sentAt}` === el.dataset.ally), pth = g && tetherPath(st, g, now);
      if (!pth) { el.remove(); continue; }
      el.style.transform = subTransform(fromCoord(pth.pos.X, pth.pos.Y), 0);
      el.classList.toggle('held', pth.k >= 1);
    }
  }
  updateSubPop(vp, s, now);
  if (tNow >= declutterAt) { declutterAt = tNow + 200; declutter(vp); }
  if (tNow >= cargoAt) { cargoAt = tNow + 400; document.querySelectorAll<HTMLElement>('.crew-cargo').forEach((el) => cargoText(el, now)); document.querySelectorAll<HTMLElement>('.crew-eta').forEach((el) => { const u = Number(el.dataset.u), t = etaText(u, now); if (el.textContent !== t) el.textContent = t; if (now >= u) el.closest('.sea-crew')?.classList.add('done'); }); } // a finished squad's ring fades as its sub surfaces // the map and the pocket card

  const pnow = performance.now();
  stepTween(vp, pnow);
  if (beam.on && pnow >= beam.until) setBeam(false); // the Scan window is over
  updateCharge(vp);
  updateSonar(vp, pnow);
  if (pnow >= contactCheckAt) { // a contact's timer ran out: it drops back into the dark and off the list
    contactCheckAt = pnow + 5000;
    const n = radar.hits.length; objs.forEach(syncObj); refreshHits();
    if (radar.hits.length !== n) syncRadar(vp);
  }
  // The sweep and the specks move slowly: 20 and 24 updates a second look the same and cost half as much.
  if (tNow - radarAt >= 50) { radarAt = tNow; drawRadar(vp, tNow / 1000); }
  if (tNow - snowAt >= 41) { snowAt = tNow; drawSnow(vp, tNow / 1000); }
  if (foundKey.startsWith('node:') && performance.now() - foundAt < FOUND_PULSE_MS + 200 && tNow - pulseAt >= 60) { pulseAt = tNow; redrawSeabedPins(); }
  // The caustics drift about 5 pixels a second, so 12 steps a second (under half a pixel each) look continuous; the
  // camera's moves compose the seabed in their own frame. Not at all under reduced motion.
  // While a finger is on the map (or it glides) only the camera moves: the drifting light and the map's CSS animations
  // (.seamap.moving) hold still, so a drag gets the whole frame.
  const busy = seaMapBusy();
  vp.classList.toggle('moving', busy);
  if (!busy) fxClock += Math.min(0.1, (tNow - (fxWall || tNow)) / 1000);
  fxWall = tNow;
  if (tNow - bgAt >= 83 && !reducedMotion() && !busy) { bgAt = tNow; composeSeabed(vp, fxClock); }

  const lit: Lit | null = beam.on ? { x: beam.x, y: beam.y, r: scanRadius(pnow), a: scanAlpha(pnow) } : null;
  const zone = vp.querySelector<HTMLElement>('.sea-scan-zone');
  if (zone && lit) { zone.style.transform = `translate(-50%, -50%) scale(${(lit.r / SCAN_RADIUS).toFixed(3)})`; zone.style.opacity = lit.a.toFixed(2); }
  if (baseDirty) { buildBase(); lastKey = ''; }

  const key = lit ? `${lit.x.toFixed(0)},${lit.y.toFixed(0)},${lit.r.toFixed(0)},${lit.a.toFixed(2)}` : 'off';
  if (fog && key !== lastKey) {
    lastKey = key;
    const px = Math.round((fog.n + 2) * FOG * RES);
    for (const c of [darkCv, glowCv]) if (c.width !== px) { c.width = px; c.height = px; }
    drawDark(darkCv, lit);
    glowOn = !!lit;
    if (glowOn) drawGlow(glowCv, lit);
    redrawSeabed();
    // Show what the lit circle holds right now; everything else drops back into the dark.
    for (const o of objs) lightObj(o, !!lit && lit.a > 0.3 && inCircle(lit.x, lit.y, o.x, o.y, lit.r));
  }
  frame = requestAnimationFrame(animate);
}

/** Called every game tick between full renders. */
export function refreshSeaMap(s: GameState) { syncNow = s.now; syncWall = performance.now(); }


// ---------------- The Dead Zone's markings (drawn once per world, over the painted seabed) ----------------
/**
 * The seabed itself is the painted terrain (ui/terrain.ts). All that is drawn here is what belongs to the game
 * rather than the landscape: the Dead Zone round The Sunken Citadel, with its survey lanes, landing pads on the two
 * staging rows, the perimeter, and the hatched core ring where teleports are blocked. The fills are translucent,
 * so the sand shows through.
 */
let deadZoneCache: { key: number; svg: string } | null = null;
function deadZone(size: number): string {
  if (deadZoneCache?.key === size) return deadZoneCache.svg;
  const f = (v: number) => v.toFixed(0);
  const C = CENTER;
  const dz: string[] = [`<circle cx="${C}" cy="${C}" r="${R_DEAD + 60}" fill="url(#dzEdge)"/><circle cx="${C}" cy="${C}" r="${R_DEAD}" fill="url(#dzFloor)"/>`];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    dz.push(`<line x1="${f(C + ca * (R_CITADEL_CORE + 14))}" y1="${f(C + sa * (R_CITADEL_CORE + 14))}" x2="${f(C + ca * (R_DEAD - 14))}" y2="${f(C + sa * (R_DEAD - 14))}" class="dz-spoke"/>`);
    for (const [r, off] of [[R_CITADEL_CORE + 75 * MAP_SCALE, 0.5], [R_DEAD - 75 * MAP_SCALE, 0]] as const) {
      const b = ((i + off) / 24) * Math.PI * 2;
      dz.push(`<ellipse cx="${f(C + Math.cos(b) * r)}" cy="${f(C + Math.sin(b) * r)}" rx="34" ry="14" class="dz-pad"/>`);
    }
  }
  dz.push(`<circle cx="${C}" cy="${C}" r="${R_CITADEL_CORE + 75 * MAP_SCALE}" class="dz-lane"/><circle cx="${C}" cy="${C}" r="${R_DEAD - 75 * MAP_SCALE}" class="dz-lane"/><circle cx="${C}" cy="${C}" r="${R_DEAD}" class="dz-rim"/>`);
  dz.push(`<circle cx="${C}" cy="${C}" r="${R_CITADEL_CORE}" fill="url(#dzCore)"/><circle cx="${C}" cy="${C}" r="${R_CITADEL_CORE}" fill="url(#dzHatch)"/>`);
  // Power conduits run from the Citadel's platform out to the core ring.
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    dz.push(`<line x1="${f(C + ca * 150)}" y1="${f(C + sa * 110)}" x2="${f(C + ca * (R_CITADEL_CORE - 6))}" y2="${f(C + sa * (R_CITADEL_CORE - 6))}" class="dz-conduit c${i % 2}"/><circle cx="${f(C + ca * (R_CITADEL_CORE - 6))}" cy="${f(C + sa * (R_CITADEL_CORE - 6))}" r="9" class="dz-node c${i % 2}"/>`);
  }
  dz.push(`<circle cx="${C}" cy="${C}" r="${R_CITADEL_CORE}" class="dz-core-rim"/>`);
  const defs = `<defs>
    <radialGradient id="dzFloor"><stop offset="0" stop-color="#0d2238" stop-opacity=".5"/><stop offset=".62" stop-color="#10304a" stop-opacity=".32"/><stop offset="1" stop-color="#123a55" stop-opacity=".2"/></radialGradient>
    <radialGradient id="dzEdge"><stop offset="${(R_DEAD / (R_DEAD + 60)).toFixed(3)}" stop-color="#123a55" stop-opacity=".2"/><stop offset="1" stop-color="#123a55" stop-opacity="0"/></radialGradient>
    <radialGradient id="dzCore"><stop offset="0" stop-color="#2e1065" stop-opacity=".75"/><stop offset=".7" stop-color="#3b1a7a" stop-opacity=".42"/><stop offset="1" stop-color="#4c1d95" stop-opacity=".3"/></radialGradient>
    <pattern id="dzHatch" width="30" height="30" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="30" fill="#a78bfa" opacity=".13"/></pattern>
  </defs>`;
  deadZoneCache = { key: size, svg: defs + dz.join('') };
  return deadZoneCache.svg;
}

/** The Dead Zone's markings as a picture for the seabed canvas (ui/terrain.ts), at about 1.3 pixels per world unit. */
const DZ_CSS = `.dz-spoke{stroke:#7dd3fc;stroke-opacity:.07;stroke-width:2}.dz-lane{fill:none;stroke:#7dd3fc;stroke-opacity:.18;stroke-width:2;stroke-dasharray:4 12}
.dz-pad{fill:#0a1c30;fill-opacity:.7;stroke:#38bdf8;stroke-opacity:.3;stroke-width:1.5}.dz-rim{fill:none;stroke:#67e8f9;stroke-opacity:.45;stroke-width:6}
.dz-core-rim{fill:none;stroke:#a78bfa;stroke-opacity:.7;stroke-width:5}.dz-conduit{stroke-width:5;stroke-linecap:round;stroke-opacity:.6}.dz-conduit.c0{stroke:#22d3ee}.dz-conduit.c1{stroke:#a78bfa}
.dz-node.c0{fill:#a5f3fc}.dz-node.c1{fill:#ddd6fe}`;
export function deadZoneSvg(size: number): { svg: string; x: number; y: number; w: number } {
  const r = R_DEAD + 70, x = CENTER - r, w = 2 * r;
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${x} ${w} ${w}" width="1600" height="1600"><style>${DZ_CSS}</style>${deadZone(size)}</svg>`, x, y: x, w };
}
function placeDeadZone(size: number) {
  const d = deadZoneSvg(size);
  setSeabedOverlay(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(d.svg)}`, d.x, d.y, d.w, d.w);
}

// ---------------- HTML ----------------
export interface SeaMapOpts { selectedTile: string | null; homeColor: string; ownerColor: (owner: string) => string | undefined; ownerTag: (owner: string) => string; intelAlerts?: number; /** Relocation preview mode (Exact Teleport). */ relocating?: boolean;
  /** An officer is placing a Covenant structure: the footprint follows its rules, and shows a ghost of it. */ place?: 'bastion' | 'pylon' | 'lure' | null;
  /** An Abyssal Pressure Storm is overhead: a darker tint and sonar static over the map (under the controls). */ storm?: boolean;
  /** Selection-only render: the world layer comes back holding just the selection (the picked target's stub and the spot marker), for a caller that keeps the mounted world and only needs what is round it. */ soft?: boolean }
/** Relocation preview mode: taps on anything on the map place the dome footprint there. */
let placing = false;



/**
 * Depth rings, drawn over the fog so they read at any zoom: the Dead Zone and its no-teleport core ring, and the
 * Abysmal Core / Mid-Trench / Outer Shelf boundaries, each named at the four compass points. On the world map
 * the three rings are also tinted (violet core, cobalt mid-trench, teal shelf).
 */
// ---------------- Lines and markings drawn on the seabed's canvases (not as SVG in the world layer) ----------------
/**
 * A line over the seabed, in world units: a fleet's route (out, home, dredging), a hostile fleet's run at you, Tether
 * Support sailing in, a berthed crew's tether, or a Covenant structure's tether.
 */
interface MapLine { x1: number; y1: number; x2: number; y2: number; k: LineKind; m?: string; gone?: boolean }
type LineKind = 'out' | 'back' | 'dredge' | 'hostile' | 'hostile-rally' | 'tether-ally' | 'crew-you' | 'crew-ally' | 'crew-rival' | 'tt' | 'tt-lure';
/** How each kind is drawn: colour, width and dashes (world units). Still dashes: the subs moving along them show the way. */
const LINE_STYLE: Record<LineKind, { c: string; w: number; dash: [number, number]; round?: boolean; a?: number }> = {
  out: { c: '#f43f5ecc', w: 3, dash: [10, 12] },
  back: { c: '#7ff3ffaa', w: 3, dash: [10, 12] },
  dredge: { c: '#2dd4bfdd', w: 3, dash: [8, 9] },
  hostile: { c: '#f43f5e', w: 4, dash: [14, 10] },
  'hostile-rally': { c: '#f5b84b', w: 4, dash: [14, 10] },
  'tether-ally': { c: '#2dd4bf', w: 3, dash: [10, 10] },
  'crew-you': { c: '#60a5fa', w: 3.5, dash: [3, 7], round: true },
  'crew-ally': { c: '#34d399', w: 3.5, dash: [3, 7], round: true },
  'crew-rival': { c: '#f87171', w: 3.5, dash: [3, 7], round: true },
  tt: { c: '#7ff3ff', w: 3, dash: [6, 14], round: true, a: 0.8 },
  'tt-lure': { c: '#c4b5fd', w: 3, dash: [6, 14], round: true, a: 0.8 },
};
let mapLines: MapLine[] = [];
let terrShapes: TerrShapes = { circles: [], tethers: [] }, marksKey = '';
/** The caustic light's clock: it runs only while the map is still, so nothing but the camera moves under a finger. */
let fxClock = 0, fxWall = 0;
function paintLines(ctx: CanvasRenderingContext2D, z: number) {
  for (const l of mapLines) {
    if (l.gone) continue;
    const st = LINE_STYLE[l.k];
    ctx.globalAlpha = st.a ?? 1;
    ctx.strokeStyle = st.c;
    ctx.lineWidth = Math.max(st.w, 1 / z); // never thinner than a screen pixel
    ctx.lineCap = st.round ? 'round' : 'butt';
    ctx.setLineDash(st.dash);
    ctx.beginPath(); ctx.moveTo(l.x1, l.y1); ctx.lineTo(l.x2, l.y2); ctx.stroke();
  }
  ctx.setLineDash([]); ctx.globalAlpha = 1;
}

/**
 * The depth rings, painted on the floor canvas in world units: the ring lines (dashed), and on the zoomed-out World
 * Map the zones' tints and names. Text and line widths are divided by the zoom, so they keep their size on screen.
 */
let ringFont = '';
function paintRings(ctx: CanvasRenderingContext2D, z: number) {
  const C = CENTER, strat = z < STRAT_Z, iz = 1 / Math.max(0.05, z);
  if (strat) {
    // zone tints: the Outer Shelf outside the Mid-Trench ring, bands for the Mid-Trench and the Abysmal Core
    const far = 1e5;
    ctx.fillStyle = 'rgba(16,185,129,0.08)';
    ctx.beginPath(); ctx.rect(-far, -far, far * 2, far * 2); ctx.arc(C, C, R_MID, 0, Math.PI * 2); ctx.fill('evenodd');
    ctx.lineWidth = R_MID - R_CORE; ctx.strokeStyle = 'rgba(59,130,246,0.13)';
    ctx.beginPath(); ctx.arc(C, C, (R_CORE + R_MID) / 2, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = R_CORE - R_DEAD; ctx.strokeStyle = 'rgba(139,92,246,0.17)';
    ctx.beginPath(); ctx.arc(C, C, (R_DEAD + R_CORE) / 2, 0, Math.PI * 2); ctx.stroke();
  }
  const ring = (r: number, c: string, dash: [number, number], a: number) => {
    ctx.globalAlpha = strat ? Math.max(a, 0.9) : a; ctx.strokeStyle = c; ctx.lineWidth = 1.2 * iz;
    ctx.setLineDash(strat ? [46 * iz, 30 * iz] : [dash[0] * iz, dash[1] * iz]);
    ctx.beginPath(); ctx.arc(C, C, r, 0, Math.PI * 2); ctx.stroke();
  };
  ring(R_MID, '#7dd3fc', [22, 18], 0.5); ring(R_CORE, '#a78bfa', [22, 18], 0.5); ring(R_DEAD, '#67e8f9', [30, 14], 0.75); ring(R_CITADEL_CORE, '#c4b5fd', [10, 10], 0.8);
  ctx.setLineDash([]); ctx.globalAlpha = 1;
  // the zone names, four times round each ring (the World Map shows only the north and south ones)
  ringFont ||= getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() || 'sans-serif';
  const names = (r: number, text: string, color: string, px: number, ew: boolean) => {
    ctx.font = `800 ${px}px ${ringFont}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0.18em';
    for (const [ux, uy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      if (ux && !ew) continue;
      ctx.save(); ctx.translate(C + ux * r, C + uy * r); ctx.scale(iz, iz);
      ctx.globalAlpha = strat ? 1 : 0.72; ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = '#020c18'; ctx.strokeText(text, 0, 0);
      ctx.fillStyle = color; ctx.fillText(text, 0, 0); ctx.restore();
    }
  };
  names(R_MID + 120, 'OUTER SHELF', '#6ee7b7', 9.5, !strat);
  names((R_CORE + R_MID) / 2, 'MID-TRENCH', '#7dd3fc', 9.5, !strat);
  names((R_DEAD + R_CORE) / 2, 'ABYSMAL CORE', '#c4b5fd', 9.5, !strat);
  if (!strat) {
    names(R_DEAD - 34, 'DEAD ZONE', '#a5f3fc', 9.5, true);
    ctx.save(); ctx.translate(C, C + R_CITADEL_CORE + 26); ctx.scale(iz, iz); ctx.font = `800 8.5px ${ringFont}`;
    ctx.lineWidth = 3; ctx.strokeStyle = '#020c18'; ctx.strokeText('CORE RING · NO TELEPORT', 0, 0); ctx.fillStyle = '#ddd6fe'; ctx.fillText('CORE RING · NO TELEPORT', 0, 0); ctx.restore();
  }
  ctx.globalAlpha = 1;
}
/** Everything painted on the floor canvas over the seabed: Covenant territory, the depth rings, then the routes and tethers. */
function paintMarks(ctx: CanvasRenderingContext2D, z: number) { paintTerritory(ctx, terrShapes); paintRings(ctx, z); paintLines(ctx, z); }

/**
 * The Sunken Citadel: the oversized fortress at (300, 300), its central square venting a plasma vortex, with a
 * herald that always shows who holds it, the reigning Lord Abyss and the Battle Of The Abyss clock.
 */
function citadelObj(s: GameState, t: Tile, o: SeaMapOpts, at: string, info: string, pin: (img: string, x: number, y: number, body: string) => string): string {
  const st = citadelStatus(s), w = st.window, art = ART.citadel!;
  const tag = (c: { tag: string; color: string }) => `<b style="color:${c.color}">[${esc(c.tag)}]</b>`;
  const until = (at: number) => `<i data-until="${at}">${fmtTime((at - s.now) / 1000)}</i>`;
  const ruler = st.reign ? `<span class="cp-lord">${crownIcon}<b>${LORD_TITLE}</b> ${esc(st.reign.lord)} ${tag({ tag: st.reign.tag, color: o.ownerColor(st.reign.covenant) ?? '#a78bfa' })}</span>` : `<span class="cp-lord none">Unclaimed · no ${LORD_TITLE} reigns</span>`;
  const status = st.phase === 'battle' ? `<em class="cp-when live">${BATTLE_NAME} · ${st.holder ? `${tag(st.holder)} holds` : 'Wardens hold'} · ${until(w.endAt)}</em>`
    : st.phase === 'muster' ? `<em class="cp-when muster">Muster · ${BATTLE_NAME} in ${until(w.startAt)}</em>`
    : `<em class="cp-when">${BATTLE_NAME} in ${until(w.startAt)}</em>`;
  const arcs = [0, 1, 2].map((i) => `<svg class="cv-arc a${i}" viewBox="0 0 40 120" preserveAspectRatio="none"><polyline points="${['20,120 12,96 24,80 14,58 26,40 16,20 22,0', '20,120 27,100 15,82 25,60 13,42 23,22 18,0', '20,120 16,104 26,88 18,66 28,46 20,26 24,0'][i]}"/></svg>`).join('');
  const sparks = Array.from({ length: 7 }, (_, i) => `<i class="cv-spark" style="--sx:${((hash01(`cs${i}`, 3) - 0.5) * 18).toFixed(1)}%;--sd:${(2.2 + hash01(`cs${i}`, 4) * 2.4).toFixed(1)}s;--sl:-${(hash01(`cs${i}`, 5) * 4).toFixed(1)}s"></i>`).join('');
  return `<button class="sea-obj citadel pinned ph-${st.phase}${o.selectedTile === t.id ? ' sel' : ''}" data-act="seltile" data-v="${t.id}" title="${CITADEL_NAME}" ${info}${at}width:${art.w}px;z-index:${Math.round(CENTER)};--oc:${st.holder?.color ?? '#a78bfa'}">
      <span class="sea-target" aria-hidden="true"></span><img src="${sprite(art.key)}" alt="" draggable="false">
      <span class="cit-fx" aria-hidden="true"><i class="cv-glow"></i><i class="cv-beam"></i><i class="cv-beam b2"></i><i class="cv-swirl s1"><b></b></i><i class="cv-swirl s2"><b></b></i><i class="cv-swirl s3"><b></b></i>${arcs}${sparks}</span>
      ${pin(sprite(art.key), CENTER, CENTER, '')}</button>
    <div class="cit-plate" style="left:${CENTER}px;--cy:${CENTER}px;--drop:${Math.round(art.w * (1203 / 1100) * 0.34)}px" aria-hidden="true"><strong>${CITADEL_NAME}</strong>${ruler}${status}</div>`;
}

/** Under The Creator's Citadel: its contact shadow and its gold-and-cyan foundation aura (styles.css .cr-under). */
const CITADEL_UNDER = '<span class="cr-under" aria-hidden="true"><i class="cr-shadow"></i><i class="cr-aura"></i></span>';
/** Over it: the creator's nameplate (the commander's own nameplate and Covenant tag stay beneath, as for every dome). */
const CITADEL_PLATE = `<span class="cr-plate" aria-hidden="true"><b>${CREATOR_NAMEPLATE}</b></span>`;
/** A monster's body plan, from its art: how it idles and how it strikes (styles.css .sp-*). */
const speciesOf = (sprite: string) => (/crab|anemone/.test(sprite) ? 'claw' : /eel|wyrm|synapse/.test(sprite) ? 'coil' : /angler|maw|void/.test(sprite) ? 'jaw' : /leviathan|colossus|sentinel/.test(sprite) ? 'titan' : 'beast');
/** Your Home Dome decorations (core/fleetlook.ts): set in a ring of fixed spots round the dome, back to front. */
const DECO_SPOTS: [number, number][] = [[-160, 50], [160, 50], [-110, 120], [110, 120], [-200, -20], [200, -20]];
function decoLayer(s: GameState): string {
  const ds = lookOf(s).decos; if (!ds.length) return '';
  return ds.slice(0, DECO_SPOTS.length).map((id, i) => {
    const [dx, dy] = DECO_SPOTS[i];
    return `<img class="sea-deco" src="${sprite(`decos/${id}.webp`)}" alt="" draggable="false" style="left:${(homeAt.x + dx).toFixed(0)}px;top:${(homeAt.y + dy).toFixed(0)}px;width:${id === 'lantern_post' ? 62 : 104}px;z-index:${Math.round(homeAt.y + dy)}">`;
  }).join('');
}
/**
 * The biome fields' names (tap one for its card) and the creature that lives in each, swimming slowly back and forth.
 * Under every other map object; the creatures are pictures moved by CSS only and hide on the zoomed-out World Map.
 */
function biomeLayer(): string {
  return BIOME_FIELDS.map((f, i) => {
    const b = BIOME_BY_ID[f.biome], sw = Math.round(f.r * 0.45), dur = 38 + (i % 5) * 7;
    return `<button class="sea-biome b-${f.biome}" data-act="biome" data-v="${f.id}" style="left:${f.x}px;top:${Math.round(f.y - f.r * 0.62)}px" title="${esc(b.name)}"><b>${esc(b.name)}</b></button>
      <span class="sea-critter" aria-hidden="true" style="left:${f.x}px;top:${Math.round(f.y + f.r * 0.3)}px;--sw:${sw}px;--d:${dur}s;--o:${-((i * 11) % dur)}s"><img src="${sprite(`biomes/${f.biome}_creature.webp`)}" alt="" draggable="false"></span>`;
  }).join('');
}
export function seaMapHtml(s: GameState, o: SeaMapOpts): string {
  const w = s.world, size = worldSize(w), f = ensureFog(s);
  const known = (x: number, y: number) => (seen(f, x, y) ? ' known' : '');
  const at = (x: number, y: number, name: string) => `data-x="${x.toFixed(1)}" data-y="${y.toFixed(1)}" data-name="${esc(name)}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;`;
  homeAt = tilePos(homeTile(w)); selKey = o.selectedTile;
  /** Radar-list data: group, small heading, plain name and level. */
  const info = (grp: RGroup, sub: string, label: string, lv: number) => `data-grp="${grp}" data-sub="${esc(sub)}" data-label="${esc(label)}" data-lv="${lv}" `;
  const loc = (key: string) => (located.has(key) ? ' located' : '');
  /** World-map pin and badge (shown only in the strategic overview): fixed size on screen at any zoom. */
  const pin = (img: string, x: number, y: number, body: string) => `<span class="sea-pin2" aria-hidden="true"><img src="${img}" alt="" draggable="false"></span><span class="sea-badge">${body}${homeAt.x === x && homeAt.y === y ? '' : `<em>${meters(x, y)}</em>`}</span>`;

  // A soft render (see SeaMapOpts.soft) skips everything inside the world: the caller keeps the live one.
  const crews: Crew[] = [];
  if (o.soft) for (const p of pockets) p.el.classList.toggle('sel', p.key === o.selectedTile); // the pick moved; the pockets stay
  const objects = o.soft ? '' : (() => {
  const reign = s.citadel?.reign ?? null;
  // Commander & Dome customization: your nameplate frame and dome skin; the anti-bully flags on you and on rivals.
  const np = nameplateAttrs(s), skin = equippedSkin(s), myName = domeName(s), youPred = Wd.isPredator(s);
  const rogueTags = new Set(pvpTargets(s).filter((x) => Wd.isRogue(s, x.name)).map((x) => `[${x.covenant}]`));
  const predChip = (title: string) => `<span class="sea-pred" title="${title}">${predatorIcon}<b>${title}</b></span>`;
  const predPin = `<i class="pin-pred">${predatorIcon}Rogue</i>`;
  const locations = w.cells.filter((t) => ART[t.kind]).map((t) => {
    const art = ART[t.kind]!, p = tilePos(t);
    if (t.kind === 'citadel') return { y: p.y, html: citadelObj(s, t, o, at(p.x, p.y, CITADEL_NAME), info('city', 'Citadel', CITADEL_NAME, t.level), pin) };
    // The reigning Lord Abyss wears the crown on their dome's nameplate: yours, or the winning Covenant's stronghold.
    const lord = t.kind === 'home' ? youAreLordAbyss(s) : t.kind === 'rival' && !!reign && reign.covenant === t.owner;
    const lordChip = lord ? `<span class="sea-lord">${crownIcon}<b>${reignTitle(s)}</b>${t.kind === 'rival' ? `<em>${esc(reign!.lord)}</em>` : ''}</span>` : '';
    const width = art.w * (t.kind === 'vent' || t.kind === 'ruin' ? 0.9 + t.level * 0.07 : t.kind === 'home' && skin.art ? skinMapScale(skin) : 1);
    const oc = t.kind === 'home' ? o.homeColor : t.owner !== 'neutral' ? o.ownerColor(t.owner) : undefined;
    const label = t.kind === 'home' ? o.ownerTag('player') : t.owner !== 'neutral' ? o.ownerTag(t.owner) : '';
    const home = t.kind === 'home', tname = home ? myName : t.name;
    const rogue = home ? youPred : t.kind === 'rival' && rogueTags.has(label);
    const name = `${label ? `${label} ` : ''}${tname}${t.level ? ` · Lv ${t.level}` : ''}`;
    // Rival domes, your dome and Covenant-held vents stay pinned on the world map.
    // Trench Outposts stay pinned too, with their Covenant buff on a chip.
    const op = outpostOf(s, t);
    const pinned = t.kind === 'rival' || t.kind === 'home' || (t.kind === 'vent' && !!oc) || !!op;
    const grp: RGroup = t.kind === 'rival' ? 'city' : 'node';
    const sub = op ? 'Trench Outpost' : t.kind === 'rival' ? 'NPC Rival Dome' : t.kind === 'vent' ? (oc ? 'Held Vent' : 'Vent') : 'Ruin';
    const opChip = op ? `<span class="sea-op${t.owner === 'player' ? ' held' : ''}" title="${esc(op.name)}"><i aria-hidden="true">⛯</i><b>+${op.pct}%</b><em>${esc(OUTPOST_BUFF_NAME[op.buff])}</em></span>` : '';
    // DOME SIEGE: rival domes under attack vent violet / cyan plasma, harder the worse the siege.
    // Ghost Veil: a veiled dome (yours or a rival's) wears the hexagonal energy dome, and nobody is besieging it.
    const tv = t.kind === 'home' || t.kind === 'rival' ? tileVeil(s, t) : null;
    // THERMAL BREACH: your dome burns after a lost defense. The breach art replaces the dome (and the Emergency
    // Ghost Veil's hex dome: its countdown plate stays), with the burn timer and hull gauge under the nameplate.
    const tb = t.kind === 'home' ? tileBreach(s, t) : null;
    const gv = tv && !tb ? veilDome(width, VEIL_FIT[t.kind as 'home' | 'rival']) : null;
    const gvTag = tv ? `<span class="sea-veil">${veilIcon()}<b data-veil="${tv.until}">${veilClock(tv.until - s.now)}</b></span>` : '';
    const sg = t.kind === 'rival' && !tv ? domeSiege(s, t) : { level: 0 as const, label: '' as const };
    const sgTag = sg.level ? `<span class="sea-siege l${sg.level}">${plumeIcon}<b>${sg.label}</b></span>` : '';
    const crown = lord ? `<i class="pin-crown" title="${LORD_TITLE}">${crownIcon}</i>` : '';
    const badge0 = t.kind === 'home' ? `${crown}${label ? `<b>${esc(label)}</b>` : ''}Home` : `${crown}${t.kind === 'rival' ? '<i class="npc-tag">NPC</i>' : ''}${label ? `<b>${esc(label)}</b>` : ''}${t.level ? `Lv ${t.level}` : t.kind === 'rival' ? 'Dome' : 'Vent'}`;
    const badge1 = sg.level ? `${badge0}<i class="pin-siege l${sg.level}">${plumeIcon}${sg.label === 'DOME SIEGE' ? 'SIEGE' : sg.label}</i>` : badge0;
    const badge2 = tb ? `${badge1}${breachPin(s, tb)}` : badge1;
    const badge3 = rogue ? `${badge2}${predPin}` : badge2;
    const badge = tv ? `${badge3}<i class="pin-veil">${veilIcon()}<u data-veil="${tv.until}">${veilClock(tv.until - s.now)}</u></i>` : badge2;
    // A burning dome is drawn beneath every other object, so its jets pass behind neighbours and never over their badges.
    const z = tb ? 1 : Math.round(p.y);
    // Diplomacy: the holder's Covenant tag and your Accord with it, under the nameplate (crimson hull glow for Hostile).
    const atag = home ? ownTag(s) : t.owner !== 'neutral' && t.owner !== 'player' ? pactTag(s, t.owner) : t.owner === 'player' ? ownTag(s) : '';
    return { y: p.y, html: `<button class="sea-obj ${t.kind}${op ? ' outpost' : ''}${accordClass(s, atag)}${pinned ? ' pinned' : ''}${lord ? ' lord' : ''}${sg.level ? ` sieged sg-l${sg.level}` : ''}${tv ? ' veiled' : ''}${tb ? ` burning${breachSwapped() ? ' swapped' : ''}` : ''}${rogue ? ' rogue' : ''}${home && (skin.map || skin.art) ? ` skin-${skin.id}${skin.art && !tb ? ' sk-art' : ''}` : ''}${o.selectedTile === t.id ? ' sel' : ''}${t.kind === 'home' || op ? ' known' : known(p.x, p.y)}${loc(t.id)}" data-act="${tb ? 'breach' : 'seltile'}" data-v="${t.id}" title="${esc(tname)}${tb ? ' · Thermal Breach' : ''}${tv ? ' · Ghost Veil' : ''}" ${info(grp, sub, `${label ? `${label} ` : ''}${tname}`, t.level)}${at(p.x, p.y, name)}width:${width.toFixed(0)}px;z-index:${z}${oc ? `;--oc:${oc}` : ''}">
      <span class="sea-ring${oc ? ' owned' : ''}"></span><span class="sea-target" aria-hidden="true"></span>${gv?.back ?? ''}${home && skin.art && !tb ? `${skin.source === 'creator' ? CITADEL_UNDER : ''}<img class="sk-dome" src="${skinArtUrl(skin)}" alt="" draggable="false">${skinFxLayer(skin)}${skin.source === 'creator' ? CITADEL_PLATE : ''}` : `<img src="${sprite(art.key)}" alt="" draggable="false"${home && skin.map ? ` style="${skinTint(skin)}"` : ''}>${home && !tb ? skinCrest(skin) : ''}`}${gv?.front ?? ''}${tb ? breachArt() : thermalBreach(sg.level, 'sea-tb')}${sgTag}${gvTag}${lordChip}${opChip}${rogue ? predChip(home ? Wd.PREDATOR_TITLE : 'Rogue') : ''}${pinned ? pin(home && skin.art ? skinArtUrl(skin, true) : sprite(art.key), p.x, p.y, badge) : ''}
      ${home ? `<span class="sea-tag ${np.cls}" style="${np.style}"><em class="lv home">${s.plots['p_magmacore']?.level ?? 1}</em>${np.crest}${label ? `<b>${esc(label)}</b>` : ''}${esc(myName)}</span>` : `<span class="sea-tag">${t.level ? `<em class="lv">${t.level}</em>` : ''}${label ? `<b>${esc(label)}</b>` : ''}${esc(op ? op.name : t.name)}</span>`}${atag ? accordChip(s, atag) : ''}${tb ? breachPlate(s, tb) : ''}</button>` };
  });
  const monsters = [...monsterSpawns(s), ...engagedMonsters(s)].map((b) => {
    const width = monsterWidth(b.def);
    const surge = isSurgeSpawn(s, b.id);
    const name = `Lv ${b.def.level} ${b.def.name}`, boss = b.def.rally || b.def.kind === 'guardian';
    return { y: b.y, html: `<button class="sea-obj monster ${b.def.kind} sp-${speciesOf(b.def.sprite)}${engaged.has(b.id) || spawnById(s, b.id)?.diedAt !== undefined ? ' engaged' : ''}${surge ? ' surge' : ''}${boss ? ' pinned boss' : ''}${o.selectedTile === b.key ? ' sel' : ''}${known(b.x, b.y)}${loc(b.key)}${b.key === foundKey ? ' found' : ''}" data-act="seltile" data-v="${b.key}" title="${esc(b.def.name)}" ${info('monster', surge ? 'Storm Boss' : b.def.rally ? 'Kraken Boss' : boss ? 'Boss' : 'Monster', b.def.name, b.def.level)}${at(b.x, b.y, name)}width:${width}px;z-index:${Math.round(b.y)}">
      <span class="sea-target" aria-hidden="true"></span><img src="${sprite(monsterArt(b.def))}" alt="" draggable="false">${surge ? surgeAura(b.def) : ''}${boss ? pin(sprite(monsterArt(b.def)), b.x, b.y, `Lv ${b.def.level} ${esc(b.def.name.split(' ').pop()!)}`) : ''}
      <span class="sea-tag"><em class="lv">${b.def.level}</em>${esc(b.def.name)}</span></button>` };
  });
  const intel = s.intel.contacts.filter((c) => c.status !== 'done').flatMap((c) => {
    const p = intelPos(w, c); if (!p) return [];
    const key = `intel:${c.id}`, width = c.kind === 'kraken' ? (hasArt(KRAKEN_ART) ? 190 : 140) : c.kind === 'hunt' ? 84 + c.level * 6 : 96;
    const lit = located.has(c.id) || c.status !== 'new' ? ' located' : '';
    return [{ y: p.y, html: `<button class="sea-obj intel r-${c.rarity} k-${c.kind}${o.selectedTile === key ? ' sel' : ''}${lit}" data-act="seltile" data-v="${key}" title="${esc(c.name)}" ${info(c.kind === 'hunt' || c.kind === 'kraken' ? 'monster' : 'node', 'Sonar Contact', c.name, c.kind === 'hunt' || c.kind === 'kraken' ? c.level : 0)}${at(p.x, p.y, c.name)}width:${width}px;z-index:${Math.round(p.y)}">
      <span class="sea-target" aria-hidden="true"></span><img src="${sprite(INTEL_ART(c))}" alt="" draggable="false">
      <span class="sea-tag">${c.kind === 'hunt' || c.kind === 'kraken' ? `<em class="lv">${c.level}</em>` : '<em>Contact</em>'}${esc(c.name)}</span></button>` }];
  });
  pocketLevels = new Map((s.gather?.nodes ?? []).map((n) => [n.id, n.level]));
  // The Strata Pockets are drawn on the pocket canvas (paintPockets), not built here: hundreds of page elements cost
  // the phone style, layout and pictures on every pan. Each keeps its state (lit, known, picked) across renders.
  const nextPockets: PocketPin[] = [];
  for (const n of s.gather?.nodes ?? []) {
    const p = nodePos(w, n); if (!p) continue;
    const key = `node:${n.id}`, working = s.marches.some((m) => m.gather?.nodeId === n.id && m.returnAt > s.now);
    const crew = pocketCrew(s, n, p, homeAt);
    if (crew) crews.push(crew);
    const surge = isSurgeNode(s, n), biome = surge ? null : pocketBiome(n.kind, p.x, p.y);
    const wd = 74 + n.level * 4, label = surge ? SURGE_NODE_NAME[n.kind as 'gas' | 'kelp'] : biome ? BIOME_BY_ID[biome].nodeName : NODE_NAME[n.kind];
    const el = pocketEls.get(key) ?? new VirtualPin(wd);
    el.offsetWidth = wd; pocketEls.set(key, el);
    const f = el.classList;
    f.toggle('located', located.has(key) || working || !!crew); f.toggle('known', f.contains('known') || !!known(p.x, p.y));
    f.toggle('sel', o.selectedTile === key); f.toggle('drained', n.amount <= 0); f.toggle('working', working);
    nextPockets.push({ key, kind: n.kind, level: n.level, x: p.x, y: p.y, w: wd, surge, fill: n.amount / Math.max(1, n.max), name: `Lv ${n.level} ${label}`, label,
      sub: crew ? (crew.side === 'you' ? 'Dredging' : crew.side === 'ally' ? 'Covenant ally' : 'Rival occupant') : biome ? `Strata Pocket · ${BIOME_BY_ID[biome].name}` : 'Strata Pocket', el,
      art: biome ? sprite(`biomes/${biome}_node.webp`) : nodeArtUrl(n.kind, surge) });
  }
  pockets = nextPockets;
  redrawSeabedPins(); // fills and kinds may have changed too
  // Anti-bully: smaller allied domes (guard them) and high-power raiders (strike them). Always on the map.
  const wardens = (s.warden?.domes ?? []).map((d) => {
    const p = Wd.domePos(d), key = `wd:${d.id}`, small = d.role === 'small', flagged = !small && Wd.domeIsPredator(d);
    const guarded = small && !!Wd.guardOn(s, d.id), artKey = small ? 'map_dome_home' : 'map_dome_rival';
    const name = `[${d.tag}] ${d.name}`;
    const chip = guarded ? `<span class="sea-guard" title="Guarded / Reinforced">${guardIcon}<b>Guarded</b></span>` : !small ? predChip(flagged ? Wd.PREDATOR_TITLE : 'Raider') : '';
    const badge = `<i class="npc-tag">NPC</i><b>[${esc(d.tag)}]</b>${small ? 'Ally' : 'Raider'}${guarded ? `<i class="pin-guard">${guardIcon}Guarded</i>` : flagged ? predPin : ''}`;
    return { y: p.y, html: `<button class="sea-obj wdome ${d.role}${accordClass(s, d.tag)} pinned known${guarded ? ' guarded' : ''}${small ? '' : ' rogue'}${flagged ? ' flagged' : ''}${o.selectedTile === key ? ' sel' : ''}${loc(key)}" data-act="seltile" data-v="${key}" title="${esc(name)}" ${info('city', small ? 'Allied Dome' : flagged ? Wd.PREDATOR_TITLE : 'Raider', name, 0)}${at(p.x, p.y, name)}width:${small ? 104 : 150}px;z-index:${Math.round(p.y)}">
      <span class="sea-ring owned"></span><span class="sea-target" aria-hidden="true"></span>${guarded ? '<span class="wd-shield" aria-hidden="true"></span>' : ''}<img src="${sprite(artKey)}" alt="" draggable="false">${chip}${pin(sprite(artKey), p.x, p.y, badge)}
      <span class="sea-tag"><i class="npc-tag">NPC</i>${d.tag ? `<b>[${esc(d.tag)}]</b>` : ''}${esc(d.name)}</span>${accordChip(s, d.tag)}</button>` };
  });
  // Other commanders' domes in this sector (online): the server publishes them, and moves them when they teleport.
  const sector = (s.sector?.domes ?? []).map((d) => {
    const p = fromCoord(d.X, d.Y), key = `rd:${d.id}`, name = `${d.tag ? `[${d.tag}] ` : ''}${d.name}`;
    // The creator's dome wears The Creator's Citadel for everyone who sees it (the server alone sets d.creator).
    const cit = d.creator ? SKIN_BY_ID[CREATOR_SKIN] : null;
    const look = cit ? `${CITADEL_UNDER}<img class="sk-dome" src="${skinArtUrl(cit)}" alt="" draggable="false">${skinFxLayer(cit)}${CITADEL_PLATE}` : `<img src="${sprite(ART.home!.key)}" alt="" draggable="false">`;
    return { y: p.y, html: `<button class="sea-obj rdome${cit ? ` skin-${CREATOR_SKIN} sk-art` : ''}${accordClass(s, d.tag)} pinned known${o.selectedTile === key ? ' sel' : ''}" data-act="seltile" data-v="${esc(key)}" title="${esc(cit ? `${name} · The Creator's Citadel` : name)}" ${info('city', 'Commander', name, 0)}${at(p.x, p.y, name)}width:${ART.home!.w * 0.86}px;z-index:${Math.round(p.y)}">
      <span class="sea-target" aria-hidden="true"></span>${look}${pin(cit ? skinArtUrl(cit, true) : sprite(ART.home!.key), p.x, p.y, `${d.tag ? `<b>[${esc(d.tag)}]</b>` : ''}${esc(d.name)}`)}
      <span class="sea-tag">${d.tag ? `<b>[${esc(d.tag)}]</b>` : ''}${esc(d.name)}</span>${accordChip(s, d.tag)}</button>` };
  });
  // The attacker's Home Dome at the start of each red march trajectory (a real commander's dome is already drawn
  // above, from the sector list). A tap on it opens the Incoming Fleet card.
  const seenFoe = new Set<string>();
  const foeDomes = threats(s).flatMap((t) => {
    if (!t.at || !t.from || t.dome) return [];
    const k = `${t.name}@${t.from.X},${t.from.Y}`; if (seenFoe.has(k)) return []; seenFoe.add(k);
    const p = fromCoord(t.from.X, t.from.Y), name = `${t.tag ? `[${t.tag}] ` : ''}${t.name}`;
    return [{ y: p.y, html: `<button class="sea-obj fdome pinned known located${t.kind === 'rally' ? ' rally' : ''}" data-act="foefleet" data-v="${esc(t.id)}" title="${esc(name)}: hostile commander" ${info('city', 'Hostile Dome', name, 0)}${at(p.x, p.y, name)}width:${ART.home!.w * 0.86}px;z-index:${Math.round(p.y)}">
      <span class="sea-ring hostile"></span><span class="sea-target" aria-hidden="true"></span><img src="${sprite('map_dome_rival')}" alt="" draggable="false">${predChip(t.kind === 'rally' ? 'Rallying' : 'Attacking')}${pin(sprite('map_dome_rival'), p.x, p.y, `${t.tag ? `<b>[${esc(t.tag)}]</b>` : ''}${esc(t.name)}`)}
      <span class="sea-tag">${t.tag ? `<b>[${esc(t.tag)}]</b>` : ''}${esc(t.name)}</span></button>` }];
  });
  // Props of the biome fields keep clear of the map's places (domes, vents, ruins, the Citadel).
  setBiomeClear(w.cells.filter((t) => ART[t.kind]).map((t) => ({ ...tilePos(t), r: t.kind === 'citadel' ? 420 : 150 })));
  return biomeLayer() + decoLayer(s) + [...locations, ...monsters, ...intel, ...wardens, ...sector, ...foeDomes, ...territoryObjs(s, o.selectedTile, at, info)].sort((a, b) => a.y - b.y).map((x) => x.html).join('');
  })();

  // Covenant domes that have teleported onto the Dead Zone to stage for the battle.
  const staged = o.soft ? '' : stagedDomes(s).map((d) => `<div class="sea-stage" style="left:${d.x.toFixed(0)}px;top:${d.y.toFixed(0)}px;z-index:${Math.round(d.y)};--oc:${d.color}" aria-hidden="true">
      <img src="${sprite(d.covenant === 'player' ? ART.home!.key : ART.rival!.key)}" alt="" draggable="false"><span class="st-tag"><b>[${esc(d.tag)}]</b>${esc(d.commander)}</span></div>`).join('');
  // The picked spot of open seabed: the footprint your dome would take there.
  const spot = parseSpot(o.selectedTile);
  // The placement footprint: cyan where a dome fits, red (with the reason) where it does not. In relocation
  // preview mode a ghost of your dome stands on it.
  placing = !!o.relocating;
  const selPin = spot ? (() => { const p = fromCoord(spot.X, spot.Y), ok = o.place ? spotCheck(s, o.place, spot.X, spot.Y) : landingCheck(s, spot.X, spot.Y);
    const ghost = o.place ? `<span class="ss-ghost ts-ghost k-${o.place}">${structureArt(o.place)}</span>` : placing ? `<img class="ss-ghost" src="${sprite(ART.home!.key)}" alt="" draggable="false">` : '';
    return `<div class="sea-spot ${ok.ok ? 'clear' : 'blocked'}${placing ? ' placing' : ''}" style="left:${p.x}px;top:${p.y}px" role="status"><i></i>${ghost}<b>(${spot.X}, ${spot.Y})</b>${ok.ok ? '' : `<em class="ss-why">${esc(ok.reason ?? 'Blocked')}</em>`}</div>`; })() : '';

  const plans = o.soft ? [] : s.marches.map((m) => subPlan(s, m, s.now));
  // Dredging deployments run on cyan / teal dashes; combat marches on red ones.
  const dredging = new Set(s.marches.filter((m) => m.gather || m.target.type === 'node').map((m) => m.id));
  // A docked squad's route is put away with its sub: the pocket's own ring shows it at work.
  const routes: MapLine[] = plans.map((p) => ({ x1: p.from.x, y1: p.from.y, x2: p.to.x, y2: p.to.y, k: dredging.has(p.id) ? 'dredge' : p.out ? 'out' : 'back', m: p.id, gone: !!p.hidden }));
  // Already out of sight when the map is drawn: it stays hidden without playing the fade again.
  const trail = lookOf(s).trail;
  const subs = plans.map((p) => `<div class="sea-sub ${p.sub}${trail ? ' trail' : ''}${p.flip ? ' flip' : ''}${p.left ? ' left' : ''}${p.anchored ? ' anchored' : ''}${p.hidden ? ` docked${p.since >= DOCK_MS ? ' still' : ''}` : ''}${p.id === subPop ? ' sel' : ''}" data-march="${esc(p.id)}" data-kind="${p.sub}" role="button" tabindex="0" aria-label="Fleet: time remaining" style="transform:${subTransform(p, subRot.get(p.id) ?? easedRot(p.id, p.rot, true))}${trail ? `;--trail:url('${sprite(`trails/${trail}.webp`)}')` : ''}"><span class="sub-hit" aria-hidden="true"></span><i class="sub-wake" aria-hidden="true"></i><img src="${sprite(SUBS[p.sub].key)}" alt="" draggable="false"></div>`).join('');
  // Hostile locks on your Home Dome and held pockets: a crimson march trajectory and the enemy submarine on it.
  const foes = o.soft ? [] : threats(s).flatMap((t) => { const pth = threatPath(t, s.now); return pth ? [{ t, ...pth }] : []; });
  const foeLines: MapLine[] = foes.map((f) => { const a = fromCoord(f.from.X, f.from.Y), b = fromCoord(f.to.X, f.to.Y); return { x1: a.x, y1: a.y, x2: b.x, y2: b.y, k: f.t.kind === 'rally' ? 'hostile-rally' : 'hostile' }; });
  const foeSubs = foes.map((f, i) => { const p = fromCoord(f.pos.X, f.pos.Y), b = fromCoord(f.to.X, f.to.Y), flip = b.x < p.x;
    // Two fleets on one target: their pills fan out (up and to alternate sides) instead of printing on top of each other.
    const k = foes.slice(0, i).filter((g) => g.to.X === f.to.X && g.to.Y === f.to.Y).length;
    const off = k ? `--fx:${(k % 2 ? 1 : -1) * 18 * Math.ceil(k / 2)}px;--fy:${-14 * k}px;` : '';
    return `<div class="sea-sub foe${f.t.kind === 'rally' ? ' rally' : ''}${flip ? ' flip' : ''}${foeNear(f) ? ' near' : ''}" data-foe="${esc(f.t.id)}" data-act="foefleet" data-v="${esc(f.t.id)}" role="button" tabindex="0" aria-label="Hostile submarine: [${esc(f.t.tag)}] ${esc(f.t.name)}. Open its fleet details" style="${off}transform:${subTransform(p, 0)}"><i class="foe-ring" aria-hidden="true"></i><img src="${sprite(f.t.kind === 'rally' ? 'map_sub_hostile_rally' : 'map_sub_hostile')}" alt="" draggable="false"><span class="foe-tag map-label" data-lp="2">${f.t.tag ? `<b>[${esc(f.t.tag)}]</b> ` : ''}${esc(f.t.name)}</span></div>`; }).join('');
  // Tether Support answering your call: a fellow member's escort sailing in to stand beside your Home Dome (teal).
  const allies = o.soft ? [] : garrisonsSent(s).flatMap((g) => { const pth = tetherPath(s, g, s.now); return pth ? [{ g, ...pth }] : []; });
  const allyLines: MapLine[] = allies.filter((a) => a.k < 1).map((a) => { const p = fromCoord(a.pos.X, a.pos.Y), b = fromCoord(a.to.X, a.to.Y); return { x1: p.x, y1: p.y, x2: b.x, y2: b.y, k: 'tether-ally' }; });
  const allySubs = allies.map((a) => { const p = fromCoord(a.pos.X, a.pos.Y), b = fromCoord(a.to.X, a.to.Y), f = fromCoord(a.from.X, a.from.Y), flip = b.x < f.x;
    return `<div class="sea-sub ally${flip ? ' flip' : ''}${a.k >= 1 ? ' held' : ''}" data-ally="${esc(`${a.g.for}:${a.g.sentAt}`)}" aria-label="Tether Support: ${esc(a.g.name)}" style="transform:${subTransform(p, 0)}"><img src="${sprite('map_sub_tether')}" alt="" draggable="false"><span class="ally-tag map-label" data-lp="2"><b>Tether</b> ${esc(a.g.name)}</span></div>`; }).join('');
  const popMarch = subPop ? s.marches.find((m) => m.id === subPop && m.returnAt > s.now) : undefined;
  if (subPop && !popMarch) subPop = null;


  // The lines and the territory are drawn on the seabed's canvases, not as SVG inside the world layer.
  if (!o.soft) {
    const terr = territoryShapes(s);
    mapLines = [...routes, ...allyLines, ...foeLines, ...crews.flatMap((c) => (c.tether ? [c.tether] : [])),
      ...terr.tethers.map((t): MapLine => ({ x1: t.x1, y1: t.y1, x2: t.x2, y2: t.y2, k: t.lure ? 'tt-lure' : 'tt' }))];
    terrShapes = terr;
    const key = JSON.stringify([terr.circles, mapLines]);
    if (key !== marksKey) { marksKey = key; refreshSeabedMarks(); }
  }
  const worldHtml = () => `${staged}${selPin}${pingHtml()}${objects}
      ${crews.map((c) => c.html).join('')}
      ${subs}${allySubs}${foeSubs}
      ${beam.on ? scanZoneHtml() : ''}`;

  return `<div class="seamap${o.storm ? ' storm' : ''}${beam.on ? ' beam-on' : ''}${detailZ() < STRAT_Z ? ' strategic' : ''}${detail.z && detail.z !== cam.z ? ' zooming' : ''}" data-act="seafloor">
    ${seabedHtml()}<div class="sea-world" data-size="${size}" style="width:${size}px;height:${size}px;transform:${camTransform(cam.x, cam.y, cam.z)};--iz:${(1 / detailZ()).toFixed(3)}">${o.soft ? `${selPin}${o.selectedTile && !spot ? `<button class="sea-obj sel" data-v="${esc(o.selectedTile)}"></button>` : ''}` : worldHtml()}
    </div>
    ${o.storm ? '<div class="sea-storm" aria-hidden="true"><i class="s3"></i></div>' : ''}
    <canvas class="sea-snow" aria-hidden="true"></canvas>
    ${popMarch ? subPopHtml(s, popMarch, s.now) : ''}
    ${hintHtml()}
    <div class="sj-slot">${jumpHtml(toCoord(homeAt.x, homeAt.y))}</div>
    <div class="rb-slot">${radarButton()}</div>
    <i class="sea-reticle" aria-hidden="true"></i>
    <div class="rl-slot">${radarHtml()}</div>
    <div class="sea-hud top">
      <button class="sea-radar hud-panel" data-act="radar" title="Open the Sonar Radar: Sonar Contacts, refreshed every 6 hours"><canvas width="168" height="168" aria-hidden="true"></canvas><div class="sea-charted" title="Sonar Log: targets charted"></div>${o.intelAlerts ? `<span class="rd-badge">${o.intelAlerts}</span>` : ''}</button>
    </div>
    <div class="sea-hud left">
      <button data-sea="sweep" class="hud-mini sweep" title="SWEEP: ${SWEEP_COST} O₂ sends a long-range 360° sonar ping: targets flash up and join the Nearby Radar list" aria-label="Sonar Sweep"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="2.2"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"/></svg><em>${SWEEP_COST}</em></button>
      <button data-sea="scan" class="hud-mini scan${beam.on ? ' on' : ''}" title="Sonar Scan: ${SCAN_COST} O₂ lights a wide circle round the view for ${SCAN_SECONDS} seconds and lists every target in it" aria-label="Sonar Scan"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="2.4"/><circle cx="12" cy="12" r="6" stroke-dasharray="3 2.6"/><circle cx="12" cy="12" r="9.6" opacity=".55"/></svg><em>${SCAN_COST}</em></button>
      <button data-sea="globe" class="hud-mini globe" title="The whole trench: see the World Map, or come back in" aria-label="World map"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.6 3.6 5.4 3.6 8.5s-1 5.9-3.6 8.5M12 3.5C9.4 6.1 8.4 8.9 8.4 12s1 5.9 3.6 8.5"/></svg></button>
      <button data-act="search" data-v="" class="hud-mini search${!s.tutorial.done && TUTORIAL[s.tutorial.step]?.target === 'sonar-search' ? ' tut-target' : ''}" title="Sonar Search: find the nearest Leviathan, Kraken or Strata Pocket of the level you want" aria-label="Sonar Search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.4 15.4l5.6 5.6"/></svg></button>
    </div>
  </div>`;
}

/** Call after every render: positions the camera (first visit: your dome), lights the map and starts the animation. */
export function mountSeaMap(s: GameState, soft = false) {
  setSeabedDark(paintDark); setSeabedLabels(edgeLabels); setSeabedMarks(paintMarks); setSeabedPins(paintPockets); setCaustics(sprite('map/caustics')); // registered here, not at load: terrain.ts and this module import each other
  const vp = viewport(); if (!vp) return;
  // Soft: the world layer was kept as it stood (SeaMapOpts.soft), so its fog, lights and object index still hold.
  if (!soft) { ensureFog(s); computeLights(s); indexObjects(vp); }
  placeDeadZone(Number(vp.querySelector<HTMLElement>('.sea-world')?.dataset.size) || 0);
  if (!cam.ready) {
    // first visit: close enough that things stand apart on the seabed (they are drawn a little smaller for it, styles.css)
    cam.z = viewW(vp) < 600 ? 0.72 : 0.82;
    cam.ready = true;
    const h = tilePos(homeTile(s.world)); focus(h.x, h.y);
  } else applyCam();
  if (pendingFocus) { focus(pendingFocus.x, pendingFocus.y); pendingFocus = null; }
  // A selected target: remember where it is (for the coordinate chip) and, once per selection, glide it clear of
  // its own card if the card would cover it. Only for a selection the player navigated to (search, a locate button,
  // a coordinate link): a tap on the map itself never moves the camera.
  const selObj = selKey ? objs.find((o) => o.key === selKey) : null, spot = parseSpot(selKey);
  selPos = selObj ? { x: selObj.x, y: selObj.y } : spot ? fromCoord(spot.X, spot.Y) : null;
  if (selKey && selKey === tappedSel) liftedFor = selKey;
  if (!selKey) liftedFor = null;
  else if (selPos && liftedFor !== selKey) {
    liftedFor = selKey;
    const sheet = vp.closest('.screen')?.querySelector<HTMLElement>('.map-sheet');
    if (sheet) {
      const top = vp.getBoundingClientRect().top, vh = viewH(vp), clear = Math.max(160, sheet.getBoundingClientRect().top - top), sy = selPos.y * cam.z + cam.y;
      if (sy > clear - 70 || sy < 130) camTo(selPos.x, selPos.y, cam.z, Math.min(0.5, (130 + (clear - 130) * 0.55) / vh), 360);
    }
  }
  syncCoord(vp);
  if (!soft) { buildBase(); lastKey = ''; syncRadar(vp); }
  refreshSeaMap(s);
  chargeShown = '';
  updateCharted(); updateCharge(vp);
  // Labels sorted out before this render is painted, so a redrawn plate never shows for a frame in the wrong form.
  declutter(vp, true);
  if (!frame) frame = requestAnimationFrame(animate);
}

/**
 * Drag to pan, wheel / pinch / the −+ buttons to zoom (out to the world map). Bound once on the app
 * root (the map's HTML is replaced on every render). A drag swallows the click that follows it; a
 * tap on charted open seafloor selects the nearest open-trench spot (for relocation).
 */
/** Fingers currently on the map (set by the gesture handlers). */
let touching = 0;
/**
 * True while the player is moving the map: touching it, mid-zoom, or while it glides. A full re-render replaces
 * the map's HTML, which costs a long frame and re-decodes the seabed, so the game holds routine re-renders until
 * this is false again.
 */
export function seaMapBusy(): boolean {
  return touching > 0 || !!tween || !!inertia || !!viewport()?.classList.contains('zooming');
}

/** Close the coordinate search if it is open; true when something closed (the system Back button uses this). */
export function closeJump(): boolean {
  if (!jump.open) return false;
  jump.open = false; jump.err = ''; jump.note = '';
  const vp = viewport(); if (vp) syncJump(vp);
  return true;
}

/**
 * Hand the app's own click handler (it runs after this capture handler, in the same click) a one-off action on an
 * element of the map. The element gets its own action back as soon as the click has been dispatched. Rewriting the
 * map's root for good was the cause of a bad bug: once anything other than the seabed had been tapped, the root kept
 * `seltile` with that first spot, so every later tap selected the same coordinates and the selection glided the
 * camera back to them.
 */
/** The last selection made by tapping the map (so the camera stays where the player left it). */
let tappedSel: string | null = null;
function handOff(el: HTMLElement, act: string, v: string) {
  const a = el.dataset.act, b = el.dataset.v;
  if (act === 'seltile') tappedSel = v || null;
  el.dataset.act = act; el.dataset.v = v;
  setTimeout(() => {
    if (a == null) delete el.dataset.act; else el.dataset.act = a;
    if (b == null) delete el.dataset.v; else el.dataset.v = b;
  }, 0);
}

export function bindSeaMap(root: HTMLElement, state: () => GameState, timeScale: () => number, seaHooks: SeaHooks) {
  getState = state; getScale = timeScale; hooks = seaHooks;
  const ui = (el: HTMLElement) => !!el.closest('.sea-hud, .sub-pop, .rl, .sj-slot, .sh-x');
  const pts = new Map<number, { x: number; y: number }>();
  let moved = 0;

  // Drag: the map follows the finger one screen pixel for one screen pixel at every zoom (the camera offset is in
  // screen pixels, so no zoom factor is involved). Moves are applied once per frame, and a flick keeps gliding.
  let dirty = false, grab: { d: number; z: number; wx: number; wy: number } | null = null;
  const vel = { x: 0, y: 0, t: 0 };
  let pinchDirty = false;
  /** Where the two fingers are now: their spread, and their midpoint in view coordinates. */
  // The map's box, read once when a finger lands: reading it on every move forced a full layout each frame of a pinch.
  let vpRect: DOMRect | null = null;
  const fingers = (vp: HTMLElement) => {
    const [a, b] = [...pts.values()], r = vpRect ?? (vpRect = vp.getBoundingClientRect());
    return { d: Math.hypot(a!.x - b!.x, a!.y - b!.y), x: (a!.x + b!.x) / 2 - r.left, y: (a!.y + b!.y) / 2 - r.top };
  };
  /** The second finger has just landed: note the spread, the zoom, and the world point under the midpoint. */
  const pinchStart = (vp: HTMLElement) => {
    const f = fingers(vp);
    grab = f.d > 0 ? { d: f.d, z: cam.z, wx: (f.x - cam.x) / cam.z, wy: (f.y - cam.y) / cam.z } : null;
  };
  // The pinch is measured against how it began, never against the previous frame: the world point that was under
  // the fingers' midpoint at the start stays under the midpoint, and the zoom is the starting zoom times how far
  // the fingers have spread. Nothing accumulates, so closing the fingers again retraces the way in exactly,
  // including after running into a zoom limit.
  const pinchStep = () => {
    pinchDirty = false;
    const vp = viewport(); if (!vp || pts.size !== 2) return;
    if (!grab) { pinchStart(vp); return; }
    const f = fingers(vp); if (f.d <= 0) return;
    const z = allowedZoom(vp, (grab.z * f.d) / grab.d);
    cam.z = z; cam.x = f.x - grab.wx * z; cam.y = f.y - grab.wy * z;
  };
  const flush = () => { if (dirty) { dirty = false; if (pinchDirty) pinchStep(); applyCam(); } };
  const queue = () => { if (!dirty) { dirty = true; requestAnimationFrame(flush); } };
  const glide = (t: number) => {
    if (!inertia) return;
    const dt = Math.min(48, t - inertia.t); inertia.t = t;
    const bx = cam.x + inertia.vx * dt, by = cam.y + inertia.vy * dt;
    cam.x = bx; cam.y = by; applyCam();
    // An edge stops the glide on that axis.
    if (Math.abs(cam.x - bx) > 0.5) inertia.vx = 0;
    if (Math.abs(cam.y - by) > 0.5) inertia.vy = 0;
    const k = Math.exp(-dt / GLIDE_MS); inertia.vx *= k; inertia.vy *= k;
    if (Math.hypot(inertia.vx, inertia.vy) < 0.02) { inertia = null; return; }
    requestAnimationFrame(glide);
  };

  root.addEventListener('pointerdown', (e) => {
    const vp = (e.target as HTMLElement).closest<HTMLElement>('.seamap');
    if (!vp || ui(e.target as HTMLElement)) return;
    if (pts.size === 0) moved = 0;
    // A tap on a sub opens its card: it never starts a drag or aims the beam.
    if ((e.target as HTMLElement).closest('.sea-sub')) { e.stopPropagation(); return; }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); touching = pts.size; vpRect = vp.getBoundingClientRect(); setSeabedGesture(true);
    tween = null; inertia = null; // a touch takes the camera back from any glide
    vel.x = vel.y = 0; vel.t = performance.now(); grab = null;
    if (pts.size === 2) { const v = viewport(); if (v) pinchStart(v); }
    vp.classList.add('dragging');
  });
  window.addEventListener('pointermove', (e) => {
    const prev = pts.get(e.pointerId); if (!prev) return;
    const vp = viewport(); if (!vp) return;
    if (pts.size === 1) {
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y, now = performance.now(), dt = Math.max(1, now - vel.t);
      cam.x += dx; cam.y += dy;
      // Recent speed in px/ms, smoothed, for the glide after release.
      const w = Math.min(1, dt / 60); vel.x += (dx / dt - vel.x) * w; vel.y += (dy / dt - vel.y) * w; vel.t = now;
      moved += Math.abs(dx) + Math.abs(dy);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      queue();
    } else if (pts.size === 2) {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      // Each finger reports on its own; the pinch is worked out once per frame from both, so a half-updated pair
      // never nudges the map sideways.
      pinchDirty = true; moved += 10; queue();
    }
  });
  const end = (e: PointerEvent) => {
    const had = pts.size, was = pts.delete(e.pointerId); grab = null; touching = pts.size;
    if (!was) return;
    // Lifting one of two fingers hands the drag to the other without a jump or a fling.
    const idle = performance.now() - vel.t; // a finger that stopped before lifting does not fling the map
    vel.t = performance.now(); if (had > 1) vel.x = vel.y = 0;
    if (!pts.size) {
      setSeabedGesture(false);
      viewport()?.classList.remove('dragging');
      flush();
      const speed = Math.hypot(vel.x, vel.y);
      if (had === 1 && e.type === 'pointerup' && speed > 0.15 && idle < 90 && !reducedMotion()) {
        const cap = Math.min(1, 4 / speed);
        inertia = { vx: vel.x * cap, vy: vel.y * cap, t: performance.now() };
        requestAnimationFrame(glide);
      }
    }
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);

  root.addEventListener('wheel', (e) => {
    const vp = (e.target as HTMLElement).closest<HTMLElement>('.seamap'); if (!vp || ui(e.target as HTMLElement)) return;
    e.preventDefault(); tween = null; inertia = null;
    const r = vp.getBoundingClientRect();
    zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });

  // Capture phase: runs before the app's own click handler.
  root.addEventListener('click', (e) => {
    const el = e.target as HTMLElement;
    const ctrl = el.closest<HTMLElement>('[data-sea]');
    if (ctrl) {
      const vp = viewport(); if (!vp) { e.stopPropagation(); return; }
      const act = ctrl.dataset.sea;
      // Coordinate jump: the chip opens the panel; Go / the Citadel shortcut glide there and let the app open the card.
      if (act === 'coord') {
        e.stopPropagation();
        jump.open = !jump.open; jump.err = ''; jump.note = '';
        if (jump.open) { const v = viewCoord(vp); jump.x = String(v.X); jump.y = String(v.Y); }
        syncJump(vp); return;
      }
      if (act === 'go' || act === 'jcit') {
        const X = act === 'jcit' ? GRID / 2 : Number(jump.x), Y = act === 'jcit' ? GRID / 2 : Number(jump.y);
        if (act === 'go') {
          const bad = jumpError();
          if (bad) { e.stopPropagation(); jump.err = bad; jump.note = ''; syncJump(vp); return; }
        }
        jump.open = false; jump.err = ''; jump.note = '';
        locateCoord(X, Y); pingCoord(X, Y);
        const cit = X === GRID / 2 && Y === GRID / 2 ? citadelTile(state()) : undefined;
        handOff(ctrl, 'seltile', cit ? cit.id : `spot:${X},${Y}`);
        return;
      }
      e.stopPropagation();
      if (act === 'hint') { hintOff = true; try { globalThis.localStorage?.setItem(HINT_KEY, '1'); } catch { /* private mode: closed for this visit only */ } ctrl.closest('.sea-hint')?.remove(); return; }
      if (act === 'jcopy') {
        // Copies what is typed when it is a valid coordinate, else the centre of the view.
        const c = jumpError() ? viewCoord(vp) : { X: Number(jump.x), Y: Number(jump.y) }, text = coordText(c);
        jump.err = '';
        const done = (ok: boolean) => { jump.note = ok ? `Copied ${text}. Paste it in chat.` : `Copy this: ${text}`; const v = viewport(); if (v && jump.open) syncJump(v); };
        try { void navigator.clipboard.writeText(text).then(() => done(true), () => done(false)); } catch { done(false); }
        return;
      }
      if (act === 'star' || act === 'jmark') {
        const m = markAt();
        if (m) { jump.open = false; locateCoord(m.X, m.Y); pingCoord(m.X, m.Y); }
        else { setMark(viewCoord(vp)); jump.note = 'Bookmarked'; }
        syncJump(vp); return;
      }
      if (act === 'jmarkset') { setMark(viewCoord(vp)); jump.note = 'Bookmark moved'; syncJump(vp); return; }
      if (act === 'jhome') { jump.open = false; const h = tilePos(homeTile(state().world)); camTo(h.x, h.y, Math.max(cam.z, TACT_Z)); syncJump(vp); return; }
      const c = probePos(vp);
      if (act === 'home') { const h = tilePos(homeTile(state().world)); camTo(h.x, h.y, Math.max(cam.z, STRAT_Z + 0.2)); }
      // the globe: out to the whole trench (the strategic world map), or from there back in where you are looking
      else if (act === 'globe') camTo(c.x, c.y, cam.z > STRAT_Z ? allowedZoom(vp, Z_MIN) : allowedZoom(vp, Math.max(TACT_Z, STRAT_Z + 0.25)), 0.5, 460);
      else if (act === 'scan') void scan(vp);
      else if (act === 'sweep') void sweep(vp);
      else camTo(c.x, c.y, cam.z * (act === 'in' ? 1.6 : 1 / 1.6), 0.5, 300);
      return;
    }
    // RADAR drawer: open / close, filter, LOCATE, clear in place. LAUNCH SUB also lets the app open the target's
    // card, which holds the submarine dispatch.
    const rb = el.closest<HTMLElement>('[data-radar]');
    if (rb) {
      const vp = viewport(); if (!vp) return;
      const a = rb.dataset.radar;
      if (a === 'launch') {
        radar.open = false; located.add(rb.dataset.v!);
        camTo(Number(rb.dataset.rx), Number(rb.dataset.ry), Math.max(cam.z, TACT_Z), 0.32);
        syncRadar(vp);
        return; // no stopPropagation: the app's seltile opens the dispatch card
      }
      e.stopPropagation();
      if (a === 'toggle') { radar.open = !radar.open; if (radar.open) radar.fresh = 0; }
      else if (a === 'filter') radar.filter = (rb.dataset.v as RFilter) ?? 'all';
      else if (a === 'clear') { contacts.map.clear(); saveContacts(); objs.forEach(syncObj); }
      else if (a === 'locate') { radar.open = false; locateContact(rb.dataset.v!, Number(rb.dataset.rx), Number(rb.dataset.ry)); }
      syncRadar(vp);
      return;
    }
    const pop = el.closest<HTMLElement>('.sub-pop');
    if (pop) {
      const b = el.closest<HTMLElement>('[data-subpop]');
      if (b) {
        e.stopPropagation();
        const m = state().marches.find((x) => x.id === pop.dataset.pop);
        if (b.dataset.subpop === 'center' && m) { const t = marchTarget(state(), m, tilePos(homeTile(state().world))); focus(t.x, t.y); }
        subPop = null; pop.remove(); viewport()?.querySelector('.sea-sub.sel')?.classList.remove('sel');
      } else if (el.closest('[data-act="recall"]')) { subPop = null; } // the app runs the recall and re-renders
      else e.stopPropagation();
      return;
    }
    // A hostile sub takes the tap before anything under it: the app opens its Incoming Fleet card.
    if (el.closest('.sea-sub.foe') && el.closest('.seamap')) { if (moved > 6) { e.stopPropagation(); e.preventDefault(); } return; }
    const subEl = el.closest<HTMLElement>('.sea-sub[data-march]');
    if (subEl && el.closest('.seamap')) {
      e.stopPropagation(); e.preventDefault();
      if (moved > 6) return;
      const vp = viewport(); if (!vp || !getState) return;
      const now = syncNow + Math.min(2000, performance.now() - syncWall) * getScale();
      if (subPop === subEl.dataset.march) { subPop = null; vp.querySelector('.sub-pop')?.remove(); }
      else openSubPop(vp, state(), subEl.dataset.march!, now);
      return;
    }
    if (subPop && el.closest('.seamap')) {
      // Tap outside the card closes it; on the map itself that tap does nothing else.
      subPop = null; viewport()?.querySelector('.sub-pop')?.remove();
      if (!ui(el) && !el.closest('.sea-hud')) { e.stopPropagation(); e.preventDefault(); return; }
    }
    if (!el.closest('.seamap') || ui(el)) return;
    if (moved > 6) { e.stopPropagation(); e.preventDefault(); return; }
    // Anything on the map with an action of its own (a biome name, a card button) takes the tap as it is: the seabed
    // under it is not selected as well.
    const own = el.closest<HTMLElement>('[data-act]');
    if (own && !own.classList.contains('seamap') && own.dataset.act !== 'seltile') return;
    // World map: tapping a pin glides in to the tactical view on it (and the app opens its action card).
    const ob = el.closest<HTMLElement>('.sea-obj[data-x]');
    if (ob?.dataset.act === 'seltile') tappedSel = ob.dataset.v || null;
    if (ob && cam.z < STRAT_Z) camTo(Number(ob.dataset.x), Number(ob.dataset.y), TACT_Z, 0.32, 700);
    // Relocation preview: a tap on a dome, monster, node or vent places the footprint on it (it will show red).
    if (placing && ob && cam.z >= STRAT_Z) { const c = toCoord(Number(ob.dataset.x), Number(ob.dataset.y)); handOff(ob, 'seltile', `spot:${c.X},${c.Y}`); }
    const floor0 = el.closest<HTMLElement>('.seamap');
    // A near miss on a moving hostile sub (within FOE_HIT_PX of its centre) still counts as a tap on it, ahead of the
    // pins and the seabed: no clicking through a sub to the Dead Zone card underneath.
    if (floor0 && !el.closest('[data-act="seltile"]')) {
      const id = foeAt(floor0, e.clientX, e.clientY);
      if (id) { handOff(floor0, 'foefleet', id); return; }
    }
    const floor = el.closest<HTMLElement>('[data-act="seafloor"]');
    // A Strata Pocket (drawn on the pocket canvas, under the pins): a tap on one picks it, as a tap on a pin does.
    if (floor && !ob && !el.closest('[data-act="seltile"]')) {
      const r = floor.getBoundingClientRect(), at = tapWorld(r, e.clientX, e.clientY), pk = pocketAt(at.x, at.y);
      if (pk) {
        if (cam.z < STRAT_Z) camTo(pk.x, pk.y, TACT_Z, 0.32, 700);
        const c = toCoord(pk.x, pk.y);
        handOff(floor, 'seltile', placing ? `spot:${c.X},${c.Y}` : pk.key);
        return;
      }
    }
    if (floor && !el.closest('[data-act="seltile"]')) {
      const r = floor.getBoundingClientRect(), at = tapWorld(r, e.clientX, e.clientY), wx = at.x, wy = at.y;
      if (jump.open) { jump.open = false; const vp = viewport(); if (vp) syncJump(vp); }
      if (cam.z < STRAT_Z) { e.stopPropagation(); return; }
      // Hand the app's click handler a selection: a tap beside an open target card closes it; otherwise the tap
      // picks that spot of seabed (its coordinates, ring, and a dome teleport).
      const c = toCoord(wx, wy), size = Number(floor.querySelector<HTMLElement>('.sea-world')?.dataset.size ?? 0);
      const edge = (n: number) => Math.max(0, Math.min(GRID - 1, n));
      handOff(floor, 'seltile', placing ? `spot:${edge(c.X)},${edge(c.Y)}` : (selKey && !parseSpot(selKey)) || wx < 0 || wy < 0 || wx > size || wy > size ? '' : `spot:${c.X},${c.Y}`);
    }
  }, true);

  // Coordinate jump fields: digits only, kept here across re-renders; Enter goes.
  root.addEventListener('input', (e) => {
    const f = e.target as HTMLInputElement, k = f.dataset?.jump as 'x' | 'y' | undefined; if (!k) return;
    // A pasted pair ("45, 62", "X 45 Y 62") fills both fields.
    const both = parseCoords(f.value);
    if (both) { jump.x = String(both.X).slice(0, 3); jump.y = String(both.Y).slice(0, 3); jump.err = ''; const vp = viewport(); if (vp) { syncJump(vp); vp.querySelector<HTMLInputElement>('[data-jump="y"]')?.focus(); } return; }
    f.value = f.value.replace(/\D/g, '').slice(0, 3); jump[k] = f.value;
  });
  // Keyboard: Enter / Space on a focused sub opens its card; Escape closes it.
  root.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (t.dataset?.jump) {
      if (e.key === 'Enter') { e.preventDefault(); t.blur(); viewport()?.querySelector<HTMLElement>('[data-sea="go"]')?.click(); }
      else if (e.key === 'Escape') { jump.open = false; const vp = viewport(); if (vp) syncJump(vp); }
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && t.classList?.contains('sea-sub')) { e.preventDefault(); moved = 0; t.click(); }
    else if (e.key === 'Escape' && subPop) { subPop = null; viewport()?.querySelector('.sub-pop')?.remove(); }
  });

  window.addEventListener('resize', () => applyCam());
}
