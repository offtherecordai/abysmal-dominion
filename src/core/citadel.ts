/**
 * The Sunken Citadel and the Battle Of The Abyss.
 *
 * The Sunken Citadel stands at (150, 150), the exact centre of the 300 × 300 Trench World Map, on a wide, flat,
 * barren Dead Zone where domes teleport in to stage sieges and rallies. Once a month the Battle Of The Abyss
 * opens for six hours: Covenants rally, attack and defend, and every second a Covenant occupies the Citadel is
 * added to its total. When the battle ends, the Covenant with the longest cumulative occupation wins, and its
 * leader is crowned Lord Abyss until the next battle. The whole Covenant gets Citadel perks and a daily tribute,
 * and every commander in the trench gets the Abyssal Tithe.
 *
 * Rival Covenants are simulated, deterministically from the save and the battle clock, so the game server
 * computes the same battle. The day before each battle is the Muster: Covenants teleport their domes onto the
 * Dead Zone's perimeter.
 */
import type { Grant } from '../monetization/catalog';
import { emptySquad, squadSize, TROOP_CLASSES, type Squad } from '../data/troops';
import { simulateBattle } from './combat';
import { covMembers, inCovenant } from './covenant';
import { applyGrants } from './grants';
import { CENTER, GRID, R_CITADEL_CORE, R_DEAD, TILE_WIDTH, centerDist, fromCoord, hash01, inDeadZone, nodePos, placeName, tilePos, toCoord, worldSize } from './mapgeo';
import { newCitadel, yourCovenantReigns, youAreLordAbyss, type CitadelState, type LiveBattle } from './reign';
import { liveMonsters, monsterWidth, rehomeMonsters } from './spawns';
import { DAY, HOUR, MIN, dayIndex, log, type GameState } from './state';
import { CITADEL_NAME, homeTile, type Tile } from './world';
import { SEA_MONSTERS } from '../data/content';

export { CITADEL_NAME } from './world';
export const BATTLE_NAME = 'Battle Of The Abyss';
export const LORD_TITLE = 'Lord Abyss';
/** One battle every 30 days; the first opens a week after the trench does. */
export const BATTLE_PERIOD = 30 * DAY;
export const BATTLE_DURATION = 6 * HOUR;
export const FIRST_BATTLE_AFTER = 7 * DAY;
/** The day before a battle: Covenants teleport in and stage on the Dead Zone. */
export const MUSTER = DAY;
/** Rival Covenants press an assault about every ten minutes of battle. */
const STEP = 10 * MIN;

export const citadelTile = (s: GameState): Tile | undefined => s.world.tiles.find((t) => t.kind === 'citadel');
export const citadelOf = (s: GameState): CitadelState => (s.citadel ??= newCitadel());

// ---------------- Schedule ----------------
export type BattlePhase = 'peace' | 'muster' | 'battle';
export interface BattleWindow { cycle: number; startAt: number; endAt: number; active: boolean; phase: BattlePhase }
const origin = (s: GameState) => s.createdAt - (s.createdAt % HOUR) + FIRST_BATTLE_AFTER;
/** The battle that is running now, or else the next one. */
export function battleWindow(s: GameState): BattleWindow {
  const o = origin(s);
  let cycle = s.now < o ? 0 : Math.floor((s.now - o) / BATTLE_PERIOD);
  let startAt = o + cycle * BATTLE_PERIOD;
  if (s.now >= startAt + BATTLE_DURATION) { cycle++; startAt += BATTLE_PERIOD; }
  const endAt = startAt + BATTLE_DURATION, active = s.now >= startAt && s.now < endAt;
  return { cycle, startAt, endAt, active, phase: active ? 'battle' : s.now >= startAt - MUSTER ? 'muster' : 'peace' };
}

