import { afterEach, describe, expect, it, vi } from 'vitest';
import { runCommand } from '../src/core/commands';
import { newGame, HOUR } from '../src/core/state';
import { SKU_BY_ID } from '../src/monetization/catalog';
import { GameServer, REQUEST_TIMEOUT_MS, ServerError, newRecoveryCode, normalizeRecoveryCode } from '../src/net/server';
import { SyncEngine, type NetStatus } from '../src/net/sync';
import { GameError, handleAct, handleLeaderboard, handleLoad, handlePurchase, handleReset, loadState, seedFor, setupLeaderboards, storeProductId } from '../server/src/game';
import { planPaid } from '../src/monetization/store';
import { FakeNakama, ctxFor } from './fakeNakama';

const T0 = 1_700_000_000_000;
const logger = { info() {}, warn() {}, error() {}, debug() {} };

describe('command validation (untrusted input)', () => {
  it('rejects negative, fractional and NaN troop counts in marches', () => {
    const s = newGame(T0);
    const before = { ...s.troops };
    for (const bad of [{ ironclad: -1000, rifleman: 1100, sapper: 0, rally: 0 }, { ironclad: 1.5, rifleman: 0, sapper: 0, rally: 0 }, { ironclad: 'x', rifleman: 0, sapper: 0, rally: 0 }, null]) {
      expect(runCommand(s, { t: 'march', a: ['monster', 'b1', bad, ''] })).toMatchObject({ ok: false, reason: 'Invalid request' });
    }
    expect(s.troops).toEqual(before);
  });
  it('rejects garbage Hydro-Accelerator amounts and out-of-range crucible picks without corrupting state', () => {
    const s = newGame(T0);
    const mins = s.acceleratorMinutes;
    expect(runCommand(s, { t: 'accelerator', a: ['q_x', Number.NaN] }).ok).toBe(false);
    expect(runCommand(s, { t: 'accelerator', a: ['q_x', -60] }).ok).toBe(false);
    expect(s.acceleratorMinutes).toBe(mins);
    expect(runCommand(s, { t: 'crucible', a: [99] })).toMatchObject({ ok: false });
  });
  it('blocks prototype keys and unknown commands', () => {
    const s = newGame(T0);
    for (const id of ['__proto__', 'toString', 'constructor', 'hasOwnProperty']) expect(runCommand(s, { t: 'build', a: [id] }).reason).toBe('Invalid request');
    expect(runCommand(s, { t: 'toString' }).reason).toBe('Unknown command');
    expect(runCommand(s, { t: 'grantCrystals', a: [99999] }).reason).toBe('Unknown command');
  });
  it('refuses to deliver real-money SKUs through the command path', () => {
    const s = newGame(T0); s.tutorial.done = true;
    expect(runCommand(s, { t: 'buy', a: ['first_topup'] })).toMatchObject({ ok: false, reason: 'requires_payment' });
  });
  it('runs a normal build command', () => {
    const s = newGame(T0);
    expect(runCommand(s, { t: 'build', a: ['p_magmacore'] }).ok).toBe(true);
    expect(s.queues.build).toHaveLength(1);
  });
});

