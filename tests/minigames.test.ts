import { describe, expect, it } from 'vitest';
import { handleAct, handleLeaderboard, handleLoad, setupLeaderboards } from '../server/src/game';
import { FakeNakama, ctxFor } from './fakeNakama';
import * as Nv from '../src/core/minigames/navigator';
import * as As from '../src/core/minigames/assault';
import * as Rx from '../src/core/minigames/reactor';
import * as Wk from '../src/core/minigames/wreck';
import * as Dc from '../src/core/minigames/discovery';
import * as Ru from '../src/core/minigames/ruins';
import { catalogueBonus } from '../src/core/economy';

const logger = { info() {}, warn() {}, error() {}, debug() {} };
const A = 'aaaaaaaa-0000-4000-8000-000000000001';

/** A careful pilot: holds the middle of its channel, steers round mines and stalactites, never switches channel mid-island. */
function pilot(seed: number, tier: number): { inputs: Nv.NavInputs; sim: Nv.NavSim } {
  const sim = new Nv.NavSim(seed, tier), inputs: Nv.NavInputs = [];
  let last = -1;
  while (!sim.done) {
    const look = sim.x + sim.speed * 0.6, w = Nv.walls(sim.course, look), isl = Nv.islandAt(sim.course, look);
    let lo = w.top + 4, hi = w.bot - 4;
    if (isl) { const cur = Nv.islandAt(sim.course, sim.x); const up = cur ? sim.y < (cur.top + cur.bot) / 2 : isl.top - w.top > w.bot - isl.bot; if (up) hi = isl.top - 4; else lo = isl.bot + 4; }
    let t = (lo + hi) / 2;
    for (const o of sim.course.obs) {
      if (o.x < sim.x || o.x > look + 15) continue;
      if (o.kind === 'mine') { const my = Nv.mineY(o, sim.tick); if (Math.abs(my - t) < 8) t = my > (lo + hi) / 2 ? my - 9 : my + 9; }
      if (o.kind === 'spikeTop') t = Math.max(t, Nv.walls(sim.course, o.x).top + o.h! + 4);
      if (o.kind === 'spikeBot') t = Math.min(t, Nv.walls(sim.course, o.x).bot - o.h! - 4);
    }
    const q = Math.round(Math.max(lo, Math.min(hi, t)) * 4);
    if (q !== last) { inputs.push([sim.tick, q]); last = q; }
    sim.step(q / 4);
  }
  return { inputs, sim };
}
/** A gunner who leads the beast, aims at the open heart, then glowing eyes, then flanks, and dodges every tell. */
function gunner(seed: number, level: number): { inp: As.AssaultInputs; sim: As.AssaultSim } {
  const sim = new As.AssaultSim(seed, level), inp: As.AssaultInputs = { move: [], fire: [] };
  let last = -1;
  while (!sim.done) {
    const t = sim.tick + 1;
    let tx = sim.x;
    const sl = sim.attacks.find((a) => a.kind === 'slam' && t < a.endAt); if (sl) tx = sl.x < As.AS_W / 2 ? sl.x + 30 : sl.x - 30;
    const sw = sim.attacks.find((a) => a.kind === 'sweep'); if (sw) tx = sw.gap!;
    if (sim.ink.length) { let best = tx, bd = -1; for (let cx = 8; cx <= 92; cx += 4) { let d = 99; for (const k of sim.ink) { const tt = Math.max(0, (As.SUB_Y - k.y) / Math.max(10, k.vy)); d = Math.min(d, Math.abs(k.x + k.vx * tt - cx)); } if (Math.abs(cx - sim.x) < 40 && d > bd) { bd = d; best = cx; } } tx = best; }
    const q = Math.round(Math.max(6, Math.min(94, tx)) * 4); if (q !== last) { inp.move.push([t, q]); last = q; }
    let aim: [number, number] | null = null;
    if (t % 10 === 0) {
      const W = sim.beast.weak, w = t < sim.heartOpenUntil ? W[4] : sim.eyesOpen ? W[0] : W[2];
      const ay = sim.by + w.dy, flight = Math.sqrt((As.SUB_Y - 6 - ay) ** 2 + (sim.x - 50) ** 2) / 190;
      const ahead = sim.tick + Math.round(flight * 30), per = Math.round(260 / (1 + sim.phase * 0.25)), p = ((ahead % per) + per) % per / per, tr = p < 0.5 ? 4 * p - 1 : 3 - 4 * p;
      const ax = Math.round((50 + (16 + sim.phase * 3) * tr + w.dx) * 4), ay4 = Math.round(ay * 4);
      inp.fire.push([t, ax, ay4]); aim = [ax / 4, ay4 / 4];
    }
    sim.step(q / 4, aim);
  }
  return { inp, sim };
}

