import { describe, expect, it } from 'vitest';
import { handleAct, handleLoad, setupLeaderboards } from '../server/src/game';
import { handleDev, handlePactCreate, handlePactJoin, handlePacts } from '../server/src/social';
import { FakeNakama, ctxFor } from './fakeNakama';
import * as W from '../src/core/wrath';
import * as As from '../src/core/minigames/assault';

const logger = { info() {}, warn() {}, error() {}, debug() {} };
const A = 'aaaaaaaa-0000-4000-8000-000000000001', B = 'bbbbbbbb-0000-4000-8000-000000000002', C = 'cccccccc-0000-4000-8000-000000000003', D = 'dddddddd-0000-4000-8000-000000000004';
const FRIDAY = W.wrathWindow(1_700_000_000_000).startAt + 3_600_000; // an hour into a weekend

function setup() {
  const nk = new FakeNakama(); setupLeaderboards(nk, logger);
  let t = FRIDAY; const now = () => t;
  const dev = { ALLOW_DEV_RESET: 'true', OWNER_USER_IDS: `${A};${B};${C};${D}` };
  for (const id of [A, B, C, D]) handleLoad(ctxFor(id, dev), nk, now);
  handleDev(ctxFor(A, dev), nk, JSON.stringify({ crystals: 1000 }), now);
  handlePactCreate(ctxFor(A), nk, JSON.stringify({ name: 'Brine Wardens', tag: 'bw' }), now);
  const id = handlePacts(ctxFor(B), nk, now).open[0].id;
  for (const u of [B, C]) handlePactJoin(ctxFor(u), nk, JSON.stringify({ id }), now);
  for (const u of [A, B, C]) handleLoad(ctxFor(u), nk, now);
  return { nk, now, tick: (ms: number) => { t += ms; }, group: id };
}
/** A sortie flown well: dodge every tell, shoot the open heart, glowing eyes, then flanks. */
function fly(seed: number, phase: number): As.AssaultInputs {
  const sim = new As.AssaultSim(seed, 6, { phase, ticks: W.SORTIE_TICKS, beast: 'kraken' }), inp: As.AssaultInputs = { move: [], fire: [] };
  let last = -1;
  while (!sim.done) {
    const t = sim.tick + 1; let tx = sim.x;
    const sl = sim.attacks.find((a) => a.kind === 'slam' && t < a.endAt); if (sl) tx = sl.x < 50 ? sl.x + 30 : sl.x - 30;
    const sw = sim.attacks.find((a) => a.kind === 'sweep'); if (sw) tx = sw.gap!;
    const q = Math.round(Math.max(6, Math.min(94, tx)) * 4); if (q !== last) { inp.move.push([t, q]); last = q; }
    let aim: [number, number] | null = null;
    if (t % 10 === 0) {
      const Wk = sim.beast.weak, w = t < sim.heartOpenUntil ? Wk[4] : sim.eyesOpen ? Wk[0] : Wk[2];
      const ay = sim.by + w.dy, flight = Math.sqrt((As.SUB_Y - 6 - ay) ** 2 + (sim.x - 50) ** 2) / 190;
      const ahead = sim.tick + Math.round(flight * 30), per = Math.round(260 / (1 + sim.phase * 0.25)), p = ((ahead % per) + per) % per / per, tr = p < 0.5 ? 4 * p - 1 : 3 - 4 * p;
      const ax = Math.round((50 + (16 + sim.phase * 3) * tr + w.dx) * 4), ay4 = Math.round(ay * 4);
      inp.fire.push([t, ax, ay4]); aim = [ax / 4, ay4 / 4];
    }
    sim.step(q / 4, aim);
  }
  return inp;
}
const sortie = (nk: FakeNakama, now: () => number, u: string, role: W.WrathRole) => {
  const st = handleAct(ctxFor(u), nk, JSON.stringify({ cmds: [{ t: 'wrathstart', a: [role] }] }), now).results![0];
  if (!st.ok) return { st, run: null, state: null };
  const { seed, phase } = st.run as { seed: number; phase: number };
  const r = handleAct(ctxFor(u), nk, JSON.stringify({ cmds: [{ t: 'wrathrun', a: [fly(seed, phase)] }] }), now);
  return { st, run: r.results![0], state: r.state };
};

