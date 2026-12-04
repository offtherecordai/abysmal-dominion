import { BUILDINGS, type BuildingId } from '../data/buildings';
import { SEA_MONSTERS } from '../data/content';
import { domeTierFor } from '../data/dome';
import { RESEARCH_BY_ID } from '../data/research';
import { TROOPS, TROOP_CLASSES, emptySquad, fullSquad, squadSize, type Squad, type TroopClass } from '../data/troops';
import { HERO_BY_ID } from '../data/heroes';
import { maybeTrigger } from '../monetization/offers';
import { armyMods, processHelps, vipLogin } from './actions';
import { fileReport, type ReportKind } from './reports';
import { refreshGather, settleGather, NODE_NAME, nodeById } from './gather';
import { tickCovenant } from './covenant';
import { simulateBattle, armyPower } from './combat';
import { accrue, addWounded, surgeAt } from './economy';
import { processPvp, resolveRaid } from './pvp';
import { contactById, refreshIntel, settleIntel } from './intel';
import { applyGrants } from './grants';
import { advanceTutorial, award, passXp, rolloverDaily } from './progress';
import { nextRandom } from './rng';
import { log, type GameState, type March } from './state';
import { ownedVents, tileById } from './world';

type TimedEvent = { at: number; run: () => void };

/** Advance the simulation to `now`, resolving timers in order with production/thermal accrual between them. */
export function advance(state: GameState, now: number): number {
  // now === state.now still runs: it settles anything already due (e.g. a march whose raid the server just resolved).
  if (now < state.now) return 0;
  processHelps(state, now - state.now);
  const events: TimedEvent[] = [];
  for (const q of state.queues.build) events.push({ at: q.endAt, run: () => completeBuild(state, q.id) });
  const r = state.queues.research; if (r) events.push({ at: r.endAt, run: () => completeResearch(state) });
  const t = state.queues.train; if (t) events.push({ at: t.endAt, run: () => completeTraining(state) });
  const rp = state.queues.repair; if (rp) events.push({ at: rp.endAt, run: () => completeRepair(state) });
  for (const m of state.marches) {
    if (!m.resolved) events.push({ at: m.arriveAt, run: () => resolveMarch(state, m) });
    events.push({ at: m.returnAt, run: () => returnMarch(state, m) });
  }
  const due = events.filter((e) => e.at <= now).sort((a, b) => a.at - b.at);
  for (const e of due) {
    const at = Math.max(e.at, state.now);
    stepAccrue(state, at);
    e.run();
  }
  stepAccrue(state, now);
  refreshIntel(state);
  refreshGather(state);
  tickCovenant(state);
  rolloverDaily(state);
  vipLogin(state);
  surgeLog(state);
  rivalRaid(state);
  processPvp(state);
  if (advanceTutorial(state) && state.tutorial.done) maybeTrigger(state, 'tutorial_done', {});
  return due.length;
}

/** Accrue in ≤10-minute steps so thermal integrity tracks surge windows accurately during offline catch-up. */
function stepAccrue(state: GameState, to: number) {
  while (state.now < to) {
    const next = Math.min(to, state.now + 600_000);
    accrue(state, (next - state.now) / 1000);
    state.now = next;
  }
}

/** Dedupe key lives on the state (not a module variable) so one server process can host many players. */
function surgeLog(state: GameState) {
  const sg = surgeAt(state);
  if (!sg) return;
  const key = `${sg.startAt}:${sg.active}`;
  if (key === state.surgeLogKey) return;
  state.surgeLogKey = key;
  log(state, sg.active ? `⚠ ${sg.name} hits the dome! Heat demand ×${sg.intensity.toFixed(2)}.` : `${sg.name} incoming — reinforce heat output now.`);
}

function completeBuild(state: GameState, qid: string) {
  const i = state.queues.build.findIndex((q) => q.id === qid);
  if (i < 0) return;
  const q = state.queues.build[i];
  state.queues.build.splice(i, 1);
  const plot = state.plots[q.target];
  const b = q.building as BuildingId;
  const prevTier = domeTierFor(state.plots.p_obelisk.level).tier;
  plot.building = b; plot.level = q.amount;
  state.stats.buildsCompleted++;
  award(state, 'build', 1);
  passXp(state, 8 + q.amount * 2);
  log(state, `${BUILDINGS[b].name} reached Lv ${q.amount}.`);
  if (b === 'obelisk') {
    const tier = domeTierFor(q.amount);
    if (tier.tier > prevTier) {
      log(state, `✦ THE DOME EXPANDS — ${tier.name}! New plots unlocked.`);
      state.seenTier = tier.tier;
      maybeTrigger(state, 'obelisk_tier', { tier: tier.tier });
    }
  }
}

