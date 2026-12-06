/**
 * Sunken Freighter Escort screens (Trench Ops): the Convoy (manifest, escort, launch, freighters at sea), the Shipping
 * Lane radar (ambush raids) and the Convoy Telemetry Log (deliveries, raids, Revenge Raids). Rules live in
 * core/ops/freighterEscort.ts.
 *
 * Art: the painted freighters and the shipping-lane backdrop are drop-in files (public/sprites/freighter_blue.png,
 * freighter_purple.png, freighter_gold.png and public/backgrounds/shipping_lane.png). Until they exist the screens
 * draw a vector freighter and a CSS backdrop, and switch to the paintings as soon as they load.
 */
import * as Fr from '../core/ops/freighterEscort';
import { magmaCoreLevel } from '../core/economy';
import { sidePower } from '../core/expsim';
import { fmtNum, fmtTime } from '../core/format';
import type { GameState } from '../core/state';
import type { Grant } from '../monetization/catalog';
import { chips } from './common';
import { CRY, esc } from './html';
import { squadStrip } from './sublevel';

export type FreighterTab = 'convoy' | 'lane' | 'log';
export interface FreighterUi {
  tab: FreighterTab;
  /** Real freighters from the game server (null: not asked yet, or offline). */
  real: Fr.RivalFreighter[] | null;
}
export const newFreighterUi = (): FreighterUi => ({ tab: 'convoy', real: null });

// ---------------- Drop-in art ----------------
const BASE = import.meta.env.BASE_URL;
const ART: Record<string, string> = {
  freighter_blue: `${BASE}sprites/freighter_blue.png`, freighter_purple: `${BASE}sprites/freighter_purple.png`,
  freighter_gold: `${BASE}sprites/freighter_gold.png`, shipping_lane: `${BASE}backgrounds/shipping_lane.png`,
};
const found = new Set<string>();
let probed = false;
/** Look once for the painted files; `onFound` re-renders when one turns up. */
export function probeFreighterArt(onFound: () => void) {
  if (probed || typeof Image === 'undefined') return;
  probed = true;
  for (const [key, url] of Object.entries(ART)) {
    const img = new Image();
    img.onload = () => { if (img.naturalWidth) { found.add(key); onFound(); } };
    img.src = url;
  }
}
/** A freighter of a tier: the painting when delivered, else a vector hull in the tier's colour. */
export function freighterArt(tier: Fr.CargoTier, cls = 'fe-art'): string {
  const t = Fr.CARGO_TIERS[tier];
  if (found.has(t.art)) return `<span class="${cls}" style="--fc:${t.color}"><img src="${ART[t.art]}" alt="${esc(t.name)}" draggable="false"></span>`;
  const deck = tier === 2 ? '<rect x="58" y="16" width="34" height="12" rx="3" fill="var(--fc)" opacity=".55"/><rect x="66" y="9" width="18" height="8" rx="2" fill="var(--fc)" opacity=".8"/>' : tier === 1 ? '<rect x="62" y="14" width="28" height="13" rx="3" fill="var(--fc)" opacity=".5"/>' : '<rect x="66" y="16" width="22" height="10" rx="3" fill="var(--fc)" opacity=".45"/>';
  return `<span class="${cls}" style="--fc:${t.color}"><svg viewBox="0 0 150 60" role="img" aria-label="${esc(t.name)}">
    <defs><linearGradient id="feh${tier}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d3a52"/><stop offset="1" stop-color="#08141f"/></linearGradient></defs>
    <ellipse cx="75" cy="52" rx="62" ry="5" fill="var(--fc)" opacity=".18"/>
    <path d="M10 30 Q14 22 30 22 L122 22 Q140 24 144 34 Q138 46 118 47 L30 47 Q14 46 10 38 Z" fill="url(#feh${tier})" stroke="var(--fc)" stroke-width="1.6"/>
    ${deck}
    <path d="M22 36 H128" stroke="var(--fc)" stroke-width="1" opacity=".5"/>
    ${[34, 48, 62, 76, 90, 104].map((x) => `<circle cx="${x}" cy="31" r="2.2" fill="var(--fc)" opacity=".85"/>`).join('')}
    <path d="M144 34 l6 -3 v6 z" fill="var(--fc)" opacity=".7"/><circle cx="8" cy="34" r="3" fill="var(--fc)" opacity=".35"/>
  </svg></span>`;
}
const laneBg = () => (found.has('shipping_lane') ? ` style="--lane:url('${ART.shipping_lane}')"` : '');

