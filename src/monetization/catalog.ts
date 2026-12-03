import type { ResourceBag } from '../data/resources';

/**
 * Store catalog. Every purchasable thing is a SKU with:
 *  - a price (real-money via a PaymentProvider, or Tide Gems in-game),
 *  - a list of Grants applied atomically on successful payment,
 *  - an optional purchase limit window.
 * Platform product IDs (App Store / Play / Steam / web) map onto `sku` in a remote config later;
 * nothing in game logic depends on the platform.
 */
export type Grant =
  | { type: 'gems'; amount: number }
  | { type: 'resources'; bag: ResourceBag }
  | { type: 'speedupMinutes'; amount: number }
  | { type: 'abyssKeys'; amount: number }
  | { type: 'heroShards'; heroId: string | 'universal'; amount: number }
  | { type: 'vipPoints'; amount: number }
  | { type: 'secondBuilder'; days: number | 'permanent' }
  | { type: 'monthlyCard'; days: number }
  | { type: 'seasonPass'; tier: 'premium' | 'elite' };

export type StoreCategory = 'featured' | 'vip' | 'builder' | 'monthly' | 'pass' | 'heroes' | 'speedups' | 'gems' | 'resources';

export interface Sku {
  sku: string;
  name: string;
  category: StoreCategory;
  description: string;
  price: { kind: 'real'; usd: number } | { kind: 'gems'; amount: number };
  grants: Grant[];
  /** e.g. { count: 1, window: 'lifetime' } or { count: 3, window: 'daily' } */
  limit?: { count: number; window: 'lifetime' | 'daily' | 'weekly' | 'season' };
  /** Display tag such as "Best value". */
  badge?: string;
  /** Value multiplier shown to the player vs. baseline gem rate. */
  valuePct?: number;
}