function setup() {
  const nk = new FakeNakama(); setupLeaderboards(nk, logger);
  let t = 1_700_000_000_000; const now = () => t;
  handleLoad(ctxFor(A), nk, now);
  const act = (t2: string, ...a: unknown[]) => handleAct(ctxFor(A), nk, JSON.stringify({ cmds: [{ t: t2, a }] }), now);
  return { nk, now, act, tick: (ms: number) => { t += ms; } };
}

describe('Abyssal Navigator (server replays the run)', () => {
  it('a run is counted at start, replayed from its inputs on the server, and scored exactly as the pilot saw it', () => {
    const { act, nk } = setup();
    const st = act('navstart', 1);
    const seed = (st.results![0].run as { seed: number }).seed;
    expect(Nv.navRunsLeft(st.state)).toBe(Nv.NAV_RUNS_PER_DAY - 1);
    const { inputs, sim } = pilot(seed, 1);
    const r = act('navrun', 1, inputs).results![0];
    expect(r.ok).toBe(true);
    const run = r.run as Nv.NavResult;
    expect(run.score).toBe(sim.score);
    expect(run.done).toBe(sim.done);
    expect(run.rewarded).toBe(true);
    // The replayed score is on the real leaderboard.
    expect(handleLeaderboard(ctxFor(A), nk, JSON.stringify({ board: 'mg_nav' })).rows[0]).toMatchObject({ value: run.score, you: true });
    if (sim.done === 'finish') { expect(run.firstClear).toBe(true); expect(act('navstart', 2).results![0].ok).toBe(true); }
  });
  it('refuses runs that were not started, tiers that are locked, and tampered inputs', () => {
    const { act } = setup();
    expect(act('navrun', 1, []).results![0]).toMatchObject({ ok: false });
    expect(act('navstart', 3).results![0]).toMatchObject({ ok: false });
    act('navstart', 1);
    expect(act('navrun', 1, [[5, 99999]]).results![0]).toMatchObject({ ok: false, reason: 'Invalid run' });
    expect(act('navrun', 1, [[9, 100], [3, 100]]).results![0]).toMatchObject({ ok: false });
    // Abandoning (starting again) still used up the first run.
    act('navstart', 1);
    const s = act('navstart', 1).state;
    expect(Nv.navRunsLeft(s)).toBe(Nv.NAV_RUNS_PER_DAY - 3);
  });
  it('practice runs after the daily five keep records but pay nothing', () => {
    const { act } = setup();
    let last: Nv.NavResult | null = null;
    for (let i = 0; i < Nv.NAV_RUNS_PER_DAY + 1; i++) {
      const seed = (act('navstart', 1).results![0].run as { seed: number }).seed;
      last = act('navrun', 1, pilot(seed, 1).inputs).results![0].run as Nv.NavResult;
    }
    expect(last!.rewarded).toBe(false);
    expect(last!.grants.length).toBe(0);
  });
});

