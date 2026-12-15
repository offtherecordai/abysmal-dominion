import { isCreator, isCreatorSkin } from './creator';
import { badgePct } from './covorder';
import { outpostPct } from './outposts';
import { classMods } from './systems/bonuses';
import { hullGate } from './drydock';
import type { SubClass } from '../data/submarines';
import { ALLIED_BLOCK, ownerTag, standing } from './accord';
import { SURGE_NODE, isSurgeNode } from './storm';
import { BUILDINGS, OPEN_PLOT_BUILDINGS, type BuildingId } from '../data/buildings';
import { huntTarget, spawnById, spawnDef } from './spawns';
import { SEA_MONSTERS, bountiesFor } from '../data/content';
import * as X from './sublevel';
import { DOME_TIERS, PLOT_BY_ID, domeTierFor, newPlotsAtTier, plotsForTier, type DomeTierDef } from '../data/dome';
import { HEROES, HERO_BY_ID } from '../data/heroes';
import { RESEARCH_BY_ID } from '../data/research';
import type { ResourceBag } from '../data/resources';
import { TROOPS, TROOP_CLASSES, emptySquad, squadCargo, squadSize, type Squad, type TroopClass } from '../data/troops';
import { PASS_TRACK, passLevel } from '../monetization/seasonPass';
import { PRESTIGE_DAILY_LOGIN_POINTS, prestigePerks } from '../monetization/prestige';
import { armyPower, simulateBattle, type ArmyModifiers } from './combat';
import { fileReport } from './reports';
import { NODE_NAME, NODE_RES, cutDredge, gatherRate, nodeById, nodeMarch, nodeTravel, occupantAt } from './gather';
import {
  addWounded, buildingCost, buildingTime, canAfford, covenantBonus, domeTier, gatherBonus, healCost, hospitalCap, level, marchTravel, maxTrainBatch, magmaCoreLevel, repairTime,
  researchBonus, researchCost, researchTime, shortfall, spend, staminaCap, trainCost, trainTime, troopTier,
  CELL_CHARGE, HEAVY_CHARGE, REFILL_CHARGE, SCAN_COST, SWEEP_COST, refillInfo, utcDay,
} from './economy';
import { applyGrants } from './grants';
import { heroPower, isRecruited } from './heroes';
import { award, passXp } from './progress';
import { maybeTrigger } from '../monetization/offers';
import { DAY, HOUR, MARCH_PACK_MAX, PERMANENT, dayIndex, log, uid, type GameState, type March, type QueueItem } from './state';
import { canAttackTile, tileById, travelSeconds } from './world';
import { VEIL_BOUNCE, hostileTile, shatterVeil, tileVeil, veilGate } from './veil';
import { citadelAllies, citadelGate } from './citadel';
import { reignPct } from './reign';

export type ActionResult = { ok: true } | { ok: false; reason: string; short?: ResourceBag };
const fail = (reason: string, short?: ResourceBag): ActionResult => ({ ok: false, reason, short });
const OK: ActionResult = { ok: true };

// ---------------- Dome & plots ----------------
export const plotUnlocked = (s: GameState, plotId: string) => PLOT_BY_ID[plotId].tier <= domeTier(s).tier;
export const builderSlots = (s: GameState) => 1 + (s.builderDroneUntil > s.now ? 1 : 0);
export const hasPermanentDrone = (s: GameState) => s.builderDroneUntil === PERMANENT;

export interface TierPreview { current: DomeTierDef; next: DomeTierDef | null; levelsToGo: number; newPlots: number; newBuildings: BuildingId[] }
export function tierPreview(s: GameState): TierPreview {
  const current = domeTier(s);
  const next = DOME_TIERS.find((t) => t.tier === current.tier + 1) ?? null;
  const plots = next ? newPlotsAtTier(next.tier) : [];
  return {
    current, next, levelsToGo: next ? next.minMagmaCore - magmaCoreLevel(s) : 0, newPlots: plots.length,
    newBuildings: plots.filter((p) => p.fixed).map((p) => p.fixed!),
  };
}

export function buildCheck(s: GameState, plotId: string, building?: BuildingId): ActionResult {
  const def = PLOT_BY_ID[plotId];
  if (!def) return fail('Unknown plot');
  if (!plotUnlocked(s, plotId)) return fail(`Unlocks with Dome Tier ${def.tier} (${domeTierFor(DOME_TIERS[def.tier - 1].minMagmaCore).name})`);
  const plot = s.plots[plotId];
  const b = plot.building ?? def.fixed ?? building;
  if (!b) return fail('Choose a structure for this plot');
  if (!plot.building && !def.fixed && !BUILDINGS[b].openPlot) return fail('Not buildable on an open plot');
  if (s.queues.build.some((q) => q.target === plotId)) return fail('Already under construction');
  const next = plot.level + 1;
  const bd = BUILDINGS[b];
  if (next > bd.maxLevel) return fail('Max level');
  if (b !== 'magmacore' && next > magmaCoreLevel(s)) return fail(`Requires Magma Core Lv ${next}`);
  if (magmaCoreLevel(s) < bd.magmaCoreReq) return fail(`Requires Magma Core Lv ${bd.magmaCoreReq}`);
  if (b === 'magmacore' && next > 1 && level(s, 'exchanger') < Math.min(next - 1, 25)) return fail(`Requires Thermal Exchanger Lv ${next - 1}`);
  if (s.queues.build.length >= builderSlots(s)) return fail('All builders busy');
  const cost = buildingCost(b, next);
  if (!canAfford(s, cost)) return fail('Not enough resources', shortfall(s, cost));
  return OK;
}

