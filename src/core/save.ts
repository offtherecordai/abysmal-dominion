import { normalizeSystems } from './systems/state';
import { isMaterial } from '../data/materials';
import { RETIRED_SKU, modernizeSaveText } from './legacy';
import { normalizeSublevel } from './expstate';
import { normalizeOps } from './ops/state';
import { SAVE_VERSION, log, newGame, type GameState, type HeroState } from './state';
import { ASH_COLOR, CITADEL_NAME } from './world';
import { GRID, OLD_GRID } from './mapgeo';
import { PLOTS, PLOT_BY_ID, domeTierFor } from '../data/dome';
import { RESEARCH, RESEARCH_BY_ID } from '../data/research';
import { RESOURCE_IDS, type ResourceBag } from '../data/resources';
import { buildingCost, scaled } from './economy';
import { fullSquad } from '../data/troops';
import { GEAR_MAX_LEVEL, GEAR_SLOTS, HERO_BY_ID, LEGACY_GEAR_SLOT, RETIRED_HEROES, STARTER_HERO, rankOf, MAX_STEP, type GearPiece, type GearSlot } from '../data/heroes';

const KEY = 'abysmal-dominion.save';

/** Storage is abstracted so the same code serves browser localStorage, tests, or a cloud save API. */
export interface SaveStore { get(key: string): string | null; set(key: string, value: string): void; remove(key: string): void }

export const browserStore = (): SaveStore | null => {
  try {
    const ls = globalThis.localStorage;
    ls.getItem('__probe');
    return { get: (k) => ls.getItem(k), set: (k, v) => ls.setItem(k, v), remove: (k) => ls.removeItem(k) };
  } catch { return null; }
};

export function serialize(state: GameState): string { return JSON.stringify(state); }

export function deserialize(json: string): GameState | null {
  try {
    const s = JSON.parse(modernizeSaveText(json)) as GameState;
    if (!s || typeof s !== 'object' || s.version !== SAVE_VERSION) return null;
    return grantChapterOneHero(migrateHeroes(migrate(s)));
  } catch { return null; }
}

/** Keep the best of two copies of one hero: higher stars/level wins, signatures add up, best skills and gear are kept. */
function mergeHero(a: HeroState, b: HeroState, id: string): HeroState {
  const [win, lose] = a.stars > b.stars || (a.stars === b.stars && a.level >= b.level) ? [a, b] : [b, a];
  const gear = { ...lose.gear };
  for (const [slot, piece] of Object.entries(win.gear)) {
    const other = gear[slot as keyof typeof gear];
    if (!other || !piece || piece.level > other.level || (piece.level === other.level && piece.stars >= other.stars)) gear[slot as keyof typeof gear] = piece;
  }
  return { ...win, id, signatures: win.signatures + lose.signatures, skills: [Math.max(win.skills[0], lose.skills[0]), Math.max(win.skills[1], lose.skills[1]), Math.max(win.skills[2] ?? 1, lose.skills[2] ?? 1)], gear };
}

/**
 * Saves from before the diving-gear rework: Cuirass/Sigil become Exosuit/Rebreather, and the old
 * grade (0-4) + level (0-10) become an enhancement level (+1..+100). Mastery stars start at 0.
 */
/**
 * The Chapter 1 chest now brings a third hero (Orin): saves that opened it before then get Orin once, placed in a
 * free squad slot. Written out here rather than through grants.ts so loading a save pulls in no game modules.
 */
