/**
 * The real Battle Of The Abyss (server Covenants): one shared board per battle on the game server
 * (server/src/citadelwar.ts). Nothing here is simulated: the Citadel and the Relay Towers start with their own
 * wardens, and only real Covenants' fleets take and hold them. Pure functions, shared by the server (authoritative)
 * and the tests.
 *
 * - Every moment a Covenant holds the Citadel adds to its total; holding it while no rival holds a Relay Tower adds to
 *   its uncontested time, and three hours uncontested ends the battle at once.
 * - Each Relay Tower a rival holds beams the holder's garrison (−5% every 30 seconds per tower); a garrison beamed
 *   to nothing leaves the Citadel to its wardens.
 * - A fleet that lands: if its Covenant holds the Citadel, half of it joins the garrison (the rest returns); if not,
 *   it fights the garrison, and a win takes the Citadel with half of what is left as the new garrison.
 * - A tower assault fights the tower's garrison; a win takes the tower and leaves 40% of what is left on it.
 */
import { emptySquad, squadSize, TROOP_CLASSES, type Squad } from '../data/troops';
import { simulateBattle, type ArmyModifiers } from './combat';

export const CIT_WARDENS: Squad = { ironclad: 1500, rifleman: 1200, sapper: 900, rally: 0 };
export const TOWER_WARDENS: Squad = { ironclad: 225, rifleman: 180, sapper: 135, rally: 0 };
const UNCONTESTED = 3 * 3_600_000, BEAM_PCT = 5, BEAM_EVERY = 30_000, TOWERS = 4;
export interface CitName { tag: string; name: string; leader: string; leaderId: string }
export interface CitBoard {
  cycle: number; startAt: number; endAt: number; simAt: number;
  holder: string | null; garrison: Squad; towers: (string | null)[]; towerG: Squad[];
  held: Record<string, number>; clean: Record<string, number>; decided: string | null; over: boolean;
  names: Record<string, CitName>; paid: string[]; seed: number;
  /** Lord Abyss's decree of the day (mirrored to every commander). */ decree?: { day: number; kind: string };
}
export function newCitBoard(cycle: number, startAt: number, endAt: number): CitBoard {
  return { cycle, startAt, endAt, simAt: startAt, holder: null, garrison: { ...CIT_WARDENS }, towers: Array(TOWERS).fill(null), towerG: Array.from({ length: TOWERS }, () => ({ ...TOWER_WARDENS })), held: {}, clean: {}, decided: null, over: false, names: {}, paid: [], seed: (cycle * 2654435761) >>> 0 };
}
export const hostileTowersOf = (b: CitBoard) => b.towers.filter((t) => t && t !== b.holder).length;

/** Run the clock to `now`: hold time, uncontested time, beams, the three-hour win, and the end of the window. */
export function advanceCit(b: CitBoard, now: number) {
  if (b.over) return;
  const to = Math.min(now, b.endAt);
  while (b.simAt < to) {
    const span = Math.min(to - b.simAt, BEAM_EVERY), until = b.simAt + span, h = b.holder;
    if (h) {
      b.held[h] = (b.held[h] ?? 0) + span;
      const hostile = hostileTowersOf(b);
      if (!hostile) {
        b.clean[h] = (b.clean[h] ?? 0) + span;
        if (b.clean[h] >= UNCONTESTED) { const over = b.clean[h] - UNCONTESTED; b.clean[h] = UNCONTESTED; b.held[h] -= over; b.decided = h; b.endAt = until - over; b.simAt = b.endAt; b.over = true; return; }
      } else {
        const k = Math.pow(1 - BEAM_PCT / 100, (span / BEAM_EVERY) * hostile);
        for (const c of TROOP_CLASSES) b.garrison[c] = Math.floor((b.garrison[c] ?? 0) * k);
        if (squadSize(b.garrison) < 1) { b.holder = null; b.garrison = { ...CIT_WARDENS }; }
      }
    }
    b.simAt = until;
  }
  if (now >= b.endAt) b.over = true;
}