export function startBuild(s: GameState, plotId: string, building?: BuildingId): ActionResult {
  const chk = buildCheck(s, plotId, building);
  if (!chk.ok) {
    if (chk.short) maybeTrigger(s, 'resource_shortfall', { short: chk.short });
    if (chk.reason === 'All builders busy') maybeTrigger(s, 'builder_busy', {});
    return chk;
  }
  const plot = s.plots[plotId];
  const b = plot.building ?? PLOT_BY_ID[plotId].fixed ?? building!;
  const next = plot.level + 1;
  spend(s, buildingCost(b, next));
  const t = buildingTime(s, b, next);
  s.queues.build.push({ id: uid('q'), kind: 'build', target: plotId, building: b, amount: next, startAt: s.now, endAt: s.now + t * 1000 });
  log(s, `${plot.level ? 'Upgrading' : 'Constructing'} ${BUILDINGS[b].name} → Lv ${next} (${t >= 3600 ? `${(t / 3600).toFixed(1)}h` : `${Math.round(t / 60) || t + 's'}${t >= 60 ? 'm' : ''}`}).`);
  if (t >= 2 * 3600) maybeTrigger(s, 'long_timer', { seconds: t });
  return OK;
}

export const openPlotChoices = (s: GameState) => OPEN_PLOT_BUILDINGS.filter((b) => magmaCoreLevel(s) >= BUILDINGS[b].magmaCoreReq);
export const unlockedPlots = (s: GameState) => plotsForTier(domeTier(s).tier);

// ---------------- Research ----------------
/** Why a node is still locked (archive missing or too low, prerequisites short), or null once it can be worked on. */
export function researchLock(s: GameState, id: string): string | null {
  const def = RESEARCH_BY_ID[id];
  if (!def) return 'Unknown project';
  const arch = level(s, 'archive');
  if (arch < 1) return 'Build the Naval Academy (Dome Tier 2)';
  if (arch < def.archiveLevel) return `Requires Naval Academy Lv. ${def.archiveLevel}`;
  for (const r of def.requires ?? []) if ((s.research[r.id] ?? 0) < r.level) return `Requires ${RESEARCH_BY_ID[r.id].name} Lv ${r.level}`;
  return null;
}
export function researchCheck(s: GameState, id: string): ActionResult {
  const def = RESEARCH_BY_ID[id];
  if (!def) return fail('Unknown research');
  const lock = researchLock(s, id);
  if (lock) return fail(lock);
  const next = (s.research[id] ?? 0) + 1;
  if (next > def.maxLevel) return fail('Max rank reached');
  if (s.queues.research) return fail('An engineering project is already running');
  const cost = researchCost(id, next);
  if (!canAfford(s, cost)) return fail('Not enough resources', shortfall(s, cost));
  return OK;
}
export function startResearch(s: GameState, id: string): ActionResult {
  const chk = researchCheck(s, id);
  if (!chk.ok) { if (chk.short) maybeTrigger(s, 'resource_shortfall', { short: chk.short }); return chk; }
  const next = (s.research[id] ?? 0) + 1;
  spend(s, researchCost(id, next));
  const t = researchTime(s, id, next);
  s.queues.research = { id: uid('q'), kind: 'research', target: id, amount: next, startAt: s.now, endAt: s.now + t * 1000 };
  log(s, `Trench Engineering started: ${RESEARCH_BY_ID[id].name} Lv ${next}.`);
  s.stats.researchStarted = (s.stats.researchStarted ?? 0) + 1;
  if (t >= 2 * 3600) maybeTrigger(s, 'long_timer', { seconds: t });
  return OK;
}

// ---------------- Training ----------------
export function startTraining(s: GameState, cls: TroopClass, count: number): ActionResult {
  count = Math.floor(count);
  if (count <= 0) return fail('Choose an amount');
  if (s.queues.train) return fail('The Drydock is already commissioning a batch');
  if (level(s, 'barracks') < TROOPS[cls].unlock) return fail(`${TROOPS[cls].name} unlocks at Submarine Drydock Lv ${TROOPS[cls].unlock}`);
  if (count > maxTrainBatch(s)) return fail(`Max batch ${maxTrainBatch(s)}`);
  const cost = trainCost(s, cls, count);
  if (!canAfford(s, cost)) { maybeTrigger(s, 'resource_shortfall', { short: shortfall(s, cost) }); return fail('Not enough resources', shortfall(s, cost)); }
  spend(s, cost);
  const t = trainTime(s, cls, count);
  s.queues.train = { id: uid('q'), kind: 'train', target: cls, amount: count, startAt: s.now, endAt: s.now + t * 1000 };
  log(s, `Commissioning ${count} ${TROOPS[cls].name}s (Hull T${troopTier(s).tier}).`);
  return OK;
}

// ---------------- Hydro-Accelerators & help ----------------
/**
 * A queue slot's lasting name: the plot a build stands on, or the research / training / repair bench. The id of the
 * timer in it can change (the game server re-issues it when its copy of the save replaces the browser's), the slot
 * does not, so a button drawn before the swap still reaches the same timer.
 */
export const queueKey = (q: QueueItem) => (q.kind === 'build' ? `build:${q.target}` : q.kind);
export function findQueueByKey(s: GameState, key: string): QueueItem | null {
  return [...s.queues.build, s.queues.research, s.queues.train, s.queues.repair].find((q): q is QueueItem => !!q && queueKey(q) === key) ?? null;
}
export function findQueue(s: GameState, id: string): QueueItem | null {
  return s.queues.build.find((q) => q.id === id) ?? (s.queues.research?.id === id ? s.queues.research : null) ?? (s.queues.train?.id === id ? s.queues.train : null)
    ?? (s.queues.repair?.id === id ? s.queues.repair : null);
}

