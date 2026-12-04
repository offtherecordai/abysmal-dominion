/**
 * PvP: raiding other commanders' domes, being raided, shields, newcomer peace, scouting and relocation.
 * Opponents come from the simulated server population (`rivals`); a live server replaces `pvpTargets`
 * and the incoming-raid scheduler with real players while keeping every rule here.
 */
import { domeTierFor } from '../data/dome';
import { RESOURCE_IDS, type ResourceBag } from '../data/resources';
import { TROOP_CLASSES, emptySquad, squadSize, type Squad } from '../data/troops';
import { maybeTrigger } from '../monetization/offers';
import { armyMods, bestHero, heroBusy, marchCapacity, marchSlots, type ActionResult } from './actions';
import { armyPower, simulateBattle, type ArmyModifiers } from './combat';
import { addWounded, canAfford, grantResources, level, marchTravel, obeliskLevel, shortfall, spend, vaultProtected } from './economy';
import { award, passXp } from './progress';
import { nextRandom } from './rng';
import { rivals } from './social';
import { HOUR, MIN, log, uid, type GameState, type March, type PvpState } from './state';
export { newPvp, PEACE_DAYS } from './state';
import { homeTile, type Tile } from './world';

export const RAID_LOOT_PCT = 0.25;
export const DEFEAT_SHIELD_MIN = 30;
export const RAID_WARNING_MIN = 15;
export const CARRY_PER_TROOP = 40;
export const RELOCATE_RANDOM_GEMS = 200;
export const RELOCATE_TARGETED_GEMS = 1500;

export const shielded = (s: GameState) => s.pvp.shieldUntil > s.now;
export const inPeace = (s: GameState) => s.pvp.peaceUntil > s.now;
export const protectedNow = (s: GameState) => shielded(s) || inPeace(s);

export interface PvpTarget {
  id: string; name: string; alliance: string; obelisk: number; power: number; x: number; y: number;
  shielded: boolean; squad: Squad; tier: number; loot: ResourceBag; defense: ArmyModifiers;
}

const hash = (n: number) => { let x = (n ^ 0x9e3779b9) >>> 0; x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0; return (x ^ (x >>> 13)) >>> 0; };

/** The 10 commanders closest to your Magma Core level, with deterministic bases that evolve over time. */
export function pvpTargets(s: GameState): PvpTarget[] {
  const me = obeliskLevel(s), size = s.world.size;
  const window8h = Math.floor(s.now / (8 * HOUR));
  return rivals(s).map((r, i) => ({ r, i })).sort((a, b) => Math.abs(a.r.obelisk - me) - Math.abs(b.r.obelisk - me) || a.i - b.i).slice(0, 10).map(({ r, i }) => {
    const h = hash(i * 7919 + 17);
    const tier = Math.min(5, Math.max(1, Math.ceil(r.obelisk / 6)));
    const troops = Math.max(30, Math.round(r.power / (18 + tier * 6)));
    const mix = [0.38 + (h % 7) / 50, 0.32 + ((h >>> 3) % 7) / 50];
    const squad: Squad = { ironclad: Math.round(troops * mix[0]), rifleman: Math.round(troops * mix[1]), sapper: 0, rally: 0 };
    squad.sapper = Math.max(0, troops - squad.ironclad - squad.rifleman);
    const sinceRaid = s.now - (s.pvp.raidedAt[`pl${i}`] ?? 0);
    const refill = Math.min(1, sinceRaid / (6 * HOUR));
    const richness = 0.6 + ((h >>> 7) % 80) / 100;
    const loot: ResourceBag = {};
    for (const res of RESOURCE_IDS) loot[res] = Math.round(1800 * Math.pow(r.obelisk, 1.55) * richness * refill * (res === 'orichalcum' ? 0.08 : 1));
    return {
      id: `pl${i}`, name: r.name, alliance: r.alliance, obelisk: r.obelisk, power: r.power,
      x: h % size, y: (h >>> 11) % size,
      shielded: hash(i * 31 + window8h) % 5 === 0, squad, tier, loot,
      defense: { tier, attackPct: r.obelisk * 1.2, defensePct: r.obelisk * 1.5, hpPct: r.obelisk },
    };
  });
}
export const targetById = (s: GameState, id: string) => pvpTargets(s).find((t) => t.id === id);
export const scoutCost = (s: GameState) => ({ rations: 150 * obeliskLevel(s) });
export const isScouted = (s: GameState, id: string) => (s.pvp.scouted[id] ?? 0) > s.now - HOUR;
export const raidTravelSeconds = (s: GameState, t: { x: number; y: number }) => { const h = homeTile(s.world); return 30 + 18 * Math.hypot(t.x - h.x, t.y - h.y); };

