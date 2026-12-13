import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/state';
import { advance } from '../src/core/tick';
import { landingCheck } from '../src/core/citadel';
import { threats, threatPath } from '../src/core/sonar';
import { launchRealRaid } from '../src/core/realpvp';
import { tilePos, toCoord } from '../src/core/mapgeo';
import { homeTile } from '../src/core/world';
import { STATE_LAUNCH } from '../src/core/stateage';

const game = (seed = 7) => { const s = newGame(STATE_LAUNCH + 2 * 3600_000, seed); advance(s, s.now); return s; };
const squad = { ironclad: 46, rifleman: 38, sapper: 22, rally: 0 };

describe('Incoming raids start from the attacker\'s Home Dome', () => {
  it('a simulated raider gets a dome on open seabed, and the red march starts there', () => {
    const s = game();
    s.pvp.incoming = { attacker: 'Mara Ashgrove', pact: 'GRM', squad, tier: 2, arriveAt: s.now + 6 * 60_000, power: 26_400 };
    const t = threats(s).find((x) => x.target === 'dome')!;
    expect(t.from).toBeTruthy();
    expect(landingCheck(s, t.from!.X, t.from!.Y).ok).toBe(true);
    expect(Math.hypot(t.from!.X - t.at!.X, t.from!.Y - t.at!.Y)).toBeGreaterThan(30);
    expect(t.fleet).toEqual(squad);
    // The same dome every time the sonar asks (it never hops while the fleet is out).
    expect(threats(s).find((x) => x.id === t.id)!.from).toEqual(t.from);
    const p = threatPath(t, s.now)!;
    expect(p.from).toEqual(t.from);
  });

  it('a real raid carries the attacker\'s dome coordinates, launch time and fleet', () => {
    const att = game(11), def = game(12);
    att.troops = { ironclad: 300, rifleman: 300, sapper: 300, rally: 0 };
    launchRealRaid(att, 'u_att', 'Mara Ashgrove', def, 'u_def', 'Defender', squad, null, 'raid1');
    const inc = def.pvp.realIncoming![0];
    const ah = tilePos(homeTile(att.world));
    expect(inc.from).toEqual(toCoord(ah.x, ah.y));
    expect(inc.squad).toEqual(squad);
    expect(inc.departAt).toBe(att.now);
    def.now = att.now;
    const t = threats(def).find((x) => x.id === 'dome:raid1')!;
    expect(t.from).toEqual(inc.from);
    // Halfway there in time, halfway along the path.
    const half = threatPath(t, inc.departAt! + (inc.arriveAt - inc.departAt!) / 2)!;
    expect(half.k).toBeCloseTo(0.5, 2);
  });

  it('a real raider whose dome is on your map starts from that dome', () => {
    const s = game();
    s.sector = { at: s.now, domes: [{ id: 'u_att', name: 'Mara Ashgrove', tag: 'GRM', X: 140, Y: 430 }] };
    s.pvp.realIncoming = [{ raidId: 'r2', attackerId: 'u_att', attackerName: 'Mara Ashgrove', troops: 90, arriveAt: s.now + 300_000 }];
    const t = threats(s).find((x) => x.id === 'dome:r2')!;
    expect(t.from).toEqual({ X: 140, Y: 430 });
    expect(t.dome).toBe('rd:u_att');
  });
});
