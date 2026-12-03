import { BUILDINGS, type BuildingId } from '../data/buildings';
import { EXPEDITIONS } from '../data/pve';
import { RESEARCH_BY_ID } from '../data/research';
import { TROOPS, TROOP_CLASSES, emptySquad, type Squad, type TroopClass } from '../data/troops';
import { HERO_BY_ID } from '../data/heroes';
import { armyMods } from './actions';
import { simulateBattle } from './combat';
import { accrueProduction, grant } from './economy';
import { addShards } from './heroes';
import { nextRandom } from './rng';
import { log, type GameState, type March } from './state';
import { ownedVents, tileById } from './world';

type TimedEvent = { at: number; run: () => void };

/** Advances the simulation to `now`, applying production and resolving every timer in chronological order. */
export function advance(state: GameState, now: number): number {
  if (now <= state.now) return 0;
  const events: TimedEvent[] = [];
  for (const q of state.queues.build) events.push({ at: q.endAt, run: () => completeBuild(state, q.id) });
  const r = state.queues.research;
  if (r) events.push({ at: r.endAt, run: () => completeResearch(state) });
  const t = state.queues.train;
  if (t) events.push({ at: t.endAt, run: () => completeTraining(state) });
  for (const m of state.marches) {
    if (!m.resolved) events.push({ at: m.arriveAt, run: () => resolveMarch(state, m) });
    events.push({ at: m.returnAt, run: () => returnMarch(state, m) });
  }
  const due = events.filter((e) => e.at <= now).sort((a, b) => a.at - b.at);
  for (const e of due) {
    const at = Math.max(e.at, state.now);
    accrueProduction(state, (at - state.now) / 1000);
    state.now = at;
    e.run();
  }
  accrueProduction(state, (now - state.now) / 1000);
  state.now = now;
  rivalContest(state);
  return due.length;
}

function completeBuild(state: GameState, qid: string) {
  const i = state.queues.build.findIndex((q) => q.id === qid);
  if (i < 0) return;
  const q = state.queues.build[i];
  state.queues.build.splice(i, 1);
  const id = q.target as BuildingId;
  state.buildings[id] = q.amount;
  state.seasonPass.xp += 10 + q.amount * 2;
  log(state, `${BUILDINGS[id].name} reached Lv ${q.amount}.`);
}

function completeResearch(state: GameState) {
  const q = state.queues.research;
  if (!q) return;
  state.queues.research = null;
  state.research[q.target] = q.amount;
  state.seasonPass.xp += 15;
  log(state, `Research complete: ${RESEARCH_BY_ID[q.target].name} ${q.amount}.`);
}

function completeTraining(state: GameState) {
  const q = state.queues.train;
  if (!q) return;
  state.queues.train = null;
  const cls = q.target as TroopClass;
  state.troops[cls] += q.amount;
  state.seasonPass.xp += Math.ceil(q.amount / 10);
  log(state, `${q.amount} ${TROOPS[cls].name}s ready for duty.`);
}

function splitLosses(start: Squad, end: Squad, woundedRate: number) {
  const survivors = { ...end };
  const wounded = emptySquad();
  for (const c of TROOP_CLASSES) {
    const lost = start[c] - end[c];
    wounded[c] = Math.floor(lost * woundedRate);
  }
  return { survivors, wounded };
}