describe('Leviathan Assault (server replays the fight)', () => {
  it('a skilled gunner wins encounter 1; the server agrees on every number and unlocks encounter 2', () => {
    const { act } = setup();
    const seed = (act('assaultstart', 1).results![0].run as { seed: number }).seed;
    const { inp, sim } = gunner(seed, 1);
    const run = act('assaultrun', 1, inp).results![0].run as As.AssaultResult;
    expect(run.done).toBe(sim.done);
    expect(run.score).toBe(sim.score);
    expect(run.dealt).toBe(sim.dealt);
    expect(run.done).toBe('win');
    expect(run.firstClear).toBe(true);
    expect(run.grants.some((g) => g.type === 'crystals')).toBe(true);
    expect(act('assaultstart', 2).results![0].ok).toBe(true);
  });
  it('the same inputs always give the same fight; tampered or unstarted runs are refused', () => {
    const { act } = setup();
    const a = gunner(4242, 3), b = As.replayAssault(4242, 3, a.inp);
    expect(b.score).toBe(a.sim.score);
    expect(b.done).toBe(a.sim.done);
    expect(act('assaultrun', 1, { move: [], fire: [] }).results![0]).toMatchObject({ ok: false });
    act('assaultstart', 1);
    expect(act('assaultrun', 1, { move: [[1, 999999]], fire: [] }).results![0]).toMatchObject({ ok: false, reason: 'Invalid run' });
    expect(act('assaultrun', 1, { move: [], fire: [[1, 2]] }).results![0]).toMatchObject({ ok: false });
  });
});

/** A perfect technician: repairs every crack, then finds each conduit's turn by backtracking. */
function technician(seed: number, level: number): [number, number][] {
  const g = Rx.buildGrid(seed, level), moves: [number, number][] = [];
  g.cells.forEach((c, i) => { if (c.cracked) { Rx.applyMove(g, [i, 1]); moves.push([i, 1]); } });
  const fits = (i: number) => {
    const x = i % g.w, y = Math.floor(i / g.w), m = Rx.maskOf(g.cells[i]);
    for (const [dx, dy, b, back] of [[0, -1, 1, 4], [1, 0, 2, 8], [0, 1, 4, 1], [-1, 0, 8, 2]] as const) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) { if (m & b) return false; continue; }
      const j = ny * g.w + nx; if (j < i && !!(m & b) !== !!(Rx.maskOf(g.cells[j]) & back)) return false;
    }
    return true;
  };
  const bt = (i: number): boolean => { if (i === g.cells.length) return Rx.powered(g).complete; const c = g.cells[i], st = c.rot; for (let t = 0; t < (c.locked ? 1 : 4); t++) { c.rot = (st + t) % 4; if (fits(i) && bt(i + 1)) return true; } c.rot = st; return false; };
  const before = g.cells.map((c) => c.rot); bt(0);
  g.cells.forEach((c, i) => { for (let t = 0; t < (c.rot - before[i] + 4) % 4; t++) moves.push([i, 0]); });
  return moves;
}
describe('Reactor Technician (server replays the moves)', () => {
  it('a perfect repair earns three stars and unlocks the next grid; the server confirms the network', () => {
    const { act } = setup();
    const seed = (act('reactorstart', 1).results![0].run as { seed: number }).seed;
    const run = act('reactorrun', 1, technician(seed, 1)).results![0].run as Rx.ReactorResult;
    expect(run).toMatchObject({ solved: true, stars: 3, firstClear: true });
    expect(run.moves).toBe(run.par);
    expect(act('reactorstart', 2).results![0].ok).toBe(true);
  });
  it('an unfinished grid pays nothing; illegal moves (turning a shielded conduit) are refused', () => {
    const { act } = setup();
    act('reactorstart', 1);
    expect((act('reactorrun', 1, []).results![0].run as Rx.ReactorResult)).toMatchObject({ solved: false, grants: [] });
    for (let lv = 1; lv <= 5; lv++) { const seed = (act('reactorstart', lv).results![0].run as { seed: number }).seed; act('reactorrun', lv, technician(seed, lv)); }
    const seed = (act('reactorstart', 6).results![0].run as { seed: number }).seed, g = Rx.buildGrid(seed, 6);
    const locked = g.cells.findIndex((c) => c.locked);
    expect(locked).toBeGreaterThanOrEqual(0);
    expect(act('reactorrun', 6, [[locked, 0]]).results![0]).toMatchObject({ ok: false, reason: 'Invalid run' });
  });
});

