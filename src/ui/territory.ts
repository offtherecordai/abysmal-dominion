/**
 * Covenant territory, on the Covenant screen and on the Trench Map: the Territory tab (Dome Cluster, reserves,
 * structures, the Leviathan Lure and its Abyssal Hunt, Tactical Pins and the comms feed), Diplomacy & Accords,
 * the cards for a structure / a pin / a picked spot of seabed, and the map layer itself (the lit
 * grid, acoustic tethers, the 3/4 isometric Bastion, Pylons and Lure, the Trench Behemoth, pins and Accord badges).
 * Rules live in core/territory.ts and core/accord.ts.
 */
import * as Bc from '../core/beacons';
import {
  ACCORDS, ACCORD_BLURB, ACCORD_COLOR, ACCORD_NAME, BEHEMOTH_NAME, CLUSTER, KRAKEN_COV_MILES, KRAKEN_MY_MILES, STRUCTURE_RADIUS, CONTRIBUTIONS_PER_DAY, LURE, PIN_BLURB, PIN_COLOR, PIN_KINDS, PIN_MAX, PIN_NAME,
  PYLON_MAX, RESERVE_CAP, RESERVE_PACKETS, STRUCTURE_BLURB, STRUCTURE_COST, STRUCTURE_NAME, type Accord, type PinKind, type StructureKind,
} from '../data/territory';
import { MATERIALS } from '../data/materials';
import { SEA_MONSTERS } from '../data/content';
import * as Ac from '../core/accord';
import { OFFICER_TIER, WARLORD, titleOf } from '../core/covorder';
/** "Admirals and Warlord", in this Covenant's own tier titles. */
const leaders = (s: GameState) => `${titleOf(s.covenant?.order, OFFICER_TIER, true)} and ${titleOf(s.covenant?.order, WARLORD)}`;
import * as Te from '../core/territory';
import type { Grant } from '../monetization/catalog';
import { rIcons } from './compact';
import { fromCoord } from '../core/mapgeo';
import { fmtNum, fmtTime } from '../core/format';
import type { GameState } from '../core/state';
import type { TacticalPin, TerrStructure } from '../core/fresh';
import { marchComposer, type ComposerUi } from './command';
import { esc, matIcon, sprite } from './html';
import { monsterArt } from './art';

export type TerrPlace = StructureKind | `pin:${PinKind}`;
const OWN = '#2dd4bf';
const coord = (X: number, Y: number) => `<button type="button" class="coord-link" data-act="gocoord" data-v="${X},${Y}" title="Show (${X}, ${Y}) on the Trench Map">(${X}, ${Y})</button>`;
const num = (n: number) => fmtNum(Math.floor(n));

// ---------------- Accord badges ----------------
/** Short badge text for a standing. */
export const ACCORD_SHORT: Record<Accord, string> = { allied: 'ALLIED', truce: 'TRUCE', neutral: 'NEUTRAL', hostile: 'HOSTILE' };
/** `acc-<standing>` for nameplates, borders and the hostile hull glow. */
export const accordClass = (s: GameState, tag: string | null | undefined) => (tag ? ` acc-${Ac.standing(s, tag)}` : '');
/** The Diplomacy badge under a nameplate: `[TAG]` in the Accord's colour plus its status (nothing for your own Covenant). */
export function accordChip(s: GameState, tag: string | null | undefined): string {
  if (!tag) return '';
  const st = Ac.standing(s, tag);
  return st === 'own' ? `<i class="acc-chip a-own">[${esc(tag)}] COVENANT</i>` : `<i class="acc-chip a-${st}">[${esc(tag)}] ${ACCORD_SHORT[st]}</i>`;
}

// ---------------- Structure art: the art team's paintings (public/sprites/map/bastion, pylon, lure) ----------------
const structImg = (k: StructureKind) => `<img class="ts-svg ts-art k-${k}" src="${sprite(`map/${k}.webp`)}" alt="" draggable="false">`;
export const STRUCTURE_SVG: Record<StructureKind, string> = { bastion: structImg('bastion'), pylon: structImg('pylon'), lure: structImg('lure') };
export const structureArt = (kind: StructureKind) => STRUCTURE_SVG[kind];
/** On-map widths, world units: the paintings stand taller than the old drawings, so they are narrower for the same footprint. */
const STRUCT_W: Record<StructureKind, number> = { bastion: 128, pylon: 52, lure: 104 };

// ---------------- Map layer ----------------
/** The lit grid: each Bastion / Pylon circle with its glowing perimeter (only the outer edge of the union shows), and acoustic tethers. */
/**
 * Covenant territory as shapes for the map's canvases: the reach circles of the Bastion and Sonar Pylons (painted on
 * the floor canvas, filled, with one outline round their union), and the tethers from every Pylon to the structure it
 * chains to, the Lure to its nearest light (drawn moving on the light canvas). In world units.
 */
