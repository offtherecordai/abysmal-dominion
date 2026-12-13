/**
 * The Hadal War simulation: pure and deterministic, run by the game server's authoritative match handler
 * (server/src/hadal.ts) at two steps a second; the client only draws the snapshots it receives.
 *
 * Every commander who enters brings one squadron (strength from their fleet power). Squadrons sail the edges of the
 * battlefield graph; on a node, opposing squadrons fight; a node held alone is captured over time. Held Control
 * Points and Power Stations score every second, Power Stations also add damage, and Supply Tunnels are faster for a
 * side holding a station. First to the target score, or the higher score after 40 minutes, wins.
 */
import { HADAL, HADAL_EDGES, HADAL_NODE, HADAL_NODES, type HadalSide } from '../data/hadal';

export interface HSquad { id: string; name: string; side: HadalSide; power: number; hp: number; max: number; at: string | null; path: string[]; edgeLeft: number; edgeFrom: string | null; respawnAt: number; kills: number; deaths: number; caps: number }
export interface HNode { owner: HadalSide | null; cap: number }
export interface HWar { t: number; endsAt: number; nodes: Record<string, HNode>; squads: Record<string, HSquad>; score: Record<HadalSide, number>; feed: string[]; over: boolean; winner: HadalSide | 'draw' | null; names: Record<HadalSide, string> }

export function newWar(names: Record<HadalSide, string>, lengthMs: number = HADAL.lengthMs): HWar {
  const nodes: Record<string, HNode> = {};
  for (const n of HADAL_NODES) nodes[n.id] = { owner: n.side ?? null, cap: n.side === 'a' ? -100 : n.side === 'b' ? 100 : 0 };
  return { t: 0, endsAt: lengthMs, nodes, squads: {}, score: { a: 0, b: 0 }, feed: [], over: false, winner: null, names };
}
const baseOf = (side: HadalSide) => (side === 'a' ? 'baseA' : 'baseB');
const say = (w: HWar, text: string) => { w.feed.unshift(`${fmt(w.t)} ${text}`); if (w.feed.length > 12) w.feed.length = 12; };
const fmt = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** A commander enters with their fleet: one squadron at their Home Trench (entering again changes nothing). */
export function addSquad(w: HWar, id: string, name: string, side: HadalSide, power: number): HSquad {
  const have = w.squads[id];
  if (have) return have;
  const strength = Math.sqrt(Math.max(HADAL.minPower, power));
  const max = Math.round(strength * HADAL.hpPerStrength);
  const q: HSquad = { id, name: name.slice(0, 24), side, power: Math.round(power), hp: max, max, at: baseOf(side), path: [], edgeLeft: 0, edgeFrom: null, respawnAt: 0, kills: 0, deaths: 0, caps: 0 };
  w.squads[id] = q;
  say(w, `${q.name} entered for ${w.names[side]}.`);
  return q;
}

const tunnelFast = (w: HWar, side: HadalSide) => HADAL_NODES.some((n) => n.kind === 'station' && w.nodes[n.id].owner === side);
const edgeSecs = (w: HWar, side: HadalSide, a: string, b: string) => {
  const e = HADAL_EDGES.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
  if (!e) return Infinity;
  return e.tunnel && tunnelFast(w, side) ? e.secs * HADAL.tunnelFast : e.secs;
};
/** The quickest route (Dijkstra on sailing time) from one node to another. */
export function route(w: HWar, side: HadalSide, from: string, to: string): string[] | null {
  if (!HADAL_NODE[from] || !HADAL_NODE[to]) return null;
  const dist: Record<string, number> = {}, prev: Record<string, string> = {}, open = new Set(HADAL_NODES.map((n) => n.id));
  for (const id of open) dist[id] = Infinity;
  dist[from] = 0;
  while (open.size) {
    let u = ''; for (const id of open) if (!u || dist[id] < dist[u]) u = id;
    open.delete(u);
    if (u === to || dist[u] === Infinity) break;
    for (const e of HADAL_EDGES) {
      const v = e.a === u ? e.b : e.b === u ? e.a : null;
      if (!v || !open.has(v)) continue;
      const d = dist[u] + edgeSecs(w, side, u, v);
      if (d < dist[v]) { dist[v] = d; prev[v] = u; }
    }
  }
  if (dist[to] === Infinity) return null;
  const path: string[] = [];
  for (let n = to; n !== from; n = prev[n]) path.unshift(n);
  return path;
}

