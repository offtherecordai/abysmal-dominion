/**
 * Sunken Freighter Escort: a daily supply convoy and ambush-raid mode on the shared 5v5 engine (core/expsim).
 *
 * Escort loop: two Freighter Dispatch Permits a day (00:00 UTC). Before a 4-hour transit the commander rolls the Cargo
 * Manifest up (Transit Vouchers or Crystals; a roll never lowers it) and launches the freighter under a 5-hero Escort
 * Squad and one escort submarine: a Sentinel (+20% escort hull) or a Striker (+15% escort attack). A Reinforced
 * Bulkhead or Hadal Vault freighter can take one Covenant backup guard; raiders then face the stronger of the two.
 * Escorting never locks a hero out of the Sub-Level Push or the hunts.
 *
 * Ambush loop: three Ambush Raid Permits a day. The Shipping Lane radar shows four rival freighters (real commanders
 * from the game server first, simulated convoys fill the rest; Refresh Radar every 10 s). A won ambush takes 20% of
 * the freighter's cargo at once. A freighter can be robbed twice at most, so its owner always keeps 60%, and Covenant
 * members never raid each other. The Convoy Telemetry Log records deliveries and raids, with a one-tap Revenge Raid.
 *
 * Every roll is seeded from the save, so the browser and the game server reach the same result.
 */
import { damageHull, hullGate } from '../drydock';
import { HEROES } from '../../data/heroes';
import { EXP_SKILL_MAX, expSkillOf, passivePct, ultPct } from '../../data/sublevel';
import type { Grant } from '../../monetization/catalog';
import { ExpBattle, sidePower, type Tap, type UnitSpec } from '../expsim';
import { magmaCoreLevel } from '../economy';
import { applyGrants } from '../grants';
import { isRecruited } from '../heroes';
import { autoFormation, formation, heroUnit } from '../sublevel';
import { DAY, dayIndex, log, type GameState } from '../state';
import { ops, type FreighterOps } from './state';
import { strikerPct } from '../systems/benthicProbes';

export const DISPATCH_PERMITS = 2;
export const RAID_PERMITS = 3;
export const TRANSIT_MS = 4 * 60 * 60 * 1000;
/** Successful ambushes one freighter can suffer. */
export const RAID_CAP = 2;
export const STEAL_SHARE = 0.2;
export const RADAR_MS = 10_000;
export const UPGRADE_CRYSTALS = 50;
/** Upgrade rolls without a Hadal Vault before one is guaranteed. */
export const VAULT_PITY = 10;
export const LOG_MAX = 30;

export type CargoTier = 0 | 1 | 2;
export type EscortSub = 'sentinel' | 'striker';
export const CARGO_TIERS = [
  { id: 'standard', name: 'Standard Hull', color: '#4f8dff', art: 'freighter_blue', blurb: 'Abyssal Alloy, Ore, Gas and Combat Manuals' },
  { id: 'reinforced', name: 'Reinforced Bulkhead', color: '#9b6bff', art: 'freighter_purple', blurb: 'Rig Plating, Isotope Slivers and BioTags' },
  { id: 'vault', name: 'Hadal Vault Freighter', color: '#5eead4', art: 'freighter_gold', blurb: 'Apex BioTags, Fabrication Schematics and Crystals' },
] as const;
export const ESCORT_SUBS: Record<EscortSub, { name: string; line: string; hp: number; atk: number }> = {
  sentinel: { name: 'Sentinel', line: '+20% escort hull', hp: 1.2, atk: 1 },
  striker: { name: 'Striker', line: '+15% escort attack', hp: 1, atk: 1.15 },
};
/** Chance a sector raider band strikes your freighter during its transit, by cargo tier. */
const RAIDER_CHANCE = [0.3, 0.4, 0.55];