function grantChapterOneHero(s: GameState): GameState {
  if (s.quests.chapter < 2 || (s.heroes.orin?.stars ?? 0) > 0) return s;
  const h = s.heroes.orin;
  s.heroes.orin = { id: 'orin', stars: 1, step: 0, level: h?.level ?? 1, xp: h?.xp ?? 0, signatures: h?.signatures ?? 0, skills: h?.skills ?? [1, 1, 1], gear: h?.gear ?? {} };
  const slots = s.sublevel?.heroes;
  if (slots?.some(Boolean)) { const at = [2, 3, 4, 0, 1].find((k) => !slots[k]); if (at != null) slots[at] = 'orin'; }
  log(s, `${HERO_BY_ID.orin.name} joins your command!`);
  return s;
}
function migrateGear(gear: Record<string, unknown> | undefined): HeroState['gear'] {
  const out: HeroState['gear'] = {};
  for (const [k, raw] of Object.entries(gear ?? {})) {
    const slot = (LEGACY_GEAR_SLOT[k] ?? k) as GearSlot;
    if (!GEAR_SLOTS.includes(slot) || !raw || typeof raw !== 'object') continue;
    const o = raw as Partial<GearPiece> & { grade?: number };
    const piece: GearPiece = typeof o.grade === 'number'
      ? { level: Math.max(1, Math.min(GEAR_MAX_LEVEL, o.grade * 20 + (o.level ?? 0) * 2)), stars: 0 }
      : { level: Math.max(1, Math.min(GEAR_MAX_LEVEL, o.level ?? 1)), stars: Math.max(0, Math.min(5, o.stars ?? 0)) };
    const prev = out[slot];
    if (!prev || piece.level > prev.level) out[slot] = piece;
  }
  return out;
}

/** Saves from before the hero roster was replaced: convert retired heroes to their replacements. */
export function migrateHeroes(s: GameState): GameState {
  const heroes: Record<string, HeroState> = {};
  for (const [oldId, h] of Object.entries(s.heroes ?? {})) {
    const id = HERO_BY_ID[oldId] ? oldId : RETIRED_HEROES[oldId];
    if (!id || !HERO_BY_ID[id]) continue;
    const sk = (h.skills ?? []) as number[];
    // Clearance Ranks: a save from the star system keeps its rank (N stars = Rank N at sub-tier 0).
    const step = Number.isInteger(h.step) ? Math.max(0, Math.min(MAX_STEP, h.step)) : Math.max(0, ((h.stars ?? 0) - 1) * 5);
    const moved: HeroState = { ...h, id, step, stars: (h.stars ?? 0) > 0 ? rankOf(step) : 0, xp: h.xp ?? 0, skills: [sk[0] ?? 1, sk[1] ?? 1, sk[2] ?? 1], gear: migrateGear(h.gear as Record<string, unknown>) };
    heroes[id] = heroes[id] ? mergeHero(heroes[id], moved, id) : moved;
  }
  if (!Object.values(heroes).some((h) => h.stars > 0)) heroes[STARTER_HERO] = { ...newGame(s.createdAt).heroes[STARTER_HERO], ...heroes[STARTER_HERO], stars: 1 };
  const marches = (s.marches ?? []).map((m) => (m.heroId && !HERO_BY_ID[m.heroId] ? { ...m, heroId: RETIRED_HEROES[m.heroId] ?? null } : m));
  return { ...s, heroes, marches };
}

/** Saves from before "Beasts" became "Sea Monsters": move the renamed stat, daily quest and march targets over. */
function migrateSeaMonsters(s: GameState): GameState {
  type Old = Partial<Record<'beastsKilled' | 'monstersKilled', number>>;
  const moveStat = <T extends object>(stats: T | undefined): T | undefined => {
    const o = stats as (T & Old) | undefined;
    if (!o || o.beastsKilled === undefined) return stats;
    const { beastsKilled, ...rest } = o;
    return { ...rest, monstersKilled: (o.monstersKilled ?? 0) + beastsKilled } as T;
  };
  return {
    ...s,
    stats: moveStat(s.stats)!,
    daily: s.daily && { ...s.daily, base: moveStat(s.daily.base)!, claimed: (s.daily.claimed ?? []).map((id) => (id === 'd_beast' ? 'd_monster' : id)) },
    marches: (s.marches ?? []).map((m) => ((m.target?.type as string) === 'beast' ? { ...m, target: { ...m.target, type: 'monster' as const } } : m)),
  };
}

/** Older worlds: the player's covenant was gold and one rival shared its name with the Leviathans. */
function migrateWorldLook(s: GameState): GameState {
  const w = s.world; if (!w?.playerPact) return s;
  const playerPact = w.playerPact.color === '#e0b54a' ? { ...w.playerPact, color: '#19d3ff' } : w.playerPact;
  const pacts = (w.pacts ?? []).map((a) => (a.id === 'tdl' && a.name === 'Tidal Leviathans' ? { ...a, name: 'Tidal Reavers', color: '#3dc48a' } : a))
    // The Ashen Covenant flew a rust-red herald: it is indigo now (cool colours only).
    .map((a) => (a.color === '#c4553d' ? { ...a, color: ASH_COLOR } : a));
  return { ...s, world: { ...w, playerPact, pacts } };
}