export function scout(s: GameState, id: string): ActionResult {
  const t = targetById(s, id);
  if (!t) return { ok: false, reason: 'Target out of range' };
  const cost = scoutCost(s);
  if (!canAfford(s, cost)) return { ok: false, reason: 'Not enough resources', short: shortfall(s, cost) };
  spend(s, cost);
  s.pvp.scouted[id] = s.now;
  log(s, `Sonar scouts report on ${t.name}: ${squadSize(t.squad)} subs, power ${Math.round(armyPower(t.squad, t.defense))}.`);
  return { ok: true };
}

export function launchRaid(s: GameState, id: string, squad: Squad, heroId: string | null): ActionResult {
  const t = targetById(s, id);
  if (!t) return { ok: false, reason: 'Target out of range' };
  if (t.shielded) return { ok: false, reason: `${t.name} is under a dome shield` };
  if (s.marches.filter((m) => m.returnAt > s.now).length >= marchSlots(s)) return { ok: false, reason: 'No free march queues' };
  const size = squadSize(squad);
  if (size <= 0) return { ok: false, reason: 'Assign some subs' };
  if (size > marchCapacity(s, heroId)) return { ok: false, reason: `March capacity ${marchCapacity(s, heroId)}` };
  for (const c of TROOP_CLASSES) if (squad[c] > s.troops[c]) return { ok: false, reason: 'Not enough troops at home' };
  if (heroId && heroBusy(s, heroId)) return { ok: false, reason: 'Hero unavailable' };
  const broke = protectedNow(s);
  s.pvp.shieldUntil = Math.min(s.pvp.shieldUntil, s.now);
  s.pvp.peaceUntil = Math.min(s.pvp.peaceUntil, s.now);
  if (s.pvp.nextIncomingAt < s.now + 2 * HOUR) s.pvp.nextIncomingAt = s.now + 2 * HOUR;
  for (const c of TROOP_CLASSES) s.troops[c] -= squad[c];
  const travel = marchTravel(s, raidTravelSeconds(s, t));
  s.marches.push({ id: uid('m'), target: { type: 'player', id }, squad: { ...squad }, heroId, departAt: s.now, arriveAt: s.now + travel * 1000, returnAt: s.now + travel * 2000, resolved: false });
  log(s, `Raid launched on ${t.name} [${t.alliance}]${broke ? ' — your shield and peace protection are gone.' : '.'}`);
  return { ok: true };
}