export interface FreighterRaid { at: number; by: string; name: string; tag: string; won: boolean; took: Grant[]; real: boolean }
export interface Backup { name: string; power: number; units: UnitSpec[] }
export interface Freighter {
  id: string; tier: CargoTier; cargo: Grant[];
  departAt: number; arriveAt: number;
  escort: string[]; sub: EscortSub;
  raids: FreighterRaid[];
  backup: Backup | null;
  /** When a sector raider band strikes (0: none this voyage), and whether it has. */
  ambushAt: number; ambushDone: boolean;
  delivered: boolean;
}
export type LogKind = 'delivered' | 'raided' | 'repelled' | 'ambush-won' | 'ambush-lost' | 'revenge-won' | 'revenge-lost';
export interface TelemetryEntry {
  id: string; at: number; kind: LogKind;
  /** The other captain, and who to strike back at (a commander's user id, or a simulated raider's seed id). */
  name: string; tag: string; who: string; real: boolean;
  grants: Grant[];
  /** A raid you can still answer with a Revenge Raid. */
  revenge: boolean;
}
/** A rival freighter on the radar. */
export interface RivalFreighter {
  id: string; captain: string; tag: string; tier: CargoTier;
  cargo: Grant[]; power: number; arriveAt: number; raids: number;
  units: UnitSpec[]; front: string[]; real: boolean;
  /** For a real commander: their user id (the server rebuilds the fight from their save). */
  owner?: string;
}

// ---------------- State helpers ----------------
export function freighter(s: GameState): FreighterOps {
  const f = ops(s).freighter, day = dayIndex(s.now);
  if (f.day !== day) { f.day = day; f.dispatched = 0; f.raids = 0; f.hit = []; }
  return f;
}
export const dispatchesLeft = (s: GameState) => Math.max(0, DISPATCH_PERMITS - freighter(s).dispatched);
export const raidsLeft = (s: GameState) => Math.max(0, RAID_PERMITS - freighter(s).raids);
export const atSea = (s: GameState) => freighter(s).fleet.filter((x) => !x.delivered);
export const successfulRaids = (x: Pick<Freighter, 'raids'>) => x.raids.filter((r) => r.won).length;
export const untilReset = (now: number) => (dayIndex(now) + 1) * DAY - now;

