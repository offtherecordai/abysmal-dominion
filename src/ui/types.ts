import type { Cohort, MetricsSummary } from '../core/metrics';
import type { ScanResult } from '../core/heroes';
import type { TerrPlace } from './territory';
import { type GearSlot } from '../data/heroes';
import { type Squad } from '../data/troops';
import { type Board } from '../core/social';
import type { EngUi } from './engineering';
import type { FleetUi } from './fleet';
import { type CovTab } from './expcov';
import type { BadgeId, CovOrder, TierLevel } from '../core/covorder';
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
  | { kind: 'crew' } | { kind: 'getres'; plot: string }
  | { kind: 'odds' } | { kind: 'storm' } | { kind: 'beacon' } | { kind: 'intro'; step?: number } | { kind: 'biome'; id: string } | { kind: 'settings'; canInstall: boolean } | { kind: 'battery' } | { kind: 'radar' } | { kind: 'skin'; id: string } | { kind: 'firstpack' } | { kind: 'gear'; heroId: string; slot: GearSlot }
  | { kind: 'reports' } | { kind: 'reportview'; id: string } | { kind: 'playback'; id: string; round: number; speed: number }
  /** Ghost Veil: the inventory, the overwrite prompt for a tier, and the shatter warning holding the hostile action it interrupted. */
  | { kind: 'veil' } | { kind: 'veilconfirm'; tier: G.VeilTier } | { kind: 'veilshatter'; act: string; v: string } | { kind: 'truceconfirm'; act: string; v: string; tag: string } | { kind: 'resupply' }
  | { kind: 'info'; key: string }
  /** Avatars: the picker, the photo crop, and the owners' review queue. */
  | { kind: 'avatar' } | { kind: 'avatarcrop' } | { kind: 'avatarqueue'; list: { userId: string; name: string; image: string; reports: number }[] | null }
  /** Sheets from the Events tab, the HUD status pill, the Trench map and the storm defense (screens.ts sheetModal). */
  | { kind: 'sheet'; key: 'calendar' | 'thermal' | 'contacts' | 'stormsched' | 'stormhelp' }
  /** Incoming Fleet: a hostile march's card (ui/foefleet.ts), from a tap on its sub or its commander's dome. */
  | { kind: 'foefleet'; id: string }
  /** 7-Day sign-in, and the Welcome Back summary of offline production (ui/engage.ts). */
  | { kind: 'signin' } | { kind: 'welcomeback'; w: import('./engage').WelcomeBack } | { kind: 'cmdrank' } | { kind: 'abyssalpass' } | { kind: 'mail'; tab: import('./mail').MailTab } | { kind: 'trench' } | { kind: 'savecode'; mode: 'export' | 'import'; code: string | null; err?: string }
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
  shopTab?: ShopTab; exTab?: ExTab; /** The Packs tab's deal filter. */ dealTab?: 'daily' | 'march' | 'o2'; packTab?: PackTab; /** Backpack search (across every tab). */ packQuery?: string; cmdTab?: 'rig' | 'skins' | 'fleet' | 'boards' | 'settings';
  /** The place (Dominion or Trench) the commander was in last: where the dock's place button returns to. */
  place?: 'base' | 'map';
  march: Squad; marchHero: string;
  /** Up to three heroes picked for the next fleet, lead first. */
  marchHeroes: string[]; selectedTarget: string | null; trainCount: Record<string, number>; board: Board; modal: Modal; timeScale: number; dev: boolean;
  /** Present only when playing against a game server. */
  net: NetUi | null;
  /** Text-field drafts (commander name, Covenant form, chat). */
  /** Chat (mini-chat bar and full chat). */
  chat: ChatUi;
  forms: { rename: string; covName: string; covTag: string; chat: string; pinLabel: string; domeName: string; devKey: string; recover: string; delConfirm: string };
  /** Locked-viewport overlays: the Queues drawer, the MOTD bubble, the Dominion building sheet and the Trench Map hunts sheet. */
  queuesOpen?: boolean; motdOpen?: boolean; sheet?: boolean;
  /** The building sheet shows the building's interior (stations) instead of its upgrade panel. */
  interior?: boolean; mapPanel?: 'hunts' | 'gather' | 'search' | null;
  /** Sonar Search drawer on the Trench Map: what to look for (ui/sonarsearch.ts). */
  search?: import('./sonarsearch').SearchQuery;
  /** Trench Engineering overlay (the Naval Academy's tree): open branch and the node whose drawer is up. */
  eng?: EngUi | null;
  /** Submarine Drydock / Trench Medbay overlay, and the Medbay batch slider. */
  fleet?: FleetUi | null; repairN?: number;
  /** HEROES tab: the roster grid, or one hero's detail view. */
  heroDetail?: boolean;
  /** Covenant hub: sub-tab, selected Doctrine and the open rally being joined. */
  covTab: CovTab; covDoctrine: DoctrineId; rallyJoin: string | null;
  /** Covenant header details open; the member chosen as heir while leaving ('-' = leaving asked, no heir picked yet). */
  covHead?: boolean; covLeaveAsk?: string | null;
  /** Sub-tabs of the Quests, Events and (server / solo) Covenant screens. */
  questTab?: 'chapter' | 'daily' | 'milestones'; eventTab?: string; covTop?: 'mine' | 'chat' | 'war' | 'gifts';
  /** My Covenant: its inner page (members, flags, the Warlord's controls) and the member whose card is open. */
  covPage?: 'members' | 'flags' | 'warlord'; covMember?: string | null;
  /** The Warlord's drafts: tier titles being edited, and the new name and tag. */
  covDraft?: { titles: [string, string][]; name: string; tag: string; notice?: string } | null; covSolo?: 'create' | 'join' | 'invites'; covInv?: 'invite' | 'apply'; covWar?: 'rallies' | 'crucible';
  /** Sub-Level Push: open panel, chapter in view and the selected stage. */
  xp?: ExpUi;
}
export interface LiveRow { rank: number; name: string; value: number; you: boolean }
export interface RealTarget { id: string; name: string; magmacore: number; power: number; protected: boolean; veilUntil?: number; pact: string | null; inRange: boolean; travelSec: number }
export interface Intel { troops: Squad; defensePower: number; lootable: Partial<Record<string, number>>; at: number }
export interface CovenantInfo { id: string; name: string; tag: string; description: string; members: number; max: number; flag?: number }
/** `peer`: in Private chat, the other commander of the thread. `avatar`: the sender's portrait key, when known. */
export interface ChatMsg { id: string; senderId: string; name: string; text: string; at: number; you: boolean; tag: string; peer?: { id: string; name: string }; avatar?: string; /** A celebratory Covenant line from the game server (pack claimed, animated skin, top rank). */ cheer?: boolean; /** Offline sandbox chatter: a generated crew member, not a real commander. */ npc?: boolean }
/** The three channels of the bottom mini-chat bar (Universe, Covenant, Private). */
export type ChatChan = 'world' | 'pact' | 'private';
/**
 * Chat, shared by the bottom mini-chat bar and the full chat (Covenant > Chat, or the drawer the bar opens):
 * the bar's channel, the full chat's channel, the latest lines of each channel and when each was last viewed.
 */
