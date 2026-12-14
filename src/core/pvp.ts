/**
 * PvP: raiding other commanders' domes, being raided, scouting and relocation. Protection is the Ghost Veil
 * (core/veil.ts): veiled domes cannot be scouted or raided, and a veiled commander shatters the veil to attack.
 * Opponents come from the simulated server population (`rivals`); a live server replaces `pvpTargets`
 * and the incoming-raid scheduler with real players while keeping every rule here.
 */
import { outpostPct } from './outposts';
import { damageHull, hullAfterBattle, hullGate } from './drydock';
import { ALLIED_BLOCK, clusterPct, standing } from './accord';
import { garrisonPct, isRallyRaid, RALLY_MULT } from './sonar';
import { fileReport } from './reports';
import { domeTierFor } from '../data/dome';
import { RESOURCE_IDS, type ResourceBag } from '../data/resources';
import { TROOP_CLASSES, emptySquad, squadSize, type Squad } from '../data/troops';
import { maybeTrigger } from '../monetization/offers';
import { armyMods, bestHero, heroBusy, marchCapacity, marchSlots, type ActionResult } from './actions';
import { armyPower, simulateBattle, type ArmyModifiers } from './combat';
import { addWounded, buildingBonus, canAfford, grantResources, level, marchTravel, magmaCoreLevel, shortfall, spend, vaultProtected } from './economy';
import { award, passXp } from './progress';
import { nextRandom } from './rng';
import { rivals } from './social';
import { HOUR, MIN, log, uid, type GameState, type March, type PvpState } from './state';
export { newPvp, NEWCOMER_VEIL_DAYS } from './state';
import { EMERGENCY_VEIL_MIN, VEIL_BOUNCE, emergencyVeil, shatterVeil, veilGate, veiled } from './veil';
import { homeTile } from './world';
import { igniteBreach } from './breach';
import { PREDATOR_HUNT_MULT, isBullying, isPredator, lootScale, noteRogue, recordStrike } from './warden';
import { totalPower } from './actions';

export const RAID_LOOT_PCT = 0.25;
export const RAID_WARNING_MIN = 15;
export const CARRY_PER_TROOP = 40;

export interface PvpTarget {
  id: string; name: string; covenant: string; magmacore: number; power: number; x: number; y: number;
  /** Under a Ghost Veil until this time (0 = exposed): no scouting, no raids. */
  veiled: boolean; veilUntil: number;
  squad: Squad; tier: number; loot: ResourceBag; defense: ArmyModifiers;
}

const hash = (n: number) => { let x = (n ^ 0x9e3779b9) >>> 0; x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0; return (x ^ (x >>> 13)) >>> 0; };

/** The 10 commanders closest to your Magma Core level, with deterministic bases that evolve over time. */
export function pvpTargets(s: GameState): PvpTarget[] {
  const me = magmaCoreLevel(s), size = s.world.size;
  const window8h = Math.floor(s.now / (8 * HOUR));
  return rivals(s).map((r, i) => ({ r, i })).sort((a, b) => Math.abs(a.r.magmacore - me) - Math.abs(b.r.magmacore - me) || a.i - b.i).slice(0, 10).map(({ r, i }) => {
    const h = hash(i * 7919 + 17);
    const veiled = hash(i * 31 + window8h) % 5 === 0;
    const tier = Math.min(5, Math.max(1, Math.ceil(r.magmacore / 6)));
    const troops = Math.max(30, Math.round(r.power / (18 + tier * 6)));
    const mix = [0.38 + (h % 7) / 50, 0.32 + ((h >>> 3) % 7) / 50];
    const squad: Squad = { ironclad: Math.round(troops * mix[0]), rifleman: Math.round(troops * mix[1]), sapper: 0, rally: 0 };
    squad.sapper = Math.max(0, troops - squad.ironclad - squad.rifleman);
    const sinceRaid = s.now - (s.pvp.raidedAt[`pl${i}`] ?? 0);
    const refill = Math.min(1, sinceRaid / (6 * HOUR));
    const richness = 0.6 + ((h >>> 7) % 80) / 100;
    const loot: ResourceBag = {};
    for (const res of RESOURCE_IDS) loot[res] = Math.round(1800 * Math.pow(r.magmacore, 1.55) * richness * refill * (res === 'orichalcum' ? 0.08 : res === 'isotope' ? 0.02 : 1));
    return {
      id: `pl${i}`, name: r.name, covenant: r.covenant, magmacore: r.magmacore, power: r.power,
      x: h % size, y: (h >>> 11) % size,
      veiled, veilUntil: veiled ? (window8h + 1) * 8 * HOUR : 0, squad, tier, loot,
      defense: { tier, attackPct: r.magmacore * 1.2, defensePct: r.magmacore * 1.5, hpPct: r.magmacore, fortified: true },
    };
  });
}
export const targetById = (s: GameState, id: string) => pvpTargets(s).find((t) => t.id === id);
export const scoutCost = (s: GameState) => ({ rations: 150 * magmaCoreLevel(s) });
export const isScouted = (s: GameState, id: string) => (s.pvp.scouted[id] ?? 0) > s.now - HOUR;
export const raidTravelSeconds = (s: GameState, t: { x: number; y: number }) => { const h = homeTile(s.world); return 30 + 18 * Math.hypot(t.x - h.x, t.y - h.y); };

