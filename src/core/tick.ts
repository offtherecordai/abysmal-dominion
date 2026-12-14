import { hullAfterBattle, marchSub } from './drydock';
import { tickWars } from './wars';
import { resolveBeaconBurn } from './beacons';
import { OVERDRIVE, isSurgeSpawn, overdriveOn, scoreSurge, tickStorm } from './storm';
import { BUILDINGS, type BuildingId } from '../data/buildings';
import { domeTierFor } from '../data/dome';
import { RESEARCH_BY_ID } from '../data/research';
import { TROOPS, TROOP_CLASSES, emptySquad, fullSquad, squadCargo, squadSize, type Squad, type TroopClass } from '../data/troops';
import { HERO_BY_ID } from '../data/heroes';
import { maybeTrigger, MILESTONE_LEVELS } from '../monetization/offers';
import { armyMods, processHelps, prestigeLogin } from './actions';
import { fileReport, type ReportKind } from './reports';
import { challengersDuring, clearSlot, cutDredge, occupantAt, refreshGather, settleGather, NODE_NAME, nodeById, type PocketOccupant, type ResourceNode, NODE_RES } from './gather';
import { defeatSpawn, refreshMonsters } from './spawns';
import { leveledMonster } from './stateage';
import { teamCredit, tickCovenant } from './covenant';
import { bioCoresFor, resolveBehemoth, tickTerritory } from './territory';
import { simulateBattle, armyPower } from './combat';
import { accrue, addWounded, surgeAt } from './economy';
import { processPvp, resolveRaid } from './pvp';
import { VEIL_BOUNCE, tickVeil, tileVeil } from './veil';
import { burnHull, settleBreach, thermalBreachActive } from './breach';
import { contactById, refreshIntel, settleIntel } from './intel';
import { applyGrants } from './grants';
import { advanceTutorial, award, passXp, rolloverDaily } from './progress';
import { nextRandom } from './rng';
import { log, type GameState, type March } from './state';
import { resolveDomeMarch, tickWarden } from './warden';
import { ownedVents, tileById } from './world';
import { settleFreighters } from './ops/freighterEscort';
import { settleSurge } from './systems/covenantSurge';
import { syncDirective } from './systems/trenchDirective';
import { BATTLE_NAME, CITADEL_NAME, occupyCitadel, reinforceCitadel, tickCitadel } from './citadel';
import { RALLY_WAIT_MS } from './covrally';
import { tickCrew } from './crew';
import { creditDredge } from './blackcurrent';
import { nodePos as bcNodePos } from './mapgeo';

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
    // Rival captains reaching a Strata Pocket your squad is dredging: they fight you for it.
    const n = m.gather && nodeById(state, m.gather.nodeId);
    if (n) for (const o of challengersDuring(state, n, m, state.now, now)) events.push({ at: o.from, run: () => defendPocket(state, m, n, o) });
  }
  const due = events.filter((e) => e.at <= now).sort((a, b) => a.at - b.at);
  // Thermal Breach events (the burn running out, a forced teleport) count like any other, so the HUD and the map redraw.
  let breachEvents = 0;
  for (const e of due) {
    const at = Math.max(e.at, state.now);
    breachEvents += stepAccrue(state, at);
    e.run();
  }
  breachEvents += stepAccrue(state, now);
  refreshIntel(state);
  refreshGather(state);
  refreshMonsters(state);
  tickCitadel(state);
  settleFreighters(state);
  settleSurge(state);
  syncDirective(state);
  tickWarden(state);
  tickCovenant(state);
  tickCrew(state);
  tickTerritory(state);
  tickWars(state);
  const stormEvents = tickStorm(state) ? 1 : 0;
  rolloverDaily(state);
  prestigeLogin(state);
  surgeLog(state);
  rivalRaid(state);
  // A Ghost Veil that ran out is logged once (and counts as an event, so the HUD and the map redraw).
  const faded = tickVeil(state);
  const burning = thermalBreachActive(state);
  processPvp(state);
  // A hull that was already at 0 when the breach was lit gives out at once.
  if (settleBreach(state)) breachEvents++;
  if (thermalBreachActive(state) !== burning) breachEvents++;
  if (advanceTutorial(state) && state.tutorial.done) maybeTrigger(state, 'tutorial_done', {});
  return due.length + (faded ? 1 : 0) + breachEvents + stormEvents;
}