// ---------------- Trench Medbay: hull repair ----------------
/** Split a batch of n across the damaged classes in proportion (Hullguards first on ties). */
export function repairBatch(wounded: Squad, n: number): Squad {
  const total = squadSize(wounded), out = emptySquad();
  if (total <= 0 || n <= 0) return out;
  const take = Math.min(total, Math.floor(n));
  let left = take;
  for (const c of TROOP_CLASSES) { out[c] = Math.min(wounded[c] ?? 0, Math.floor(((wounded[c] ?? 0) / total) * take)); left -= out[c]; }
  for (const c of ['ironclad', 'rifleman', 'sapper', 'rally'] as TroopClass[]) { const add = Math.min(left, (wounded[c] ?? 0) - out[c]); out[c] += add; left -= add; }
  return out;
}
export function repairCheck(s: GameState, squad: Squad): ActionResult {
  const n = squadSize(squad);
  if (n <= 0) return fail('Choose subs to repair');
  for (const c of TROOP_CLASSES) if ((squad[c] ?? 0) > (s.wounded[c] ?? 0)) return fail('Not that many damaged subs');
  const cost = healCost(s, n);
  if (!canAfford(s, cost)) return fail('Not enough resources', shortfall(s, cost));
  return OK;
}
/** Put a batch in the repair bay: they come back into service when the timer ends. */
export function startRepair(s: GameState, squad: Squad): ActionResult {
  if (s.queues.repair) return fail('The repair bay is busy');
  const chk = repairCheck(s, squad); if (!chk.ok) return chk;
  const n = squadSize(squad);
  spend(s, healCost(s, n));
  for (const c of TROOP_CLASSES) s.wounded[c] -= squad[c] ?? 0;
  const t = repairTime(s, squad);
  s.queues.repair = { id: uid('q'), kind: 'repair', target: 'medbay', amount: n, squad: { ...emptySquad(), ...squad }, startAt: s.now, endAt: s.now + t * 1000 };
  log(s, `Trench Medbay repairing ${n} damaged sub${n === 1 ? '' : 's'}.`);
  return OK;
}
/** Crystals to repair a batch instantly. */
export const instantRepairCrystals = (s: GameState, squad: Squad) => crystalsToFinish(repairTime(s, squad));
export function instantRepair(s: GameState, squad: Squad): ActionResult {
  const chk = repairCheck(s, squad); if (!chk.ok) return chk;
  const crystals = instantRepairCrystals(s, squad);
  if (s.crystals < crystals) return fail(`Need ${crystals} Crystals`);
  s.crystals -= crystals;
  spend(s, healCost(s, squadSize(squad)));
  for (const c of TROOP_CLASSES) { s.wounded[c] -= squad[c] ?? 0; s.troops[c] += squad[c] ?? 0; }
  log(s, `Instant repair: ${squadSize(squad)} subs back in service.`);
  return OK;
}
// ---------------- Searchlight Charge ----------------
/** Spend Charge on the Searchlight: a Scan (a lit circle round the view) or a SWEEP (long-range 360° ping). Fixed cost, no drain. */
export function useSearchlight(s: GameState, kind: 'scan' | 'sweep'): ActionResult {
  const cost = kind === 'scan' ? SCAN_COST : SWEEP_COST;
  if (s.charge < cost) return fail(`Not enough Oxygen (${kind === 'scan' ? 'Sonar Scan' : 'SWEEP'} needs ${cost} O₂)`);
  s.charge -= cost; s.stats.scans = (s.stats.scans ?? 0) + 1;
  return { ok: true };
}
/** Snap in a Small Battery Cell (+30) or a Heavy Battery Pack (+100). Charge from items may go past the cap. */
export function useBattery(s: GameState, kind: 'cell' | 'pack'): ActionResult {
  if (kind === 'cell') {
    if (s.batteryCells <= 0) return fail('No Small Oxygen Canisters left');
    s.batteryCells--; s.charge += CELL_CHARGE;
  } else {
    if (s.batteryPacks <= 0) return fail('No Large Oxygen Canisters left');
    s.batteryPacks--; s.charge += HEAVY_CHARGE;
  }
  return { ok: true };
}
/** Instant Crystal Refill: +100 Charge. The price climbs with each refill in a UTC day. */
export function crystalRefill(s: GameState): ActionResult {
  const { used, cost } = refillInfo(s);
  if (cost == null) return fail('No Instant Refills left today');
  if (s.crystals < cost) return fail(`Not enough Crystals (${cost} needed)`);
  s.crystals -= cost; s.charge += REFILL_CHARGE;
  s.chargeRefills = { day: utcDay(s.now), count: used + 1 };
  return { ok: true };
}

