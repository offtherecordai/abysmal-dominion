/**
 * The real Battle Of The Abyss on the game server: one board per battle (storage `citadelwar`, key `cycle:<n>`),
 * shared by every commander on the server. Server Covenant members' fleets and tower assaults wait in their save's
 * outbox (`citOut`) and are fought here against the board's real garrison (core/citadelreal.ts); what is left sails
 * home into their port. When the battle ends every member of a Covenant that held the Citadel is paid by its rank
 * once, and the winning Covenant's leader is crowned Lord Abyss on every commander's save. Lord Abyss's daily decree
 * is kept on the board and reaches everyone. No simulated Covenant takes part.
 */
import { assaultCit, advanceCit, citRanking, newCitBoard, stormTower, type CitBoard, type CitName } from '../../src/core/citadelreal';
import { BATTLE_DURATION, BATTLE_NAME, BATTLE_OFFSET, CITADEL_NAME, LORD_TITLE, RANK_REWARDS, RELAY_NAMES, SPOILS_PER_REIGN, battleWindow, citadelOf, citadelTile } from '../../src/core/citadel';
import { DECREES, type Decree } from '../../src/core/reign';
import { prevSlot } from '../../src/core/calendar';
import { applyGrants } from '../../src/core/grants';
import { log, dayIndex, type GameState } from '../../src/core/state';
import { TROOP_CLASSES } from '../../src/data/troops';
import { boardName, loadState, transact } from './game';
import { LIVE, groupOf, notifyCovenant } from './live';

const COLLECTION = 'citadelwar', SYSTEM_USER = '00000000-0000-0000-0000-000000000000';
function read(nk: nkruntime.Nakama, cycle: number): { board: CitBoard | null; version: string } {
  const [o] = nk.storageRead([{ collection: COLLECTION, key: `cycle:${cycle}`, userId: SYSTEM_USER }]);
  return { board: (o?.value as unknown as CitBoard) ?? null, version: o?.version ?? '*' };
}
/** The battle to show: the one running, or else the most recent one. */
function cycleAt(state: GameState, t: number): { cycle: number; startAt: number; endAt: number; active: boolean } | null {
  const w = battleWindow({ ...state, now: t } as GameState);
  if (w.active) return { cycle: w.cycle, startAt: w.startAt, endAt: w.endAt, active: true };
  const sl = prevSlot(t - BATTLE_OFFSET, 'citadel');
  return sl ? { cycle: sl.weekIdx, startAt: sl.startAt + BATTLE_OFFSET, endAt: sl.startAt + BATTLE_OFFSET + BATTLE_DURATION, active: false } : null;
}
function nameOf(nk: nkruntime.Nakama, g: string, t: number): CitName {
  const grp = nk.groupsGetId([g])[0];
  const lead = (nk.groupUsersList(g, 100).groupUsers ?? []).find((u) => u.state === 0)?.user.userId ?? '';
  const ls = lead ? loadState(nk, lead, t, true)?.state : null;
  return { tag: String(grp?.metadata?.tag ?? '').slice(0, 4), name: grp?.name ?? 'Covenant', leader: ls ? boardName(ls, lead) : 'Warlord', leaderId: lead };
}