/**
 * Accrue in ≤10-minute steps so thermal integrity tracks surge windows accurately during offline catch-up. While a
 * Thermal Breach burns the steps shrink to a minute and stop exactly where the burn ends, so the hull gives out
 * (or the burn runs out) at the right moment. Returns how many breach events fired.
 */
function stepAccrue(state: GameState, to: number): number {
  let fired = 0;
  while (state.now < to) {
    const burning = thermalBreachActive(state);
    const next = burning ? Math.min(to, state.now + 60_000, state.breach.until) : Math.min(to, state.now + 600_000);
    accrue(state, (next - state.now) / 1000);
    burnHull(state, next);
    state.now = next;
    if (settleBreach(state)) fired++;
  }
  return fired;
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
  const prevTier = domeTierFor(state.plots.p_magmacore.level).tier;
  plot.building = b; plot.level = q.amount;
  state.stats.buildsCompleted++;
  award(state, 'build', 1);
  passXp(state, 8 + q.amount * 2);
  log(state, `${BUILDINGS[b].name} reached Lv ${q.amount}.`);
  if (b === 'magmacore') {
    const tier = domeTierFor(q.amount);
    if (tier.tier > prevTier) {
      log(state, `✦ THE DOME EXPANDS — ${tier.name}! New plots unlocked.`);
      state.seenTier = tier.tier;
      maybeTrigger(state, 'magmacore_tier', { tier: tier.tier });
    }
    // Friction → relief: a 2-hour Dominion Milestone Pack at Magma Core Lv 5, 10, 15 and 20.
    if ((MILESTONE_LEVELS as readonly number[]).includes(q.amount)) maybeTrigger(state, 'core_milestone', { level: q.amount });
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

/** A hunting fleet this many times stronger than its Leviathan loses no hulls outright. */
export const EASY_HUNT_RATIO = 2;
/** What is left of a fleet that fought alongside allies, plus who was damaged (to the Medbay) and who sank. */
function casualtiesFor(state: GameState, m: March, ratio: number, woundShare: number): { damaged: Squad; lost: Squad } {
  const damaged = emptySquad(), lost = emptySquad();
  for (const c of TROOP_CLASSES) {
    const before = m.squad[c] ?? 0;
    const afloat = Math.round(before * ratio);
    const down = before - afloat;
    const toBay = Math.floor(down * woundShare);
    const sunk = addWounded(state, c, toBay);
    damaged[c] = toBay - sunk; lost[c] = down - damaged[c];
    m.squad[c] = afloat;
  }
  return { damaged, lost };
}

function resolveMarch(state: GameState, m: March) {
  // Raids on real players are settled by the game server, which holds both players' saves.
  if (m.target.type === 'realplayer') return;
  // A real Covenant rally waits at the target for the server's shared battle (core/covrally.ts); after 30 minutes
  // without one (the Covenant dissolved, the server never heard) it fights on its own.
  if (m.rally?.realId && !m.rallyOutcome && state.now < m.arriveAt + RALLY_WAIT_MS) return;
  m.resolved = true;
  m.squad = fullSquad(m.squad);
  // Guard Fleets and strikes on predators (core/warden.ts).
  if (m.target.type === 'dome') { resolveDomeMarch(state, m); return; }
  // A Covenant rally on the Trench Behemoth of an Abyssal Hunt (core/territory.ts).
  if (m.target.type === 'lure') { resolveBehemoth(state, m); return; }
  // A fleet sent to burn a Hostile Covenant's beacon (core/beacons.ts).
  if (m.target.type === 'beacon') { resolveBeaconBurn(state, m); return; }
  const heroIds = m.heroIds ?? (m.heroId ? [m.heroId] : []);
  const mods = { ...armyMods(state, heroIds, { rally: !!m.rally }), sub: marchSub(m) };
  const lead = heroIds[0] && HERO_BY_ID[heroIds[0]] ? ` under ${HERO_BY_ID[heroIds[0]].name}` : '';
  if (m.target.type === 'player') { resolveRaid(state, m); return; }
  if (m.target.type === 'node') { resolveDredge(state, m, mods, lead); return; }
  if (m.target.type === 'intel') { resolveIntel(state, m, mods); return; }
  if (m.target.type === 'monster') {
    // The monster at the level it had when the fleet set out (older marches: its kind's own level).
    const b = leveledMonster(m.target.id, m.lv)!;
    // Rally: the Covenant members who answered add their own fleets (each ~80% of yours).
    const army = fullSquad(m.squad);
    // Offline NPC rallies add stand-in fleets (~80% of yours each); a real rally's battle was fought by the server.
    if (m.allies && !m.rallyOutcome) for (const c of TROOP_CLASSES) army[c] += Math.round(m.squad[c] * 0.8 * m.allies);
    const surging = isSurgeSpawn(state, m.spawn);
    // A storm boss's signature ability weakens the attacking fleet for this battle (and may thicken its own hull).
    const sb = b.storm, db = sb?.debuff;
    const fleetMods = db ? { ...mods, attackPct: mods.attackPct + (db.attackPct ?? 0), defensePct: mods.defensePct + (db.defensePct ?? 0), hpPct: mods.hpPct + (db.hpPct ?? 0) } : mods;
    const rep = m.rallyOutcome?.rep ?? simulateBattle(state, army, fleetMods, b.enemy, { tier: b.tier, attackPct: 0, defensePct: 0, hpPct: sb?.selfHpPct ?? 0, fortified: true });
    // A shared rally battle: each contingent keeps the same share of its subs as the combined fleet did.
    const ratio = squadSize(rep.attackerEnd) / Math.max(1, squadSize(m.rallyOutcome ? rep.attackerStart : army));
    const won = rep.winner === 'attacker';
    // A first hunt, or a win over a far weaker Leviathan, costs repairs but no hulls: every sub knocked out is
    // towed to the Medbay (only a full Medbay can still sink one).
    const enemyPower = armyPower(b.enemy, { tier: b.tier, attackPct: 0, defensePct: 0, hpPct: 0 });
    const easy = won && !b.rally && (state.stats.monstersKilled === 0 || armyPower(army, mods) >= enemyPower * EASY_HUNT_RATIO);
    const cas = casualtiesFor(state, m, ratio, easy ? 1 : 0.7);
    if (won) {
      state.stats.monstersKilled++;
      defeatSpawn(state, m.spawn);
      award(state, b.rally ? 'rally' : 'monster', 1); award(state, 'kill', squadSize(b.enemy));
      if (b.rally) state.stats.rallies++; teamCredit(state, 'rallies', 1);
      passXp(state, b.rally ? 60 : 20);
      // Hunts feed the Symbionts: Nutrient Slurry from every kill, Helix Samples from the bigger ones.
      // A rally's extras are sized for a Lv 8 Guardian: an early-state, lower-level one gives a share (never under a quarter).
      const rf = b.rally ? Math.min(1, Math.max(0.25, b.level / 8)) : 1, rx = (n: number) => Math.max(1, Math.round(n * rf));
      m.loot = [...b.reward, { type: 'combatManuals', amount: b.rally ? rx(20) : 3 + b.level }, { type: 'material', id: 'nutrientSlurry', amount: b.rally ? rx(40) : 6 + b.level * 2 }, { type: 'material', id: 'bioCores', amount: b.rally ? rx(bioCoresFor(b.id, b.level)) : bioCoresFor(b.id, b.level) }, ...(b.rally || b.level >= 4 ? [{ type: 'material' as const, id: 'helixSamples' as const, amount: b.rally ? rx(8) : Math.ceil(b.level / 4) }] : []),
        // BioTags of a random hero: 1-2 Standard from a hunt, 1 Veteran from a big one, 3 Veteran from a Kraken rally.
        { type: 'tagDraw' as const, rarity: (b.rally && b.level >= 5) || b.level >= 8 ? 'epic' as const : 'rare' as const, amount: b.rally ? rx(3) : b.level >= 8 ? 1 : b.level >= 4 ? 2 : 1 }];
      // Core Overdrive: +20% on the resources a hunt brings home.
      if (overdriveOn(state)) m.loot = m.loot.map((g) => (g.type === 'resources' ? { ...g, bag: Object.fromEntries(Object.entries(g.bag).map(([r, n]) => [r, Math.round((n ?? 0) * (1 + OVERDRIVE.yieldPct / 100))])) } : g));
      // A storm boss counts toward this storm's recovery rewards (its own drops are in its reward list).
      if (surging) scoreSurge(state);
      log(state, b.rally ? `Rally victory over ${b.name}! Loot shared with ${m.allies} Covenant members.` : `${b.name} slain${lead}.`);
    } else {
      // Snare: the fleet is held in the boss's jaws before it can limp home.
      if (sb?.snareMs) m.returnAt += sb.snareMs;
      log(state, `Defeated by ${b.name}${lead}. ${sb?.snareMs ? `${sb.ability}: the fleet is held ${Math.round(sb.snareMs / 60_000)} minutes before it` : 'Damaged subs'} limp${sb?.snareMs ? 's' : ''} home to the Trench Medbay.`);
      maybeTrigger(state, 'battle_lost', { enemyPower: armyPower(b.enemy, { tier: b.tier, attackPct: 0, defensePct: 0, hpPct: 0 }) });
    }
    // The squadron that carried the fleet: a loss, or a costly win, sends it for a refit (an easy hunt costs no hull).
    if (!easy) hullAfterBattle(state, b.rally ? 'rally' : 'striker', won, squadSize(m.squad) + squadSize(cas.damaged) + squadSize(cas.lost), squadSize(cas.damaged) + squadSize(cas.lost), b.name);
    fileReport(state, b.rally ? 'rally' : 'hunt', `${b.rally ? 'Kraken Rally' : 'Leviathan Hunt'}: ${b.name}`, rep, { ...cas, loot: m.loot ?? [], allies: m.allies,
      scene: { mode: b.rally ? 'boss' : 'hunt', name: b.name, level: b.level, monster: b.id } });
    return;
  }
  const tile = tileById(state.world, m.target.id)!;
  // The dome raised a Ghost Veil while the fleet was sailing: it bounces harmlessly, no battle.
  if (tile.kind === 'rival' && tileVeil(state, tile)) { log(state, `${VEIL_BOUNCE}: your fleet bounced harmlessly off ${tile.name} and is returning.`); return; }
  const citadel = tile.kind === 'citadel';
  if (citadel) {
    // Bring the Battle Of The Abyss up to this moment, so the fleet meets whoever holds the Citadel right now.
    tickCitadel(state);
    if (!state.citadel?.live) { log(state, `The ${BATTLE_NAME} ended before your fleet arrived: ${CITADEL_NAME} is sealed. The fleet turns for home.`); return; }
    if (state.citadel.real) {
      // The real battle: the fleet joins it on the game server, which fights it and returns what is left.
      (state.citOut ??= []).push({ id: `ca${m.id}`, kind: 'assault', squad: { ...m.squad }, mods });
      m.squad = emptySquad();
      log(state, `Your fleet reached ${CITADEL_NAME}: the battle report comes with your next sync.`);
      return;
    }
    if (tile.owner === 'player') { m.squad = reinforceCitadel(state, tile, m.squad); return; }
  }
  // A Citadel assault is a Covenant rally, and so is a one-tap rally on a Hostile outpost: the members who answered sail with you.
  const rallied = (citadel || !!m.rally) && !!m.allies;
  const army = fullSquad(m.squad);
  if (rallied) for (const k of TROOP_CLASSES) army[k] += Math.round(m.squad[k] * 0.8 * m.allies!);
  const rep = simulateBattle(state, army, mods, tile.garrison, { tier: tile.garrisonTier, attackPct: citadel ? 20 : 0, defensePct: citadel ? 20 : 0, hpPct: 0, fortified: true });
  // Your own share of the afloat (the rally's losses are spread evenly).
  const afloat = { ...rep.attackerEnd };
  if (rallied) for (const c of TROOP_CLASSES) afloat[c] = Math.min(m.squad[c], Math.round(m.squad[c] * (army[c] ? rep.attackerEnd[c] / army[c] : 0)));
  const damaged = emptySquad(), lost = emptySquad();
  for (const c of TROOP_CLASSES) {
    const down = m.squad[c] - afloat[c], toBay = Math.floor(down * 0.5), sunk = addWounded(state, c, toBay);
    damaged[c] = toBay - sunk; lost[c] = down - damaged[c];
  }
  award(state, 'kill', squadSize(tile.garrison) - squadSize(rep.defenderEnd));
  if (rep.winner === 'attacker') {
    tile.owner = 'player';
    const garrison = emptySquad();
    for (const c of TROOP_CLASSES) { garrison[c] = Math.floor(afloat[c] / 3); afloat[c] -= garrison[c]; }
    tile.garrison = garrison; tile.garrisonTier = mods.tier;
    state.stats.cellsCaptured++; award(state, 'capture', 1); passXp(state, 30 * Math.max(1, tile.level));
    if (citadel) occupyCitadel(state, tile, m.squad, m.allies ?? 0);
    log(state, citadel ? `${CITADEL_NAME.toUpperCase()} HAS FALLEN to ${state.world.playerPact.name}${lead}! Hold it: every second of occupation counts.` : `${tile.name} claimed for ${state.world.playerPact.name}${lead}.`);
  } else {
    tile.garrison = rep.defenderEnd;
    log(state, `Assault on ${tile.name} repelled.`);
    maybeTrigger(state, 'battle_lost', {});
  }
  if (tile.kind === 'rival') (state.sieges ??= {})[tile.id] = { at: state.now, breached: rep.winner === 'attacker' };
  hullAfterBattle(state, rallied ? 'rally' : 'striker', rep.winner === 'attacker', m.squad, squadSize(damaged) + squadSize(lost), tile.name);
  fileReport(state, 'assault', `${citadel ? BATTLE_NAME : 'Assault'}: ${tile.name}`, rep, { damaged, lost, allies: rallied ? m.allies : undefined,
    scene: { mode: 'siege', name: tile.name, level: tile.level, tile: tile.kind, outpost: tile.kind !== 'rival' && tile.kind !== 'citadel' } });
  m.squad = afloat;
}

/** A Sonar Radar dispatch arrived: rescue and salvage just succeed; hunts fight, and Kraken rallies fight with the members who answered. */
function resolveIntel(state: GameState, m: March, mods: ReturnType<typeof armyMods>) {
  const c = contactById(state, m.target.id);
  if (!c) return;
  if (c.kind === 'salvage') { settleIntel(state, m, true); return; }
  if (c.kind === 'rescue') { resolveBeacon(state, m, mods, c); return; }
  const army = fullSquad(m.squad);
  if (m.allies) for (const k of TROOP_CLASSES) army[k] += Math.round(m.squad[k] * 0.8 * m.allies);
  const rep = simulateBattle(state, army, mods, c.enemy, { tier: c.tier, attackPct: 0, defensePct: 0, hpPct: 0, fortified: true });
  const ratio = squadSize(rep.attackerEnd) / Math.max(1, squadSize(army));
  const cas = casualtiesFor(state, m, ratio, 0.7);
  const won = rep.winner === 'attacker';
  if (won) {
    state.stats.monstersKilled++;
    award(state, c.kind === 'kraken' ? 'rally' : 'monster', 1); award(state, 'kill', squadSize(c.enemy));
    if (c.kind === 'kraken') state.stats.rallies++; teamCredit(state, 'rallies', 1);
    passXp(state, c.kind === 'kraken' ? 60 : 20);
  }
  const kind: ReportKind = c.kind === 'kraken' ? 'rally' : 'intel';
  hullAfterBattle(state, c.kind === 'kraken' ? 'rally' : 'scout', won, squadSize(m.squad) + squadSize(cas.damaged) + squadSize(cas.lost), squadSize(cas.damaged) + squadSize(cas.lost), c.name);
  fileReport(state, kind, `${c.kind === 'kraken' ? 'Kraken Rally' : 'Contact Hunt'}: ${c.name}`, rep, { ...cas, loot: won ? c.reward : [], allies: m.allies,
    scene: { mode: c.kind === 'kraken' ? 'boss' : 'hunt', name: c.name, level: c.level, monster: c.monsterId, kraken: c.kind === 'kraken' } });
  settleIntel(state, m, won);
}

/**
 * Distress Beacon: the fleet reaches the downed pod and trench scavengers ambush it. Ward them off and the
 * beacon's reward is recovered (claim it on the Sonar Radar); lose and the beacon stays on the radar to retry.
 * The ambush is sized to the fleet you sent (about a third of it), so a sensible dispatch nearly always wins.
 */
function resolveBeacon(state: GameState, m: March, mods: ReturnType<typeof armyMods>, c: NonNullable<ReturnType<typeof contactById>>) {
  const size = Math.max(6, Math.round(squadSize(m.squad) * 0.34));
  const ambush = { ironclad: Math.round(size * 0.2), rifleman: Math.round(size * 0.45), sapper: Math.round(size * 0.35), rally: 0 };
  const rep = simulateBattle(state, m.squad, mods, ambush, { tier: Math.max(1, c.tier), attackPct: 0, defensePct: 0, hpPct: 0 });
  const ratio = squadSize(rep.attackerEnd) / Math.max(1, squadSize(m.squad));
  const cas = casualtiesFor(state, m, ratio, 0.8);
  const won = rep.winner === 'attacker';
  if (won) award(state, 'kill', squadSize(ambush));
  hullAfterBattle(state, 'scout', won, squadSize(m.squad) + squadSize(cas.damaged) + squadSize(cas.lost), squadSize(cas.damaged) + squadSize(cas.lost), c.name);
  fileReport(state, 'intel', `Distress Beacon: ${c.name}`, rep, { ...cas, loot: won ? c.reward : [], scene: { mode: 'beacon', name: c.name, level: c.level } });
  settleIntel(state, m, won);
}

// ---------------- Strata Pockets: one occupant each, contested by battle ----------------
/** The squad sails straight home with nothing: beaten off a pocket, or the pocket was closed to it. */
function turnBack(m: March) {
  const travel = Math.max(1000, m.returnAt - (m.holdUntil ?? m.arriveAt));
  m.gather = undefined; m.loot = undefined; m.holdUntil = undefined;
  m.returnAt = m.arriveAt + travel;
}
/** One pocket contest: your squad against another captain's. Your squad is always the report's first side. */
function pocketBattle(state: GameState, m: March, mods: ReturnType<typeof armyMods>, n: ResourceNode, o: PocketOccupant, defending: boolean) {
  const rep = simulateBattle(state, m.squad, mods, o.squad, { tier: o.tier, attackPct: 0, defensePct: defending ? 0 : 5, hpPct: 0 });
  const ratio = squadSize(rep.attackerEnd) / Math.max(1, squadSize(m.squad));
  const won = rep.winner === 'attacker';
  const cas = casualtiesFor(state, m, ratio, 0.75);
  if (won) award(state, 'kill', squadSize(o.squad));
  const who = `[${o.tag}] ${o.name}`;
  hullAfterBattle(state, 'sentinel', won, squadSize(m.squad) + squadSize(cas.damaged) + squadSize(cas.lost), squadSize(cas.damaged) + squadSize(cas.lost), `contest with ${who}`);
  fileReport(state, 'contest', `${defending ? 'Pocket Defense' : 'Pocket Contest'}: ${NODE_NAME[n.kind]}`, rep, { ...cas, loot: [], scene: { mode: 'contest', name: who, level: n.level } });
  return won;
}
/** Your squad reaches its pocket: dredge it, contest the rival anchored there, or turn back from a Covenant ally's. */
function resolveDredge(state: GameState, m: March, mods: ReturnType<typeof armyMods>, lead: string) {
  const n = m.gather && nodeById(state, m.gather.nodeId);
  const o = n ? occupantAt(state, n, m.arriveAt, true) : null; // ignoreYou: this squad itself counts as anchored from now
  if (!n || !o) { settleGather(state, m); return; }
  const who = `[${o.tag}] ${o.name}`;
  if (o.side === 'ally') { turnBack(m); log(state, `The ${NODE_NAME[n.kind]} is occupied by Covenant ally ${who}: your squad turns back.`); return; }
  if (!pocketBattle(state, m, mods, n, o, false)) {
    turnBack(m);
    log(state, `Contest lost${lead}: ${who} holds the ${NODE_NAME[n.kind]} and your squad retreats to the Home Dome.`);
    return;
  }
  clearSlot(state, n, o.slot);
  // The afloat take over the pocket: what they can carry, dredged in proportionally less time.
  const g = m.gather!, cap = Math.floor(squadCargo(m.squad));
  if (cap < g.amount && m.holdUntil) { const k = cap / Math.max(1, g.amount); m.holdUntil = m.arriveAt + Math.max(5000, Math.round((m.holdUntil - m.arriveAt) * k)); g.amount = cap; }
  log(state, `Contest won${lead}: ${who} retreats with their cargo and your squad takes over the ${NODE_NAME[n.kind]}.`);
  if (g.amount > 0) settleGather(state, m); else turnBack(m);
}
/** A rival captain reaches the pocket your squad is dredging. Win and you keep dredging; lose and you retreat with what is lifted. */
function defendPocket(state: GameState, m: March, n: ResourceNode, o: PocketOccupant) {
  if (!m.gather || !m.resolved || m.holdUntil === undefined || m.holdUntil <= o.from || !state.marches.includes(m)) return;
  if ((state.gather.cleared?.[n.id] ?? -1) >= o.slot) return;
  const heroIds = m.heroIds ?? (m.heroId ? [m.heroId] : []);
  const who = `[${o.tag}] ${o.name}`;
  if (pocketBattle(state, m, armyMods(state, heroIds), n, o, true)) {
    clearSlot(state, n, o.slot);
    log(state, `${who} tried to take your ${NODE_NAME[n.kind]} and was driven off. Dredging continues.`);
    if (squadSize(m.squad) < 0.5) cutDredge(state, m, o.from);
    return;
  }
  const keep = cutDredge(state, m, o.from);
  log(state, `${who} took your ${NODE_NAME[n.kind]}: your squad retreats to the Home Dome with ${keep.toLocaleString('en-US')} resources.`);
}

function returnMarch(state: GameState, m: March) {
  if (m.target.type === 'realplayer' && !m.resolved) return; // still waiting for the server to settle it
  if (m.rally?.realId && !m.resolved && !m.rallyOutcome && state.now < m.arriveAt + RALLY_WAIT_MS) return; // waiting for the rally's shared battle
  if (!m.resolved) resolveMarch(state, m);
  for (const c of TROOP_CLASSES) state.troops[c] = (state.troops[c] ?? 0) + (m.squad[c] ?? 0);
  if (m.loot) applyGrants(state, m.loot);
  if (m.gather) {
    const n = nodeById(state, m.gather.nodeId);
    log(state, `Dredging squad home from the ${n ? NODE_NAME[n.kind] : 'Strata Pocket'} with ${m.gather.amount.toLocaleString('en-US')} resources.`);
    // The Black Current: points for what was dredged (double in a band) and the band's extra yield.
    const pos = n ? bcNodePos(state.world, n) : null;
    if (n && pos) { const r = creditDredge(state, m.gather.amount, NODE_RES[n.kind], pos.x, pos.y, m.departAt ?? m.arriveAt); if (r.pts) log(state, `Black Current: +${r.pts.toLocaleString('en-US')} points${r.bonus ? ` and ${r.bonus.toLocaleString('en-US')} extra from the current` : ''}.`); }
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
  const rival = w.pacts[Math.floor(nextRandom(state) * w.pacts.length)];
  const g = target.level * target.level * 18 + 20;
  const rep = simulateBattle(state, { ironclad: Math.round(g * 0.4), rifleman: Math.round(g * 0.35), sapper: Math.round(g * 0.25), rally: 0 },
    { tier: target.level >= 4 ? 2 : 1, attackPct: 0, defensePct: 0, hpPct: 0 }, target.garrison, { tier: target.garrisonTier, attackPct: 10, defensePct: 10, hpPct: 0 });
  if (rep.winner === 'attacker') { target.owner = rival.id; target.garrison = rep.attackerEnd; log(state, `[${rival.tag}] seized ${target.name}! Rally to retake it.`); }
  else { target.garrison = rep.defenderEnd; log(state, `Defenders at ${target.name} repelled a [${rival.tag}] raid.`); }
}
