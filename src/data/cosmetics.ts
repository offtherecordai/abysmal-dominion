/**
 * Nameplate / Badge Frames: the frame round a commander's `[TAG] Dome Name` label on the Trench Map and the
 * profile herald. Purely cosmetic. Every frame stays inside the deep-sea palette: steel, cobalt, cyan and violet.
 */
export type BadgeUnlock =
  | { kind: 'starter' }
  /** Unlocks by itself once the Magma Core reaches this level. */
  | { kind: 'core'; level: number }
  /** Bought once with Crystals. */
  | { kind: 'crystals'; cost: number }
  /** Comes with a cosmetic pack in the Exchange. */
  | { kind: 'store'; sku: string }
  /** Never sold: granted to the game's owner / enforcers. */
  | { kind: 'exclusive' };

export interface BadgeFrame {
  id: string; name: string; description: string; unlock: BadgeUnlock;
  /** Border, fill (top and bottom), text, tag text and glow. */
  edge: string; fill: [string, string]; ink: string; tag: string; glow: string;
  /** Draws the Warden crest in front of the tag. */
  crest?: boolean;
}

export const BADGE_FRAMES: BadgeFrame[] = [
  { id: 'steel', name: 'Standard Steel', description: 'Brushed bulkhead steel. Issued to every commander.', unlock: { kind: 'starter' },
    edge: '#94a3b8', fill: ['#1e293b', '#0f172a'], ink: '#e2e8f0', tag: '#bae6fd', glow: '#94a3b855' },
  { id: 'cobalt', name: 'Cobalt Trench', description: 'Deep cobalt plating with a navy core.', unlock: { kind: 'starter' },
    edge: '#3b82f6', fill: ['#1d3fa0', '#0b1f5c'], ink: '#dbeafe', tag: '#93c5fd', glow: '#3b82f688' },
  { id: 'cyan', name: 'Bioluminescent Cyan', description: 'A living cyan rim that glows in the murk.', unlock: { kind: 'core', level: 5 },
    edge: '#22d3ee', fill: ['#0b4a5e', '#062a3a'], ink: '#ecfeff', tag: '#67e8f9', glow: '#22d3eeaa' },
  { id: 'violet', name: 'Abyssal Sovereign Violet', description: 'Violet plate over black water, for those who rule the deep.', unlock: { kind: 'crystals', cost: 1200 },
    edge: '#a78bfa', fill: ['#3b1a7a', '#1a0b3d'], ink: '#f5f3ff', tag: '#c4b5fd', glow: '#8b5cf6aa' },
  { id: 'tidecaller', name: 'Tidecaller', description: 'Glacier-blue plate with a pale tide line. Part of the Tidecaller Pack.', unlock: { kind: 'store', sku: 'cosmetic_tidecaller' },
    edge: '#bae6fd', fill: ['#0c4a6e', '#082f49'], ink: '#f0f9ff', tag: '#7dd3fc', glow: '#7dd3fcaa' },
  { id: 'warden', name: 'Warden Crest', description: 'Enforcer exclusive. The crest of those who guard small domes.', unlock: { kind: 'exclusive' },
    edge: '#e0f2fe', fill: ['#12306b', '#2a1466'], ink: '#ffffff', tag: '#a5f3fc', glow: '#67e8f9cc', crest: true },
  { id: 'directive', name: 'Directive Vanguard', description: 'Top-10 finish in a 5-Day Trench Directive. Green-lit hull plating.', unlock: { kind: 'exclusive' },
    edge: '#34d399', fill: ['#064e3b', '#022c22'], ink: '#ecfdf5', tag: '#6ee7b7', glow: '#10b981aa' },
];
export const BADGE_BY_ID = Object.fromEntries(BADGE_FRAMES.map((b) => [b.id, b])) as Record<string, BadgeFrame>;
export const DEFAULT_BADGE = 'steel';