/** Send a recon probe. A veiled dome cannot be probed; a veiled commander shatters their own veil to probe (`shatter`). */
export function scout(s: GameState, id: string, shatter = false): ActionResult {
  const t = targetById(s, id);
  if (!t) return { ok: false, reason: 'Target out of range' };
  if (t.veiled) return { ok: false, reason: VEIL_BOUNCE };
  const cost = scoutCost(s);
  if (!canAfford(s, cost)) return { ok: false, reason: 'Not enough resources', short: shortfall(s, cost) };
  const gate = veilGate(s, shatter);
  if (!gate.ok) return gate;
  shatterVeil(s);
  spend(s, cost);
  s.pvp.scouted[id] = s.now;
  log(s, `Sonar scouts report on ${t.name}: ${squadSize(t.squad)} troops, power ${Math.round(armyPower(t.squad, t.defense))}.`);
  return { ok: true };
}

export function launchRaid(s: GameState, id: string, squad: Squad, heroId: string | null, shatter = false): ActionResult {
  const t = targetById(s, id);
  if (!t) return { ok: false, reason: 'Target out of range' };
  if (t.veiled) return { ok: false, reason: VEIL_BOUNCE };
  if (standing(s, t.covenant) === 'allied') return { ok: false, reason: ALLIED_BLOCK(t.covenant) };
  if (s.marches.filter((m) => m.returnAt > s.now).length >= marchSlots(s)) return { ok: false, reason: 'No free march queues' };
  const hull = hullGate(s, 'striker'); if (!hull.ok) return hull;
  const size = squadSize(squad);
  if (size <= 0) return { ok: false, reason: 'Assign some subs' };
  if (size > marchCapacity(s, heroId)) return { ok: false, reason: `March capacity ${marchCapacity(s, heroId)}` };
  for (const c of TROOP_CLASSES) if (squad[c] > s.troops[c]) return { ok: false, reason: 'Not enough troops at home' };
  if (heroId && heroBusy(s, heroId)) return { ok: false, reason: 'Hero unavailable' };
  const gate = veilGate(s, shatter);
  if (!gate.ok) return gate;
  shatterVeil(s);
  if (s.pvp.nextIncomingAt < s.now + 2 * HOUR) s.pvp.nextIncomingAt = s.now + 2 * HOUR;
  for (const c of TROOP_CLASSES) s.troops[c] -= squad[c];
  const travel = marchTravel(s, raidTravelSeconds(s, t));
  s.marches.push({ id: uid('m'), target: { type: 'player', id }, squad: { ...squad }, heroId, departAt: s.now, arriveAt: s.now + travel * 1000, returnAt: s.now + travel * 2000, resolved: false });
  log(s, `Raid launched on ${t.name} [${t.covenant}].`);
  return { ok: true };
}

