import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { tilePos } from '../src/core/mapgeo';
import { homeTile } from '../src/core/world';
import { SEA_MONSTERS } from '../src/data/content';
import { HOME_MIN, LIFE_MAX_MS, MAP_CAP, MAP_FLOOR, RESPAWN_MAX_MS, RESPAWN_MIN_MS, SPACING, defeatSpawn, liveMonsters, minGap, monsterWidth, spawnDef } from '../src/core/spawns';
import { SCAN_RADIUS } from '../src/ui/seamap';

const DEF = (id: string) => SEA_MONSTERS.find((d) => d.id === id)!;
const game = (seed: number) => { const s = newGame(Date.UTC(2026, 0, 1), seed); advance(s, s.now); return s; };
const nearHome = (s: GameState) => { const h = tilePos(homeTile(s.world)); return liveMonsters(s).filter((m) => Math.hypot(m.x - h.x, m.y - h.y) <= SCAN_RADIUS); };

describe('monster population', () => {
  for (const seed of [0x5eabed, 1, 42, 9001, 123456]) {
    it(`seed ${seed}: 8-12 inside one SCAN of the dome, with the right mix`, () => {
      const s = game(seed), ring = nearHome(s);
      expect(ring.length).toBeGreaterThanOrEqual(8); expect(ring.length).toBeLessThanOrEqual(12);
      const n = (r: string) => ring.filter((m) => m.role === r).length;
      expect(n('solo')).toBeGreaterThanOrEqual(4); expect(n('solo')).toBeLessThanOrEqual(5);
      expect(n('elite')).toBeGreaterThanOrEqual(3); expect(n('elite')).toBeLessThanOrEqual(4);
      expect(n('boss')).toBeGreaterThanOrEqual(1); expect(n('boss')).toBeLessThanOrEqual(2);
    });
    it(`seed ${seed}: 60-80 across the trench, every pair at least 2.5 sprite widths apart`, () => {
      const s = game(seed), live = liveMonsters(s);
      expect(live.length).toBeGreaterThanOrEqual(60); expect(live.length).toBeLessThanOrEqual(80);
      for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
        const a = live[i], b = live[j], d = Math.hypot(a.x - b.x, a.y - b.y);
        // sized as drawn: each at its own level (State Age)
        expect(d).toBeGreaterThanOrEqual(minGap(spawnDef(a), spawnDef(b)) - 0.01);
        expect(d).toBeGreaterThanOrEqual(2.5 * Math.min(monsterWidth(spawnDef(a)), monsterWidth(spawnDef(b))));
      }
    });
  }

  it('a defeated monster leaves the map and is replaced 15-30 seconds later', () => {
    const s = game(7), before = liveMonsters(s).length;
    const victim = liveMonsters(s).find((m) => m.zone === 'map')!;
    defeatSpawn(s, victim.id);
    expect(liveMonsters(s).some((m) => m.id === victim.id)).toBe(false);
    expect(liveMonsters(s).length).toBe(before - 1);
    advance(s, s.now + RESPAWN_MIN_MS - 1000);
    expect(liveMonsters(s).length).toBe(before - 1);
    advance(s, s.now + (RESPAWN_MAX_MS - RESPAWN_MIN_MS) + 2000);
    expect(liveMonsters(s).length).toBe(before);
  });

  it('the home ring and the trench refill at once when they run thin', () => {
    const s = game(11), before = liveMonsters(s).length;
    for (const m of nearHome(s).slice(0, 3)) defeatSpawn(s, m.id);
    expect(nearHome(s).length).toBeGreaterThanOrEqual(HOME_MIN);
    for (const m of liveMonsters(s).filter((x) => x.zone === 'map').slice(0, 25)) defeatSpawn(s, m.id);
    expect(liveMonsters(s).length).toBeGreaterThanOrEqual(MAP_FLOOR);
    advance(s, s.now + RESPAWN_MAX_MS + 1000);
    // Everything is back, except that in a trench filled close to capacity (fifteen Strata Pockets take room too) a big
    // boss or two may find no gap that keeps the spacing: they wait (looking again every RETRY_MS) until a monster roams off.
    expect(liveMonsters(s).length).toBeGreaterThanOrEqual(before - 2);
    expect(s.monsters!.spawns.filter((x) => x.diedAt !== undefined && !x.replaced).every((x) => x.role === 'boss')).toBe(true);
    expect(liveMonsters(s).length).toBeLessThanOrEqual(MAP_CAP);
  });

  it('a hunt sails at the monster picked on the map, and a win removes exactly that one', () => {
    const s = game(3);
    s.troops.ironclad = 5000; s.troops.rifleman = 5000; s.troops.sapper = 5000; s.charge = 120;
    const eel = liveMonsters(s).filter((m) => m.def === 'eel1').at(-1)!;
    const r = runCommand(s, { t: 'march', a: ['monster', `eel1:${eel.id}`, { ironclad: 50, rifleman: 50, sapper: 50, rally: 0 }, []] });
    expect(r.ok).toBe(true);
    const m = s.marches.at(-1)!;
    expect(m.spawn).toBe(eel.id);
    advance(s, m.arriveAt + 1);
    expect(liveMonsters(s).some((x) => x.id === eel.id)).toBe(false);
  });

  it('a replacement lands on fresh coordinates, clear of the spot just cleared, as a different kind', () => {
    const s = game(21);
    for (let k = 0; k < 12; k++) {
      const victim = liveMonsters(s).filter((m) => m.zone === 'home' && m.role === 'solo')[k % 3];
      const ids = new Set(liveMonsters(s).map((m) => m.id));
      defeatSpawn(s, victim.id);
      advance(s, s.now + RESPAWN_MAX_MS + 1000);
      const fresh = liveMonsters(s).filter((m) => !ids.has(m.id));
      expect(fresh.length).toBe(1);
      expect(fresh[0].zone).toBe('home'); expect(fresh[0].role).toBe('solo');
      expect(fresh[0].def).not.toBe(victim.def);
      expect(Math.hypot(fresh[0].x - victim.x, fresh[0].y - victim.y)).toBeGreaterThanOrEqual(SPACING * monsterWidth(DEF(fresh[0].def)));
    }
  });

  it('monsters nobody hunts roam off and are replaced, so the map keeps changing', () => {
    const s = game(5), first = new Set(liveMonsters(s).map((m) => m.id));
    advance(s, s.now + LIFE_MAX_MS + RESPAWN_MAX_MS + 5000);
    const now = liveMonsters(s);
    expect(now.filter((m) => first.has(m.id)).length).toBe(0);
    expect(now.length).toBeGreaterThanOrEqual(60);
    expect(nearHome(s).length).toBeGreaterThanOrEqual(8);
  });
});

describe('monster placement cost', () => {
  it('keeps the clock catching up cheap: monster respawns are the costliest work the game server does', () => {
    // On the game server this code runs in a JavaScript engine many times slower than a browser's. Placement used to
    // take tens of milliseconds here for an hour of play (seconds there), which pegged the server and dropped players.
    const s = game(4242);
    let t = s.now;
    const t0 = performance.now();
    for (let i = 0; i < 180; i++) { t += 60_000; advance(s, t); }
    expect(performance.now() - t0).toBeLessThan(400);
  });

  it('a replacement with no room waits RETRY_MS before it searches again', () => {
    const s = game(11);
    for (const m of liveMonsters(s).filter((x) => x.zone === 'map').slice(0, 25)) defeatSpawn(s, m.id);
    advance(s, s.now + RESPAWN_MAX_MS + 1000);
    for (const sp of s.monsters!.spawns.filter((x) => x.diedAt !== undefined && !x.replaced)) expect(sp.retryAt).toBeGreaterThan(s.now);
  });
});