describe('server module', () => {
  const setup = () => { const nk = new FakeNakama(); setupLeaderboards(nk, logger); return nk; };

  it('creates a per-player game on first load with a seed from the account id', () => {
    const nk = setup();
    const a = handleLoad(ctxFor('aaaa-1111'), nk, () => T0);
    const b = handleLoad(ctxFor('bbbb-2222'), nk, () => T0);
    expect(a.state.now).toBe(T0);
    expect(a.state.rngSeed).not.toBe(b.state.rngSeed);
    expect(seedFor('aaaa-1111')).toBe(seedFor('aaaa-1111'));
    expect(nk.storage.size).toBe(4); // two saves, the shared dome registry and the sign-up day's metrics record
  });

  it('advances time with the server clock, not the client', () => {
    const nk = setup(), ctx = ctxFor('u1');
    handleAct(ctx, nk, JSON.stringify({ cmds: [{ t: 'build', a: ['p_magmacore'] }] }), () => T0);
    const later = handleLoad(ctx, nk, () => T0 + 2 * HOUR);
    expect(later.state.now).toBe(T0 + 2 * HOUR);
    expect(later.state.queues.build).toHaveLength(0);
    expect(later.state.plots.p_magmacore.level).toBe(2);
  });

  it('applies commands in order and reports each result', () => {
    const nk = setup();
    const r = handleAct(ctxFor('u2'), nk, JSON.stringify({ cmds: [{ t: 'build', a: ['p_magmacore'] }, { t: 'build', a: ['p_magmacore'] }, { t: 'nope' }] }), () => T0);
    expect(r.results!.map((x) => x.ok)).toEqual([true, false, false]);
  });

  it('rejects oversized and malformed requests', () => {
    const nk = setup(), ctx = ctxFor('u3');
    expect(() => handleAct(ctx, nk, 'not json', () => T0)).toThrow(GameError);
    expect(() => handleAct(ctx, nk, JSON.stringify({ cmds: Array(41).fill({ t: 'heal' }) }), () => T0)).toThrow(/At most 40/);
    expect(() => handleAct(ctx, nk, 'x'.repeat(40_000), () => T0)).toThrow(/too large/);
    expect(() => handleLoad(ctxFor(''), nk, () => T0)).toThrow(/Sign in/);
  });

  it('never lets the client write its own state (storage is server-write-only)', () => {
    const nk = setup(), ctx = ctxFor('u4');
    handleLoad(ctx, nk, () => T0);
    const write = vi_spyWrites(nk);
    handleAct(ctx, nk, JSON.stringify({ cmds: [{ t: 'heal' }] }), () => T0);
    expect(write.at(-1)).toMatchObject({ permissionWrite: 0, permissionRead: 1 });
  });

  it('retries when two requests race on the same save', () => {
    const nk = setup(), ctx = ctxFor('u5');
    handleLoad(ctx, nk, () => T0);
    const real = nk.storageWrite.bind(nk);
    let first = true;
    nk.storageWrite = (reqs) => { if (first) { first = false; throw new Error('version check failed'); } return real(reqs); };
    expect(handleAct(ctx, nk, JSON.stringify({ cmds: [{ t: 'build', a: ['p_magmacore'] }] }), () => T0).results![0].ok).toBe(true);
  });

  it('publishes power and magmacore leaderboards and lists them', () => {
    const nk = setup();
    handleLoad(ctxFor('p1'), nk, () => T0);
    handleAct(ctxFor('p2'), nk, JSON.stringify({ cmds: [{ t: 'build', a: ['p_magmacore'] }] }), () => T0);
    handleLoad(ctxFor('p2'), nk, () => T0 + HOUR);
    const lb = handleLeaderboard(ctxFor('p2'), nk, JSON.stringify({ board: 'magmacore' }));
    expect(lb.rows[0]).toMatchObject({ rank: 1, value: 2, you: true });
    expect(lb.rows[0].name).toMatch(/^[A-Z][a-z]+-[0-9A-Z]{3}$/);
    expect(lb.you?.rank).toBe(1);
    expect(handleLeaderboard(ctxFor('p1'), nk, JSON.stringify({ board: 'bogus' })).board).toBe('power');
  });

  it('mock payments only work when the server explicitly allows them, and receipts are single-use', () => {
    const nk = setup();
    const mkCtx = (env: Record<string, string>) => ctxFor('buyer', env);
    handleAct(mkCtx({}), nk, JSON.stringify({ cmds: [] }), () => T0);
    const body = JSON.stringify({ ref: 'builder_drone', provider: 'mock', receipt: 'mock-builder_drone-1' });
    expect(handlePurchase(mkCtx({}), nk, body, () => T0).purchase).toMatchObject({ ok: false });
    const ok = handlePurchase(mkCtx({ ALLOW_MOCK_PAYMENTS: 'true' }), nk, body, () => T0);
    expect(ok.purchase).toMatchObject({ ok: true });
    expect(ok.state.builderDroneUntil).toBeGreaterThan(T0);
    expect(ok.state.purchases).toHaveLength(1);
    const again = handlePurchase(mkCtx({ ALLOW_MOCK_PAYMENTS: 'true' }), nk, JSON.stringify({ ref: 'crystal_pack_s', provider: 'mock', receipt: 'mock-builder_drone-1' }), () => T0);
    expect(again.purchase?.ok).toBe(false);
  });

  it('store receipts must match the product and cannot be replayed', () => {
    const nk = setup(), ctx = ctxFor('apple-user');
    const s = loadState(nk, 'apple-user', T0)!.state;
    const realSku = Object.values(SKU_BY_ID).find((k) => k.price.kind === 'real' && !k.requires && !k.random && !k.limit)!;
    const plan = planPaid(s, realSku.sku);
    if ('fail' in plan) throw new Error(plan.fail);
    nk.validated = [{ productId: 'something_else', transactionId: 't0', seenBefore: false }];
    expect(handlePurchase(ctx, nk, JSON.stringify({ ref: realSku.sku, provider: 'apple', receipt: 'r' }), () => T0).purchase).toMatchObject({ ok: false, reason: 'receipt is for a different product' });
    nk.validated = [{ productId: storeProductId(plan), transactionId: 't1', seenBefore: false }];
    expect(handlePurchase(ctx, nk, JSON.stringify({ ref: realSku.sku, provider: 'apple', receipt: 'r' }), () => T0).purchase?.ok).toBe(true);
    expect(handlePurchase(ctx, nk, JSON.stringify({ ref: realSku.sku, provider: 'apple', receipt: 'r' }), () => T0).purchase).toMatchObject({ ok: false, reason: 'receipt already used' });
  });

  it('reset is disabled unless the server enables it', () => {
    const nk = setup();
    expect(() => handleReset(ctxFor('r1'), nk, () => T0)).toThrow(/disabled/);
    handleAct(ctxFor('r1'), nk, JSON.stringify({ cmds: [{ t: 'build', a: ['p_magmacore'] }] }), () => T0);
    expect(handleReset(ctxFor('r1', { ALLOW_DEV_RESET: 'true', OWNER_USER_IDS: 'r1' }), nk, () => T0).state.queues.build).toHaveLength(0);
  });
});

