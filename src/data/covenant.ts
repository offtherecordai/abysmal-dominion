import type { ResourceId } from './resources';

/** Open Covenants you can join (offline play: their members are simulated commanders). */
export interface CovenantDef { id: string; name: string; tag: string; motto: string; color: string; members: number; powerMult: number }
export const COVENANTS: CovenantDef[] = [
  { id: 'brt', name: 'Brine Tide', tag: 'BRT', motto: 'Active rallies daily · help everyone, always.', color: '#19d3ff', members: 24, powerMult: 1 },
  { id: 'abw', name: 'Abyssal Wardens', tag: 'ABW', motto: 'Doctrine first. Hull, torpedo, currents.', color: '#8b5cf6', members: 28, powerMult: 1.35 },
  { id: 'ltc', name: 'Lantern Choir', tag: 'LTC', motto: 'Casual crews welcome. Dredge, grow, glow.', color: '#34f5a4', members: 17, powerMult: 0.7 },
  { id: 'hdv', name: 'Hadal Vanguard', tag: 'HDV', motto: 'Kraken hunters. Goliaths required.', color: '#38bdf8', members: 22, powerMult: 1.15 },
];
export const COVENANT_BY_ID = Object.fromEntries(COVENANTS.map((c) => [c.id, c])) as Record<string, CovenantDef>;
export const FOUND_COST_CRYSTALS = 300;
export const FOUNDED_COLOR = '#22d3ee';

/** Covenant Doctrines: shared buffs every member enjoys. Members donate resources; the covenant levels them together. */
export type DoctrineId = 'torpedo' | 'hull' | 'drydock' | 'medbay' | 'currents' | 'harvest';
export interface DoctrineDef { id: DoctrineId; name: string; effect: string; pctPerLevel: number; icon: string }
export const DOCTRINES: DoctrineDef[] = [
  { id: 'torpedo', name: 'Torpedo Doctrine', effect: 'fleet attack', pctPerLevel: 1, icon: 'M4 12h12l4-3v6l-4-3M4 9v6' },
  { id: 'hull', name: 'Pressure-Hull Doctrine', effect: 'troop HP', pctPerLevel: 1, icon: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z' },
  { id: 'drydock', name: 'Rapid Drydock', effect: 'troop training speed', pctPerLevel: 2, icon: 'M3 16h18l-2 4H5zM6 16V9h12v7M9 9V5h6v4' },
  { id: 'medbay', name: 'Field Medics', effect: 'repair speed', pctPerLevel: 3, icon: 'M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z' },
  { id: 'currents', name: 'Swift Currents', effect: 'march speed', pctPerLevel: 1.5, icon: 'M3 9c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0' },
  { id: 'harvest', name: 'Deep Harvest', effect: 'dredging speed', pctPerLevel: 3, icon: 'M12 21V9M12 9c0-4 4-6 7-6 0 4-3 6-7 6zM12 13c0-3-3-5-6-5 0 3 2 5 6 5z' },
];
export const DOCTRINE_BY_ID = Object.fromEntries(DOCTRINES.map((d) => [d.id, d])) as Record<DoctrineId, DoctrineDef>;
export const DOCTRINE_MAX = 10;
export const doctrineXpNeed = (level: number) => 300 * (level + 1);

/** Donation packets: a fixed bill of one resource for Doctrine XP and Honor. */
export interface DonationDef { id: 'ore' | 'gas' | 'alloy'; res: ResourceId; amount: number; xp: number; honor: number }
export const DONATIONS: DonationDef[] = [
  { id: 'ore', res: 'obsidian', amount: 2500, xp: 20, honor: 10 },
  { id: 'gas', res: 'ventgas', amount: 2000, xp: 20, honor: 10 },
  { id: 'alloy', res: 'orichalcum', amount: 250, xp: 60, honor: 30 },
];
/** Tech donation charges: one comes back every 20 minutes, up to 20 held. */
export const DONATION_CHARGE_MS = 20 * 60_000, DONATION_CHARGES_MAX = 20;
/** Kept for older code paths: the most donations a day could ever hold (a full bank plus a day of recharge). */
export const DONATIONS_PER_DAY = DONATION_CHARGES_MAX + Math.floor((24 * 60 * 60_000) / DONATION_CHARGE_MS);
export const ASSISTS_PER_DAY = 50;
export const HONOR_PER_ASSIST = 3;
/** Kraken rallies gather for this long before they launch. */
export const RALLY_WINDOW_MS = 5 * 60_000;