/** A steady salvager: parks over the best unblocked find, waits for the swing to settle, drops. */
function salvager(seed: number, level: number): { inp: Wk.WreckInputs; sim: Wk.WreckSim } {
  const sim = new Wk.WreckSim(seed, level), inp: Wk.WreckInputs = { move: [], drop: [] };
  let last = -1;
  while (!sim.done) {
    const t = sim.tick + 1;
    let target = sim.subX, drop = false;
    if (sim.mode === 'idle') {
      const finds = sim.site.items.filter((o) => !o.gone && o.kind !== 'urchin');
      const blocked = (o: Wk.Item) => sim.site.items.some((u) => !u.gone && u !== o && Math.abs(u.x - o.x) < u.r + Wk.CLAW_R && u.y < o.y && (u.kind === 'urchin' || u.kind === 'amphora'));
      const o = finds.filter((x) => !blocked(x)).sort((a, b) => Wk.ITEM[b.kind].value - Wk.ITEM[a.kind].value)[0] ?? finds[0];
      if (o) { target = o.x; drop = Math.abs(sim.subX - o.x) < 1 && Math.abs(sim.cx - sim.subX) < 1.2 && Math.abs(sim.subV) < 3; }
    }
    const q = Math.round(target * 4); if (q !== last) { inp.move.push([t, q]); last = q; }
    if (drop) inp.drop.push(t);
    sim.step(q / 4, drop);
  }
  return { inp, sim };
}
describe('Wreck Recovery (server replays the dive)', () => {
  it('a steady salvager recovers site 1; the server agrees on the score and unlocks site 2', () => {
    const { act, nk } = setup();
    const seed = (act('wreckstart', 1).results![0].run as { seed: number }).seed;
    const { inp, sim } = salvager(seed, 1);
    const run = act('wreckrun', 1, inp).results![0].run as Wk.WreckResult;
    expect(run.score).toBe(sim.final);
    expect(run.passed).toBe(true);
    expect(run.firstClear).toBe(true);
    expect(act('wreckstart', 2).results![0].ok).toBe(true);
    expect(handleLeaderboard(ctxFor(A), nk, JSON.stringify({ board: 'mg_wreck' })).rows[0]).toMatchObject({ value: run.score });
  });
  it('the same inputs replay to the same dive; tampered inputs are refused', () => {
    const { act } = setup();
    const a = salvager(777, 6), b = Wk.replayWreck(777, 6, a.inp);
    expect(b.final).toBe(a.sim.final);
    act('wreckstart', 1);
    expect(act('wreckrun', 1, { move: [[3, 1], [1, 1]], drop: [] }).results![0]).toMatchObject({ ok: false, reason: 'Invalid run' });
    expect(act('wreckrun', 1, { move: [], drop: [5, 2] }).results![0]).toMatchObject({ ok: false });
  });
});

/** A steady photographer: follows the visitor nearest the centre and snaps once it is well framed. */
function photographer(seed: number, zone: Dc.Zone, cond: Dc.Conditions): { inp: Dc.DiscInputs; local: Dc.Photo[] } {
  const passes = Dc.buildDive(seed, zone, cond), inp: Dc.DiscInputs = { aim: [], snap: [] }, local: Dc.Photo[] = [];
  const shot = new Set<number>();
  for (let t = 1; t <= Dc.DC_SECONDS * Dc.DC_HZ && local.length < Dc.DC_SHOTS; t++) {
    const on = passes.filter((p) => !shot.has(p.id)).map((p) => ({ p, at: Dc.posOf(p, t) })).filter((x) => x.at && x.at.x > 15 && x.at.x < 85);
    if (!on.length) continue;
    const { p, at } = on[0];
    const qx = Math.round(at!.x * 4), qy = Math.round(at!.y * 4);
    inp.aim.push([t, qx, qy]);
    if (Math.abs(at!.x - 50) < 12) { inp.snap.push(t); local.push(Dc.judge(passes, t, qx / 4, qy / 4)); shot.add(p.id); }
  }
  return { inp, local };
}
describe('Abyssal Discovery (server judges the photos)', () => {
  it('photos are judged the same on the server; discoveries grow the Catalogue and the production bonus', () => {
    const { act } = setup();
    const st = act('discstart', 'shelf').results![0].run as { seed: number; cond: Dc.Conditions };
    const { inp, local } = photographer(st.seed, 'shelf', st.cond);
    expect(local.length).toBeGreaterThan(0);
    const r = act('discrun', inp);
    const run = r.results![0].run as Dc.DiscResult;
    expect(run.photos.map((p) => [p.species, p.stars])).toEqual(local.map((p) => [p.species, p.stars]));
    expect(run.discoveries.length).toBeGreaterThan(0);
    expect(catalogueBonus(r.state)).toBe(Dc.catalogued(r.state) * Dc.BONUS_PER_SPECIES);
    // Deep zones stay shut until enough species are catalogued.
    if (Dc.catalogued(r.state) < 8) expect(act('discstart', 'hadal').results![0]).toMatchObject({ ok: false });
  });
  it('more than eight snaps, or snaps out of order, are refused', () => {
    const { act } = setup();
    act('discstart', 'shelf');
    expect(act('discrun', { aim: [], snap: [1, 2, 3, 4, 5, 6, 7, 8, 9] }).results![0]).toMatchObject({ ok: false });
    expect(act('discrun', { aim: [], snap: [9, 3] }).results![0]).toMatchObject({ ok: false });
  });
});

