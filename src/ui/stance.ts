/** The battle stance switch (core/stance.ts): used in the fleet composer and on the Commander's Fleet tab. */
import { STANCES, STANCE_IDS } from '../core/stance';
import type { GameState } from '../core/state';
import { esc } from './html';

export function stanceRow(s: GameState, side: 'attack' | 'defense', compact = false): string {
  const cur = (side === 'attack' ? s.atkStance : s.defStance) ?? 'balanced';
  return `<div class="st-row${compact ? ' compact' : ''}"><small>${side === 'attack' ? 'Attack stance' : 'Home defence stance'}</small><div class="st-seg">${STANCE_IDS.map((id) => `<button class="${cur === id ? 'on' : ''}" data-act="stance" data-v="${side}" data-p="${id}" aria-pressed="${cur === id}" title="${esc(STANCES[id].blurb)}"><b>${esc(STANCES[id].name)}</b>${compact ? '' : `<small>${esc(STANCES[id].blurb)}</small>`}</button>`).join('')}</div></div>`;
}
