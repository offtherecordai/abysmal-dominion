import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/state';
import { advance } from '../src/core/tick';
import { alertRail, baseView, type UiState } from '../src/ui/views';

const T0 = Date.UTC(2026, 0, 1);
const repairButtons = (html: string) => (html.match(/<small>Repair<\/small>/g) ?? []).length;

describe('Dominion top HUD', () => {
  it('shows one Repair button, top left, with the count of damaged units', () => {
    const s = newGame(T0, 7); advance(s, s.now);
    s.wounded.ironclad = 30;
    const ui = { tab: 'base', dev: false, timeScale: 1 } as unknown as UiState;
    const view = baseView(s, ui), rail = alertRail(s, ui);
    expect(repairButtons(view) + repairButtons(rail)).toBe(1);
    expect(view).toMatch(/data-act="openfleet" data-v="medbay"[^>]*>.*?<small>Repair<\/small><i class="dot">30<\/i>/);
    expect(rail).not.toContain('dd-chip');
  });

  it('shows no second Repair box on the Trench Map either (its right rail has the Repair button)', () => {
    const s = newGame(T0, 7); advance(s, s.now);
    s.wounded.ironclad = 30;
    expect(alertRail(s, { tab: 'map', dev: false, timeScale: 1 } as unknown as UiState)).not.toContain('dd-chip');
  });
});