export interface TerrShapes { circles: { x: number; y: number; r: number }[]; tethers: { x1: number; y1: number; x2: number; y2: number; lure: boolean }[]; rivals?: { x: number; y: number; r: number }[] }
export function territoryShapes(s: GameState): TerrShapes {
  const rivals = Bc.rivalBeacons(s).filter((b) => !Bc.beaconBurning(s, b)).map((b) => ({ ...fromCoord(b.X, b.Y), r: STRUCTURE_RADIUS[b.kind] * 10 }));
  const rs = Ac.reaches(s);
  if (!rs.length) return { circles: [], tethers: [], rivals };
  const circles = rs.map((c) => ({ ...fromCoord(c.X, c.Y), r: c.r * 10 })); // map coordinate → world units
  const all = Ac.terr(s)?.structures ?? [];
  const b = all.find((x) => x.kind === 'bastion');
  const dist = (a: TerrStructure, c: TerrStructure) => Math.hypot(a.X - c.X, a.Y - c.Y);
  const tethers = b ? all.filter((x) => x.kind !== 'bastion').flatMap((x) => {
    const pool = all.filter((y) => y !== x && y.kind !== 'lure' && (y.kind === 'bastion' || dist(y, b) < dist(x, b)));
    const to = pool.sort((p, q) => dist(p, x) - dist(q, x))[0];
    if (!to) return [];
    const a = fromCoord(x.X, x.Y), c = fromCoord(to.X, to.Y);
    return [{ x1: a.x, y1: a.y, x2: c.x, y2: c.y, lure: x.kind === 'lure' }];
  }) : [];
  return { circles, tethers, rivals };
}
/** Paint the territory's reach on the floor canvas: a faint fill, and the union's outline (violet, a cyan line on it). */
/** One perimeter: the soft fill, then each circle's edge only where no other circle covers it. */
function paintRim(ctx: CanvasRenderingContext2D, circles: { x: number; y: number; r: number }[], fill: string, glow: string, line: string) {
  ctx.fillStyle = fill;
  ctx.beginPath(); for (const c of circles) { ctx.moveTo(c.x + c.r, c.y); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); } ctx.fill('nonzero');
  const far = 1e5;
  for (const c of circles) {
    ctx.save();
    for (const o of circles) if (o !== c) { ctx.beginPath(); ctx.rect(-far, -far, far * 2, far * 2); ctx.arc(o.x, o.y, Math.max(1, o.r - 2), 0, Math.PI * 2); ctx.clip('evenodd'); }
    ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
    ctx.strokeStyle = glow; ctx.lineWidth = 7; ctx.stroke();
    ctx.strokeStyle = line; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.restore();
  }
}
export function paintTerritory(ctx: CanvasRenderingContext2D, t: TerrShapes) {
  // Hostile Covenants' perimeters: red.
  if (t.rivals?.length) paintRim(ctx, t.rivals, 'rgba(239,68,68,0.06)', 'rgba(248,113,113,0.45)', 'rgba(254,202,202,0.9)');
  if (!t.circles.length) return;
  ctx.fillStyle = 'rgba(139,92,246,0.07)';
  ctx.beginPath(); for (const c of t.circles) { ctx.moveTo(c.x + c.r, c.y); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); } ctx.fill('nonzero');
  // Each circle's edge, only where no other circle covers it: the outline of the whole territory.
  const far = 1e5;
  for (const c of t.circles) {
    ctx.save();
    for (const o of t.circles) if (o !== c) { ctx.beginPath(); ctx.rect(-far, -far, far * 2, far * 2); ctx.arc(o.x, o.y, Math.max(1, o.r - 2), 0, Math.PI * 2); ctx.clip('evenodd'); }
    ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(167,139,250,0.55)'; ctx.lineWidth = 7; ctx.stroke();
    ctx.strokeStyle = 'rgba(103,232,249,0.95)'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.restore();
  }
}