function vi_spyWrites(nk: FakeNakama) {
  const calls: nkruntime.StorageWriteRequest[] = [];
  const real = nk.storageWrite.bind(nk);
  nk.storageWrite = (reqs) => { calls.push(...reqs); return real(reqs); };
  return calls;
}

/** Route the browser client's fetch calls straight into the server handlers, so the whole loop runs in-process. */
function wire(nk: FakeNakama, clock: () => number, opts: { down?: () => boolean; broken?: () => 'empty' | 'error' | null } = {}) {
  const tokens = new Map<string, string>();
  const fetchFn = (async (url: string, init: RequestInit) => {
    if (opts.down?.()) throw new TypeError('Failed to fetch');
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
    const broken = opts.broken?.();
    if (broken === 'empty') return json(200, {});
    if (broken === 'error') return json(500, { message: 'Internal error' });
    if (url.includes('/v2/account/authenticate/device')) {
      const id = JSON.parse(String(init.body)).id as string;
      const token = `tok-${id}`; tokens.set(token, `user-${id}`);
      return json(200, { token });
    }
    const user = tokens.get(String((init.headers as Record<string, string>).Authorization).replace('Bearer ', ''));
    if (!user) return json(401, { message: 'Auth token invalid' });
    const rpc = url.split('/v2/rpc/')[1];
    const payload = JSON.parse(String(init.body)) as string;
    const ctx = ctxFor(user, { ALLOW_MOCK_PAYMENTS: 'true' });
    try {
      const out = rpc === 'ad_load' ? handleLoad(ctx, nk, clock) : rpc === 'ad_act' ? handleAct(ctx, nk, payload, clock)
        : rpc === 'ad_purchase' ? handlePurchase(ctx, nk, payload, clock) : handleLeaderboard(ctx, nk, payload);
      return json(200, { payload: JSON.stringify(out) });
    } catch (e) { return json(400, { message: (e as Error).message }); }
  }) as unknown as typeof fetch;
  return new GameServer({ url: 'http://test', serverKey: 'k' }, fetchFn);
}

