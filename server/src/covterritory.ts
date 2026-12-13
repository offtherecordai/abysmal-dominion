/**
 * Real Covenant territory: one shared board per Covenant in system-owned storage (structures, reserves, Tactical
 * Pins). A member's command runs in their own save against its mirror of the board and leaves the change in the
 * save's outbox (`territory.out`); after the request the server applies each change to the board (once: applied ids
 * are remembered), checking the rules again against the board as it stands now (officer tier, reserves, spacing and
 * the Pylon chain), then mirrors the board back onto the save. A contribution the board can no longer take is
 * refunded to the member. Every member's save is mirrored on their next load or action.
 */
import { boardCheck } from '../../src/core/territory';
import { CONTRIBUTIONS_PER_DAY, PIN_KINDS, PIN_MAX, PYLON_OVERLAP, RESERVE_CAP, STRUCTURE_COST, STRUCTURE_RADIUS, type PinKind } from '../../src/data/territory';
import * as O from '../../src/core/covorder';
import type { TerrOp, TerrStructure, TacticalPin } from '../../src/core/fresh';
import type { GameState } from '../../src/core/state';
import { transact } from './game';
import { LIVE, groupOf, notifyCovenant } from './live';

const COLLECTION = 'covterritory', SYSTEM_USER = '00000000-0000-0000-0000-000000000000';
export interface Board { structures: TerrStructure[]; reserves: { orichalcum: number; isotope: number }; pins: TacticalPin[]; serial: number; applied: string[] }
const empty = (): Board => ({ structures: [], reserves: { orichalcum: 0, isotope: 0 }, pins: [], serial: 0, applied: [] });

function read(nk: nkruntime.Nakama, groupId: string): { board: Board; version: string } {
  const [o] = nk.storageRead([{ collection: COLLECTION, key: groupId, userId: SYSTEM_USER }]);
  const v = o?.value as Partial<Board> | undefined, b = empty();
  if (v) {
    if (Array.isArray(v.structures)) b.structures = v.structures as TerrStructure[];
    if (v.reserves && typeof v.reserves === 'object') b.reserves = { orichalcum: Number(v.reserves.orichalcum) || 0, isotope: Number(v.reserves.isotope) || 0 };
    if (Array.isArray(v.pins)) b.pins = v.pins as TacticalPin[];
    b.serial = Number(v.serial) || 0;
    if (Array.isArray(v.applied)) b.applied = v.applied as string[];
  }
  return { board: b, version: o?.version ?? '*' };
}
export const sharedTerritory = (nk: nkruntime.Nakama, groupId: string) => read(nk, groupId).board;

/** This member's tier in their Covenant right now: the group's superadmin is the Warlord. */
export function tierNow(nk: nkruntime.Nakama, me: string, groupId: string): number {
  const mine = (nk.userGroupsList(me, 10).userGroups ?? []).find((g) => g.group.id === groupId);
  if (!mine) return 0;
  const [o] = nk.storageRead([{ collection: 'covorder', key: groupId, userId: SYSTEM_USER }]);
  return O.tierOfMember(O.normalizeOrder(o?.value), me, mine.state === 0);
}

const dist = (a: { X: number; Y: number }, b: { X: number; Y: number }) => Math.hypot(a.X - b.X, a.Y - b.Y);
/** Pylons that still chain back to the Bastion (the same rule as core/territory.ts). */
function chained(list: TerrStructure[]): TerrStructure[] {
  const b = list.find((x) => x.kind === 'bastion');
  if (!b) return [];
  const keep = new Set([b]);
  for (let grew = true; grew;) { grew = false; for (const p of list) if (p.kind === 'pylon' && !keep.has(p) && [...keep].some((k) => dist(k, p) <= STRUCTURE_RADIUS[k.kind] + STRUCTURE_RADIUS.pylon - PYLON_OVERLAP)) { keep.add(p); grew = true; } }
  return list.filter((x) => keep.has(x));
}