/** Map objects: the structures (and the Behemoth during a Hunt) and the Tactical Pins, as `{ y, html }` for depth sorting. */
export function territoryObjs(s: GameState, sel: string | null, at: (x: number, y: number, name: string) => string, info: (grp: 'city' | 'monster' | 'node', sub: string, label: string, lv: number) => string): { y: number; html: string }[] {
  const t = Ac.terr(s);
  if (!t) return [];
  const tag = Ac.ownTag(s), out: { y: number; html: string }[] = [];
  for (const st of t.structures) {
    const p = fromCoord(st.X, st.Y), key = `ts:${st.id}`, name = STRUCTURE_NAME[st.kind];
    const charge = st.kind === 'lure' ? `<span class="ts-charge" style="--p:${Math.floor(t.lure.charge)}%"><i></i><b>${Math.floor(t.lure.charge)}%</b></span>` : '';
    out.push({ y: p.y, html: `<button class="sea-obj terr k-${st.kind} pinned known${Bc.ownBurning(s, st.id) ? ' burning-b' : ''}${sel === key ? ' sel' : ''}" data-act="seltile" data-v="${key}" title="${esc(name)}" ${info('city', 'Covenant structure', name, 0)}${at(p.x, p.y, name)}width:${STRUCT_W[st.kind]}px;z-index:${Math.round(p.y)};--tc:${OWN}">
      <span class="sea-target" aria-hidden="true"></span>${STRUCTURE_SVG[st.kind]}${charge}
      <span class="sea-pin2 ts-pin" aria-hidden="true"><span class="ts-mini">${STRUCTURE_SVG[st.kind]}</span></span><span class="sea-badge"><b>[${esc(tag)}]</b>${st.kind === 'bastion' ? 'Bastion' : st.kind === 'pylon' ? 'Pylon' : 'Lure'}</span>
      <span class="sea-tag"><b>[${esc(tag)}]</b>${esc(name)}</span></button>` });
  }
  // Hostile Covenants' beacons: burn them to shrink their perimeter.
  for (const b of Bc.rivalBeacons(s)) {
    const p = fromCoord(b.X, b.Y), key = b.id, name = b.kind === 'bastion' ? 'Abyssal Bastion' : 'Sonar Pylon', burning = Bc.beaconBurning(s, b);
    out.push({ y: p.y, html: `<button class="sea-obj terr rival-terr k-${b.kind} pinned known${burning ? ' burning-b' : ''}${sel === key ? ' sel' : ''}" data-act="seltile" data-v="${key}" title="[${esc(b.tag)}] ${name}" ${info('city', 'Hostile beacon', `[${b.tag}] ${name}`, b.level)}${at(p.x, p.y, name)}width:${STRUCT_W[b.kind]}px;z-index:${Math.round(p.y)};--tc:${b.color}">
      <span class="sea-target" aria-hidden="true"></span>${STRUCTURE_SVG[b.kind]}${burning ? '<i class="rb-fire" aria-hidden="true"></i>' : ''}
      <span class="sea-pin2 ts-pin" aria-hidden="true"><span class="ts-mini">${STRUCTURE_SVG[b.kind]}</span></span><span class="sea-badge"><b>[${esc(b.tag)}]</b>${burning ? 'Burning' : b.kind === 'bastion' ? 'Bastion' : 'Pylon'}</span>
      <span class="sea-tag"><b>[${esc(b.tag)}]</b>${burning ? '🔥 ' : ''}${esc(name)}</span></button>` });
  }
  const lure = Ac.huntSite(s), h = Te.huntLive(s);
  if (lure && h) {
    const p = fromCoord(lure.X + 7, lure.Y - 3), def = SEA_MONSTERS.find((m) => m.id === 'colossus') ?? SEA_MONSTERS.find((m) => m.rally)!;
    out.push({ y: p.y, html: `<button class="sea-obj behemoth pinned known${sel === 'ts:hunt' ? ' sel' : ''}" data-act="seltile" data-v="ts:hunt" title="${BEHEMOTH_NAME}" ${info('monster', 'Abyssal Hunt', BEHEMOTH_NAME, 0)}${at(p.x, p.y, BEHEMOTH_NAME)}width:250px;z-index:${Math.round(p.y)}">
      <span class="sea-target" aria-hidden="true"></span><img src="${sprite(monsterArt(def))}" alt="" draggable="false">
      <span class="bh-hull"><i style="width:${((h.hp / h.maxHp) * 100).toFixed(0)}%"></i></span>
      <span class="sea-pin2" aria-hidden="true"><img src="${sprite(monsterArt(def))}" alt="" draggable="false"></span><span class="sea-badge"><b>HUNT</b><u data-until="${h.endAt}">${fmtTime((h.endAt - s.now) / 1000)}</u></span>
      <span class="sea-tag"><em>Kraken Hunt</em>${BEHEMOTH_NAME}</span></button>` });
  }
  for (const pn of t.pins) {
    const p = fromCoord(pn.X, pn.Y), key = `pin:${pn.id}`, name = `${PIN_NAME[pn.kind]}${pn.label ? `: ${pn.label}` : ''}`;
    out.push({ y: p.y + 1, html: `<button class="sea-obj tpin k-${pn.kind} pinned known${sel === key ? ' sel' : ''}" data-act="seltile" data-v="${key}" title="${esc(name)}" ${info('city', 'Tactical Pin', name, 0)}${at(p.x, p.y, name)}width:46px;z-index:${Math.round(p.y) + 2};--pc:${PIN_COLOR[pn.kind]}">
      ${pinGlyph(pn.kind)}<span class="sea-pin2 tp-pin2" aria-hidden="true">${pinGlyph(pn.kind)}</span><span class="sea-badge"><b>${PIN_NAME[pn.kind].split(' ')[0].toUpperCase()}</b>${esc(pn.label)}</span>
      <span class="sea-tag"><em>${esc(PIN_NAME[pn.kind])}</em>${esc(pn.label || `(${pn.X}, ${pn.Y})`)}</span></button>` });
  }
  return out;
}
const PIN_ICON: Record<PinKind, string> = {
  anchor: '<path d="M12 5v14M7 9h10M6 15c1 3 3 4 6 4s5-1 6-4"/><circle cx="12" cy="4" r="1.6"/>',
  target: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>',
  defend: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>',
};
export const pinGlyph = (k: PinKind) => `<svg class="tp-glyph" viewBox="0 0 32 42" aria-hidden="true"><path class="tp-drop" d="M16 41C10 30 3 24 3 15a13 13 0 0 1 26 0c0 9-7 15-13 26Z"/><g transform="translate(4 3)" class="tp-ico">${PIN_ICON[k]}</g></svg>`;

