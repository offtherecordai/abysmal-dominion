// Dispatch screens (dredge, guard, attack): three hero slots with the Lead first, big troop rows, presets, a launch
// button carrying the travel time, and a badge pill that only shows your own Covenant badges.
// Also: Covenant screens never show "Rank" or R1–R5 to players.
import { describe, expect, it } from 'vitest';
import { runCommand } from '../src/core/commands';
import { bestHeroes } from '../src/core/actions';
import { newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { TROOP_CLASSES } from '../src/data/troops';
import { equalSquad, marchComposer, nodeDetail, troopStep } from '../src/ui/command';
import { covenantView } from '../src/ui/screens';
import type { UiState } from '../src/ui/types';

const T0 = 1_700_000_000_000;
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a });
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const fleet = () => {
  const s = newGame(T0);
  s.tutorial.done = true;
  advance(s, T0 + 1000);
  Object.assign(s.troops, { ironclad: 400, rifleman: 250, sapper: 120, rally: 3 });
  return s;
};
const ui = (s: GameState, over: Partial<UiState> = {}) => ({
  tab: 'map', net: null, forms: { covName: '', covTag: '', rename: '', domeName: '', chat: '' }, board: 'power', covTab: 'members', covDoctrine: 'torpedo',
  rallyJoin: null, march: { ironclad: 100, rifleman: 40, sapper: 0, rally: 0 }, marchHeroes: bestHeroes(s, 2), ...over,
}) as unknown as UiState;

describe('dispatch composer', () => {
  it('three hero slots, Lead first, with the presets and big troop rows', () => {
    const s = fleet(), u = ui(s);
    const html = marchComposer(s, u, { act: 'gather', target: 'x', travel: 120, label: 'Dredge' });
    expect(html.match(/class="mc-slot[ "]/g)?.length).toBe(3);
    expect(html.indexOf('mc-slot lead')).toBeLessThan(html.indexOf('mc-slot"'));
    expect(html).toContain('data-act="marchclear"');
    expect(html).toContain('data-act="marchauto"');
    expect(html).toContain('data-act="marchequal"');
    expect(html.match(/data-act="marchstep"/g)?.length).toBe(TROOP_CLASSES.length * 2);
    expect(html.match(/data-input="march"/g)?.length).toBe(TROOP_CLASSES.length);
    expect(text(html)).toMatch(/100 \/400/);
    // The primary button carries the travel time.
    expect(html).toMatch(/class="btn mc-go"[^>]*><b>Dredge<\/b><small>⏱ [^<]+<\/small>/);
  });
  it('cuts the paragraphs and never says "garrison"', () => {
    const s = fleet(), u = ui(s), n = s.gather!.nodes[0]!;
    const html = nodeDetail(s, u, n.id);
    expect(html).not.toMatch(/<p class="meta">/);
    expect(text(html)).not.toMatch(/garrison/i);
    expect(text(marchComposer(s, u, { act: 'guard', target: 'd', travel: 60, label: 'Dispatch Picket Fleet' }))).not.toMatch(/garrison/i);
  });
  it('Equalize keeps within capacity and what is docked', () => {
    const s = fleet();
    const q = equalSquad(s, 300);
    const total = TROOP_CLASSES.reduce((a, c) => a + q[c], 0);
    expect(total).toBe(300);
    for (const c of TROOP_CLASSES) expect(q[c]).toBeLessThanOrEqual(s.troops[c]);
    expect(q.rally).toBe(3);
    expect(q.ironclad).toBe(q.rifleman);
    expect(q.rifleman).toBe(q.sapper);
    expect(equalSquad(s, 10_000)).toEqual({ ...s.troops });
    expect(equalSquad(s, 5, 1).rally).toBeGreaterThanOrEqual(1);
    expect(troopStep(400)).toBe(20);
    expect(troopStep(3)).toBe(1);
  });
  it('the badge pill shows only your own relevant badges, and only inside a Covenant', () => {
    const s = fleet(), u = ui(s);
    expect(marchComposer(s, u, { act: 'gather', target: 'x', label: 'Dredge' })).not.toContain('mc-badges');
    expect(run(s, 'covfound', 'Founding Fathers USA', 'FFUS').ok).toBe(true);
    expect(run(s, 'covbadge', 'you', 'dredger', true).ok).toBe(true);
    expect(run(s, 'covbadge', 'you', 'priceless', true).ok).toBe(true);
    const n = s.gather!.nodes[0]!;
    const dredge = marchComposer(s, u, { act: 'gather', target: n.id, label: 'Dredge', node: n });
    expect(dredge).toContain('mc-badges');
    expect(dredge).toContain('+15%');
    expect(dredge).not.toContain('+25%');
    const attack = marchComposer(s, u, { act: 'attacktile', target: 't', label: 'Assault' });
    expect(attack).toContain('+25%');
    expect(attack).not.toContain('+15%');
  });
});

describe('no ranks on Covenant screens', () => {
  it('members, flags and Warlord pages never show "Rank" or R1–R5', () => {
    const s = fleet();
    expect(run(s, 'covfound', 'Founding Fathers USA', 'FFUS').ok).toBe(true);
    for (const covPage of ['members', 'flags', 'charter'] as const) {
      const t = text(covenantView(s, ui(s, { tab: 'covenant', covTop: 'mine', covTab: covPage === 'members' ? 'members' : covPage, covPage } as Partial<UiState>)));
      expect(t).not.toMatch(/\bRank\b/i);
      expect(t).not.toMatch(/\bR[1-5]\b/);
    }
  });
});