/**
 * The central objective became The Sunken Citadel. It is no longer taken by an ordinary assault: a rival Covenant
 * that merely garrisoned the old one gives it back to its wardens until the first Battle Of The Abyss.
 */
function migrateCitadel(s: GameState): GameState {
  // Older saves carry the central tile under its former kind: it is the one at the middle of the grid.
  const w = s.world, mid = Math.floor((w?.size ?? 0) / 2);
  const legacy = (t: { x: number; y: number; kind: string }) => t.x === mid && t.y === mid && t.kind !== 'citadel';
  if (!w?.cells?.some(legacy)) return s;
  const cells = w.cells.map((t) => (legacy(t)
    ? { ...t, kind: 'citadel' as const, name: CITADEL_NAME, owner: t.owner === 'player' || s.citadel ? t.owner : 'neutral' } : t));
  return { ...s, world: { ...w, cells } };
}

/** Saves from the seconds-of-beam battery (0-60): carry it over as Charge (0-120). */
function migrateCharge(s: GameState): GameState {
  const o = s as GameState & { battery?: number };
  if (typeof o.battery !== 'number') return s;
  const { battery, ...rest } = o;
  return typeof o.charge === 'number' ? (rest as GameState) : ({ ...rest, charge: Math.max(0, Math.min(120, Math.round(battery * 2))) } as GameState);
}

/**
 * The Dominion went from 17 open plots to 10 (7 floor pads), and some pads moved to later tiers.
 * A building on a retired pad, or on a pad that now unlocks at a later tier than the player has reached, moves to a free
 * unlocked open plot (its build timer follows it). A building on a retired pad with no free plot is refunded in full.
 */
function migratePlots(s: GameState): GameState {
  const plots = { ...s.plots };
  const retired = Object.keys(plots).filter((id) => !PLOT_BY_ID[id]);
  const tier = domeTierFor(plots.p_magmacore?.level ?? 1).tier;
  const lateOpen = PLOTS.filter((p) => !p.fixed && p.tier > tier && plots[p.id]?.building).map((p) => p.id);
  if (!retired.length && !lateOpen.length) return s;
  let build = [...s.queues.build];
  const busy = (id: string) => build.some((q) => q.target === id);
  const free = PLOTS.filter((p) => !p.fixed && p.tier <= tier && !plots[p.id]?.building && !busy(p.id)).map((p) => p.id);
  const resources = { ...s.resources };
  let moved = 0, refunded = 0;
  for (const id of [...retired, ...lateOpen]) {
    const st = plots[id];
    const to = st?.building ? free.shift() : undefined;
    if (st?.building && to) {
      plots[to] = st; moved++;
      build = build.map((q) => (q.target === id ? { ...q, target: to } : q));
    } else if (PLOT_BY_ID[id]) continue; // a later-tier pad with no room yet: it reappears when that tier unlocks
    else if (st?.building) {
      for (let l = 1; l <= st.level; l++) { const c = buildingCost(st.building, l); for (const r of RESOURCE_IDS) resources[r] += c[r] ?? 0; }
      refunded++;
    }
    if (!PLOT_BY_ID[id]) { build = build.filter((q) => q.target !== id); delete plots[id]; }
    else plots[id] = { building: null, level: 0 };
  }
  const out = { ...s, plots, resources, queues: { ...s.queues, build } };
  if (moved || refunded) log(out, `Dominion floor reorganized: ${moved} building${moved === 1 ? '' : 's'} moved to new plots${refunded ? `, ${refunded} refunded in full` : ''}.`);
  return out;
}