export const CATALOG: Sku[] = [
  // --- Builder queue ---
  { sku: 'builder2_30d', name: 'Second Builder · 30 days', category: 'builder', badge: 'Essential',
    description: 'Unlock a second construction queue for 30 days. Stacks with renewal.',
    price: { kind: 'real', usd: 4.99 }, grants: [{ type: 'secondBuilder', days: 30 }, { type: 'gems', amount: 250 }] },
  { sku: 'builder2_perm', name: 'Second Builder · Permanent', category: 'builder', badge: 'Best value',
    description: 'Permanently unlock the second construction queue.',
    price: { kind: 'real', usd: 19.99 }, grants: [{ type: 'secondBuilder', days: 'permanent' }, { type: 'gems', amount: 1200 }],
    limit: { count: 1, window: 'lifetime' } },
  { sku: 'builder2_gems_2d', name: 'Second Builder · 2 days', category: 'builder',
    description: 'Short rental paid with Tide Gems.',
    price: { kind: 'gems', amount: 400 }, grants: [{ type: 'secondBuilder', days: 2 }] },

  // --- Monthly supply card ---
  { sku: 'monthly_card', name: 'Monthly Supply Card', category: 'monthly', badge: '10x value', valuePct: 1000,
    description: '300 Tide Gems now + 100 Tide Gems and a 15-minute speed-up every day for 30 days.',
    price: { kind: 'real', usd: 4.99 }, grants: [{ type: 'gems', amount: 300 }, { type: 'monthlyCard', days: 30 }] },

  // --- Season pass ---
  { sku: 'season_pass_premium', name: 'Trench Season Pass', category: 'pass',
    description: 'Unlock the premium reward track for this season.',
    price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'seasonPass', tier: 'premium' }], limit: { count: 1, window: 'season' } },
  { sku: 'season_pass_elite', name: 'Trench Season Pass · Elite', category: 'pass', badge: '+10 levels',
    description: 'Premium track plus 10 instant pass levels and an Abyss Key bundle.',
    price: { kind: 'real', usd: 24.99 }, grants: [{ type: 'seasonPass', tier: 'elite' }, { type: 'abyssKeys', amount: 5 }],
    limit: { count: 1, window: 'season' } },

  // --- Hero keys / shards ---
  { sku: 'keys_s', name: 'Abyss Key ×5', category: 'heroes', description: '5 recruitment keys for the Relic Shrine.',
    price: { kind: 'real', usd: 4.99 }, grants: [{ type: 'abyssKeys', amount: 5 }] },
  { sku: 'keys_l', name: 'Abyss Key ×30', category: 'heroes', badge: '+20%',
    description: '30 recruitment keys plus 20 universal shards.',
    price: { kind: 'real', usd: 24.99 }, grants: [{ type: 'abyssKeys', amount: 30 }, { type: 'heroShards', heroId: 'universal', amount: 20 }] },
  { sku: 'shards_isolde', name: 'Isolde Shard Chest', category: 'heroes', description: '40 Isolde Reyne shards — legendary rifle commander.',
    price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'heroShards', heroId: 'isolde', amount: 40 }], limit: { count: 2, window: 'weekly' } },
  { sku: 'shards_varga', name: 'Varga Shard Chest', category: 'heroes', description: '40 Commodore Varga shards — legendary ironclad commander.',
    price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'heroShards', heroId: 'varga', amount: 40 }], limit: { count: 2, window: 'weekly' } },
  { sku: 'key_gems', name: 'Abyss Key', category: 'heroes', description: 'Single recruitment key.',
    price: { kind: 'gems', amount: 300 }, grants: [{ type: 'abyssKeys', amount: 1 }], limit: { count: 5, window: 'daily' } },

  // --- Speed-ups ---
  { sku: 'speed_s', name: 'Speed-up Crate', category: 'speedups', description: '3 hours of universal speed-ups.',
    price: { kind: 'real', usd: 1.99 }, grants: [{ type: 'speedupMinutes', amount: 180 }], limit: { count: 3, window: 'daily' } },
  { sku: 'speed_m', name: 'Speed-up Cache', category: 'speedups', badge: 'Popular', description: '24 hours of speed-ups + 500 gems.',
    price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'speedupMinutes', amount: 1440 }, { type: 'gems', amount: 500 }] },
  { sku: 'speed_l', name: 'Speed-up Vault', category: 'speedups', badge: 'Best value', description: '5 days of speed-ups + 2,500 gems.',
    price: { kind: 'real', usd: 49.99 }, grants: [{ type: 'speedupMinutes', amount: 7200 }, { type: 'gems', amount: 2500 }] },
  { sku: 'speed_gems_60', name: '60-min Speed-up', category: 'speedups', description: 'One hour of universal speed-ups.',
    price: { kind: 'gems', amount: 180 }, grants: [{ type: 'speedupMinutes', amount: 60 }] },

  // --- Gems ---
  { sku: 'gems_100', name: 'Pouch of Tide Gems', category: 'gems', description: '100 Tide Gems.',
    price: { kind: 'real', usd: 0.99 }, grants: [{ type: 'gems', amount: 100 }] },
  { sku: 'gems_1200', name: 'Chest of Tide Gems', category: 'gems', badge: '+20%', description: '1,200 Tide Gems.',
    price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'gems', amount: 1200 }] },
  { sku: 'gems_6500', name: 'Hoard of Tide Gems', category: 'gems', badge: '+30%', description: '6,500 Tide Gems.',
    price: { kind: 'real', usd: 49.99 }, grants: [{ type: 'gems', amount: 6500 }] },

  // --- Resource refills (gems) ---
  { sku: 'res_obsidian', name: 'Obsidian Barge', category: 'resources', description: '10,000 Obsidian / Coral-Crete.',
    price: { kind: 'gems', amount: 150 }, grants: [{ type: 'resources', bag: { obsidian: 10000 } }] },
  { sku: 'res_orichalcum', name: 'Orichalcum Ingots', category: 'resources', description: '1,500 Orichalcum / Brass Alloy.',
    price: { kind: 'gems', amount: 250 }, grants: [{ type: 'resources', bag: { orichalcum: 1500 } }] },

  // --- Featured starter ---
  { sku: 'starter_pack', name: 'Descent Starter Pack', category: 'featured', badge: 'One-time · 20x value', valuePct: 2000,
    description: 'Okoro Vance shards, 10 keys, 8h speed-ups, 2,000 gems and resources to get your Obelisk to level 5.',
    price: { kind: 'real', usd: 4.99 }, limit: { count: 1, window: 'lifetime' },
    grants: [
      { type: 'heroShards', heroId: 'okoro', amount: 30 }, { type: 'abyssKeys', amount: 10 },
      { type: 'speedupMinutes', amount: 480 }, { type: 'gems', amount: 2000 },
      { type: 'resources', bag: { obsidian: 20000, ventgas: 15000, orichalcum: 2000 } },
    ] },
];

export const SKU_BY_ID = Object.fromEntries(CATALOG.map((s) => [s.sku, s])) as Record<string, Sku>;
