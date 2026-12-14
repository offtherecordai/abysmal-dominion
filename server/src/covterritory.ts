/**
 * Real Covenant territory: one shared board per Covenant in system-owned storage (structures, reserves, Tactical
 * Pins). A member's command runs in their own save against its mirror of the board and leaves the change in the
 * save's outbox (`territory.out`); after the request the server applies each change to the board (once: applied ids
 * are remembered), checking the rules again against the board as it stands now (officer tier, reserves, spacing and
 * the Pylon chain), then mirrors the board back onto the save. A contribution the board can no longer take is
 * refunded to the member. Every member's save is mirrored on their next load or action.
 */
import { boardCheck, huntPayout, krakenStart } from '../../src/core/territory';
import { REPAIR_ALLOY, RIVAL_BURN_MS } from '../../src/core/beacons';
import { applyGrants } from '../../src/core/grants';
import { log } from '../../src/core/state';
import { CONTRIBUTIONS_PER_DAY, LURE, PIN_KINDS, PIN_MAX, PYLON_OVERLAP, RESERVE_CAP, STRUCTURE_COST, STRUCTURE_RADIUS, type PinKind } from '../../src/data/territory';
import * as O from '../../src/core/covorder';
import type { TerrOp, TerrStructure, TacticalPin } from '../../src/core/fresh';
import type { GameState } from '../../src/core/state';
import { transact } from './game';
import { LIVE, groupOf, notifyCovenant } from './live';

const COLLECTION = 'covterritory', SYSTEM_USER = '00000000-0000-0000-0000-000000000000';
/** A Hunt on the shared board: who struck it (by user id) and who has been paid since it ended. */
export interface BoardHunt { startAt: number; endAt: number; maxHp: number; hp: number; over: boolean; auto: boolean; hits: Record<string, number>; paid: string[] }
export interface Board { structures: TerrStructure[]; reserves: { orichalcum: number; isotope: number }; pins: TacticalPin[]; serial: number; applied: string[]; lure: { charge: number; hunt: BoardHunt | null }; scorched: Record<string, number> }
const empty = (): Board => ({ structures: [], reserves: { orichalcum: 0, isotope: 0 }, pins: [], serial: 0, applied: [], lure: { charge: 0, hunt: null }, scorched: {} });

function read(nk: nkruntime.Nakama, groupId: string): { board: Board; version: string } {
  const [o] = nk.storageRead([{ collection: COLLECTION, key: groupId, userId: SYSTEM_USER }]);
  const v = o?.value as Partial<Board> | undefined, b = empty();
  if (v) {
    if (Array.isArray(v.structures)) b.structures = v.structures as TerrStructure[];
    if (v.reserves && typeof v.reserves === 'object') b.reserves = { orichalcum: Number(v.reserves.orichalcum) || 0, isotope: Number(v.reserves.isotope) || 0 };
    if (Array.isArray(v.pins)) b.pins = v.pins as TacticalPin[];
    b.serial = Number(v.serial) || 0;
    if (Array.isArray(v.applied)) b.applied = v.applied as string[];
    if (v.scorched && typeof v.scorched === 'object') b.scorched = v.scorched as Record<string, number>;
    if (v.lure && typeof v.lure === 'object') b.lure = { charge: Number(v.lure.charge) || 0, hunt: (v.lure.hunt as BoardHunt | null) ?? null };
  }
  return { board: b, version: o?.version ?? '*' };
}
export const sharedTerritory = (nk: nkruntime.Nakama, groupId: string) => read(nk, groupId).board;

