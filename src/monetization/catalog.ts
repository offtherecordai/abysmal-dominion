import type { ResourceBag } from '../data/resources';
import type { MaterialId } from '../data/materials';
import type { GearSlot, Rarity } from '../data/heroes';
import type { Squad } from '../data/troops';
import type { VeilTier } from '../core/veil';

/** Everything the game can give a player. Store SKUs, quests, events, chests and passes all use Grants. */
export type Grant =
  | { type: 'crystals'; amount: number }
  | { type: 'batteryPacks'; amount: number }
  | { type: 'batteryCells'; amount: number }
  | { type: 'resources'; bag: ResourceBag }
  | { type: 'acceleratorMinutes'; amount: number }
  | { type: 'silverKeys'; amount: number }
  | { type: 'goldKeys'; amount: number }
  | { type: 'bioSignatures'; heroId: string | 'universal'; amount: number }
  /** Blank BioTags of a hero grade (each becomes one BioTag of any hero of that grade). */
  | { type: 'blankTags'; rarity: Rarity; amount: number }
  /** BioTags for one hero of a grade, picked when the reward is opened. */
  | { type: 'tagDraw'; rarity: Rarity; amount: number }
  | { type: 'heroUnlock'; heroId: string }
  | { type: 'gear'; heroId: string; slot: GearSlot; level: number; stars?: number }
  | { type: 'stamina'; amount: number }
  | { type: 'skillManuals'; amount: number }
  | { type: 'combatManuals'; amount: number }
  | { type: 'relicEssence'; amount: number }
  /** Core Fuel Cells: each lights Core Overdrive once during an Abyssal Pressure Storm (core/storm.ts). */
  | { type: 'fuelCells'; amount: number }
  | { type: 'troops'; squad: Partial<Squad> }
  | { type: 'prestigePoints'; amount: number }
  | { type: 'builderDrone'; days: number | 'permanent' }
  /** Permanent extra march queues (March Packs): +amount, up to three in all. */
  | { type: 'marchQueue'; amount: number }
  | { type: 'monthlyCard'; tier: 'basic' | 'elite'; days: number }
  | { type: 'seasonPass' }
  /** Sub-Level Push: Sortie Manuals (level Sortie Skills), Gear Blueprints (forge gear), a Gear Chest (an Armory piece) and the Deep-Sea Pass. */
  | { type: 'expManuals'; amount: number }
  | { type: 'blueprints'; amount: number }
  | { type: 'gearChest'; level: number }
  | { type: 'depthPass' }
  | { type: 'skin'; skinId: string }
  /** Crafting materials (data/materials.ts): Rig Plating, Isotope Slivers, Transit Vouchers and the rest. */
  | { type: 'material'; id: MaterialId; amount: number }
  /** Abyssal Pearls (the Deep-Core Dive's currency) and an exclusive nameplate frame (data/cosmetics.ts). */
  | { type: 'pearls'; amount: number }
  | { type: 'frame'; id: string }
  /** Ghost Veil consumables for the inventory (core/veil.ts). */
  | { type: 'veil'; tier: VeilTier; amount: number }
  /** Dome teleport items (core/citadel.ts). */
  | { type: 'teleport'; kind: 'random' | 'exact'; amount: number }
  /** Legacy: hours of dome protection from before the Ghost Veil. Granted as the matching Ghost Veil item; new content uses `veil`. */
  | { type: 'shield'; hours: number }
  /** Auto-Dredge / Auto-Hunt Pass days (core/loops.ts) and Abyssal Roulette Chips. */
  | { type: 'autoPass'; days: number }
  | { type: 'chips'; amount: number };

/** The free chest every commander of Prestige 1 or more can open once a day. */
export const FREE_DAILY_SKU = 'prestige_daily_free';
export type StoreCategory = 'featured' | 'chain' | 'offers' | 'prestige' | 'builder' | 'monthly' | 'pass' | 'heroes' | 'accelerators' | 'batteries' | 'crystals' | 'skins' | 'veils' | 'storm';