// ---------------- Covenants in the fight ----------------
export interface Contender { id: string; tag: string; name: string; color: string; leader: string; power: number; you: boolean }
const FIRST = ['Mara', 'Oskel', 'Vesper', 'Jory', 'Talia', 'Brune', 'Cassor', 'Wren', 'Ilka', 'Dov', 'Sable', 'Rook', 'Nyra', 'Fenn', 'Halden', 'Quill', 'Zeph', 'Orla', 'Garrick', 'Lumen'];
const LAST = ['Deepwell', 'Brinehart', 'Vane', 'Kettle', 'Ashgrove', 'Marrow', 'Coldhook', 'Rivet', 'Fathom', 'Silt', 'Tidewright', 'Gloam'];
const nameFor = (key: string) => `${FIRST[Math.floor(hash01(key, 51) * FIRST.length)]} ${LAST[Math.floor(hash01(key, 52) * LAST.length)]}`;
/** Whoever leads your Covenant: you if you founded it, otherwise its simulated leader. */
export function yourLeader(s: GameState): { name: string; you: boolean } {
  if (!inCovenant(s) || s.covenant.founded) return { name: s.commander, you: true };
  const r5 = covMembers(s, 1000).find((m) => m.role === 'R5');
  return r5 ? { name: r5.name, you: false } : { name: s.commander, you: true };
}
export function contender(s: GameState, id: string): Contender {
  if (id === 'player') {
    const pa = s.world.playerAlliance, c = inCovenant(s) ? s.covenant : null, lead = yourLeader(s);
    return { id, tag: c?.tag ?? pa.tag, name: c?.name ?? pa.name, color: c?.color ?? pa.color, leader: lead.name, power: 0, you: lead.you };
  }
  const a = s.world.alliances.find((x) => x.id === id);
  return a ? { id, tag: a.tag, name: a.name, color: a.color, leader: nameFor(`lead:${a.id}`), power: a.power, you: false }
    : { id, tag: '???', name: 'Unknown Covenant', color: '#67e8f9', leader: 'Unknown', power: 100000, you: false };
}
/** Every Covenant that can fight for the Citadel: the rivals, and yours once you are in one. */
export const contenders = (s: GameState): Contender[] => [...(inCovenant(s) ? [contender(s, 'player')] : []), ...s.world.alliances.map((a) => contender(s, a.id))];

/** The garrison a rival Covenant posts when it takes the Citadel, scaled to its power. */
function garrisonFor(s: GameState, id: string): Squad {
  const k = (s.world.alliances.find((a) => a.id === id)?.power ?? 120000) / 140000;
  return { ironclad: Math.round(900 * k), rifleman: Math.round(700 * k), sapper: Math.round(500 * k), rally: 0 };
}

// ---------------- The battle ----------------
function startBattle(s: GameState, c: CitadelState, tile: Tile, cycle: number, startAt: number) {
  c.live = { holder: tile.owner === 'neutral' ? null : tile.owner, held: {}, simAt: startAt, step: 0, startAt, endAt: startAt + BATTLE_DURATION };
  c.cycle = cycle - 1; c.last = undefined;
  log(s, `⚔ The ${BATTLE_NAME} has begun! Covenants are storming ${CITADEL_NAME} at (${GRID / 2}, ${GRID / 2}).`);
}
function setHolder(b: LiveBattle, tile: Tile, id: string) { b.holder = id; tile.owner = id; }

