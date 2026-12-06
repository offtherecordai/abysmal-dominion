import { DOME_TIERS } from '../data/dome';
import { HOUR, type GameState } from './state';

export type Board = 'power' | 'magmacore' | 'crucible';
export interface BoardRow { rank: number; name: string; covenant: string; value: number; you?: boolean }

const FIRST = ['Mara', 'Oskel', 'Vesper', 'Jory', 'Talia', 'Brune', 'Cassor', 'Wren', 'Ilka', 'Dov', 'Sable', 'Rook', 'Nyra', 'Fenn', 'Halden', 'Quill', 'Zeph', 'Orla', 'Garrick', 'Lumen'];
const LAST = ['Deepwell', 'Brinehart', 'Vane', 'Kettle', 'Ashgrove', 'Marrow', 'Coldhook', 'Rivet', 'Fathom', 'Silt'];
const TAGS = ['ASH', 'TDL', 'GRM', 'BRT', 'ABY', 'KRK'];

/** Simulated server population — grows over time so ranks keep moving (live server would replace this). */
/** Rival `i`'s name. No two of the simulated commanders share one: a repeat takes the next free surname. */
const RIVAL_NAMES = (() => {
  const out: string[] = [];
  for (let i = 0; i < 40; i++) {
    const seed = (i * 2654435761) >>> 0;
    let k = 0, name = '';
    do { name = `${FIRST[seed % FIRST.length]} ${LAST[((seed >>> 5) + k++) % LAST.length]}`; } while (out.includes(name) && k <= LAST.length);
    out.push(out.includes(name) ? `${name} ${i + 1}` : name);
  }
  return out;
})();
const rivalName = (i: number) => RIVAL_NAMES[i];
export function rivals(s: GameState) {
  const hours = (s.now - s.createdAt) / HOUR;
  return Array.from({ length: 40 }, (_, i) => {
    const seed = (i * 2654435761) >>> 0;
    const base = 4000 * Math.pow(1.11, 39 - i) * (0.85 + (seed % 100) / 330);
    const power = Math.round(base * (1 + hours * 0.015));
    const magmacore = Math.min(30, Math.max(1, Math.round(Math.log(power / 2500) / Math.log(1.45))));
    return { name: rivalName(i), covenant: TAGS[(seed >>> 9) % TAGS.length], power, magmacore, crucible: Math.round(900 + power / 900) };
  });
}

export function leaderboard(s: GameState, board: Board, you: { power: number; magmacore: number; crucible: number }): { rows: BoardRow[]; yourRank: number; nextGap: number } {
  const key = board === 'power' ? 'power' : board === 'magmacore' ? 'magmacore' : 'crucible';
  const all = [...rivals(s).map((r) => ({ name: r.name, covenant: r.covenant, value: r[key] })), { name: `${s.commander} (you)`, covenant: s.pact?.tag ?? (s.covenant?.id ? s.covenant.tag : ''), value: you[key], you: true }]
    .sort((a, b) => b.value - a.value)
    .map((r, i) => ({ ...r, rank: i + 1 }));
  const yourRank = all.findIndex((r) => (r as BoardRow).you) + 1;
  const above = all[yourRank - 2];
  return { rows: all, yourRank, nextGap: above ? above.value - you[key] + 1 : 0 };
}
export const tierName = (magmacore: number) => DOME_TIERS.find((t) => magmacore >= t.minMagmaCore && magmacore <= t.maxMagmaCore)?.name ?? '';