export interface Sku {
  sku: string;
  name: string;
  category: StoreCategory;
  description: string;
  price: { kind: 'real'; usd: number } | { kind: 'crystals'; amount: number } | { kind: 'free' };
  grants: Grant[];
  limit?: { count: number; window: 'lifetime' | 'daily' | 'weekly' | 'season' };
  badge?: string;
  /** Requirements to see/buy. */
  /** `after`: the Supply Chain step before this one must be bought (or claimed) in the current window first. */
  requires?: { prestige?: number; tutorialDone?: boolean; after?: string };
  /** Contains randomized items (gacha keys) — hidden where paid random items are restricted. */
  random?: boolean;
}

export const CATALOG: Sku[] = [
  // ---- Surge Supply (Abyssal Pressure Storm): convenience only, never shown after a defeat, no purchase caps or timers. Buying one lights the Covenant Supply Beacon. ----
  { sku: 'surge_overdrive_kit', name: 'Surge Overdrive Kit', category: 'storm', badge: 'STORM',
    description: 'Core Fuel Cells for Core Overdrive, Oxygen Canisters and a march Hydro-Accelerator. Every member of your Covenant gets a free Supply Crate.',
    price: { kind: 'real', usd: 1.99 }, grants: [{ type: 'fuelCells', amount: 2 }, { type: 'batteryCells', amount: 2 }, { type: 'acceleratorMinutes', amount: 60 }] },
  { sku: 'abyssal_fleet_supply', name: 'Abyssal Fleet Supply', category: 'storm', badge: 'STORM',
    description: 'A storm\'s worth of supplies: Core Fuel Cells, Oxygen Canisters and submarine Hydro-Accelerators. Every member of your Covenant gets a free Supply Crate.',
    price: { kind: 'real', usd: 4.99 }, grants: [{ type: 'fuelCells', amount: 5 }, { type: 'batteryPacks', amount: 2 }, { type: 'batteryCells', amount: 3 }, { type: 'acceleratorMinutes', amount: 240 }] },
  // ---- Instant conversion ----
  { sku: 'first_topup', name: 'First Top-Up: Herald\'s Awakening', category: 'featured', badge: 'ONE-TIME',
    description: 'Apex hero Korrath "Trench-Eye" Vane + his Abyssal Mythic Harpoon, a permanent second Builder Drone (two upgrades at once), 300 Crystals and 4h of Hydro-Accelerators.',
    price: { kind: 'real', usd: 0.99 }, limit: { count: 1, window: 'lifetime' }, requires: { tutorialDone: true },
    grants: [{ type: 'heroUnlock', heroId: 'korrath' }, { type: 'builderDrone', days: 'permanent' }, { type: 'gear', heroId: 'korrath', slot: 'harpoon', level: 75, stars: 1 }, { type: 'crystals', amount: 300 }, { type: 'acceleratorMinutes', amount: 240 }] },
  { sku: 'builder_drone', name: 'Second Builder Drone · Permanent', category: 'builder', badge: 'ESSENTIAL',
    description: 'A brass construction drone joins your crew forever — two upgrades at once.',
    price: { kind: 'real', usd: 4.99 }, limit: { count: 1, window: 'lifetime' }, grants: [{ type: 'builderDrone', days: 'permanent' }, { type: 'crystals', amount: 300 }] },
  { sku: 'builder_drone_intro', name: 'Builder Drone · Intro Price', category: 'builder', badge: '40% OFF',
    description: 'Permanent second builder at a one-time introductory price.',
    price: { kind: 'real', usd: 2.99 }, limit: { count: 1, window: 'lifetime' }, grants: [{ type: 'builderDrone', days: 'permanent' }] },
  // ---- Abyssal Supply Chain: five steps a week, each one opening the next; free chests between the paid ones ----
  { sku: 'chain_1', name: 'Supply Chain · Step 1', category: 'chain', badge: '1', description: 'Opens the chain.',
    price: { kind: 'real', usd: 0.99 }, limit: { count: 1, window: 'weekly' }, requires: { tutorialDone: true },
    grants: [{ type: 'crystals', amount: 120 }, { type: 'acceleratorMinutes', amount: 60 }, { type: 'chips', amount: 2 }, { type: 'resources', bag: { obsidian: 20000, ventgas: 15000 } }] },
  { sku: 'chain_2', name: 'Supply Chain · Free Chest', category: 'chain', badge: 'FREE', description: 'A free chest between the paid steps.',
    price: { kind: 'free' }, limit: { count: 1, window: 'weekly' }, requires: { tutorialDone: true, after: 'chain_1' },
    grants: [{ type: 'acceleratorMinutes', amount: 30 }, { type: 'batteryCells', amount: 2 }, { type: 'chips', amount: 1 }] },
  { sku: 'chain_3', name: 'Supply Chain · Step 3', category: 'chain', badge: '3', description: 'The big middle step.',
    price: { kind: 'real', usd: 4.99 }, limit: { count: 1, window: 'weekly' }, requires: { tutorialDone: true, after: 'chain_2' },
    grants: [{ type: 'crystals', amount: 600 }, { type: 'blankTags', rarity: 'epic', amount: 2 }, { type: 'material', id: 'rigPlating', amount: 6 }, { type: 'chips', amount: 5 }, { type: 'acceleratorMinutes', amount: 180 }] },
  { sku: 'chain_4', name: 'Supply Chain · Free Chest', category: 'chain', badge: 'FREE', description: 'A free chest between the paid steps.',
    price: { kind: 'free' }, limit: { count: 1, window: 'weekly' }, requires: { tutorialDone: true, after: 'chain_3' },
    grants: [{ type: 'combatManuals', amount: 10 }, { type: 'crystals', amount: 60 }, { type: 'chips', amount: 2 }] },
  { sku: 'chain_5', name: 'Supply Chain · Step 5', category: 'chain', badge: '5', description: 'The top of the chain.',
    price: { kind: 'real', usd: 9.99 }, limit: { count: 1, window: 'weekly' }, requires: { tutorialDone: true, after: 'chain_4' },
    grants: [{ type: 'crystals', amount: 1300 }, { type: 'blankTags', rarity: 'mythic', amount: 1 }, { type: 'material', id: 'rigPlating', amount: 12 }, { type: 'chips', amount: 10 }, { type: 'acceleratorMinutes', amount: 480 }] },
  // ---- Free Daily Gift: at the top of Daily Deals, for every commander, once a UTC day ----
  { sku: 'daily_free_gift', name: 'Free Daily Gift', category: 'featured', badge: 'FREE', description: 'A free gift every day: an Oxygen Canister, a Hydro-Accelerator and a few Crystals.',
    price: { kind: 'free' }, limit: { count: 1, window: 'daily' }, grants: [{ type: 'batteryCells', amount: 1 }, { type: 'acceleratorMinutes', amount: 15 }, { type: 'crystals', amount: 10 }] },
  // ---- March Packs: each opens one more march queue for good (3 base + 2 Fleet Coordination research + 3 packs = 8) ----
  { sku: 'march_pack_1', name: 'March Pack I', category: 'builder', badge: '+1 MARCH', description: 'Permanently unlock +1 March Queue, plus 2 Large Oxygen Canisters and a 1h Hydro-Accelerator.',
    price: { kind: 'real', usd: 4.99 }, limit: { count: 1, window: 'lifetime' }, grants: [{ type: 'marchQueue', amount: 1 }, { type: 'batteryPacks', amount: 2 }, { type: 'acceleratorMinutes', amount: 60 }] },
  { sku: 'march_pack_2', name: 'March Pack II', category: 'builder', badge: '+1 MARCH', description: 'Permanently unlock +1 March Queue, plus 4 Large Oxygen Canisters, 3h of Hydro-Accelerators and 300 Crystals.',
    price: { kind: 'real', usd: 9.99 }, limit: { count: 1, window: 'lifetime' }, grants: [{ type: 'marchQueue', amount: 1 }, { type: 'batteryPacks', amount: 4 }, { type: 'acceleratorMinutes', amount: 180 }, { type: 'crystals', amount: 300 }] },
  { sku: 'march_pack_3', name: 'March Pack III', category: 'builder', badge: '+1 MARCH', description: 'Permanently unlock +1 March Queue, plus 8 Large Oxygen Canisters, 8h of Hydro-Accelerators and 900 Crystals.',
    price: { kind: 'real', usd: 19.99 }, limit: { count: 1, window: 'lifetime' }, grants: [{ type: 'marchQueue', amount: 1 }, { type: 'batteryPacks', amount: 8 }, { type: 'acceleratorMinutes', amount: 480 }, { type: 'crystals', amount: 900 }] },
  { sku: 'builder_drone_rent', name: 'Builder Drone · 2 days', category: 'builder', description: 'Short rental paid with Crystals.',
    price: { kind: 'crystals', amount: 300 }, grants: [{ type: 'builderDrone', days: 2 }] },

  // ---- Sub-Level Push ----
  { sku: 'deep_sea_pass', name: 'Deep-Sea Pass', category: 'featured', badge: 'ONE-TIME',
    description: 'Opens the second Depth Milestones track for good: Apex BioTags, a Gear Chest, Sortie Manuals and skill manuals at every milestone you clear, including the ones already behind you.',
    price: { kind: 'real', usd: 9.99 }, limit: { count: 1, window: 'lifetime' }, grants: [{ type: 'depthPass' }] },
  { sku: 'trench_strike_bundle', name: 'Trench Strike Bundle', category: 'featured', badge: 'SUB-LEVEL',
    description: 'Squad upgrades for a stubborn boss stage: Combat Manuals for hero levels, Sortie Manuals for Ultimates, Gear Blueprints and 300 Crystals.',
    price: { kind: 'real', usd: 4.99 }, limit: { count: 2, window: 'weekly' },
    grants: [{ type: 'combatManuals', amount: 80 }, { type: 'expManuals', amount: 60 }, { type: 'blueprints', amount: 30 }, { type: 'crystals', amount: 300 }] },

  // ---- Recurring ----
  { sku: 'card_basic', name: 'Monthly Crystal Card', category: 'monthly', badge: '30 DAYS',
    description: '300 Crystals now, then daily: 100 Crystals + 30 Oxygen (O₂) + 15m Hydro-Accelerator for 30 days.',
    price: { kind: 'real', usd: 4.99 }, grants: [{ type: 'crystals', amount: 300 }, { type: 'monthlyCard', tier: 'basic', days: 30 }] },
  { sku: 'card_elite', name: 'Elite Crystal Card', category: 'monthly', badge: 'BEST VALUE',
    description: '980 Crystals now, then daily: 300 Crystals + 60 Oxygen (O₂) + 1h Hydro-Accelerators + 400 Abyssal Alloy for 30 days.',
    price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'crystals', amount: 980 }, { type: 'monthlyCard', tier: 'elite', days: 30 }] },
  { sku: 'auto_pass', name: 'Auto-Dredge Pass', category: 'monthly', badge: '30 DAYS',
    description: 'For 30 days, idle fleets keep working while you are away: dredging Strata Pockets or hunting Sea Monsters (pick on the card). The haul waits on the Dome when you return. Plus 300 Crystals now.',
    price: { kind: 'real', usd: 4.99 }, grants: [{ type: 'autoPass', days: 30 }, { type: 'crystals', amount: 300 }] },
  { sku: 'relic_pass', name: 'Abyssal Pass Premium', category: 'pass', badge: 'EXCLUSIVE SKINS',
    description: '30-day premium track: Deep-Pulse Relay Beacons, Apex BioTags, and the exclusive Magma Core Eclipse + Sovereign Pearl Crown dome skins.',
    price: { kind: 'real', usd: 19.99 }, limit: { count: 1, window: 'season' }, grants: [{ type: 'seasonPass' }] },

  // ---- Heroes ----
  { sku: 'gold_keys_5', name: 'Deep-Pulse Relay Beacon ×5', category: 'heroes', random: true, description: '5 Deep-Pulse Relay Beacons: Veteran and Apex BioTags, with a chance of a direct recruit.',
    price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'goldKeys', amount: 5 }] },
  { sku: 'gold_keys_30', name: 'Deep-Pulse Relay Beacon ×30', category: 'heroes', random: true, badge: '+25%', description: '30 Deep-Pulse Relay Beacons + 30 Standard Blank BioTags.',
    price: { kind: 'real', usd: 49.99 }, grants: [{ type: 'goldKeys', amount: 30 }, { type: 'bioSignatures', heroId: 'universal', amount: 30 }] },
  { sku: 'signatures_isolde', name: 'Mako BioTag Chest', category: 'heroes', description: '60 Mako BioTags for Caspian "Volt" Mako (Apex): enough to recruit him and promote him twice. Direct, no randomness.',
    price: { kind: 'real', usd: 19.99 }, grants: [{ type: 'bioSignatures', heroId: 'caspian', amount: 60 }], limit: { count: 2, window: 'weekly' } },
  { sku: 'silver_key_crystals', name: 'Standard Relay Beacon', category: 'heroes', random: true, description: 'One Standard Relay Beacon for the Sonar Relay.',
    price: { kind: 'crystals', amount: 150 }, grants: [{ type: 'silverKeys', amount: 1 }], limit: { count: 10, window: 'daily' } },
  { sku: 'gold_key_crystals', name: 'Deep-Pulse Relay Beacon', category: 'heroes', random: true, description: 'One Deep-Pulse Relay Beacon for the Sonar Relay.',
    price: { kind: 'crystals', amount: 600 }, grants: [{ type: 'goldKeys', amount: 1 }], limit: { count: 5, window: 'daily' } },

  // ---- Hydro-Accelerators ----
  { sku: 'accelerator_cache', name: 'Hydro-Accelerator Cache', category: 'accelerators', badge: 'POPULAR', description: '24 hours of Hydro-Accelerators + 500 Crystals.',
    price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'acceleratorMinutes', amount: 1440 }, { type: 'crystals', amount: 500 }] },
  { sku: 'accelerator_vault', name: 'Hydro-Accelerator Vault', category: 'accelerators', description: '5 days of Hydro-Accelerators + 2,500 Crystals.',
    price: { kind: 'real', usd: 49.99 }, grants: [{ type: 'acceleratorMinutes', amount: 7200 }, { type: 'crystals', amount: 2500 }] },
  { sku: 'accelerator_60m', name: '60-min Hydro-Accelerator', category: 'accelerators', description: 'One hour of universal Hydro-Accelerators.',
    price: { kind: 'crystals', amount: 180 }, grants: [{ type: 'acceleratorMinutes', amount: 60 }] },
  { sku: 'stamina_crystals', name: 'Oxygen Flask', category: 'accelerators', description: '+60 Oxygen (O₂).',
    price: { kind: 'crystals', amount: 100 }, grants: [{ type: 'stamina', amount: 60 }], limit: { count: 5, window: 'daily' } },

  // ---- Ghost Veil (PvP protection): six duration tiers, delivered to the inventory and raised from there ----
  { sku: 'veil_2h', name: '2-Hour Ghost Veil', category: 'veils', badge: '2H', description: 'A short spectral dome: no raids, rallies or recon probes can touch your dome for 2 hours.',
    price: { kind: 'crystals', amount: 120 }, grants: [{ type: 'veil', tier: '2h', amount: 1 }] },
  { sku: 'veil_8h', name: '8-Hour Ghost Veil', category: 'veils', badge: '8H', description: 'Cover for a night at sea: your dome is hidden from raids and recon for 8 hours.',
    price: { kind: 'crystals', amount: 400 }, grants: [{ type: 'veil', tier: '8h', amount: 1 }] },
  { sku: 'veil_24h', name: '24-Hour Ghost Veil', category: 'veils', badge: '24H', description: 'A full day under the veil. Hunt, dredge and rally Krakens freely while it stands.',
    price: { kind: 'crystals', amount: 1000 }, grants: [{ type: 'veil', tier: '24h', amount: 1 }] },
  { sku: 'veil_3d', name: '3-Day Ghost Veil', category: 'veils', badge: '3D', description: 'Three days of protection for a long weekend away from the trench.',
    price: { kind: 'crystals', amount: 2500 }, grants: [{ type: 'veil', tier: '3d', amount: 1 }] },
  { sku: 'veil_7d', name: 'Weekly Fortress Pack', category: 'veils', badge: '7D', description: 'A 7-Day Ghost Veil, 2,000 Crystals and Medbay supplies: a whole week out of reach.',
    price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'veil', tier: '7d', amount: 1 }, { type: 'crystals', amount: 2000 }, { type: 'resources', bag: { rations: 20000, orichalcum: 800 } }], limit: { count: 2, window: 'weekly' } },
  { sku: 'veil_30d', name: 'Monthly Sovereign Pack', category: 'veils', badge: '30D', description: 'A 30-Day Ghost Veil, 6,500 Crystals and 24 hours of Hydro-Accelerators: a month of untouchable growth.',
    price: { kind: 'real', usd: 29.99 }, grants: [{ type: 'veil', tier: '30d', amount: 1 }, { type: 'crystals', amount: 6500 }, { type: 'acceleratorMinutes', amount: 1440 }], limit: { count: 1, window: 'weekly' } },

  // ---- Oxygen Supplies: Oxygen (O₂) for hunts, rallies and sonar (+1 every 5 minutes); saves call them batteries ----
  { sku: 'battery_cell', name: 'Small Oxygen Canister', category: 'batteries', description: '+30 Oxygen (O₂): a few more hunts.',
    price: { kind: 'crystals', amount: 30 }, grants: [{ type: 'batteryCells', amount: 1 }], limit: { count: 20, window: 'daily' } },
  { sku: 'battery_pack', name: 'Large Oxygen Canister', category: 'batteries', description: '+100 Oxygen (O₂), so you can keep hunting the trench for Leviathans, Trench Krakens and rival domes.',
    price: { kind: 'crystals', amount: 100 }, grants: [{ type: 'batteryPacks', amount: 1 }], limit: { count: 10, window: 'daily' } },
  { sku: 'battery_crate', name: 'Oxygen Canister Crate', category: 'batteries', description: '5 Large Oxygen Canisters (+500 O₂) for long hunts.',
    price: { kind: 'crystals', amount: 450 }, grants: [{ type: 'batteryPacks', amount: 5 }] },
  { sku: 'battery_cells', name: 'Abyssal Oxygen Reserve', category: 'batteries', badge: 'POPULAR', description: '10 Small Oxygen Canisters + 3 Large Oxygen Canisters + 100 Crystals.',
    price: { kind: 'real', usd: 1.99 }, grants: [{ type: 'batteryCells', amount: 10 }, { type: 'batteryPacks', amount: 3 }, { type: 'crystals', amount: 100 }] },
  { sku: 'battery_reactor', name: 'Trench Oxygen Bank', category: 'batteries', badge: 'BEST VALUE', description: '20 Small Oxygen Canisters + 10 Large Oxygen Canisters + 300 Crystals.',
    price: { kind: 'real', usd: 4.99 }, grants: [{ type: 'batteryCells', amount: 20 }, { type: 'batteryPacks', amount: 10 }, { type: 'crystals', amount: 300 }] },

  // ---- Crystals ----
  { sku: 'crystals_100', name: 'Pouch of Crystals', category: 'crystals', description: '100 Crystals.', price: { kind: 'real', usd: 0.99 }, grants: [{ type: 'crystals', amount: 100 }] },
  { sku: 'crystals_1200', name: 'Chest of Crystals', category: 'crystals', badge: '+20%', description: '1,200 Crystals.', price: { kind: 'real', usd: 9.99 }, grants: [{ type: 'crystals', amount: 1200 }] },
  { sku: 'crystals_6500', name: 'Hoard of Crystals', category: 'crystals', badge: '+30%', description: '6,500 Crystals.', price: { kind: 'real', usd: 49.99 }, grants: [{ type: 'crystals', amount: 6500 }] },
  { sku: 'crystals_14000', name: 'Sovereign Treasury', category: 'crystals', badge: '+40%', description: '14,000 Crystals.', price: { kind: 'real', usd: 99.99 }, grants: [{ type: 'crystals', amount: 14000 }] },

  // ---- Prestige exclusive ----
  { sku: 'prestige_daily_free', name: 'Prestige Daily Chest', category: 'prestige', description: 'Free every day. Contents scale with Prestige level.', price: { kind: 'free' }, requires: { prestige: 1 },
    limit: { count: 1, window: 'daily' }, grants: [] },
  { sku: 'prestige_daily_pack', name: 'Prestige Daily Pack', category: 'prestige', badge: '800% VALUE', description: 'Prestige-only daily bundle: Crystals, Oxygen (O₂), Hydro-Accelerators, Abyssal Alloy.', price: { kind: 'real', usd: 0.99 }, requires: { prestige: 1 },
    limit: { count: 1, window: 'daily' }, grants: [{ type: 'crystals', amount: 120 }, { type: 'stamina', amount: 40 }, { type: 'acceleratorMinutes', amount: 60 }, { type: 'resources', bag: { orichalcum: 600 } }] },
  { sku: 'prestige_weekly_pack', name: 'Prestige Weekly Armory', category: 'prestige', description: 'Prestige 3+: Pulse Filaments, skill manuals and a Deep-Pulse Relay Beacon every week.', price: { kind: 'real', usd: 4.99 }, requires: { prestige: 3 },
    limit: { count: 1, window: 'weekly' }, grants: [{ type: 'relicEssence', amount: 40 }, { type: 'skillManuals', amount: 15 }, { type: 'goldKeys', amount: 1 }, { type: 'crystals', amount: 300 }] },
  { sku: 'prestige_sovereign', name: 'Sovereign Coffer', category: 'prestige', badge: 'Prestige 8+', description: 'Whale-tier weekly: 8 Deep-Pulse Relay Beacons, 200 Pulse Filaments, 3 days of Hydro-Accelerators, 5,000 Crystals.', price: { kind: 'real', usd: 99.99 }, requires: { prestige: 8 },
    limit: { count: 1, window: 'weekly' }, random: true, grants: [{ type: 'goldKeys', amount: 8 }, { type: 'relicEssence', amount: 200 }, { type: 'acceleratorMinutes', amount: 4320 }, { type: 'crystals', amount: 5000 }] },

  // ---- Dome skins ----
  { sku: 'cosmetic_tidecaller', name: 'Tidecaller Pack', category: 'skins', badge: 'LOOKS ONLY', description: 'The Glacier Tide dome and the Tidecaller nameplate. Visible in your base, on the Trench Map and on your profile. No stats: looks only.',
    price: { kind: 'real', usd: 4.99 }, limit: { count: 1, window: 'lifetime' }, grants: [{ type: 'skin', skinId: 'glacier_tide' }, { type: 'frame', id: 'tidecaller' }] },
  { sku: 'skin_leviathan', name: 'Leviathan Bone Dome', category: 'skins', description: 'Ivory leviathan ribs and teal glass. Visible in your base and on the world map. +2% troop HP.',
    price: { kind: 'real', usd: 9.99 }, limit: { count: 1, window: 'lifetime' }, grants: [{ type: 'skin', skinId: 'leviathan_bone' }] },
  { sku: 'skin_ember', name: 'Abyssal Ember Dome', category: 'skins', description: 'Blackened iron veined with molten vent light. +3% heat output.',
    price: { kind: 'real', usd: 14.99 }, limit: { count: 1, window: 'lifetime' }, grants: [{ type: 'skin', skinId: 'abyssal_ember' }] },
];

export const SKU_BY_ID = Object.fromEntries(CATALOG.map((s) => [s.sku, s])) as Record<string, Sku>;
