import { BUILDINGS, type BuildingId } from '../data/buildings';
import { HERO_BY_ID } from '../data/heroes';
import { EXPEDITIONS } from '../data/pve';
import { RESEARCH_BY_ID } from '../data/research';
import { TROOPS, TROOP_CLASSES, squadSize, type Squad, type TroopClass } from '../data/troops';
import { PASS_TRACK, passLevel } from '../monetization/seasonPass';
import { applyGrant } from '../monetization/store';
import { VIP_DAILY_LOGIN_POINTS, vipPerks } from '../monetization/vip';
import { armyPower, type ArmyModifiers } from './combat';
import {
  buildingCost, buildingTime, canAfford, maxTrainBatch, researchBonus, researchCost, researchTime, spend,
  trainCost, trainTime, troopTier,
} from './economy';
import { PERMANENT, dayIndex, log, uid, type GameState, type QueueItem } from './state';
import { canAttackTile, tileById, travelSeconds } from './world';

export type ActionResult = { ok: true } | { ok: false; reason: string };
const fail = (reason: string): ActionResult => ({ ok: false, reason });
const OK: ActionResult = { ok: true };

// ---------------- Builders ----------------
export function builderSlots(state: GameState): number {
  return 1 + (state.secondBuilderUntil > state.now ? 1 : 0);
}
export const hasPermanentSecondBuilder = (s: GameState) => s.secondBuilderUntil === PERMANENT;

export function buildCheck(state: GameState, id: BuildingId): ActionResult {
  const def = BUILDINGS[id];
  const pending = state.queues.build.find((q) => q.target === id);
  if (pending) return fail('Already under construction');
  const next = state.buildings[id] + 1;
  if (next > def.maxLevel) return fail('Max level');
  if (def.gatedByObelisk && next > state.buildings.obelisk) return fail(`Requires Obelisk Lv ${next}`);
  for (const r of def.requires ?? []) if (state.buildings[r.building] < r.level) return fail(`Requires ${BUILDINGS[r.building].name} Lv ${r.level}`);
  if (state.queues.build.length >= builderSlots(state)) return fail('All builders busy');
  if (!canAfford(state, buildingCost(id, next))) return fail('Not enough resources');
  return OK;
}

export function startBuild(state: GameState, id: BuildingId): ActionResult {
  const chk = buildCheck(state, id);
  if (!chk.ok) return chk;
  const next = state.buildings[id] + 1;
  spend(state, buildingCost(id, next));
  const t = buildingTime(state, id, next);
  state.queues.build.push({ id: uid('q'), kind: 'build', target: id, amount: next, startAt: state.now, endAt: state.now + t * 1000 });
  log(state, `Construction started: ${BUILDINGS[id].name} → Lv ${next}.`);
  return OK;
}

// ---------------- Research ----------------
export function researchCheck(state: GameState, id: string): ActionResult {
  const def = RESEARCH_BY_ID[id];
  if (!def) return fail('Unknown research');
  if (state.buildings.archive < 1) return fail('Build the Tide Archive');
  if (state.queues.research) return fail('Archive busy');
  const next = (state.research[id] ?? 0) + 1;
  if (next > def.maxLevel) return fail('Max level');
  if (state.buildings.archive < def.archiveLevel) return fail(`Requires Archive Lv ${def.archiveLevel}`);
  for (const r of def.requires ?? []) if ((state.research[r.id] ?? 0) < r.level) return fail(`Requires ${RESEARCH_BY_ID[r.id].name} ${r.level}`);
  if (!canAfford(state, researchCost(id, next))) return fail('Not enough resources');
  return OK;
}

export function startResearch(state: GameState, id: string): ActionResult {
  const chk = researchCheck(state, id);
  if (!chk.ok) return chk;
  const next = (state.research[id] ?? 0) + 1;
  spend(state, researchCost(id, next));
  const t = researchTime(state, id, next);
  state.queues.research = { id: uid('q'), kind: 'research', target: id, amount: next, startAt: state.now, endAt: state.now + t * 1000 };
  log(state, `Research started: ${RESEARCH_BY_ID[id].name} ${next}.`);
  return OK;
}