export function syncCitadelReal(nk: nkruntime.Nakama, ctx: nkruntime.Context, now: () => number, state: GameState, logger?: nkruntime.Logger): GameState {
  const me = ctx.userId; if (!me || !citadelTile(state)) return state;
  const t = now(), at = cycleAt(state, t);
  if (!at) return state;
  const g = state.pact?.id ? groupOf(nk, me) : null;
  const pending = g ? state.citOut ?? [] : [];
  const notes: string[] = [];
  const back = { ironclad: 0, rifleman: 0, sapper: 0, rally: 0 };
  let board = read(nk, at.cycle).board;
  if (pending.length) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const r = read(nk, at.cycle);
      let b = r.board;
      notes.length = 0; for (const c of TROOP_CLASSES) back[c] = 0;
      if (!b && at.active) b = newCitBoard(at.cycle, at.startAt, at.endAt);
      if (!b) break;
      advanceCit(b, t);
      for (const op of pending.slice(0, 20)) {
        if (op.kind === 'decree') continue;
        const sent = { ironclad: 0, rifleman: 0, sapper: 0, rally: 0, ...(op.squad ?? {}) };
        if (!b.names[g!]) b.names[g!] = nameOf(nk, g!, t);
        const res = op.kind === 'assault' ? assaultCit(b, g!, sent, op.mods ?? { tier: 1, attackPct: 0, defensePct: 0, hpPct: 0 }, t) : stormTower(b, g!, op.i ?? -1, sent, op.mods ?? { tier: 1, attackPct: 0, defensePct: 0, hpPct: 0 }, t);
        const ret = res ? res.returned : sent;
        for (const c of TROOP_CLASSES) back[c] += ret[c] ?? 0;
        const where = op.kind === 'assault' ? CITADEL_NAME : RELAY_NAMES[op.i ?? 0] ?? 'the tower';
        notes.push(!res ? `The ${BATTLE_NAME} was over when your fleet reached ${where}: it returns to port.`
          : res.reinforced ? (op.kind === 'assault' ? `Half your fleet joined your Covenant's defenders at ${CITADEL_NAME}; the rest is back in port.` : `Your Covenant already holds the ${where}: your fleet is back in port.`)
          : res.took ? `Your fleet took ${where}! ${res.lost.toLocaleString('en-US')} subs lost.${op.kind === 'assault' ? ' Half of what is left holds it.' : ''}`
          : `The assault on ${where} was thrown back (${res.enemy.toLocaleString('en-US')} defenders): ${res.lost.toLocaleString('en-US')} subs lost.`);
      }
      try { nk.storageWrite([{ collection: COLLECTION, key: `cycle:${at.cycle}`, userId: SYSTEM_USER, value: b as unknown as Record<string, unknown>, version: r.version, permissionRead: 0, permissionWrite: 0 }]); board = b; break; }
      catch (e) { if (attempt === 3) { logger?.warn('citadel board write failed: %v', String(e)); return state; } }
    }
  }
  // Lord Abyss's decree, and the end of the battle: run the board's clock (pays and crowns on a finished battle).
  const decree = g ? pending.find((o) => o.kind === 'decree') : undefined;
  let pay: { rank: number; held: number; of: number } | null = null;
  if (board && (decree || (!board.over && t >= board.endAt) || (board.over && !board.paid.includes(me)))) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const r = read(nk, at.cycle); const b = r.board; if (!b) break;
      advanceCit(b, t); pay = null;
      const ranked = citRanking(b), winner = ranked[0]?.[0];
      if (decree && winner && b.names[winner]?.leaderId === me && DECREES[decree.decree as Decree]) b.decree = { day: dayIndex(t), kind: decree.decree! };
      if (b.over && !b.paid.includes(me)) {
        const rank = g ? ranked.findIndex(([x]) => x === g) : -1;
        if (rank >= 0) pay = { rank: rank + 1, held: ranked[rank][1], of: ranked.length };
        b.paid.push(me); if (b.paid.length > 2000) b.paid = b.paid.slice(-2000);
      }
      try { nk.storageWrite([{ collection: COLLECTION, key: `cycle:${at.cycle}`, userId: SYSTEM_USER, value: b as unknown as Record<string, unknown>, version: r.version, permissionRead: 0, permissionWrite: 0 }]); board = b; break; }
      catch (e) { if (attempt === 3) { logger?.warn('citadel board write failed: %v', String(e)); pay = null; } }
    }
  }
  // The mirror: what this commander's save should show.
  const map = (id: string | null) => (id && id === g ? 'player' : id);
  const c0 = state.citadel;
  // Before anyone has fought, an open battle is still shown: the Citadel and its towers held by their wardens.
  const view = board ?? (at.active ? newCitBoard(at.cycle, at.startAt, at.endAt) : null);
  const want = mirror(view, g, me, t, map);
  const same = !!c0?.real && JSON.stringify({ l: c0.live ?? null, n: c0.names ?? {}, r: c0.reign ?? null, d: c0.decree ?? null }) === JSON.stringify({ l: want.live, n: want.names, r: want.reign ?? c0.reign ?? null, d: want.decree ?? c0.decree ?? null });
  if (!pending.length && !pay && same) return state;
  const done = new Set(pending.map((o) => o.id));
  const { state: next } = transact(nk, ctx, now, (s) => {
    s.citOut = (s.citOut ?? []).filter((o) => !done.has(o.id)); if (!s.citOut.length) delete s.citOut;
    for (const k of TROOP_CLASSES) s.troops[k] = (s.troops[k] ?? 0) + back[k];
    for (const n of notes) log(s, n);
    const c = citadelOf(s);
    // Switching to the real battle: a reign or decree from the simulation is not carried over.
    if (!c.real) { c.reign = null; c.decree = undefined; c.titles = undefined; c.spoils = undefined; }
    c.real = true; c.live = want.live; c.names = want.names;
    const tile = citadelTile(s);
    if (tile) { tile.owner = (want.live?.holder ?? (board?.over ? map(citRanking(board)[0]?.[0] ?? null) : null)) ?? 'neutral'; if (board) { tile.garrison = { ...board.garrison }; tile.garrisonTier = board.holder ? 4 : 5; } }
    if (want.decree) c.decree = want.decree;
    if (want.reign && (!c.reign || c.reign.cycle !== want.reign.cycle)) {
      c.reign = want.reign; c.cycle = want.reign.cycle; c.tributeDay = -1;
      c.history = [{ cycle: want.reign.cycle, tag: want.reign.tag, name: want.reign.name, lord: want.reign.lord }, ...(c.history ?? [])].slice(0, 12);
      c.titles = { cycle: want.reign.cycle, holders: {} }; c.spoils = { cycle: want.reign.cycle, left: want.reign.you ? SPOILS_PER_REIGN : 0, mine: 0 };
      log(s, `♛ The ${BATTLE_NAME} is over. [${want.reign.tag}] ${want.reign.name} held ${CITADEL_NAME} longest: ${want.reign.lord} is crowned ${LORD_TITLE}.`);
    }
    if (pay) {
      c.last = { cycle: board!.cycle, rank: pay.rank, held: pay.held, of: pay.of };
      applyGrants(s, RANK_REWARDS[Math.min(pay.rank - 1, RANK_REWARDS.length - 1)]);
      log(s, pay.rank === 1 ? 'Your Covenant rules the trench. Citadel perks and the daily tribute are yours until the next battle.' : `Your Covenant placed #${pay.rank} in the ${BATTLE_NAME}: rewards delivered.`);
    }
    if (board && !board.over && board.cycle > c.cycle) c.cycle = board.cycle - 1;
  }, logger);
  if (g && notes.some((n) => n.includes(' took '))) notifyCovenant(nk, g, me, LIVE.COV_EVENT, 'citadel', { kind: 'citadel', text: `${boardName(state, me)}: ${notes.find((n) => n.includes(' took '))}` }, undefined, logger);
  return next;
}

function mirror(b: CitBoard | null, g: string | null, me: string, t: number, map: (id: string | null) => string | null) {
  if (!b) return { live: null, names: {} as Record<string, { tag: string; name: string; leader: string }>, reign: null, decree: undefined };
  const names: Record<string, { tag: string; name: string; leader: string }> = {};
  for (const [id, n] of Object.entries(b.names)) names[map(id)!] = { tag: n.tag, name: n.name, leader: n.leader };
  const keyed = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [map(k)!, v]));
  const live = b.over ? null : { holder: map(b.holder), held: keyed(b.held), simAt: b.simAt, step: 0, startAt: b.startAt, endAt: b.endAt, towers: b.towers.map(map), clean: keyed(b.clean) };
  const winner = b.over ? citRanking(b)[0]?.[0] : undefined, n = winner ? b.names[winner] : undefined;
  const reign = winner && n ? { cycle: b.cycle, covenant: map(winner)!, tag: n.tag, name: n.name, lord: n.leader, you: winner === g && n.leaderId === me, crownedAt: b.endAt, held: b.held[winner] ?? 0 } : null;
  return { live, names, reign, decree: b.decree && b.decree.day === dayIndex(t) ? { day: b.decree.day, kind: b.decree.kind as Decree } : undefined };
}