/** Called by the tick when a raid march arrives. */
export function resolveRaid(s: GameState, m: March) {
  const t = targetById(s, m.target.id);
  const mods = armyMods(s, m.heroId);
  if (!t) { log(s, 'Raid target relocated — march returning.'); return; }
  const rep = simulateBattle(s, m.squad, mods, t.squad, t.defense);
  s.lastReport = { ...rep, title: `Raid: ${t.name}` };
  for (const c of TROOP_CLASSES) addWounded(s, c, (m.squad[c] - rep.attackerEnd[c]) * 0.6);
  m.squad = { ...rep.attackerEnd };
  const kills = squadSize(t.squad) - squadSize(rep.defenderEnd);
  award(s, 'kill', kills);
  const loot: ResourceBag = {};
  if (rep.winner === 'attacker') {
    let carry = squadSize(m.squad) * CARRY_PER_TROOP * (1 + level(s, 'subdock') * 0.05);
    const avail = RESOURCE_IDS.reduce((a, r) => a + (t.loot[r] ?? 0) * RAID_LOOT_PCT * 2, 0);
    const ratio = avail > 0 ? Math.min(1, carry / avail) : 0;
    for (const r of RESOURCE_IDS) { loot[r] = Math.floor((t.loot[r] ?? 0) * RAID_LOOT_PCT * 2 * ratio); carry -= loot[r]!; }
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
  s.pvp.history.length = Math.min(s.pvp.history.length, 20);
}

/** Incoming raids: warned ahead, blocked by shields/peace, resolved against your home garrison. */
export function processPvp(s: GameState) {
  const p = s.pvp;
  for (let guard = 0; guard < 20; guard++) {
    if (p.incoming) {
      if (s.now < p.incoming.arriveAt) return;
      const inc = p.incoming; p.incoming = null;
      if (protectedNow(s)) log(s, `${inc.attacker}'s raid broke against your dome shield.`);
      else defend(s, inc);
      p.nextIncomingAt = inc.arriveAt + (4 + nextRandom(s) * 6) * HOUR;
      continue;
    }
    if (s.now < p.nextIncomingAt - RAID_WARNING_MIN * MIN) return;
    if (protectedNow(s)) { p.nextIncomingAt = Math.max(p.peaceUntil, p.shieldUntil) + (2 + nextRandom(s) * 4) * HOUR; continue; }
    const home = armyPower(s.troops, armyMods(s, bestHero(s)));
    const pool = rivals(s);
    const r = pool[Math.floor(nextRandom(s) * pool.length)];
    const strength = Math.max(800, home * (0.7 + nextRandom(s) * 0.6));
    const tier = Math.min(5, domeTierFor(obeliskLevel(s)).tier);
    const per = armyPower({ ironclad: 1, rifleman: 1, sapper: 1, rally: 0 }, { tier, attackPct: 0, defensePct: 0, hpPct: 0 }) / 3;
    const n = Math.max(20, Math.round(strength / per));
    const a = 0.25 + nextRandom(s) * 0.25, b = 0.25 + nextRandom(s) * 0.25;
    const squad: Squad = { ironclad: Math.round(n * a), rifleman: Math.round(n * b), sapper: Math.max(0, n - Math.round(n * a) - Math.round(n * b)), rally: 0 };
    p.incoming = { attacker: r.name, alliance: r.alliance, squad, tier, arriveAt: Math.max(s.now, p.nextIncomingAt) };
    log(s, `⚠ ${r.name} [${r.alliance}] is marching on your dome!`);
  }
}

function defend(s: GameState, inc: NonNullable<PvpState['incoming']>) {
  const mods = armyMods(s, bestHero(s));
  const def: ArmyModifiers = { ...mods, defensePct: mods.defensePct + level(s, 'dome') * 1.5, hpPct: mods.hpPct + level(s, 'dome') };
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
    for (const r of RESOURCE_IDS) { loot[r] = Math.floor(Math.max(0, s.resources[r] - prot) * RAID_LOOT_PCT); s.resources[r] -= loot[r]!; }
    s.pvp.shieldUntil = Math.max(s.pvp.shieldUntil, s.now + DEFEAT_SHIELD_MIN * MIN);
    log(s, `Your dome was raided by ${inc.attacker}. ${dead} subs lost. A ${DEFEAT_SHIELD_MIN}-minute emergency shield is up.`);
    maybeTrigger(s, 'battle_lost', { enemyPower: rep.attackerPower });
  } else {
    grantResources(s, { orichalcum: 20 * obeliskLevel(s) });
    s.relicEssence += 5;
    log(s, `Your garrison repelled ${inc.attacker}'s raid!`);
  }
  s.pvp.history.unshift({ at: s.now, dir: 'in', name: inc.attacker, won, loot });
  s.pvp.history.length = Math.min(s.pvp.history.length, 20);
}

export function applyShield(s: GameState, hours: number) {
  s.pvp.shieldUntil = Math.max(s.pvp.shieldUntil, s.now) + hours * HOUR;
  if (s.pvp.incoming && s.pvp.incoming.arriveAt > s.now) log(s, 'Shield raised — the incoming raid will fail.');
  log(s, `Dome shield active for ${hours}h.`);
}

/** Move your dome. Random relocation is cheap; targeted relocation picks any open trench tile. */
export function relocate(s: GameState, tileId?: string): ActionResult {
  if (s.marches.some((m) => m.returnAt > s.now)) return { ok: false, reason: 'Recall all marches first' };
  const cost = tileId ? RELOCATE_TARGETED_GEMS : RELOCATE_RANDOM_GEMS;
  if (s.gems < cost) return { ok: false, reason: `Needs ${cost} Crystals` };
  const open = s.world.tiles.filter((t) => t.kind === 'trench');
  const dest: Tile | undefined = tileId ? open.find((t) => t.id === tileId) : open[Math.floor(nextRandom(s) * open.length)];
  if (!dest) return { ok: false, reason: 'That tile is not open trench' };
  const home = homeTile(s.world);
  s.gems -= cost;
  const keep = { kind: home.kind, name: home.name, owner: home.owner };
  home.kind = 'trench'; home.name = 'Open Trench'; home.owner = 'neutral';
  dest.kind = keep.kind; dest.name = keep.name; dest.owner = keep.owner;
  if (s.pvp.incoming) { s.pvp.incoming = null; s.pvp.nextIncomingAt = s.now + 3 * HOUR; log(s, 'The incoming raiders lost track of your dome.'); }
  log(s, `Dome relocated to (${dest.x}, ${dest.y}).`);
  return { ok: true };
}
