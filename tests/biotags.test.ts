import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import { applyGrant } from '../src/core/grants';
import { convertBlanks, heroStats, heroTagName, isRecruited, promote, promoteCost, recruitHero, relayScan } from '../src/core/heroes';
import { HEROES, HERO_BY_ID, MAX_STEP, PITY, SCAN_TABLE, STARTER_HEROES, UNLOCK_TAGS, rankOf } from '../src/data/heroes';
import { milestone, stageDef } from '../src/data/sublevel';
import { cargoFor } from '../src/core/ops/freighterEscort';
import { DAILY_PAYOUT, covenantPayout, cyclePayout, podReward } from '../src/core/systems/trenchDirective';
import type { Grant } from '../src/monetization/catalog';

const T0 = Date.UTC(2026, 11, 6, 9);
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a });
function game(): GameState { const s = newGame(T0); advance(s, T0); return s; }
const recruited = (s: GameState) => Object.values(s.heroes).filter(isRecruited).map((h) => h.id).sort();

describe('BioTags: recruiting', () => {
  it('a new save holds only two heroes: a Hullguard in front and a Spearhead behind', () => {
    const s = game();
    expect(recruited(s)).toEqual([...STARTER_HEROES].sort());
    expect(HERO_BY_ID.bram.specialty).toBe('ironclad');
    expect(HERO_BY_ID.rory.specialty).toBe('rifleman');
    expect(heroTagName('bram')).toBe('Krag BioTag');
    expect(heroTagName('rory')).toBe('Shaw BioTag');
  });

  it('recruiting costs 10 Standard, 20 Veteran or 40 Apex BioTags', () => {
    const s = game();
    expect(UNLOCK_TAGS).toEqual({ rare: 10, epic: 20, mythic: 40 });
    for (const [id, need] of [['orin', 10], ['mara', 20], ['caspian', 40]] as const) {
      applyGrant(s, { type: 'bioSignatures', heroId: id, amount: need - 1 });
      expect(recruitHero(s, id).ok).toBe(false);
      applyGrant(s, { type: 'bioSignatures', heroId: id, amount: 2 });
      expect(run(s, 'herorecruit', id).ok).toBe(true);
      expect(s.heroes[id]).toMatchObject({ stars: 1, step: 0, signatures: 1 });
      expect(run(s, 'herorecruit', id).ok).toBe(false);
    }
  });

  it('Blank BioTags turn into BioTags of a hero of the same grade only', () => {
    const s = game();
    s.blankTags = { rare: 5, epic: 0, mythic: 0 };
    expect(convertBlanks(s, 'mara', 1).ok).toBe(false); // Veteran hero, Standard blanks
    expect(run(s, 'heroblank', 'orin', 5).ok).toBe(true);
    expect(s.heroes.orin.signatures).toBe(5);
    expect(s.blankTags.rare).toBe(0);
    expect(run(s, 'heroblank', 'orin', 1).ok).toBe(false);
  });
});

describe('Clearance Ranks', () => {
  it('25 promotions: I→II 50, II→III 100, III→IV 200, IV→V 300 BioTags, then Rank V\'s own tiers', () => {
    const s = game(), h = s.heroes.rory!;
    const spent: number[] = [];
    while (promoteCost(h) != null) { const c = promoteCost(h)!; h.signatures = c; expect(promote(s, 'rory').ok).toBe(true); spent.push(c); }
    expect(spent).toHaveLength(MAX_STEP);
    const sum = (a: number, b: number) => spent.slice(a, b).reduce((x, y) => x + y, 0);
    expect([sum(0, 5), sum(5, 10), sum(10, 15), sum(15, 20)]).toEqual([50, 100, 200, 300]);
    expect(h.stars).toBe(5);
    expect(promote(s, 'rory').ok).toBe(false);
  });

  it('ranks change every five sub-tiers, and each sub-tier adds attack, defense and Sortie Power', () => {
    const s = game(), h = s.heroes.bram!;
    const before = heroStats(h);
    h.signatures = 1000;
    const ranks: boolean[] = [];
    for (let i = 0; i < 6; i++) { const r = promote(s, 'bram'); if (r.ok) ranks.push(r.rankUp); }
    expect(ranks).toEqual([false, false, false, false, true, false]);
    expect(h.stars).toBe(2);
    expect(rankOf(h.step)).toBe(2);
    const after = heroStats(h);
    expect(after.attack).toBeGreaterThan(before.attack);
    expect(after.defense).toBeGreaterThan(before.defense);
    expect(after.rankSortie).toBeCloseTo(6 * 0.4);
  });

  it('saves from the star system keep their rank and stats; universal BioTags become Standard Blank BioTags', () => {
    const s = game();
    s.heroes.mara = { id: 'mara', stars: 3, step: 0, level: 20, xp: 0, signatures: 7, skills: [2, 2, 2], gear: {} };
    const raw = JSON.parse(serialize(s));
    delete raw.heroes.mara.step; delete raw.blankTags; raw.universalSignatures = 12;
    const back = deserialize(JSON.stringify(raw))!;
    expect(back.heroes.mara).toMatchObject({ stars: 3, step: 10, signatures: 7 });
    expect(back.blankTags).toEqual({ rare: 12, epic: 0, mythic: 0 });
    expect(back.universalSignatures).toBe(0);
    expect(deserialize(serialize(back))!.blankTags.rare).toBe(12); // not counted twice
  });

  it('`herostar` from older apps still recruits or promotes', () => {
    const s = game();
    s.heroes.rory!.signatures = 10;
    expect(run(s, 'herostar', 'rory').ok).toBe(true);
    expect(s.heroes.rory!.step).toBe(1);
  });
});

