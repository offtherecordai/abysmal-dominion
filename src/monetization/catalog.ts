import type { ResourceBag } from '../data/resources';
import type { GearSlot } from '../data/heroes';
import type { Squad } from '../data/troops';

/** Everything the game can give a player. Store SKUs, quests, events, chests and passes all use Grants. */
export type Grant =
  | { type: 'gems'; amount: number }
  | { type: 'resources'; bag: ResourceBag }
  | { type: 'speedupMinutes'; amount: number }
  | { type: 'silverKeys'; amount: number }
  | { type: 'goldKeys'; amount: number }
  | { type: 'heroShards'; heroId: string | 'universal'; amount: number }
  | { type: 'heroUnlock'; heroId: string }
  | { type: 'gear'; heroId: string; slot: GearSlot; grade: number }
  | { type: 'stamina'; amount: number }
  | { type: 'skillManuals'; amount: number }
  | { type: 'relicEssence'; amount: number }
  | { type: 'troops'; squad: Partial<Squad> }
  | { type: 'vipPoints'; amount: number }
  | { type: 'builderDrone'; days: number | 'permanent' }
  | { type: 'monthlyCard'; tier: 'basic' | 'elite'; days: number }
  | { type: 'seasonPass' }
  | { type: 'skin'; skinId: string }
  | { type: 'shield'; hours: number };

export type StoreCategory = 'featured' | 'offers' | 'vip' | 'builder' | 'monthly' | 'pass' | 'heroes' | 'speedups' | 'gems' | 'skins' | 'shields';

export interface Sku {
  sku: string;
  name: string;
  category: StoreCategory;
  description: string;
  price: { kind: 'real'; usd: number } | { kind: 'gems'; amount: number } | { kind: 'free' };
  grants: Grant[];
  limit?: { count: number; window: 'lifetime' | 'daily' | 'weekly' | 'season' };
  badge?: string;
  /** Requirements to see/buy. */
  requires?: { vip?: number; tutorialDone?: boolean };
  /** Contains randomized items (gacha keys) — hidden where paid random items are restricted. */
  random?: boolean;
}

