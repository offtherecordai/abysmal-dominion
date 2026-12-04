import { BUILDINGS, OPEN_PLOT_BUILDINGS, type BuildingId } from '../data/buildings';
import { SEA_MONSTERS, IDLE_CAP_HOURS, bountiesFor, expeditionStage } from '../data/content';
import { DOME_TIERS, PLOT_BY_ID, domeTierFor, newPlotsAtTier, plotsForTier, type DomeTierDef } from '../data/dome';
import { HEROES, HERO_BY_ID } from '../data/heroes';
import { RESEARCH_BY_ID } from '../data/research';
import { RESOURCE_IDS, type ResourceBag } from '../data/resources';
import { TROOPS, TROOP_CLASSES, squadSize, type Squad, type TroopClass } from '../data/troops';
import { PASS_TRACK, passLevel } from '../monetization/seasonPass';
import { VIP_DAILY_LOGIN_POINTS, vipPerks } from '../monetization/vip';
import { armyPower, simulateBattle, type ArmyModifiers } from './combat';
import {
  addWounded, buildingCost, buildingTime, canAfford, domeTier, level, maxTrainBatch, obeliskLevel, researchBonus, researchCost, researchTime,
  shortfall, spend, staminaCap, trainCost, trainTime, troopTier,
  CELL_CHARGE, HEAVY_CHARGE, REFILL_CHARGE, SCAN_COST, SWEEP_COST, refillInfo, utcDay,
} from './economy';
import { applyGrants } from './grants';
import { heroPower, heroStats, isRecruited } from './heroes';
import { award, passXp } from './progress';
import { maybeTrigger } from '../monetization/offers';
import { DAY, HOUR, PERMANENT, dayIndex, log, uid, type GameState, type QueueItem } from './state';
import { canAttackTile, tileById, travelSeconds } from './world';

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
export function researchCheck(s: GameState, id: string): ActionResult {
  const def = RESEARCH_BY_ID[id];
  if (!def) return fail('Unknown research');
  if (level(s, 'archive') < 1) return fail('Build the Tide Archive (Dome Tier 2)');
  if (s.queues.research) return fail('Archive busy');
  const next = (s.research[id] ?? 0) + 1;
  if (next > def.maxLevel) return fail('Max level');
  if (level(s, 'archive') < def.archiveLevel) return fail(`Requires Archive Lv ${def.archiveLevel}`);
  for (const r of def.requires ?? []) if ((s.research[r.id] ?? 0) < r.level) return fail(`Requires ${RESEARCH_BY_ID[r.id].name} ${r.level}`);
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
  log(s, `Research started: ${RESEARCH_BY_ID[id].name} ${next}.`);
  if (t >= 2 * 3600) maybeTrigger(s, 'long_timer', { seconds: t });
  return OK;
}

// ---------------- Training ----------------
export function startTraining(s: GameState, cls: TroopClass, count: number): ActionResult {
  count = Math.floor(count);
  if (count <= 0) return fail('Choose an amount');
  if (s.queues.train) return fail('Barracks busy');
  if (count > maxTrainBatch(s)) return fail(`Max batch ${maxTrainBatch(s)}`);
  const cost = trainCost(s, cls, count);
  if (!canAfford(s, cost)) { maybeTrigger(s, 'resource_shortfall', { short: shortfall(s, cost) }); return fail('Not enough resources', shortfall(s, cost)); }
  spend(s, cost);
  const t = trainTime(s, cls, count);
  s.queues.train = { id: uid('q'), kind: 'train', target: cls, amount: count, startAt: s.now, endAt: s.now + t * 1000 };
  log(s, `Training ${count} ${TROOPS[cls].name}s (T${troopTier(s).tier}).`);
  return OK;
}