function completeResearch(state: GameState) {
  const q = state.queues.research; if (!q) return;
  state.queues.research = null;
  if (!RESEARCH_BY_ID[q.target]) return;
  state.research[q.target] = q.amount;
  state.stats.researchCompleted++;
  award(state, 'research', 1); passXp(state, 15);
  log(state, `Trench Engineering complete: ${RESEARCH_BY_ID[q.target].name} Lv ${q.amount}.`);
}

function completeTraining(state: GameState) {
  const q = state.queues.train; if (!q) return;
  state.queues.train = null;
  const cls = q.target as TroopClass;
  state.troops[cls] += q.amount;
  state.stats.troopsTrained += q.amount;
  award(state, 'train', q.amount); passXp(state, Math.ceil(q.amount / 10));
  log(state, `${q.amount} ${TROOPS[cls].name}${q.amount === 1 ? '' : 's'} commissioned and docked.`);
}

function completeRepair(state: GameState) {
  const q = state.queues.repair; if (!q) return;
  state.queues.repair = null;
  for (const c of TROOP_CLASSES) state.troops[c] += q.squad?.[c] ?? 0;
  log(state, `Trench Medbay: ${q.amount} sub${q.amount === 1 ? '' : 's'} repaired and back in service.`);
}

/** Survivors of a fleet that fought alongside allies, plus who was damaged (to the Medbay) and who sank. */
function casualtiesFor(state: GameState, m: March, ratio: number, woundShare: number): { damaged: Squad; lost: Squad } {
  const damaged = emptySquad(), lost = emptySquad();
  for (const c of TROOP_CLASSES) {
    const before = m.squad[c] ?? 0;
    const survivors = Math.round(before * ratio);
    const down = before - survivors;
    const toBay = Math.floor(down * woundShare);
    const sunk = addWounded(state, c, toBay);
    damaged[c] = toBay - sunk; lost[c] = down - damaged[c];
    m.squad[c] = survivors;
  }
  return { damaged, lost };
}

function resolveMarch(state: GameState, m: March) {
  // Raids on real players are settled by the game server, which holds both players' saves.
  if (m.target.type === 'realplayer') return;
  m.resolved = true;
  m.squad = fullSquad(m.squad);
  const heroIds = m.heroIds ?? (m.heroId ? [m.heroId] : []);
  const mods = armyMods(state, heroIds);
  const lead = heroIds[0] && HERO_BY_ID[heroIds[0]] ? ` under ${HERO_BY_ID[heroIds[0]].name}` : '';
  if (m.target.type === 'player') { resolveRaid(state, m); return; }
  if (m.target.type === 'node') { settleGather(state, m); return; }
  if (m.target.type === 'intel') { resolveIntel(state, m, mods); return; }
  if (m.target.type === 'monster') {
    const b = SEA_MONSTERS.find((x) => x.id === m.target.id)!;
    // Rally: the Covenant members who answered add their own fleets (each ~80% of yours).
    const army = fullSquad(m.squad);
    if (m.allies) for (const c of TROOP_CLASSES) army[c] += Math.round(m.squad[c] * 0.8 * m.allies);
    const rep = simulateBattle(state, army, mods, b.enemy, { tier: b.tier, attackPct: 0, defensePct: 0, hpPct: 0 });
    const ratio = squadSize(rep.attackerEnd) / Math.max(1, squadSize(army));
    const cas = casualtiesFor(state, m, ratio, 0.7);
    const won = rep.winner === 'attacker';
    if (won) {
      state.stats.monstersKilled++;
      award(state, b.rally ? 'rally' : 'monster', 1); award(state, 'kill', squadSize(b.enemy));
      if (b.rally) state.stats.rallies++;
      passXp(state, b.rally ? 60 : 20);
      m.loot = [...b.reward, { type: 'combatManuals', amount: b.rally ? 20 : 3 + b.level }];
      log(state, b.rally ? `Rally victory over ${b.name}! Loot shared with ${m.allies} Covenant members.` : `${b.name} slain${lead}.`);
    } else {
      log(state, `Defeated by ${b.name}${lead}. Damaged subs limp home to the Trench Medbay.`);
      maybeTrigger(state, 'battle_lost', { enemyPower: armyPower(b.enemy, { tier: b.tier, attackPct: 0, defensePct: 0, hpPct: 0 }) });
    }
    fileReport(state, b.rally ? 'rally' : 'hunt', `${b.rally ? 'Kraken Rally' : 'Leviathan Hunt'}: ${b.name}`, rep, { ...cas, loot: m.loot ?? [], allies: m.allies });
    return;
  }
  const tile = tileById(state.world, m.target.id)!;
  const sanct = tile.kind === 'sanctum';
  const rep = simulateBattle(state, m.squad, mods, tile.garrison, { tier: tile.garrisonTier, attackPct: sanct ? 20 : 0, defensePct: sanct ? 20 : 0, hpPct: 0 });
  const survivors = { ...rep.attackerEnd };
  const damaged = emptySquad(), lost = emptySquad();
  for (const c of TROOP_CLASSES) {
    const down = m.squad[c] - rep.attackerEnd[c], toBay = Math.floor(down * 0.5), sunk = addWounded(state, c, toBay);
    damaged[c] = toBay - sunk; lost[c] = down - damaged[c];
  }
  award(state, 'kill', squadSize(tile.garrison) - squadSize(rep.defenderEnd));
  if (rep.winner === 'attacker') {
    tile.owner = 'player';
    const garrison = emptySquad();
    for (const c of TROOP_CLASSES) { garrison[c] = Math.floor(survivors[c] / 3); survivors[c] -= garrison[c]; }
    tile.garrison = garrison; tile.garrisonTier = mods.tier;
    state.stats.tilesCaptured++; award(state, 'capture', 1); passXp(state, 30 * Math.max(1, tile.level));
    log(state, sanct ? `THE CENTRAL SANCTUM HAS FALLEN to ${state.world.playerAlliance.name}${lead}!` : `${tile.name} claimed for ${state.world.playerAlliance.name}${lead}.`);
  } else {
    tile.garrison = rep.defenderEnd;
    log(state, `Assault on ${tile.name} repelled.`);
    maybeTrigger(state, 'battle_lost', {});
  }
  fileReport(state, 'assault', `Assault: ${tile.name}`, rep, { damaged, lost });
  m.squad = survivors;
}