// ---------------- Cards on the Trench Map ----------------
/** A structure (or the Behemoth) picked on the map. */
export function structureCard(s: GameState, key: string, ui: ComposerUi): string {
  const t = Ac.terr(s);
  if (!t) return '';
  if (key === 'ts:hunt') return huntPanel(s, ui, true);
  if (key.startsWith('rb:')) return rivalBeaconCard(s, key, ui);
  const st = t.structures.find((x) => `ts:${x.id}` === key);
  if (!st) return '<div class="card"><p class="meta">That structure is gone.</p></div>';
  const officer = Ac.canDo(s, 'build'), fixer = Ac.canDo(s, 'repair');
  const pylons = t.structures.filter((x) => x.kind === 'pylon').length;
  const burnt = Bc.ownBurning(s, st.id) ? `<div class="rb-row"><b>🔥 Burning</b><span class="grow meta">A Hostile Covenant raided it: out of the perimeter for <b data-until="${t.scorched![st.id]}">${fmtTime((t.scorched![st.id] - s.now) / 1000)}</b></span>${fixer ? `<button class="btn sm glow" data-act="trepair" data-v="${esc(st.id)}" ${t.reserves.orichalcum >= Bc.REPAIR_ALLOY ? '' : 'disabled'}>REPAIR · ${num(Bc.REPAIR_ALLOY)} Alloy</button>` : ''}</div>` : '';
  const extra = burnt + (st.kind === 'lure' ? lurePanel(s, ui) : st.kind === 'bastion' ? `<p class="meta">${pylons}/${PYLON_MAX} Sonar Pylons chained to it.</p>` : '');
  return `<div class="card ts-card k-${st.kind}"><div class="ts-head"><span class="ts-thumb">${STRUCTURE_SVG[st.kind]}</span><span class="grow"><h3>${STRUCTURE_NAME[st.kind]}</h3><small>[${esc(Ac.ownTag(s))}] · ${coord(st.X, st.Y)} · raised by ${esc(st.by)}</small></span></div>
    <p class="meta">${STRUCTURE_BLURB[st.kind]}</p>${extra}
    ${officer ? `<div class="row-flex mt"><button class="btn sm ghost" data-act="tdismantle" data-v="${esc(st.id)}" ${st.kind === 'bastion' && t.structures.length > 1 ? 'disabled title="Dismantle the Pylons and the Lure first"' : ''}>Dismantle · half back</button></div>` : ''}</div>`;
}
export function pinCard(s: GameState, key: string): string {
  const pn = Ac.terr(s)?.pins.find((p) => `pin:${p.id}` === key);
  if (!pn) return '<div class="card"><p class="meta">That pin was cleared.</p></div>';
  return `<div class="card tp-card2 k-${pn.kind}" style="--pc:${PIN_COLOR[pn.kind]}"><div class="ts-head"><span class="tp-big">${pinGlyph(pn.kind)}</span><span class="grow"><h3>${PIN_NAME[pn.kind]}</h3><small>${pn.label ? `${esc(pn.label)} · ` : ''}${coord(pn.X, pn.Y)} · pinned by ${esc(pn.by)}</small></span></div>
    <p class="meta">${PIN_BLURB[pn.kind]}</p>
    <div class="row-flex mt">${pn.kind === 'anchor' ? `<button class="btn sm" data-act="seltile" data-v="spot:${pn.X},${pn.Y}">Relocate Home Dome here</button>` : ''}${Ac.canDo(s, 'pins') ? `<button class="btn sm ghost" data-act="pinclear" data-v="${esc(pn.id)}">Remove pin</button>` : ''}</div></div>`;
}
/** The Covenant part of a picked spot's card: grid status, and the officer's build and pin buttons. */
export function spotTerritory(s: GameState, X: number, Y: number, place: TerrPlace | null, label = ''): string {
  const t = Ac.terr(s);
  if (!t) return '';
  const inside = Ac.inTerritory(s, X, Y), officer = Ac.canDo(s, 'build') || Ac.canDo(s, 'pins');
  const status = Ac.bastionOf(s)
    ? `<p class="tr-in ${inside ? 'on' : ''}">${inside ? `Inside your Sonar Pylon grid: a Home Dome here forms a <b>Dome Cluster</b> (+${CLUSTER.dredgePct}% dredging, +${CLUSTER.garrisonPct}% reinforcement speed, +${CLUSTER.defensePct}% dome defense).` : 'Outside your Covenant grid.'}</p>`
    : '<p class="meta">Your Covenant has no Abyssal Bastion yet.</p>';
  if (!officer) return `<div class="tr-spot">${status}</div>`;
  const kinds: StructureKind[] = place && !place.startsWith('pin:') ? [place as StructureKind] : ['bastion', 'pylon', 'lure'];
  const builds = kinds.map((k) => {
    const chk = Te.spotCheck(s, k, X, Y, t), c = STRUCTURE_COST[k];
    const pay = t.reserves.orichalcum >= c.orichalcum && t.reserves.isotope >= c.isotope;
    const why = !chk.ok ? chk.reason : !pay ? 'The reserves are short' : '';
    if (!place && !chk.ok && /already has|first|at most/.test(chk.reason ?? '')) return '';
    return `<button class="btn sm${chk.ok && pay ? ' glow' : ''} tr-build" data-act="tbuild" data-v="${k}" data-x="${X}" data-y="${Y}" ${why ? `disabled title="${esc(why)}"` : ''}><b>${k === 'bastion' ? 'Raise' : 'Place'} ${STRUCTURE_NAME[k]}</b><small>${why ? esc(why) : `${num(c.orichalcum)} Alloy · ${num(c.isotope)} Isotope`}</small></button>`;
  }).join('');
  const pinKinds = place?.startsWith('pin:') ? [place.slice(4) as PinKind] : PIN_KINDS;
  const full = t.pins.length >= PIN_MAX;
  const pins = pinKinds.map((k) => `<button class="btn sm ghost tr-pinbtn" style="--pc:${PIN_COLOR[k]}" data-act="pindrop" data-v="${k}" data-x="${X}" data-y="${Y}" ${full ? 'disabled' : ''}>${pinGlyph(k)}${PIN_NAME[k]}</button>`).join('');
  return `<div class="tr-spot">${status}${builds ? `<div class="tr-builds">${builds}</div>` : ''}
    <div class="tr-pinrow"><span class="meta">Tactical Pin ${t.pins.length}/${PIN_MAX}${full ? ' · remove one first' : ''}</span><input class="txt" data-input="f-pinlabel" maxlength="24" placeholder="Pin label (optional)" value="${esc(label)}"></div><div class="tr-pins">${pins}</div></div>`;
}
/** The herald on the map while an officer is placing a structure or a pin. */
export function placeHerald(place: TerrPlace): string {
  const what = place.startsWith('pin:') ? PIN_NAME[place.slice(4) as PinKind] : STRUCTURE_NAME[place as StructureKind];
  return `<div class="tp-herald tr-herald" role="status"><span><b>Place: ${what}</b><small>Tap the seabed to pick the spot, then confirm on the card.</small></span><button class="btn sm ghost" data-act="terrplace" data-v="">Cancel</button></div>`;
}