/** A methodical delver: aligns each ring from the outside in (the shorter way round), repeats every sequence. */
function delver(seed: number, level: number, mistakes = 0): Ru.RuAction[] {
  const e = Ru.newDelve(seed, level), out: Ru.RuAction[] = [];
  const doIt = (a: Ru.RuAction) => { Ru.act(e, a); out.push(a); };
  while (!e.done) {
    const c = e.site.chambers[e.at];
    if (c.kind === 'rings') {
      for (let i = 0; i < c.rings.length && !e.done && e.site.chambers[e.at] === c; i++) {
        const want = c.rings[i].indexOf(c.key[i]), cw = ((-want - c.offset[i]) % Ru.SLOTS + Ru.SLOTS) % Ru.SLOTS;
        const dir: 1 | -1 = cw <= Ru.SLOTS / 2 ? 1 : -1, n = dir === 1 ? cw : Ru.SLOTS - cw;
        for (let k = 0; k < n && e.site.chambers[e.at] === c; k++) doIt(['t', i, dir]);
      }
    } else {
      if (mistakes > 0) { mistakes--; doIt(['s', (c.seq[0] + 1) % Ru.STONES]); continue; }
      for (const st of c.seq) if (!e.done) doIt(['s', st]);
    }
  }
  return out;
}
describe('Forgotten Civilizations (server replays the delve)', () => {
  it('a methodical delver opens every chamber of site 1; the server confirms and unlocks site 2', () => {
    const { act } = setup();
    const seed = (act('ruinsstart', 1).results![0].run as { seed: number }).seed;
    const run = act('ruinsrun', 1, delver(seed, 1)).results![0].run as Ru.RuinsResult;
    expect(run).toMatchObject({ done: 'cleared', torches: Ru.RU_TORCHES, firstClear: true });
    expect(run.opened).toBe(run.chambers);
    expect(act('ruinsstart', 2).results![0].ok).toBe(true);
  });
  it('wrong stones cost torches; three mistakes end the delve; impossible actions are refused', () => {
    const { act } = setup();
    const seed = (act('ruinsstart', 1).results![0].run as { seed: number }).seed;
    const run = act('ruinsrun', 1, delver(seed, 1, 3)).results![0].run as Ru.RuinsResult;
    expect(run).toMatchObject({ done: 'retreat', torches: 0, firstClear: false });
    act('ruinsstart', 1);
    expect(act('ruinsrun', 1, [['s', 0]]).results![0]).toMatchObject({ ok: false, reason: 'Invalid run' }); // the first chamber is a lock, not a seal
    expect(act('ruinsrun', 1, [['t', 9, 1]]).results![0]).toMatchObject({ ok: false });
  });
  it('every site from 1 to 12 can be opened (the locks are always solvable)', () => {
    for (let lv = 1; lv <= Ru.RU_SITES; lv++) for (const seed of [11, 222, 3333]) {
      const e = Ru.newDelve(seed, lv);
      for (const a of delver(seed, lv)) Ru.act(e, a);
      expect(e.done, `site ${lv} seed ${seed}`).toBe('cleared');
    }
  });
});