// ---------------- Training ----------------
export function startTraining(state: GameState, cls: TroopClass, count: number): ActionResult {
  count = Math.floor(count);
  if (count <= 0) return fail('Choose an amount');
  if (state.queues.train) return fail('Barracks busy');
  if (count > maxTrainBatch(state)) return fail(`Max batch ${maxTrainBatch(state)}`);
  const cost = trainCost(state, cls, count);
  if (!canAfford(state, cost)) return fail('Not enough resources');
  spend(state, cost);
  const t = trainTime(state, cls, count);
  state.queues.train = { id: uid('q'), kind: 'train', target: cls, amount: count, startAt: state.now, endAt: state.now + t * 1000 };
  log(state, `Training ${count} ${TROOPS[cls].name}s (T${troopTier(state).tier}).`);
  return OK;
}

// ---------------- Speed-ups ----------------
export function findQueue(state: GameState, queueId: string): QueueItem | null {
  return state.queues.build.find((q) => q.id === queueId)
    ?? (state.queues.research?.id === queueId ? state.queues.research : null)
    ?? (state.queues.train?.id === queueId ? state.queues.train : null);
}

/** Gem cost to instantly finish: ~1 gem per minute, discounted for long timers. */
export function gemsToFinish(secondsLeft: number): number {
  const m = secondsLeft / 60;
  return Math.max(1, Math.ceil(m <= 60 ? m : 60 + (m - 60) * 0.6));
}

export function useSpeedup(state: GameState, queueId: string, minutes: number): ActionResult {
  const q = findQueue(state, queueId);
  if (!q) return fail('Queue not found');
  const left = Math.ceil((q.endAt - state.now) / 60000);
  const use = Math.min(minutes, state.speedupMinutes, left);
  if (use <= 0) return fail('No speed-ups');
  state.speedupMinutes -= use;
  q.endAt -= use * 60000;
  return OK;
}

export function finishWithGems(state: GameState, queueId: string): ActionResult {
  const q = findQueue(state, queueId);
  if (!q) return fail('Queue not found');
  const cost = gemsToFinish((q.endAt - state.now) / 1000);
  if (state.gems < cost) return fail('Not enough Tide Gems');
  state.gems -= cost;
  q.endAt = state.now;
  return OK;
}

export function canFreeFinish(state: GameState, q: QueueItem): boolean {
  return q.endAt - state.now <= vipPerks(state).freeFinishMinutes * 60000;
}
export function freeFinish(state: GameState, queueId: string): ActionResult {
  const q = findQueue(state, queueId);
  if (!q) return fail('Queue not found');
  if (!canFreeFinish(state, q)) return fail('Too much time left');
  q.endAt = state.now;
  return OK;
}

// ---------------- Marches ----------------
export function armyMods(state: GameState, heroId: string | null): ArmyModifiers {
  return {
    tier: troopTier(state).tier,
    attackPct: researchBonus(state, 'troopAttack'),
    defensePct: researchBonus(state, 'troopDefense'),
    hpPct: researchBonus(state, 'troopHp'),
    hero: heroId ? state.heroes[heroId] : null,
  };
}

export function marchSlots(state: GameState) {
  return 1 + Math.floor(state.buildings.subdock / 5) + (state.buildings.subdock > 0 ? 1 : 0) + vipPerks(state).extraMarchSlots;
}
export function marchCapacity(state: GameState) {
  return Math.round((100 + state.buildings.subdock * 60 + state.buildings.barracks * 20) * (1 + researchBonus(state, 'marchCapacity') / 100));
}

export function heroBusy(state: GameState, heroId: string) {
  return state.marches.some((m) => m.heroId === heroId && m.returnAt > state.now);
}