/** One rival assault on the Citadel (every ten minutes of battle, more often than not). */
function challenge(s: GameState, tile: Tile, b: LiveBattle, cycle: number) {
  const roll = (salt: number) => hash01(`${s.rngSeed}:cit:${cycle}:${b.step}`, salt);
  if (roll(61) > 0.55) return; // a quiet spell
  const rivals = s.world.alliances.filter((a) => a.id !== b.holder);
  if (!rivals.length) return;
  const total = rivals.reduce((n, a) => n + a.power, 0);
  let pick = roll(62) * total, attacker = rivals[0];
  for (const a of rivals) { if (pick < a.power) { attacker = a; break; } pick -= a.power; }
  if (b.holder === 'player') {
    // Your Covenant holds it: a real battle against the garrison you posted.
    const g = garrisonFor(s, attacker.id), k = 0.7 + roll(63) * 0.4;
    const atk: Squad = { ironclad: Math.round(g.ironclad * k), rifleman: Math.round(g.rifleman * k), sapper: Math.round(g.sapper * k), rally: 0 };
    const rep = simulateBattle(s, atk, { tier: 3, attackPct: 0, defensePct: 0, hpPct: 0 }, tile.garrison, { tier: tile.garrisonTier, attackPct: 15, defensePct: 15, hpPct: 0 });
    if (rep.winner === 'attacker') {
      setHolder(b, tile, attacker.id); tile.garrison = garrisonFor(s, attacker.id); tile.garrisonTier = 4;
      log(s, `[${attacker.tag}] stormed ${CITADEL_NAME} and broke your Covenant's garrison! Rally to retake it.`);
    } else {
      tile.garrison = rep.defenderEnd;
      log(s, `Your Covenant's garrison threw back a [${attacker.tag}] assault on ${CITADEL_NAME}.`);
    }
    return;
  }
  const holderPower = b.holder ? s.world.alliances.find((a) => a.id === b.holder)?.power ?? 120000 : 110000;
  if (roll(63) < Math.max(0.2, Math.min(0.7, (0.5 * attacker.power) / holderPower))) {
    setHolder(b, tile, attacker.id); tile.garrison = garrisonFor(s, attacker.id); tile.garrisonTier = 4;
  }
}

function simulate(s: GameState, tile: Tile, b: LiveBattle, cycle: number, to: number) {
  while (b.simAt < to) {
    const stepEnd = b.startAt + (b.step + 1) * STEP, until = Math.min(to, stepEnd);
    if (b.holder) b.held[b.holder] = (b.held[b.holder] ?? 0) + (until - b.simAt);
    b.simAt = until;
    if (until < stepEnd) break; // mid-step: the next assault has not landed yet
    b.step++;
    if (stepEnd < b.endAt) challenge(s, tile, b, cycle);
  }
}

/** Rewards for your Covenant's place in the battle (1st, 2nd, 3rd and below). */
export const RANK_REWARDS: Grant[][] = [
  [{ type: 'gems', amount: 600 }, { type: 'silverKeys', amount: 5 }, { type: 'speedupMinutes', amount: 480 }],
  [{ type: 'gems', amount: 300 }, { type: 'silverKeys', amount: 3 }, { type: 'speedupMinutes', amount: 240 }],
  [{ type: 'gems', amount: 150 }, { type: 'silverKeys', amount: 1 }, { type: 'speedupMinutes', amount: 120 }],
];

function conclude(s: GameState, c: CitadelState, tile: Tile, cycle: number) {
  const b = c.live!;
  const ranked = Object.entries(b.held).filter(([, ms]) => ms > 0).sort((x, y) => y[1] - x[1]);
  const winner = ranked[0]?.[0] ?? b.holder ?? [...s.world.alliances].sort((x, y) => y.power - x.power)[0].id;
  const w = contender(s, winner);
  c.reign = { cycle, covenant: winner, tag: w.tag, name: w.name, lord: w.leader, you: winner === 'player' && w.you, crownedAt: b.endAt, held: ranked[0]?.[1] ?? 0 };
  c.history = [{ cycle, tag: w.tag, name: w.name, lord: w.leader }, ...c.history].slice(0, 12);
  if (tile.owner !== winner) { tile.owner = winner; if (winner !== 'player') { tile.garrison = garrisonFor(s, winner); tile.garrisonTier = 4; } }
  c.live = null; c.cycle = cycle; c.tributeDay = -1;
  log(s, `♛ The ${BATTLE_NAME} is over. [${w.tag}] ${w.name} held ${CITADEL_NAME} longest: ${w.leader} is crowned ${LORD_TITLE}.`);
  const yr = ranked.findIndex(([id]) => id === 'player');
  if (yr >= 0) {
    c.last = { cycle, rank: yr + 1, held: ranked[yr][1], of: Math.max(ranked.length, s.world.alliances.length + 1) }; // out of every Covenant in the trench, yours included
    applyGrants(s, RANK_REWARDS[Math.min(yr, RANK_REWARDS.length - 1)]);
    log(s, yr === 0 ? `Your Covenant rules the trench. Citadel perks and the daily tribute are yours until the next battle.` : `Your Covenant placed #${yr + 1} in the ${BATTLE_NAME}: rewards delivered.`);
  }
}