export interface ChatUi {
  bar: ChatChan; open: boolean; channel: ChatChan | 'system';
  feeds: Record<ChatChan, ChatMsg[]>; seen: Record<ChatChan, number>;
  /** Private chat: the commander your next message goes to. */
  to: { id: string; name: string } | null;
  /** Offline play: what you typed this session (the simulated channels have no server to keep it). */
  sent: Record<ChatChan, ChatMsg[]>;
}
/** One member of your server Covenant, as the server's roster sends it (badges travel only to the same Covenant). */
export interface NetMember { id: string; name: string; power: number; magmacore: number; role: string; tier: TierLevel; badges: BadgeId[]; you: boolean; avatar?: string; online?: boolean }
export interface NetUi {
  status: 'connecting' | 'online' | 'offline';
  /** This account's id on the game server (shown in the owner panel only). */
  userId?: string;
  boards: Partial<Record<Board, { rows: LiveRow[]; you: LiveRow | null }>>;
  targets: RealTarget[] | null; intel: Record<string, Intel>;
  covenants: { mine: (CovenantInfo & { roster: NetMember[]; order: CovOrder; warlord: boolean }) | null; open: CovenantInfo[] } | null;
}

/** The owner's retention and spend report (server/src/metrics.ts). */
export interface MetricsView { summary: MetricsSummary; last30: MetricsSummary; cohorts: { day: string; c: Cohort }[] }
