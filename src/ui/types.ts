import type { Cohort, MetricsSummary } from '../core/metrics';
import type { ScanResult } from '../core/heroes';
import type { TerrPlace } from './territory';
import { type GearSlot } from '../data/heroes';
import { type Squad } from '../data/troops';
import { type Board } from '../core/social';
import type { EngUi } from './engineering';
import type { FleetUi } from './fleet';
import { type CovTab } from './expcov';
import type { DoctrineId } from '../data/covenant';
import * as G from '../core/veil';
import type { Grant } from '../monetization/catalog';
import type { ExpUi } from './sublevel';

import type { PackTab } from '../core/backpack';
export type ShopTab = 'stock' | 'exchange' | 'crucible' | 'covenant' | 'depths' | 'skins' | 'crystals';
export type ExTab = 'packs' | 'cards' | 'pass' | 'prestige' | 'veil';
export type Tab = 'base' | 'quests' | 'events' | 'sublevel' | 'heroes' | 'barracks' | 'research' | 'map' | 'raids' | 'covenant' | 'store' | 'backpack' | 'commander';

export type Modal =
  | { kind: 'offer'; id: string } | { kind: 'confirmbuy'; ref: string; offer?: boolean } | { kind: 'preview' } | { kind: 'report' } | { kind: 'findtags'; heroId: string } | { kind: 'recruit'; key: 'silver' | 'gold'; results: ScanResult[]; /** performance.now() when the reveal began; 0 once skipped. */ at?: number }
  | { kind: 'odds' } | { kind: 'storm' } | { kind: 'beacon' } | { kind: 'intro' } | { kind: 'settings'; canInstall: boolean } | { kind: 'battery' } | { kind: 'radar' } | { kind: 'gear'; heroId: string; slot: GearSlot }
  | { kind: 'reports' } | { kind: 'reportview'; id: string } | { kind: 'playback'; id: string; round: number; speed: number }
  /** Ghost Veil: the inventory, the overwrite prompt for a tier, and the shatter warning holding the hostile action it interrupted. */
  | { kind: 'veil' } | { kind: 'veilconfirm'; tier: G.VeilTier } | { kind: 'veilshatter'; act: string; v: string } | { kind: 'truceconfirm'; act: string; v: string; tag: string } | { kind: 'resupply' }
  | { kind: 'info'; key: string }
  /** Sheets from the Events tab, the HUD status pill, the Trench map and the storm defense (screens.ts sheetModal). */
  | { kind: 'sheet'; key: 'calendar' | 'thermal' | 'contacts' | 'stormsched' | 'stormhelp' }
  | { kind: 'breach' } | { kind: 'breachnotice' } | { kind: 'packitem'; id: string; n: number; q?: string } | { kind: 'enforcer' } | { kind: 'enforcerkey' } | { kind: 'metrics'; report: MetricsView | null; error?: string }
  /** Account recovery: this account's code (once fetched or made), a busy flag and the last error. */
  | { kind: 'recovery'; code?: string | null; busy?: boolean; err?: string }
  /** Account deletion: the player types DELETE to confirm. */
  | { kind: 'deleteacct'; busy?: boolean; err?: string }
  /** Sub-Level Push: the squad editor (a draft of the 5 slots and the slot being filled) and a reward pop-up. */
  | { kind: 'xsquad'; draft: string[]; pick: number | null; g: number; target?: 'exp' | 'attack' | 'defense' | 'dive' | 'escort' } /** The reward pop-up: `chest` (a sprite key) makes it a chest opening with no words; `tag` is the short header over the title; `pts` adds an activity-points tile. */
  | { kind: 'xreward'; title: string; grants: Grant[]; note?: string; tag?: string; chest?: string; pts?: number } | null;

export interface UiState {
  /** Relocation preview mode: every tap on the Trench Map places the Exact Teleport footprint. */
  relocating: boolean;
  /** An officer placing a Covenant structure or a Tactical Pin on the Trench Map (ui/territory.ts). */
  terrPlace: TerrPlace | null;
  tab: Tab; selectedPlot: string; selectedTile: string | null; selectedHero: string;
  /** The Shop: which shop is open, and the Exchange's own section. */
  shopTab?: ShopTab; exTab?: ExTab; packTab?: PackTab; cmdTab?: 'skins' | 'fleet' | 'boards' | 'settings';
  /** The place (Dominion or Trench) the commander was in last: where the dock's place button returns to. */
  place?: 'base' | 'map';
  march: Squad; marchHero: string;
  /** Up to three heroes picked for the next fleet, lead first. */
  marchHeroes: string[]; selectedTarget: string | null; trainCount: Record<string, number>; board: Board; modal: Modal; timeScale: number; dev: boolean;
  /** Present only when playing against a game server. */
  net: NetUi | null;
  /** Text-field drafts (commander name, Covenant form, chat). */
  forms: { rename: string; covName: string; covTag: string; chat: string; pinLabel: string; domeName: string; devKey: string; recover: string; delConfirm: string };
  /** Locked-viewport overlays: the Queues drawer, the MOTD bubble, the Dominion building sheet and the Trench Map hunts sheet. */
  queuesOpen?: boolean; motdOpen?: boolean; sheet?: boolean; mapPanel?: 'hunts' | 'gather' | null;
  /** Trench Engineering overlay (the Research Archive's tree): open branch and the node whose drawer is up. */
  eng?: EngUi | null;
  /** Submarine Drydock / Trench Medbay overlay, and the Medbay batch slider. */
  fleet?: FleetUi | null; repairN?: number;
  /** HEROES tab: the roster grid, or one hero's detail view. */
  heroDetail?: boolean;
  /** Covenant hub: sub-tab, selected Doctrine and the open rally being joined. */
  covTab: CovTab; covDoctrine: DoctrineId; rallyJoin: string | null;
  /** Sub-tabs of the Quests, Events and (server / solo) Covenant screens. */
  questTab?: 'chapter' | 'daily' | 'milestones'; eventTab?: string; covTop?: 'mine' | 'chat' | 'war' | 'gifts'; covSolo?: 'create' | 'join' | 'invites'; covInv?: 'invite' | 'apply'; covWar?: 'rallies' | 'crucible';
  /** Sub-Level Push: open panel, chapter in view and the selected stage. */
  xp?: ExpUi;
}
export interface LiveRow { rank: number; name: string; value: number; you: boolean }
export interface RealTarget { id: string; name: string; magmacore: number; power: number; protected: boolean; veilUntil?: number; pact: string | null; inRange: boolean; travelSec: number }
export interface Intel { troops: Squad; defensePower: number; lootable: Partial<Record<string, number>>; at: number }
export interface CovenantInfo { id: string; name: string; tag: string; description: string; members: number; max: number }
export interface ChatMsg { id: string; senderId: string; name: string; text: string; at: number; you: boolean; tag: string }
export interface NetUi {
  status: 'connecting' | 'online' | 'offline';
  /** This account's id on the game server (shown in the owner panel only). */
  userId?: string;
  boards: Partial<Record<Board, { rows: LiveRow[]; you: LiveRow | null }>>;
  targets: RealTarget[] | null; intel: Record<string, Intel>;
  covenants: { mine: (CovenantInfo & { roster: { id: string; name: string; power: number; magmacore: number; role: string; you: boolean }[] }) | null; open: CovenantInfo[] } | null;
  chat: { channel: 'world' | 'pact' | 'system'; messages: ChatMsg[] };
}

/** The owner's retention and spend report (server/src/metrics.ts). */
export interface MetricsView { summary: MetricsSummary; last30: MetricsSummary; cohorts: { day: string; c: Cohort }[] }