/** Apply one change to the board; returns what to refund to the member (resources), or null. */
function apply(b: Board, op: TerrOp, tier: number, by: string, now: number): { refund?: { res: 'orichalcum' | 'isotope'; amount: number }; text?: string } | null {
  const officer = tier >= O.OFFICER_TIER;
  switch (op.op) {
    case 'build': {
      if (!officer || (op.kind !== 'bastion' && op.kind !== 'pylon')) return null;
      if (!boardCheck(b, op.kind, op.X, op.Y).ok) return null;
      const c = STRUCTURE_COST[op.kind];
      if (b.reserves.orichalcum < c.orichalcum || b.reserves.isotope < c.isotope) return null;
      b.reserves.orichalcum -= c.orichalcum; b.reserves.isotope -= c.isotope;
      b.structures.push({ id: `rs${b.serial++}`, kind: op.kind, X: op.X, Y: op.Y, builtAt: now, by });
      return { text: `${by} raised ${op.kind === 'bastion' ? 'the Abyssal Bastion' : 'a Sonar Pylon'} at (${op.X}, ${op.Y}).` };
    }
    case 'dismantle': {
      if (!officer) return null;
      const st = b.structures.find((x) => x.id === op.sid);
      if (!st || (st.kind === 'bastion' && b.structures.length > 1)) return null;
      b.structures = b.structures.filter((x) => x !== st);
      if (st.kind === 'pylon') b.structures = chained(b.structures);
      const c = STRUCTURE_COST[st.kind];
      b.reserves.orichalcum = Math.min(RESERVE_CAP.orichalcum, b.reserves.orichalcum + Math.floor(c.orichalcum / 2));
      b.reserves.isotope = Math.min(RESERVE_CAP.isotope, b.reserves.isotope + Math.floor(c.isotope / 2));
      return {};
    }
    case 'contribute': {
      if ((op.res !== 'orichalcum' && op.res !== 'isotope') || !(op.amount > 0) || op.amount > 100_000) return null;
      if (b.reserves[op.res] + op.amount > RESERVE_CAP[op.res]) return { refund: { res: op.res, amount: op.amount } };
      b.reserves[op.res] += op.amount;
      return {};
    }
    case 'pin': {
      if (!officer || !PIN_KINDS.includes(op.kind as PinKind) || b.pins.length >= PIN_MAX) return null;
      b.pins.push({ id: `rp${b.serial++}`, kind: op.kind as PinKind, X: op.X | 0, Y: op.Y | 0, label: String(op.label ?? '').replace(/[<>]/g, '').slice(0, 24), by, at: now });
      return {};
    }
    case 'unpin': {
      if (!officer) return null;
      b.pins = b.pins.filter((p) => p.id !== op.pid);
      return {};
    }
  }
  return null;
}

const mirrorOf = (b: Board) => JSON.stringify({ s: b.structures, r: b.reserves, p: b.pins });
const saveMirror = (s: GameState) => JSON.stringify({ s: s.territory?.structures ?? [], r: s.territory?.reserves ?? {}, p: s.territory?.pins ?? [] });

/**
 * After a request: apply the save's pending territory changes to the Covenant's board and mirror the board onto the
 * save (and the member's tier, which the officer-only commands read). Returns the save as it now stands.
 */
export function syncTerritoryReal(nk: nkruntime.Nakama, ctx: nkruntime.Context, now: () => number, state: GameState, logger?: nkruntime.Logger): GameState {
  const me = ctx.userId; if (!me) return state;
  const g = state.pact?.id ? groupOf(nk, me) : null;
  if (!g || !state.territory?.real || state.territory.covId !== `pact:${g}`) return state;
  const tier = tierNow(nk, me, g), by = state.commander || 'A member';
  const pending = state.territory.out ?? [];
  let board = read(nk, g).board;
  const refunds: { res: 'orichalcum' | 'isotope'; amount: number }[] = [], news: string[] = [];
  if (pending.length) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const { board: b, version } = read(nk, g);
      refunds.length = 0; news.length = 0;
      for (const op of pending.slice(0, 40)) {
        if (b.applied.includes(op.id)) continue;
        const r = apply(b, op, tier, by, now());
        if (r?.refund) refunds.push(r.refund);
        if (r?.text) news.push(r.text);
        // A contribution the board refused is refunded once; a refused officer action simply does not happen.
        if (!r && op.op === 'contribute') refunds.push({ res: op.res, amount: op.amount });
        b.applied.push(op.id);
      }
      b.applied = b.applied.slice(-400);
      try { nk.storageWrite([{ collection: COLLECTION, key: g, userId: SYSTEM_USER, value: b as unknown as Record<string, unknown>, version, permissionRead: 0, permissionWrite: 0 }]); board = b; break; }
      catch (e) { if (attempt === 3) { logger?.warn('territory board write failed: %v', String(e)); return state; } }
    }
  }
  if (!pending.length && saveMirror(state) === mirrorOf(board) && state.covTierReal === tier) return state;
  const done = new Set(pending.map((o) => o.id));
  const { state: next } = transact(nk, ctx, now, (s) => {
    const t = s.territory;
    if (!t || !t.real) return;
    t.out = (t.out ?? []).filter((o) => !done.has(o.id));
    if (!t.out.length) delete t.out;
    t.structures = JSON.parse(JSON.stringify(board.structures)); t.reserves = { ...board.reserves }; t.pins = JSON.parse(JSON.stringify(board.pins));
    for (const r of refunds) { s.resources[r.res] += r.amount; if (t.contrib.count > 0 && t.contrib.count <= CONTRIBUTIONS_PER_DAY) t.contrib.count--; }
    s.covTierReal = tier;
  }, logger);
  for (const text of news) notifyCovenant(nk, g, me, LIVE.COV_EVENT, 'territory', { kind: 'territory', text }, undefined, logger);
  return next;
}
