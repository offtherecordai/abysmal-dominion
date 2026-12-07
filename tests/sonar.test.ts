import { describe, expect, it } from 'vitest';
import { newGame, type GameState, type March } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import { ensureNodes, occupantInSlot, OCCUPY_SLOT } from '../src/core/gather';
import { FREIGHTER_WARN_MS, GARRISON_DEF_PCT, POCKET_WARN_MS, RALLY_MULT, garrisonFor, garrisonPct, garrisonsSent, isRallyRaid, threatPath, threats } from '../src/core/sonar';
import { processPvp, RAID_WARNING_MIN } from '../src/core/pvp';
import * as X from '../src/core/sublevel';
import * as Fr from '../src/core/ops/freighterEscort';
import { homeCoord } from '../src/core/accord';
import { nextRandom } from '../src/core/rng';

const T0 = Date.UTC(2026, 11, 6, 9);
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a });
function game(): GameState {
  const s = newGame(T0); advance(s, T0);
  s.tutorial = { ...s.tutorial, done: true };
  for (const c of ['ironclad', 'rifleman', 'sapper', 'rally'] as const) s.troops[c] = 2000;
  return s;
}
/** A raid on the Home Dome, due in `inMs`. */
function raid(s: GameState, inMs: number, rally = false) {
  s.pvp.veilUntil = 0;
  s.pvp.incoming = { attacker: 'Maren Pike', pact: 'ASH', squad: { ironclad: 50, rifleman: 50, sapper: 50, rally: 0 }, tier: 1, arriveAt: s.now + inMs, ...(rally ? { rally: true } : {}) };
}

describe('Perimeter Sonar: hostile locks', () => {
  it('a raid on the Home Dome shows with tag, name, target and the dome coordinate', () => {
    const s = game();
    expect(threats(s)).toEqual([]);
    raid(s, 90_000);
    const [t] = threats(s);
    expect(t).toMatchObject({ target: 'dome', kind: 'march', tag: 'ASH', name: 'Maren Pike', arriveAt: s.now + 90_000, label: 'Home Dome' });
    expect(t.at).toEqual(homeCoord(s));
    raid(s, 90_000, true);
    expect(threats(s)[0].kind).toBe('rally');
  });

  it('a real player raid carries the attacker tag, and locks are sorted soonest first', () => {
    const s = game();
    raid(s, 120_000);
    s.pvp.realIncoming = [{ raidId: 'r1', attackerId: 'u1', attackerName: 'Ilse Varn', troops: 300, arriveAt: s.now + 40_000, attackerTag: 'TDL' }];
    const ts = threats(s);
    expect(ts.map((t) => t.name)).toEqual(['Ilse Varn', 'Maren Pike']);
    expect(ts[0].tag).toBe('TDL');
  });

  it('a rival captain due at a pocket your squad holds is a lock; one past the warning window is not yet', () => {
    const s = game();
    ensureNodes(s);
    let found: { id: string; from: number } | null = null;
    for (let k = Math.floor(s.now / OCCUPY_SLOT) + 1; k < Math.floor(s.now / OCCUPY_SLOT) + 60 && !found; k++) {
      for (const n of s.gather.nodes) { const o = occupantInSlot(s, n, k); if (o?.side === 'rival') { found = { id: n.id, from: o.from }; break; } }
    }
    expect(found).not.toBeNull();
    const { id, from } = found!;
    // Already anchored: the tick marks an arrived march resolved while it keeps holding the pocket.
    s.now = from - POCKET_WARN_MS - 60_000;
    const m = { id: 'm1', target: { type: 'node', id }, squad: { ironclad: 10, rifleman: 10, sapper: 0, rally: 0 }, heroId: null, departAt: s.now - 120_000, arriveAt: s.now - 60_000, returnAt: from + 3_600_000, holdUntil: from + 3_000_000, resolved: true, gather: { nodeId: id } } as unknown as March;
    s.marches.push(m);
    expect(threats(s).filter((t) => t.target === 'pocket')).toEqual([]);
    s.now = from - 4 * 60_000;
    const t = threats(s).find((x) => x.target === 'pocket')!;
    expect(t).toBeTruthy();
    expect(t.ref).toBe(id);
    expect(t.arriveAt).toBe(from);
    expect(t.label).toMatch(/Strata Pocket|Gas Pocket/);
  });

  it('a raider band closing on a freighter at sea shows inside its window, named as it will strike', () => {
    const s = newGame(T0);
    for (const hid of ['gideon', 'soren', 'mara', 'silas', 'caspian']) s.heroes[hid] = { id: hid, stars: 5, step: 20, level: 60, xp: 0, signatures: 0, skills: [1, 1, 1], gear: {} };
    X.setFormation(s, X.autoFormation(s));
    expect(run(s, 'ofrlaunch').ok).toBe(true);
    const f = Fr.freighter(s), x = f.fleet[0];
    x.ambushDone = false; x.ambushAt = s.now + FREIGHTER_WARN_MS + 60_000;
    expect(threats(s).some((t) => t.target === 'freighter')).toBe(false);
    s.now = x.ambushAt - 90_000;
    const t = threats(s).find((y) => y.target === 'freighter')!;
    expect(t.at).toBeNull();
    expect(t.name).toBe(Fr.raiderBand(`raider:${x.id}:${f.seed}`).name);
  });
});