describe('client sync engine against the server module', () => {
  it('loads, applies commands optimistically, and adopts the server result', async () => {
    const nk = new FakeNakama(); setupLeaderboards(nk, logger);
    let state = newGame(T0 - 999 * HOUR); const statuses: NetStatus[] = [];
    const sync = new SyncEngine(wire(nk, () => T0), { getState: () => state, setState: (s) => { state = s; }, onStatus: (s) => statuses.push(s) });
    expect(await sync.start()).toBe(true);
    expect(state.now).toBe(T0);
    expect(sync.submit({ t: 'build', a: ['p_magmacore'] }).ok).toBe(true);
    expect(state.queues.build).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 250));
    expect(sync.queued).toBe(0);
    const saved = JSON.parse(JSON.stringify([...nk.storage.values()][0].value));
    expect(saved.queues.build).toHaveLength(1);
    expect(statuses).toContain('online');
  });

  it('takes random outcomes (Sonar Relay scans) from the server', async () => {
    const nk = new FakeNakama(); setupLeaderboards(nk, logger);
    let state = newGame(T0);
    const sync = new SyncEngine(wire(nk, () => T0), { getState: () => state, setState: (s) => { state = s; }, onStatus: () => {} });
    await sync.start();
    const keys = state.silverKeys;
    state.rngSeed = 12345; // a tampered local seed must not influence the real result
    const r = await sync.authoritative({ t: 'recruit', a: ['silver', 1] });
    if (keys > 0) {
      expect(r.ok).toBe(true);
      expect(r.scans).toHaveLength(1);
      expect(state.silverKeys).toBe(keys - 1);
    } else expect(r.ok).toBe(false);
  });

  it('queues commands while offline and delivers them on reconnect', async () => {
    const nk = new FakeNakama(); setupLeaderboards(nk, logger);
    let down = false, state = newGame(T0);
    const statuses: NetStatus[] = [];
    const sync = new SyncEngine(wire(nk, () => T0, { down: () => down }), { getState: () => state, setState: (s) => { state = s; }, onStatus: (s) => statuses.push(s) });
    await sync.start();
    down = true;
    sync.submit({ t: 'build', a: ['p_magmacore'] });
    await new Promise((r) => setTimeout(r, 250));
    expect(statuses.at(-1)).toBe('offline');
    expect(sync.queued).toBe(1);
    down = false;
    await new Promise((r) => setTimeout(r, 4500));
    expect(statuses.at(-1)).toBe('online');
    expect(sync.queued).toBe(0);
    expect((JSON.parse(JSON.stringify([...nk.storage.values()][0].value)) as { queues: { build: unknown[] } }).queues.build).toHaveLength(1);
  }, 10_000);

  it('real-money purchases go through the server with a receipt', async () => {
    const nk = new FakeNakama(); setupLeaderboards(nk, logger);
    let state = newGame(T0);
    const sync = new SyncEngine(wire(nk, () => T0), { getState: () => state, setState: (s) => { state = s; }, onStatus: () => {} });
    await sync.start();
    const r = await sync.purchase('builder_drone', 'mock', 'mock-builder_drone-xyz');
    expect(r.ok).toBe(true);
    expect(state.builderDroneUntil).toBeGreaterThan(T0);
  });

  it('a reply without a save never replaces the game, and the load is retried', async () => {
    const nk = new FakeNakama(); setupLeaderboards(nk, logger);
    let broken: 'empty' | null = 'empty', state = newGame(T0 - HOUR);
    const statuses: NetStatus[] = [];
    const sync = new SyncEngine(wire(nk, () => T0, { broken: () => broken }), { getState: () => state, setState: (s) => { state = s; }, onStatus: (s) => statuses.push(s) });
    expect(await sync.start()).toBe(false);
    expect(state?.resources).toBeTruthy();
    expect(statuses.at(-1)).toBe('offline');
    broken = null;
    await new Promise((r) => setTimeout(r, 2500));
    expect(statuses.at(-1)).toBe('online');
    expect(state.now).toBe(T0);
  }, 10_000);

  it('keeps retrying after a server error at start, with no player action needed', async () => {
    const nk = new FakeNakama(); setupLeaderboards(nk, logger);
    let broken: 'error' | null = 'error', state = newGame(T0 - HOUR);
    const statuses: NetStatus[] = []; const details: (string | undefined)[] = [];
    const sync = new SyncEngine(wire(nk, () => T0, { broken: () => broken }), { getState: () => state, setState: (s) => { state = s; }, onStatus: (s, d) => { statuses.push(s); details.push(d); } });
    expect(await sync.start()).toBe(false);
    await new Promise((r) => setTimeout(r, 2500)); // the first retry also fails
    expect(statuses.at(-1)).toBe('offline');
    expect(details.at(-1)).toBe('Internal error');
    broken = null;
    await new Promise((r) => setTimeout(r, 4500));
    expect(statuses.at(-1)).toBe('online');
    expect(state.now).toBe(T0);
  }, 12_000);

  it('gives up on a request that never answers', async () => {
    vi.useFakeTimers();
    try {
      const hang = ((_url: string, init: RequestInit) => new Promise((_res, rej) => { init.signal?.addEventListener('abort', () => rej(new DOMException('timeout', 'TimeoutError'))); })) as unknown as typeof fetch;
      const server = new GameServer({ url: 'http://test', serverKey: 'k' }, hang);
      const p = server.rpc('ad_load').then(() => 'answered', (e: ServerError) => (e.network ? 'network' : 'other'));
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 100);
      expect(await p).toBe('network');
    } finally { vi.useRealTimers(); }
  });
});