// ---------------- Covenant screen: Territory ----------------
function lurePanel(s: GameState, ui: ComposerUi): string {
  const t = Ac.terr(s)!, h = t.lure.hunt;
  if (h && !h.over) return huntPanel(s, ui, false);
  const have = s.materials?.bioCores ?? 0, left = Te.coresFedLeft(s), full = t.lure.charge >= 100;
  const feed = (n: number) => `<button class="btn sm" data-act="lurefeed" data-v="${n}" ${!full && left > 0 && have > 0 ? '' : 'disabled'}>Feed ${n}</button>`;
  const last = h?.over ? `<p class="meta">Last Hunt: the ${BEHEMOTH_NAME} ${h.hp <= 0 ? 'was felled' : `escaped with ${Math.round((h.hp / h.maxHp) * 100)}% hull`}${h.strikes ? `; you struck it ${h.strikes}×` : ''}.</p>` : '';
  return `<div class="tr-lure"><div class="tr-meter"><span class="grow"><b>Lure charge</b><small>${matIcon(MATERIALS.bioCores.art)}${num(have)} Bio-Cores held · ${left}/${LURE.coresPerDay} feedable today${t.real ? ' · charged by members\' Bio-Cores' : ` · members add ${LURE.membersPerHour}%/h`}</small></span><b class="tr-pct">${Math.floor(t.lure.charge)}%</b></div>
    <div class="tr-bar lure"><i style="width:${Math.min(100, t.lure.charge)}%"></i></div>
    <div class="row-flex">${feed(10)}${feed(50)}${Ac.canDo(s, 'hunt') ? `<button class="btn sm${full ? ' glow' : ''}" data-act="huntstart" ${full ? '' : 'disabled'}>Start Abyssal Hunt</button>` : `<span class="meta">${full ? 'Fully charged: leadership can call the Hunt.' : 'Charge it to 100% and leadership calls a 30-minute Hunt.'}</span>`}</div>${last}</div>`;
}
/** Kraken Hunt milestones: the Covenant's (hull stripped) and yours (strikes), ticked when reached. */
function huntMiles(h: { hp: number; maxHp: number; strikes: number; paid?: { cov: number; mine: number } }): string {
  const m = Te.huntMilestones(h);
  const pip = (on: boolean, label: string, reward: Grant[]) => `<span class="hm-pip${on ? ' on' : ''}"><b>${esc(label)}</b>${rIcons(reward, 2)}</span>`;
  return `<div class="hm"><div class="hm-row"><small>COVENANT</small>${KRAKEN_COV_MILES.map((x, i) => pip(i < m.cov, x.label, x.reward)).join('')}</div>
    <div class="hm-row"><small>YOU</small>${KRAKEN_MY_MILES.map((x, i) => pip(i < m.mine, x.label, x.reward)).join('')}</div>${h.paid ? `<p class="hm-paid">✓ ${h.paid.cov + h.paid.mine} chest${h.paid.cov + h.paid.mine === 1 ? '' : 's'} paid out</p>` : ''}</div>`;
}
function huntPanel(s: GameState, ui: ComposerUi, onMap: boolean): string {
  const t = Ac.terr(s)!, h = t.lure.hunt, lure = Ac.huntSite(s);
  if (!h || !lure) return '<div class="card"><p class="meta">No Kraken Hunt is running.</p></div>';
  const pct = Math.round((h.hp / h.maxHp) * 100), live = !h.over && s.now < h.endAt;
  const bound = Te.behemothBound(s);
  const travel = 20 + Math.hypot(Ac.homeCoord(s).X - lure.X, Ac.homeCoord(s).Y - lure.Y) * 0.5;
  const body = !live ? `<p class="meta">The Hunt is over: the ${BEHEMOTH_NAME} ${h.hp <= 0 ? 'was felled' : 'escaped'}.</p>`
    : bound ? `<p class="meta">Your rally is ${s.now < bound.departAt ? `mustering: launch in <b data-until="${bound.departAt}">${fmtTime((bound.departAt - s.now) / 1000)}</b>` : s.now < bound.arriveAt ? `on its way: strikes in <b data-until="${bound.arriveAt}">${fmtTime((bound.arriveAt - s.now) / 1000)}</b>` : 'heading home'}.</p>`
    : marchComposer(s, ui, { act: 'behemoth', target: lure.id, travel, label: 'Launch Kraken Rally (5:00 muster)' });
  const inner = `<div class="tr-hunt"><div class="tr-meter"><span class="grow"><b>${BEHEMOTH_NAME}</b><small>${live ? `Kraken Hunt ends in <b data-until="${h.endAt}">${fmtTime((h.endAt - s.now) / 1000)}</b>` : 'Hunt over'} · ${h.strikes} strike${h.strikes === 1 ? '' : 's'} by you</small></span><b class="tr-pct">${pct}%</b></div>
    <div class="tr-bar hunt"><i style="width:${pct}%"></i></div>
    ${huntMiles(h)}<p class="meta">Each rally musters 5 minutes with the members, then strikes. Every milestone pays out the moment the 30 minutes end.</p>${body}</div>`;
  return onMap ? `<div class="card ts-card k-hunt">${inner}</div>` : inner;
}
export function territoryTab(s: GameState, ui: ComposerUi): string {
  const t = Ac.terr(s);
  if (!t) return '<p class="meta">Setting up the Covenant\'s territory…</p>';
  const title = Ac.covTitle(s), tier = Ac.covTier(s) ?? 1, officer = Ac.canDo(s, 'build'), cluster = Ac.inCluster(s), b = Ac.bastionOf(s);
  const anchor = t.pins.find((p) => p.kind === 'anchor');
  const statusCard = `<div class="card tr-status${cluster ? ' on' : ''}"><div class="row"><span class="ch-title t${tier}">${esc(title)}</span><b class="grow">${cluster ? 'Dome Cluster active' : 'Not in a Dome Cluster'}</b>${officer ? '<span class="tag">Leadership</span>' : ''}</div>
    <p class="meta">${cluster ? `Your Home Dome stands inside the grid: <b>+${CLUSTER.dredgePct}% dredging speed</b>, <b>+${CLUSTER.garrisonPct}% reinforcement speed</b>, <b>+${CLUSTER.defensePct}% Home Dome defense</b>.`
      : b ? `Relocate your Home Dome inside the Sonar Pylon grid for +${CLUSTER.dredgePct}% dredging speed, +${CLUSTER.garrisonPct}% reinforcement speed and +${CLUSTER.defensePct}% Home Dome defense.` : `Your Covenant has no Abyssal Bastion yet: its ${esc(leaders(s))} raise it from the reserves.`}</p>
    ${!cluster && (anchor || b) ? `<div class="row-flex"><button class="btn sm" data-act="gocoord" data-v="${(anchor ?? b)!.X},${(anchor ?? b)!.Y}">Show the ${anchor ? 'Cluster Anchor' : 'Bastion'}</button><button class="btn sm ghost" data-act="seltile" data-v="spot:${(anchor ?? b)!.X},${(anchor ?? b)!.Y}">Relocate there</button></div>` : ''}
    ${officer ? '' : t.real ? `<p class="meta">Building and pins are for your Covenant's officers and its Warlord, who sets each member's tier.</p>` : `<p class="meta">Building, Accords and pins are for the ${esc(leaders(s))}. Earn Honor to rise: ${esc(titleOf(s.covenant.order, 3))} at 150, ${esc(titleOf(s.covenant.order, OFFICER_TIER))} at 600 (you have ${num(s.covenant.honor)}).</p>`}
    ${t.real ? '<p class="meta">Shared territory: every member sees the same Bastion, Pylons, reserves and pins. Changes reach the others on their next sync.</p>' : ''}</div>`;
  const resBar = (k: 'orichalcum' | 'isotope', label: string) => `<div class="tr-res-row"><span class="grow"><b>${label}</b><small>${num(t.reserves[k])} / ${num(RESERVE_CAP[k])}</small></span></div><div class="tr-bar ${k}"><i style="width:${Math.min(100, (t.reserves[k] / RESERVE_CAP[k]) * 100).toFixed(0)}%"></i></div>`;
  const left = Te.contributionsLeft(s);
  const packs = RESERVE_PACKETS.map((p) => `<button class="btn sm cv-don" data-act="tcontrib" data-v="${p.id}" ${left > 0 && s.resources[p.res] >= p.amount ? '' : 'disabled'}><span>${num(p.amount)} ${p.res === 'isotope' ? 'ISO' : 'ALLOY'}</span><small>+${p.honor} Honor</small></button>`).join('');
  const resCard = `<div class="card tr-resv"><h3>Covenant Alloy & Isotope Reserves</h3>${resBar('orichalcum', 'Abyssal Alloy')}${resBar('isotope', 'Abyssal Isotope')}
    ${t.real ? `<p class="meta">The reserves grow from members' contributions. ${left}/${CONTRIBUTIONS_PER_DAY} contributions left today.${(t.out?.length ?? 0) ? ' Sending your latest changes to the Covenant…' : ''}</p>` : `${terrIncome(s)}<p class="meta">Members pour stores in every hour. Isotope comes only from Isotope Strata Pockets. ${left}/${CONTRIBUTIONS_PER_DAY} contributions left today.</p>`}<div class="cv-packs">${packs}</div></div>`;
  const row = (kind: StructureKind, list: TerrStructure[], cap: number) => {
    const c = STRUCTURE_COST[kind], can = officer && list.length < cap && (kind === 'bastion' || !!b);
    return `<div class="tr-srow"><span class="ts-thumb sm">${STRUCTURE_SVG[kind]}</span><span class="grow"><b>${STRUCTURE_NAME[kind]}${kind === 'pylon' ? ` <small>${list.length}/${PYLON_MAX}</small>` : ''}</b><small>${list.length ? list.map((x) => coord(x.X, x.Y)).join(' ') : kind === 'bastion' ? 'Not raised' : 'None yet'}</small><small class="tr-cost">${num(c.orichalcum)} Alloy · ${num(c.isotope)} Isotope</small></span>
      ${can ? `<button class="btn sm" data-act="terrplace" data-v="${kind}">${kind === 'bastion' ? 'Raise' : 'Place'}</button>` : ''}</div>`;
  };
  const by = (k: StructureKind) => t.structures.filter((x) => x.kind === k);
  const structCard = `<div class="card tr-structs"><h3>Structures</h3>${row('bastion', by('bastion'), 1)}${row('pylon', by('pylon'), PYLON_MAX)}${row('lure', by('lure'), 1)}
    <p class="meta">Pylons must stand within reach of the Bastion or another Pylon; the Lure inside the grid. Officers pick the spot on the Trench Map.</p></div>`;
  // Kraken Hunt: a Covenant without a Lure still gets the 48-hour hunt (it surfaces at the Bastion).
  const hk = Ac.terr(s)?.lure.hunt;
  const lureCard = Ac.lureOf(s) ? `<div class="card"><h3>Leviathan Lure</h3>${lurePanel(s, ui)}</div>`
    : hk && (!hk.over || s.now < hk.endAt + 3_600_000) ? `<div class="card k-hunt"><h3>Kraken Hunt</h3>${huntPanel(s, ui, false)}</div>` : '';
  return `<div class="tr-wrap">${statusCard}${lureCard}${resCard}${structCard}${pinsCard(s)}</div>`;
}
/** Tactical Pins and the comms feed: every pin as a dispatch, with its coordinates as a button that pans the map. */
function pinsCard(s: GameState): string {
  const t = Ac.terr(s)!, officer = Ac.canDo(s, 'pins');
  const list = [...t.pins].sort((a, b) => b.at - a.at);
  const msg = (p: TacticalPin) => `<div class="chat-msg tr-msg" style="--pc:${PIN_COLOR[p.kind]}"><div class="chat-head"><b>${esc(p.by)}</b><span class="meta">${p.at > s.now - 60_000 ? 'just now' : `${fmtTime((s.now - p.at) / 1000)} ago`}</span></div>
    <div class="tr-mline">${pinGlyph(p.kind)}<span class="grow"><b>${PIN_NAME[p.kind]}</b>${p.label ? ` · ${esc(p.label)}` : ''}</span><button class="btn sm" data-act="gocoord" data-v="${p.X},${p.Y}">${p.X}, ${p.Y}</button>${officer ? `<button class="btn sm ghost" data-act="pinclear" data-v="${esc(p.id)}" aria-label="Remove pin">✕</button>` : ''}</div></div>`;
  const drop = officer ? `<div class="row-flex tr-drop">${PIN_KINDS.map((k) => `<button class="btn sm ghost tr-pinbtn" style="--pc:${PIN_COLOR[k]}" data-act="terrplace" data-v="pin:${k}" ${t.pins.length >= PIN_MAX ? 'disabled' : ''}>${pinGlyph(k)}${PIN_NAME[k]}</button>`).join('')}</div>` : '';
  return `<div class="card tr-comms"><h3>Tactical Pins <small>${t.pins.length}/${PIN_MAX}</small></h3><p class="meta">Covenant comms: pins from your ${esc(leaders(s))} show on every member's Trench Map and Radar. Tap the coordinates to fly there.</p>
    <div class="chat tr-feed">${list.map(msg).join('') || '<p class="meta">No pins dropped.</p>'}</div>${drop}</div>`;
}