/** Order a squadron to a node. A squadron already under way finishes the edge it is on first. */
export function order(w: HWar, id: string, to: string): string | null {
  const q = w.squads[id];
  if (!q) return 'Enter the battlefield first';
  if (w.over) return 'The war is over';
  if (!HADAL_NODE[to]) return 'Unknown node';
  if (q.respawnAt > w.t) return 'Your squadron is being repaired at the Home Trench';
  if (q.at) {
    if (q.at === to) { q.path = []; return null; }
    const r = route(w, q.side, q.at, to);
    if (!r) return 'No route';
    q.path = r; q.edgeFrom = q.at; q.at = null; q.edgeLeft = edgeSecs(w, q.side, q.edgeFrom, r[0]);
    return null;
  }
  // Mid-edge: keep sailing to the next node, then on to the new target.
  const next = q.path[0]; if (!next) return null;
  const r = next === to ? [] : route(w, q.side, next, to);
  if (!r) return 'No route';
  q.path = [next, ...r];
  return null;
}

const alive = (w: HWar, q: HSquad) => q.respawnAt <= w.t;
const dps = (q: HSquad) => Math.sqrt(Math.max(HADAL.minPower, q.power)) * HADAL.dpsPerStrength;

/** Advance the war by dt seconds. */
export function step(w: HWar, dt: number) {
  if (w.over) return;
  w.t += Math.round(dt * 1000);
  const squads = Object.values(w.squads).sort((x, y) => (x.id < y.id ? -1 : 1));
  // Respawns and movement.
  for (const q of squads) {
    if (q.respawnAt && q.respawnAt <= w.t && q.at === null && !q.path.length) { q.at = baseOf(q.side); q.hp = q.max; q.respawnAt = 0; }
    if (!alive(w, q) || q.at !== null || !q.path.length) continue;
    q.edgeLeft -= dt;
    while (q.edgeLeft <= 0 && q.path.length) {
      const arrived = q.path.shift()!;
      if (!q.path.length) { q.at = arrived; q.edgeFrom = null; q.edgeLeft = 0; break; }
      const carry = q.edgeLeft; q.edgeFrom = arrived; q.edgeLeft = edgeSecs(w, q.side, arrived, q.path[0]) + carry;
    }
  }
  const stations = (side: HadalSide) => HADAL_NODES.filter((n) => n.kind === 'station' && w.nodes[n.id].owner === side).length;
  const dmgMult: Record<HadalSide, number> = { a: 1 + HADAL.stationDmg * stations('a'), b: 1 + HADAL.stationDmg * stations('b') };
  for (const n of HADAL_NODES) {
    const here = squads.filter((q) => q.at === n.id && alive(w, q));
    const A = here.filter((q) => q.side === 'a'), B = here.filter((q) => q.side === 'b');
    // Combat: each side's damage this step is shared over the other side's squadrons by remaining hull.
    if (A.length && B.length) {
      const hit = (from: HSquad[], to: HSquad[], side: HadalSide) => {
        const dmg = from.reduce((a, q) => a + dps(q), 0) * dmgMult[side] * dt, hull = to.reduce((a, q) => a + q.hp, 0);
        return to.map((q) => ({ q, d: dmg * (q.hp / hull), by: from }));
      };
      for (const { q, d, by } of [...hit(A, B, 'a'), ...hit(B, A, 'b')]) {
        q.hp -= d;
        if (q.hp <= 0) {
          q.hp = 0; q.deaths++; q.at = null; q.path = []; q.edgeFrom = null; q.respawnAt = w.t + HADAL.respawnMs;
          const killer = by.slice().sort((x, y) => y.power - x.power)[0];
          if (killer) killer.kills++;
          w.score[q.side === 'a' ? 'b' : 'a'] += HADAL.killScore;
          say(w, `${q.name} was sunk at ${n.name}.`);
        }
      }
      continue;
    }
    // Home Trenches repair their own side.
    if (n.kind === 'base') { for (const q of here) if (q.side === n.side) q.hp = Math.min(q.max, q.hp + q.max * HADAL.baseRepair * dt); continue; }
    if (n.kind === 'junction' || !here.length) continue;
    // Capture: alone on a node, push its gauge toward your side (−100 = West, +100 = East).
    const side = A.length ? 'a' : 'b', count = A.length || B.length, node = w.nodes[n.id];
    const target = side === 'a' ? -100 : 100, before = node.owner;
    const move = HADAL.capRate * Math.sqrt(count) * dt * (side === 'a' ? -1 : 1);
    node.cap = Math.max(-100, Math.min(100, node.cap + move));
    if (node.owner && node.owner !== side && (side === 'a' ? node.cap <= 0 : node.cap >= 0)) node.owner = null;
    if (node.cap === target && node.owner !== side) {
      node.owner = side; for (const q of here) q.caps++;
      say(w, `${w.names[side]} captured ${n.name}.`);
    } else if (before && !node.owner) say(w, `${w.names[before]} lost ${n.name}.`);
  }
  // Score.
  for (const n of HADAL_NODES) {
    const o = w.nodes[n.id].owner; if (!o || n.kind === 'base' || n.kind === 'junction') continue;
    w.score[o] += (n.kind === 'point' ? HADAL.pointScore : HADAL.stationScore) * dt;
  }
  if (w.score.a >= HADAL.winScore || w.score.b >= HADAL.winScore || w.t >= w.endsAt) {
    w.over = true;
    w.winner = Math.floor(w.score.a) === Math.floor(w.score.b) ? 'draw' : w.score.a > w.score.b ? 'a' : 'b';
    say(w, w.winner === 'draw' ? 'The war ends in a draw.' : `${w.names[w.winner]} wins the Hadal War.`);
  }
}