export function crystalsToFinish(sec: number): number { const m = sec / 60; return Math.max(1, Math.ceil(m <= 60 ? m : 60 + (m - 60) * 0.6)); }
export function useAccelerator(s: GameState, qid: string, minutes: number): ActionResult {
  const q = findQueue(s, qid);
  if (!q) return fail('Queue not found');
  const use = Math.min(minutes, s.acceleratorMinutes, Math.ceil((q.endAt - s.now) / 60000));
  if (use <= 0) return fail('No Hydro-Accelerators — get more in the Shop');
  s.acceleratorMinutes -= use; q.endAt -= use * 60000;
  return OK;
}
export function finishWithCrystals(s: GameState, qid: string): ActionResult {
  const q = findQueue(s, qid);
  if (!q) return fail('Queue not found');
  const cost = crystalsToFinish((q.endAt - s.now) / 1000);
  if (s.crystals < cost) return fail('Not enough Crystals');
  s.crystals -= cost; q.endAt = s.now;
  return OK;
}
/**
 * Free Finish, in one place for the buttons and the command: a timer may be finished free once no more than the
 * Prestige allowance is left (5 minutes at Prestige 0, more at higher levels). Time is the save's own clock, the
 * same one every countdown on screen is drawn from.
 */
export const freeFinishLimitMs = (s: GameState) => prestigePerks(s).freeFinishMinutes * 60000;
export const freeFinishLeftMs = (s: GameState, q: QueueItem) => Math.max(0, q.endAt - s.now);
export const canFreeFinish = (s: GameState, q: QueueItem) => freeFinishLeftMs(s, q) <= freeFinishLimitMs(s);
export function freeFinish(s: GameState, qid: string): ActionResult {
  const q = findQueue(s, qid);
  if (!q) return fail('That timer has already finished');
  if (!canFreeFinish(s, q)) return fail(`Free Finish opens with ${Math.round(freeFinishLimitMs(s) / 60000)} min left`);
  q.endAt = s.now;
  return OK;
}

export const maxHelps = (s: GameState) => 6 + level(s, 'hall') * 2;
/**
 * Covenant Help: each help cuts max(1 min, 1% of remaining). In a real Covenant (online) the request goes on the
 * Covenant's help board and real members answer it (core/covhelp.ts); in the offline sandbox NPC crews respond.
 */
export function requestHelp(s: GameState, qid: string): ActionResult {
  const q = findQueue(s, qid);
  if (!q || q.kind === 'train') return fail('Help works on construction, research and repairs');
  if (!s.covenant?.id && !s.pact?.id) return fail('Join a Covenant to ask for help');
  if (q.helpRequested) return fail('Help already requested');
  q.helpRequested = true; q.helpsReceived = 0;
  s.stats.helpsRequested++;
  log(s, s.pact?.id ? `Covenant Help requested: [${s.pact.tag}] ${s.pact.name} can see it on the help board.` : `Covenant Help requested: ${s.covenant.name}'s NPC crews are responding.`);
  return OK;
}
/** Applies pending ally helps; called by the tick. One help arrives every 8s of game time. */
export function processHelps(s: GameState, dtMs: number) {
  // A real Covenant's members answer through the server's help board: no NPC helps for them.
  if (s.pact?.id) return;
  const all = [...s.queues.build, s.queues.research, s.queues.repair].filter((q): q is QueueItem => !!q && !!q.helpRequested);
  for (const q of all) {
    const due = Math.floor((s.now - q.startAt) / 8000);
    while ((q.helpsReceived ?? 0) < Math.min(maxHelps(s), due) && q.endAt > s.now) {
      const left = q.endAt - s.now;
      q.endAt -= Math.min(left, Math.max(60_000, left * 0.01));
      q.helpsReceived = (q.helpsReceived ?? 0) + 1;
    }
  }
  void dtMs;
}

// ---------------- Armies ----------------
type HeroArg = string | null | undefined | (string | null | undefined)[];
const heroList = (h: HeroArg): string[] => (Array.isArray(h) ? h : [h]).filter((x): x is string => !!x).slice(0, 3);
/** Enforcer Overdrive (owner tools): every sub and hero fights at this many percent over normal. */
export const OVERDRIVE_PCT = 400;
export const overdriveOn = (s: GameState) => !!s.isDeveloperOwner && !!s.enforcer?.overdrive;
/** `rally`: the fleet fights in a Covenant rally, where the Abyssal Vanguard badge adds its damage. */
export function armyMods(s: GameState, heroIds: HeroArg, o: { rally?: boolean } = {}): ArmyModifiers {
  const od = overdriveOn(s) ? OVERDRIVE_PCT : 0, fst = factionStanding(s), st = attackStance(s);
  return {
    tier: troopTier(s).tier,
    attackPct: researchBonus(s, 'troopAttack') + prestigePerks(s).troopAttackPct + covenantBonus(s, 'torpedo') + reignPct(s, 'attack') + od + badgePct(s, 'attack') + (o.rally ? badgePct(s, 'rally') : 0) + fst.attack + st.attack,
    defensePct: researchBonus(s, 'troopDefense') + od + badgePct(s, 'defense') + fst.defense + st.defense,
    hpPct: researchBonus(s, 'troopHp') + outpostPct(s, 'hpPct') + (s.skins.equipped === 'leviathan_bone' ? 2 : 0) + covenantBonus(s, 'hull') + reignPct(s, 'hp') + od + fst.hp,
    heroes: heroList(heroIds).map((id) => s.heroes[id]),
    classPct: classMods(s),
  };
}
const byPower = (s: GameState) => HEROES.filter((h) => isRecruited(s.heroes[h.id])).sort((a, b) => heroPower(s.heroes[b.id]) - heroPower(s.heroes[a.id]));
export const bestHero = (s: GameState): string | null => byPower(s)[0]?.id ?? null;
/** Your strongest heroes that are not out at sea (up to three). */
export const bestHeroes = (s: GameState, n = 3): string[] => byPower(s).filter((h) => !heroBusy(s, h.id)).slice(0, n).map((h) => h.id);
export const homePower = (s: GameState) => armyPower(s.troops, armyMods(s, bestHeroes(s)));
export const fleetPower = (s: GameState, squad: Partial<Squad>, heroIds: HeroArg) => armyPower(squad, armyMods(s, heroIds));
export function totalPower(s: GameState): number {
  // Fleets at sea still belong to the Dominion: sending one out must not read as a loss.
  const all: Squad = { ...s.troops };
  for (const m of s.marches) for (const c of TROOP_CLASSES) all[c] = (all[c] ?? 0) + (m.squad[c] ?? 0);
  let p = armyPower(all, armyMods(s, bestHeroes(s)));
  for (const pl of Object.values(s.plots)) p += pl.level * pl.level * 30;
  for (const h of Object.values(s.heroes)) p += heroPower(h);
  for (const lv of Object.values(s.research)) p += lv * 250;
  return Math.round(p);
}
/**
 * March queues: 3 for everyone, +1 each for Fleet Coordination I and II (research), +1 each for up to three March
 * Packs (Shop): 8 at most. Queues a commander already had from the Sub Dock and Prestige (the old count) are kept: they
 * stand in for base queues first, and anything past 3 still counts, within the 8.
 */
