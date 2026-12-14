/**
 * Crisp vector art in the cobalt / bioluminescent cyan, green and violet palette: submarine silhouettes for the four
 * fleet classes, deep-sea hero silhouettes with rarity tier frames, gear slot icons and Trench Map resource nodes.
 *
 * Painted art is drop-in: PNGs under public/sprites/ (heroes/<id>.png, subs/<class>.png, gear/<slot>.png, map/<node>.png,
 * map/kraken.png, map/distress_beacon.png) are probed once at startup and replace the vector art wherever they load;
 * a missing file simply keeps the vector (or the older painted sprite) in place, with no code change.
 */
import { HERO_BY_ID, HEROES, IDLE_HEROES, heroPortraitPath, type GearSlot, type HeroDef, type Rarity } from '../data/heroes';
import type { TroopClass } from '../data/troops';
import type { NodeKind } from '../core/gather';
import { esc, sprite } from './html';
import { SEA_MONSTERS } from '../data/content';
import type { IntelContact } from '../core/intel';

// ---------------- Submarines ----------------
/** One colour per troop type, all from the deep-sea palette: cobalt Diver, cyan Spearhead, steel Hullguard, violet Goliath. */
export const CLASS_COLOR: Record<TroopClass, string> = { sapper: '#5b8cff', rifleman: '#38d6ff', ironclad: '#9fbcd6', rally: '#b794ff' };
/** Painted portrait of each troop type (public/sprites/troops, cut from assets/art/troop-roster-concept.jpg). */
export const TROOP_ART: Record<TroopClass, string> = { ironclad: 'troops/hullguard.webp', rifleman: 'troops/spearhead.webp', sapper: 'troops/diver.webp', rally: 'troops/goliath.webp' };
const SUB_PARTS: Record<TroopClass, string> = {
  sapper: `<path class="hull" d="M10 32C14 22 40 20 70 21L96 23C108 24 114 29 114 32S108 40 96 41L70 43C40 44 14 42 10 32Z"/>
    <path class="hull" d="M52 21L56 12H70L74 21Z"/><rect class="pod" x="38" y="40" width="38" height="8" rx="4"/>
    <path class="fin" d="M12 32L2 23L7 32L2 41Z"/><path class="trim" d="M24 32H104"/>
    <circle class="lamp" cx="82" cy="30" r="1.8"/><circle class="lamp" cx="90" cy="30" r="1.8"/><circle class="lamp" cx="98" cy="30" r="1.8"/>
    <path class="beam" d="M114 32L120 28V36Z"/>`,
  rifleman: `<path class="hull" d="M8 31C12 23 36 21 66 21L100 23C110 24 116 28 116 31S110 38 100 39L66 41C36 41 12 39 8 31Z"/>
    <path class="hull" d="M46 21L50 10H64L68 21Z"/><path class="trim" d="M57 10V4M57 4H62"/>
    <rect class="tube" x="102" y="25" width="16" height="3.2" rx="1.6"/><rect class="tube" x="102" y="33" width="16" height="3.2" rx="1.6"/>
    <path class="fin" d="M10 31L1 22L5 31L1 40Z"/><path class="fin" d="M70 21L78 15H86L82 22Z"/>
    <path class="trim" d="M22 31H98"/><circle class="lamp" cx="88" cy="29" r="1.8"/><circle class="lamp" cx="95" cy="29" r="1.8"/>`,
  ironclad: `<path class="hull" d="M8 34C10 22 34 18 64 18L98 20C110 22 116 28 116 34S110 46 98 47L64 49C34 50 10 46 8 34Z"/>
    <path class="hull" d="M38 18L43 5H72L78 18Z"/><rect class="pod" x="82" y="13" width="12" height="6" rx="2"/><rect class="pod" x="22" y="14" width="12" height="6" rx="2"/>
    <path class="trim" d="M34 22V46M54 20V48M74 20V48M94 22V46"/><path class="trim" d="M16 34H110"/>
    <path class="fin" d="M10 34L0 24L5 34L0 44Z"/><circle class="lamp" cx="104" cy="31" r="2"/><circle class="lamp" cx="104" cy="38" r="2"/>`,
  rally: `<path class="hull" d="M6 33C10 24 34 22 64 22L102 24C112 25 118 29 118 33S112 41 102 42L64 44C34 44 10 42 6 33Z"/>
    <path class="hull" d="M42 22L47 11H75L80 22Z"/><path class="trim" d="M61 11V1"/><path class="flag" d="M61 2L75 5.5L61 9Z"/>
    <path class="ring" d="M53 8A9 9 0 0 1 69 8M49 5A14 14 0 0 1 73 5"/>
    <path class="fin" d="M8 33L0 25L4 33L0 41Z"/><path class="trim" d="M20 33H110"/>
    <circle class="lamp" cx="86" cy="31" r="1.8"/><circle class="lamp" cx="93" cy="31" r="1.8"/><circle class="lamp" cx="100" cy="31" r="1.8"/><circle class="lamp" cx="107" cy="31" r="1.8"/>`,
};
/** The commander's fleet skin, set before each render (main.ts). */
let fleetSkin: string | undefined;
export const setFleetSkin = (id: string | undefined) => { fleetSkin = id; };
/** Side-on submarine for a fleet class (nose to the right): the painted sprite when present, else the vector. */
export function subSvg(cls: TroopClass, extra = ''): string {
  const art = `subs/${SUB_FILE[cls]}.png`;
  // A fleet skin (core/fleetlook.ts) repaints all four classes.
  if (artFound.has(art) && fleetSkin) return `<img class="sub-svg sub-art skinned c-${cls} ${extra}" src="${sprite(`fleet/${fleetSkin}_${SUB_FILE[cls]}.webp`)}" style="--sc:${CLASS_COLOR[cls]}" alt="" draggable="false">`;
  if (artFound.has(art)) return `<img class="sub-svg sub-art c-${cls} ${extra}" src="${sprite(art)}" style="--sc:${CLASS_COLOR[cls]}" alt="" draggable="false">`;
  return `<svg class="sub-svg c-${cls} ${extra}" viewBox="0 0 120 56" style="--sc:${CLASS_COLOR[cls]}" aria-hidden="true">${SUB_PARTS[cls]}</svg>`;
}