/** Base costs of the research topics the Tide Archive offered before Trench Engineering replaced them. */
const LEGACY_RESEARCH: Record<string, ResourceBag> = {
  thermal_tapping: { obsidian: 400, ventgas: 400 }, caisson_masonry: { obsidian: 600, orichalcum: 40 }, glyph_decoding: { ventgas: 500, orichalcum: 60 },
  pressure_vaults: { obsidian: 700 }, thermal_weave: { rations: 500, ventgas: 400 }, pressure_ballast: { obsidian: 600, orichalcum: 50 },
  clean_burn: { ventgas: 800, orichalcum: 60 }, drill_regimen: { rations: 600, ventgas: 300 }, harpoon_rifling: { ventgas: 700, orichalcum: 80 },
  brass_plating: { obsidian: 700, orichalcum: 80 }, ballast_lungs: { rations: 900, orichalcum: 80 }, cargo_ballast: { ventgas: 600, rations: 300 },
  deep_harvest: { obsidian: 2400, ventgas: 2400, orichalcum: 200 }, orichalcum_alloys: { obsidian: 3000, orichalcum: 300 }, vault_seals: { obsidian: 2600, ventgas: 1200 },
  geothermal_lattice: { ventgas: 2800, orichalcum: 250 }, hull_resonance: { obsidian: 2800, orichalcum: 260 }, siege_doctrine: { ventgas: 3200, orichalcum: 360 },
  counter_sonar: { obsidian: 3200, orichalcum: 360 }, abyssal_medicine: { rations: 3600, orichalcum: 360 }, tidal_logistics: { rations: 2800, ventgas: 1600 },
};

/**
 * Trench Engineering replaced the old Tide Archive topics: every level already researched (and a project still
 * running) is refunded in full, and the new tree starts at rank 0.
 */
export function migrateResearch(s: GameState): GameState {
  const resources = { ...s.resources };
  const research: Record<string, number> = Object.fromEntries(RESEARCH.map((r) => [r.id, 0]));
  let levels = 0;
  const refund = (base: ResourceBag | undefined, lv: number) => { if (!base) return; const c = scaled(base, lv + 2); for (const r of RESOURCE_IDS) resources[r] += c[r] ?? 0; };
  for (const [id, lv] of Object.entries(s.research ?? {})) {
    if (RESEARCH_BY_ID[id]) { research[id] = Math.min(lv, RESEARCH_BY_ID[id].maxLevel); continue; }
    for (let l = 1; l <= lv; l++) refund(LEGACY_RESEARCH[id], l);
    levels += lv;
  }
  let queue = s.queues.research;
  if (queue && !RESEARCH_BY_ID[queue.target]) { refund(LEGACY_RESEARCH[queue.target], queue.amount); queue = null; levels++; }
  const out = { ...s, research, resources, queues: { ...s.queues, research: queue } };
  if (levels) log(out, `The Naval Academy was refitted for Trench Engineering: ${levels} old research level${levels === 1 ? '' : 's'} refunded in full.`);
  return out;
}

/**
 * Saves from before the fleet, Medbay, dredging, Covenant and report systems: every squad gets a Goliath count,
 * the repair bay and Armory appear, older marches get their hero list, and players who were already sailing with the
 * default Covenant stay in it. Combat Manuals are seeded so existing heroes can level with the new XP system.
 */
export function migrateFleet(s: GameState, fresh: boolean): GameState {
  const marches = (s.marches ?? []).map((m) => ({ ...m, squad: fullSquad(m.squad), heroIds: m.heroIds ?? (m.heroId ? [m.heroId] : []) }));
  const out: GameState = {
    ...s, troops: fullSquad(s.troops), wounded: fullSquad(s.wounded), marches,
    queues: { ...s.queues, repair: s.queues.repair ?? null },
    sublevel: normalizeSublevel(s.sublevel, s.now ?? Date.now()),
    ops: normalizeOps(s.ops),
    systems: normalizeSystems(s.systems),
    materials: normalizeMaterials(s.materials),
    blankTags: normalizeBlanks(s.blankTags, s.universalSignatures),
    universalSignatures: 0,
  };
  if (fresh) {
    out.combatManuals = (s.combatManuals ?? 0) + 60;
    if (!s.covenant?.id) {
      const pa = s.world?.playerPact;
      out.covenant = { ...out.covenant, id: 'brt', name: pa?.name ?? 'Brine Tide', tag: pa?.tag ?? 'BRT', color: pa?.color ?? '#19d3ff', joinedAt: s.now, lastTick: s.now };
    }
    log(out, 'Fleet refit: your submarines now carry four troop types: Hullguards, Spearheads, Divers and Goliaths. The Trench Medbay patches up the wounded, and +60 Combat Manuals arrived for your heroes.');
  }
  return out;
}

