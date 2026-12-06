import type { ResourceBag } from '../data/resources';
import type { GearSlot } from '../data/heroes';
import type { Squad } from '../data/troops';
import type { VeilTier } from '../core/veil';

/** Everything the game can give a player. Store SKUs, quests, events, chests and passes all use Grants. */
export type Grant =
  | { type: 'gems'; amount: number }
  | { type: 'batteryPacks'; amount: number }
  | { type: 'batteryCells'; amount: number }
  | { type: 'resources'; bag: ResourceBag }
  | { type: 'speedupMinutes'; amount: number }
  | { type: 'silverKeys'; amount: number }
  | { type: 'goldKeys'; amount: number }
  | { type: 'heroShards'; heroId: string | 'universal'; amount: number }
  | { type: 'heroUnlock'; heroId: string }
  | { type: 'gear'; heroId: string; slot: GearSlot; level: number; stars?: number }
  | { type: 'stamina'; amount: number }
  | { type: 'skillManuals'; amount: number }
  | { type: 'combatManuals'; amount: number }
  | { type: 'relicEssence'; amount: number }
  /** Core Fuel Cells: each lights Core Overdrive once during an Abyssal Pressure Storm (core/storm.ts). */
  | { type: 'fuelCells'; amount: number }
  | { type: 'troops'; squad: Partial<Squad> }
  | { type: 'vipPoints'; amount: number }
  | { type: 'builderDrone'; days: number | 'permanent' }
  | { type: 'monthlyCard'; tier: 'basic' | 'elite'; days: number }
  | { type: 'seasonPass' }
  /** Abyssal Expedition: Expedition Manuals (level Expedition skills), Gear Blueprints (forge gear), a Gear Chest (an Armory piece) and the Deep-Sea Pass. */
  | { type: 'expManuals'; amount: number }
  | { type: 'blueprints'; amount: number }
  | { type: 'gearChest'; level: number }
  | { type: 'depthPass' }
  | { type: 'skin'; skinId: string }
  /** Ghost Veil consumables for the inventory (core/veil.ts). */
  | { type: 'veil'; tier: VeilTier; amount: number }
  /** Dome teleport items (core/citadel.ts). */
  | { type: 'teleport'; kind: 'random' | 'exact'; amount: number }
  /** Legacy: hours of dome protection from before the Ghost Veil. Granted as the matching Ghost Veil item; new content uses `veil`. */
  | { type: 'shield'; hours: number };