/** Called by the tick when a raid march arrives. */
export function resolveRaid(s: GameState, m: March) {
  const t = targetById(s, m.target.id);
  const mods = { ...armyMods(s, m.heroId), sub: 'striker' as const };
  if (!t) { log(s, 'Raid target relocated — march returning.'); return; }
  // The target raised a Ghost Veil while the fleet was sailing: it bounces harmlessly, no battle, no losses.
  if (t.veiled) {
    log(s, `${VEIL_BOUNCE}: your raid on ${t.name} bounced harmlessly and the fleet is returning.`);
    s.pvp.history.unshift({ at: s.now, dir: 'out', name: t.name, won: false, loot: {}, veil: true });
    s.pvp.history.length = Math.min(s.pvp.history.length, 20);
    return;
  }
  const rep = simulateBattle(s, m.squad, mods, t.squad, t.defense);
  s.lastReport = { ...rep, title: `Raid: ${t.name}` };
  for (const c of TROOP_CLASSES) addWounded(s, c, (m.squad[c] - rep.attackerEnd[c]) * 0.6);
  hullAfterBattle(s, 'striker', rep.winner === 'attacker', m.squad, squadSize(m.squad) - squadSize(rep.attackerEnd), `raid on ${t.name}`);
  m.squad = { ...rep.attackerEnd };
  const kills = squadSize(t.squad) - squadSize(rep.defenderEnd);
  award(s, 'kill', kills);
  const loot: ResourceBag = {};
  if (rep.winner === 'attacker') {
    let carry = squadSize(m.squad) * CARRY_PER_TROOP * (1 + level(s, 'subdock') * 0.05);
    const avail = RESOURCE_IDS.reduce((a, r) => a + (t.loot[r] ?? 0) * RAID_LOOT_PCT * 2, 0);
    const ratio = avail > 0 ? Math.min(1, carry / avail) : 0;
    // Anti-bully: a raid on a dome more than 2.5x weaker than you hauls a fraction of the plunder and counts as a predator strike.
    const mine = totalPower(s), k = lootScale(mine, t.power);
    for (const r of RESOURCE_IDS) { loot[r] = Math.floor((t.loot[r] ?? 0) * RAID_LOOT_PCT * 2 * ratio * k); carry -= loot[r]!; }
    if (isBullying(mine, t.power)) { log(s, `${t.name} is far weaker than you: plunder cut to ${Math.round(k * 100)}%.`); recordStrike(s); }
    m.loot = [{ type: 'resources', bag: loot }];
    s.pvp.raidedAt[t.id] = s.now;
    s.pvp.wins++; s.stats.raidsWon++;
    passXp(s, 40);
    log(s, `Raid on ${t.name} succeeded — hauling ${RESOURCE_IDS.reduce((a, r) => a + (loot[r] ?? 0), 0).toLocaleString()} resources home.`);
  } else {
    log(s, `Raid on ${t.name} was repelled.`);
    maybeTrigger(s, 'battle_lost', { enemyPower: rep.defenderPower });
  }
  s.pvp.history.unshift({ at: s.now, dir: 'out', name: t.name, won: rep.winner === 'attacker', loot });
  fileReport(s, 'raid', `Raid: ${t.name}`, rep, { loot: m.loot ?? [], scene: { mode: 'siege', name: t.name, tile: 'rival' } });
  s.pvp.history.length = Math.min(s.pvp.history.length, 20);
}

/** Incoming raids: warned ahead, bounced by a Ghost Veil, resolved against your home garrison. */
export function processPvp(s: GameState) {
  const p = s.pvp;
  for (let guard = 0; guard < 20; guard++) {
    if (p.incoming) {
      if (s.now < p.incoming.arriveAt) return;
      const inc = p.incoming; p.incoming = null;
      if (veiled(s)) {
        log(s, `${VEIL_BOUNCE}: ${inc.attacker}'s fleet bounced harmlessly off your veil.`);
        p.history.unshift({ at: s.now, dir: 'in', name: inc.attacker, won: true, loot: {}, veil: true });
        p.history.length = Math.min(p.history.length, 20);
      } else defend(s, inc);
      p.nextIncomingAt = inc.arriveAt + (4 + nextRandom(s) * 6) * HOUR;
      continue;
    }
    if (s.now < p.nextIncomingAt - RAID_WARNING_MIN * MIN) return;
    // No commander sails on a veiled dome: the next raid waits until the veil is down.
    if (veiled(s)) { p.nextIncomingAt = p.veilUntil + (2 + nextRandom(s) * 4) * HOUR; continue; }
    const home = armyPower(s.troops, armyMods(s, bestHero(s)));
    const pool = rivals(s);
    const r = pool[Math.floor(nextRandom(s) * pool.length)];
    // Wardens hunt a flagged Abyssal Predator harder.
    const hunted = isPredator(s);
    const strength = Math.max(800, home * (0.7 + nextRandom(s) * 0.6)) * (hunted ? PREDATOR_HUNT_MULT : 1);
    const tier = Math.min(5, domeTierFor(magmaCoreLevel(s)).tier);
    const per = armyPower({ ironclad: 1, rifleman: 1, sapper: 1, rally: 0 }, { tier, attackPct: 0, defensePct: 0, hpPct: 0 }) / 3;
    // Some raids come as a Covenant Rally: a heavier fleet (seeded from the raid itself, so the RNG stream is untouched).
    const at = Math.max(s.now, p.nextIncomingAt), rally = isRallyRaid(r.name, at);
    const n = Math.max(20, Math.round((strength * (rally ? RALLY_MULT : 1)) / per));
    const a = 0.25 + nextRandom(s) * 0.25, b = 0.25 + nextRandom(s) * 0.25;
    const squad: Squad = { ironclad: Math.round(n * a), rifleman: Math.round(n * b), sapper: Math.max(0, n - Math.round(n * a) - Math.round(n * b)), rally: 0 };
    p.incoming = { attacker: r.name, pact: r.covenant, squad, tier, arriveAt: at, power: r.power, ...(rally ? { rally: true } : {}) };
    log(s, hunted ? `⚠ Warden ${r.name} [${r.covenant}] is hunting you, Abyssal Predator: a reinforced fleet is marching on your dome!` : rally ? `⚠ [${r.covenant}] ${r.name} launched a Covenant Rally on your dome!` : `⚠ ${r.name} [${r.covenant}] is marching on your dome!`);
  }
}

