/**
 * Map coordinates in text. `parseCoords` reads what a player types or pastes into the coordinate search
 * ("45, 62", "X 45 Y 62", "X:45 Y:62", "(45, 62)"); `linkCoords` turns coordinates inside chat messages, dispatches
 * and reports into buttons that open the Trench Map on that spot (`data-act="gocoord"`).
 */
import { GRID } from '../core/mapgeo';
import { esc } from './html';

export interface Coord { X: number; Y: number }
export const inGrid = (n: number) => Number.isInteger(n) && n >= 0 && n < GRID;
/** How coordinates are written when copied, so a pasted copy is read back and linked in chat. */
export const coordText = (c: Coord) => `X:${c.X} Y:${c.Y}`;

/** Two numbers out of a pasted or typed string, or null. Out-of-range numbers are returned as they are: the caller reports them. */
export function parseCoords(raw: string): Coord | null {
  const t = `${raw ?? ''}`.trim();
  if (!t || t.length > 40) return null;
  const m = /^\(?\s*(?:x\s*[:=]?\s*)?(\d{1,4})\s*(?:[,;·|/\s]\s*)+(?:y\s*[:=]?\s*)?(\d{1,4})\s*\)?$/i.exec(t);
  return m ? { X: Number(m[1]), Y: Number(m[2]) } : null;
}

// "X:45 Y:62", "X 45 · Y 62", "X45,Y62" (the letters make it a coordinate), or a bare pair in brackets: "(45, 62)".
const IN_TEXT = /\bX\s*[:=]?\s*(\d{1,3})\s*[,;·|/\s]\s*Y\s*[:=]?\s*(\d{1,3})\b|\((\d{1,3}),\s?(\d{1,3})\)/gi;
/** Escape `text` for HTML and make every coordinate on the map inside it a jump link. */
export function linkCoords(text: string): string {
  let out = '', last = 0;
  for (const m of text.matchAll(IN_TEXT)) {
    const X = Number(m[1] ?? m[3]), Y = Number(m[2] ?? m[4]);
    if (!inGrid(X) || !inGrid(Y)) continue;
    out += `${esc(text.slice(last, m.index))}<button type="button" class="coord-link" data-act="gocoord" data-v="${X},${Y}" title="Show (${X}, ${Y}) on the Trench Map">${esc(m[0])}</button>`;
    last = m.index! + m[0].length;
  }
  return out + esc(text.slice(last));
}

/** A picked spot of open seabed is selected as `spot:X,Y`. */
export function parseSpot(key: string | null | undefined): { X: number; Y: number } | null {
  const m = /^spot:(\d{1,3}),(\d{1,3})$/.exec(key ?? '');
  return m ? { X: Math.min(GRID - 1, Number(m[1])), Y: Math.min(GRID - 1, Number(m[2])) } : null;
}
