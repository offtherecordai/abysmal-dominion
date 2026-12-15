/**
 * Raids between real players. The game server loads both saves and calls these functions; they reuse the same
 * battle, loot, Ghost Veil and history rules as raids on simulated rivals (pvp.ts), so balance stays in one place.
 */
import { outpostPct } from './outposts';
import { damageHull, hullAfterBattle, hullGate } from './drydock';
import { clusterPct } from './accord';
import { garrisonPct } from './sonar';
import { isBullying, lootScale, noteRogue, recordStrike } from './warden';
import { RESOURCE_IDS, type ResourceBag } from '../data/resources';
import { TROOP_CLASSES, emptySquad, squadSize, type Squad } from '../data/troops';
import { maybeTrigger } from '../monetization/offers';
import { armyMods, bestHero, heroBusy, marchCapacity, marchSlots, totalPower, type ActionResult } from './actions';
import { armyPower, simulateBattle, type ArmyModifiers } from './combat';
import { addWounded, canAfford, level, magmaCoreLevel, shortfall, spend, vaultProtected } from './economy';
import { isRecruited } from './heroes';
import { award, passXp } from './progress';
import { CARRY_PER_TROOP, RAID_LOOT_PCT, scoutCost } from './pvp';
import { HOUR, log, type GameState, type March } from './state';
import { EMERGENCY_VEIL_MIN, VEIL_BOUNCE, emergencyVeil, shatterVeil, veilGate, veiled } from './veil';
import { igniteBreach, lostTrail } from './breach';
import { tilePos, toCoord } from './mapgeo';
import { homeTile } from './world';

/** Raids are only allowed between commanders within this many Magma Core levels (no farming new players). */
export const REAL_RAID_LEVEL_RANGE = 5;
export const REAL_RAID_MIN_SEC = 90;
export const REAL_RAID_MAX_SEC = 300;
/** A player can only be hit by this many real raids per rolling 24 hours. */
export const REAL_RAIDS_PER_DAY = 6;

import { ALLIED_BLOCK, standing } from './accord';
import { arrived, defendingSquad, shareLosses } from './picket';
import { injureCrew } from './crew';
import { attackStance, defenseStance } from './stance';
const fail = (reason: string): ActionResult => ({ ok: false, reason });

export interface RealTargetInfo {
  id: string; name: string; magmacore: number; power: number;
  /** Under a Ghost Veil (and until when): cannot be scouted or raided. */
  protected: boolean; veilUntil?: number;
  pact: string | null;
  inRange: boolean; travelSec: number;
}

/** Travel time between two accounts: stable per pair, 1.5–5 minutes, so defenders get a warning. */
export function realTravelSeconds(a: string, b: string): number {
  const key = a < b ? a + b : b + a;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  return REAL_RAID_MIN_SEC + ((h >>> 0) % (REAL_RAID_MAX_SEC - REAL_RAID_MIN_SEC + 1));
}

export function realTargetInfo(me: GameState, meId: string, other: GameState, otherId: string, name: string): RealTargetInfo {
  return {
    id: otherId, name, magmacore: magmaCoreLevel(other), power: Math.round(totalPower(other)), protected: veiled(other), veilUntil: veiled(other) ? other.pvp.veilUntil : 0,
    pact: other.pact?.tag ?? null, inRange: Math.abs(magmaCoreLevel(other) - magmaCoreLevel(me)) <= REAL_RAID_LEVEL_RANGE,
    travelSec: realTravelSeconds(meId, otherId),
  };
}

const defenseMods = (def: GameState): ArmyModifiers => {
  // The Home Dome fights in its defence stance, not the stance its fleets sail in.
  const mods = armyMods(def, bestHero(def)), a = attackStance(def), d = defenseStance(def);
  mods.attackPct += d.attack - a.attack; mods.defensePct += d.defense - a.defense;
  return { ...mods, defensePct: mods.defensePct + level(def, 'dome') * 1.5 + clusterPct(def, 'defensePct') + outpostPct(def, 'defensePct') + garrisonPct(def), hpPct: mods.hpPct + level(def, 'dome'), fortified: true };
};

/** What a scout report reveals about a real player's dome. */
export function realLootable(def: GameState): ResourceBag {
  const prot = vaultProtected(def);
  const out: ResourceBag = {};
  for (const r of RESOURCE_IDS) out[r] = Math.floor(Math.max(0, def.resources[r] - prot) * RAID_LOOT_PCT);
  return out;
}
export interface ScoutIntel { troops: Squad; defensePower: number; lootable: ResourceBag; at: number }

/** A recon probe on a real dome. Veiled domes cannot be probed; a veiled scout shatters their own veil first (`shatter`). */
export function scoutReal(att: GameState, def: GameState, defId: string, defName: string, shatter = false): ActionResult & { intel?: ScoutIntel } {
  if (veiled(def)) return fail(VEIL_BOUNCE);
  const cost = scoutCost(att);
  if (!canAfford(att, cost)) return { ok: false, reason: 'Not enough resources', short: shortfall(att, cost) };
  const gate = veilGate(att, shatter);
  if (!gate.ok) return gate;
  shatterVeil(att);
  spend(att, cost);
  att.pvp.scouted[defId] = att.now;
  const intel: ScoutIntel = { troops: { ...def.troops }, defensePower: armyPower(def.troops, defenseMods(def)), lootable: realLootable(def), at: att.now };
  log(att, `Sonar scouts report on ${defName}: ${squadSize(def.troops)} troops, defense ${Math.round(intel.defensePower).toLocaleString()}.`);
  return { ok: true, intel };
}