// ---------------- Covenant screen: Diplomacy & Accords ----------------
export function accordsTab(s: GameState, warlord = false): string {
  // A real Covenant: its Warlord sets the Accords (with real Covenants); offline, officers set them.
  const officer = s.pact?.id ? warlord : Ac.isOfficer(s);
  const legend = ACCORDS.map((a) => `<div class="ac-leg a-${a}"><i class="acc-chip a-${a}">${ACCORD_SHORT[a]}</i><small>${ACCORD_BLURB[a]}</small></div>`).join('');
  const rows = Ac.knownCovenants(s).map((c) => {
    const cur = Ac.accordOf(s, c.tag);
    const seg = officer ? `<div class="ac-seg">${ACCORDS.map((a) => `<button class="a-${a}${cur === a ? ' on' : ''}" data-act="accord" data-v="${esc(c.tag)}" data-p="${a}" aria-pressed="${cur === a}">${ACCORD_SHORT[a]}</button>`).join('')}</div>` : `<i class="acc-chip a-${cur}">${ACCORD_SHORT[cur]}</i>`;
    return `<div class="ac-row a-${cur}" style="--ac:${ACCORD_COLOR[cur]}"><span class="cv-badge sm" style="--cc:${c.color}">${esc(c.tag)}</span><span class="grow"><b>${esc(c.name)}</b><small>${ACCORD_NAME[cur]}</small></span>${seg}</div>`;
  }).join('');
  return `<div class="ac-wrap"><p class="sub">${officer ? 'Tag every Covenant on the server. Your Accords colour their nameplates and borders on the Trench Map for every member.' : `Your Covenant's Accords, set by its ${esc(leaders(s))}.`}</p>
    <div class="ac-list">${rows}</div><div class="ac-legend">${legend}</div></div>`;
}

/** Truce / NAP: the warning before your fleet sails on a Covenant you hold a non-aggression pact with. */
export function truceModal(tag: string): string {
  return `<div class="bulkhead tr-truce"><div class="tr-truce-emblem" aria-hidden="true"><i class="acc-chip a-truce">TRUCE</i></div><h2>Break the Truce with [${esc(tag)}]?</h2>
    <p>Your Covenant holds a Truce / NAP with [${esc(tag)}]. Attacking them breaks the spirit of the pact and may draw their whole Covenant on you.</p>
    <div class="gv-btns"><button class="btn ghost" data-act="closemodal">CANCEL</button><button class="btn tr-break" data-act="truceproceed">ATTACK ANYWAY</button></div></div>`;
}

/** A Hostile Covenant's beacon on the map: who holds it, its defenders, and the fleet to burn it. */
function rivalBeaconCard(s: GameState, key: string, ui: ComposerUi): string {
  const b = Bc.rivalBeacons(s).find((x) => x.id === key);
  if (!b) return '<div class="card"><p class="meta">That beacon is gone.</p></div>';
  const name = b.kind === 'bastion' ? 'Abyssal Bastion' : 'Sonar Pylon', burning = Bc.beaconBurning(s, b);
  const h = Ac.homeCoord(s), travel = 30 + Math.hypot(h.X - b.X, h.Y - b.Y) * 0.6;
  const bound = s.marches.some((m) => m.target.type === 'beacon' && m.target.id === b.id && !m.resolved);
  const body = burning ? `<p class="rb-row"><b>🔥 Burning</b><span class="grow meta">Out of [${esc(b.tag)}]'s perimeter for <b data-until="${b.burnedUntil}">${fmtTime((b.burnedUntil - s.now) / 1000)}</b></span></p>`
    : bound ? '<p class="meta">Your fleet is on its way.</p>'
    : marchComposer(s, ui, { act: 'tburn', target: b.id, travel, label: 'BURN BEACON' });
  return `<div class="card ts-card rb-card k-${b.kind}" style="--tc:${b.color}"><div class="ts-head"><span class="ts-thumb">${STRUCTURE_SVG[b.kind]}</span><span class="grow"><h3>[${esc(b.tag)}] ${name}</h3><small>${esc(b.name)} · Hostile · ${coord(b.X, b.Y)}</small></span></div>
    <dl class="kv"><dt>Defenders</dt><dd>⚔ ${num(Bc.beaconPower(b))}</dd><dt>Burn it</dt><dd>Out of their perimeter 24h · +40 Honor</dd></dl>${body}</div>`;
}

/** What the perimeter earns: Strata Pockets inside it, Tech donations, and the Hostile beacons in reach of a burn. */
function terrIncome(s: GameState): string {
  const pk = Bc.pocketsInTerritory(s), rb = Bc.rivalBeacons(s), burning = rb.filter((b) => Bc.beaconBurning(s, b)).length;
  return `<div class="ti-row"><span class="ti-chip"><b>${pk}</b><small>Strata Pockets inside</small></span><span class="ti-chip"><b>+${num(pk * Bc.POCKET_RESERVES.orichalcum)}</b><small>Alloy / hour</small></span><span class="ti-chip"><b>+${num(pk * Bc.POCKET_RESERVES.isotope)}</b><small>Isotope / hour</small></span>${rb.length ? `<span class="ti-chip hostile"><b>${burning}/${rb.length}</b><small>Hostile beacons burning</small></span>` : ''}</div>`;
}