describe('account recovery', () => {
  /** A tiny account service: device ids and recovery codes both point at accounts. */
  function accounts() {
    const devices = new Map<string, string>(), codes = new Map<string, string>(), tokens = new Map<string, string>();
    let n = 0;
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } });
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
    const session = (user: string) => { const t = `h.${btoa(JSON.stringify({ uid: user }))}.s${++n}`; tokens.set(t, user); return json(200, { token: t }); };
    const fetchFn = (async (url: string, init: RequestInit) => {
      const body = init.body ? JSON.parse(String(init.body)) as { id: string } : { id: '' };
      if (url.includes('/authenticate/device')) { if (!devices.has(body.id)) devices.set(body.id, `user-${++n}`); return session(devices.get(body.id)!); }
      if (url.includes('/authenticate/custom')) { const u = codes.get(body.id); return u ? session(u) : json(404, { message: 'User account not found.' }); }
      const user = tokens.get(String((init.headers as Record<string, string>).Authorization).replace('Bearer ', ''));
      if (!user) return json(401, { message: 'Auth token invalid' });
      if (url.endsWith('/v2/account/link/custom')) { for (const [c, u] of codes) if (u === user) codes.delete(c); codes.set(body.id, user); return json(200, {}); }
      if (url.endsWith('/v2/account/link/device')) { if (devices.has(body.id)) return json(409, { message: 'Device ID already in use.' }); devices.set(body.id, user); return json(200, {}); }
      if (url.endsWith('/v2/account')) return json(200, { user: { id: user }, custom_id: [...codes].find(([, u]) => u === user)?.[0] });
      return json(404, {});
    }) as unknown as typeof fetch;
    return { store, devices, codes, client: () => new GameServer({ url: 'http://test', serverKey: 'k' }, fetchFn) };
  }
  afterEach(() => vi.unstubAllGlobals());

  it('makes readable codes and tidies typed ones', () => {
    const code = newRecoveryCode();
    expect(code).toMatch(/^([A-HJKMNP-Z2-9]{5}-){3}[A-HJKMNP-Z2-9]{5}$/);
    expect(newRecoveryCode()).not.toBe(code);
    expect(normalizeRecoveryCode(` ${code.toLowerCase().replace(/-/g, ' ')} `)).toBe(code);
    expect(normalizeRecoveryCode('hello')).toBeNull();
    expect(normalizeRecoveryCode('00000-00000-00000-00000')).toBeNull();
  });

  it('brings an account back on a wiped device and keeps it there', async () => {
    const a = accounts();
    const first = a.client(); await first.signIn();
    const mine = first.userId;
    expect(await first.recoveryCode()).toBeNull();
    const code = await first.createRecoveryCode();
    expect(await first.recoveryCode()).toBe(code);

    a.store.clear();                                   // browser data cleared / new phone
    const fresh = a.client(); await fresh.signIn();
    expect(fresh.userId).not.toBe(mine);
    await fresh.restore(code.toLowerCase());
    expect(fresh.userId).toBe(mine);

    const later = a.client(); await later.signIn();    // next visit: plain device sign-in lands on the recovered account
    expect(later.userId).toBe(mine);
    // Replacing the code does not lock the restored device out, and the old code is dead.
    const next = await later.createRecoveryCode();
    expect(next).not.toBe(code);
    const again = a.client(); await again.signIn();
    expect(again.userId).toBe(mine);
    await expect(again.restore(code)).rejects.toThrow('No account has that recovery code');
  });

  it('changes nothing when the code is wrong', async () => {
    const a = accounts();
    const c = a.client(); await c.signIn();
    const me = c.userId, device = a.store.get('abysmal-dominion.device');
    await expect(c.restore('ABCDE-FGHJK-MNPQR-STUVW')).rejects.toThrow('No account has that recovery code');
    await expect(c.restore('nope')).rejects.toThrow('That is not a recovery code');
    expect(c.userId).toBe(me);
    expect(a.store.get('abysmal-dominion.device')).toBe(device);
  });
});