describe('Sonar Relay', () => {
  it('published odds sum to 100% for both Relay Beacons', () => {
    for (const k of ['silver', 'gold'] as const) expect(SCAN_TABLE[k].reduce((a, e) => a + e.pct, 0)).toBeCloseTo(100);
  });
  it('a scan spends a Beacon and yields BioTags, manuals, plating, blanks or a recruit', () => {
    const s = game();
    s.silverKeys = 20;
    const r = run(s, 'recruit', 'silver', 10);
    expect(r.ok).toBe(true);
    expect(r.scans).toHaveLength(10);
    expect(s.silverKeys).toBe(10);
    expect(r.scans!.every((x) => ['tags', 'manuals', 'plating', 'blank', 'hero'].includes(x.kind))).toBe(true);
  });
  it('Standard Beacons guarantee Veteran BioTags every 10 scans; Deep-Pulse an Apex recruit by scan 30', () => {
    const s = game();
    s.silverKeys = PITY.silverEpic;
    const a = Array.from({ length: PITY.silverEpic }, () => relayScan(s, 'silver')!);
    expect(a.some((x) => x.rarity === 'epic' || x.rarity === 'mythic')).toBe(true);
    s.goldKeys = PITY.goldMythic;
    const b = Array.from({ length: PITY.goldMythic }, () => relayScan(s, 'gold')!);
    expect(b.some((x) => x.kind === 'hero' && x.rarity === 'mythic')).toBe(true);
  });
  it('a direct recruit of a hero you already command becomes their full recruit cost in BioTags', () => {
    const s = game();
    for (const h of HEROES) s.heroes[h.id] = { id: h.id, stars: 1, step: 0, level: 1, xp: 0, signatures: 0, skills: [1, 1, 1], gear: {} };
    s.goldKeys = PITY.goldMythic;
    const hit = Array.from({ length: PITY.goldMythic }, () => relayScan(s, 'gold')!).find((x) => x.kind === 'hero')!;
    expect(hit.converted).toBe(true);
    expect(hit.amount).toBe(UNLOCK_TAGS[hit.rarity!]);
  });
  it('the first session no longer hands out a roster: the opening chapter\'s Beacons add at most a rare direct recruit', () => {
    const s = game();
    s.silverKeys += 3; s.goldKeys += 1; // the opening chapter's Beacons, generously
    run(s, 'recruit', 'silver', 4); run(s, 'recruit', 'gold', 1);
    expect(recruited(s).length).toBeLessThanOrEqual(3);
  });
});

describe('drops', () => {
  const tagAmounts = (gs: Grant[]) => gs.filter((g) => g.type === 'tagDraw' || g.type === 'blankTags' || g.type === 'bioSignatures').map((g) => (g as { amount: number }).amount);
  const within = (gs: Grant[]) => tagAmounts(gs).every((n) => n >= 1 && n <= 3);
  it('Sub-Level Push stages and milestones drop 1-3 BioTags', () => {
    for (let g = 1; g <= 200; g++) expect(within(stageDef(g).firstClear), `stage ${g}`).toBe(true);
    for (let g = 10; g <= 200; g += 10) { const m = milestone(g); expect(within(m.free) && within(m.pass), `milestone ${g}`).toBe(true); expect(tagAmounts(m.free).length).toBeGreaterThan(0); }
  });
  it('Freighter Escort and Trench Directive chests drop 1-3 BioTags', () => {
    for (const t of [0, 1, 2] as const) for (const lv of [1, 15, 30]) { const c = cargoFor(t, lv, 7); expect(within(c)).toBe(true); expect(tagAmounts(c).length).toBeGreaterThan(0); }
    for (let p = 0; p < 5; p++) for (let t = 0; t < 3; t++) { expect(within(podReward(p, t))).toBe(true); expect(tagAmounts(podReward(p, t)).length).toBeGreaterThan(0); }
    for (const [, g] of DAILY_PAYOUT) expect(within(g)).toBe(true);
    for (const r of [1, 2, 5, 50]) { expect(within(cyclePayout(3, r, 1))).toBe(true); expect(within(covenantPayout(3, r))).toBe(true); }
  });
  it('a random-hero BioTag drop lands on one hero', () => {
    const s = game();
    const before = Object.values(s.heroes).reduce((a, h) => a + h.signatures, 0);
    applyGrant(s, { type: 'tagDraw', rarity: 'rare', amount: 2 });
    expect(Object.values(s.heroes).reduce((a, h) => a + h.signatures, 0)).toBe(before + 2);
  });
});
