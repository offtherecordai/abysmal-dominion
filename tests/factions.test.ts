import { describe, expect, it } from 'vitest';
import { HEROES } from '../src/data/heroes';
import { FACTIONS, FACTION_CHAMPIONS, FACTION_OF } from '../src/data/factions';
import { counterEdge, factionProgress, setBonus, standing } from '../src/core/factions';
import { newGame, type HeroState } from '../src/core/state';
import { armyMods } from '../src/core/actions';
import { armyPower } from '../src/core/combat';

const hero = (id: string): HeroState => ({ id, stars: 1, step: 0, level: 1, xp: 0, signatures: 0, skills: [1, 1, 1], gear: {} });

describe('Hero factions', () => {
  it('every hero belongs to exactly one faction: five apiece, plus one champion each', () => {
    for (const h of HEROES) expect(FACTION_OF[h.id], h.id).toBeTruthy();
    for (const f of FACTIONS) expect(Object.values(FACTION_OF).filter((x) => x === f.id)).toHaveLength(6);
    for (const f of FACTIONS) expect(Object.values(FACTION_CHAMPIONS).filter((x) => x === f.id)).toHaveLength(1);
  });
  it('a commander who had a whole faction keeps its standing when the champions arrive', () => {
    const s = newGame(Date.now());
    for (const id of ['vex', 'mara', 'cassia', 'rory', 'dagny']) s.heroes[id] = hero(id);
    expect(standing(s).complete).toContain('rift');
    expect(factionProgress(s, 'rift')).toMatchObject({ have: 5, of: 5 });
    expect(setBonus(['sable', 'vex']).attack).toBe(5); // a champion still counts for the fleet set
  });
  it('two of a faction give its set, three the full set; mixed fleets give none', () => {
    expect(setBonus(['vex', 'mara']).attack).toBe(5);
    expect(setBonus(['vex', 'mara', 'cassia']).attack).toBe(10);
    expect(setBonus(['vex', 'gideon', 'caspian'])).toMatchObject({ attack: 0, defense: 0, faction: null });
    expect(setBonus(['caspian', 'orin']).march).toBeGreaterThan(0);
  });
  it('counters run Rift → Drowned → Brass → Tideborn → Rift, and only between hero fleets of different factions', () => {
    expect(counterEdge([hero('vex'), hero('mara')], [hero('gideon'), hero('silas')])).toEqual({ a: 6, d: 0 });
    expect(counterEdge([hero('gideon')], [hero('hadrian')])).toEqual({ a: 6, d: 0 });
    expect(counterEdge([hero('hadrian')], [hero('caspian')])).toEqual({ a: 6, d: 0 });
    expect(counterEdge([hero('caspian')], [hero('vex')])).toEqual({ a: 6, d: 0 });
    expect(counterEdge([hero('vex')], [hero('caspian')])).toEqual({ a: 0, d: 6 });
    expect(counterEdge([hero('vex')], [])).toEqual({ a: 0, d: 0 });
  });
  it('a full Rift set makes a fleet hit harder; collecting a whole faction gives its standing bonus to every fleet', () => {
    const s = newGame(1_700_000_000_000, 7);
    for (const id of ['vex', 'mara', 'cassia', 'rory', 'dagny']) s.heroes[id] = hero(id);
    const squad = { ironclad: 100, rifleman: 100, sapper: 100, rally: 0 };
    const set = armyPower(squad, armyMods(s, ['vex', 'mara', 'cassia'])), mixed = armyPower(squad, armyMods(s, ['vex', 'mara']));
    expect(set).toBeGreaterThan(mixed);
    expect(standing(s).complete).toEqual(['rift']);
    expect(armyMods(s, []).attackPct).toBeGreaterThanOrEqual(2);
  });
});

describe('Saved fleet formations', () => {
  it('saves heroes (recruited only) and sub counts into three slots', async () => {
    const { runCommand } = await import('../src/core/commands');
    const s = newGame(1_700_000_000_000, 9);
    s.heroes.vex = hero('vex');
    expect(runCommand(s, { t: 'formsave', a: [1, ['vex', 'nobody'], { ironclad: 20, rifleman: 10, sapper: 0, rally: 0 }] }).ok).toBe(true);
    expect(s.formations?.[1]).toEqual({ heroes: ['vex'], squad: { ironclad: 20, rifleman: 10, sapper: 0, rally: 0 } });
    expect(s.formations?.[0]).toBeNull();
    expect(runCommand(s, { t: 'formsave', a: [5, [], {}] }).ok).toBe(false);
  });
});