// ---------------- Pieces ----------------
const head = (s: GameState) => `<header class="ex-head"><button class="hs2-back" data-act="xmode" data-v="hub" aria-label="Back">«</button>
  <div class="grow"><h2>Sunken Freighter Escort</h2><p class="sub">Convoys and ambush raids · resets in ${fmtTime(Fr.untilReset(s.now) / 1000)}</p></div></header>`;
const tabs = (cur: FreighterTab, s: GameState) => {
  const revenge = Fr.freighter(s).log.filter((e) => e.revenge).length;
  const list: [FreighterTab, string][] = [['convoy', 'Convoy'], ['lane', 'Shipping Lane'], ['log', `Telemetry${revenge ? ` · ${revenge}` : ''}`]];
  return `<nav class="xt-row">${list.map(([k, n]) => `<button class="xt${cur === k ? ' on' : ''}" data-act="ofrtab" data-v="${k}">${n}</button>`).join('')}</nav>`;
};
const permits = (label: string, left: number, max: number) => `<span class="fe-permit"><b>${left}</b>/${max} ${label}</span>`;
const tierTag = (tier: Fr.CargoTier) => `<em class="fe-tier" style="--fc:${Fr.CARGO_TIERS[tier].color}">${Fr.CARGO_TIERS[tier].name}</em>`;
/** Cargo preview without naming a specific Mythic hero for a manifest not yet launched. */
const cargoChips = (gs: Grant[]) => chips(gs);

