import { DOME_TIERS } from '../data/dome';
import { HOUR, type GameState } from './state';

export type Board = 'power' | 'obelisk' | 'arena';
export interface BoardRow { rank: number; name: string; alliance: string; value: number; you?: boolean }

const FIRST = ['Mara', 'Oskel', 'Vesper', 'Jory', 'Talia', 'Brune', 'Cassor', 'Wren', 'Ilka', 'Dov', 'Sable', 'Rook', 'Nyra', 'Fenn', 'Halden', 'Quill', 'Zeph', 'Orla', 'Garrick', 'Lumen'];
const LAST = ['Deepwell', 'Brinehart', 'Vane', 'Kettle', 'Ashgrove', 'Marrow', 'Coldhook', 'Rivet', 'Fathom', 'Silt'];
const TAGS = ['ASH', 'TDL', 'GRM', 'BRT', 'ABY', 'KRK'];

/** Simulated server population — grows over time so ranks keep moving (live server would replace this). */
export function rivals(s: GameState) {
  const hours = (s.now - s.createdAt) / HOUR;
  return Array.from({ length: 40 }, (_, i) => {
    const seed = (i * 2654435761) >>> 0;
    const base = 4000 * Math.pow(1.11, 39 - i) * (0.85 + (seed % 100) / 330);
    const power = Math.round(base * (1 + hours * 0.015));
    const obelisk = Math.min(30, Math.max(1, Math.round(Math.log(power / 2500) / Math.log(1.45))));
    return { name: `${FIRST[seed % FIRST.length]} ${LAST[(seed >>> 5) % LAST.length]}`, alliance: TAGS[(seed >>> 9) % TAGS.length], power, obelisk, arena: Math.round(900 + power / 900) };
  });
}

export function leaderboard(s: GameState, board: Board, you: { power: number; obelisk: number; arena: number }): { rows: BoardRow[]; yourRank: number; nextGap: number } {
  const key = board === 'power' ? 'power' : board === 'obelisk' ? 'obelisk' : 'arena';
  const all = [...rivals(s).map((r) => ({ name: r.name, alliance: r.alliance, value: r[key] })), { name: `${s.commander} (you)`, alliance: s.world.playerAlliance.tag, value: you[key], you: true }]
    .sort((a, b) => b.value - a.value)
    .map((r, i) => ({ ...r, rank: i + 1 }));
  const yourRank = all.findIndex((r) => (r as BoardRow).you) + 1;
  const above = all[yourRank - 2];
  return { rows: all, yourRank, nextGap: above ? above.value - you[key] + 1 : 0 };
}
export const tierName = (obelisk: number) => DOME_TIERS.find((t) => obelisk >= t.minObelisk && obelisk <= t.maxObelisk)?.name ?? '';