/** Called from advance(): open the battle on time, run the rival assaults, and crown Lord Abyss when it ends. */
export function tickCitadel(s: GameState) {
  const tile = citadelTile(s);
  if (!tile) return;
  const c = citadelOf(s), o = origin(s);
  for (let guard = 0; guard < 4; guard++) {
    if (!c.live) {
      const started = s.now < o ? -1 : Math.floor((s.now - o) / BATTLE_PERIOD); // latest battle whose start has passed
      if (started <= c.cycle) return;
      // After a long absence only the latest two battles are played out.
      const cycle = Math.max(c.cycle + 1, started - 1);
      startBattle(s, c, tile, cycle, o + cycle * BATTLE_PERIOD);
    }
    const b = c.live!, cycle = c.cycle + 1;
    simulate(s, tile, b, cycle, Math.min(s.now, b.endAt));
    if (s.now < b.endAt) return;
    conclude(s, c, tile, cycle);
  }
}

/** Standings in the running battle: cumulative occupation per Covenant, longest first. */
export function standings(s: GameState): { c: Contender; held: number; holding: boolean }[] {
  const b = s.citadel?.live; if (!b) return [];
  const ids = new Set([...Object.keys(b.held), ...contenders(s).map((x) => x.id)]);
  return [...ids].map((id) => ({ c: contender(s, id), held: b.held[id] ?? 0, holding: b.holder === id })).sort((x, y) => y.held - x.held || y.c.power - x.c.power);
}

// ---------------- Your part in it ----------------
/** Covenant members who answer a Citadel rally (their fleets sail with yours). */
export const citadelAllies = (s: GameState) => (inCovenant(s) ? 4 + Math.floor(hash01(`${s.rngSeed}:citally:${Math.floor(s.now / (5 * MIN))}`, 71) * 4) : 0);
/** Can your fleet sail on the Citadel right now? */
export function citadelGate(s: GameState): { ok: boolean; reason?: string } {
  const w = battleWindow(s);
  if (!w.active) return { ok: false, reason: `${CITADEL_NAME} is sealed until the next ${BATTLE_NAME}` };
  if (!inCovenant(s)) return { ok: false, reason: `Join a Covenant to fight in the ${BATTLE_NAME}` };
  return { ok: true };
}
/** Your rally took the Citadel: your Covenant occupies it, and members garrison it alongside your subs. */
export function occupyCitadel(s: GameState, tile: Tile, sent: Squad, allies: number) {
  const b = citadelOf(s).live; if (!b) return;
  setHolder(b, tile, 'player');
  for (const k of TROOP_CLASSES) if (k !== 'rally') tile.garrison[k] = (tile.garrison[k] ?? 0) + Math.round((sent[k] ?? 0) * 0.5 * allies);
}
/** Your fleet reached a Citadel your Covenant already holds: half of it joins the garrison. */
export function reinforceCitadel(s: GameState, tile: Tile, squad: Squad): Squad {
  const left = { ...emptySquad(), ...squad };
  for (const k of TROOP_CLASSES) { if (k === 'rally') continue; const n = Math.floor((squad[k] ?? 0) / 2); tile.garrison[k] = (tile.garrison[k] ?? 0) + n; left[k] -= n; }
  log(s, `Your fleet reinforced the garrison at ${CITADEL_NAME} (${squadSize(tile.garrison).toLocaleString('en-US')} subs now hold it).`);
  return left;
}

