/**
 * Wrath of the Kraken on the server (rules in src/core/wrath.ts). One board per Covenant in system-owned storage.
 * After each request: the save's flown sorties go onto the board (once each), the board is mirrored back onto the
 * save, the Covenant hears when the Kraken changes phase, enrages or falls, and a felled Kraken pays every member
 * who flew, by share, straight into their saves.
 */
import * as W from '../../src/core/wrath';
import type { GameState } from '../../src/core/state';
import { boardName, transact } from './game';
import { LIVE, groupOf, notifyCovenant, notifyUser } from './live';

const COLLECTION = 'covwrath', SYSTEM_USER = '00000000-0000-0000-0000-000000000000';

function read(nk: nkruntime.Nakama, g: string): { board: W.WrathBoard | null; version: string } {
  const [o] = nk.storageRead([{ collection: COLLECTION, key: g, userId: SYSTEM_USER }]);
  return { board: (o?.value as unknown as W.WrathBoard) ?? null, version: o?.version ?? '*' };
}
function write(nk: nkruntime.Nakama, g: string, b: W.WrathBoard, version: string) {
  nk.storageWrite([{ collection: COLLECTION, key: g, userId: SYSTEM_USER, value: b as unknown as Record<string, unknown>, version, permissionRead: 0, permissionWrite: 0 }]);
}
const memberCount = (nk: nkruntime.Nakama, g: string) => { try { return (nk.groupUsersList(g, 100).groupUsers ?? []).filter((u) => u.state <= 2).length; } catch { return 5; } };

export function syncWrath(nk: nkruntime.Nakama, ctx: nkruntime.Context, now: () => number, state: GameState, logger?: nkruntime.Logger): GameState {
  const me = ctx.userId;
  if (!me || !state.pact?.id) return state;
  const g = groupOf(nk, me); if (!g) return state;
  const t = now(), win = W.wrathWindow(t), save = state.wrath;
  const pending = save?.out ?? [];
  let board: W.WrathBoard | null = null, notes: { kind: string; text: string }[] = [], defeatedNow = false;
  for (let attempt = 0; attempt < 4; attempt++) {
    const cur = read(nk, g);
    let b = cur.board, changed = false;
    notes = []; defeatedNow = false;
    // A new weekend: a fresh Kraken (last weekend goes into the history).
    if (win.live && (!b || b.week !== win.week)) {
      const hist = b ? [{ week: b.week, won: !!b.defeatedAt, members: Object.keys(b.contrib).length, top: W.standings(b)[0]?.name ?? '—' }, ...b.history].slice(0, 6) : [];
      b = W.newBoard(win.week, Math.max(memberCount(nk, g), b ? Object.keys(b.contrib).length : 0), hist); changed = true;
    }
    if (!b) return state;
    const phase0 = W.phaseOf(b), enraged0 = b.enraged;
    for (const o of pending) {
      if (!o.id.startsWith(`${b.week}:`)) continue; // a sortie from an earlier weekend: nothing to strike
      const r = W.applySortie(b, me, boardName(state, me), o, t);
      if (r) { changed = true; if (r.defeated) defeatedNow = true; }
    }
    if (W.phaseOf(b) !== phase0 && !b.defeatedAt) notes.push({ kind: 'phase', text: `🐙 The Kraken is wounded: phase ${W.phaseOf(b)} — its attacks change` });
    if (b.enraged && !enraged0) notes.push({ kind: 'enrage', text: '🔥 The Kraken is ENRAGED: wardens, calm its Wrath!' });
    if (!b.enraged && enraged0) notes.push({ kind: 'calm', text: '🌊 The wardens calmed the Kraken' });
    if (defeatedNow) notes.push({ kind: 'felled', text: '🏆 The Kraken has fallen! Rewards are on their way to everyone who flew' });
    if (!changed) { board = b; break; }
    try { write(nk, g, b, cur.version); board = b; break; }
    catch (e) { if (attempt === 3) { logger?.warn('wrath board write failed: %v', String(e)); return state; } }
  }
  if (!board) return state;
  for (const n of notes) notifyCovenant(nk, g, '', LIVE.COV_EVENT, 'wrath', { kind: 'wrath', sub: n.kind, text: n.text }, n.kind === 'felled' || n.kind === 'enrage' ? { cat: 'events', title: 'Wrath of the Kraken', body: n.text } : undefined, logger);
  // A felled Kraken pays everyone who flew, once.
  if (board.defeatedAt && !board.paid) payout(nk, ctx, now, g, logger);
  // Mirror the board onto this save, and clear what went onto it.
  const st = W.standings(board), mineAt = st.findIndex((x) => x.userId === me);
  const view: NonNullable<W.WrathSave['view']> = { week: board.week, hp: board.hp, hpMax: board.hpMax, wrath: board.wrath, enraged: board.enraged, phase: W.phaseOf(board), top: st.slice(0, 5).map((x) => ({ name: x.name, share: x.share })), mine: mineAt >= 0 ? st[mineAt].share : 0, rank: mineAt + 1, defeated: !!board.defeatedAt, history: board.history };
  if (!pending.length && JSON.stringify(save?.view ?? null) === JSON.stringify(view)) return state;
  const sent = new Set(pending.map((o) => o.id));
  return transact(nk, ctx, now, (s) => { const w = W.wrathSave(s); w.out = w.out.filter((o) => !sent.has(o.id)); w.view = view; }, logger).state;
}

function payout(nk: nkruntime.Nakama, ctx: nkruntime.Context, now: () => number, g: string, logger?: nkruntime.Logger) {
  // Claim the payout on the board first, so it runs exactly once.
  let claimed: W.WrathBoard | null = null;
  for (let attempt = 0; attempt < 4 && !claimed; attempt++) {
    const cur = read(nk, g); if (!cur.board || cur.board.paid || !cur.board.defeatedAt) return;
    const b = { ...cur.board, paid: true };
    try { write(nk, g, b, cur.version); claimed = b; } catch { /* retry */ }
  }
  if (!claimed) return;
  W.standings(claimed).forEach((x, i) => {
    try {
      transact(nk, { ...ctx, userId: x.userId, username: x.name }, now, (s) => { W.payWrath(s, claimed!.week, i + 1); }, logger);
      notifyUser(nk, x.userId, LIVE.COV_EVENT, 'wrathpaid', { kind: 'wrathpaid', text: `🏆 Kraken felled · you were #${i + 1} (${W.REWARD_TIERS[W.tierFor(i + 1)].label})` }, undefined, logger);
    } catch (e) { logger?.warn('wrath payout skipped user=%s: %s', x.userId, String(e)); }
  });
}
