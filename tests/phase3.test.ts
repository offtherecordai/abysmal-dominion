import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import { joinCovenant } from '../src/core/covenant';
import { COVENANTS } from '../src/data/covenant';
import { KRAKEN_COV_MILES, LURE, OUTPOSTS } from '../src/data/territory';
import { bastionOf, huntSite, terr } from '../src/core/accord';
import { huntMilestones, krakenStart, nextKraken } from '../src/core/territory';
import { heldOutposts, outpostList, outpostPct } from '../src/core/outposts';
import { gatherBonus, marchTravel } from '../src/core/economy';
import { PASS_DAYS, XP_PER_LEVEL, passEndsAt, passLevel, passReady } from '../src/monetization/seasonPass';
import { FREE_SCAN_MS, freeScanReady, freeScansReady } from '../src/core/heroes';
import * as Ar from '../src/core/ops/crucible';

const HOUR = 3_600_000, DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 11, 6, 9);
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a } as never);
function game(t = T0): GameState {
  const s = newGame(t); advance(s, t);
  s.tutorial = { ...s.tutorial, done: true };
  advance(s, t);
  for (const c of ['ironclad', 'rifleman', 'sapper', 'rally'] as const) s.troops[c] = 2000;
  return s;
}

describe('Kraken Hunt', () => {
  it('surfaces on its own every 48 hours at 19:00 UTC for 30 minutes, at the Bastion when there is no Lure', () => {
    const k = krakenStart(T0);
    expect(new Date(k).getUTCHours()).toBe(19);
    expect(nextKraken(T0) - k).toBe(48 * HOUR);
    const s = game();
    joinCovenant(s, COVENANTS[0].id);
    advance(s, s.now);
    expect(bastionOf(s)).toBeTruthy();
    expect(huntSite(s)).toBeTruthy();
    const at = nextKraken(s.now);
    advance(s, at + 60_000);
    const h = terr(s)!.lure.hunt!;
    expect(h).toBeTruthy();
    expect(h.auto).toBe(true);
    expect(h.endAt).toBe(at + LURE.huntMs);
  });
  it('pays every reached milestone the moment the 30 minutes end', () => {
    const s = game();
    joinCovenant(s, COVENANTS[0].id);
    advance(s, s.now);
    const at = nextKraken(s.now);
    advance(s, at + 60_000);
    const crystals = s.crystals;
    advance(s, at + LURE.huntMs + 60_000);
    const h = terr(s)!.lure.hunt!;
    expect(h.over).toBe(true);
    const m = huntMilestones(h);
    // The other members strip 7% every five minutes: six rallies, 42%, reach the 25% milestone.
    expect(m.cov).toBeGreaterThanOrEqual(1);
    expect(h.paid).toEqual({ cov: m.cov, mine: 0 });
    expect(s.crystals).toBeGreaterThanOrEqual(crystals + (KRAKEN_COV_MILES[0].reward.find((g) => g.type === 'crystals') as { amount: number }).amount);
    // Paid once only.
    const c2 = s.crystals;
    advance(s, at + LURE.huntMs + 10 * 60_000);
    expect(s.crystals).toBe(c2);
  });
});

describe('Trench Outposts', () => {
  it('six outposts, each a different stronghold, and their buffs apply only while held', () => {
    const s = game();
    const list = outpostList(s);
    expect(list).toHaveLength(OUTPOSTS.length);
    expect(new Set(list.map((x) => x.tile.id)).size).toBe(OUTPOSTS.length);
    expect(heldOutposts(s)).toHaveLength(0);
    const dredge0 = gatherBonus(s), march0 = marchTravel(s, 1000);
    const north = list.find((x) => x.def.buff === 'dredgePct')!, east = list.find((x) => x.def.buff === 'marchPct')!;
    north.tile.owner = 'player'; east.tile.owner = 'player';
    expect(outpostPct(s, 'dredgePct')).toBe(10);
    expect(outpostPct(s, 'marchPct')).toBe(5);
    expect(gatherBonus(s)).toBe(dredge0 + 10);
    expect(marchTravel(s, 1000)).toBeLessThan(march0);
  });
});

describe('Abyssal Pass', () => {
  it('fills from Daily Activity, claims every reached tier at once, and only pays Premium once unlocked', () => {
    const s = game();
    s.seasonPass.xp = 3 * XP_PER_LEVEL + 10;
    expect(passLevel(s.seasonPass.xp)).toBe(3);
    expect(passReady(s)).toBe(3);
    expect(run(s, 'passclaimall').ok).toBe(true);
    expect(s.seasonPass.claimedFree).toEqual([1, 2, 3]);
    expect(s.seasonPass.claimedPremium).toEqual([]);
    expect(run(s, 'passclaimall').ok).toBe(false);
    s.seasonPass.premium = true;
    expect(passReady(s)).toBe(3);
    expect(run(s, 'passclaimall').ok).toBe(true);
    expect(s.seasonPass.claimedPremium).toEqual([1, 2, 3]);
  });
  it('an older save gets a full 30 days; at the end, anything unclaimed is paid before the new season starts', () => {
    const s = game();
    delete s.seasonPass.endsAt;
    s.seasonPass.startedAt = s.now - 90 * DAY;
    const end = passEndsAt(s);
    expect(end).toBe(s.now + PASS_DAYS * DAY);
    s.seasonPass.xp = 2 * XP_PER_LEVEL;
    s.seasonPass.premium = true;
    const keys = s.goldKeys + s.silverKeys;
    advance(s, end + HOUR);
    expect(s.seasonPass.season).toBe(2);
    expect(s.seasonPass.xp).toBe(0);
    expect(s.seasonPass.premium).toBe(false);
    expect(s.goldKeys + s.silverKeys).toBeGreaterThanOrEqual(keys);
    const back = deserialize(serialize(s))!;
    expect(back.seasonPass.endsAt).toBe(s.seasonPass.endsAt);
  });
});

describe('Timed free Relay Signals', () => {
  it('a free Standard Signal every 8 hours and an Elite Signal every 48 hours', () => {
    const s = game();
    expect(freeScansReady(s)).toBe(2);
    const keys = [s.silverKeys, s.goldKeys];
    const r = run(s, 'recruitfree', 'silver') as { ok: boolean; scans?: unknown[] };
    expect(r.ok).toBe(true); expect(r.scans).toHaveLength(1);
    expect([s.silverKeys, s.goldKeys]).toEqual(keys);
    expect(freeScanReady(s, 'silver')).toBe(false);
    expect(run(s, 'recruitfree', 'silver').ok).toBe(false);
    expect(run(s, 'recruitfree', 'gold').ok).toBe(true);
    s.now += FREE_SCAN_MS.silver;
    expect(freeScanReady(s, 'silver')).toBe(true);
    expect(freeScanReady(s, 'gold')).toBe(false);
    s.now += FREE_SCAN_MS.gold;
    expect(freeScansReady(s)).toBe(2);
  });
});

describe('Crucible', () => {
  it('four rivals and a free Refresh every 5 seconds; the shop sells Rig materials and Oxygen', () => {
    const s = game();
    expect(Ar.botOpponents(s)).toHaveLength(4);
    expect(Ar.REFRESH_MS).toBe(5_000);
    expect(Ar.CRUCIBLE_SHOP.some((x) => x.grants.some((g) => g.type === 'material' && g.id === 'rigPlating'))).toBe(true);
    expect(Ar.CRUCIBLE_SHOP.some((x) => x.grants.some((g) => g.type === 'batteryCells'))).toBe(true);
  });
});