/** This member's tier in their Covenant right now: the group's superadmin is the Warlord. */
export function tierNow(nk: nkruntime.Nakama, me: string, groupId: string): number {
  const mine = (nk.userGroupsList(me, 10).userGroups ?? []).find((g) => g.group.id === groupId);
  if (!mine) return 0;
  return O.tierOfMember(orderNow(nk, groupId), me, mine.state === 0);
}
export function orderNow(nk: nkruntime.Nakama, groupId: string): O.CovOrder {
  const [o] = nk.storageRead([{ collection: 'covorder', key: groupId, userId: SYSTEM_USER }]);
  return O.normalizeOrder(o?.value);
}
/** May a member of this tier take this leadership action in this Covenant? (The Warlord sets the tiers.) */
export const mayDo = (order: O.CovOrder, tier: number, id: O.PermId) => tier >= O.permTier(order, id);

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
const huntLive = (b: Board, now: number) => { const h = b.lure.hunt; return h && !h.over && now < h.endAt ? h : null; };
function apply(b: Board, op: TerrOp, tier: number, by: string, now: number, me = '', order: O.CovOrder = O.newOrder()): { refund?: { res: 'orichalcum' | 'isotope'; amount: number }; cores?: number; text?: string } | null {
  const can = (id: O.PermId) => mayDo(order, tier, id);
  switch (op.op) {
    case 'feed': {
      const n = Math.floor(op.n);
      if (!(n > 0) || n > LURE.coresPerDay) return null;
      if (!b.structures.some((x) => x.kind === 'lure') || huntLive(b, now) || b.lure.charge >= 100) return { cores: n };
      const take = Math.min(n, Math.ceil((100 - b.lure.charge) / LURE.perCore));
      b.lure.charge = Math.min(100, b.lure.charge + take * LURE.perCore);
      return take < n ? { cores: n - take } : {};
    }
    case 'hunt': {
      if (!can('hunt') || !b.structures.some((x) => x.kind === 'lure') || huntLive(b, now) || b.lure.charge < 100) return null;
      b.lure.charge = 0;
      b.lure.hunt = { startAt: now, endAt: now + LURE.huntMs, maxHp: 1000, hp: 1000, over: false, auto: false, hits: {}, paid: [] };
      return { text: `${by} called an Abyssal Hunt: the Behemoth has surfaced at the Leviathan Lure. 30 minutes!` };
    }
    case 'strike': {
      const h = huntLive(b, now);
      if (!h || h.startAt !== op.hunt || !(op.dmg > 0) || op.dmg > 150) return null;
      h.hp = Math.max(0, h.hp - Math.round(op.dmg)); h.hits[me] = (h.hits[me] ?? 0) + 1;
      return {};
    }
    case 'build': {
      if (!can('build') || (op.kind !== 'bastion' && op.kind !== 'pylon' && op.kind !== 'lure')) return null;
      if (!boardCheck(b, op.kind, op.X, op.Y).ok) return null;
      const c = STRUCTURE_COST[op.kind];
      if (b.reserves.orichalcum < c.orichalcum || b.reserves.isotope < c.isotope) return null;
      b.reserves.orichalcum -= c.orichalcum; b.reserves.isotope -= c.isotope;
      b.structures.push({ id: `rs${b.serial++}`, kind: op.kind, X: op.X, Y: op.Y, builtAt: now, by });
      return { text: `${by} raised ${op.kind === 'bastion' ? 'the Abyssal Bastion' : op.kind === 'lure' ? 'the Leviathan Lure' : 'a Sonar Pylon'} at (${op.X}, ${op.Y}).` };
    }
    case 'dismantle': {
      if (!can('build')) return null;
      const st = b.structures.find((x) => x.id === op.sid);
      if (!st || (st.kind === 'bastion' && b.structures.length > 1)) return null;
      b.structures = b.structures.filter((x) => x !== st);
      if (st.kind === 'pylon') b.structures = chained(b.structures);
      if (st.kind === 'lure') b.lure.charge = 0;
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
      if (!can('pins') || !PIN_KINDS.includes(op.kind as PinKind) || b.pins.length >= PIN_MAX) return null;
      b.pins.push({ id: `rp${b.serial++}`, kind: op.kind as PinKind, X: op.X | 0, Y: op.Y | 0, label: String(op.label ?? '').replace(/[<>]/g, '').slice(0, 24), by, at: now });
      return {};
    }
    case 'repair': {
      if (!can('repair') || !(b.scorched[op.sid] > now) || b.reserves.orichalcum < REPAIR_ALLOY) return null;
      b.reserves.orichalcum -= REPAIR_ALLOY; delete b.scorched[op.sid];
      return {};
    }
    case 'unpin': {
      if (!can('pins')) return null;
      b.pins = b.pins.filter((p) => p.id !== op.pid);
      return {};
    }
  }
  return null;
}