describe('Favourite heroes and kit swap', () => {
  it('pins and unpins a favourite; unknown ids are refused', async () => {
    const { runCommand } = await import('../src/core/commands');
    const s = newGame(1_700_000_000_000, 9);
    expect(runCommand(s, { t: 'herofav', a: ['vex'] }).ok).toBe(true);
    expect(s.favHeroes).toEqual(['vex']);
    runCommand(s, { t: 'herofav', a: ['vex'] });
    expect(s.favHeroes).toEqual([]);
    expect(runCommand(s, { t: 'herofav', a: ['nobody'] }).ok).toBe(false);
  });
  it('swaps every gear slot between two recruited heroes, nothing lost or duplicated', async () => {
    const { runCommand } = await import('../src/core/commands');
    const s = newGame(1_700_000_000_000, 9);
    s.heroes.vex = { ...hero('vex'), gear: { harpoon: { level: 30, stars: 2 } } } as HeroState;
    s.heroes.mara = { ...hero('mara'), gear: { helm: { level: 5, stars: 0 } } } as HeroState;
    const armory = s.armory.length;
    expect(runCommand(s, { t: 'gearswap', a: ['vex', 'mara'] }).ok).toBe(true);
    expect(s.heroes.vex.gear).toEqual({ helm: { level: 5, stars: 0 } });
    expect(s.heroes.mara.gear).toEqual({ harpoon: { level: 30, stars: 2 } });
    expect(s.armory.length).toBe(armory);
    expect(runCommand(s, { t: 'gearswap', a: ['vex', 'vex'] }).ok).toBe(false);
  });
});

describe('Sparring Deck (shared hero training)', () => {
  it('banks XP for up to three heroes, faster together, capped three levels below the best commander', async () => {
    const { runCommand } = await import('../src/core/commands');
    const Sp = await import('../src/core/sparring');
    const s = newGame(1_700_000_000_000, 9);
    s.heroes.vex = { ...hero('vex'), level: 30, stars: 3 } as HeroState;
    s.heroes.mara = { ...hero('mara'), level: 5, stars: 3 } as HeroState;
    s.heroes.cassia = { ...hero('cassia'), level: 26, stars: 3 } as HeroState;
    expect(runCommand(s, { t: 'sparset', a: [['mara', 'cassia', 'vex', 'nobody']] }).ok).toBe(false);
    expect(runCommand(s, { t: 'sparset', a: [['mara', 'cassia']] }).ok).toBe(true);
    s.now += 20 * 3_600_000; // banking stops at 12 h
    expect(Sp.sparBanked(s)).toBe(Math.floor(12 * 400 * 1.25));
    expect(runCommand(s, { t: 'sparclaim', a: [] }).ok).toBe(true);
    expect(s.heroes.mara.level).toBeGreaterThan(5);
    expect(s.heroes.cassia.level).toBeLessThanOrEqual(27); // the mentor (Lv 30) caps sparring at 27
    expect(Sp.sparBanked(s)).toBe(0);
    expect(runCommand(s, { t: 'sparclaim', a: [] }).ok).toBe(false);
  });
});

describe('Battle stances', () => {
  it('Balanced changes nothing; Assault and Shield Wall trade attack and defence; Home Dome defence uses its own stance', async () => {
    const { runCommand } = await import('../src/core/commands');
    const s = newGame(1_700_000_000_000, 9);
    const base = armyMods(s, []);
    expect(runCommand(s, { t: 'stance', a: ['attack', 'assault'] }).ok).toBe(true);
    const a = armyMods(s, []);
    expect(a.attackPct - base.attackPct).toBe(8); expect(a.defensePct - base.defensePct).toBe(-6);
    expect(runCommand(s, { t: 'stance', a: ['defense', 'shield'] }).ok).toBe(true);
    expect(s.defStance).toBe('shield');
    expect(runCommand(s, { t: 'stance', a: ['attack', 'turtle'] }).ok).toBe(false);
    expect(runCommand(s, { t: 'stance', a: ['sideways', 'assault'] }).ok).toBe(false);
  });
});
