/**
 * REAL COVENANT RALLIES (online). A member leads a Trench Kraken rally (the `march` command on a rally monster);
 * the game server posts it to the Covenant's rally board (server/src/covrally.ts) and every member is notified.
 * During the 5-minute muster, real members join with their own fleets (at least one Goliath each). At launch the
 * server fights the battle ONCE: every contingent combined, the leader's heroes leading, a seed fixed to the rally.
 * It writes the same outcome into every participant's save, so each march resolves with the identical battle,
 * casualties in proportion, the same report and the rally loot. No simulated members take part online.
 *
 * Pure rules here; storage and fan-out on the server. Offline the NPC rally sandbox in core/covenant.ts stays.
 */
import { TROOP_CLASSES, type Squad } from '../data/troops';
import { SEA_MONSTERS } from '../data/content';
import { checkFleet, fleetPower, takeFleet, type ActionResult } from './actions';
import { simulateBattle, type ArmyModifiers, type BattleReport } from './combat';
import { marchTravel } from './economy';
import { leveledMonster } from './stateage';
import { log, type GameState } from './state';

export interface RallyMember { userId: string; name: string; marchId: string; squad: Squad; heroIds: string[]; power: number; at: number }
export interface RallyOutcome { won: boolean; rep: BattleReport; members: number; names: string[]; at: number }
export interface RealRally {
  id: string; leaderId: string; leaderName: string;
  monsterId: string; lv?: number; level: number; name: string;
  startAt: number; launchAt: number;
  members: RallyMember[];
  outcome?: RallyOutcome;
}
export interface RallyBoard { rallies: RealRally[] }
export const emptyRallyBoard = (): RallyBoard => ({ rallies: [] });
/** A rally as a member's screen shows it. */
export interface RallyView { id: string; leader: string; monsterId: string; name: string; level: number; startAt: number; launchAt: number; members: { name: string; power: number; you: boolean }[]; joined: boolean; outcome?: { won: boolean; members: number } }

/** How long a joined march waits at the target for the server's outcome before fighting on its own. */
export const RALLY_WAIT_MS = 30 * 60_000;
/** Rallies stay on the board this long after launch (for the history), then go. */
const KEEP_MS = 2 * 60 * 60_000;
export const MAX_RALLY_MEMBERS = 15;

const sumSquads = (list: Squad[]): Squad => { const out = {} as Squad; for (const c of TROOP_CLASSES) out[c] = list.reduce((a, q) => a + (q[c] ?? 0), 0); return out; };
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** The leader's rallies (real, not yet on the board) from their save: post them; drop ones called off before launch. */
export function syncLeader(board: RallyBoard, s: GameState, userId: string, name: string, now: number): { changed: boolean; added: RealRally[] } {
  const before = board.rallies.length, added: RealRally[] = [];
  for (const m of s.marches) {
    const r = m.rally;
    if (!r?.you || !r.realId || board.rallies.some((x) => x.id === r.realId)) continue;
    if (m.target.type !== 'monster' || now >= r.launchAt) continue;
    const b = leveledMonster(m.target.id, m.lv);
    const rally: RealRally = { id: r.realId, leaderId: userId, leaderName: name, monsterId: m.target.id, lv: m.lv, level: b?.level ?? 1, name: m.targetName ?? b?.name ?? 'Trench Kraken', startAt: r.startAt, launchAt: r.launchAt,
      members: [{ userId, name, marchId: m.id, squad: { ...m.squad }, heroIds: m.heroIds ?? [], power: fleetPower(s, m.squad, m.heroIds ?? []), at: r.startAt }] };
    board.rallies.push(rally); added.push(rally);
  }
  // Called off before launch: the leader's march is gone.
  const cancelled = board.rallies.filter((x) => x.leaderId === userId && !x.outcome && now < x.launchAt && !s.marches.some((m) => m.rally?.realId === x.id));
  board.rallies = board.rallies.filter((x) => !cancelled.includes(x) && (!x.outcome || now - x.launchAt < KEEP_MS)).slice(-40);
  return { changed: added.length > 0 || cancelled.length > 0 || board.rallies.length !== before, added };
}
export function viewFor(r: RealRally, me: string): RallyView {
  return { id: r.id, leader: r.leaderName, monsterId: r.monsterId, name: r.name, level: r.level, startAt: r.startAt, launchAt: r.launchAt,
    members: r.members.map((m) => ({ name: m.name, power: m.power, you: m.userId === me })), joined: r.members.some((m) => m.userId === me),
    ...(r.outcome ? { outcome: { won: r.outcome.won, members: r.outcome.members } } : {}) };
}
/** Rallies still mustering. */
export const mustering = (board: RallyBoard, now: number) => board.rallies.filter((r) => !r.outcome && now < r.launchAt);

