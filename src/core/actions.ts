import { BUILDINGS, OPEN_PLOT_BUILDINGS, type BuildingId } from '../data/buildings';
import { huntTarget } from './spawns';
import { SEA_MONSTERS, IDLE_CAP_HOURS, bountiesFor, expeditionStage } from '../data/content';
import { DOME_TIERS, PLOT_BY_ID, domeTierFor, newPlotsAtTier, plotsForTier, type DomeTierDef } from '../data/dome';
import { HEROES, HERO_BY_ID } from '../data/heroes';
import { RESEARCH_BY_ID } from '../data/research';
import { RESOURCE_IDS, type ResourceBag } from '../data/resources';
import { TROOPS, TROOP_CLASSES, emptySquad, squadCargo, squadSize, type Squad, type TroopClass } from '../data/troops';
import { PASS_TRACK, passLevel } from '../monetization/seasonPass';
import { VIP_DAILY_LOGIN_POINTS, vipPerks } from '../monetization/vip';
import { armyPower, simulateBattle, type ArmyModifiers } from './combat';
import { fileReport } from './reports';
import { NODE_RES, gatherRate, nodeById, nodeMarch, nodeTile } from './gather';
import {
  addWounded, buildingCost, buildingTime, canAfford, covenantBonus, domeTier, gatherBonus, healCost, hospitalCap, level, marchTravel, maxTrainBatch, obeliskLevel, repairTime,
  researchBonus, researchCost, researchTime, shortfall, spend, staminaCap, trainCost, trainTime, troopTier,
  CELL_CHARGE, HEAVY_CHARGE, REFILL_CHARGE, SCAN_COST, SWEEP_COST, refillInfo, utcDay,
} from './economy';
import { applyGrants } from './grants';
import { heroBonus, heroPower, isRecruited } from './heroes';
import { award, passXp } from './progress';
import { maybeTrigger } from '../monetization/offers';
import { DAY, HOUR, PERMANENT, dayIndex, log, uid, type GameState, type March, type QueueItem } from './state';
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
    current, next, levelsToGo: next ? next.minObelisk - obeliskLevel(s) : 0, newPlots: plots.length,
    newBuildings: plots.filter((p) => p.fixed).map((p) => p.fixed!),
  };
}