export function realRaidsAgainst(def: GameState): number {
  return def.pvp.history.filter((h) => h.dir === 'in' && h.real && !h.veil && h.at > def.now - 24 * HOUR).length + (def.pvp.realIncoming?.length ?? 0);
}

export function canRaidReal(att: GameState, def: GameState, squad: Squad, heroId: string | null, sameCovenant: boolean, shatter = false): ActionResult {
  if (sameCovenant) return fail('You cannot raid a Covenant member');
  // Your Covenant's Allied Accord with theirs blocks the raid (server-checked: the attacker's mirrored charter).
  const theirTag = def.pact?.tag;
  if (theirTag && standing(att, theirTag) === 'allied') return fail(ALLIED_BLOCK(theirTag));
  const hull = hullGate(att, 'striker'); if (!hull.ok) return hull;
  if (Math.abs(magmaCoreLevel(def) - magmaCoreLevel(att)) > REAL_RAID_LEVEL_RANGE) return fail(`Only commanders within ${REAL_RAID_LEVEL_RANGE} Magma Core levels can be raided`);
  if (veiled(def)) return fail(VEIL_BOUNCE);
  if (realRaidsAgainst(def) >= REAL_RAIDS_PER_DAY) return fail('That commander has been raided enough today');
  if ((def.pvp.realIncoming ?? []).some((r) => att.marches.some((m) => m.raidId === r.raidId && !m.resolved))) return fail('You already have a raid on the way there');
  if (att.marches.filter((m) => m.returnAt > att.now || (m.target.type === 'realplayer' && !m.resolved)).length >= marchSlots(att)) return fail('No free march queues');
  const size = squadSize(squad);
  if (size <= 0) return fail('Assign some subs');
  if (size > marchCapacity(att, heroId)) return fail(`March capacity ${marchCapacity(att, heroId)}`);
  for (const c of TROOP_CLASSES) if (squad[c] > att.troops[c]) return fail('Not enough troops at home');
  if (heroId && (!isRecruited(att.heroes[heroId]) || heroBusy(att, heroId))) return fail('Hero unavailable');
  // Last: a veiled attacker has to agree to shatter their own Ghost Veil.
  return veilGate(att, shatter);
}

/** Start a raid: troops leave the attacker, the defender is warned. Call canRaidReal first. */
export function launchRealRaid(att: GameState, attId: string, attName: string, def: GameState, defId: string, defName: string, squad: Squad, heroId: string | null, raidId: string) {
  const travel = realTravelSeconds(attId, defId);
  shatterVeil(att);
  for (const c of TROOP_CLASSES) att.troops[c] -= squad[c];
  att.marches.push({ id: raidId, raidId, targetName: defName, target: { type: 'realplayer', id: defId }, squad: { ...squad }, heroId, departAt: att.now, arriveAt: att.now + travel * 1000, returnAt: att.now + travel * 2000, resolved: false });
  log(att, `Raid launched on ${defName}.`);
  const ah = tilePos(homeTile(att.world)), from = toCoord(ah.x, ah.y);
  (def.pvp.realIncoming ??= []).push({ raidId, attackerId: attId, attackerName: attName, troops: squadSize(squad), arriveAt: att.now + travel * 1000, from, departAt: att.now, squad: { ...squad }, ...(att.covenant?.id ? { attackerTag: att.covenant.tag || att.world.playerPact.tag } : {}) });
  log(def, `⚠ ${attName} is marching on your dome with ${squadSize(squad)} troops! Arrives in ${Math.round(travel / 60)} min — raise a Ghost Veil or reinforce.`);
}

/** `bounced`: the defender was under a Ghost Veil on arrival, so there was no battle. */
export interface RealRaidOutcome { attackerWon: boolean; bounced: boolean; loot: ResourceBag }

