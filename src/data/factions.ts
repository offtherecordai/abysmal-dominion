/**
 * The four hero factions. Every existing hero keeps their story and progression; each simply belongs to the faction
 * their established title already points to (Gideon is a Knight of the Drowned Order; the Wardens and haulers hold
 * the Brass line; the kelp salvagers and signallers ride the tides; the torpedo and harpoon crews are the Rift).
 *
 * Fleet sets: two heroes of one faction sailing together give its set bonus, three give the full bonus.
 * Counters (hero fleets against hero fleets): Rift Legion → Drowned Order → Brass Dominion → Tideborn → Rift Legion.
 * Collection: recruiting every hero of a faction gives its standing bonus to every fleet, for good.
 */
export type FactionId = 'brass' | 'drowned' | 'tideborn' | 'rift';
export interface FactionDef {
  id: FactionId; name: string; motto: string; role: string; color: string; icon: string;
  /** Fleet set bonus (%) with two / three of its heroes. */
  set: { two: FactionBonus; three: FactionBonus };
  /** Standing bonus once every hero of the faction is recruited. */
  standing: FactionBonus;
  counters: FactionId;
}
export interface FactionBonus { attack?: number; defense?: number; hp?: number; march?: number; dredge?: number }
export const FACTIONS: FactionDef[] = [
  { id: 'brass', name: 'The Brass Dominion', motto: 'The hull holds.', role: 'Defence and siege', color: '#d4a24c', icon: '⚙', counters: 'tideborn',
    set: { two: { defense: 5, hp: 4 }, three: { defense: 10, hp: 8 } }, standing: { defense: 2, hp: 2 } },
  { id: 'drowned', name: 'The Drowned Order', motto: 'What sank remembers.', role: 'Ancient technology and debuffs', color: '#5eead4', icon: '☥', counters: 'brass',
    set: { two: { defense: 4, attack: 3 }, three: { defense: 8, attack: 6 } }, standing: { defense: 2, attack: 1 } },
  { id: 'tideborn', name: 'The Tideborn', motto: 'Ride the current home.', role: 'Scouting and resources', color: '#60a5fa', icon: '≈', counters: 'rift',
    set: { two: { march: 6, dredge: 6 }, three: { march: 12, dredge: 12, attack: 2 } }, standing: { march: 2, dredge: 3 } },
  { id: 'rift', name: 'The Rift Legion', motto: 'Through, not around.', role: 'Offence and assault', color: '#f87171', icon: '⚡', counters: 'drowned',
    set: { two: { attack: 5 }, three: { attack: 10, hp: 2 } }, standing: { attack: 2 } },
];
export const FACTION_BY_ID = Object.fromEntries(FACTIONS.map((f) => [f.id, f])) as Record<FactionId, FactionDef>;
export const FACTION_OF: Record<string, FactionId> = {
  gideon: 'drowned', korrath: 'drowned', silas: 'drowned', ilka: 'drowned', wren: 'drowned',
  nerissa: 'brass', soren: 'brass', hadrian: 'brass', bram: 'brass', tobin: 'brass',
  caspian: 'tideborn', juno: 'tideborn', orin: 'tideborn', pell: 'tideborn', quill: 'tideborn',
  vex: 'rift', mara: 'rift', cassia: 'rift', rory: 'rift', dagny: 'rift',
  brandt: 'brass', asher: 'drowned', marisol: 'tideborn', sable: 'rift',
};
/**
 * The faction champions joined in December 2026. They count for fleet sets and counters like any hero, but not toward a
 * faction's collection standing: commanders who had already recruited a whole faction keep its standing bonus.
 */
export const FACTION_CHAMPIONS: Record<string, FactionId> = { brandt: 'brass', asher: 'drowned', marisol: 'tideborn', sable: 'rift' };
/** The painted faction crests (public/sprites/crests/<faction>.webp). */
export const crestArt = (f: FactionId) => `crests/${f}.webp`;
/** Counter edge: +6% attack for the fleet whose leading faction counters the other's. */
export const COUNTER_PCT = 6;