export const CATALOG: Sku[] = [
  // ---- Instant conversion ----
  { sku: 'first_topup', name: 'First Top-Up: Oracle\'s Awakening', category: 'featured', badge: 'ONE-TIME',
    description: 'Mythic hero Thalassa Vey + her Mythic Relic Harpoon, 300 gems and 2h of speed-ups.',
    price: { kind: 'real', usd: 0.99 }, limit: { count: 1, window: 'lifetime' }, requires: { tutorialDone: true },
    grants: [{ type: 'heroUnlock', heroId: 'thalassa' }, { type: 'gear', heroId: 'thalassa', slot: 'harpoon', grade: 4 }, { type: 'gems', amount: 300 }, { type: 'speedupMinutes', amount: 120 }] },
  { sku: 'builder_drone', name: 'Second Builder Drone · Permanent', category: 'builder', badge: 'ESSENTIAL',
    description: 'A brass construction drone joins your crew forever — two upgrades at once.',
    price: { kind: 'real', usd: 4.99 }, limit: { count: 1, window: 'lifetime' }, grants: [{ type: 'builderDrone', days: 'permanent' }, { type: 'gems', amount: 300 }] },
  { sku: 'builder_drone_intro', name: 'Builder Drone · Intro Price', category: 'builder', badge: '40% OFF',
    description: 'Permanent second builder at a one-time introductory price.',
    price: { kind: 'real', usd: 2.99 }, limit: { count: 1, window: 'lifetime' }, grants: [{ type: 'builderDrone', days: 'permanent' }] },
  { sku: 'builder_drone_rent', name: 'Builder Drone · 2 days', category: 'builder', description: 'Short rental paid with gems.',
    price: { kind: 'gems', amount: 300 }, grants: [{ type: 'builderDrone', days: 2 }] },

  // ---- Recurring ----
  { sku: 'card_basic', name: 'Supply Card', category: 'monthly', badge: '30 DAYS',
    description: '300 gems now, then daily: 100 gems + 30 stamina + 15m speed-up for 30 days.',
    price: { kind: 'real', usd: 4.99 }, grants: [{ type: 'gems', amount: 300 }, { type: 'monthlyCard', tier: 'basic', days: 30 }] },
  { sku: 'card_elite', name: 'Elite Supply Card', category: 'monthly', badge: 'BEST VALUE',
    description: '980 gems now, then daily: 300 gems + 60 stamina + 1h speed-ups + 400 Orichalcum for 30 days.',
    price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'gems', amount: 980 }, { type: 'monthlyCard', tier: 'elite', days: 30 }] },
  { sku: 'relic_pass', name: 'Season Relic Pass', category: 'pass', badge: 'EXCLUSIVE SKINS',
    description: '30-day premium track: Gold Keys, Mythic shards, and the exclusive Obelisk Eclipse + Sovereign Gilded Crown dome skins.',
    price: { kind: 'real', usd: 19.99 }, limit: { count: 1, window: 'season' }, grants: [{ type: 'seasonPass' }] },

  // ---- Heroes ----
  { sku: 'gold_keys_5', name: 'Gold Relic Key ×5', category: 'heroes', random: true, description: '5 premium recruitment keys (Epic or Mythic every pull).',
    price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'goldKeys', amount: 5 }] },
  { sku: 'gold_keys_30', name: 'Gold Relic Key ×30', category: 'heroes', random: true, badge: '+25%', description: '30 Gold Keys + 30 universal shards.',
    price: { kind: 'real', usd: 49.99 }, grants: [{ type: 'goldKeys', amount: 30 }, { type: 'heroShards', heroId: 'universal', amount: 30 }] },
  { sku: 'shards_isolde', name: 'Isolde Shard Chest', category: 'heroes', description: '60 Isolde Reyne shards (Mythic) — direct, no randomness.',
    price: { kind: 'real', usd: 19.99 }, grants: [{ type: 'heroShards', heroId: 'isolde', amount: 60 }], limit: { count: 2, window: 'weekly' } },
  { sku: 'silver_key_gems', name: 'Silver Relic Key', category: 'heroes', random: true, description: 'Single standard recruitment key.',
    price: { kind: 'gems', amount: 150 }, grants: [{ type: 'silverKeys', amount: 1 }], limit: { count: 10, window: 'daily' } },
  { sku: 'gold_key_gems', name: 'Gold Relic Key', category: 'heroes', random: true, description: 'Single premium recruitment key.',
    price: { kind: 'gems', amount: 600 }, grants: [{ type: 'goldKeys', amount: 1 }], limit: { count: 5, window: 'daily' } },

  // ---- Speed-ups ----
  { sku: 'speed_m', name: 'Speed-up Cache', category: 'speedups', badge: 'POPULAR', description: '24 hours of speed-ups + 500 gems.',
    price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'speedupMinutes', amount: 1440 }, { type: 'gems', amount: 500 }] },
  { sku: 'speed_l', name: 'Speed-up Vault', category: 'speedups', description: '5 days of speed-ups + 2,500 gems.',
    price: { kind: 'real', usd: 49.99 }, grants: [{ type: 'speedupMinutes', amount: 7200 }, { type: 'gems', amount: 2500 }] },
  { sku: 'speed_gems_60', name: '60-min Speed-up', category: 'speedups', description: 'One hour of universal speed-ups.',
    price: { kind: 'gems', amount: 180 }, grants: [{ type: 'speedupMinutes', amount: 60 }] },
  { sku: 'stamina_gems', name: 'Stamina Flask', category: 'speedups', description: '+60 stamina.',
    price: { kind: 'gems', amount: 100 }, grants: [{ type: 'stamina', amount: 60 }], limit: { count: 5, window: 'daily' } },

  // ---- Dome shields (PvP protection) ----
  { sku: 'shield_8h', name: 'Dome Shield · 8h', category: 'shields', description: 'Blocks all raids on your dome for 8 hours. Attacking another commander drops it.',
    price: { kind: 'gems', amount: 400 }, grants: [{ type: 'shield', hours: 8 }] },
  { sku: 'shield_24h', name: 'Dome Shield · 24h', category: 'shields', description: 'A full day of raid immunity.',
    price: { kind: 'gems', amount: 1000 }, grants: [{ type: 'shield', hours: 24 }] },
  { sku: 'shield_pack', name: 'Fortress Bundle', category: 'shields', badge: 'BEST VALUE', description: '3-day shield, 2,000 gems and instant healing supplies.',
    price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'shield', hours: 72 }, { type: 'gems', amount: 2000 }, { type: 'resources', bag: { rations: 20000, orichalcum: 800 } }], limit: { count: 2, window: 'weekly' } },

  // ---- Gems ----
  { sku: 'gems_100', name: 'Pouch of Tide Gems', category: 'gems', description: '100 Tide Gems.', price: { kind: 'real', usd: 0.99 }, grants: [{ type: 'gems', amount: 100 }] },
  { sku: 'gems_1200', name: 'Chest of Tide Gems', category: 'gems', badge: '+20%', description: '1,200 Tide Gems.', price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'gems', amount: 1200 }] },
  { sku: 'gems_6500', name: 'Hoard of Tide Gems', category: 'gems', badge: '+30%', description: '6,500 Tide Gems.', price: { kind: 'real', usd: 49.99 }, grants: [{ type: 'gems', amount: 6500 }] },
  { sku: 'gems_14000', name: 'Sovereign Treasury', category: 'gems', badge: '+40%', description: '14,000 Tide Gems.', price: { kind: 'real', usd: 99.99 }, grants: [{ type: 'gems', amount: 14000 }] },

  // ---- VIP exclusive ----
  { sku: 'vip_daily_free', name: 'VIP Daily Chest', category: 'vip', description: 'Free every day. Contents scale with VIP level.', price: { kind: 'free' }, requires: { vip: 1 },
    limit: { count: 1, window: 'daily' }, grants: [] },
  { sku: 'vip_daily_pack', name: 'VIP Daily Pack', category: 'vip', badge: '800% VALUE', description: 'VIP-only daily bundle: gems, stamina, speed-ups, orichalcum.', price: { kind: 'real', usd: 0.99 }, requires: { vip: 1 },
    limit: { count: 1, window: 'daily' }, grants: [{ type: 'gems', amount: 120 }, { type: 'stamina', amount: 40 }, { type: 'speedupMinutes', amount: 60 }, { type: 'resources', bag: { orichalcum: 600 } }] },
  { sku: 'vip_weekly_pack', name: 'VIP Weekly Armory', category: 'vip', description: 'VIP 3+: Relic Essence, skill manuals and a Gold Key every week.', price: { kind: 'real', usd: 4.99 }, requires: { vip: 3 },
    limit: { count: 1, window: 'weekly' }, grants: [{ type: 'relicEssence', amount: 40 }, { type: 'skillManuals', amount: 15 }, { type: 'goldKeys', amount: 1 }, { type: 'gems', amount: 300 }] },
  { sku: 'vip_sovereign', name: 'Sovereign Coffer', category: 'vip', badge: 'VIP 8+', description: 'Whale-tier weekly: 8 Gold Keys, 200 Relic Essence, 3 days of speed-ups, 5,000 gems.', price: { kind: 'real', usd: 99.99 }, requires: { vip: 8 },
    limit: { count: 1, window: 'weekly' }, random: true, grants: [{ type: 'goldKeys', amount: 8 }, { type: 'relicEssence', amount: 200 }, { type: 'speedupMinutes', amount: 4320 }, { type: 'gems', amount: 5000 }] },

  // ---- Dome skins ----
  { sku: 'skin_leviathan', name: 'Leviathan Bone Dome', category: 'skins', description: 'Ivory leviathan ribs and teal glass. Visible in your base and on the world map. +2% troop HP.',
    price: { kind: 'real', usd: 9.99 }, limit: { count: 1, window: 'lifetime' }, grants: [{ type: 'skin', skinId: 'leviathan_bone' }] },
  { sku: 'skin_ember', name: 'Abyssal Ember Dome', category: 'skins', description: 'Blackened iron veined with molten vent light. +3% heat output.',
    price: { kind: 'real', usd: 14.99 }, limit: { count: 1, window: 'lifetime' }, grants: [{ type: 'skin', skinId: 'abyssal_ember' }] },
];

export const SKU_BY_ID = Object.fromEntries(CATALOG.map((s) => [s.sku, s])) as Record<string, Sku>;
