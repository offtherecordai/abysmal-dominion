import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/state';
import { runCommand } from '../src/core/commands';
import { RIG_SLOTS } from '../src/core/systems/state';
import { BAY, RIG_ANCHOR, SLOT_TITLE, leaderLine, newRigUi, rigScreen } from '../src/ui/rig';
import { commanderView } from '../src/ui/commanderview';
import type { UiState } from '../src/ui/types';

const T0 = Date.UTC(2026, 11, 8, 12);
const game = () => newGame(T0);
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

/** Width and height of a WebP: from the VP8X canvas, or from a plain lossy (VP8) frame. */
function webpSize(b: Buffer): { w: number; h: number; alpha: boolean } {
  expect(b.toString('ascii', 0, 4)).toBe('RIFF'); expect(b.toString('ascii', 8, 12)).toBe('WEBP');
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3), alpha: (b[20] & 0x10) !== 0 };
  if (kind === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff, alpha: false };
  return { w: 1 + (b.readUInt32LE(21) & 0x3fff), h: 1 + ((b.readUInt32LE(21) >> 14) & 0x3fff), alpha: true };
}
/** Do segments p1-p2 and p3-p4 cross (touching ends do not count)? */
function cross([a, b]: number[][], [c, d]: number[][]): boolean {
  const o = (p: number[], q: number[], r: number[]) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

describe('Pressure Rig screen', () => {
  it('six slot cards round the exosuit: Rebreather, Optics, Mantle on the left; Thermal Manifold, Thrusters, Gauntlets on the right', () => {
    const html = rigScreen(game(), newRigUi());
    const order = [...html.matchAll(/class="rg-slot (l|r)[^"]*"[^>]*data-v="(\w+)"/g)].map((m) => [m[1], SLOT_TITLE[m[2] as keyof typeof SLOT_TITLE]]);
    expect(order).toEqual([['l', 'Rebreather'], ['l', 'Optics'], ['l', 'Mantle'], ['r', 'Thermal Manifold'], ['r', 'Thrusters'], ['r', 'Gauntlets']]);
    expect(count(html, /<polyline /g)).toBe(6);
    expect(count(html, /class="rg-hot/g)).toBe(6);
  });

  it('the selected slot glows, its leader line is the bright one, and the pinned card shows that piece', () => {
    const s = game(), ru = { ...newRigUi(), sel: 'manifold' as const };
    const html = rigScreen(s, ru);
    expect(html.match(/class="rg-slot [^"]*\bsel\b[^"]*"[^>]*data-v="(\w+)"/)?.[1]).toBe('manifold');
    expect(count(html, /class="rg-slot [^"]*\bsel\b/g)).toBe(1);
    expect(html).toContain('aria-pressed="true"');
    expect(count(html, /<polyline class="sel/g)).toBe(1);
    // The bright line is drawn last, over the others.
    expect(html.lastIndexOf('<polyline')).toBe(html.indexOf('<polyline class="sel'));
    const dock = html.slice(html.indexOf('class="rg-dock"'));
    expect(dock).toContain('Thermal Manifold');
    expect(dock).toContain('Not fabricated');
    expect(dock).toContain('Hullguard defense');
    expect(dock).toContain('once fabricated');
    expect(dock).toContain('Abyssal Lattice · 0/3 open');
    expect(dock).toMatch(/data-act="rigup" data-v="manifold"><b>.*Fabricate<\/b>/);
  });

  it('the pinned card sits outside the scrolling body, so it stays above the chapter bar', () => {
    const html = rigScreen(game(), newRigUi());
    const body = html.indexOf('class="ex-body sy-body rg-body"'), dock = html.indexOf('class="rg-dock"');
    expect(body).toBeGreaterThan(0);
    expect(dock).toBeGreaterThan(body);
    // Everything after the dock closes the screen: nothing of the scroll body follows it.
    expect(html.slice(dock)).not.toContain('Trench Isotopes');
  });

  it('Fabricate shows locked until the materials are in the hold, then lights up; Upgrade and Mark badges follow', () => {
    const s = game();
    const ru = newRigUi();
    expect(rigScreen(s, ru)).toMatch(/class="rg-act short"/);
    s.materials.rigPlating = 400; s.materials.schematics = 10;
    expect(rigScreen(s, ru)).toMatch(/class="rg-act" data-act="rigup"/);
    expect(runCommand(s, { t: 'rigup', a: ['mantle'] }).ok).toBe(true);
    const html = rigScreen(s, ru);
    expect(html).toMatch(/class="rg-slot l sel on"[^>]*data-v="mantle"/);
    expect(html).toContain('<b>I</b><small>Lv 1</small>');
    expect(html).toContain('Mark I · Lv 1');
    expect(html).toMatch(/<b>Upgrade<\/b><small>Lv 2 · /);
  });

  it('keeps the counters and the Resonance line over the bay', () => {
    const html = rigScreen(game(), newRigUi());
    const bay = html.indexOf('class="rg-bay"');
    for (const t of ['Rig Plating', 'Schematics', 'Isotope Slivers', 'Three pieces at the same Mark wake the Harmonic Resonance.']) {
      const at = html.indexOf(t);
      expect(at, t).toBeGreaterThan(0);
      expect(at, t).toBeLessThan(bay);
    }
  });

  it('leader lines run from each card into the suit frame and never cross one another', () => {
    const sf = BAY.suit, lines = RIG_SLOTS.map((k) => leaderLine(k));
    RIG_SLOTS.forEach((k, i) => {
      const start = lines[i][0], end = lines[i].at(-1)!;
      expect(start[0]).toBeCloseTo(i < 3 ? BAY.card.left + BAY.card.w : BAY.card.right, 1);
      expect(end[0]).toBeGreaterThan(sf.x); expect(end[0]).toBeLessThan(sf.x + sf.w);
      expect(end[1]).toBeGreaterThan(sf.y); expect(end[1]).toBeLessThan(sf.y + sf.h);
      const [fx, fy] = RIG_ANCHOR[k];
      expect(fx > 0 && fx < 1 && fy > 0 && fy < 1).toBe(true);
    });
    const segs = lines.flatMap((l, i) => l.slice(1).map((p, j) => ({ i, seg: [l[j], p] })));
    for (let a = 0; a < segs.length; a++) for (let b = a + 1; b < segs.length; b++) {
      if (segs[a].i === segs[b].i) continue;
      expect(cross(segs[a].seg, segs[b].seg), `${RIG_SLOTS[segs[a].i]} × ${RIG_SLOTS[segs[b].i]}`).toBe(false);
    }
  });

  it('art hooks: the bay, the exosuit and the six blueprint and painted icons come from public/sprites', () => {
    const html = rigScreen(game(), newRigUi());
    expect(html).toContain('sprites/pressure_rig_bay.webp');
    expect(html).toContain('sprites/pressure_rig_suit.webp');
    const suit = webpSize(readFileSync('public/sprites/pressure_rig_suit.webp'));
    expect(suit.alpha).toBe(true);
    expect(suit.w / suit.h).toBeCloseTo(BAY.suit.w / BAY.suit.h, 2);
    expect(existsSync('public/sprites/pressure_rig_bay.webp')).toBe(true);
    const bay = webpSize(readFileSync('public/sprites/pressure_rig_bay.webp'));
    // The chamber is pinned to the bay's width: its height in bay units matches BAY.bg.
    expect(bay.w).toBeGreaterThanOrEqual(1000);
    expect((bay.h / bay.w) * 100).toBeCloseTo(BAY.bg.h, 0);
    expect(BAY.bg.top + BAY.bg.h).toBeCloseTo(BAY.h, 0);
    for (const k of RIG_SLOTS) {
      expect(html).toContain(`sprites/rig/${k}.webp`);
      for (const f of [k, `${k}_on`]) {
        const icon = webpSize(readFileSync(`public/sprites/rig/${f}.webp`));
        expect(icon.w, f).toBe(icon.h);
        expect(icon.alpha, f).toBe(true);
      }
    }
  });

  it('a fabricated piece swaps its blueprint icon for the painted one', () => {
    const s = game();
    expect(rigScreen(s, newRigUi())).not.toContain('sprites/rig/mantle_on.webp');
    s.materials.rigPlating = 400; s.materials.schematics = 10;
    expect(runCommand(s, { t: 'rigup', a: ['mantle'] }).ok).toBe(true);
    const html = rigScreen(s, newRigUi());
    expect(html).toContain('sprites/rig/mantle_on.webp');
    expect(html).toContain('sprites/rig/optics.webp');
    expect(html).not.toContain('sprites/rig/optics_on.webp');
  });
});

describe('Commander screen rig layout', () => {
  it('draws the same bay and six slot cards; a card opens that piece on the Pressure Rig, the suit opens the crest', () => {
    const html = commanderView(game(), { tab: 'commander' } as unknown as UiState, () => '');
    expect(count(html, /class="rg-slot /g)).toBe(6);
    expect(count(html, /data-act="cmdrig"/g)).toBe(12); // six cards and six suit zones
    expect(html).not.toMatch(/class="rg-slot [^"]*\bsel\b/);
    expect(html).toContain('data-act="profcrest"');
    for (const t of Object.values(SLOT_TITLE)) expect(html).toContain(t.toUpperCase());
  });
});