describe('Perimeter Sonar: Covenant Rally raids', () => {
  it('a rally raid is flagged and sails a heavier fleet, drawing nothing extra from the RNG', () => {
    // Find a raid the seed makes a rally, by trying start times.
    let hit = false;
    for (let i = 0; i < 40 && !hit; i++) {
      const s = game();
      s.pvp.veilUntil = 0; s.pvp.incoming = null;
      s.pvp.nextIncomingAt = s.now + 60_000 + i * 7919;
      const seed0 = s.rngSeed, probe = { rngSeed: seed0 };
      processPvp(s);
      const inc = s.pvp.incoming!;
      expect(inc).toBeTruthy();
      expect(!!inc.rally).toBe(isRallyRaid(inc.attacker, inc.arriveAt));
      if (inc.rally) {
        hit = true;
        expect(threats(s)[0].kind).toBe('rally');
        expect(RALLY_MULT).toBeGreaterThan(1);
      }
      // The same draws as before the rally rule: picking a rival, its strength and its two mix shares (4 draws).
      for (let d = 0; d < 4; d++) nextRandom(probe);
      expect(s.rngSeed).toBe(probe.rngSeed);
    }
    expect(hit).toBe(true);
  });
});

describe('Perimeter Sonar: Call Covenant Garrison', () => {
  it('needs a Covenant and a live lock, answers once, and stiffens the Home Dome defense while it stands', () => {
    const s = game();
    raid(s, 5 * 60_000);
    const id = threats(s)[0].id;
    expect(run(s, 'sonargarrison', id).reason).toMatch(/Covenant/);
    expect(run(s, 'covjoin', 'brt').ok).toBe(true);
    expect(run(s, 'sonargarrison', 'nope').reason).toMatch(/gone/);
    expect(run(s, 'sonargarrison', id).ok).toBe(true);
    expect(run(s, 'sonargarrison', id).reason).toMatch(/already/);
    const g = garrisonFor(s, id)!;
    expect(g.dome).toBe(true);
    expect(g.sentAt).toBeGreaterThan(s.now);
    expect(g.arriveAt).toBeLessThan(s.pvp.incoming!.arriveAt);
    expect(garrisonPct(s)).toBe(0);
    expect(garrisonsSent(s)).toEqual([]);
    s.now = g.sentAt; expect(garrisonsSent(s)).toHaveLength(1);
    s.now = g.arriveAt; expect(garrisonPct(s)).toBe(GARRISON_DEF_PCT);
    s.now = g.until; expect(garrisonPct(s)).toBe(0);
  });

  it('survives a save round-trip', () => {
    const s = game();
    run(s, 'covjoin', 'brt');
    raid(s, 5 * 60_000);
    run(s, 'sonargarrison', threats(s)[0].id);
    const back = deserialize(serialize(s));
    expect(back!.sonar?.garrison).toHaveLength(1);
  });
});

describe('Perimeter Sonar: the march on the map', () => {
  it('starts away from the target and closes on it as the clock runs down', () => {
    const s = game();
    raid(s, RAID_WARNING_MIN * 60_000);
    const t = threats(s)[0];
    const p0 = threatPath(t, s.now)!;
    expect(p0.k).toBe(0);
    expect(Math.hypot(p0.from.X - t.at!.X, p0.from.Y - t.at!.Y)).toBeGreaterThan(20);
    const p1 = threatPath(t, t.arriveAt - 1000)!;
    expect(Math.hypot(p1.pos.X - t.at!.X, p1.pos.Y - t.at!.Y)).toBeLessThan(1);
  });
});