export function buildCheck(s: GameState, plotId: string, building?: BuildingId): ActionResult {
  const def = PLOT_BY_ID[plotId];
  if (!def) return fail('Unknown plot');
  if (!plotUnlocked(s, plotId)) return fail(`Unlocks with Dome Tier ${def.tier} (${domeTierFor(DOME_TIERS[def.tier - 1].minObelisk).name})`);
  const plot = s.plots[plotId];
  const b = plot.building ?? def.fixed ?? building;
  if (!b) return fail('Choose a structure for this plot');
  if (!plot.building && !def.fixed && !BUILDINGS[b].openPlot) return fail('Not buildable on an open plot');
  if (s.queues.build.some((q) => q.target === plotId)) return fail('Already under construction');
  const next = plot.level + 1;
  const bd = BUILDINGS[b];
  if (next > bd.maxLevel) return fail('Max level');
  if (b !== 'obelisk' && next > obeliskLevel(s)) return fail(`Requires Magma Core Lv ${next}`);
  if (obeliskLevel(s) < bd.obeliskReq) return fail(`Requires Magma Core Lv ${bd.obeliskReq}`);
  if (b === 'obelisk' && next > 1 && level(s, 'furnace') < Math.min(next - 1, 25)) return fail(`Requires Magma Furnace Lv ${next - 1}`);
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

export const openPlotChoices = (s: GameState) => OPEN_PLOT_BUILDINGS.filter((b) => obeliskLevel(s) >= BUILDINGS[b].obeliskReq);
export const unlockedPlots = (s: GameState) => plotsForTier(domeTier(s).tier);

// ---------------- Research ----------------
/** Why a node is still locked (archive missing or too low, prerequisites short), or null once it can be worked on. */
export function researchLock(s: GameState, id: string): string | null {
  const def = RESEARCH_BY_ID[id];
  if (!def) return 'Unknown project';
  const arch = level(s, 'archive');
  if (arch < 1) return 'Build the Research Archive (Dome Tier 2)';
  if (arch < def.archiveLevel) return `Requires Research Archive Lv. ${def.archiveLevel}`;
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

// ---------------- Speed-ups & help ----------------
export function findQueue(s: GameState, id: string): QueueItem | null {
  return s.queues.build.find((q) => q.id === id) ?? (s.queues.research?.id === id ? s.queues.research : null) ?? (s.queues.train?.id === id ? s.queues.train : null)
    ?? (s.queues.repair?.id === id ? s.queues.repair : null);
}

// ---------------- Trench Medbay: hull repair ----------------
/** Split a batch of n across the damaged classes in proportion (Dreadnoughts first on ties). */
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
export const instantRepairGems = (s: GameState, squad: Squad) => gemsToFinish(repairTime(s, squad));
export function instantRepair(s: GameState, squad: Squad): ActionResult {
  const chk = repairCheck(s, squad); if (!chk.ok) return chk;
  const gems = instantRepairGems(s, squad);
  if (s.gems < gems) return fail(`Need ${gems} Crystals`);
  s.gems -= gems;
  spend(s, healCost(s, squadSize(squad)));
  for (const c of TROOP_CLASSES) { s.wounded[c] -= squad[c] ?? 0; s.troops[c] += squad[c] ?? 0; }
  log(s, `Instant repair: ${squadSize(squad)} subs back in service.`);
  return OK;
}
// ---------------- Searchlight Charge ----------------
/** Spend Charge on the Searchlight: a Scan (a lit circle round the view) or a SWEEP (long-range 360° ping). Fixed cost, no drain. */
export function useSearchlight(s: GameState, kind: 'scan' | 'sweep'): ActionResult {
  const cost = kind === 'scan' ? SCAN_COST : SWEEP_COST;
  if (s.charge < cost) return fail(`Not enough Charge (${kind === 'scan' ? 'Scan' : 'SWEEP'} needs ${cost})`);
  s.charge -= cost;
  return { ok: true };
}
/** Snap in a Small Battery Cell (+30) or a Heavy Battery Pack (+100). Charge from items may go past the cap. */
export function useBattery(s: GameState, kind: 'cell' | 'pack'): ActionResult {
  if (kind === 'cell') {
    if (s.batteryCells <= 0) return fail('No Small Battery Cells left');
    s.batteryCells--; s.charge += CELL_CHARGE;
  } else {
    if (s.batteryPacks <= 0) return fail('No Heavy Battery Packs left');
    s.batteryPacks--; s.charge += HEAVY_CHARGE;
  }
  return { ok: true };
}
/** Instant Crystal Refill: +100 Charge. The price climbs with each refill in a UTC day. */
export function crystalRefill(s: GameState): ActionResult {
  const { used, cost } = refillInfo(s);
  if (cost == null) return fail('No Instant Refills left today');
  if (s.gems < cost) return fail(`Not enough Crystals (${cost} needed)`);
  s.gems -= cost; s.charge += REFILL_CHARGE;
  s.chargeRefills = { day: utcDay(s.now), count: used + 1 };
  return { ok: true };
}

export function gemsToFinish(sec: number): number { const m = sec / 60; return Math.max(1, Math.ceil(m <= 60 ? m : 60 + (m - 60) * 0.6)); }
export function useSpeedup(s: GameState, qid: string, minutes: number): ActionResult {
  const q = findQueue(s, qid);
  if (!q) return fail('Queue not found');
  const use = Math.min(minutes, s.speedupMinutes, Math.ceil((q.endAt - s.now) / 60000));
  if (use <= 0) return fail('No speed-ups — get more in the Store');
  s.speedupMinutes -= use; q.endAt -= use * 60000;
  return OK;
}
export function finishWithGems(s: GameState, qid: string): ActionResult {
  const q = findQueue(s, qid);
  if (!q) return fail('Queue not found');
  const cost = gemsToFinish((q.endAt - s.now) / 1000);
  if (s.gems < cost) return fail('Not enough Crystals');
  s.gems -= cost; q.endAt = s.now;
  return OK;
}
export const canFreeFinish = (s: GameState, q: QueueItem) => q.endAt - s.now <= vipPerks(s).freeFinishMinutes * 60000;
export function freeFinish(s: GameState, qid: string): ActionResult {
  const q = findQueue(s, qid);
  if (!q || !canFreeFinish(s, q)) return fail('Too much time left');
  q.endAt = s.now;
  return OK;
}

export const maxHelps = (s: GameState) => 6 + level(s, 'hall') * 2;
/** Covenant Help: each help cuts max(1 min, 1% of remaining). Simulated allies respond over the next minutes. */
export function requestHelp(s: GameState, qid: string): ActionResult {
  const q = findQueue(s, qid);
  if (!q || q.kind === 'train') return fail('Help works on construction, research and repairs');
  if (!s.covenant?.id) return fail('Join a Covenant to ask for help');
  if (q.helpRequested) return fail('Help already requested');
  q.helpRequested = true; q.helpsReceived = 0;
  s.stats.helpsRequested++;
  log(s, `Covenant Help requested: ${s.covenant.name} members are responding.`);
  return OK;
}
/** Applies pending ally helps; called by the tick. One help arrives every 8s of game time. */
export function processHelps(s: GameState, dtMs: number) {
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
export function armyMods(s: GameState, heroIds: HeroArg): ArmyModifiers {
  const od = overdriveOn(s) ? OVERDRIVE_PCT : 0;
  return {
    tier: troopTier(s).tier,
    attackPct: researchBonus(s, 'troopAttack') + vipPerks(s).troopAttackPct + covenantBonus(s, 'torpedo') + reignPct(s, 'attack') + od,
    defensePct: researchBonus(s, 'troopDefense') + od,
    hpPct: researchBonus(s, 'troopHp') + (s.skins.equipped === 'leviathan_bone' ? 2 : 0) + covenantBonus(s, 'hull') + reignPct(s, 'hp') + od,
    heroes: heroList(heroIds).map((id) => s.heroes[id]),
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
export const marchSlots = (s: GameState) => 1 + (level(s, 'subdock') > 0 ? 1 + Math.floor(level(s, 'subdock') / 6) : 0) + vipPerks(s).extraMarches;
/** Each Abyssal Rally Vessel in a fleet raises its capacity by this many hulls. */
export const RALLY_CAPACITY = 15;
/** Subs one fleet can carry: Drydock and Fleet Command Berth levels, Leviathan Strike Protocols, and Rally Vessels aboard. */
export const marchCapacity = (s: GameState, _heroIds?: HeroArg, squad?: Partial<Squad>) =>
  Math.round((120 + level(s, 'barracks') * 40 + level(s, 'subdock') * 60) * (1 + researchBonus(s, 'marchCapacity') / 100)) + (squad?.rally ?? 0) * RALLY_CAPACITY;
export const heroBusy = (s: GameState, id: string) => s.marches.some((m) => (m.heroIds ?? [m.heroId]).includes(id) && m.returnAt > s.now);

/** Searchlight Charge for attacks and sweeps (the old stamina pool now runs on the Searchlight). */
export function spendStamina(s: GameState, n: number): ActionResult {
  if (s.charge < n) { maybeTrigger(s, 'stamina_empty', {}); return fail(`Need ${n} Searchlight Charge (+1 every 5 min)`); }
  s.charge -= n; s.stats.staminaSpent += n;
  return OK;
}
/** Searchlight Charge to assault a vent, ruin or The Sunken Citadel. */
export const ASSAULT_CHARGE = 10;

/** Can this fleet sail? Free march queue, subs at home, within capacity, up to three free recruited heroes. */
export function checkFleet(s: GameState, squad: Squad, heroIds: string[]): ActionResult {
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
  const chk = checkFleet(s, squad, heroIds);
  if (!chk.ok) return chk;
  let travel: number, spawn: string | undefined, allies = 0;
  if (target.type === 'monster') {
    const b = SEA_MONSTERS.find((x) => x.id === target.id);
    if (!b) return fail('Unknown target');
    if (b.rally) return fail('Trench Krakens are rallied: use Start Rally');
    spawn = huntTarget(s, b.id, spawnId)?.id;
    if (!spawn) return fail(`No ${b.name} on the map right now: one will surface shortly`);
    const st = spendStamina(s, b.stamina);
    if (!st.ok) return st;
    travel = marchTravel(s, 20 + b.level * 6, squad, heroIds);
  } else {
    const t = tileById(s.world, target.id);
    if (!t) return fail('Unknown tile');
    if (tileVeil(s, t) && t.kind !== 'home') return fail(VEIL_BOUNCE);
    const ok = canAttackTile(s.world, t);
    if (!ok.ok) return fail(ok.reason!);
    if (t.kind === 'citadel') { const gate = citadelGate(s); if (!gate.ok) return fail(gate.reason!); allies = citadelAllies(s); }
    if (s.charge < ASSAULT_CHARGE) return spendStamina(s, ASSAULT_CHARGE);
    if (hostileTile(t)) { const gate = veilGate(s, shatter); if (!gate.ok) return gate; shatterVeil(s); }
    const st = spendStamina(s, ASSAULT_CHARGE);
    if (!st.ok) return st;
    travel = marchTravel(s, travelSeconds(s.world, t), squad, heroIds);
  }
  const m = takeFleet(s, target, squad, heroIds, { arriveAt: s.now + travel * 1000, returnAt: s.now + travel * 2000 });
  if (spawn) m.spawn = spawn;
  if (allies) { m.allies = allies; log(s, `Covenant rally on The Sunken Citadel: ${allies} members sail with you.`); }
  log(s, `Fleet launched (${squadSize(squad)} subs${heroIds.length ? `, ${heroIds.map((h) => HERO_BY_ID[h].name.replace(/ ".*"/, '')).join(', ')}` : ''}).`);
  return OK;
}

// ---------------- Gathering ----------------
/** Seconds a fleet spends filling its holds at a node, and how much it brings home. */
export function gatherPlan(s: GameState, nodeId: string, squad: Partial<Squad>, heroIds: string[]): { amount: number; seconds: number; travel: number } | null {
  const n = nodeById(s, nodeId), t = n && nodeTile(s, n);
  if (!n || !t) return null;
  const amount = Math.min(n.amount, Math.floor(squadCargo(squad)));
  const rate = gatherRate(n.level) * (1 + gatherBonus(s, heroIds) / 100);
  return { amount, seconds: Math.max(5, Math.ceil(amount / rate)), travel: marchTravel(s, travelSeconds(s.world, t), squad, heroIds) };
}
/** Send a fleet to a Kelp Grove, Gas Vent or Ore Vein. No battle and no Searchlight Charge; it returns by itself. */
export function sendGather(s: GameState, nodeId: string, squad: Squad, heroArg: HeroArg): ActionResult {
  const heroIds = heroList(heroArg);
  const n = nodeById(s, nodeId);
  if (!n) return fail('That node is gone');
  if (n.amount <= 0) return fail('This node is drained; it regrows soon');
  if (nodeMarch(s, n)) return fail('Another of your fleets is already working this node');
  const chk = checkFleet(s, squad, heroIds);
  if (!chk.ok) return chk;
  const plan = gatherPlan(s, nodeId, squad, heroIds)!;
  if (plan.amount <= 0) return fail('This fleet has no cargo space');
  const arriveAt = s.now + plan.travel * 1000, holdUntil = arriveAt + plan.seconds * 1000;
  const m = takeFleet(s, { type: 'node', id: nodeId }, squad, heroIds, { arriveAt, holdUntil, returnAt: holdUntil + plan.travel * 1000 });
  m.gather = { nodeId, res: NODE_RES[n.kind], amount: plan.amount };
  log(s, `Gathering fleet sent: ${squadSize(squad)} subs for up to ${plan.amount.toLocaleString('en-US')} resources.`);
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
 * battle and no cargo. Gathering at a node: it leaves now with the share of the cargo already loaded, and the
 * rest stays in the node.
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
  if (m.guard) { const leg = Math.max(1000, m.arriveAt - m.departAt); m.holdUntil = undefined; m.returnAt = s.now + leg; log(s, 'Guard Fleet recalled: the dome it watched is no longer Guarded.'); return OK; }
  const g = m.gather!, hold = m.holdUntil!;
  const share = Math.min(1, Math.max(0, (s.now - m.arriveAt) / Math.max(1, hold - m.arriveAt)));
  const keep = Math.floor(g.amount * share), n = nodeById(s, g.nodeId);
  if (n) { n.amount = Math.min(n.max, n.amount + (g.amount - keep)); if (n.amount > 0) n.respawnAt = 0; }
  g.amount = keep;
  m.loot = m.loot?.map((l) => (l.type === 'resources' ? { ...l, bag: Object.fromEntries(Object.entries(l.bag).map(([k, v]) => [k, Math.floor((v ?? 0) * share)])) } : l));
  const travel = m.returnAt - hold;
  m.holdUntil = s.now; m.returnAt = s.now + travel;
  log(s, `Gathering fleet recalled with ${keep.toLocaleString('en-US')} resources.`);
  return OK;
}

// ---------------- Expedition (multi-stage PvE) ----------------
/** The vanguard: the heroes you picked (still recruited), else your three strongest. */
export function vanguard(s: GameState): string[] {
  const picked = (s.expedition.heroes ?? []).filter((id) => isRecruited(s.heroes[id])).slice(0, 3);
  return picked.length ? picked : byPower(s).slice(0, 3).map((h) => h.id);
}
/** Expedition power bonus (%): the vanguard's Expedition Power gear and Expedition skills (lead full, others half). */
export const expeditionBonus = (s: GameState, heroIds = vanguard(s)) => heroIds.reduce((a, id, i) => a + heroBonus(s.heroes[id], 'expedition') * (i === 0 ? 1 : 0.5), 0);
export function expeditionMods(s: GameState, heroIds = vanguard(s)): ArmyModifiers {
  const m = armyMods(s, heroIds), b = expeditionBonus(s, heroIds);
  return { ...m, attackPct: m.attackPct + b, defensePct: m.defensePct + b, hpPct: m.hpPct + b };
}
export const vanguardPower = (s: GameState) => armyPower(s.troops, expeditionMods(s));
export function setVanguard(s: GameState, heroIds: string[]): ActionResult {
  const ids = [...new Set(heroIds)].filter((id) => isRecruited(s.heroes[id])).slice(0, 3);
  s.expedition.heroes = ids;
  return OK;
}
export function expeditionBattle(s: GameState): ActionResult & { won?: boolean; report?: string } {
  const st = expeditionStage(s.expedition.stage + 1);
  if (squadSize(s.troops) <= 0) return fail('Commission subs at the Drydock first');
  const heroes = vanguard(s);
  claimIdle(s);
  const rep = simulateBattle(s, s.troops, expeditionMods(s, heroes), st.enemy, { tier: st.tier, attackPct: 0, defensePct: 0, hpPct: 0 });
  const won = rep.winner === 'attacker';
  const r = fileReport(s, 'expedition', `Expedition ${st.stage}: ${st.name}`, rep, { noLosses: true, loot: won ? st.firstClear : [],
    scene: { mode: 'expedition', name: st.name, stage: st.stage, boss: st.boss, heroBonus: Math.round(expeditionBonus(s) * 10) / 10 } });
  if (won) {
    s.expedition.stage++;
    applyGrants(s, st.firstClear);
    passXp(s, st.boss ? 40 : 15);
    log(s, `Expedition stage ${st.stage} cleared${st.boss ? `: ${st.name} defeated!` : ''}.`);
    return { ok: true, won: true, report: r.id };
  }
  maybeTrigger(s, 'battle_lost', { enemyPower: armyPower(st.enemy, { tier: st.tier, attackPct: 0, defensePct: 0, hpPct: 0 }) });
  log(s, `Expedition stage ${st.stage} failed. Strengthen your fleet and heroes.`);
  return { ok: true, won: false, report: r.id };
}
/** The idle salvage chest: resources, Combat Manuals and Essence Stones from the deepest stage cleared, for up to 12h. */
export function idleLoot(s: GameState): { bag: ResourceBag; hours: number; manuals: number; essence: number } {
  const hours = Math.min(IDLE_CAP_HOURS, (s.now - s.expedition.idleSince) / HOUR);
  const per = expeditionStage(Math.max(1, s.expedition.stage)).idlePerHour;
  const salvage = 1 + vanguard(s).reduce((a, id, i) => a + heroBonus(s.heroes[id], 'salvage') * (i === 0 ? 1 : 0.5), 0) / 100;
  const bag: ResourceBag = {};
  if (s.expedition.stage > 0) for (const r of RESOURCE_IDS) bag[r] = Math.floor((per[r] ?? 0) * hours * salvage);
  const st = s.expedition.stage;
  return { bag, hours, manuals: st > 0 ? Math.floor(hours * (1 + st / 8) * salvage) : 0, essence: st > 0 ? Math.floor(hours * st / 20) : 0 };
}
export function claimIdle(s: GameState): ResourceBag {
  const { bag, manuals, essence } = idleLoot(s);
  for (const r of RESOURCE_IDS) s.resources[r] += bag[r] ?? 0;
  s.combatManuals += manuals; s.relicEssence += essence;
  s.expedition.idleSince = s.now;
  return bag;
}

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

// ---------------- Arena ----------------
export const ARENA_DAILY = 5;
export function arenaAttemptsLeft(s: GameState) { return s.arena.day === dayIndex(s.now) ? ARENA_DAILY - s.arena.attempts : ARENA_DAILY; }
export function arenaOpponents(s: GameState) {
  const base = Math.max(500, homePower(s));
  const names = ['Mara of the Rift', 'Captain Oskel', 'The Brine Duke', 'Vesper Hollow', 'Iron Jory'];
  return [0.75, 0.95, 1.2].map((m, i) => {
    const p = base * m;
    const per = p / 75;
    return { id: `arena-${dayIndex(s.now)}-${i}`, name: names[(dayIndex(s.now) + i) % names.length], rating: Math.round(s.arena.rating + (m - 1) * 200), power: Math.round(p),
      squad: { ironclad: Math.round(per * 0.4), rifleman: Math.round(per * 0.35), sapper: Math.round(per * 0.25), rally: 0 } as Squad };
  });
}
export function arenaFight(s: GameState, idx: number): ActionResult & { won?: boolean } {
  if (arenaAttemptsLeft(s) <= 0) return fail('No arena attempts left today — resets at midnight');
  if (s.arena.day !== dayIndex(s.now)) { s.arena.day = dayIndex(s.now); s.arena.attempts = 0; }
  const opp = arenaOpponents(s)[idx];
  s.arena.attempts++;
  const rep = simulateBattle(s, s.troops, armyMods(s, bestHeroes(s)), opp.squad, armyMods(s, null));
  fileReport(s, 'arena', `Arena vs ${opp.name}`, rep, { noLosses: true });
  const won = rep.winner === 'attacker';
  s.arena.rating = Math.max(0, s.arena.rating + (won ? 18 + idx * 8 : -12));
  if (won) { s.stats.arenaWins++; s.gems += 10 + idx * 10; }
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
export function claimCard(s: GameState, t: 'basic' | 'elite'): ActionResult {
  if (!canClaimCard(s, t)) return fail('Nothing to claim');
  s.monthlyCards[t].lastClaimDay = dayIndex(s.now);
  applyGrants(s, t === 'basic'
    ? [{ type: 'gems', amount: 100 }, { type: 'stamina', amount: 30 }, { type: 'speedupMinutes', amount: 15 }]
    : [{ type: 'gems', amount: 300 }, { type: 'stamina', amount: 60 }, { type: 'speedupMinutes', amount: 60 }, { type: 'resources', bag: { orichalcum: 400 } }]);
  return OK;
}
export function vipLogin(s: GameState) {
  // VIP points for daily activity; auto-claim idle loot for VIP 4+.
  if (vipPerks(s).autoClaimIdle && idleLoot(s).hours >= IDLE_CAP_HOURS) claimIdle(s);
  void VIP_DAILY_LOGIN_POINTS;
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
  if (!s.skins.owned.includes(id)) return fail('Skin not owned');
  s.skins.equipped = id;
  return OK;
}
export { staminaCap };