/** A Sonar Radar dispatch arrived: rescue and salvage just succeed; hunts fight, and Kraken rallies fight with the members who answered. */
function resolveIntel(state: GameState, m: March, mods: ReturnType<typeof armyMods>) {
  const c = contactById(state, m.target.id);
  if (!c) return;
  if (c.kind === 'rescue' || c.kind === 'salvage') { settleIntel(state, m, true); return; }
  const army = fullSquad(m.squad);
  if (m.allies) for (const k of TROOP_CLASSES) army[k] += Math.round(m.squad[k] * 0.8 * m.allies);
  const rep = simulateBattle(state, army, mods, c.enemy, { tier: c.tier, attackPct: 0, defensePct: 0, hpPct: 0 });
  const ratio = squadSize(rep.attackerEnd) / Math.max(1, squadSize(army));
  const cas = casualtiesFor(state, m, ratio, 0.7);
  const won = rep.winner === 'attacker';
  if (won) {
    state.stats.monstersKilled++;
    award(state, c.kind === 'kraken' ? 'rally' : 'monster', 1); award(state, 'kill', squadSize(c.enemy));
    if (c.kind === 'kraken') state.stats.rallies++;
    passXp(state, c.kind === 'kraken' ? 60 : 20);
  }
  const kind: ReportKind = c.kind === 'kraken' ? 'rally' : 'intel';
  fileReport(state, kind, `${c.kind === 'kraken' ? 'Kraken Rally' : 'Intel Hunt'}: ${c.name}`, rep, { ...cas, loot: won ? c.reward : [], allies: m.allies });
  settleIntel(state, m, won);
}

function returnMarch(state: GameState, m: March) {
  if (m.target.type === 'realplayer' && !m.resolved) return; // still waiting for the server to settle it
  if (!m.resolved) resolveMarch(state, m);
  for (const c of TROOP_CLASSES) state.troops[c] = (state.troops[c] ?? 0) + (m.squad[c] ?? 0);
  if (m.loot) applyGrants(state, m.loot);
  if (m.gather) {
    const n = nodeById(state, m.gather.nodeId);
    log(state, `Gathering fleet home from the ${n ? NODE_NAME[n.kind] : 'node'} with ${m.gather.amount.toLocaleString('en-US')} resources.`);
  }
  state.marches = state.marches.filter((x) => x.id !== m.id);
}

function rivalRaid(state: GameState) {
  const w = state.world;
  if (state.now - w.lastContestAt < 15 * 60_000) return;
  w.lastContestAt = state.now;
  const held = ownedVents(w);
  if (!held.length || nextRandom(state) > 0.5) return;
  const target = held.reduce((a, b) => (a.level <= b.level ? a : b));
  const rival = w.alliances[Math.floor(nextRandom(state) * w.alliances.length)];
  const g = target.level * target.level * 18 + 20;
  const rep = simulateBattle(state, { ironclad: Math.round(g * 0.4), rifleman: Math.round(g * 0.35), sapper: Math.round(g * 0.25), rally: 0 },
    { tier: target.level >= 4 ? 2 : 1, attackPct: 0, defensePct: 0, hpPct: 0 }, target.garrison, { tier: target.garrisonTier, attackPct: 10, defensePct: 10, hpPct: 0 });
  if (rep.winner === 'attacker') { target.owner = rival.id; target.garrison = rep.attackerEnd; log(state, `[${rival.tag}] seized ${target.name}! Rally to retake it.`); }
  else { target.garrison = rep.defenderEnd; log(state, `Garrison at ${target.name} repelled a [${rival.tag}] raid.`); }
}