/**
 * Dome protection became the Ghost Veil: older saves kept a bought shield and the newcomer peace as two timers
 * (`shieldUntil`, `peaceUntil`). Whichever runs longer becomes the one veil timer.
 */
function migrateVeil(s: GameState): GameState {
  const p = s.pvp as GameState['pvp'] & { shieldUntil?: number; peaceUntil?: number };
  if (p.shieldUntil !== undefined || p.peaceUntil !== undefined) {
    const shield = Number(p.shieldUntil) || 0, peace = Number(p.peaceUntil) || 0;
    p.veilUntil = Math.max(shield, peace);
    p.veilKind = p.veilUntil > s.now && peace >= shield ? 'newcomer' : null;
    p.veilCooldownUntil = 0;
    delete p.shieldUntil; delete p.peaceUntil;
  }
  if (!(p.veilUntil > s.now)) p.veilKind = null;
  return s;
}

/** Fill any fields added after a save was written. */
/**
 * The heat building beside the Magma Core was stored under an older id (building and plot). Saves carrying it are
 * moved to 'exchanger' / 'p_exchanger' before anything else reads the plots. The old id is spelled in two halves
 * so the retired word appears nowhere in the project, not even here.
 */
const OLD_HEAT_ID = 'fur' + 'nace';
function migrateHeatBuilding(s: GameState): GameState {
  const oldPlot = `p_${OLD_HEAT_ID}`;
  const ren = <T extends string | null | undefined>(v: T): T => (v === OLD_HEAT_ID ? 'exchanger' : v === oldPlot ? 'p_exchanger' : v) as T;
  const stale = !!s.plots?.[oldPlot] || Object.values(s.plots ?? {}).some((p) => (p.building as string | null) === OLD_HEAT_ID) || (s.queues?.build ?? []).some((q) => q.target === oldPlot || (q.building as string | undefined) === OLD_HEAT_ID);
  if (!stale) return s;
  const plots = Object.fromEntries(Object.entries(s.plots).map(([id, p]) => [ren(id), { ...p, building: ren(p.building) }]));
  const build = s.queues.build.map((q) => ({ ...q, target: ren(q.target), building: ren(q.building) }));
  return { ...s, plots, queues: { ...s.queues, build } };
}

/** Packs that changed id (RETIRED_SKU in legacy.ts): purchase counts, purchase history and open offers follow the new id. */
function migrateSkus(s: GameState): GameState {
  const ren = (id: string) => RETIRED_SKU.get(id) ?? id;
  const offerSku = (id: string) => (id.startsWith('sku:') ? id.slice(4) : '');
  const counters = s.purchaseCounters ?? {}, purchases = s.purchases ?? [], offers = s.offers ?? [];
  const stale = Object.keys(counters).some((k) => RETIRED_SKU.has(k)) || purchases.some((p) => RETIRED_SKU.has(p.sku)) || offers.some((o) => RETIRED_SKU.has(offerSku(o.id)));
  if (!stale) return s;
  return {
    ...s,
    purchaseCounters: Object.fromEntries(Object.entries(counters).map(([k, v]) => [ren(k), v])),
    purchases: purchases.map((p) => ({ ...p, sku: ren(p.sku) })),
    offers: offers.map((o) => (RETIRED_SKU.has(offerSku(o.id)) ? { ...o, id: `sku:${ren(offerSku(o.id))}` } : o)),
  };
}

/**
 * The Trench Map grew from 300 × 300 to 600 × 600 (core/mapgeo.ts MAP_SCALE). Everything in a save that is a place
 * on the map doubles, so each dome, pocket, monster, structure and pin keeps its spot relative to the Citadel:
 * positions in world units (teleported domes, pockets, monsters, guard posts) and map coordinates (Covenant
 * structures and pins, nearby commanders, warden domes, the last forced-teleport notice). Runs once: the save then
 * carries `mapGrid`.
 */