// ---------------- Hero silhouettes ----------------
/** Hero grades: Standard blue, Veteran purple, Apex bright abyssal teal. */
export const RARITY_COLOR: Record<Rarity, string> = { rare: '#4f8dff', epic: '#a78bfa', mythic: '#5eead4' };
const HELM: Record<HeroDef['look']['helm'], string> = {
  dome: '<circle class="hp" cx="50" cy="50" r="24"/><circle class="vz" cx="50" cy="52" r="11.5"/><circle class="bolt" cx="30" cy="50" r="2"/><circle class="bolt" cx="70" cy="50" r="2"/><circle class="bolt" cx="50" cy="29" r="2"/>',
  visor: '<rect class="hp" x="27" y="25" width="46" height="48" rx="15"/><rect class="vz" x="32" y="44" width="36" height="9" rx="4.5"/><path class="ln" d="M50 26V40M36 62H64"/>',
  crest: '<circle class="hp" cx="50" cy="51" r="23"/><path class="hp" d="M50 14L60 34H40Z"/><circle class="vz" cx="50" cy="53" r="11"/><path class="ln" d="M50 16V30"/>',
  lamp: '<circle class="hp" cx="50" cy="51" r="23"/><path class="ln thick" d="M50 28C50 16 64 10 74 16"/><circle class="glow" cx="76" cy="19" r="5"/><circle class="vz" cx="50" cy="53" r="11"/>',
  horn: '<circle class="hp" cx="50" cy="51" r="23"/><path class="hp" d="M32 36C22 30 20 18 26 12C28 22 34 28 38 30Z"/><path class="hp" d="M68 36C78 30 80 18 74 12C72 22 66 28 62 30Z"/><path class="vz" d="M38 50H62L58 60H42Z"/>',
};
const WEAPON: Record<HeroDef['look']['weapon'], string> = {
  harpoon: '<path class="wp" d="M88 118L95 22"/><path class="wp-tip" d="M95 14L99 26L95 23L91 26Z"/>',
  trident: '<path class="wp" d="M89 118L94 26"/><path class="wp" d="M86 30L87 16M94 26L95 12M102 30L103 16M86 30H102"/>',
  torpedo: '<rect class="wp-body" x="74" y="56" width="12" height="42" rx="6"/><path class="wp-tip" d="M74 62L80 50L86 62Z"/><path class="ln" d="M74 90H86"/>',
  shield: '<path class="wp-body" d="M4 74H30V100C30 110 22 116 17 118C12 116 4 110 4 100Z"/><path class="ln" d="M17 78V112M8 92H26"/>',
  lantern: '<path class="ln" d="M90 70V84"/><rect class="wp-body" x="83" y="84" width="14" height="18" rx="4"/><circle class="glow" cx="90" cy="93" r="4.5"/>',
  anchor: '<path class="wp" d="M90 70V112M82 78H98M78 104C80 114 100 114 102 104"/><circle class="wp-body" cx="90" cy="68" r="4"/>',
  flag: '<path class="wp" d="M90 118V18"/><path class="flagw" d="M90 20L114 28L90 38Z"/>',
};
/** Inline SVG silhouette of a hero, coloured by rarity. */
export function heroSvg(h: HeroDef, cls = ''): string {
  const c = RARITY_COLOR[h.rarity], id = `hg_${h.id}`;
  return `<svg class="hero-svg ${cls}" viewBox="0 0 100 120" style="--rc:${c}" aria-hidden="true">
    <defs><radialGradient id="${id}b" cx=".5" cy=".42" r=".6"><stop offset="0" stop-color="${c}" stop-opacity=".38"/><stop offset="1" stop-color="#030a18" stop-opacity="0"/></radialGradient>
      <linearGradient id="${id}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1e3f8f"/><stop offset="1" stop-color="#071433"/></linearGradient></defs>
    <rect width="100" height="120" fill="url(#${id}b)"/>
    <g fill="url(#${id}a)">${WEAPON[h.look.weapon]}
      <path class="hp" d="M12 120C12 94 26 80 50 80S88 94 88 120Z"/>
      <ellipse class="hp" cx="22" cy="91" rx="14" ry="10"/><ellipse class="hp" cx="78" cy="91" rx="14" ry="10"/>
      <ellipse class="hp" cx="50" cy="77" rx="22" ry="6"/>${HELM[h.look.helm]}
      <path class="ln" d="M38 100H62M50 86V118M28 104L36 112M72 104L64 112"/></g></svg>`;
}