export const MARCH_BASE = 3, MARCH_MAX = 8, MARCH_RESEARCH_MAX = 2;
export const legacyMarchSlots = (s: GameState) => 1 + (level(s, 'subdock') > 0 ? 1 + Math.floor(level(s, 'subdock') / 6) : 0) + prestigePerks(s).extraMarches;
export const researchMarchSlots = (s: GameState) => Math.min(MARCH_RESEARCH_MAX, researchBonus(s, 'marchQueue'));
export const packMarchSlots = (s: GameState) => Math.min(MARCH_PACK_MAX, s.marchPacks ?? 0);
export const marchSlots = (s: GameState) => Math.min(MARCH_MAX, Math.max(MARCH_BASE, legacyMarchSlots(s)) + researchMarchSlots(s) + packMarchSlots(s));
/** Squads out now (each holds a march queue until it is home). */
export const marchesOut = (s: GameState) => s.marches.filter((m) => m.returnAt > s.now).length;
/** Troops one fleet can carry: Drydock and Tactical Bridge levels and Leviathan Strike Protocols. */
export const marchCapacity = (s: GameState, _heroIds?: HeroArg, _squad?: Partial<Squad>) =>
  Math.round((120 + level(s, 'barracks') * 40 + level(s, 'subdock') * 60) * (1 + researchBonus(s, 'marchCapacity') / 100));
export const heroBusy = (s: GameState, id: string) => s.marches.some((m) => (m.heroIds ?? [m.heroId]).includes(id) && m.returnAt > s.now);

/** Searchlight Charge for attacks and sweeps (the old stamina pool now runs on the Searchlight). */
export function spendStamina(s: GameState, n: number): ActionResult {
  if (s.charge < n) { maybeTrigger(s, 'stamina_empty', {}); return fail(`Need ${n} O₂ (+1 every 5 min)`); }
  s.charge -= n; s.stats.staminaSpent += n;
  return OK;
}
/** Searchlight Charge to assault a vent, ruin or The Sunken Citadel. */
export const ASSAULT_CHARGE = 10;

/** Can this fleet sail? Free march queue, subs at home, within capacity, up to three free recruited heroes. */
export function checkFleet(s: GameState, squad: Squad, heroIds: string[], sub?: SubClass): ActionResult {
  // A squadron in the Hull-Repair Bay cannot sail until its refit ends (or Hydro-Accelerators finish it).
  if (sub) { const g = hullGate(s, sub); if (!g.ok) return g; }
  if (s.marches.filter((m) => m.returnAt > s.now).length >= marchSlots(s)) return fail('No free march queues');
  const size = squadSize(squad);
  if (size <= 0) return fail('Assign subs to the fleet');
  const cap = marchCapacity(s, heroIds, squad);
  if (size > cap) return fail(`Fleet capacity ${cap}`);
  for (const c of TROOP_CLASSES) if ((squad[c] ?? 0) > (s.troops[c] ?? 0)) return fail('Not enough subs in the dock');
  if (heroIds.length > 3) return fail('Up to 3 heroes per fleet');
  if (new Set(heroIds).size !== heroIds.length) return fail('Each hero can sail once');
  for (const id of heroIds) if (!isRecruited(s.heroes[id]) || heroBusy(s, id)) return fail(`${HERO_BY_ID[id]?.name ?? 'Hero'} is unavailable`);
  return OK;
}
/** Take the fleet out of the dock and put it on the map. */
export function takeFleet(s: GameState, target: March['target'], squad: Squad, heroIds: string[], t: { departAt?: number; arriveAt: number; returnAt: number; holdUntil?: number }): March {
  for (const c of TROOP_CLASSES) s.troops[c] -= squad[c] ?? 0;
  const m: March = { id: uid('m'), target, squad: { ...emptySquad(), ...squad }, heroId: heroIds[0] ?? null, heroIds: [...heroIds], allies: 0,
    departAt: t.departAt ?? s.now, arriveAt: t.arriveAt, returnAt: t.returnAt, holdUntil: t.holdUntil, resolved: false };
  s.marches.push(m);
  return m;
}

/**
 * Send a fleet at a monster (PvE: a Ghost Veil stays up) or a map location. Marching on a rival dome or The Sunken
 * Citadel is a hostile act: a veiled commander must pass `shatter`, and the veil breaks as the fleet leaves.
 */
