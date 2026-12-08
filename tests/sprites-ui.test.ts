import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { spriteFallback } from '../src/ui/html';
import { MATERIALS } from '../src/data/materials';

const UI = ['sq_scout', 'sq_striker', 'sq_sentinel', 'sq_rally', 'crate_closed', 'crate_open',
  'cur_crystal', 'cur_pearl', 'cur_hydro', 'cur_beacon_standard', 'cur_beacon_deep', 'cur_biotag',
  ...[25, 50, 75, 100].flatMap((p) => [`chest_${p}`, `chest_${p}_open`]),
  'badge_sublevel', 'badge_magmacore', 'badge_covenant', 'icon_drydock',
  ...Object.values(MATERIALS).map((m) => m.art),
  'cons_battery_cell', 'cons_battery_pack', 'cons_skill_manual', 'cons_combat_manual', 'cons_pulse_filament',
  'cons_ghost_veil', 'cons_searchlight_charge', 'chest_chapter', 'chest_chapter_open',
  'res_ore', 'res_gas', 'res_kelp', 'res_alloy', 'res_isotope',
  'cons_core_fuel_cell', 'cons_sortie_manual', 'cons_gear_blueprint', 'cons_teleport_exact', 'cons_teleport_random',
  'act_hunt', 'act_rally', 'act_assault', 'act_scout', 'act_raid', 'act_dredge', 'act_defend', 'act_help', 'act_repair', 'act_build',
  'act_research', 'icon_lock', 'icon_wait', 'icon_alert', 'icon_mail', 'act_store', 'act_depths', 'act_crucible', 'act_rescue', 'act_bastion', 'act_lure', 'act_pin', 'act_behemoth', 'icon_reports', 'icon_motd', 'icon_milestone', 'node_elite', 'node_vent', 'node_blackbox', 'node_boss',
  'prem_gear_chest', 'prem_relic_pass', 'prem_deep_sea_pass', 'prem_supply_card', 'prem_supply_card_elite', 'prem_builder_drone', 'prem_prestige'];
const MAP = ['map_sub_hostile', 'map_sub_hostile_rally', 'map_sub_tether'];
/** A webp with an alpha channel: RIFF/WEBP header, and either a VP8L (lossless) stream or a VP8X header with its alpha flag set. */
const webpHasAlpha = (b: Buffer) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'
  && (b.toString('ascii', 12, 16) === 'VP8L' || (b.toString('ascii', 12, 16) === 'VP8X' && (b[20] & 0x10) !== 0));

describe('UI and map sprites', () => {
  it.each(UI.map((k) => join('public/sprites/ui', `${k}.webp`)).concat(MAP.map((k) => join('public/sprites', `${k}.webp`))))('%s exists with alpha', (f) => {
    expect(existsSync(f)).toBe(true);
    expect(webpHasAlpha(readFileSync(f))).toBe(true);
  });
  it('every uiSprite key used in source has a file', () => {
    const src = ['src/ui/catchup.ts', 'src/ui/fleet.ts', 'src/ui/hud.ts', 'src/ui/screens.ts', 'src/main.ts'].map((f) => readFileSync(f, 'utf8')).join('\n');
    const literal = [...src.matchAll(/uiSprite\('([a-z0-9_]+)'\)/g)].map((m) => m[1]);
    const have = new Set(readdirSync('public/sprites/ui').map((f) => f.replace(/\.(webp|png)$/, '')));
    expect(literal.length).toBeGreaterThan(0);
    for (const k of literal) expect(have.has(k), k).toBe(true);
    for (const k of UI) expect(have.has(k), k).toBe(true);
  });
  it('a broken sprite falls back webp → png → flat sprites folder, then gives up', () => {
    const u = '/sprites/ui/cur_pearl.webp';
    const tried = [u];
    const steps: string[] = [];
    for (let n = spriteFallback(u, tried); n; n = spriteFallback(u, tried)) { steps.push(n); tried.push(n); }
    expect(steps).toEqual(['/sprites/ui/cur_pearl.png', '/sprites/cur_pearl.webp', '/sprites/cur_pearl.png']);
    expect(spriteFallback('/sprites/map_sub_tether.png', ['/sprites/map_sub_tether.png'])).toBeNull();
  });
});