// ---------------- Speed-ups & help ----------------
export function findQueue(s: GameState, id: string): QueueItem | null {
  return s.queues.build.find((q) => q.id === id) ?? (s.queues.research?.id === id ? s.queues.research : null) ?? (s.queues.train?.id === id ? s.queues.train : null);
}
// ---------------- Searchlight Charge ----------------
/** Spend Charge on the Searchlight: a Scan (focused beam for an aiming window) or a SWEEP (360° pulse). Fixed cost, no drain. */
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
/** Alliance Help: each help cuts max(1 min, 1% of remaining). Simulated allies respond over the next minutes. */
export function requestHelp(s: GameState, qid: string): ActionResult {
  const q = findQueue(s, qid);
  if (!q || q.kind === 'train') return fail('Help works on construction and research');
  if (q.helpRequested) return fail('Help already requested');
  q.helpRequested = true; q.helpsReceived = 0;
  s.stats.helpsRequested++;
  log(s, 'Covenant Help requested — Brass Tide members are responding.');
  return OK;
}
/** Applies pending ally helps; called by the tick. One help arrives every 8s of game time. */
export function processHelps(s: GameState, dtMs: number) {
  const all = [...s.queues.build, s.queues.research].filter((q): q is QueueItem => !!q && !!q.helpRequested);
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
export function armyMods(s: GameState, heroId: string | null): ArmyModifiers {
  return {
    tier: troopTier(s).tier,
    attackPct: researchBonus(s, 'troopAttack') + vipPerks(s).troopAttackPct,
    defensePct: researchBonus(s, 'troopDefense'),
    hpPct: researchBonus(s, 'troopHp') + (s.skins.equipped === 'leviathan_bone' ? 2 : 0),
    hero: heroId ? s.heroes[heroId] : null,
  };
}
export const bestHero = (s: GameState): string | null =>
  HEROES.filter((h) => isRecruited(s.heroes[h.id])).sort((a, b) => heroPower(s.heroes[b.id]) - heroPower(s.heroes[a.id]))[0]?.id ?? null;
export const homePower = (s: GameState) => armyPower(s.troops, armyMods(s, bestHero(s)));
export function totalPower(s: GameState): number {
  let p = homePower(s);
  for (const pl of Object.values(s.plots)) p += pl.level * pl.level * 30;
  for (const h of Object.values(s.heroes)) p += heroPower(h);
  for (const lv of Object.values(s.research)) p += lv * 250;
  return Math.round(p);
}
export const marchSlots = (s: GameState) => 1 + (level(s, 'subdock') > 0 ? 1 + Math.floor(level(s, 'subdock') / 6) : 0) + vipPerks(s).extraMarches;
/** Troops one march can carry; a leading hero's Rebreather adds Expedition Capacity. */
export const marchCapacity = (s: GameState, heroId?: string | null) => {
  const h = heroId ? s.heroes[heroId] : null, gear = h && isRecruited(h) ? heroStats(h).gear.capacityPct : 0;
  return Math.round((120 + level(s, 'barracks') * 40 + level(s, 'subdock') * 60) * (1 + (researchBonus(s, 'marchCapacity') + gear) / 100));
};
export const heroBusy = (s: GameState, id: string) => s.marches.some((m) => m.heroId === id && m.returnAt > s.now);

export function spendStamina(s: GameState, n: number): ActionResult {
  if (s.stamina < n) { maybeTrigger(s, 'stamina_empty', {}); return fail(`Need ${n} stamina (regenerates 1 per 3 min)`); }
  s.stamina -= n; s.stats.staminaSpent += n;
  return OK;
}

export function sendMarch(s: GameState, target: { type: 'monster' | 'tile'; id: string }, squad: Squad, heroId: string | null): ActionResult {
  if (s.marches.filter((m) => m.returnAt > s.now).length >= marchSlots(s)) return fail('No free march queues');
  const size = squadSize(squad);
  if (size <= 0) return fail('Assign troops');
  if (size > marchCapacity(s, heroId)) return fail(`March capacity ${marchCapacity(s, heroId)}`);
  for (const c of TROOP_CLASSES) if (squad[c] > s.troops[c]) return fail('Not enough troops at home');
  if (heroId && (!isRecruited(s.heroes[heroId]) || heroBusy(s, heroId))) return fail('Hero unavailable');
  let travel: number, allies = 0;
  if (target.type === 'monster') {
    const b = SEA_MONSTERS.find((x) => x.id === target.id);
    if (!b) return fail('Unknown target');
    const st = spendStamina(s, b.stamina);
    if (!st.ok) return st;
    travel = 20 + b.level * 6;
    if (b.rally) allies = 4;
  } else {
    const t = tileById(s.world, target.id);
    if (!t) return fail('Unknown tile');
    const chk = canAttackTile(s.world, t);
    if (!chk.ok) return fail(chk.reason!);
    travel = travelSeconds(s.world, t);
  }
  for (const c of TROOP_CLASSES) s.troops[c] -= squad[c];
  s.marches.push({ id: uid('m'), target, squad: { ...squad }, heroId, allies, departAt: s.now, arriveAt: s.now + travel * 1000, returnAt: s.now + travel * 2000, resolved: false });
  log(s, allies ? `Rally launched with ${allies} Brass Tide allies.` : `March launched (${size} troops${heroId ? `, ${HERO_BY_ID[heroId].name}` : ''}).`);
  return OK;
}

// ---------------- Expedition (multi-stage PvE) ----------------
export function expeditionBattle(s: GameState): ActionResult & { won?: boolean } {
  const st = expeditionStage(s.expedition.stage + 1);
  const hero = bestHero(s);
  claimIdle(s);
  const rep = simulateBattle(s, s.troops, armyMods(s, hero), st.enemy, { tier: st.tier, attackPct: 0, defensePct: 0, hpPct: 0 });
  s.lastReport = { ...rep, title: `Expedition ${st.stage}: ${st.name}` };
  if (rep.winner === 'attacker') {
    s.expedition.stage++;
    applyGrants(s, st.firstClear);
    passXp(s, st.boss ? 40 : 15);
    log(s, `Expedition stage ${st.stage} cleared${st.boss ? ` — ${st.name} defeated!` : ''}.`);
    return { ok: true, won: true };
  }
  maybeTrigger(s, 'battle_lost', { enemyPower: armyPower(st.enemy, { tier: st.tier, attackPct: 0, defensePct: 0, hpPct: 0 }) });
  log(s, `Expedition stage ${st.stage} failed. Strengthen your army and heroes.`);
  return { ok: true, won: false };
}
export function idleLoot(s: GameState): { bag: ResourceBag; hours: number } {
  const hours = Math.min(IDLE_CAP_HOURS, (s.now - s.expedition.idleSince) / HOUR);
  const per = expeditionStage(Math.max(1, s.expedition.stage)).idlePerHour;
  const bag: ResourceBag = {};
  if (s.expedition.stage > 0) for (const r of RESOURCE_IDS) bag[r] = Math.floor((per[r] ?? 0) * hours);
  return { bag, hours };
}
export function claimIdle(s: GameState): ResourceBag {
  const { bag } = idleLoot(s);
  for (const r of RESOURCE_IDS) s.resources[r] += bag[r] ?? 0;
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
  const rep = simulateBattle(s, s.troops, armyMods(s, bestHero(s)), b.enemy, { tier: b.tier, attackPct: 0, defensePct: 0, hpPct: 0 });
  s.lastReport = { ...rep, title: `Bounty: ${b.name}` };
  for (const c of TROOP_CLASSES) { const lost = Math.floor((rep.attackerStart[c] - rep.attackerEnd[c]) * 0.25); s.troops[c] -= lost; addWounded(s, c, lost); }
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
      squad: { ironclad: Math.round(per * 0.4), rifleman: Math.round(per * 0.35), sapper: Math.round(per * 0.25) } as Squad };
  });
}
export function arenaFight(s: GameState, idx: number): ActionResult & { won?: boolean } {
  if (arenaAttemptsLeft(s) <= 0) return fail('No arena attempts left today — resets at midnight');
  if (s.arena.day !== dayIndex(s.now)) { s.arena.day = dayIndex(s.now); s.arena.attempts = 0; }
  const opp = arenaOpponents(s)[idx];
  s.arena.attempts++;
  const rep = simulateBattle(s, s.troops, armyMods(s, bestHero(s)), opp.squad, armyMods(s, null));
  s.lastReport = { ...rep, title: `Arena vs ${opp.name}` };
  const won = rep.winner === 'attacker';
  s.arena.rating = Math.max(0, s.arena.rating + (won ? 18 + idx * 8 : -12));
  if (won) { s.stats.arenaWins++; s.gems += 10 + idx * 10; }
  else maybeTrigger(s, 'battle_lost', {});
  return { ok: true, won };
}

// ---------------- Healing ----------------
export function healWounded(s: GameState): ActionResult {
  const n = squadSize(s.wounded);
  if (!n) return fail('No wounded');
  const cost = { rations: n * 12, orichalcum: Math.ceil(n * 0.4) };
  if (!canAfford(s, cost)) return fail('Not enough resources', shortfall(s, cost));
  spend(s, cost);
  for (const c of TROOP_CLASSES) { s.troops[c] += s.wounded[c]; s.wounded[c] = 0; }
  return OK;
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
