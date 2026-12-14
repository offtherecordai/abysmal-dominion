/**
 * ABYSSAL DISCOVERY — dive with a flashlight camera into one of four zones and photograph what swims through the
 * dark. Drag the viewfinder; tap to snap (eight shots a dive). A photo is judged on how well the creature is centred,
 * how well it fills the frame, and how still it was: one to three stars. The Observation Catalogue keeps each
 * species' best photo; a species seen for the first time is a discovery. Rare species keep to deep zones, some only
 * at night (00:00–06:00 UTC) or in an Abyssal Pressure Storm. Each species catalogued adds +0.5% to all resource
 * production for good, and collection milestones pay chests.
 *
 * Deterministic and server-checked: creature paths come from the dive's seed (triangle-wave swimming, no engine
 * maths), the client records the viewfinder and its snaps, and `discrun` replays them to judge every photo.
 */
import type { Grant } from '../../monetization/catalog';
import { applyGrants } from '../grants';
import { boostGrants } from '../themeweek';
import { dayIndex, type GameState } from '../state';
import { stormActive } from '../storm';
import { eraLock, eraLockText } from '../eras';

export const DC_HZ = 30, DC_W = 100, DC_H = 160, DC_SECONDS = 60, DC_SHOTS = 8, DC_RUNS_PER_DAY = 6, DC_MAX_INPUTS = 4000;
export const VF_R = 16; // viewfinder radius
export const BONUS_PER_SPECIES = 0.5; // % resource production per species catalogued

export type Zone = 'shelf' | 'twilight' | 'midnight' | 'hadal';
export const ZONES: { id: Zone; name: string; depth: number; open: number }[] = [
  { id: 'shelf', name: 'Kelp Shelf', depth: 200, open: 0 },
  { id: 'twilight', name: 'Twilight Reach', depth: 800, open: 2 },
  { id: 'midnight', name: 'Midnight Core', depth: 3800, open: 5 },
  { id: 'hadal', name: 'Hadal Trench', depth: 10900, open: 8 },
];
export type Rarity = 'common' | 'uncommon' | 'rare' | 'legendary';
export type Condition = 'any' | 'night' | 'storm';
export interface Species { id: string; name: string; sprite: string; zone: Zone; rarity: Rarity; when: Condition; size: number; speed: number; lore: string }
export const SPECIES: Species[] = [
  { id: 'eel', name: 'Lantern Eel Shoal', sprite: 'beast_eel', zone: 'shelf', rarity: 'common', when: 'any', size: 13, speed: 16, lore: 'Lights its own path in rippling bands; schools follow the leader’s glow.' },
  { id: 'crab', name: 'Brine-Shell Crab', sprite: 'beast_crab', zone: 'shelf', rarity: 'common', when: 'any', size: 12, speed: 9, lore: 'Its shell crusts over with brine crystal as it ages.' },
  { id: 'jelly_bloom', name: 'Jelly Bloom', sprite: 'species/jelly_bloom', zone: 'shelf', rarity: 'uncommon', when: 'any', size: 15, speed: 6, lore: 'These drifting jellies gather in luminous shoals above the quiet trench floor.' },
  { id: 'maw', name: 'Maw Cluster', sprite: 'boss_maw_cluster', zone: 'twilight', rarity: 'uncommon', when: 'any', size: 15, speed: 8, lore: 'A colony of mouths sharing one hunger.' },
  { id: 'angler', name: 'Abyssal Angler', sprite: 'beast_angler', zone: 'twilight', rarity: 'uncommon', when: 'any', size: 14, speed: 12, lore: 'The lure is a lie of light; the teeth are not.' },
  { id: 'carrion', name: 'Carrion Crab', sprite: 'boss_carrion_crab', zone: 'twilight', rarity: 'rare', when: 'any', size: 16, speed: 7, lore: 'Follows fleets for the wrecks they leave.' },
  { id: 'sea_angels', name: 'Sea Angel Swarm', sprite: 'species/sea_angels', zone: 'twilight', rarity: 'common', when: 'any', size: 14, speed: 10, lore: 'Tiny translucent swimmers drift in loose swarms, their delicate wings beating through the cold water.' },
  { id: 'ghost_shark', name: 'Ghost Shark', sprite: 'species/ghost_shark', zone: 'twilight', rarity: 'rare', when: 'night', size: 15, speed: 13, lore: 'This elusive chimaera glides just above the seabed, searching for small buried prey.' },
  { id: 'wyrm', name: 'Vent-Crawler Wyrm', sprite: 'beast_wyrm', zone: 'midnight', rarity: 'uncommon', when: 'any', size: 15, speed: 14, lore: 'Basks in thermal vents and sheds scales of cooled magma.' },
  { id: 'anemone', name: 'Iron-Trap Anemone', sprite: 'boss_iron_trap_anemone', zone: 'midnight', rarity: 'rare', when: 'any', size: 16, speed: 5, lore: 'Its fronds close like a vault door on anything that touches them.' },
  { id: 'hydra', name: 'Trench Hydra', sprite: 'beast_leviathan', zone: 'midnight', rarity: 'rare', when: 'night', size: 18, speed: 10, lore: 'Rises from the Midnight Core only while the surface sleeps.' },
  { id: 'glass_squid', name: 'Glass Squid', sprite: 'species/glass_squid', zone: 'midnight', rarity: 'uncommon', when: 'any', size: 14, speed: 15, lore: 'Nearly invisible in the midnight currents, this squid flashes blue light when startled.' },
  { id: 'tube_worms', name: 'Vent Tube-Worm Colony', sprite: 'species/tube_worms', zone: 'midnight', rarity: 'common', when: 'any', size: 15, speed: 3, lore: 'Crimson plumes rise from pale tubes clustered around mineral-rich hydrothermal vents.' },
  { id: 'gulper_eel', name: 'Gulper Eel', sprite: 'species/gulper_eel', zone: 'hadal', rarity: 'rare', when: 'any', size: 17, speed: 9, lore: 'A patient hunter in the lightless depths, it opens its enormous mouth when prey wanders close.' },
  { id: 'kraken', name: 'Trench Kraken', sprite: 'map/kraken', zone: 'hadal', rarity: 'rare', when: 'any', size: 19, speed: 9, lore: 'Old enough to remember the first domes.' },
  { id: 'sentinel', name: 'Abyssal Sentinel', sprite: 'guardian_sentinel', zone: 'hadal', rarity: 'rare', when: 'any', size: 17, speed: 6, lore: 'Stands watch over ruins no one alive has entered.' },
  { id: 'synapse', name: 'Chained Synapse', sprite: 'boss_chained_synapse', zone: 'hadal', rarity: 'legendary', when: 'night', size: 18, speed: 8, lore: 'Its thoughts crackle along the chains that bind it.' },
  { id: 'void', name: 'Gluttonous Void', sprite: 'boss_gluttonous_void', zone: 'hadal', rarity: 'legendary', when: 'storm', size: 20, speed: 7, lore: 'Only a Pressure Storm stirs it from the trench floor.' },
  { id: 'colossus', name: 'Hadal Colossus', sprite: 'guardian_colossus', zone: 'hadal', rarity: 'legendary', when: 'any', size: 20, speed: 5, lore: 'A walking fortress of coral and iron. Few photos exist.' },
];
export const SPECIES_BY_ID = Object.fromEntries(SPECIES.map((x) => [x.id, x])) as Record<string, Species>;
const WEIGHT: Record<Rarity, number> = { common: 10, uncommon: 6, rare: 2.5, legendary: 0.8 };