// ---------------- Drop-in painted art ----------------
const SUB_FILE: Record<TroopClass, string> = { sapper: 'scout', rifleman: 'striker', ironclad: 'dreadnought', rally: 'rally' };
/** Alloy and Isotope Strata Pockets reuse the ore formation, recoloured in the stylesheet (.k-alloy steel, .k-isotope violet glow). */
const NODE_FILE: Record<NodeKind, string> = { kelp: 'kelp_grove', gas: 'gas_vent', ore: 'ore_vein', alloy: 'alloy_vein', isotope: 'isotope_vein' };
const GEAR_FILES: GearSlot[] = ['helm', 'harpoon', 'exosuit', 'rebreather'];
export const KRAKEN_ART = 'map/kraken.png';
export const BEACON_ART = 'map/distress_beacon.png';
/** Optional painted Ghost Veil dome (transparent PNG, 4:3, rim on the bottom edge). Without it ui/veilfx.ts draws the dome. */
export const VEIL_ART = 'map/ghost_veil.png';
/**
 * The Thermal-Breach dome (square, transparent, plasma jets fading out inside its own box): it replaces your Home
 * Dome on the Trench Map while the hull burns. Cut from assets/art/2118.jpg by tools/thermal-breach-sprite.py.
 */
export const BREACH_ART = 'map/thermal_breach.webp';
/** Every optional painted file the game looks for at startup. */
/** Painted Covenant doctrine icons (public/sprites/doctrines/<id>.png, 256² transparent); missing ones keep the line icon. */
export const DOCTRINE_FILES = ['torpedo', 'hull', 'drydock', 'medbay', 'currents', 'harvest'].map((d) => `doctrines/${d}.png`);
export const ART_FILES = [
  ...HEROES.map((h) => heroPortraitPath(h.id)),
  ...Object.values(SUB_FILE).map((f) => `subs/${f}.png`),
  ...GEAR_FILES.map((g) => `gear/${g}.png`),
  ...Object.values(NODE_FILE).map((f) => `map/${f}.png`),
  KRAKEN_ART, BEACON_ART, VEIL_ART, BREACH_ART,
  ...DOCTRINE_FILES,
];
const artFound = new Set<string>();
/** True once the painted file at public/sprites/<path> has loaded. */
export const hasArt = (path: string) => artFound.has(path);
let probed = false;
/** Look for the drop-in painted files; `onFound` re-renders (batched) as they turn up. Missing files keep the vector art. */
export function probeArt(onFound: () => void) {
  if (probed || typeof Image === 'undefined') return;
  probed = true;
  let queued = false;
  for (const path of ART_FILES) {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (!img.naturalWidth) return;
      artFound.add(path);
      if (!queued) { queued = true; setTimeout(() => { queued = false; onFound(); }, 60); }
    };
    img.src = sprite(path);
  }
}
/** A Leviathan or Kraken's map art: Kraken rallies use the painted Trench Kraken when it has been delivered. */
export const monsterArt = (m: { rally: boolean; sprite: string; storm?: unknown }) => (m.rally && !m.storm && artFound.has(KRAKEN_ART) ? KRAKEN_ART : m.sprite);
/**
 * The storm aura laid over a storm boss's picture (a transparent overlay): crackling
 * blue-cyan electricity on the solo (Leviathan-class) bosses, swirling violet bioluminescence on the rallied
 * (Kraken-class) ones.
 */