function rng(seed: number) { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (text: string, base = 0x811c9dc5) => { let h = base | 0; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h | 0; };

// ---------------- Cargo ----------------
const MYTHICS = HEROES.filter((h) => h.rarity === 'mythic').map((h) => h.id);
/** What a freighter of a tier carries, scaled by the Magma Core level. `seed` picks the Mythic hero on a Hadal Vault. */
export function cargoFor(tier: CargoTier, coreLevel: number, seed: number): Grant[] {
  const k = 1 + 0.12 * Math.max(0, coreLevel - 1), n = (v: number) => Math.max(1, Math.round(v * k));
  if (tier === 0) return [
    { type: 'resources', bag: { orichalcum: n(450), obsidian: n(14_000), ventgas: n(11_000) } },
    { type: 'combatManuals', amount: n(30) },
    { type: 'tagDraw', rarity: 'rare', amount: 1 },
  ];
  if (tier === 1) return [
    { type: 'material', id: 'rigPlating', amount: n(40) },
    { type: 'material', id: 'isotopeSlivers', amount: n(60) },
    { type: 'tagDraw', rarity: 'epic', amount: 2 },
    { type: 'resources', bag: { orichalcum: n(300) } },
  ];
  const hero = MYTHICS[Math.abs(seed) % MYTHICS.length] ?? 'universal';
  return [
    { type: 'bioSignatures', heroId: hero, amount: 3 },
    { type: 'material', id: 'schematics', amount: 3 + Math.floor(coreLevel / 10) },
    { type: 'material', id: 'rigPlating', amount: n(60) },
    { type: 'crystals', amount: n(250) },
  ];
}
/** A share of a cargo (20% for a raid), never less than one of any item carried. */
export function shareOf(cargo: Grant[], share: number): Grant[] {
  const part = (v: number) => Math.max(1, Math.floor(v * share));
  return cargo.map((g): Grant => {
    if (g.type === 'resources') return { type: 'resources', bag: Object.fromEntries(Object.entries(g.bag).map(([r, v]) => [r, part(v ?? 0)])) };
    if ('amount' in g && typeof g.amount === 'number') return { ...g, amount: part(g.amount) } as Grant;
    return g;
  });
}
/** What reaches port: the cargo less every successful raid's 20%. */
export function deliveredCargo(x: Pick<Freighter, 'cargo' | 'raids'>): Grant[] {
  const keep = 1 - STEAL_SHARE * successfulRaids(x);
  const part = (v: number) => Math.max(0, Math.floor(v * keep));
  return x.cargo.map((g): Grant => {
    if (g.type === 'resources') return { type: 'resources', bag: Object.fromEntries(Object.entries(g.bag).map(([r, v]) => [r, part(v ?? 0)])) };
    if ('amount' in g && typeof g.amount === 'number') return { ...g, amount: part(g.amount) } as Grant;
    return g;
  });
}

// ---------------- Squads ----------------
const valid = (s: GameState, ids: string[]) => ids.map((id) => (id && isRecruited(s.heroes[id]) ? id : ''));
/** The escort squad ('' slots: your strongest five fill in). */
export const escortSquad = (s: GameState) => { const e = valid(s, freighter(s).escort); return e.some(Boolean) ? e : autoFormation(s); };
/** The raiders: your Strike Squad. */
export const strikeSquad = (s: GameState) => formation(s);
const unitsOf = (s: GameState, ids: string[], side: 'a' | 'e', sub?: EscortSub) => {
  const b0 = sub ? ESCORT_SUBS[sub] : { hp: 1, atk: 1 };
  // The Carapace Mantis Rig fractures armor for a Striker escort.
  const b = sub === 'striker' ? { ...b0, atk: b0.atk * (1 + strikerPct(s) / 100) } : b0;
  return ids.map((id, slot) => (id ? heroUnit(s, id, slot) : null)).filter((u): u is UnitSpec => !!u)
    .map((u) => ({ ...u, side, maxHp: Math.round(u.maxHp * b.hp), atk: Math.round(u.atk * b.atk) }));
};
export const strikeUnits = (s: GameState) => unitsOf(s, strikeSquad(s), 'a');
/** A freighter's escort as the enemy side of a raid on it (built from its owner's save). */
export const escortUnits = (owner: GameState, x: Pick<Freighter, 'escort' | 'sub'>) => unitsOf(owner, valid(owner, x.escort), 'e', x.sub);

export function setEscort(s: GameState, slots: string[]): { ok: true } | { ok: false; reason: string } {
  const ids = slots.filter(Boolean);
  if (slots.length > 5 || new Set(ids).size !== ids.length) return { ok: false, reason: 'Five different heroes at most' };
  if (ids.some((id) => !isRecruited(s.heroes[id]))) return { ok: false, reason: 'Recruit that hero first' };
  freighter(s).escort = Array.from({ length: 5 }, (_, i) => slots[i] ?? '');
  return { ok: true };
}
export function setEscortSub(s: GameState, sub: string): { ok: true } | { ok: false; reason: string } {
  if (sub !== 'sentinel' && sub !== 'striker') return { ok: false, reason: 'Choose a Sentinel or a Striker' };
  freighter(s).sub = sub;
  return { ok: true };
}

/** A simulated squad at `scale` times a reference side's strength (heroes from the roster, front line from tanks). */
function botUnits(ref: UnitSpec[], seed: number, scale: number, side: 'a' | 'e'): { units: UnitSpec[]; front: string[] } {
  const r = rng(seed);
  const base = ref.length ? ref : [{ maxHp: 900, atk: 60, def: 30 } as UnitSpec];
  const deck = HEROES.slice();
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const n = Math.max(3, base.length);
  const front = deck.filter((h) => h.specialty === 'ironclad' || h.specialty === 'rally').slice(0, 2);
  const back = deck.filter((h) => !front.includes(h)).slice(0, n - front.length);
  const sorted = base.slice().sort((a, b) => b.maxHp - a.maxHp);
  const lvl = Math.max(1, Math.min(EXP_SKILL_MAX, Math.round(2 + scale * 4)));
  const units = [...front, ...back].map((h, slot): UnitSpec => {
    const sk = expSkillOf(h.id), src = sorted[slot % sorted.length], wob = 0.95 + r() * 0.1;
    return {
      side, slot, id: h.id, name: h.name, cls: h.specialty, sprite: h.sprite ?? `heroes/${h.id}.webp`, rarity: h.rarity,
      maxHp: Math.round(src.maxHp * scale * wob), atk: Math.round(src.atk * scale * wob), def: Math.round(src.def * Math.sqrt(scale)),
      ult: { kind: sk.ult.kind, pct: ultPct(sk.ult.kind, lvl, h.rarity), name: sk.ult.name },
      passive: { kind: sk.passive.kind, pct: passivePct(sk.passive.kind, lvl, h.rarity), name: sk.passive.name },
    };
  });
  return { units, front: front.map((h) => h.id) };
}

// ---------------- Manifest and launch ----------------
/** Roll the manifest up once: never lower, a Hadal Vault guaranteed after VAULT_PITY rolls without one. */
export function upgradeManifest(s: GameState, pay: string): { ok: true; tier: CargoTier; rose: boolean } | { ok: false; reason: string } {
  const f = freighter(s);
  if (f.manifest >= 2) return { ok: false, reason: 'Already a Hadal Vault Freighter' };
  if (pay === 'voucher') {
    if ((s.materials.transitVouchers ?? 0) < 1) return { ok: false, reason: 'No Transit Vouchers' };
    s.materials.transitVouchers = (s.materials.transitVouchers ?? 0) - 1;
  } else if (pay === 'crystals') {
    if (s.crystals < UPGRADE_CRYSTALS) return { ok: false, reason: 'Not enough Crystals' };
    s.crystals -= UPGRADE_CRYSTALS;
  } else return { ok: false, reason: 'Pay with a Transit Voucher or Crystals' };
  f.rolls++;
  const roll = rng(hash(`m${f.day}:${f.rolls}`, f.seed))();
  const before = f.manifest;
  let next: CargoTier = before;
  if (f.pity + 1 >= VAULT_PITY) next = 2;
  else if (before === 0) next = roll < 0.08 ? 2 : roll < 0.58 ? 1 : 0;
  else next = roll < 0.2 ? 2 : 1;
  f.manifest = next;
  f.pity = next === 2 ? 0 : f.pity + 1;
  return { ok: true, tier: next, rose: next > before };
}

export function launch(s: GameState): { ok: true; id: string } | { ok: false; reason: string } {
  const f = freighter(s);
  if (dispatchesLeft(s) <= 0) return { ok: false, reason: 'No Freighter Dispatch Permits left today: they reset at 00:00 UTC' };
  const escort = escortSquad(s);
  if (!escort.some(Boolean)) return { ok: false, reason: 'Assign at least one hero to the Escort Squad' };
  const hull = hullGate(s, f.sub);
  if (!hull.ok) return hull;
  const id = `f${f.next++}`;
  const seed = hash(`${id}:${f.day}`, f.seed);
  const r = rng(seed);
  const tier = f.manifest;
  const ambush = r() < RAIDER_CHANCE[tier];
  const x: Freighter = {
    id, tier, cargo: cargoFor(tier, magmaCoreLevel(s), seed), departAt: s.now, arriveAt: s.now + TRANSIT_MS,
    escort, sub: f.sub, raids: [], backup: null,
    ambushAt: ambush ? s.now + Math.round(TRANSIT_MS * (0.35 + r() * 0.45)) : 0, ambushDone: !ambush, delivered: false,
  };
  f.fleet.push(x);
  f.dispatched++; s.stats.freighters = (s.stats.freighters ?? 0) + 1;
  f.manifest = 0;
  f.fleet = f.fleet.filter((y) => !y.delivered || s.now - y.arriveAt < DAY).slice(-6);
  return { ok: true, id };
}

/** A Covenant teammate's backup guard (simulated here; the game server assigns a real member when online). */
export function simulatedBackup(s: GameState, fid: string, members: { name: string; power: number }[]): { ok: true; name: string } | { ok: false; reason: string } {
  const x = freighter(s).fleet.find((y) => y.id === fid && !y.delivered);
  if (!x) return { ok: false, reason: 'That freighter is not at sea' };
  if (x.tier < 1) return { ok: false, reason: 'Backup guards escort Reinforced Bulkhead and Hadal Vault freighters' };
  if (x.backup) return { ok: false, reason: 'A backup guard is already aboard' };
  if (!members.length) return { ok: false, reason: 'Join a Covenant to request a backup guard' };
  const seed = hash(`b${x.id}`, freighter(s).seed);
  const pick = members[Math.abs(seed) % members.length];
  const mine = escortUnits(s, x);
  const scale = 0.9 + (Math.abs(seed >> 8) % 25) / 100;
  const { units } = botUnits(mine, seed, scale, 'e');
  x.backup = { name: pick.name, power: sidePower(units), units };
  return { ok: true, name: pick.name };
}
/** Raiders face the stronger of the escort and the backup guard. */
export function defendingUnits(owner: GameState, x: Freighter): { units: UnitSpec[]; guard: string } {
  const escort = escortUnits(owner, x);
  if (x.backup && sidePower(x.backup.units) > sidePower(escort)) return { units: x.backup.units.map((u) => ({ ...u, side: 'e' as const })), guard: `${x.backup.name}'s backup guard` };
  return { units: escort, guard: 'the escort squad' };
}

// ---------------- Transit: raider bands and delivery ----------------
const RAIDER_NAMES = ['Captain Oskel', 'The Brine Duke', 'Vesper Hollow', 'Iron Jory', 'Talia Saltmarrow', 'Brune the Pale', 'Cassor Deepwake', 'Nyra Coldwire', 'Halden Rook', 'Mara of the Rift', 'Sable Ventris', 'Korr Underlight'];
const RAIDER_TAGS = ['RFT', 'BRN', 'HDL', 'VNT', 'ABY', 'DRK', 'KLP', 'SLT'];
const pushLog = (f: FreighterOps, e: Omit<TelemetryEntry, 'id'>) => { f.logSeq = (f.logSeq ?? 0) + 1; f.log.unshift({ ...e, id: `t${f.logSeq}` }); f.log = f.log.slice(0, LOG_MAX); };
/** A simulated raider: name, tag and squad from a seed id. */
export function raiderOf(seedId: string, ref: UnitSpec[], scale: number, side: 'a' | 'e') {
  return { ...raiderBand(seedId), ...botUnits(ref, hash(seedId), scale, side) };
}
/** A simulated raider's name and tag alone (the sonar names the band before it strikes). */
export function raiderBand(seedId: string) {
  const h = hash(seedId);
  return { name: RAIDER_NAMES[Math.abs(h) % RAIDER_NAMES.length], tag: RAIDER_TAGS[Math.abs(h >> 5) % RAIDER_TAGS.length] };
}

/** Run every voyage forward: sector raiders strike when due, freighters reach port and unload. */
export function settleFreighters(s: GameState) {
  const f = ops(s).freighter;
  if (!f?.fleet?.length) return;
  for (const x of f.fleet) {
    if (x.delivered) continue;
    if (!x.ambushDone && x.ambushAt && s.now >= x.ambushAt) {
      x.ambushDone = true;
      if (successfulRaids(x) < RAID_CAP) {
        const who = `raider:${x.id}:${f.seed}`;
        const { units } = defendingUnits(s, x);
        const scale = 0.85 + (Math.abs(hash(who)) % 45) / 100;
        const band = raiderOf(who, units, scale, 'a');
        const won = new ExpBattle([...band.units, ...units], hash(who, 7)).finish().won;
        // A band that wins its ambush leaves the escort submarine's hull dented.
        if (won) damageHull(s, x.sub, 'heavy', `ambush by [${band.tag}] ${band.name}`);
        const took = won ? shareOf(x.cargo, STEAL_SHARE) : [];
        x.raids.push({ at: x.ambushAt, by: who, name: band.name, tag: band.tag, won, took, real: false });
        pushLog(f, { at: x.ambushAt, kind: won ? 'raided' : 'repelled', name: band.name, tag: band.tag, who, real: false, grants: took, revenge: won });
      }
    }
    if (s.now >= x.arriveAt) {
      x.delivered = true;
      const got: Grant[] = [...deliveredCargo(x), { type: 'material', id: 'transitVouchers', amount: 1 }];
      applyGrants(s, got);
      pushLog(f, { at: x.arriveAt, kind: 'delivered', name: CARGO_TIERS[x.tier].name, tag: '', who: '', real: false, grants: got, revenge: false });
      log(s, `Sunken Freighter: your ${CARGO_TIERS[x.tier].name} reached port${successfulRaids(x) ? ` after ${successfulRaids(x)} ambush${successfulRaids(x) > 1 ? 'es' : ''}` : ''}.`);
    }
  }
}

// ---------------- Ambush raids ----------------
/** The four simulated rival freighters on today's radar sweep. */
export function botRivals(s: GameState): RivalFreighter[] {
  const f = freighter(s), mine = strikeUnits(s), lvl = magmaCoreLevel(s);
  return [0, 1, 2, 3].map((i) => {
    const id = `bot:${f.day}:${f.seed}:${i}`, h = hash(id), r = rng(h);
    const roll = r(), tier: CargoTier = roll < 0.12 ? 2 : roll < 0.45 ? 1 : 0;
    const scale = [0.8, 1.0, 1.25, 1.55][i] * (0.95 + r() * 0.1);
    const rv = raiderOf(id, mine, scale, 'e');
    const arriveAt = s.now + Math.round((0.15 + r() * 0.8) * TRANSIT_MS);
    return { id, captain: rv.name, tag: rv.tag, tier, cargo: cargoFor(tier, Math.max(1, lvl + Math.round((r() - 0.5) * 4)), h), power: sidePower(rv.units), arriveAt, raids: r() < 0.3 ? 1 : 0, units: rv.units, front: rv.front, real: false };
  });
}
export function refreshRadar(s: GameState): { ok: true } | { ok: false; reason: string } {
  const f = freighter(s);
  if (s.now < f.radarAt) return { ok: false, reason: 'Radar recharging…' };
  f.seed++; f.radarAt = s.now + RADAR_MS;
  return { ok: true };
}
export const raidSeed = (s: GameState, targetId: string) => hash(`${targetId}:${freighter(s).raids}`, dayIndex(s.now) + 1);
export const raidBattle = (s: GameState, enemy: UnitSpec[], targetId: string, taps: Tap[] = []) => new ExpBattle([...strikeUnits(s), ...enemy], raidSeed(s, targetId), { manual: true, taps });

export type RaidResult = { ok: true; won: boolean; took: Grant[] } | { ok: false; reason: string };
/** Ambush a rival freighter (the shared part: permits, cap, fight, payout). Revenge raids use no permit. */
export function ambush(s: GameState, target: RivalFreighter, taps: Tap[], opts: { revenge?: boolean } = {}): RaidResult {
  const f = freighter(s);
  if (!opts.revenge && raidsLeft(s) <= 0) return { ok: false, reason: 'No Ambush Raid Permits left today: they reset at 00:00 UTC' };
  if (!strikeUnits(s).length) return { ok: false, reason: 'Put at least one hero in your Strike Squad' };
  if (target.raids >= RAID_CAP) return { ok: false, reason: 'That freighter has already been robbed twice' };
  if (target.arriveAt <= s.now) return { ok: false, reason: 'That freighter has reached port' };
  if (!opts.revenge && f.hit.includes(target.id)) return { ok: false, reason: 'You already ambushed that freighter' };
  const won = raidBattle(s, target.units, target.id, taps).finish().won;
  if (!opts.revenge) f.raids++;
  f.hit.push(target.id);
  const took = won ? shareOf(target.cargo, STEAL_SHARE) : [];
  if (won) applyGrants(s, took);
  pushLog(f, { at: s.now, kind: opts.revenge ? (won ? 'revenge-won' : 'revenge-lost') : won ? 'ambush-won' : 'ambush-lost', name: target.captain, tag: target.tag, who: target.owner ?? target.id, real: target.real, grants: took, revenge: false });
  return { ok: true, won, took };
}
/** A simulated raider's own freighter, for a Revenge Raid: always a Reinforced Bulkhead or better. */
export function revengeTarget(s: GameState, entryId: string): RivalFreighter | null {
  const f = freighter(s), e = f.log.find((x) => x.id === entryId);
  if (!e || !e.revenge || e.real) return null;
  const h = hash(`rev:${e.who}`), mine = strikeUnits(s);
  const rv = raiderOf(e.who, mine, 1.05 + (Math.abs(h) % 30) / 100, 'e');
  const tier: CargoTier = Math.abs(h) % 4 === 0 ? 2 : 1;
  return { id: `rev:${e.who}`, captain: e.name, tag: e.tag, tier, cargo: cargoFor(tier, magmaCoreLevel(s), h), power: sidePower(rv.units), arriveAt: s.now + TRANSIT_MS / 2, raids: 0, units: rv.units, front: rv.front, real: false };
}
export function revenge(s: GameState, entryId: string, taps: Tap[]): RaidResult {
  const f = freighter(s), e = f.log.find((x) => x.id === entryId);
  const t = revengeTarget(s, entryId);
  if (!e || !t) return { ok: false, reason: 'Nothing to answer' };
  const r = ambush(s, t, taps, { revenge: true });
  if (r.ok) e.revenge = false;
  return r;
}

// ---------------- Real commanders (the game server) ----------------
/** A real commander's freighter as a radar contact (built by the server from their save). */
export function realRival(owner: GameState, userId: string, name: string, tag: string, x: Freighter): RivalFreighter {
  const d = defendingUnits(owner, x);
  return { id: `real:${userId}:${x.id}`, captain: name, tag, tier: x.tier, cargo: x.cargo, power: sidePower(d.units), arriveAt: x.arriveAt, raids: successfulRaids(x), units: d.units, front: d.units.slice(0, 2).map((u) => u.id), real: true, owner: userId };
}
/** The defender's side of a real ambush: the raid on their freighter and a line in their telemetry log. */
export function recordAmbush(owner: GameState, fid: string, raider: { userId: string; name: string; tag: string }, won: boolean, took: Grant[]) {
  const f = ops(owner).freighter, x = f.fleet.find((y) => y.id === fid);
  if (!x) return;
  x.raids.push({ at: owner.now, by: raider.userId, name: raider.name, tag: raider.tag, won, took, real: true });
  pushLog(f, { at: owner.now, kind: won ? 'raided' : 'repelled', name: raider.name, tag: raider.tag, who: raider.userId, real: true, grants: took, revenge: won });
  log(owner, won ? `Sunken Freighter: ${raider.name} ambushed your ${CARGO_TIERS[x.tier].name} and took 20% of the cargo.` : `Sunken Freighter: your escort drove off ${raider.name}.`);
}
/** The freighter of yours most worth listing on the radar (still at sea, not yet robbed twice). */
export const raidable = (s: GameState) => atSea(s).filter((x) => successfulRaids(x) < RAID_CAP && x.arriveAt > s.now).sort((a, b) => b.tier - a.tier || a.arriveAt - b.arriveAt)[0] ?? null;