export function sendMarch(s: GameState, target: { type: 'monster' | 'tile'; id: string }, squad: Squad, heroArg: HeroArg, spawnId?: string, shatter = false): ActionResult {
  const heroIds = heroList(heroArg);
  const chk = checkFleet(s, squad, heroIds, 'striker');
  if (!chk.ok) return chk;
  let travel: number, spawn: string | undefined, allies = 0, lv: number | undefined;
  if (target.type === 'monster') {
    const b = SEA_MONSTERS.find((x) => x.id === target.id);
    if (!b) return fail('Unknown target');
    if (b.rally) return fail('Trench Krakens are rallied: use Start Rally');
    spawn = huntTarget(s, b.id, spawnId)?.id;
    if (!spawn) return fail(`No ${b.name} on the map right now: one will surface shortly`);
    const st = spendStamina(s, b.stamina);
    if (!st.ok) return st;
    // The monster at its own level (State Age): the farther-out beasts of a deeper ring take longer to reach.
    const sp = spawnById(s, spawn); lv = sp?.lv;
    travel = marchTravel(s, 20 + (sp ? spawnDef(sp) : b).level * 6, squad, heroIds);
  } else {
    const t = tileById(s.world, target.id);
    if (!t) return fail('Unknown location');
    if (tileVeil(s, t) && t.kind !== 'home') return fail(VEIL_BOUNCE);
    const otag = ownerTag(s, t.owner);
    if (otag && standing(s, otag) === 'allied') return fail(ALLIED_BLOCK(otag));
    const ok = canAttackTile(s.world, t);
    if (!ok.ok) return fail(ok.reason!);
    if (t.kind === 'citadel') { const gate = citadelGate(s); if (!gate.ok) return fail(gate.reason!); allies = s.citadel?.real ? 0 : citadelAllies(s); }
    if (s.charge < ASSAULT_CHARGE) return spendStamina(s, ASSAULT_CHARGE);
    if (hostileTile(t)) { const gate = veilGate(s, shatter); if (!gate.ok) return gate; shatterVeil(s); }
    const st = spendStamina(s, ASSAULT_CHARGE);
    if (!st.ok) return st;
    travel = marchTravel(s, travelSeconds(s.world, t), squad, heroIds);
  }
  const m = takeFleet(s, target, squad, heroIds, { arriveAt: s.now + travel * 1000, returnAt: s.now + travel * 2000 });
  if (spawn) m.spawn = spawn;
  if (lv) m.lv = lv;
  if (allies) { m.allies = allies; log(s, `Covenant rally on The Sunken Citadel: ${allies} members sail with you.`); }
  log(s, `Fleet launched (${squadSize(squad)} subs${heroIds.length ? `, ${heroIds.map((h) => HERO_BY_ID[h].name.replace(/ ".*"/, '')).join(', ')}` : ''}).`);
  return OK;
}

// ---------------- Dredging Strata Pockets (saves call them nodes) ----------------
/** Seconds a squad spends dredging a pocket, and how much it brings home. */
export function gatherPlan(s: GameState, nodeId: string, squad: Partial<Squad>, heroIds: string[]): { amount: number; seconds: number; travel: number } | null {
  const n = nodeById(s, nodeId);
  if (!n) return null;
  const amount = Math.min(n.amount, Math.floor(squadCargo(squad)));
  const rate = gatherRate(n.level, n.kind) * (1 + gatherBonus(s, heroIds) / 100) * (isSurgeNode(s, n) ? 1 + SURGE_NODE.speedPct / 100 : 1);
  // The Black Current speeds a voyage with it and slows one against it.
  const home = bcTilePos(bcHomeTile(s.world)), np = bcNodePos(s.world, n), bcf = np ? bcTravel(home.x, home.y, np.x, np.y, s.now) : 1;
  return { amount, seconds: Math.max(5, Math.ceil(amount / rate)), travel: Math.max(5, Math.round(marchTravel(s, nodeTravel(s, n), squad, heroIds) * bcf)) };
}
/**
 * Send a squad to dredge a Strata Pocket. No Searchlight Charge; it sails home by itself when its holds are full.
 * One occupant per pocket: never a second squad of yours, never onto a Covenant ally's pocket. A rival's pocket is
 * contested when the squad arrives (core/tick.ts).
 */
export function sendGather(s: GameState, nodeId: string, squad: Squad, heroArg: HeroArg): ActionResult {
  const heroIds = heroList(heroArg);
  const n = nodeById(s, nodeId);
  if (!n) return fail('That Strata Pocket is gone');
  if (n.amount <= 0) return fail('This Strata Pocket is drained; it refills soon');
  if (nodeMarch(s, n)) return fail('One of your submarines already holds this Strata Pocket');
  if (occupantAt(s, n)?.side === 'ally') return fail('Occupied by a Covenant ally');
  const chk = checkFleet(s, squad, heroIds, 'sentinel');
  if (!chk.ok) return chk;
  const plan = gatherPlan(s, nodeId, squad, heroIds)!;
  if (plan.amount <= 0) return fail('This fleet has no cargo space');
  const arriveAt = s.now + plan.travel * 1000, holdUntil = arriveAt + plan.seconds * 1000;
  s.stats.dredges = (s.stats.dredges ?? 0) + 1;
  const m = takeFleet(s, { type: 'node', id: nodeId }, squad, heroIds, { arriveAt, holdUntil, returnAt: holdUntil + plan.travel * 1000 });
  m.gather = { nodeId, res: NODE_RES[n.kind], amount: plan.amount };
  const rival = occupantAt(s, n);
  log(s, rival ? `Contest launched on the ${NODE_NAME[n.kind]} held by [${rival.tag}] ${rival.name}: ${squadSize(squad)} submarines.` : `Dredging squad sent: ${squadSize(squad)} submarines for up to ${plan.amount.toLocaleString('en-US')} resources.`);
  return OK;
}