/** Settle a raid that has arrived. Mutates both saves; the server writes them together. */
export function resolveRealRaid(att: GameState, attName: string, def: GameState, defName: string, m: March): RealRaidOutcome {
  m.resolved = true;
  def.pvp.realIncoming = (def.pvp.realIncoming ?? []).filter((r) => r.raidId !== m.raidId);
  const loot: ResourceBag = {};
  // The defender's hull gave out and the dome was force-teleported after this fleet sailed: it finds empty water.
  if (lostTrail(def, m.departAt)) {
    log(att, `${defName}'s dome is gone from that coordinate: your fleet found empty water and is returning.`);
    return { attackerWon: false, bounced: true, loot };
  }
  if (veiled(def)) {
    log(att, `${VEIL_BOUNCE}: your raid on ${defName} bounced harmlessly and the fleet is returning.`);
    log(def, `${VEIL_BOUNCE}: ${attName}'s fleet bounced harmlessly off your veil.`);
    att.pvp.history.unshift({ at: att.now, dir: 'out', name: defName, won: false, loot, real: true, veil: true });
    def.pvp.history.unshift({ at: def.now, dir: 'in', name: attName, won: true, loot, real: true, veil: true });
    att.pvp.history.length = Math.min(att.pvp.history.length, 20);
    def.pvp.history.length = Math.min(def.pvp.history.length, 20);
    return { attackerWon: false, bounced: true, loot };
  }
  // Pickets from fellow Covenant members fight beside the host's own fleet (core/picket.ts).
  const ownStart = { ...def.troops }, home = defendingSquad(def), helpers = arrived(def).map((g) => g.name);
  const rep = simulateBattle(att, m.squad, { ...armyMods(att, m.heroId), sub: 'striker' }, squadSize(home) ? home : emptySquad(), defenseMods(def));
  const won = rep.winner === 'attacker';
  att.lastReport = { ...rep, title: `Raid: ${defName}` };
  def.lastReport = { ...rep, title: `Defense vs ${attName}` };

  for (const c of TROOP_CLASSES) addWounded(att, c, (m.squad[c] - rep.attackerEnd[c]) * 0.6);
  hullAfterBattle(att, 'striker', won, m.squad, squadSize(m.squad) - squadSize(rep.attackerEnd), `raid on ${defName}`);
  if (won) damageHull(def, 'sentinel', 'heavy', `Home Dome defense vs ${attName}`);
  m.squad = { ...rep.attackerEnd };
  let defDead = 0;
  const ownEnd = shareLosses(def, home, rep.defenderEnd);
  if (helpers.length) log(def, `🛡 Pickets from ${helpers.join(', ')} fought beside your fleet.`);
  for (const c of TROOP_CLASSES) {
    const lost = Math.max(0, ownStart[c] - ownEnd[c]);
    def.troops[c] = ownEnd[c];
    defDead += addWounded(def, c, lost * 0.8) + Math.ceil(lost * 0.2);
  }
  award(att, 'kill', squadSize(home) - squadSize(rep.defenderEnd));
  award(def, 'kill', squadSize(rep.attackerStart) - squadSize(rep.attackerEnd));

  if (won) {
    let carry = squadSize(m.squad) * CARRY_PER_TROOP * (1 + level(att, 'subdock') * 0.05);
    const avail = realLootable(def);
    const total = RESOURCE_IDS.reduce((a, r) => a + (avail[r] ?? 0), 0);
    const ratio = total > 0 ? Math.min(1, carry / total) : 0;
    // Anti-bully: more than 2.5x the defender's power means a fraction of the plunder and a predator strike.
    const pa = totalPower(att), pd = totalPower(def), k = lootScale(pa, pd);
    if (isBullying(pa, pd)) { recordStrike(att); noteRogue(def, attName); }
    for (const r of RESOURCE_IDS) { loot[r] = Math.floor((avail[r] ?? 0) * ratio * k); def.resources[r] -= loot[r]!; carry -= loot[r]!; }
    m.loot = [{ type: 'resources', bag: loot }];
    // No Ghost Veil stood in the way, so the defender's hull is breached: it burns for 30 minutes (core/breach.ts).
    igniteBreach(def, attName);
    injureCrew(def, squadSize(rep.attackerEnd) > squadSize(rep.attackerStart) / 2 ? 2 : 1, `the raid by ${attName}`);
    emergencyVeil(def);
    att.pvp.wins++; att.stats.raidsWon++;
    passXp(att, 40);
    const sum = RESOURCE_IDS.reduce((a, r) => a + (loot[r] ?? 0), 0).toLocaleString();
    log(att, `Raid on ${defName} succeeded — hauling ${sum} resources home.`);
    log(def, `Your dome was raided by ${attName}. ${defDead} troops lost, ${sum} resources taken. A ${EMERGENCY_VEIL_MIN}-minute Emergency Ghost Veil is up.`);
    maybeTrigger(def, 'battle_lost', { enemyPower: rep.attackerPower });
  } else {
    log(att, `Raid on ${defName} was repelled.`);
    log(def, `Your Home Dome defenses repelled ${attName}'s raid!`);
    def.relicEssence += 5;
    maybeTrigger(att, 'battle_lost', { enemyPower: rep.defenderPower });
  }
  att.pvp.history.unshift({ at: att.now, dir: 'out', name: defName, won, loot, real: true });
  def.pvp.history.unshift({ at: def.now, dir: 'in', name: attName, won: !won, loot, real: true });
  att.pvp.history.length = Math.min(att.pvp.history.length, 20);
  def.pvp.history.length = Math.min(def.pvp.history.length, 20);
  return { attackerWon: won, bounced: false, loot };
}

/** If the attacker's save no longer has the march (account reset), drop the warning on the defender's side. */
export function dropOrphanIncoming(def: GameState, raidId: string) {
  def.pvp.realIncoming = (def.pvp.realIncoming ?? []).filter((r) => r.raidId !== raidId);
}