function resolveMarch(state: GameState, m: March) {
  m.resolved = true;
  const mods = armyMods(state, m.heroId);
  const lead = m.heroId ? ` under ${HERO_BY_ID[m.heroId].name}` : '';
  if (m.target.type === 'expedition') {
    const e = EXPEDITIONS.find((x) => x.id === m.target.id)!;
    const enemyMods = { tier: e.enemyTier, attackPct: 0, defensePct: 0, hpPct: 0 };
    const rep = simulateBattle(state, m.squad, mods, e.enemy, enemyMods);
    m.report = rep;
    state.lastReport = rep;
    const { survivors, wounded } = splitLosses(m.squad, rep.attackerEnd, 0.6);
    m.squad = survivors;
    for (const c of TROOP_CLASSES) state.wounded[c] += wounded[c];
    if (rep.winner === 'attacker') {
      const { passXp, heroShards, keys, ...res } = e.reward;
      m.loot = res;
      state.seasonPass.xp += passXp;
      if (keys) state.abyssKeys += keys;
      if (heroShards) {
        if (m.heroId) addShards(state, m.heroId, heroShards);
        else state.universalShards += heroShards;
      }
      log(state, `Victory${lead} against ${e.name}! Loot is on its way home.`);
    } else {
      log(state, `Defeat${lead} against ${e.name}. Survivors are withdrawing.`);
    }
  } else {
    const tile = tileById(state.world, m.target.id)!;
    const defMods = { tier: tile.garrisonTier, attackPct: tile.kind === 'sanctum' ? 20 : 0, defensePct: tile.kind === 'sanctum' ? 20 : 0, hpPct: 0 };
    const rep = simulateBattle(state, m.squad, mods, tile.garrison, defMods);
    m.report = rep;
    state.lastReport = rep;
    const { survivors, wounded } = splitLosses(m.squad, rep.attackerEnd, 0.5);
    for (const c of TROOP_CLASSES) state.wounded[c] += wounded[c];
    if (rep.winner === 'attacker') {
      tile.owner = 'player';
      // Leave a third of survivors as the new garrison.
      const garrison = emptySquad();
      for (const c of TROOP_CLASSES) { garrison[c] = Math.floor(survivors[c] / 3); survivors[c] -= garrison[c]; }
      tile.garrison = garrison;
      tile.garrisonTier = mods.tier;
      state.seasonPass.xp += 30 * Math.max(1, tile.level);
      log(state, tile.kind === 'sanctum'
        ? `THE CENTRAL SANCTUM HAS FALLEN to Brass Tide${lead}!`
        : `${tile.name} (Lv ${tile.level}) claimed for Brass Tide${lead}.`);
    } else {
      tile.garrison = rep.defenderEnd;
      log(state, `Assault on ${tile.name} repelled.`);
    }
    m.squad = survivors;
  }
}

function returnMarch(state: GameState, m: March) {
  if (!m.resolved) resolveMarch(state, m);
  for (const c of TROOP_CLASSES) state.troops[c] += m.squad[c];
  if (m.loot) grant(state, m.loot);
  state.marches = state.marches.filter((x) => x.id !== m.id);
}

const CONTEST_INTERVAL = 15 * 60_000;

/** Rival alliances periodically probe the weakest player-held vent. */
function rivalContest(state: GameState) {
  const w = state.world;
  if (state.now - w.lastContestAt < CONTEST_INTERVAL) return;
  w.lastContestAt = state.now;
  const held = ownedVents(w);
  if (!held.length || nextRandom(state) > 0.5) return;
  const target = held.reduce((a, b) => (a.level <= b.level ? a : b));
  const rival = w.alliances[Math.floor(nextRandom(state) * w.alliances.length)];
  const g = target.level * target.level * 18 + 20;
  const attacker = { ironclad: Math.round(g * 0.4), rifleman: Math.round(g * 0.35), sapper: Math.round(g * 0.25) };
  const rep = simulateBattle(state, attacker, { tier: target.level >= 4 ? 2 : 1, attackPct: 0, defensePct: 0, hpPct: 0 },
    target.garrison, { tier: target.garrisonTier, attackPct: 10, defensePct: 10, hpPct: 0 });
  if (rep.winner === 'attacker') {
    target.owner = rival.id;
    target.garrison = rep.attackerEnd;
    log(state, `[${rival.tag}] ${rival.name} seized ${target.name}! Rally to retake it.`);
  } else {
    target.garrison = rep.defenderEnd;
    log(state, `Brass Tide garrison at ${target.name} repelled a [${rival.tag}] raid.`);
  }
}