function rnd(h: { s: number }): number {
  let t = (h.s = (h.s + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const tri = (t: number, period: number) => { const p = ((t % period) + period) % period / period; return p < 0.5 ? 4 * p - 1 : 3 - 4 * p; };

export interface Conditions { night: boolean; storm: boolean }
export interface Pass { id: number; species: string; t0: number; t1: number; y: number; dir: 1 | -1; scale: number; bob: number }
/** The dive's visitors: who swims through when, at what depth and distance. Conditions decide who may appear. */
export function buildDive(seed: number, zone: Zone, cond: Conditions): Pass[] {
  const rng = { s: seed | 0 }, zi = ZONES.findIndex((z) => z.id === zone);
  const pool = SPECIES.filter((x) => ZONES.findIndex((z) => z.id === x.zone) <= zi && (x.when === 'any' || (x.when === 'night' && cond.night) || (x.when === 'storm' && cond.storm)));
  const weightOf = (x: Species) => WEIGHT[x.rarity] * (x.zone === zone ? 2.2 : 0.6);
  const total = pool.reduce((a, x) => a + weightOf(x), 0);
  const passes: Pass[] = [];
  let t = 30, id = 0;
  while (t < DC_SECONDS * DC_HZ - 60) {
    let roll = rnd(rng) * total, sp = pool[0];
    for (const x of pool) { roll -= weightOf(x); if (roll <= 0) { sp = x; break; } }
    const scale = 0.7 + rnd(rng) * 0.6, dur = Math.round(((DC_W + sp.size * 2 * scale) / (sp.speed * (0.8 + rnd(rng) * 0.5))) * DC_HZ);
    passes.push({ id: id++, species: sp.id, t0: t, t1: t + dur, y: 28 + rnd(rng) * (DC_H - 56), dir: rnd(rng) < 0.5 ? 1 : -1, scale, bob: 2 + rnd(rng) * 5 });
    t += Math.round((1.4 + rnd(rng) * 2.8) * DC_HZ);
  }
  return passes;
}
/** Where a visitor is at a tick (null when it is not on stage), and how fast it moves. */
export function posOf(p: Pass, tick: number): { x: number; y: number; r: number; vx: number } | null {
  if (tick < p.t0 || tick > p.t1) return null;
  const sp = SPECIES_BY_ID[p.species], r = sp.size * p.scale, f = (tick - p.t0) / (p.t1 - p.t0);
  const x0 = -r, x1 = DC_W + r, x = p.dir === 1 ? x0 + (x1 - x0) * f : x1 - (x1 - x0) * f;
  return { x, y: p.y + p.bob * tri(tick + p.id * 13, 80), r, vx: ((x1 - x0) / (p.t1 - p.t0)) * p.dir * DC_HZ };
}
export interface Photo { tick: number; species: string | null; stars: number; quality: number }
/** Judge a snap: the best-framed visitor inside the viewfinder. */
export function judge(passes: Pass[], tick: number, vx: number, vy: number): Photo {
  let best: Photo = { tick, species: null, stars: 0, quality: 0 };
  for (const p of passes) {
    const at = posOf(p, tick); if (!at) continue;
    const dx = at.x - vx, dy = at.y - vy, d = Math.sqrt(dx * dx + dy * dy);
    if (d > VF_R + at.r * 0.4) continue;
    const centre = Math.max(0, 1 - d / VF_R);
    const fill = Math.max(0, 1 - Math.abs(at.r / VF_R - 0.75) / 0.75);
    const still = Math.max(0, 1 - Math.abs(at.vx) / 30);
    const q = Math.round((centre * 0.5 + fill * 0.3 + still * 0.2) * 100);
    if (q > best.quality) best = { tick, species: p.species, quality: q, stars: q >= 80 ? 3 : q >= 60 ? 2 : q >= 35 ? 1 : 0 };
  }
  return best;
}
export interface DiscInputs { aim: [number, number, number][]; snap: number[] }
export function replayDive(seed: number, zone: Zone, cond: Conditions, inp: DiscInputs): Photo[] {
  const passes = buildDive(seed, zone, cond), photos: Photo[] = [];
  let i = 0, vx = DC_W / 2, vy = DC_H / 2;
  for (const t of inp.snap.slice(0, DC_SHOTS)) {
    while (i < inp.aim.length && inp.aim[i][0] <= t) { vx = inp.aim[i][1] / 4; vy = inp.aim[i][2] / 4; i++; }
    photos.push(judge(passes, t, vx, vy));
  }
  return photos;
}

// ---------------- the Observation Catalogue ----------------
export interface DiscState { live?: { zone: Zone; seed: number; cond: Conditions; rewarded: boolean } | null; day: number; runs: number; seed: number; dives: number; best: Record<string, number>; seen: Record<string, number>; milestones: number[] }
export function disc(s: GameState): DiscState { const m = (s.mini ??= {}); return (m.disc ??= { day: -1, runs: 0, seed: 1, dives: 0, best: {}, seen: {}, milestones: [] }); }
export const catalogued = (s: GameState) => Object.keys(disc(s).best).filter((k) => (disc(s).best[k] ?? 0) > 0).length;
/** The permanent production bonus from the Catalogue (% to every resource). */
export const discoveryBonus = (s: GameState) => (s.mini?.disc ? Object.values(s.mini.disc.best).filter((v) => v > 0).length * BONUS_PER_SPECIES : 0);
export function discRunsLeft(s: GameState): number { const d = disc(s); return d.day === dayIndex(s.now) ? Math.max(0, DC_RUNS_PER_DAY - d.runs) : DC_RUNS_PER_DAY; }
export const zoneOpen = (s: GameState, z: Zone) => catalogued(s) >= (ZONES.find((x) => x.id === z)?.open ?? 99);
export const MILESTONES: { at: number; grants: Grant[] }[] = [
  { at: 3, grants: [{ type: 'crystals', amount: 60 }, { type: 'skillManuals', amount: 6 }] },
  { at: 6, grants: [{ type: 'crystals', amount: 120 }, { type: 'silverKeys', amount: 2 }] },
  { at: 9, grants: [{ type: 'crystals', amount: 200 }, { type: 'goldKeys', amount: 1 }] },
  { at: 13, grants: [{ type: 'crystals', amount: 400 }, { type: 'goldKeys', amount: 2 }, { type: 'relicEssence', amount: 60 }] },
];
const DISCOVERY_CRYSTALS: Record<Rarity, number> = { common: 15, uncommon: 30, rare: 60, legendary: 120 };
/** The dive's conditions, from the save's own clock and storm (never from the client): night is 00:00–06:00 UTC. */
export const conditionsOf = (s: GameState): Conditions => ({ night: new Date(s.now).getUTCHours() < 6, storm: stormActive(s) });
export function startDisc(s: GameState, zone: Zone): { ok: true; seed: number; rewarded: boolean; cond: Conditions } | { ok: false; reason: string } {
  const cond = conditionsOf(s);
  const d = disc(s);
  if (!ZONES.some((z) => z.id === zone)) return { ok: false, reason: 'Unknown zone' };
  if (!zoneOpen(s, zone)) return { ok: false, reason: `Catalogue ${ZONES.find((z) => z.id === zone)!.open} species to dive there` };
  { const el = eraLock('disc', ZONES.findIndex((z) => z.id === zone) + 1, s.now); if (el) return { ok: false, reason: eraLockText(el) }; }
  const day = dayIndex(s.now);
  if (d.day !== day) { d.day = day; d.runs = 0; }
  const seed = (Math.imul(d.seed + 29, 0x9e3779b1) ^ Math.imul(day + 13, 0x85ebca6b)) | 0, rewarded = d.runs < DC_RUNS_PER_DAY;
  d.runs++; d.seed++;
  d.live = { zone, seed, cond, rewarded };
  return { ok: true, seed, rewarded, cond };
}
export interface DiscResult { ok: true; photos: Photo[]; discoveries: string[]; improved: string[]; milestones: number[]; rewarded: boolean; grants: Grant[] }
export function runDisc(s: GameState, raw: unknown): DiscResult | { ok: false; reason: string } {
  const d = disc(s), live = d.live;
  if (!live) return { ok: false, reason: 'No dive under way' };
  const r = raw as Partial<DiscInputs> | null;
  if (!r || !Array.isArray(r.aim) || !Array.isArray(r.snap) || r.aim.length + r.snap.length > DC_MAX_INPUTS || r.snap.length > DC_SHOTS) return { ok: false, reason: 'Invalid run' };
  const maxT = DC_SECONDS * DC_HZ;
  let last = -1;
  for (const p of r.aim) { if (!Array.isArray(p) || p.length !== 3 || !p.every((v) => Number.isInteger(v)) || p[0] < last || p[0] > maxT || p[1] < 0 || p[1] > DC_W * 4 || p[2] < 0 || p[2] > DC_H * 4) return { ok: false, reason: 'Invalid run' }; last = p[0]; }
  last = -1;
  for (const t of r.snap) { if (!Number.isInteger(t) || t <= last || t > maxT) return { ok: false, reason: 'Invalid run' }; last = t; }
  const photos = replayDive(live.seed, live.zone, live.cond, { aim: r.aim.map((p) => [p[0], p[1], p[2]]), snap: r.snap.slice() });
  d.live = null; d.dives++;
  const discoveries: string[] = [], improved: string[] = [], grants: Grant[] = [];
  for (const ph of photos) {
    if (!ph.species) continue;
    d.seen[ph.species] = (d.seen[ph.species] ?? 0) + 1;
    if (ph.stars <= 0) continue;
    const before = d.best[ph.species] ?? 0;
    if (!before && !discoveries.includes(ph.species)) { discoveries.push(ph.species); grants.push({ type: 'crystals', amount: DISCOVERY_CRYSTALS[SPECIES_BY_ID[ph.species].rarity] }); }
    else if (ph.stars > before && !improved.includes(ph.species)) improved.push(ph.species);
    d.best[ph.species] = Math.max(before, ph.stars);
  }
  // Rewarded dives also pay for the film: resources by stars.
  const stars = photos.reduce((a, p) => a + p.stars, 0);
  if (live.rewarded && stars) grants.push({ type: 'resources', bag: { rations: stars * 1500, ventgas: stars * 900 } });
  const n = catalogued(s), milestones: number[] = [];
  for (const m of MILESTONES) if (n >= m.at && !d.milestones.includes(m.at)) { d.milestones.push(m.at); milestones.push(m.at); grants.push(...m.grants); }
  boostGrants(s.now, 'disc', grants, live.rewarded);
  applyGrants(s, grants);
  return { ok: true, photos, discoveries, improved, milestones, rewarded: live.rewarded, grants };
}