export const surgeAura = (m: { rally: boolean }) => `<i class="surge-aura ${m.rally ? 'kra' : 'lev'}" style="background-image:url(${sprite(`storm/aura_${m.rally ? 'kraken' : 'leviathan'}.webp`)})" aria-hidden="true"></i>`;
const SURGE_NODE_FILE = { gas: 'map/surge_vent.png', kelp: 'map/salvage_pod.png' } as const;
/** A node the storm has laid bare: the Exposed Thermal Vent (erupting plume) or the Sunken Salvage Pod (pulsing viewport). */
export function surgeNodeArt(kind: 'gas' | 'kelp'): string {
  const src = sprite(SURGE_NODE_FILE[kind]);
  return `<span class="node-svg surge-node k-${kind}"><img class="node-art" src="${src}" alt="" draggable="false"><i class="sn-fx"${kind === 'gas' ? ` style="background-image:url(${src})"` : ''} aria-hidden="true"></i>${kind === 'gas' ? '<i class="sn-fx f2" aria-hidden="true"></i>' : ''}</span>`;
}
/** A hero's short call-sign: the surname, without the quoted nickname. */
export const heroShort = (id: string) => (HERO_BY_ID[id]?.name ?? id).replace(/\s*"[^"]+"\s*/, ' ').trim().split(' ').slice(-1)[0];
/** A hero portrait: drop-in PNG → existing painted art → SVG silhouette. */
export function heroPortrait(id: string, cls = ''): string {
  const h = HERO_BY_ID[id]; if (!h) return '';
  if (artFound.has(heroPortraitPath(id))) return `<img class="hero-img painted ${cls}" src="${sprite(heroPortraitPath(id))}" alt="${esc(h.name)}" draggable="false">`;
  if (h.sprite) return `<img class="hero-img ${cls}" src="${sprite(h.sprite)}" alt="${esc(h.name)}" draggable="false">`;
  return heroSvg(h, cls);
}

