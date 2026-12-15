import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { newGame } from '../src/core/state';
import { CREATOR_SKIN, isCreator, obtainableSkins, sanitizeCreatorSkin, visibleSkins } from '../src/core/creator';
import { equipSkin } from '../src/core/actions';
import { applyGrants } from '../src/core/grants';
import { equippedSkin, unlockAllCosmetics } from '../src/core/profile';
import { DOME_SKINS } from '../src/data/dome';

// The Creator's Citadel is one of one, for ever (docs/COSMETIC_GUIDELINES.md). These tests guard that.
describe("The Creator's Citadel: nobody else can own, equip or receive it", () => {
  it('exists exactly once, and no other skin shares its art', () => {
    const c = DOME_SKINS.filter((k) => k.source === 'creator');
    expect(c.map((k) => k.id)).toEqual([CREATOR_SKIN]);
    expect(DOME_SKINS.filter((k) => k.art?.file === 'creators_citadel')).toHaveLength(1);
    expect(c[0].bonus).toBeUndefined(); // cosmetic only: no stats
  });
  it('a normal commander cannot equip it, be granted it, or get it from the owner tools', () => {
    const s = newGame(1_700_000_000_000, 1);
    expect(isCreator(s)).toBe(false);
    expect(equipSkin(s, CREATOR_SKIN).ok).toBe(false);
    applyGrants(s, [{ type: 'skin', skinId: CREATOR_SKIN } as never]);
    expect(s.skins.owned).not.toContain(CREATOR_SKIN);
    unlockAllCosmetics(s);
    expect(s.skins.owned).not.toContain(CREATOR_SKIN);
    expect(visibleSkins(s).some((k) => k.id === CREATOR_SKIN)).toBe(false);
    expect(obtainableSkins().some((k) => k.id === CREATOR_SKIN)).toBe(false);
  });
  it('an edited save that claims it is cleaned and shows the standard dome', () => {
    const s = newGame(1_700_000_000_000, 2);
    s.skins.owned.push(CREATOR_SKIN); s.skins.equipped = CREATOR_SKIN; (s as { isCreator?: boolean }).isCreator = false;
    expect(equippedSkin(s).id).toBe('default');
    sanitizeCreatorSkin(s);
    expect(s.skins.owned).not.toContain(CREATOR_SKIN);
    expect(s.skins.equipped).toBe('default');
  });
  it('no store product, pass, event, chest or live-ops file mentions it', () => {
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = `${d}/${n}`; return statSync(p).isDirectory() ? walk(p) : [p]; });
    const allowed = new Set(['src/core/creator.ts', 'src/data/dome.ts', 'src/ui/skinfx.ts']);
    const files = [...walk('src/monetization'), ...walk('src/data'), 'public/liveops.json'].filter((f) => /\.(ts|json)$/.test(f) && !allowed.has(f));
    for (const f of files) expect(readFileSync(f, 'utf8').includes('creators_citadel'), f).toBe(false);
  });
});

describe("The Creator's Citadel on the server", () => {
  it('belongs to the account id in CREATOR_USER_ID only (owner ids do not count), and other players see it', async () => {
    const { handleAct, handleLoad, setupLeaderboards } = await import('../server/src/game');
    const { FakeNakama, ctxFor } = await import('./fakeNakama');
    const logger = { info() {}, warn() {}, error() {}, debug() {} };
    const CREATOR = 'cccccccc-0000-4000-8000-00000000c0de', OWNER = 'aaaaaaaa-0000-4000-8000-0000000000a1', OTHER = 'bbbbbbbb-0000-4000-8000-0000000000b2';
    const env = { CREATOR_USER_ID: CREATOR, OWNER_USER_IDS: `${OWNER};${OTHER}` };
    const nk = new FakeNakama(); setupLeaderboards(nk, logger); const now = () => 1_700_000_000_000;
    for (const id of [CREATOR, OWNER, OTHER]) handleLoad(ctxFor(id, env), nk, now);
    const equip = (id: string) => handleAct(ctxFor(id, env), nk, JSON.stringify({ cmds: [{ t: 'equipskin', a: [CREATOR_SKIN] }] }), now);
    // An owner (admin) account cannot equip it.
    expect(equip(OWNER).results?.[0]?.ok).toBe(false);
    // The creator can, and is stamped as the creator on every request.
    const c = equip(CREATOR);
    expect(c.results?.[0]?.ok).toBe(true);
    expect(c.state.isCreator).toBe(true);
    expect(c.state.skins.equipped).toBe(CREATOR_SKIN);
    // A save that names it without being the creator's is cleaned on the next request.
    const o = handleLoad(ctxFor(OTHER, env), nk, now).state;
    expect(o.isCreator).toBe(false);
    expect(o.skins.owned).not.toContain(CREATOR_SKIN);
    // Without CREATOR_USER_ID nobody is the creator.
    expect(handleLoad(ctxFor(CREATOR, {}), nk, now).state.isCreator).toBe(false);
  });

  it('is published with the dome, so every client nearby draws it, and leaves the map when unequipped', async () => {
    const { registerDome, sectorDomes } = await import('../server/src/sectors');
    const reg = { domes: {} as Record<string, never>, version: '' } as never as Parameters<typeof registerDome>[0];
    const s = newGame(1_700_000_000_000, 9); (s as { isCreator?: boolean }).isCreator = true; s.skins.equipped = CREATOR_SKIN;
    registerDome(reg, 'creator', s, 1);
    const e = reg.domes.creator;
    expect(e.creator).toBe(true);
    expect(sectorDomes(reg, 'someone-else', [{ X: e.X, Y: e.Y }])[0]).toMatchObject({ id: 'creator', creator: true });
    s.skins.equipped = 'default';
    expect(registerDome(reg, 'creator', s, 2).changed).toBe(true);
    expect(reg.domes.creator.creator).toBeUndefined();
    // A non-creator save naming the skin is never published as the Citadel.
    const f = newGame(1_700_000_000_000, 10); f.skins.equipped = CREATOR_SKIN;
    registerDome(reg, 'faker', f, 3);
    expect(reg.domes.faker.creator).toBeUndefined();
  });
});