/** The board's clock: the 48-hour Kraken surfaces at the Lure (or the Bastion) for 30 minutes; Hunts end. */
function tickBoard(b: Board, now: number): boolean {
  let changed = false;
  const site = b.structures.find((x) => x.kind === 'lure') ?? b.structures.find((x) => x.kind === 'bastion');
  const k = krakenStart(now), cur = b.lure.hunt;
  if (site && now >= k && now < k + LURE.huntMs && (!cur || (cur.over && cur.startAt < k))) { b.lure.hunt = { startAt: k, endAt: k + LURE.huntMs, maxHp: 1000, hp: 1000, over: false, auto: true, hits: {}, paid: [] }; changed = true; }
  const h = b.lure.hunt;
  if (h && !h.over && (h.hp <= 0 || now >= h.endAt)) { h.over = true; h.endAt = Math.min(h.endAt, now); changed = true; }
  return changed;
}
/** The save's view of the board's Hunt: its strikes are this member's own. */
const huntView = (h: BoardHunt | null, me: string, now: number) => (h ? { startAt: h.startAt, endAt: h.endAt, maxHp: h.maxHp, hp: h.hp, tickAt: now, strikes: h.hits[me] ?? 0, over: h.over || undefined, auto: h.auto || undefined, paid: h.paid.includes(me) ? { cov: 0, mine: 0 } : undefined } : null);
const mirrorOf = (b: Board, me: string) => JSON.stringify({ s: b.structures, r: b.reserves, p: b.pins, x: Object.keys(b.scorched).length, c: b.lure.charge, h: b.lure.hunt ? { ...huntView(b.lure.hunt, me, 0), tickAt: 0 } : null });
const saveMirror = (s: GameState) => { const t = s.territory; return JSON.stringify({ s: t?.structures ?? [], r: t?.reserves ?? {}, p: t?.pins ?? [], x: Object.keys(t?.scorched ?? {}).length, c: t?.lure.charge ?? 0, h: t?.lure.hunt ? { ...t.lure.hunt, tickAt: 0 } : null }); };

/**
 * After a request: apply the save's pending territory changes to the Covenant's board and mirror the board onto the
 * save (and the member's tier, which the officer-only commands read). Returns the save as it now stands.
 */