describe('Wrath of the Kraken (a Covenant shares one boss)', () => {
  it('sorties from different members strip the same Kraken; strikers raise Wrath, wardens drain it', () => {
    const { nk, now } = setup();
    const a = sortie(nk, now, A, 'striker');
    expect(a.run).toMatchObject({ ok: true });
    const va = a.state!.wrath!.view!;
    expect(va.hp).toBeLessThan(va.hpMax);
    expect(va.wrath).toBe(W.STRIKE_WRATH);
    expect(a.state!.wrath!.out).toHaveLength(0); // drained onto the board
    const b = sortie(nk, now, B, 'striker');
    expect(b.state!.wrath!.view!.hp).toBeLessThan(va.hp); // the same Kraken
    const c = sortie(nk, now, C, 'warden');
    expect(c.state!.wrath!.view!.wrath).toBeLessThan(b.state!.wrath!.view!.wrath);
    expect(c.state!.wrath!.view!.top.length).toBe(3);
    // Outsiders cannot fly; three sorties a day.
    expect(sortie(nk, now, D, 'striker').st).toMatchObject({ ok: false });
    sortie(nk, now, A, 'striker'); sortie(nk, now, A, 'striker');
    expect(sortie(nk, now, A, 'striker').st).toMatchObject({ ok: false, reason: 'No sorties left today' });
  });
  it('enough Wrath enrages it (striker damage halves); when it falls every contributor is paid once, by share', () => {
    const { nk, now, group } = setup();
    // Bring the Kraken close to its end and its Wrath near the brim.
    sortie(nk, now, A, 'striker');
    const [o] = nk.storageRead([{ collection: 'covwrath', key: group, userId: '00000000-0000-0000-0000-000000000000' }]);
    const b = o.value as unknown as W.WrathBoard;
    nk.storageWrite([{ collection: 'covwrath', key: group, userId: '00000000-0000-0000-0000-000000000000', value: { ...b, hp: 600, wrath: 95 } as unknown as Record<string, unknown>, permissionRead: 0, permissionWrite: 0 }]);
    const crystals = (u: string) => handleLoad(ctxFor(u), nk, now).state.crystals;
    const before = { A: crystals(A), B: crystals(B), C: crystals(C) };
    const sb = sortie(nk, now, B, 'striker'); const s1 = sb.state!;
    expect(s1.wrath!.view!.defeated).toBe(true);
    const views = [A, B, C].map((u) => handleLoad(ctxFor(u), nk, now).state.wrath!.view!);
    expect(views.every((v) => v.defeated)).toBe(true);
    const after = { A: crystals(A), B: crystals(B), C: crystals(C) };
    expect(after.A).toBeGreaterThan(before.A);
    expect(after.B).toBeGreaterThan(before.B);
    expect(after.C).toBe(before.C); // C never flew: no share
    // Paid once: loading again changes nothing.
    expect(crystals(A)).toBe(after.A);
    // No more sorties this weekend.
    expect(sortie(nk, now, A, 'striker').st).toMatchObject({ ok: false });
  });
});

describe('Wrath rules', () => {
  it('at 100 Wrath strikers deal half until wardens drain it below 60; wardens are credited for what they drain', () => {
    const b = W.newBoard(1, 5);
    b.wrath = 95;
    W.applySortie(b, 'a', 'A', { id: '1', role: 'striker', dmg: 1000, hull: 5 }, 0);
    expect(b.enraged).toBe(true);
    const hp = b.hp;
    W.applySortie(b, 'a', 'A', { id: '2', role: 'striker', dmg: 1000, hull: 5 }, 0);
    expect(hp - b.hp).toBe(500);
    W.applySortie(b, 'w', 'Wd', { id: '1', role: 'warden', dmg: 1000, hull: 5 }, 0);
    expect(b.enraged).toBe(false);
    expect(b.contrib.w.drained).toBe(40);
    expect(W.standings(b)[0].userId).toBe('w'); // 500 damage + 40 Wrath × 400
  });
});