/**
 * A hero's three-frame idle loop over the painted portrait (the faction champions): lamps flicker and suit seams pulse.
 * The frames cross-fade on a CSS loop, so nothing runs per frame; reduced motion shows the still portrait only.
 */
export function heroIdle(id: string): string {
  if (!IDLE_HEROES.has(id) || !artFound.has(heroPortraitPath(id))) return '';
  return `<span class="hero-idle" aria-hidden="true">${[1, 2, 3].map((k) => `<img class="hi-f f${k}" src="${sprite(`heroes/${id}_idle${k}.webp`)}" alt="" draggable="false">`).join('')}</span>`;
}

// ---------------- Gear & class icons ----------------
export const GEAR_SVG: Record<GearSlot, string> = {
  helm: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="11" r="8"/><circle cx="12" cy="12" r="3.6"/><path d="M5 18h14v3H5z"/></svg>',
  harpoon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20L18 6"/><path d="M15 4l6-1-1 6-2-2-3 3-2-2 3-3z"/><path d="M4 20l3-1-2-2z"/></svg>',
  exosuit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3h8l4 4-2 3v11H6V10L4 7z"/><path d="M9 10h6M9 14h6M12 3v18"/></svg>',
  rebreather: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="6" height="15" rx="3"/><path d="M9 9h3a3 3 0 0 1 3 3v1"/><rect x="13" y="13" width="8" height="6" rx="3"/></svg>',
};
export const CLASS_ICON: Record<TroopClass, string> = {
  sapper: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 12l5-4M12 4v2M12 18v2M4 12h2M18 12h2"/></svg>',
  rifleman: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h13l5-3v6l-5-3"/><path d="M3 9v6"/></svg>',
  ironclad: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/></svg>',
  rally: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V3"/><path d="M6 4l12 3-12 5"/><path d="M14 16a4 4 0 0 1 6 0M12 13a7 7 0 0 1 10 0"/></svg>',
};
/** A gear slot's icon: the painted sprite when present, else the line-art SVG. */
export const gearArt = (slot: GearSlot) => (artFound.has(`gear/${slot}.png`) ? `<img src="${sprite(`gear/${slot}.png`)}" alt="" draggable="false">` : GEAR_SVG[slot]);
export const classIcon = (c: TroopClass) => `<i class="cls-ico" style="--sc:${CLASS_COLOR[c]}">${CLASS_ICON[c]}</i>`;

