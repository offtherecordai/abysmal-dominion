/**
 * Real Covenant Doctrines. One shared table per Covenant in system-owned storage. A member's donation runs in their
 * save (resources, charge, Honor) and leaves the Doctrine XP in the save's outbox (`pactDonated`); after the request
 * the server adds it to the Covenant's table (once: applied ids are remembered) and mirrors the table back onto the
 * save (`pactDoctrines`), which is what the buffs read. Every member's save is mirrored on their next load or action.
 */
import { addXpTo } from '../../src/core/covenant';
import { DOCTRINE_BY_ID, type DoctrineId } from '../../src/data/covenant';
import type { GameState } from '../../src/core/state';
import { transact } from './game';
import { LIVE, groupOf, notifyCovenant } from './live';

const COLLECTION = 'covdoctrine', SYSTEM_USER = '00000000-0000-0000-0000-000000000000';
type Table = Partial<Record<DoctrineId, { level: number; xp: number }>>;
interface Board { doctrines: Table; applied: string[] }

function read(nk: nkruntime.Nakama, groupId: string): { board: Board; version: string } {
  const [o] = nk.storageRead([{ collection: COLLECTION, key: groupId, userId: SYSTEM_USER }]);
  const v = o?.value as Partial<Board> | undefined;
  return { board: { doctrines: (v?.doctrines && typeof v.doctrines === 'object' ? v.doctrines : {}) as Table, applied: Array.isArray(v?.applied) ? v!.applied as string[] : [] }, version: o?.version ?? '*' };
}
export const sharedDoctrines = (nk: nkruntime.Nakama, groupId: string): Table => read(nk, groupId).board.doctrines;

const same = (a: Table | undefined, b: Table) => JSON.stringify(a ?? {}) === JSON.stringify(b);

/**
 * After a request: add the save's pending donations to the Covenant's Doctrines and mirror the shared table onto the
 * save. Returns the save as it now stands (the same object when nothing changed).
 */
export function syncDoctrines(nk: nkruntime.Nakama, ctx: nkruntime.Context, now: () => number, state: GameState, logger?: nkruntime.Logger): GameState {
  const me = ctx.userId; if (!me) return state;
  const g = state.pact?.id ? groupOf(nk, me) : null;
  if (!g) return state;
  const pending = state.pactDonated ?? [];
  let table = read(nk, g).board.doctrines;
  const ups: { id: DoctrineId; level: number }[] = [];
  if (pending.length) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const { board, version } = read(nk, g);
      ups.length = 0;
      for (const d of pending) {
        if (board.applied.includes(d.id) || !DOCTRINE_BY_ID[d.doctrine] || !(d.xp > 0) || d.xp > 10_000) continue;
        if (addXpTo(board.doctrines, d.doctrine, d.xp)) ups.push({ id: d.doctrine, level: board.doctrines[d.doctrine]!.level });
        board.applied.push(d.id);
      }
      board.applied = board.applied.slice(-300);
      try { nk.storageWrite([{ collection: COLLECTION, key: g, userId: SYSTEM_USER, value: board as unknown as Record<string, unknown>, version, permissionRead: 0, permissionWrite: 0 }]); table = board.doctrines; break; }
      catch (e) { if (attempt === 3) { logger?.warn('doctrine board write failed: %v', String(e)); return state; } }
    }
  }
  if (!pending.length && same(state.pactDoctrines, table)) return state;
  const done = new Set(pending.map((d) => d.id));
  const { state: next } = transact(nk, ctx, now, (s) => {
    s.pactDonated = (s.pactDonated ?? []).filter((d) => !done.has(d.id));
    if (!s.pactDonated.length) delete s.pactDonated;
    s.pactDoctrines = JSON.parse(JSON.stringify(table)) as Table;
  }, logger);
  for (const u of ups) notifyCovenant(nk, g, '', LIVE.COV_EVENT, 'doctrine', { kind: 'doctrine', text: `Covenant Doctrine upgraded: ${DOCTRINE_BY_ID[u.id].name} Lv ${u.level}` }, undefined, logger);
  return next;
}
