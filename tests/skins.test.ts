import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { DOME_SKINS } from '../src/data/dome';

describe('dome skin paintings', () => {
  it('every Shop skin has its painting and thumbnail on disk, with its real size', () => {
    // Every painted skin, the Creator's Citadel included (it is never in the Shop, but its art must be on disk).
    const painted = DOME_SKINS.filter((k) => k.source !== 'exclusive');
    expect(painted.length).toBe(10);
    for (const k of painted) {
      expect(k.art, k.id).toBeTruthy();
      expect(existsSync(`public/sprites/skins/${k.art!.file}.webp`), k.id).toBe(true);
      expect(existsSync(`public/sprites/skins/${k.art!.file}_thumb.webp`), k.id).toBe(true);
      expect(k.art!.w).toBeGreaterThan(400); expect(k.art!.h).toBeGreaterThan(400);
    }
  });
  it('keeps every save-file skin id (renaming one would lose what players own)', () => {
    const ids = DOME_SKINS.map((k) => k.id);
    for (const id of ['default', 'leviathan_bone', 'abyssal_ember', 'glacier_tide', 'sovereign_gold', 'magmacore_eclipse', 'abyssal_citadel', 'leviathan_bastion', 'void_spire', 'warden_aegis']) expect(ids.includes(id), id).toBe(true);
  });
});
