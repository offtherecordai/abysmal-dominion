import { RESOURCES, RESOURCE_IDS, type ResourceBag } from '../data/resources';
import { fmtNum } from '../core/format';
import type { GameState } from '../core/state';

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const sprite = (key: string) => `${import.meta.env.BASE_URL}sprites/${key}.png`;

export function costHtml(state: GameState, cost: ResourceBag): string {
  const parts = RESOURCE_IDS.filter((r) => (cost[r] ?? 0) > 0).map((r) => {
    const short = state.resources[r] < (cost[r] ?? 0);
    return `<span class="${short ? 'short' : ''}" style="border-left:3px solid var(--${r})" title="${RESOURCES[r].name}">${fmtNum(cost[r]!)} ${RESOURCES[r].short}</span>`;
  });
  return `<div class="cost">${parts.join('')}</div>`;
}

export function stars(n: number, max = 6) {
  return `<span class="stars">${'★'.repeat(n)}<span class="off">${'★'.repeat(Math.max(0, max - n))}</span></span>`;
}