export function syncTerritoryReal(nk: nkruntime.Nakama, ctx: nkruntime.Context, now: () => number, state: GameState, logger?: nkruntime.Logger): GameState {
  const me = ctx.userId; if (!me) return state;
  const g = state.pact?.id ? groupOf(nk, me) : null;
  if (!g || !state.territory?.real || state.territory.covId !== `pact:${g}`) return state;
  const tier = tierNow(nk, me, g), order = orderNow(nk, g), by = state.commander || 'A member';
  const pending = state.territory.out ?? [];
  let board = read(nk, g).board;
  const refunds: { res: 'orichalcum' | 'isotope'; amount: number }[] = [], news: string[] = [];
  const burns = new Map<string, boolean>();
  let cores = 0, pay: { grants: ReturnType<typeof huntPayout>['grants']; text: string } | null = null;
  const peek = read(nk, g).board, t0 = now();
  const huntDue = (b: Board) => { const h = b.lure.hunt; return !!h && (h.over || h.hp <= 0 || t0 >= h.endAt) && !h.paid.includes(me); };
  if (pending.length || tickBoard(JSON.parse(JSON.stringify(peek)) as Board, t0) || huntDue(peek)) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const { board: b, version } = read(nk, g);
      refunds.length = 0; news.length = 0; cores = 0; pay = null;
      tickBoard(b, t0);
      for (const op of pending.slice(0, 40)) {
        if (b.applied.includes(op.id)) continue;
        if (op.op === 'burn') { const ok = burns.has(op.id) ? burns.get(op.id)! : burnRival(nk, g, op.target, t0, by, logger); burns.set(op.id, ok); if (ok) { b.reserves.orichalcum = Math.min(RESERVE_CAP.orichalcum, b.reserves.orichalcum + 600); b.reserves.isotope = Math.min(RESERVE_CAP.isotope, b.reserves.isotope + 150); } b.applied.push(op.id); continue; }
        const r = apply(b, op, tier, by, t0, me, order);
        if (r?.refund) refunds.push(r.refund);
        if (r?.cores) cores += r.cores;
        if (r?.text) news.push(r.text);
        // A contribution the board refused is refunded once; a refused officer action simply does not happen.
        if (!r && op.op === 'contribute') refunds.push({ res: op.res, amount: op.amount });
        if (!r && op.op === 'feed') cores += Math.max(0, Math.floor(op.n));
        b.applied.push(op.id);
      }
      tickBoard(b, t0);
      // A Hunt that has ended pays this member once (milestones, and the spoils if it fell and they struck it).
      const h = b.lure.hunt;
      if (h && h.over && !h.paid.includes(me)) { pay = huntPayout(h, h.hits[me] ?? 0); h.paid.push(me); if (h.paid.length > 200) h.paid = h.paid.slice(-200); }
      b.applied = b.applied.slice(-400);
      try { nk.storageWrite([{ collection: COLLECTION, key: g, userId: SYSTEM_USER, value: b as unknown as Record<string, unknown>, version, permissionRead: 0, permissionWrite: 0 }]); board = b; break; }
      catch (e) { if (attempt === 3) { logger?.warn('territory board write failed: %v', String(e)); return state; } }
    }
  }
  const rivalsDue = t0 - (state.territory.rivalsAt ?? 0) > 5 * 60_000 || burns.size > 0;
  let rivals = rivalsDue ? rivalsOf(nk, g, state, t0) : null;
  // Nothing new among the rivals: no write (the cheap check runs again on the next request).
  if (rivals && !burns.size && JSON.stringify(rivals) === JSON.stringify(state.territory.rivals ?? [])) rivals = null;
  if (!pending.length && !pay && !rivals && saveMirror(state) === mirrorOf(board, me) && state.covTierReal === tier) return state;
  const done = new Set(pending.map((o) => o.id));
  const { state: next } = transact(nk, ctx, now, (s) => {
    const t = s.territory;
    if (!t || !t.real) return;
    t.out = (t.out ?? []).filter((o) => !done.has(o.id));
    if (!t.out.length) delete t.out;
    t.structures = JSON.parse(JSON.stringify(board.structures)); t.reserves = { ...board.reserves }; t.pins = JSON.parse(JSON.stringify(board.pins));
    t.lure.charge = board.lure.charge; t.lure.hunt = huntView(board.lure.hunt, me, s.now);
    t.scorched = Object.fromEntries(Object.entries(board.scorched).filter(([, until]) => until > s.now));
    if (rivals) { t.rivals = rivals; t.rivalsAt = t0; }
    if (cores) s.materials.bioCores = (s.materials.bioCores ?? 0) + cores;
    if (pay) { applyGrants(s, pay.grants); log(s, pay.text); }
    for (const r of refunds) { s.resources[r.res] += r.amount; if (t.contrib.count > 0 && t.contrib.count <= CONTRIBUTIONS_PER_DAY) t.contrib.count--; }
    s.covTierReal = tier;
  }, logger);
  for (const text of news) notifyCovenant(nk, g, me, LIVE.COV_EVENT, 'territory', { kind: 'territory', text }, undefined, logger);
  return next;
}