/** What a client draws: everything public, small enough to send every second. */
export interface HView { t: number; endsAt: number; over: boolean; winner: HWar['winner']; names: HWar['names']; score: { a: number; b: number }; nodes: Record<string, HNode>; feed: string[];
  squads: { id: string; name: string; side: HadalSide; hp: number; max: number; at: string | null; from: string | null; to: string | null; dest: string | null; left: number; respawn: number; you: boolean }[] }
export function viewOf(w: HWar, you: string): HView {
  return {
    t: w.t, endsAt: w.endsAt, over: w.over, winner: w.winner, names: w.names, score: { a: Math.floor(w.score.a), b: Math.floor(w.score.b) }, nodes: w.nodes, feed: w.feed,
    squads: Object.values(w.squads).map((q) => ({ id: q.id === you ? q.id : '', name: q.name, side: q.side, hp: Math.round(q.hp), max: q.max, at: q.at, from: q.edgeFrom, to: q.path[0] ?? null, dest: q.path[q.path.length - 1] ?? null, left: Math.max(0, Math.round(q.edgeLeft * 10) / 10), respawn: Math.max(0, q.respawnAt - w.t), you: q.id === you })),
  };
}

/** Rewards for each commander who fought, by the war's result (×1.5 for a war started on War Night). */
export function hadalRewards(result: 'win' | 'draw' | 'loss', night = false) {
  const t = { win: [250, 40, 2], draw: [150, 25, 1], loss: [80, 15, 0] }[result], k = night ? HADAL.nightBonus : 1;
  return [{ type: 'crystals' as const, amount: Math.round(t[0] * k) }, { type: 'combatManuals' as const, amount: Math.round(t[1] * k) }, ...(t[2] ? [{ type: 'silverKeys' as const, amount: Math.round(t[2] * k) }] : [])];
}
/** This week's War Night (or the next one): Wednesday evening UTC. */
export function warNight(now: number): { live: boolean; startAt: number; endAt: number } {
  const DAY = 86_400_000, d = new Date(now), dow = d.getUTCDay(), midnight = Math.floor(now / DAY) * DAY;
  let start = midnight + ((HADAL.nightDay - dow + 7) % 7) * DAY + HADAL.nightFrom * 3_600_000;
  let end = start - HADAL.nightFrom * 3_600_000 + HADAL.nightTo * 3_600_000;
  if (now >= end) { start += 7 * DAY; end += 7 * DAY; }
  return { live: now >= start && now < end, startAt: start, endAt: end };
}
/** The top commanders of a war (by ships sunk, then captures), for the history. */
export const topOf = (w: HWar, side: HadalSide) => Object.values(w.squads).filter((q) => q.side === side).sort((a, b) => b.kills - a.kills || b.caps - a.caps || b.power - a.power).slice(0, 3).map((q) => ({ name: q.name, kills: q.kills, caps: q.caps }));