// ---------------- Convoy ----------------
function convoyTab(s: GameState, online: boolean): string {
  const f = Fr.freighter(s), left = Fr.dispatchesLeft(s), lvl = magmaCoreLevel(s);
  const vouchers = s.materials.transitVouchers ?? 0;
  const preview = Fr.cargoFor(f.manifest, lvl, 0).map((g) => (g.type === 'bioSignatures' && g.heroId !== 'universal' ? { ...g, heroId: 'universal' as const } : g));
  const pity = Fr.VAULT_PITY - f.pity;
  const maxed = f.manifest >= 2;
  const escort = Fr.escortSquad(s);
  const escortPower = sidePower(Fr.escortUnits(s, { escort, sub: f.sub }));
  const sea = Fr.atSea(s), recent = f.fleet.filter((x) => x.delivered).slice(-2).reverse();
  const subBtn = (k: Fr.EscortSub) => `<button class="fe-sub${f.sub === k ? ' on' : ''}" data-act="ofrsub" data-v="${k}"><b>${Fr.ESCORT_SUBS[k].name}</b><small>${Fr.ESCORT_SUBS[k].line}</small></button>`;
  return `<div class="fe-row">${permits('Dispatch Permits', left, Fr.DISPATCH_PERMITS)}<span class="fe-permit">🎫 <b>${vouchers}</b> Transit Voucher${vouchers === 1 ? '' : 's'}</span></div>
    <div class="fe-card fe-manifest" style="--fc:${Fr.CARGO_TIERS[f.manifest].color}">
      <div class="fe-mhead">${freighterArt(f.manifest)}<div class="grow"><small>Cargo Manifest</small>${tierTag(f.manifest)}<p class="meta">${Fr.CARGO_TIERS[f.manifest].blurb}</p></div></div>
      ${f.manifest === 2 ? '<p class="meta">A Hadal Vault carries Bio-Signatures for one Mythic hero, chosen at launch.</p>' : ''}
      ${cargoChips(preview)}
      <div class="fe-acts">${maxed ? '<span class="meta">Top manifest: launch it before midnight UTC or keep it for tomorrow.</span>' : `
        <button class="btn sm" data-act="ofrupgrade" data-v="voucher" ${vouchers ? '' : 'disabled'}>Upgrade · 🎫 1</button>
        <button class="btn sm" data-act="ofrupgrade" data-v="crystals" ${s.crystals >= Fr.UPGRADE_CRYSTALS ? '' : 'disabled'}>Upgrade · ${CRY}${Fr.UPGRADE_CRYSTALS}</button>
        <span class="meta">A roll never lowers the manifest · Hadal Vault guaranteed within ${pity} roll${pity === 1 ? '' : 's'}</span>`}</div>
    </div>
    <div class="fe-card"><div class="row"><b>Escort Squad</b><span class="meta">Power ${fmtNum(escortPower)}</span><button class="btn sm ghost" data-act="ofredit">Edit</button></div>
      ${squadStrip(s, escort, 'ofredit')}
      <div class="fe-subs">${subBtn('sentinel')}${subBtn('striker')}</div>
      <p class="meta">Escorting never locks a hero out of the Sub-Level Push or the hunts.</p>
      <button class="btn big glow fe-launch" data-act="ofrlaunch" ${left ? '' : 'disabled'}>Launch Freighter · ${Fr.TRANSIT_MS / 3_600_000}h</button></div>
    <h3 class="fe-h">At sea</h3>
    ${sea.length ? sea.map((x) => seaCard(s, x, online)).join('') : '<p class="meta fe-empty">No freighter at sea. Launch one above.</p>'}
    ${recent.length ? `<h3 class="fe-h">Reached port</h3>${recent.map((x) => `<div class="fe-card fe-done">${freighterArt(x.tier, 'fe-art sm')}<div class="grow">${tierTag(x.tier)}<small class="meta">Delivered ${Fr.successfulRaids(x) ? `after ${Fr.successfulRaids(x)} ambush${Fr.successfulRaids(x) > 1 ? 'es' : ''}` : 'untouched'}</small></div></div>`).join('')}` : ''}`;
}
function seaCard(s: GameState, x: Fr.Freighter, online: boolean): string {
  const left = Math.max(0, x.arriveAt - s.now), robbed = Fr.successfulRaids(x);
  const backup = x.backup
    ? `<span class="fe-backup on">🛡 ${esc(x.backup.name)}'s backup guard · power ${fmtNum(x.backup.power)}</span>`
    : x.tier >= 1 ? `<button class="btn sm ally" data-act="ofrbackup" data-v="${x.id}">Request Covenant backup</button>` : '';
  return `<div class="fe-card fe-sea" style="--fc:${Fr.CARGO_TIERS[x.tier].color}">
    <div class="fe-mhead">${freighterArt(x.tier, 'fe-art sm')}<div class="grow">${tierTag(x.tier)}<small class="meta">${Fr.ESCORT_SUBS[x.sub].name} escort · raided ${robbed}/${Fr.RAID_CAP}${online ? '' : ''}</small></div><b class="fe-eta" data-until="${x.arriveAt}">${fmtTime(left / 1000)}</b></div>
    <div class="bar fe-bar"><div data-bar="${x.departAt},${x.arriveAt}" style="width:${Math.min(100, ((s.now - x.departAt) / Fr.TRANSIT_MS) * 100)}%"></div></div>
    <div class="fe-acts">${backup}<span class="meta">Keeps at least 60% of the cargo</span></div></div>`;
}