export function sendMarch(state: GameState, target: { type: 'expedition' | 'tile'; id: string }, squad: Squad, heroId: string | null): ActionResult {
  const active = state.marches.filter((m) => m.returnAt > state.now).length;
  if (active >= marchSlots(state)) return fail('No free march slots');
  const size = squadSize(squad);
  if (size <= 0) return fail('Assign troops');
  if (size > marchCapacity(state)) return fail(`March capacity ${marchCapacity(state)}`);
  for (const c of TROOP_CLASSES) if (squad[c] > state.troops[c]) return fail('Not enough troops at home');
  if (heroId) {
    if (!state.heroes[heroId] || state.heroes[heroId].stars < 1) return fail('Hero not recruited');
    if (heroBusy(state, heroId)) return fail(`${HERO_BY_ID[heroId].name} is already deployed`);
  }
  let travel: number;
  if (target.type === 'expedition') {
    const e = EXPEDITIONS.find((x) => x.id === target.id);
    if (!e) return fail('Unknown expedition');
    travel = e.travel;
  } else {
    const t = tileById(state.world, target.id);
    if (!t) return fail('Unknown tile');
    const chk = canAttackTile(state.world, t);
    if (!chk.ok) return fail(chk.reason!);
    travel = travelSeconds(state.world, t);
  }
  for (const c of TROOP_CLASSES) state.troops[c] -= squad[c];
  const departAt = state.now;
  state.marches.push({
    id: uid('m'), target, squad: { ...squad }, heroId, departAt,
    arriveAt: departAt + travel * 1000, returnAt: departAt + travel * 2000, resolved: false,
  });
  log(state, `March launched (${size} troops${heroId ? `, led by ${HERO_BY_ID[heroId].name}` : ''}).`);
  return OK;
}

export function homePower(state: GameState): number {
  return armyPower(state.troops, armyMods(state, null));
}

export function healWounded(state: GameState): ActionResult {
  const n = squadSize(state.wounded);
  if (!n) return fail('No wounded');
  const cost = { rations: n * 15, orichalcum: Math.ceil(n * 0.5) };
  if (!canAfford(state, cost)) return fail('Not enough resources');
  spend(state, cost);
  for (const c of TROOP_CLASSES) { state.troops[c] += state.wounded[c]; state.wounded[c] = 0; }
  log(state, `${n} wounded troops returned to duty.`);
  return OK;
}

// ---------------- Monetization claims ----------------
export function monthlyCardActive(state: GameState) { return state.monthlyCard.until > state.now; }
export function canClaimMonthly(state: GameState) {
  return monthlyCardActive(state) && state.monthlyCard.lastClaimDay !== dayIndex(state.now);
}
export function claimMonthlyCard(state: GameState): ActionResult {
  if (!canClaimMonthly(state)) return fail('Nothing to claim');
  state.monthlyCard.lastClaimDay = dayIndex(state.now);
  state.gems += 100;
  state.speedupMinutes += 15;
  log(state, 'Monthly Supply Card: 100 Tide Gems + 15m speed-up claimed.');
  return OK;
}

export function dailyLogin(state: GameState): boolean {
  const d = dayIndex(state.now);
  if (state.lastVipLoginDay === d) return false;
  state.lastVipLoginDay = d;
  state.vipPoints += VIP_DAILY_LOGIN_POINTS;
  const daily = vipPerks(state).dailyGems;
  state.gems += daily;
  log(state, `Daily login: +${VIP_DAILY_LOGIN_POINTS} VIP points${daily ? `, +${daily} Tide Gems` : ''}.`);
  return true;
}

export function claimPassReward(state: GameState, level: number, track: 'free' | 'premium'): ActionResult {
  const lvl = PASS_TRACK[level - 1];
  if (!lvl) return fail('Bad level');
  if (passLevel(state.seasonPass.xp) < level) return fail('Level not reached');
  if (track === 'premium' && !state.seasonPass.premium) return fail('Premium track locked');
  const claimed = track === 'free' ? state.seasonPass.claimedFree : state.seasonPass.claimedPremium;
  if (claimed.includes(level)) return fail('Already claimed');
  claimed.push(level);
  for (const g of lvl[track]) applyGrant(state, g);
  return OK;
}