function defend(s: GameState, inc: NonNullable<PvpState['incoming']>) {
  const mods = armyMods(s, bestHero(s));
  const def: ArmyModifiers = { ...mods, defensePct: mods.defensePct + level(s, 'dome') * 1.5 + buildingBonus(s, 'bulkhead') + clusterPct(s, 'defensePct') + outpostPct(s, 'defensePct') + garrisonPct(s), hpPct: mods.hpPct + level(s, 'dome'), fortified: true };
  const home = { ...s.troops };
  const rep = simulateBattle(s, inc.squad, { tier: inc.tier, attackPct: 0, defensePct: 0, hpPct: 0 }, squadSize(home) ? home : emptySquad(), def);
  s.lastReport = { ...rep, title: `Defense vs ${inc.attacker}` };
  let dead = 0;
  for (const c of TROOP_CLASSES) {
    const lost = home[c] - rep.defenderEnd[c];
    s.troops[c] = rep.defenderEnd[c];
    dead += addWounded(s, c, lost * 0.8) + Math.ceil(lost * 0.2);
  }
  award(s, 'kill', squadSize(inc.squad) - squadSize(rep.attackerEnd));
  const loot: ResourceBag = {};
  const won = rep.winner === 'defender';
  if (!won) {
    const prot = vaultProtected(s);
    // Anti-bully: an attacker more than 2.5x your power takes a fraction of the plunder, and is noted as a rogue.
    const mine = totalPower(s), k = lootScale(inc.power ?? 0, mine);
    if (isBullying(inc.power ?? 0, mine)) noteRogue(s, inc.attacker);
    for (const r of RESOURCE_IDS) { loot[r] = Math.floor(Math.max(0, s.resources[r] - prot) * RAID_LOOT_PCT * k); s.resources[r] -= loot[r]!; }
    log(s, `Your dome was raided by ${inc.attacker}.${k < 1 ? ` They are far stronger than you, so the plunder was cut to ${Math.round(k * 100)}%.` : ''} ${dead} subs lost. A ${EMERGENCY_VEIL_MIN}-minute Emergency Ghost Veil is up.`);
    // No Ghost Veil stood in the way, so the hull is breached: it burns for 30 minutes (core/breach.ts).
    igniteBreach(s, inc.attacker);
    // The dome's own Sentinel squadron stood in the line and limps into the Hull-Repair Bay.
    damageHull(s, 'sentinel', 'heavy', `Home Dome defense vs ${inc.attacker}`);
    emergencyVeil(s);
    maybeTrigger(s, 'battle_lost', { enemyPower: rep.attackerPower });
  } else {
    grantResources(s, { orichalcum: 20 * magmaCoreLevel(s) });
    s.relicEssence += 5;
    log(s, `Your Home Dome defenses repelled ${inc.attacker}'s raid!`);
  }
  s.pvp.history.unshift({ at: s.now, dir: 'in', name: inc.attacker, won, loot });
  s.pvp.history.length = Math.min(s.pvp.history.length, 20);
}