/** Fleets the player may turn round: not rallies (the Covenant is counting on them) and not raids on other domes. */
export function canRecall(s: GameState, m: March): boolean {
  if (m.rally || m.target.type === 'player' || m.target.type === 'realplayer') return false;
  if (s.now < m.departAt || m.returnAt <= s.now) return false;
  return s.now < m.arriveAt || (!!m.holdUntil && s.now < m.holdUntil);
}
/**
 * Turn a fleet round. Sailing out: it heads home from where it is, as long again as it has been out, with no
 * battle and no cargo. Dredging a pocket: it leaves now with the share of the cargo already lifted, and the
 * rest stays in the pocket.
 */
export function recallMarch(s: GameState, id: string): ActionResult {
  const m = s.marches.find((x) => x.id === id);
  if (!m || m.returnAt <= s.now) return fail('That fleet is already home');
  if (!canRecall(s, m)) return fail(m.rally || m.target.type === 'player' || m.target.type === 'realplayer' ? 'This fleet cannot be recalled' : 'That fleet is already heading home');
  if (s.now < m.arriveAt) {
    const out = s.now - m.departAt;
    m.recall = { at: s.now, k: Math.min(1, Math.max(0, out / Math.max(1, m.arriveAt - m.departAt))) };
    m.resolved = true; m.loot = undefined; m.gather = undefined; m.holdUntil = undefined;
    m.arriveAt = s.now; m.returnAt = s.now + out;
    if (m.target.type === 'intel') {
      const c = s.intel.contacts.find((x) => x.id === m.target.id);
      if (c && c.marchId === m.id) { c.status = 'new'; c.marchId = undefined; }
    }
    log(s, 'Fleet recalled: turning back for the Home Dome.');
    return OK;
  }
  // A Guard Fleet on station simply sails home.
  if (m.guard) { const leg = Math.max(1000, m.arriveAt - m.departAt); m.holdUntil = undefined; m.returnAt = s.now + leg; log(s, 'Picket Fleet recalled: the dome it watched is no longer Guarded.'); return OK; }
  const keep = cutDredge(s, m, s.now);
  log(s, `Dredging squad recalled with ${keep.toLocaleString('en-US')} resources.`);
  return OK;
}

// ---------------- Sub-Level Push (multi-stage PvE): see core/sublevel.ts ----------------
/** Older clients: the first three heroes of the formation. */
export const vanguard = (s: GameState): string[] => X.formation(s).filter(Boolean).slice(0, 3);
/** Older clients' 3-hero vanguard: fills the first three formation slots. */
export function setVanguard(s: GameState, heroIds: string[]): ActionResult {
  const ids = [...new Set(heroIds)].filter((id) => isRecruited(s.heroes[id])).slice(0, 3);
  const r = X.setFormation(s, [...ids, ...X.formation(s).filter((id) => id && !ids.includes(id))].slice(0, 5));
  return r.ok ? OK : fail(r.reason);
}
/** Older clients' one-button battle: the next stage, on Auto. */
export function sublevelBattle(s: GameState): ActionResult & { won?: boolean } {
  const r = X.fightStage(s, X.exp(s).stage + 1);
  return r.ok ? { ok: true, won: r.won } : fail(r.reason);
}
export const claimIdle = (s: GameState) => X.claimSalvage(s);

// ---------------- Bounties ----------------
export const bountyWindow = (s: GameState, kind: '8h' | '24h') => Math.floor(s.now / (kind === '8h' ? 8 * HOUR : DAY));
export const activeBounties = (s: GameState) => [
  ...bountiesFor(bountyWindow(s, '8h'), '8h', homePower(s)), ...bountiesFor(bountyWindow(s, '24h'), '24h', homePower(s)),
];
export function doBounty(s: GameState, id: string): ActionResult & { won?: boolean } {
  const b = activeBounties(s).find((x) => x.id === id);
  if (!b) return fail('Bounty expired');
  if (s.bounties.done.includes(id)) return fail('Already completed');
  const st = spendStamina(s, b.stamina);
  if (!st.ok) return st;
  const rep = simulateBattle(s, s.troops, armyMods(s, bestHeroes(s)), b.enemy, { tier: b.tier, attackPct: 0, defensePct: 0, hpPct: 0 });
  const damaged = emptySquad(), sunk = emptySquad();
  for (const c of TROOP_CLASSES) { const lost = Math.floor((rep.attackerStart[c] - rep.attackerEnd[c]) * 0.25); s.troops[c] -= lost; sunk[c] = addWounded(s, c, lost); damaged[c] = lost - sunk[c]; }
  fileReport(s, 'bounty', `Bounty: ${b.name}`, rep, { damaged, lost: sunk, loot: rep.winner === 'attacker' ? b.reward : [], scene: { mode: 'hunt', name: b.name } });
  if (rep.winner === 'attacker') {
    s.bounties.done.push(id); s.stats.bountiesDone++; s.stats.monstersKilled++;
    applyGrants(s, b.reward);
    award(s, 'monster', 1); award(s, 'kill', squadSize(b.enemy));
    passXp(s, 25);
    return { ok: true, won: true };
  }
  maybeTrigger(s, 'battle_lost', {});
  return { ok: true, won: false };
}

