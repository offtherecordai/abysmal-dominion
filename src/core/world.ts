import type { ResourceBag } from '../data/resources';
import type { Squad } from '../data/troops';

export type TileKind = 'vent' | 'ruin' | 'sanctum' | 'home' | 'rival' | 'trench';
export type Owner = 'player' | 'neutral' | string; // string = rival alliance id

export interface Tile {
  id: string;
  x: number;
  y: number;
  kind: TileKind;
  level: number;
  name: string;
  owner: Owner;
  garrison: Squad;
  garrisonTier: number;
  /** Per-hour resources paid to the holder. */
  income: ResourceBag;
}

export interface Alliance { id: string; name: string; tag: string; color: string; power: number }

export interface WorldState {
  size: number;
  tiles: Tile[];
  alliances: Alliance[];
  playerAlliance: { name: string; tag: string; members: number; color: string };
  lastContestAt: number;
}

export const SANCTUM_REQUIRED_VENTS = 3;

function rngFrom(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const VENT_NAMES = ['Ember Fissure', 'Black Smoker', 'Sulfur Chimney', 'Brine Vent', 'Pillow Lava Field', 'Bitumen Seep', 'Cinder Throat', 'Ashen Spire'];
const RUIN_NAMES = ['Sunken Colonnade', 'Drowned Ziggurat', 'Glyph Wall', 'Fallen Atlas', 'Tide Gate'];

export function createWorld(seed: number): WorldState {
  const size = 9;
  const rand = rngFrom(seed ^ 0xabcdef);
  const c = Math.floor(size / 2);
  const alliances: Alliance[] = [
    { id: 'ash', name: 'Ashen Covenant', tag: 'ASH', color: '#c4553d', power: 180000 },
    { id: 'tdl', name: 'Tidal Reavers', tag: 'TDL', color: '#3dc48a', power: 140000 },
    { id: 'grm', name: 'Grim Mariners', tag: 'GRM', color: '#8d5bc4', power: 95000 },
  ];
  const tiles: Tile[] = [];
  let vi = 0, ri = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.max(Math.abs(x - c), Math.abs(y - c));
      let kind: TileKind = 'trench';
      let level = 0;
      if (x === c && y === c) { kind = 'sanctum'; level = 6; }
      else if (x === 1 && y === size - 2) kind = 'home';
      else if ((x === size - 2 && y === 1) || (x === 1 && y === 1) || (x === size - 2 && y === size - 2)) kind = 'rival';
      else {
        const r = rand();
        if (r < 0.26) { kind = 'vent'; level = Math.max(1, Math.min(5, 5 - d + Math.floor(rand() * 2))); }
        else if (r < 0.36) { kind = 'ruin'; level = Math.max(1, Math.min(4, 4 - d + 1)); }
      }
      let owner: Owner = 'neutral';
      if (kind === 'home') owner = 'player';
      if (kind === 'rival') owner = alliances[tiles.filter((t) => t.kind === 'rival').length].id;
      if (kind === 'vent' && level >= 3 && rand() < 0.45) owner = alliances[Math.floor(rand() * alliances.length)].id;
      if (kind === 'sanctum') owner = 'ash';
      const g = level * level * 22;
      const garrison: Squad = kind === 'vent' || kind === 'ruin' || kind === 'sanctum' || kind === 'rival'
        ? { ironclad: Math.round(g * 0.45 + 10), rifleman: Math.round(g * 0.35 + 6), sapper: Math.round(g * 0.2 + 4), rally: 0 }
        : { ironclad: 0, rifleman: 0, sapper: 0, rally: 0 };
      if (kind === 'sanctum') { garrison.ironclad = 900; garrison.rifleman = 700; garrison.sapper = 500; }
      const income: ResourceBag = kind === 'vent' ? { ventgas: 150 * level, orichalcum: 12 * level }
        : kind === 'ruin' ? { obsidian: 180 * level, orichalcum: 20 * level }
        : kind === 'sanctum' ? { obsidian: 3000, ventgas: 3000, rations: 3000, orichalcum: 600 } : {};
      const name = kind === 'vent' ? VENT_NAMES[vi++ % VENT_NAMES.length] + (vi > VENT_NAMES.length ? ` ${Math.ceil(vi / VENT_NAMES.length)}` : '')
        : kind === 'ruin' ? RUIN_NAMES[ri++ % RUIN_NAMES.length] + (ri > RUIN_NAMES.length ? ` ${Math.ceil(ri / RUIN_NAMES.length)}` : '')
        : kind === 'sanctum' ? 'Central Sanctum' : kind === 'home' ? 'Your Dominion' : kind === 'rival' ? 'Rival Stronghold' : 'Open Trench';
      tiles.push({ id: `t${x}_${y}`, x, y, kind, level, name, owner, garrison, garrisonTier: Math.max(1, Math.min(5, Math.ceil(level / 1.5))), income });
    }
  }
  return {
    size, tiles, alliances,
    playerAlliance: { name: 'Brass Tide', tag: 'BRT', members: 24, color: '#19d3ff' },
    lastContestAt: 0,
  };
}

export const tileById = (w: WorldState, id: string) => w.tiles.find((t) => t.id === id);
export const homeTile = (w: WorldState) => w.tiles.find((t) => t.kind === 'home')!;
export const ownedVents = (w: WorldState) => w.tiles.filter((t) => t.owner === 'player' && (t.kind === 'vent' || t.kind === 'ruin'));

export function canAttackTile(w: WorldState, t: Tile): { ok: boolean; reason?: string } {
  if (t.owner === 'player') return { ok: false, reason: 'Already held by Brass Tide' };
  if (t.kind === 'trench' || t.kind === 'home') return { ok: false, reason: 'Nothing to claim here' };
  if (t.kind === 'rival') return { ok: false, reason: 'Rival strongholds open in Season 2' };
  if (t.kind === 'sanctum' && ownedVents(w).length < SANCTUM_REQUIRED_VENTS)
    return { ok: false, reason: `Hold ${SANCTUM_REQUIRED_VENTS} vents/ruins to assault the Sanctum` };
  return { ok: true };
}

export function travelSeconds(w: WorldState, t: Tile): number {
  const h = homeTile(w);
  return 20 + 15 * Math.hypot(t.x - h.x, t.y - h.y);
}