// ---------------- Daily tribute ----------------
/** Every member of the reigning Covenant may claim this once a day; Lord Abyss also gets the crown's share. */
export const TRIBUTE: Grant[] = [{ type: 'gems', amount: 60 }, { type: 'speedupMinutes', amount: 60 }, { type: 'resources', bag: { obsidian: 5000, ventgas: 5000, rations: 5000 } }];
export const LORD_SHARE: Grant[] = [{ type: 'gems', amount: 60 }, { type: 'silverKeys', amount: 1 }];
export const tributeReady = (s: GameState) => yourCovenantReigns(s) && citadelOf(s).tributeDay !== dayIndex(s.now);
export function claimTribute(s: GameState): { ok: boolean; reason?: string } {
  if (!yourCovenantReigns(s)) return { ok: false, reason: `Only the Covenant of ${LORD_TITLE} collects the Citadel Tribute` };
  const c = citadelOf(s);
  if (c.tributeDay === dayIndex(s.now)) return { ok: false, reason: 'Tribute already claimed today' };
  c.tributeDay = dayIndex(s.now);
  applyGrants(s, youAreLordAbyss(s) ? [...TRIBUTE, ...LORD_SHARE] : TRIBUTE);
  log(s, `Citadel Tribute collected${youAreLordAbyss(s) ? `, with the crown's share for ${LORD_TITLE}` : ''}.`);
  return { ok: true };
}

// ---------------- Dome teleport ----------------
/** A targeted teleport anywhere in the trench (the same price as a targeted relocation always had). */
export const TELEPORT_COST_GEMS = 1500;
/** A staging jump onto the Dead Zone, so every Covenant member can reach the battle. */
export const STAGING_COST_GEMS = 60;
export const teleportCost = (X: number, Y: number) => { const p = fromCoord(X, Y); return inDeadZone(p.x, p.y) ? STAGING_COST_GEMS : TELEPORT_COST_GEMS; };
const DOME_W = TILE_WIDTH.home ?? 160;
/**
 * Is (X, Y) open water a dome can stand on? Anywhere clear of other domes, outposts, resource nodes and sea
 * monsters, including the Dead Zone, but never the Citadel's core ring. Shared by the paid teleport and the
 * forced one after a Thermal Breach (core/breach.ts).
 */
export function landingCheck(s: GameState, X: number, Y: number): { ok: boolean; reason?: string } {
  if (!Number.isInteger(X) || !Number.isInteger(Y) || X < 0 || Y < 0 || X >= GRID || Y >= GRID) return { ok: false, reason: `Coordinates run from 0 to ${GRID - 1}` };
  const { x, y } = fromCoord(X, Y), size = worldSize(s.world);
  if (x < 90 || y < 110 || x > size - 90 || y > size - 60) return { ok: false, reason: 'Too close to the edge of the trench' };
  if (centerDist(x, y) < R_CITADEL_CORE) return { ok: false, reason: `The Citadel's core ring blocks teleports: land on the Dead Zone round it` };
  const home = homeTile(s.world), hp = tilePos(home);
  if (Math.hypot(hp.x - x, hp.y - y) < 20) return { ok: false, reason: 'Your dome already stands here' };
  for (const t of s.world.tiles) {
    const w = TILE_WIDTH[t.kind];
    if (!w || t === home || t.kind === 'citadel') continue;
    const p = tilePos(t);
    if (Math.hypot(p.x - x, p.y - y) < (DOME_W + w) / 2 + 20) return { ok: false, reason: `Too close to ${t.name}` };
  }
  for (const n of s.gather?.nodes ?? []) { const p = nodePos(s.world, n); if (p && Math.hypot(p.x - x, p.y - y) < 120) return { ok: false, reason: 'A resource node is in the way' }; }
  for (const m of liveMonsters(s)) {
    const d = SEA_MONSTERS.find((q) => q.id === m.def);
    if (d && Math.hypot(m.x - x, m.y - y) < (DOME_W + monsterWidth(d)) * 0.55) return { ok: false, reason: `A ${d.name} holds that water` };
  }
  return { ok: true };
}
/** Is (X, Y) a spot your dome can teleport to right now? Open water, every fleet home, and the Crystals to pay for it. */
export function teleportCheck(s: GameState, X: number, Y: number): { ok: boolean; reason?: string } {
  const open = landingCheck(s, X, Y);
  if (!open.ok) return open;
  if (s.marches.some((m) => m.returnAt > s.now)) return { ok: false, reason: 'Recall your fleets before teleporting' };
  const cost = teleportCost(X, Y);
  if (s.gems < cost) return { ok: false, reason: `Teleporting here costs ${cost.toLocaleString('en-US')} Crystals` };
  return { ok: true };
}
export function teleportDome(s: GameState, X: number, Y: number): { ok: boolean; reason?: string; name?: string } {
  const chk = teleportCheck(s, X, Y);
  if (!chk.ok) return chk;
  const at = fromCoord(X, Y);
  s.gems -= teleportCost(X, Y);
  homeTile(s.world).at = at;
  rehomeMonsters(s);
  if (s.pvp.incoming) { s.pvp.incoming = null; s.pvp.nextIncomingAt = s.now + 3 * HOUR; log(s, 'The incoming raiders lost track of your dome.'); }
  const place = placeName(at.x, at.y);
  log(s, `Dome teleported to (${X}, ${Y}) · ${place}.`);
  return { ok: true, name: place };
}
/** A free landing spot on the Dead Zone's perimeter (for "teleport to the Citadel"), nearest your side of the map. */
export function stagingSpot(s: GameState): { X: number; Y: number } | null {
  const hp = tilePos(homeTile(s.world)), base = Math.atan2(hp.y - CENTER, hp.x - CENTER), staged = stagedDomes(s, false);
  for (const r of [R_DEAD - 90, R_CITADEL_CORE + 80]) for (let i = 0; i < 24; i++) {
    const a = base + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 12;
    const c = toCoord(CENTER + Math.cos(a) * r, CENTER + Math.sin(a) * r), p = fromCoord(c.X, c.Y);
    if (staged.some((d) => Math.hypot(d.x - p.x, d.y - p.y) < 150)) continue;
    const chk = teleportCheck(s, c.X, c.Y);
    if (chk.ok || /Crystals|fleets/.test(chk.reason ?? '')) return c;
  }
  return null;
}

// ---------------- Domes staged on the Dead Zone ----------------
export interface StagedDome { id: string; covenant: string; tag: string; color: string; commander: string; x: number; y: number }
const STAGED = 20;
/**
 * Rival and allied domes that have teleported onto the Dead Zone for the battle. They trickle in over the Muster
 * day and stay through the battle; in peacetime the Dead Zone is empty. Domes keep clear of yours.
 */
export function stagedDomes(s: GameState, aroundHome = true): StagedDome[] {
  const w = battleWindow(s);
  if (w.phase === 'peace') return [];
  const cons = contenders(s);
  const here = w.phase === 'battle' ? STAGED : Math.max(4, Math.ceil(STAGED * Math.min(1, (s.now - (w.startAt - MUSTER)) / (MUSTER * 0.85))));
  const hp = tilePos(homeTile(s.world)), out: StagedDome[] = [];
  for (let i = 0; i < STAGED; i++) {
    const key = `${s.rngSeed}:stage:${w.cycle}:${i}`;
    if (hash01(key, 81) * STAGED >= here) continue; // not arrived yet
    // Each Covenant holds its own arc of the perimeter, in two staggered rows.
    const con = cons[Math.floor((i / STAGED) * cons.length) % cons.length];
    const a = (i / STAGED) * Math.PI * 2 + (hash01(key, 82) - 0.5) * 0.12 + hash01(`${s.rngSeed}:stage:${w.cycle}`, 83) * Math.PI * 2;
    const r = (i % 2 ? R_CITADEL_CORE + 75 : R_DEAD - 75) + (hash01(key, 84) - 0.5) * 24;
    const x = CENTER + Math.cos(a) * r, y = CENTER + Math.sin(a) * r;
    if (aroundHome && Math.hypot(x - hp.x, y - hp.y) < 190) continue;
    out.push({ id: `stage${i}`, covenant: con.id, tag: con.tag, color: con.color, commander: i % 5 === 0 && con.id !== 'player' ? con.leader : nameFor(key), x, y });
  }
  return out;
}

/** One-line status for banners and pins. */
export function citadelStatus(s: GameState): { phase: BattlePhase; window: BattleWindow; holder: Contender | null; reign: CitadelState['reign'] } {
  const tile = citadelTile(s), w = battleWindow(s);
  return { phase: w.phase, window: w, holder: tile && tile.owner !== 'neutral' ? contender(s, tile.owner) : null, reign: s.citadel?.reign ?? null };
}