/** A member joins a real rally with their own fleet: the march waits at the dock until launch, then sails. */
export function joinReal(s: GameState, r: RealRally, squad: Squad, heroIds: string[]): ActionResult & { marchId?: string } {
  if (!s.pact?.id) return { ok: false, reason: 'Join a Covenant first' };
  if (s.now >= r.launchAt) return { ok: false, reason: 'That rally has already launched' };
  if (s.marches.some((m) => m.rally?.realId === r.id)) return { ok: false, reason: 'You already joined this rally' };
  if (r.members.length >= MAX_RALLY_MEMBERS) return { ok: false, reason: 'That rally is full' };
  if ((squad.rally ?? 0) < 1) return { ok: false, reason: 'Joining a rally needs at least 1 Goliath' };
  const chk = checkFleet(s, squad, heroIds, 'rally');
  if (!chk.ok) return chk;
  const travel = marchTravel(s, 60 + r.level * 5, squad, heroIds);
  const m = takeFleet(s, { type: 'monster', id: r.monsterId }, squad, heroIds, { departAt: r.launchAt, arriveAt: r.launchAt + travel * 1000, returnAt: r.launchAt + travel * 2000 });
  m.targetName = r.name; if (r.lv) m.lv = r.lv;
  m.rally = { leader: r.leaderName, you: false, startAt: r.startAt, launchAt: r.launchAt, joiners: [], realId: r.id };
  log(s, `Joined ${r.leaderName}'s rally on ${r.name}. Launch in ${Math.ceil((r.launchAt - s.now) / 1000)}s.`);
  return { ok: true, marchId: m.id };
}
export function memberOf(s: GameState, userId: string, name: string, marchId: string): RallyMember | null {
  const m = s.marches.find((x) => x.id === marchId); if (!m) return null;
  return { userId, name, marchId, squad: { ...m.squad }, heroIds: m.heroIds ?? [], power: fleetPower(s, m.squad, m.heroIds ?? []), at: s.now };
}

/** The battle, fought once: every contingent combined against the Kraken, the leader's heroes leading. */
export function fight(r: RealRally, leaderMods: ArmyModifiers, now: number): RallyOutcome {
  const b = leveledMonster(r.monsterId, r.lv) ?? SEA_MONSTERS.find((x) => x.id === r.monsterId)!;
  const army = sumSquads(r.members.map((m) => m.squad));
  const rep = simulateBattle({ rngSeed: hash(r.id) || 1 }, army, { ...leaderMods, sub: 'rally' }, b.enemy, { tier: b.tier, attackPct: 0, defensePct: 0, hpPct: b.storm?.selfHpPct ?? 0, fortified: true });
  return { won: rep.winner === 'attacker', rep, members: r.members.length, names: r.members.map((m) => m.name), at: now };
}
/** A participant's save takes the shared outcome; their march resolves with it when it reaches the Kraken. */
export function applyOutcome(s: GameState, rallyId: string, o: RallyOutcome): boolean {
  const m = s.marches.find((x) => x.rally?.realId === rallyId);
  if (!m || m.rallyOutcome) return false;
  m.rallyOutcome = o; m.allies = o.members - 1;
  if (m.rally) m.rally.joiners = o.names.filter((n) => n !== s.commander).map((name) => ({ name, power: 0, at: m.rally!.startAt }));
  return true;
}