// ---------------- Trench Map Strata Pockets: 3/4 seabed formations ----------------
export const NODE_COLOR: Record<NodeKind, string> = { kelp: '#34f5a4', gas: '#38d6ff', ore: '#b794ff', alloy: '#c9d6e3', isotope: '#e879f9' };
const NODE_PARTS: Record<NodeKind, string> = {
  kelp: `<ellipse class="bed" cx="50" cy="88" rx="38" ry="9"/>
    <path class="frond" d="M30 88C24 66 34 52 28 30C38 46 40 66 36 88Z"/><path class="frond" d="M48 88C42 58 56 40 50 12C62 34 60 62 56 88Z"/>
    <path class="frond" d="M66 88C64 70 74 58 72 40C80 56 78 72 72 88Z"/>
    <circle class="bulb" cx="29" cy="34" r="3"/><circle class="bulb" cx="51" cy="16" r="3.5"/><circle class="bulb" cx="72" cy="44" r="3"/><circle class="bulb" cx="44" cy="52" r="2.2"/>`,
  gas: `<ellipse class="bed" cx="50" cy="88" rx="38" ry="9"/>
    <path class="rock" d="M30 88L38 54H46L50 40H56L62 60H68L74 88Z"/><path class="vent" d="M48 42H58"/>
    <path class="plume" d="M53 40C44 30 60 24 50 12C64 20 58 30 66 36C62 40 58 40 53 40Z"/>
    <circle class="bulb" cx="56" cy="22" r="2.4"/><circle class="bulb" cx="47" cy="30" r="1.8"/>`,
  ore: `<ellipse class="bed" cx="50" cy="88" rx="38" ry="9"/>
    <path class="rock" d="M18 88L28 62L44 56L60 60L78 66L84 88Z"/>
    <path class="crystal" d="M36 66L42 36L50 62Z"/><path class="crystal" d="M48 64L58 22L66 62Z"/><path class="crystal" d="M64 70L72 46L78 72Z"/>
    <path class="glint" d="M58 26L60 44M42 40L44 54"/>`,
  alloy: `<ellipse class="bed" cx="50" cy="88" rx="38" ry="9"/>
    <path class="rock" d="M16 88L24 66L40 60L58 62L76 64L86 88Z"/><path class="rock" d="M40 60L50 52L64 56L58 62Z"/>
    <path class="crystal" d="M30 70L34 50L40 68Z"/><path class="crystal" d="M42 66L46 30L54 64Z"/><path class="crystal" d="M54 66L62 40L68 66Z"/><path class="crystal" d="M66 72L72 54L76 72Z"/>
    <path class="glint" d="M47 34L48 52M62 44L63 56"/>`,
  isotope: `<ellipse class="bed" cx="50" cy="88" rx="38" ry="9"/>
    <path class="rock" d="M20 88L30 64L46 58L62 62L80 70L84 88Z"/><path class="rock" d="M34 70L42 62L54 66L48 74Z"/>
    <ellipse class="halo" cx="52" cy="46" rx="20" ry="24"/>
    <path class="crystal" d="M40 66L46 38L52 64Z"/><path class="crystal" d="M50 64L54 18L62 62Z"/><path class="crystal" d="M60 68L68 42L72 70Z"/>
    <circle class="bulb" cx="54" cy="24" r="2.6"/><circle class="bulb" cx="46" cy="44" r="1.8"/><circle class="bulb" cx="67" cy="48" r="1.8"/>
    <path class="glint" d="M54 24L56 46"/>`,
};
/** A pocket's painting (drawn on the Trench Map's pocket canvas): the kind's, or a storm's surge pocket. */
export const nodeArtUrl = (kind: NodeKind, surge = false) => sprite(surge && (kind === 'gas' || kind === 'kelp') ? SURGE_NODE_FILE[kind] : `map/${NODE_FILE[kind]}.png`);
export function nodeSvg(kind: NodeKind): string {
  const art = `map/${NODE_FILE[kind]}.png`;
  if (artFound.has(art)) return `<img class="node-svg node-art k-${kind}" src="${sprite(art)}" style="--nc:${NODE_COLOR[kind]}" alt="" draggable="false">`;
  return `<svg class="node-svg k-${kind}" viewBox="0 0 100 96" style="--nc:${NODE_COLOR[kind]}" aria-hidden="true">${NODE_PARTS[kind]}</svg>`;
}

/** Art for a sonar contact (painted drop-in art when present); shared with the radar modal. */
export const INTEL_ART = (c: IntelContact) => {
  if (c.kind === 'kraken' && hasArt(KRAKEN_ART)) return KRAKEN_ART;
  if (c.monsterId) { const m = SEA_MONSTERS.find((x) => x.id === c.monsterId); return m ? monsterArt(m) : 'beast_eel'; }
  if (c.kind === 'rescue') return hasArt(BEACON_ART) ? BEACON_ART : 'map_sub_salvage';
  return c.rarity === 'epic' ? 'map_vent' : 'map_ruin';
};