// ---------------- Shipping Lane ----------------
/** The four contacts on screen: real freighters first, simulated convoys fill the rest. */
export function laneList(s: GameState, fu: FreighterUi): Fr.RivalFreighter[] {
  const real = (fu.real ?? []).slice(0, 4), hit = new Set(Fr.freighter(s).hit);
  return [...real, ...Fr.botRivals(s).slice(0, 4 - real.length)].map((r) => (hit.has(r.id) ? { ...r, raids: Math.max(r.raids, Fr.RAID_CAP) } : r));
}
function laneTab(s: GameState, fu: FreighterUi): string {
  const f = Fr.freighter(s), left = Fr.raidsLeft(s), wait = Math.max(0, f.radarAt - s.now);
  const mine = sidePower(Fr.strikeUnits(s)), hit = new Set(f.hit);
  const card = (r: Fr.RivalFreighter, i: number) => {
    const done = hit.has(r.id), capped = r.raids >= Fr.RAID_CAP && !done;
    const odds = r.power <= mine * 0.9 ? 'fav' : r.power <= mine * 1.15 ? 'even' : 'hard';
    return `<div class="fe-card fe-rival${r.real ? ' real' : ''}" style="--fc:${Fr.CARGO_TIERS[r.tier].color}">
      <div class="fe-mhead">${freighterArt(r.tier, 'fe-art sm')}<div class="grow"><b>${r.tag ? `<i class="ar-tag">[${esc(r.tag)}]</i> ` : ''}${esc(r.captain)}</b>${tierTag(r.tier)}
        <small class="meta">Escort power <b class="fe-odds ${odds}">${fmtNum(r.power)}</b> · ${fmtTime(Math.max(0, r.arriveAt - s.now) / 1000)} to port · raided ${Math.min(r.raids, Fr.RAID_CAP)}/${Fr.RAID_CAP}${r.real ? '' : ' · sim'}</small></div></div>
      <small class="meta">A won ambush takes:</small>${chips(Fr.shareOf(r.cargo, Fr.STEAL_SHARE))}
      <div class="fe-acts"><button class="btn glow sm" data-act="ofrraid" data-v="${i}" ${left && !done && !capped && r.arriveAt > s.now ? '' : 'disabled'}>${done ? 'Ambushed' : capped ? 'Robbed twice' : 'Ambush'}</button></div></div>`;
  };
  return `<div class="fe-row">${permits('Ambush Permits', left, Fr.RAID_PERMITS)}
      <button class="btn sm" data-act="ofrradar" ${wait ? 'disabled' : ''}>${wait ? `Radar ${Math.ceil(wait / 1000)}s` : 'Refresh Radar'}</button></div>
    <div class="fe-card"><div class="row"><b>Strike Squad</b><span class="meta">Power ${fmtNum(mine)}</span><button class="btn sm ghost" data-act="xsquad">Edit</button></div>${squadStrip(s)}</div>
    <h3 class="fe-h">Scan of the Shipping Lane</h3>
    ${laneList(s, fu).map(card).join('')}
    <p class="meta fe-foot">Each freighter can be robbed twice at most. Covenant members never appear on your radar.</p>`;
}

// ---------------- Telemetry ----------------
const KIND: Record<Fr.LogKind, [string, string]> = {
  delivered: ['⚓', 'reached port'], raided: ['⚠', 'ambushed your freighter'], repelled: ['🛡', 'was driven off by your escort'],
  'ambush-won': ['🎯', 'lost cargo to your ambush'], 'ambush-lost': ['✖', 'held off your ambush'],
  'revenge-won': ['⚔', 'paid for the raid'], 'revenge-lost': ['✖', 'held off your Revenge Raid'],
};
function logTab(s: GameState): string {
  const f = Fr.freighter(s);
  if (!f.log.length) return '<p class="meta fe-empty">No convoy traffic yet. Deliveries, raids on your freighters and your ambushes are logged here.</p>';
  const ago = (at: number) => { const m = Math.max(0, Math.round((s.now - at) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };
  return f.log.map((e) => {
    const [icon, verb] = KIND[e.kind];
    const who = e.kind === 'delivered' ? `Your ${esc(e.name)}` : `${e.tag ? `<i class="ar-tag">[${esc(e.tag)}]</i> ` : ''}${esc(e.name)}`;
    return `<div class="fe-log k-${e.kind}"><span class="fe-ico">${icon}</span><div class="grow"><b>${who}</b> ${verb}<small class="meta"> · ${ago(e.at)}</small>
      ${e.grants.length ? chips(e.grants) : ''}</div>${e.revenge ? `<button class="btn sm glow" data-act="ofrrevenge" data-v="${e.id}">Revenge Raid</button>` : ''}</div>`;
  }).join('');
}

export function freighterScreen(s: GameState, fu: FreighterUi, online: boolean): string {
  const body = fu.tab === 'lane' ? laneTab(s, fu) : fu.tab === 'log' ? logTab(s) : convoyTab(s, online);
  return `<section class="ex-screen fe-screen"${laneBg()}>${head(s)}${tabs(fu.tab, s)}<div class="ex-body fe-body">${body}</div></section>`;
}