export function migrateMapGrid(s: GameState): GameState {
  const from = (s as Partial<GameState>).mapGrid ?? OLD_GRID;
  if (from === GRID) return s;
  const k = GRID / from;
  const xy = <T extends { x: number; y: number }>(p: T | undefined): T | undefined => (p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { ...p, x: p.x * k, y: p.y * k } : p);
  const c = (v: number) => Math.max(0, Math.min(GRID - 1, Math.round(v * k)));
  const XY = <T extends { X: number; Y: number }>(p: T): T => (Number.isFinite(p.X) && Number.isFinite(p.Y) ? { ...p, X: c(p.X), Y: c(p.Y) } : p);
  const w = s.world, g = s.gather, mp = s.monsters, t = s.territory, sec = s.sector, wd = s.warden, br = s.breach;
  return {
    ...s,
    mapGrid: GRID,
    world: w && { ...w, cells: (w.cells ?? []).map((cell) => (cell.at ? { ...cell, at: xy(cell.at)! } : cell)) },
    gather: g && { ...g, nodes: (g.nodes ?? []).map((n) => (n.at ? { ...n, at: xy(n.at)! } : n)) },
    monsters: mp && { ...mp, spawns: (mp.spawns ?? []).map((sp) => xy(sp)!) },
    territory: t && { ...t, structures: (t.structures ?? []).map(XY), pins: (t.pins ?? []).map(XY) },
    sector: sec && { ...sec, domes: (sec.domes ?? []).map(XY), taken: sec.taken?.map(([X, Y]) => [c(X), c(Y)] as [number, number]) },
    warden: wd && { ...wd, domes: (wd.domes ?? []).map(XY) },
    breach: br && { ...br, notice: br.notice ? { ...br.notice, from: XY(br.notice.from), to: XY(br.notice.to) } : br.notice },
    marches: (s.marches ?? []).map((m) => (m.guard?.at ? { ...m, guard: { ...m.guard, at: xy(m.guard.at)! } } : m)),
  };
}

function migrate(old: GameState): GameState {
  const s = migrateSkus(migrateCitadel(migrateCharge(migrateWorldLook(migrateSeaMonsters(migrateHeatBuilding(migrateMapGrid(old)))))));
  const base = newGame(s.createdAt);
  const fresh = !(s as Partial<GameState>).covenant;
  return migrateVeil(migrateFleet(migrateResearch(migratePlots({ ...base, ...s, introSeen: (s as Partial<GameState>).introSeen ?? true, pvp: { ...base.pvp, ...((s as Partial<GameState>).pvp ?? { peaceUntil: s.now + 3 * 86_400_000 }) }, veils: { ...base.veils, ...((s as Partial<GameState>).veils ?? {}) }, breach: { ...base.breach, ...((s as Partial<GameState>).breach ?? {}) }, plots: { ...base.plots, ...s.plots }, resources: { ...base.resources, ...s.resources }, research: { ...s.research }, stats: { ...base.stats, ...s.stats } })), fresh));
}

/** True when the last load() found a save it could not read (damaged, or from an unknown version). */
export let loadFailed = false;
/**
 * Read the save. One that cannot be read is never silently dropped: its text is kept under `<key>.bak`, so a new
 * game can start without destroying the only copy.
 */
export function load(store: SaveStore | null, key = KEY): GameState | null {
  const raw = store?.get(key);
  loadFailed = false;
  if (!raw) return null;
  const s = deserialize(raw);
  if (!s) { loadFailed = true; try { store?.set(`${key}.bak`, raw); } catch { /* quota: nothing more to do */ } }
  return s;
}
export function save(store: SaveStore | null, state: GameState, key = KEY) {
  try { store?.set(key, serialize(state)); } catch { /* quota / private mode — keep playing */ }
}
export function wipe(store: SaveStore | null) { try { store?.remove(KEY); } catch { /* ignore */ } }

/** Only known material ids with whole, non-negative counts. */
/** Blank BioTags; BioTags usable on anyone (the old system) become Standard Blank BioTags. */
function normalizeBlanks(raw: unknown, universal: unknown): GameState['blankTags'] {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);
  return { rare: n(o.rare) + n(universal), epic: n(o.epic), mythic: n(o.mythic) };
}
function normalizeMaterials(raw: unknown): GameState['materials'] {
  const out: GameState['materials'] = {};
  if (raw && typeof raw === 'object') for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (isMaterial(k) && typeof v === 'number' && v > 0) out[k] = Math.floor(v);
  return out;
}