export type StoreCategory = 'featured' | 'offers' | 'vip' | 'builder' | 'monthly' | 'pass' | 'heroes' | 'speedups' | 'batteries' | 'gems' | 'skins' | 'veils' | 'storm';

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
  // ---- Surge Supply (Abyssal Pressure Storm): convenience only, never shown after a defeat, no purchase caps or timers. Buying one lights the Covenant Supply Beacon. ----
  { sku: 'surge_overdrive_kit', name: 'Surge Overdrive Kit', category: 'storm', badge: 'STORM',
    description: 'Core Fuel Cells for Core Overdrive, Searchlight batteries and a march speed-up. Every member of your Covenant gets a free Supply Crate.',
    price: { kind: 'real', usd: 1.99 }, grants: [{ type: 'fuelCells', amount: 2 }, { type: 'batteryCells', amount: 2 }, { type: 'speedupMinutes', amount: 60 }] },
  { sku: 'abyssal_fleet_supply', name: 'Abyssal Fleet Supply', category: 'storm', badge: 'STORM',
    description: 'A storm\'s worth of supplies: Core Fuel Cells, Searchlight batteries and submarine speed-ups. Every member of your Covenant gets a free Supply Crate.',
    price: { kind: 'real', usd: 4.99 }, grants: [{ type: 'fuelCells', amount: 5 }, { type: 'batteryPacks', amount: 2 }, { type: 'batteryCells', amount: 3 }, { type: 'speedupMinutes', amount: 240 }] },
  // ---- Instant conversion ----
  { sku: 'first_topup', name: 'First Top-Up: Herald\'s Awakening', category: 'featured', badge: 'ONE-TIME',
    description: 'Mythic hero Korrath "Trench-Eye" Vane + his Mythic Relic Harpoon, 300 Crystals and 2h of speed-ups.',
    price: { kind: 'real', usd: 0.99 }, limit: { count: 1, window: 'lifetime' }, requires: { tutorialDone: true },
    grants: [{ type: 'heroUnlock', heroId: 'korrath' }, { type: 'gear', heroId: 'korrath', slot: 'harpoon', level: 75, stars: 1 }, { type: 'gems', amount: 300 }, { type: 'speedupMinutes', amount: 120 }] },
  { sku: 'builder_drone', name: 'Second Builder Drone · Permanent', category: 'builder', badge: 'ESSENTIAL',
    description: 'A brass construction drone joins your crew forever — two upgrades at once.',
    price: { kind: 'real', usd: 4.99 }, limit: { count: 1, window: 'lifetime' }, grants: [{ type: 'builderDrone', days: 'permanent' }, { type: 'gems', amount: 300 }] },
  { sku: 'builder_drone_intro', name: 'Builder Drone · Intro Price', category: 'builder', badge: '40% OFF',
    description: 'Permanent second builder at a one-time introductory price.',
    price: { kind: 'real', usd: 2.99 }, limit: { count: 1, window: 'lifetime' }, grants: [{ type: 'builderDrone', days: 'permanent' }] },
  { sku: 'builder_drone_rent', name: 'Builder Drone · 2 days', category: 'builder', description: 'Short rental paid with Crystals.',
    price: { kind: 'gems', amount: 300 }, grants: [{ type: 'builderDrone', days: 2 }] },

  // ---- Abyssal Expedition ----
  { sku: 'deep_sea_pass', name: 'Deep-Sea Pass', category: 'featured', badge: 'ONE-TIME',
    description: 'Opens the second Depth Milestones track for good: Mythic hero shards, a Gear Chest, Expedition Manuals and skill manuals at every milestone you clear, including the ones already behind you.',
    price: { kind: 'real', usd: 9.99 }, limit: { count: 1, window: 'lifetime' }, grants: [{ type: 'depthPass' }] },
  { sku: 'trench_strike_bundle', name: 'Trench Strike Bundle', category: 'featured', badge: 'EXPEDITION',
    description: 'Squad upgrades for a stubborn boss node: Combat Manuals for hero levels, Expedition Manuals for Ultimates, Gear Blueprints and 300 Crystals.',
    price: { kind: 'real', usd: 4.99 }, limit: { count: 2, window: 'weekly' },
    grants: [{ type: 'combatManuals', amount: 80 }, { type: 'expManuals', amount: 60 }, { type: 'blueprints', amount: 30 }, { type: 'gems', amount: 300 }] },

  // ---- Recurring ----
  { sku: 'card_basic', name: 'Supply Card', category: 'monthly', badge: '30 DAYS',
    description: '300 Crystals now, then daily: 100 Crystals + 30 Searchlight Charge + 15m speed-up for 30 days.',
    price: { kind: 'real', usd: 4.99 }, grants: [{ type: 'gems', amount: 300 }, { type: 'monthlyCard', tier: 'basic', days: 30 }] },
  { sku: 'card_elite', name: 'Elite Supply Card', category: 'monthly', badge: 'BEST VALUE',
    description: '980 Crystals now, then daily: 300 Crystals + 60 Searchlight Charge + 1h speed-ups + 400 Abyssal Alloy for 30 days.',
    price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'gems', amount: 980 }, { type: 'monthlyCard', tier: 'elite', days: 30 }] },
  { sku: 'relic_pass', name: 'Season Relic Pass', category: 'pass', badge: 'EXCLUSIVE SKINS',
    description: '30-day premium track: Gold Keys, Mythic shards, and the exclusive Magma Core Eclipse + Sovereign Pearl Crown dome skins.',
    price: { kind: 'real', usd: 19.99 }, limit: { count: 1, window: 'season' }, grants: [{ type: 'seasonPass' }] },

  // ---- Heroes ----
  { sku: 'gold_keys_5', name: 'Gold Relic Key ×5', category: 'heroes', random: true, description: '5 premium recruitment keys (Epic or Mythic every pull).',
    price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'goldKeys', amount: 5 }] },
  { sku: 'gold_keys_30', name: 'Gold Relic Key ×30', category: 'heroes', random: true, badge: '+25%', description: '30 Gold Keys + 30 universal shards.',
    price: { kind: 'real', usd: 49.99 }, grants: [{ type: 'goldKeys', amount: 30 }, { type: 'heroShards', heroId: 'universal', amount: 30 }] },
  { sku: 'shards_isolde', name: 'Caspian Shard Chest', category: 'heroes', description: '60 Caspian "Volt" Mako shards (Mythic) — direct, no randomness.',
    price: { kind: 'real', usd: 19.99 }, grants: [{ type: 'heroShards', heroId: 'caspian', amount: 60 }], limit: { count: 2, window: 'weekly' } },
  { sku: 'silver_key_gems', name: 'Silver Relic Key', category: 'heroes', random: true, description: 'Single standard recruitment key.',
    price: { kind: 'gems', amount: 150 }, grants: [{ type: 'silverKeys', amount: 1 }], limit: { count: 10, window: 'daily' } },
  { sku: 'gold_key_gems', name: 'Gold Relic Key', category: 'heroes', random: true, description: 'Single premium recruitment key.',
    price: { kind: 'gems', amount: 600 }, grants: [{ type: 'goldKeys', amount: 1 }], limit: { count: 5, window: 'daily' } },

  // ---- Speed-ups ----
  { sku: 'speed_m', name: 'Speed-up Cache', category: 'speedups', badge: 'POPULAR', description: '24 hours of speed-ups + 500 Crystals.',
    price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'speedupMinutes', amount: 1440 }, { type: 'gems', amount: 500 }] },
  { sku: 'speed_l', name: 'Speed-up Vault', category: 'speedups', description: '5 days of speed-ups + 2,500 Crystals.',
    price: { kind: 'real', usd: 49.99 }, grants: [{ type: 'speedupMinutes', amount: 7200 }, { type: 'gems', amount: 2500 }] },
  { sku: 'speed_gems_60', name: '60-min Speed-up', category: 'speedups', description: 'One hour of universal speed-ups.',
    price: { kind: 'gems', amount: 180 }, grants: [{ type: 'speedupMinutes', amount: 60 }] },
  { sku: 'stamina_gems', name: 'Charge Flask', category: 'speedups', description: '+60 Searchlight Charge.',
    price: { kind: 'gems', amount: 100 }, grants: [{ type: 'stamina', amount: 60 }], limit: { count: 5, window: 'daily' } },

  // ---- Ghost Veil (PvP protection): six duration tiers, delivered to the inventory and raised from there ----
  { sku: 'veil_2h', name: '2-Hour Ghost Veil', category: 'veils', badge: '2H', description: 'A short spectral dome: no raids, rallies or recon probes can touch your dome for 2 hours.',
    price: { kind: 'gems', amount: 120 }, grants: [{ type: 'veil', tier: '2h', amount: 1 }] },
  { sku: 'veil_8h', name: '8-Hour Ghost Veil', category: 'veils', badge: '8H', description: 'Cover for a night at sea: your dome is hidden from raids and recon for 8 hours.',
    price: { kind: 'gems', amount: 400 }, grants: [{ type: 'veil', tier: '8h', amount: 1 }] },
  { sku: 'veil_24h', name: '24-Hour Ghost Veil', category: 'veils', badge: '24H', description: 'A full day under the veil. Hunt, gather and rally Krakens freely while it stands.',
    price: { kind: 'gems', amount: 1000 }, grants: [{ type: 'veil', tier: '24h', amount: 1 }] },
  { sku: 'veil_3d', name: '3-Day Ghost Veil', category: 'veils', badge: '3D', description: 'Three days of protection for a long weekend away from the trench.',
    price: { kind: 'gems', amount: 2500 }, grants: [{ type: 'veil', tier: '3d', amount: 1 }] },
  { sku: 'veil_7d', name: 'Weekly Fortress Pack', category: 'veils', badge: '7D', description: 'A 7-Day Ghost Veil, 2,000 Crystals and Medbay supplies: a whole week out of reach.',
    price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'veil', tier: '7d', amount: 1 }, { type: 'gems', amount: 2000 }, { type: 'resources', bag: { rations: 20000, orichalcum: 800 } }], limit: { count: 2, window: 'weekly' } },
  { sku: 'veil_30d', name: 'Monthly Sovereign Pack', category: 'veils', badge: '30D', description: 'A 30-Day Ghost Veil, 6,500 Crystals and 24 hours of speed-ups: a month of untouchable growth.',
    price: { kind: 'real', usd: 29.99 }, grants: [{ type: 'veil', tier: '30d', amount: 1 }, { type: 'gems', amount: 6500 }, { type: 'speedupMinutes', amount: 1440 }], limit: { count: 1, window: 'weekly' } },

  // ---- Battery Supply Packs: Searchlight Charge (Scan 10, SWEEP 20; +1 Charge every 5 minutes) ----
  { sku: 'battery_cell', name: 'Small Battery Cell', category: 'batteries', description: '+30 Searchlight Charge: three more Scans of the dark.',
    price: { kind: 'gems', amount: 30 }, grants: [{ type: 'batteryCells', amount: 1 }], limit: { count: 20, window: 'daily' } },
  { sku: 'battery_pack', name: 'Heavy Battery Pack', category: 'batteries', description: '+100 Searchlight Charge, so you can keep hunting the trench for Leviathans, Trench Krakens and rival domes.',
    price: { kind: 'gems', amount: 100 }, grants: [{ type: 'batteryPacks', amount: 1 }], limit: { count: 10, window: 'daily' } },
  { sku: 'battery_crate', name: 'Heavy Battery Crate', category: 'batteries', description: '5 Heavy Battery Packs (+500 Charge) for long hunts.',
    price: { kind: 'gems', amount: 450 }, grants: [{ type: 'batteryPacks', amount: 5 }] },
  { sku: 'battery_cells', name: 'Abyssal Power Cells', category: 'batteries', badge: 'POPULAR', description: '10 Small Battery Cells + 3 Heavy Battery Packs + 100 Crystals.',
    price: { kind: 'real', usd: 1.99 }, grants: [{ type: 'batteryCells', amount: 10 }, { type: 'batteryPacks', amount: 3 }, { type: 'gems', amount: 100 }] },
  { sku: 'battery_reactor', name: 'Trench Reactor Core', category: 'batteries', badge: 'BEST VALUE', description: '20 Small Battery Cells + 10 Heavy Battery Packs + 300 Crystals.',
    price: { kind: 'real', usd: 4.99 }, grants: [{ type: 'batteryCells', amount: 20 }, { type: 'batteryPacks', amount: 10 }, { type: 'gems', amount: 300 }] },

  // ---- Crystals ----
  { sku: 'gems_100', name: 'Pouch of Crystals', category: 'gems', description: '100 Crystals.', price: { kind: 'real', usd: 0.99 }, grants: [{ type: 'gems', amount: 100 }] },
  { sku: 'gems_1200', name: 'Chest of Crystals', category: 'gems', badge: '+20%', description: '1,200 Crystals.', price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'gems', amount: 1200 }] },
  { sku: 'gems_6500', name: 'Hoard of Crystals', category: 'gems', badge: '+30%', description: '6,500 Crystals.', price: { kind: 'real', usd: 49.99 }, grants: [{ type: 'gems', amount: 6500 }] },
  { sku: 'gems_14000', name: 'Sovereign Treasury', category: 'gems', badge: '+40%', description: '14,000 Crystals.', price: { kind: 'real', usd: 99.99 }, grants: [{ type: 'gems', amount: 14000 }] },

  // ---- VIP exclusive ----
  { sku: 'vip_daily_free', name: 'VIP Daily Chest', category: 'vip', description: 'Free every day. Contents scale with VIP level.', price: { kind: 'free' }, requires: { vip: 1 },
    limit: { count: 1, window: 'daily' }, grants: [] },
  { sku: 'vip_daily_pack', name: 'VIP Daily Pack', category: 'vip', badge: '800% VALUE', description: 'VIP-only daily bundle: Crystals, Searchlight Charge, speed-ups, Abyssal Alloy.', price: { kind: 'real', usd: 0.99 }, requires: { vip: 1 },
    limit: { count: 1, window: 'daily' }, grants: [{ type: 'gems', amount: 120 }, { type: 'stamina', amount: 40 }, { type: 'speedupMinutes', amount: 60 }, { type: 'resources', bag: { orichalcum: 600 } }] },
  { sku: 'vip_weekly_pack', name: 'VIP Weekly Armory', category: 'vip', description: 'VIP 3+: Relic Essence, skill manuals and a Gold Key every week.', price: { kind: 'real', usd: 4.99 }, requires: { vip: 3 },
    limit: { count: 1, window: 'weekly' }, grants: [{ type: 'relicEssence', amount: 40 }, { type: 'skillManuals', amount: 15 }, { type: 'goldKeys', amount: 1 }, { type: 'gems', amount: 300 }] },
  { sku: 'vip_sovereign', name: 'Sovereign Coffer', category: 'vip', badge: 'VIP 8+', description: 'Whale-tier weekly: 8 Gold Keys, 200 Relic Essence, 3 days of speed-ups, 5,000 Crystals.', price: { kind: 'real', usd: 99.99 }, requires: { vip: 8 },
    limit: { count: 1, window: 'weekly' }, random: true, grants: [{ type: 'goldKeys', amount: 8 }, { type: 'relicEssence', amount: 200 }, { type: 'speedupMinutes', amount: 4320 }, { type: 'gems', amount: 5000 }] },

  // ---- Dome skins ----
  { sku: 'skin_leviathan', name: 'Leviathan Bone Dome', category: 'skins', description: 'Ivory leviathan ribs and teal glass. Visible in your base and on the world map. +2% troop HP.',
    price: { kind: 'real', usd: 9.99 }, limit: { count: 1, window: 'lifetime' }, grants: [{ type: 'skin', skinId: 'leviathan_bone' }] },
  { sku: 'skin_ember', name: 'Abyssal Ember Dome', category: 'skins', description: 'Blackened iron veined with molten vent light. +3% heat output.',
    price: { kind: 'real', usd: 14.99 }, limit: { count: 1, window: 'lifetime' }, grants: [{ type: 'skin', skinId: 'abyssal_ember' }] },
];

export const SKU_BY_ID = Object.fromEntries(CATALOG.map((s) => [s.sku, s])) as Record<string, Sku>;
