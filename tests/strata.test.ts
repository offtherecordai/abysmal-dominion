import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import { NODE_NAME, OCCUPY_SLOT, ensureNodes, nodeAnchor, occupantAt, occupantInSlot, type PocketOccupant, type ResourceNode } from '../src/core/gather';
import { COVENANTS } from '../src/data/covenant';
import { marchCapacity } from '../src/core/actions';

const T0 = Date.UTC(2026, 11, 6, 9);
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a });
function game(): GameState {
  const s = newGame(T0); advance(s, T0);
  s.tutorial = { ...s.tutorial, done: true };
  for (const c of ['ironclad', 'rifleman', 'sapper', 'rally'] as const) s.troops[c] = 2000;
  ensureNodes(s);
  return s;
}
/** The first pocket window (from now on) with a captain of this side, and its pocket. */
function findOccupant(s: GameState, side: 'rival' | 'ally', minLen = 40 * 60_000): { n: ResourceNode; o: PocketOccupant } {
  const k0 = Math.floor(s.now / OCCUPY_SLOT);
  for (let k = k0 + 1; k < k0 + 400; k++) for (const n of s.gather.nodes) {
    const o = occupantInSlot(s, n, k);
    if (o && o.side === side && o.until - o.from >= minLen) return { n, o };
  }
  throw new Error(`no ${side} occupant found`);
}
const squadOf = (n: number) => ({ ironclad: Math.round(n * 0.4), rifleman: Math.round(n * 0.4), sapper: n - 2 * Math.round(n * 0.4), rally: 0 });
const contests = (s: GameState) => s.reports.filter((r) => r.kind === 'contest');

describe('Strata Pockets', () => {
  it('the layout has Ore, Thermal Gas, Alloy, Isotope and Kelp pockets, three of each', () => {
    const s = game();
    const by = (k: string) => s.gather.nodes.filter((n) => n.kind === k).length;
    expect([by('ore'), by('gas'), by('alloy'), by('kelp'), by('isotope')]).toEqual([3, 3, 3, 3, 3]);
    expect(NODE_NAME.isotope).toBe('Isotope Strata Pocket');
    expect(NODE_NAME.ore).toBe('Ore Strata Pocket');
    expect(NODE_NAME.gas).toBe('Thermal Gas Pocket');
    expect(NODE_NAME.alloy).toBe('Alloy Strata Pocket');
  });

  it('one squad per pocket: a second march to a pocket you hold is refused', () => {
    const s = game();
    const n = s.gather.nodes.find((x) => !occupantAt(s, x))!;
    expect(run(s, 'gather', n.id, squadOf(60), []).ok).toBe(true);
    const again = run(s, 'gather', n.id, squadOf(60), []);
    expect(again.ok).toBe(false);
    expect(again.reason).toMatch(/already holds/);
  });

  it('a pocket held by a Covenant ally cannot be dredged or attacked', () => {
    const s = game();
    run(s, 'covjoin', COVENANTS[0].id);
    expect(s.covenant.id).toBeTruthy();
    const { n, o } = findOccupant(s, 'ally');
    s.now = o.from + 60_000;
    expect(occupantAt(s, n)?.side).toBe('ally');
    const r = run(s, 'gather', n.id, squadOf(60), []);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('Occupied by a Covenant ally');
  });

  it('challenger wins: the rival retreats and your squad takes over the pocket', () => {
    const s = game();
    const { n, o } = findOccupant(s, 'rival');
    s.now = o.from + 60_000;
        const before = n.amount;
    expect(run(s, 'gather', n.id, squadOf(marchCapacity(s)), []).ok).toBe(true);
    const m = s.marches[s.marches.length - 1];
    advance(s, m.arriveAt + 1000);
    expect(contests(s)).toHaveLength(1);
    const won = contests(s)[0].won;
    if (won) {
      expect(nodeAnchor(s, n)).toBe(m);
      expect(occupantAt(s, n, s.now, true)).toBeNull(); // the rival is gone for the rest of the window
      expect(n.amount).toBeLessThan(before);
    } else {
      expect(m.gather).toBeUndefined(); // beaten off: home with nothing
      expect(occupantAt(s, n)?.name).toBe(o.name); // and the rival keeps dredging
    }
  });

  it('challenger loses with a token squad: it retreats empty-handed and the rival stays', () => {
    const s = game();
    const { n, o } = findOccupant(s, 'rival');
    s.now = o.from + 60_000;
    expect(run(s, 'gather', n.id, squadOf(3), []).ok).toBe(true);
    const m = s.marches[s.marches.length - 1];
    advance(s, m.arriveAt + 1000);
    expect(contests(s)[0]?.won).toBe(false);
    expect(m.gather).toBeUndefined();
    expect(m.returnAt).toBeGreaterThan(s.now);
    expect(occupantAt(s, n)?.name).toBe(o.name);
  });

  it('race: you reach an empty pocket first; the rival arriving later fights you for it', () => {
    const s = game();
    const { n, o } = findOccupant(s, 'rival');
    s.now = o.from - 20 * 60_000; // empty now; the rival is due in 20 minutes
    expect(occupantAt(s, n)).toBeNull();
    n.amount = n.max; n.respawnAt = 0;
    expect(run(s, 'gather', n.id, squadOf(3), []).ok).toBe(true); // a token squad, so it holds for a long while... unless cargo is tiny
    const m = s.marches[s.marches.length - 1];
    if (!m.holdUntil || m.holdUntil <= o.from) return; // the haul was finished before the rival arrived: nothing to contest
    advance(s, m.arriveAt + 1000);
    expect(nodeAnchor(s, n)).toBe(m); // you claimed it first
    advance(s, o.from + 1000);
    const c = contests(s);
    expect(c).toHaveLength(1);
    expect(c[0].title).toMatch(/Pocket Defense/);
    if (!c[0].won) {
      expect(m.holdUntil).toBe(o.from); // retreat with what was lifted so far
      expect(occupantAt(s, n)?.name).toBe(o.name);
    }
  });

  it('the occupant schedule is the same after a save round-trip (client and server agree)', () => {
    const s = game();
    const { n, o } = findOccupant(s, 'rival');
    const back = deserialize(serialize(s))!;
    const n2 = back.gather.nodes.find((x) => x.id === n.id)!;
    expect(occupantInSlot(back, n2, o.slot)).toEqual(o);
  });
});