const rng = (b: CitBoard) => ({ get rngSeed() { return b.seed; }, set rngSeed(v: number) { b.seed = v >>> 0; } });
const half = (q: Squad, k: number): [Squad, Squad] => { const a = emptySquad(), r = emptySquad(); for (const c of TROOP_CLASSES) { a[c] = Math.floor((q[c] ?? 0) * k); r[c] = (q[c] ?? 0) - a[c]; } return [a, r]; };
const add = (into: Squad, q: Squad) => { for (const c of TROOP_CLASSES) into[c] = (into[c] ?? 0) + (q[c] ?? 0); };
export interface CitResult { won: boolean; took: boolean; reinforced: boolean; returned: Squad; lost: number; enemy: number }

/** A Covenant's fleet lands on the Citadel. */
export function assaultCit(b: CitBoard, gid: string, sent: Squad, mods: ArmyModifiers, now: number): CitResult | null {
  advanceCit(b, now);
  if (b.over) return null;
  if (b.holder === gid) { const [g, r] = half(sent, 0.5); add(b.garrison, g); return { won: true, took: false, reinforced: true, returned: r, lost: 0, enemy: 0 }; }
  const enemy = squadSize(b.garrison);
  const rep = simulateBattle(rng(b), sent, { ...mods, attackPct: (mods.attackPct ?? 0) + 20, defensePct: (mods.defensePct ?? 0) + 20 }, b.garrison, { tier: b.holder ? 4 : 5, attackPct: 15, defensePct: 15, hpPct: 0, fortified: true });
  const lost = squadSize(sent) - squadSize(rep.attackerEnd);
  if (rep.winner !== 'attacker') { b.garrison = { ...emptySquad(), ...rep.defenderEnd }; return { won: false, took: false, reinforced: false, returned: { ...emptySquad(), ...rep.attackerEnd }, lost, enemy }; }
  const [g, r] = half({ ...emptySquad(), ...rep.attackerEnd }, 0.5);
  b.holder = gid; b.garrison = squadSize(g) ? g : { ...emptySquad(), ironclad: 1 };
  return { won: true, took: true, reinforced: false, returned: r, lost, enemy };
}
/** A Covenant storms a Relay Tower. */
export function stormTower(b: CitBoard, gid: string, i: number, sent: Squad, mods: ArmyModifiers, now: number): CitResult | null {
  advanceCit(b, now);
  if (b.over || i < 0 || i >= TOWERS) return null;
  if (b.towers[i] === gid) return { won: true, took: false, reinforced: true, returned: { ...sent }, lost: 0, enemy: 0 };
  const enemy = squadSize(b.towerG[i]);
  const rep = simulateBattle(rng(b), sent, mods, b.towerG[i], { tier: 4, attackPct: 10, defensePct: 10, hpPct: 0, fortified: true });
  const lost = squadSize(sent) - squadSize(rep.attackerEnd);
  if (rep.winner !== 'attacker') { b.towerG[i] = { ...emptySquad(), ...rep.defenderEnd }; return { won: false, took: false, reinforced: false, returned: { ...emptySquad(), ...rep.attackerEnd }, lost, enemy }; }
  const [g, r] = half({ ...emptySquad(), ...rep.attackerEnd }, 0.4);
  b.towers[i] = gid; b.towerG[i] = squadSize(g) ? g : { ...emptySquad(), ironclad: 1 };
  return { won: true, took: true, reinforced: false, returned: r, lost, enemy };
}
/** Final standings: Covenants by total hold, the uncontested winner first. */
export function citRanking(b: CitBoard): [string, number][] {
  const r = Object.entries(b.held).filter(([, ms]) => ms > 0).sort((x, y) => y[1] - x[1]);
  if (b.decided) { const i = r.findIndex(([g]) => g === b.decided); if (i > 0) r.unshift(r.splice(i, 1)[0]); }
  return r;
}