// ---------------- Contested beacons between real Covenants ----------------
/** Built-in batteries defend a beacon (no simulated defenders): a fleet must out-power them to burn it. */
export const BEACON_DEFENSE = { bastion: 90_000, pylon: 45_000 } as const;
const tagOf = (g: nkruntime.Group | undefined) => String(g?.metadata?.tag ?? '').slice(0, 4);
function accordsOf(nk: nkruntime.Nakama, g: string): Record<string, string> {
  const [o] = nk.storageRead([{ collection: 'covorder', key: g, userId: SYSTEM_USER }]);
  return O.normalizeOrder(o?.value).accords ?? {};
}
/** Every Covenant this one marked Hostile, by group id (looked up by tag among the server's Covenants). */
function hostileGroups(nk: nkruntime.Nakama, g: string): nkruntime.Group[] {
  const tags = Object.entries(accordsOf(nk, g)).filter(([, a]) => a === 'hostile').map(([t]) => t.toLowerCase());
  if (!tags.length) return [];
  const all = nk.groupsList(undefined, undefined, undefined, undefined, 100).groups ?? [];
  return all.filter((x) => x.id !== g && tags.includes(tagOf(x).toLowerCase()));
}
/** The beacons of every Hostile Covenant, from their boards. */
export function rivalsOf(nk: nkruntime.Nakama, g: string, _s: GameState, now: number): NonNullable<NonNullable<GameState['territory']>['rivals']> {
  const out: NonNullable<NonNullable<GameState['territory']>['rivals']> = [];
  for (const h of hostileGroups(nk, g)) {
    const b = read(nk, h.id).board;
    for (const st of b.structures) if (st.kind === 'bastion' || st.kind === 'pylon') out.push({ id: `rb:${h.id}:${st.id}`, kind: st.kind, X: st.X, Y: st.Y, tag: tagOf(h), name: h.name, color: String(h.metadata?.color ?? '#ef4444'), level: 5, burnedUntil: (b.scorched[st.id] ?? 0) > now ? b.scorched[st.id] : 0, power: BEACON_DEFENSE[st.kind] });
  }
  return out;
}
/** A member's fleet burned a Hostile Covenant's beacon: mark it on their board for 24 hours and tell them. */
function burnRival(nk: nkruntime.Nakama, g: string, target: string, now: number, by: string, logger?: nkruntime.Logger): boolean {
  const m = /^rb:([0-9a-f-]{36}):([a-z0-9]+)$/i.exec(target); if (!m) return false;
  const [, hid, sid] = m;
  if (!hostileGroups(nk, g).some((x) => x.id === hid)) return false;
  for (let attempt = 0; attempt < 4; attempt++) {
    const { board: b, version } = read(nk, hid);
    const st = b.structures.find((x) => x.id === sid);
    if (!st || (b.scorched[sid] ?? 0) > now) return false;
    b.scorched[sid] = now + RIVAL_BURN_MS;
    try { nk.storageWrite([{ collection: COLLECTION, key: hid, userId: SYSTEM_USER, value: b as unknown as Record<string, unknown>, version, permissionRead: 0, permissionWrite: 0 }]); }
    catch { continue; }
    const mine = nk.groupsGetId([g])[0];
    notifyCovenant(nk, hid, '', LIVE.COV_EVENT, 'territory', { kind: 'territory', text: `[${tagOf(mine)}] ${by} burned your ${st.kind === 'bastion' ? 'Abyssal Bastion' : 'Sonar Pylon'} at (${st.X}, ${st.Y}): it is out of your perimeter for 24 hours. Officers can repair it from the reserves.` }, undefined, logger);
    return true;
  }
  return false;
}