// ---------------- Crucible ----------------
export const CRUCIBLE_DAILY = 5;
export function crucibleAttemptsLeft(s: GameState) { return s.crucible.day === dayIndex(s.now) ? CRUCIBLE_DAILY - s.crucible.attempts : CRUCIBLE_DAILY; }
export function crucibleOpponents(s: GameState) {
  const base = Math.max(500, homePower(s));
  const names = ['Mara of the Rift', 'Captain Oskel', 'The Brine Duke', 'Vesper Hollow', 'Iron Jory'];
  return [0.75, 0.95, 1.2].map((m, i) => {
    const p = base * m;
    const per = p / 75;
    return { id: `crucible-${dayIndex(s.now)}-${i}`, name: names[(dayIndex(s.now) + i) % names.length], rating: Math.round(s.crucible.rating + (m - 1) * 200), power: Math.round(p),
      squad: { ironclad: Math.round(per * 0.4), rifleman: Math.round(per * 0.35), sapper: Math.round(per * 0.25), rally: 0 } as Squad };
  });
}
export function crucibleFight(s: GameState, idx: number): ActionResult & { won?: boolean } {
  if (crucibleAttemptsLeft(s) <= 0) return fail('No Crucible attempts left today — resets at midnight');
  if (s.crucible.day !== dayIndex(s.now)) { s.crucible.day = dayIndex(s.now); s.crucible.attempts = 0; }
  const opp = crucibleOpponents(s)[idx];
  s.crucible.attempts++;
  const rep = simulateBattle(s, s.troops, armyMods(s, bestHeroes(s)), opp.squad, armyMods(s, null));
  fileReport(s, 'crucible', `Crucible vs ${opp.name}`, rep, { noLosses: true });
  const won = rep.winner === 'attacker';
  s.crucible.rating = Math.max(0, s.crucible.rating + (won ? 18 + idx * 8 : -12));
  if (won) { s.stats.crucibleWins++; s.crystals += 10 + idx * 10; }
  else maybeTrigger(s, 'battle_lost', {});
  return { ok: true, won };
}

// ---------------- Healing ----------------
/** Repair every damaged sub the bay can take in one batch (the old instant "heal all" now queues a repair). */
export function healWounded(s: GameState): ActionResult {
  const n = squadSize(s.wounded);
  if (!n) return fail('No damaged subs');
  return startRepair(s, repairBatch(s.wounded, Math.min(n, hospitalCap(s))));
}

// ---------------- Recurring claims ----------------
export const cardActive = (s: GameState, t: 'basic' | 'elite') => s.monthlyCards[t].until > s.now;
export const canClaimCard = (s: GameState, t: 'basic' | 'elite') => cardActive(s, t) && s.monthlyCards[t].lastClaimDay !== dayIndex(s.now);
export { CARD_DAILY, CARD_UPFRONT } from './state';
import { CARD_DAILY, CARD_UPFRONT } from './state';
import { standing as factionStanding } from './factions';
import { travelFactor as bcTravel } from './blackcurrent';
import { nodePos as bcNodePos, tilePos as bcTilePos } from './mapgeo';
import { homeTile as bcHomeTile } from './world';
import { attackStance } from './stance';
export const cardCollected = (s: GameState, t: 'basic' | 'elite') => s.monthlyCards[t].collected ?? (cardActive(s, t) ? CARD_UPFRONT[t] : 0);
export function claimCard(s: GameState, t: 'basic' | 'elite'): ActionResult {
  if (!canClaimCard(s, t)) return fail('Nothing to claim');
  s.monthlyCards[t].lastClaimDay = dayIndex(s.now);
  s.monthlyCards[t].collected = (s.monthlyCards[t].collected ?? CARD_UPFRONT[t]) + CARD_DAILY[t];
  applyGrants(s, t === 'basic'
    ? [{ type: 'crystals', amount: 100 }, { type: 'stamina', amount: 30 }, { type: 'acceleratorMinutes', amount: 15 }]
    : [{ type: 'crystals', amount: 300 }, { type: 'stamina', amount: 60 }, { type: 'acceleratorMinutes', amount: 60 }, { type: 'resources', bag: { orichalcum: 400 } }]);
  return OK;
}
export function prestigeLogin(s: GameState) {
  // Prestige points for daily activity; auto-claim idle loot for Prestige 4+.
  if (prestigePerks(s).autoClaimIdle && X.salvage(s).full) X.claimSalvage(s);
  void PRESTIGE_DAILY_LOGIN_POINTS;
}
export function claimPassReward(s: GameState, lvl: number, track: 'free' | 'premium'): ActionResult {
  const p = PASS_TRACK[lvl - 1];
  if (!p) return fail('Bad level');
  if (passLevel(s.seasonPass.xp) < lvl) return fail('Level not reached');
  if (track === 'premium' && !s.seasonPass.premium) return fail('Premium track locked');
  const claimed = track === 'free' ? s.seasonPass.claimedFree : s.seasonPass.claimedPremium;
  if (claimed.includes(lvl)) return fail('Already claimed');
  claimed.push(lvl);
  applyGrants(s, p[track]);
  return OK;
}
export function equipSkin(s: GameState, id: string): ActionResult {
  if (isCreatorSkin(id)) { if (!isCreator(s)) return fail("The Creator's Citadel belongs to the creator alone"); }
  else if (!s.skins.owned.includes(id)) return fail('Skin not owned');
  s.skins.equipped = id;
  return OK;
}
export { staminaCap };
