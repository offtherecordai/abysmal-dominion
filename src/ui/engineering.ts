/**
 * Trench Engineering: the Naval Academy's research tree, shown as an overlay inside the locked 100dvh viewport.
 * Three branch tabs, a four-tier node flow joined by glowing conduits, a live project strip and a bottom detail drawer.
 */
import { BRANCHES, BRANCH_BY_ID, RESEARCH, RESEARCH_BY_ID, effectLabel, type BranchId, type ResearchDef, type ResearchEffect } from '../data/research';
import * as A from '../core/actions';
import * as E from '../core/economy';
import { fmtTime } from '../core/format';
import type { GameState } from '../core/state';
import { costHtml, esc, sprite } from './html';

export interface EngUi { branch: BranchId; node: string | null }

/** Row height of one tier in the tree (px), shared with the CSS so the SVG conduits line up with the nodes. */
const ROW = 148;
const BADGE_Y = 49; // badge centre, from the top of a tier row (node top 20px + half the 58px badge)
const BADGE_R = 29;
const COL_X = [50, 150, 250]; // node centres on the 300-unit-wide conduit canvas

/** Stroke icons (24×24) for each project. */
const ICON: Record<string, string> = {
  hydro_manifold: '<path d="M4 6h6v4h4V6h6M7 10v8M17 10v8M7 18h10"/><path d="M12 13c-1.2 1.5-1.2 2.6 0 3.4 1.2-.8 1.2-1.9 0-3.4z"/>',
  biolum_spores: '<circle cx="8" cy="8" r="2.2"/><circle cx="16" cy="7" r="1.6"/><circle cx="15" cy="15" r="2.6"/><circle cx="7" cy="16" r="1.4"/><path d="M12 21v-5M12 16c-2 0-3-1.5-3-3"/>',
  slag_smelting: '<path d="M5 20l3-9h8l3 9z"/><path d="M8 11l2-5h4l2 5"/><path d="M10 15h4"/>',
  rivet_silos: '<rect x="5" y="5" width="6" height="15" rx="3"/><rect x="13" y="8" width="6" height="12" rx="3"/><circle cx="8" cy="9" r=".6"/><circle cx="8" cy="13" r=".6"/><circle cx="16" cy="12" r=".6"/><circle cx="16" cy="16" r=".6"/>',
  benthic_siphon: '<path d="M12 3v7"/><path d="M8 10h8l-1.5 4h-5z"/><path d="M4 20c2-3 4-4 8-4s6 1 8 4"/><path d="M9 20l1-2M15 20l-1-2"/>',
  cleanburn_valves: '<circle cx="12" cy="12" r="4"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/><path d="M12 10v4M10 12h4"/>',
  dredge_hydraulics: '<path d="M3 16h10l4-6h4"/><path d="M5 16v3h8v-3"/><path d="M17 10l2 6"/><path d="M15 19h6"/>',
  cathodic_coating: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M12 8v8M9 12h6"/>',
  gantry_winch: '<path d="M4 20V5h14"/><path d="M4 9l4-4"/><path d="M15 5v6"/><rect x="13" y="11" width="4" height="4"/><path d="M2 20h8"/>',
  bulkhead_pressure: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="M12 4v4.5M12 15.5V20M4 12h4.5M15.5 12H20"/>',
  hyperbaric_triage: '<rect x="4" y="7" width="16" height="11" rx="5.5"/><path d="M12 9.5v6M9 12.5h6"/>',
  geothermal_exchangers: '<path d="M5 20V8M9 20V8M13 20V8M17 20V8"/><path d="M3 8h16M3 20h16"/><path d="M19 5c1 1 1 2 0 3"/>',
  acoustic_blueprint: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 15c1.5-1 1.5-5 3-6s1.5 5 3 6 1.5-3 2-3"/>',
  sovereign_dome: '<path d="M3 19h18"/><path d="M5 19a7 7 0 0 1 14 0"/><path d="M8.5 19a3.5 3.5 0 0 1 7 0"/><path d="M12 8V4M10 5h4"/>',
  cavitation_props: '<circle cx="12" cy="12" r="1.8"/><path d="M12 10c-1-4 0-6 2-6s1 4-2 6zM13.7 13c3.6 1.8 4.6 3.8 3.4 5.4s-3.6-1.4-3.4-5.4zM10.3 13c-3 2.4-5.2 2.4-6 .5s3-2.6 6-.5z"/>',
  harpoon_reels: '<path d="M4 20L17 7"/><path d="M14 4h6v6"/><circle cx="7" cy="17" r="3"/>',
  decoy_flares: '<path d="M12 21v-6"/><path d="M12 15c-3 0-4-3-2-6 .5 1.5 1.5 2 2 2 0-3 1-5 3-6 0 3 2 4 2 6 0 2-2 4-5 4z"/>',
  ore_warheads: '<path d="M4 12h11l5-3v6l-5-3"/><path d="M4 9v6"/><path d="M8 10v4"/>',
  pressure_hulls: '<path d="M3 13c3-4 15-4 18 0-3 4-15 4-18 0z"/><path d="M10 9V6h3l1 3"/><path d="M8 13h8"/>',
  torpedo_lathes: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
  // Fleet Coordination: two subs in formation with a plus (each is one more march queue).
  fleet_coord_1: '<path d="M2 15c2-2 5-3 8-3h2l2-1.5v6L12 15h-2c-3 0-6-1-8-3z"/><path d="M18 4v6M15 7h6"/>',
  fleet_coord_2: '<path d="M2 11c2-2 5-3 8-3h2l2-1.5v6L12 11h-2c-3 0-6-1-8-3z"/><path d="M4 19c2-2 5-3 8-3h2l2-1.5v6L14 19h-2c-3 0-6-1-8-3z"/><path d="M19 2v5M16.5 4.5h5"/>',
  leviathan_protocols: '<path d="M3 14c3-3 6-4 9-2s6 3 9 0"/><path d="M3 18c3-3 6-4 9-2s6 3 9 0"/><path d="M12 4l2 4h-4z"/><path d="M12 8v4"/>',
};
const HELP_ICO = '<svg class="en-hi" viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="7" r="3"/><circle cx="16" cy="7" r="3"/><path d="M2 20c0-4 3-6 6-6s4 1 4 1 1-1 4-1 6 2 6 6"/></svg>';
const icon = (id: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[id] ?? '<circle cx="12" cy="12" r="6"/>'}</svg>`;

type NodeState = 'locked' | 'open' | 'active' | 'max';
function nodeState(s: GameState, r: ResearchDef): NodeState {
  const lv = s.research[r.id] ?? 0;
  if (s.queues.research?.target === r.id) return 'active';
  if (lv >= r.maxLevel) return 'max';
  return A.researchLock(s, r.id) ? 'locked' : 'open';
}

const branchRanks = (s: GameState, b: BranchId) => RESEARCH.filter((r) => r.branch === b).reduce((a, r) => [a[0] + (s.research[r.id] ?? 0), a[1] + r.maxLevel], [0, 0]);

/** Live bonus totals of one branch, one chip per effect. */
function bonusChips(s: GameState, b: BranchId): string {
  const sums = new Map<string, { e: ResearchEffect; pct: number }>();
  for (const r of RESEARCH) {
    if (r.branch !== b) continue;
    const lv = s.research[r.id] ?? 0;
    if (!lv) continue;
    for (const e of r.effects) {
      const key = e.kind === 'resProduction' ? `${e.kind}:${e.res}` : e.kind;
      const cur = sums.get(key);
      sums.set(key, { e, pct: (cur?.pct ?? 0) + e.pct * lv });
    }
  }
  if (!sums.size) return '<span class="en-chip none">No bonuses yet: start a Tier 1 project</span>';
  return [...sums.values()].map(({ e, pct }) => `<span class="en-chip">${esc(effectLabel(e, pct))}</span>`).join('');
}

/** Time left / actions for the running project (strip and drawer share them). */
function projectActs(s: GameState, compact: boolean): string {
  const q = s.queues.research;
  if (!q) return '';
  const left = Math.max(0, q.endAt - s.now) / 1000;
  const free = A.canFreeFinish(s, q);
  return `${free ? `<button class="btn sm glow" data-act="freefinish" data-v="${q.id}">Free</button>` : ''}
    ${!q.helpRequested ? `<button class="btn sm en-help" data-act="help" data-v="${q.id}" title="Ask your Covenant to help">${HELP_ICO}${compact ? '' : ' Help'}</button>` : `<span class="en-helps" title="Covenant helps">${HELP_ICO} ${q.helpsReceived ?? 0}/${A.maxHelps(s)}</span>`}
    <button class="btn sm ghost en-accel${s.acceleratorMinutes ? '' : ' none'}" data-act="accelerator" data-v="${q.id}" data-min="60" ${s.acceleratorMinutes ? '' : 'disabled'} title="${s.acceleratorMinutes ? `Use 1h of Hydro-Accelerators (${fmtTime(s.acceleratorMinutes * 60)} left)` : 'No Hydro-Accelerators left: earn them from quests, chests and events'}">−1h <small class="en-accel-n">${s.acceleratorMinutes >= 60 ? `×${Math.floor(s.acceleratorMinutes / 60)}` : s.acceleratorMinutes > 0 ? `${s.acceleratorMinutes}m` : '×0'}</small></button>
    <button class="btn sm" data-act="crystalfinish" data-v="${q.id}" title="Finish now"><i class="cry" aria-hidden="true"></i> ${A.crystalsToFinish(left)}</button>`;
}

function strip(s: GameState): string {
  const q = s.queues.research;
  if (!q || !RESEARCH_BY_ID[q.target]) {
    const open = RESEARCH.some((r) => nodeState(s, r) === 'open');
    return `<div class="en-strip idle"><span class="en-strip-ico" aria-hidden="true">⚙</span><span class="grow"><b>Engineering bay idle</b><small>${open ? 'Tap a lit node to start a project' : E.level(s, 'archive') ? 'Upgrade the Naval Academy to unlock more projects' : 'Build the Naval Academy to begin'}</small></span></div>`;
  }
  const r = RESEARCH_BY_ID[q.target], b = BRANCH_BY_ID[r.branch];
  const total = q.endAt - q.startAt, done = total > 0 ? Math.min(100, ((s.now - q.startAt) / total) * 100) : 100;
  return `<div class="en-strip br-${r.branch}">
    <button class="en-strip-node" data-act="engnode" data-v="${r.id}" data-b="${r.branch}" title="${esc(b.name)}">${icon(r.id)}</button>
    <div class="grow en-strip-mid"><div class="row"><b>${esc(r.name)} <em>→ Lv ${q.amount}</em></b><span class="en-time" data-until="${q.endAt}">${fmtTime(Math.max(0, q.endAt - s.now) / 1000)}</span></div>
      <div class="en-bar"><div data-bar="${q.startAt},${q.endAt}" style="width:${done}%"></div></div></div>
    <div class="en-strip-acts">${projectActs(s, true)}</div></div>`;
}

function tree(s: GameState, b: BranchId): string {
  const nodes = RESEARCH.filter((r) => r.branch === b);
  const at = (r: ResearchDef) => ({ x: COL_X[r.col], y: (r.tier - 1) * ROW + BADGE_Y });
  const lines = nodes.flatMap((r) => (r.requires ?? []).map((req) => {
    const p = RESEARCH_BY_ID[req.id];
    if (!p || p.branch !== b) return '';
    const a = at(p), c = at(r), y1 = a.y + BADGE_R + 8, y2 = c.y - BADGE_R - 8, my = (y1 + y2) / 2;
    const lit = (s.research[p.id] ?? 0) >= req.level;
    const d = `M${a.x} ${y1} C${a.x} ${my} ${c.x} ${my} ${c.x} ${y2}`;
    return `<path class="en-cond${lit ? ' lit' : ''}" d="${d}"/>${lit ? `<path class="en-flow" d="${d}"/>` : ''}`;
  })).join('');
  const arch = E.level(s, 'archive');
  const tiers = [1, 2, 3, 4].map((t) => {
    const need = nodes.find((r) => r.tier === t)?.archiveLevel ?? 1;
    return `<div class="en-tier${arch >= need ? '' : ' shut'}" style="top:${(t - 1) * ROW}px"><span>Tier ${t}</span><small>${arch >= need ? `Lab Lv ${need}` : `🔒 Naval Academy Lv. ${need}`}</small></div>`;
  }).join('');
  const qTarget = s.queues.research?.target;
  const cards = nodes.map((r) => {
    const st = nodeState(s, r), lv = s.research[r.id] ?? 0;
    const lock = st === 'locked' ? A.researchLock(s, r.id) : null;
    const foot = st === 'active' && qTarget === r.id
      ? `<span class="en-lv run"><i aria-hidden="true">⏱</i> <span data-until="${s.queues.research!.endAt}">${fmtTime(Math.max(0, s.queues.research!.endAt - s.now) / 1000)}</span></span>`
      : st === 'max' ? '<span class="en-lv max">MAX</span>' : `<span class="en-lv">Lv ${lv}/${r.maxLevel}</span>`;
    return `<button class="en-node ${st}" style="left:${(COL_X[r.col] / 3).toFixed(3)}%;top:${(r.tier - 1) * ROW + 20}px" data-act="engnode" data-v="${r.id}" aria-label="${esc(r.name)}, level ${lv} of ${r.maxLevel}${lock ? `. ${esc(lock)}` : ''}">
      <span class="en-badge">${icon(r.id)}${st === 'locked' ? '<i class="en-lock" aria-hidden="true">🔒</i>' : ''}<svg class="en-rank" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16.5" pathLength="100" style="stroke-dasharray:${((lv / r.maxLevel) * 100).toFixed(1)} 100"/></svg></span>
      <b class="en-name">${esc(r.name)}</b>${foot}</button>`;
  }).join('');
  return `<div class="en-tree" style="height:${ROW * 4}px">${tiers}
    <svg class="en-conduits" viewBox="0 0 300 ${ROW * 4}" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>${cards}</div>`;
}

/** The node detail drawer only slides up when it opens or the node changes. */
let drawerFor = '';
function drawer(s: GameState, id: string | null): string {
  const r = id ? RESEARCH_BY_ID[id] : null;
  if (!r) { drawerFor = ''; return ''; }
  const enter = drawerFor === r.id ? '' : ' enter';
  drawerFor = r.id;
  const b = BRANCH_BY_ID[r.branch], lv = s.research[r.id] ?? 0, next = lv + 1, st = nodeState(s, r);
  const arch = E.level(s, 'archive');
  const effects = r.effects.map((e) => {
    const bare = effectLabel(e, 0).replace(/^[+−]0%\s*/, '');
    const now = lv ? effectLabel(e, e.pct * lv) : `${bare.charAt(0).toUpperCase()}${bare.slice(1)}: none yet`;
    return `<li><span>${esc(now)}</span>${next <= r.maxLevel ? `<em>→ ${esc(effectLabel(e, e.pct * next))}</em>` : ''}</li>`;
  }).join('');
  const reqs = [`<li class="${arch >= r.archiveLevel ? 'ok' : 'no'}"><i aria-hidden="true">${arch >= r.archiveLevel ? '✓' : '✕'}</i>Requires Naval Academy Lv. ${r.archiveLevel} <small>(now ${arch})</small></li>`,
    ...(r.requires ?? []).map((q) => { const have = s.research[q.id] ?? 0, ok = have >= q.level; return `<li class="${ok ? 'ok' : 'no'}"><i aria-hidden="true">${ok ? '✓' : '✕'}</i>${esc(RESEARCH_BY_ID[q.id].name)} Lv ${q.level} <small>(${have}/${q.level})</small></li>`; })].join('');
  const pips = r.maxLevel <= 10 ? `<span class="en-pips">${Array.from({ length: r.maxLevel }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</span>` : '';
  const speed = E.researchBonus(s, 'researchSpeed');
  let acts = '';
  if (st === 'active') {
    const q = s.queues.research!;
    acts = `<div class="en-run"><div class="row"><b>Engineering Lv ${q.amount}</b><span class="en-time" data-until="${q.endAt}">${fmtTime(Math.max(0, q.endAt - s.now) / 1000)}</span></div>
      <div class="en-bar"><div data-bar="${q.startAt},${q.endAt}" style="width:${Math.min(100, ((s.now - q.startAt) / Math.max(1, q.endAt - q.startAt)) * 100)}%"></div></div>
      <div class="en-acts">${projectActs(s, false)}</div></div>`;
  } else if (st === 'max') {
    acts = '<div class="en-done">✓ Fully engineered</div>';
  } else {
    const chk = A.researchCheck(s, r.id);
    const busy = !!s.queues.research;
    acts = `<div class="en-costrow">${costHtml(s, E.researchCost(r.id, next))}<span class="en-dur" title="${speed ? `Includes +${speed}% Trench Engineering speed` : 'Base time'}">⏱ ${fmtTime(E.researchTime(s, r.id, next))}</span></div>
      <div class="en-acts"><button class="btn en-go" data-act="research" data-v="${r.id}" ${chk.ok || chk.short ? '' : 'disabled'}>⚙ ${lv ? 'Upgrade' : 'Start'} · Lv ${next}</button></div>
      ${chk.ok ? '' : `<div class="reason">${esc(busy && st === 'open' ? 'Another project is running: finish or speed it up first' : chk.reason)}</div>`}`;
  }
  return `<div class="en-scrim" data-act="engnode" data-v="" aria-hidden="true"></div>
    <section class="en-drawer br-${r.branch}${enter}" aria-label="${esc(r.name)}">
      <header class="en-dhead"><span class="en-badge sm ${st}">${icon(r.id)}</span>
        <div class="grow"><h3>${esc(r.name)}</h3><span class="meta">${esc(b.name)} · Tier ${r.tier}</span></div>
        <div class="en-rankbox"><b>Lv ${lv}<small>/${r.maxLevel}</small></b>${pips}</div>
        <button class="bs-close" data-act="engnode" data-v="" aria-label="Close">✕</button></header>
      <div class="en-dbody" data-keep="engsheet">
        <p class="en-desc">${esc(r.description)}</p>
        <ul class="en-effects">${effects}</ul>
        <ul class="en-reqs">${reqs}</ul>
        ${acts}
      </div></section>`;
}

export function engineeringOverlay(s: GameState, eng: EngUi | null | undefined): string {
  if (!eng) { drawerFor = ''; return ''; }
  const arch = E.level(s, 'archive');
  const tabs = BRANCHES.map((b) => {
    const [have, max] = branchRanks(s, b.id);
    const busy = s.queues.research && RESEARCH_BY_ID[s.queues.research.target]?.branch === b.id;
    return `<button class="en-tab br-${b.id}${eng.branch === b.id ? ' on' : ''}" data-act="engbranch" data-v="${b.id}" aria-pressed="${eng.branch === b.id}">
      <span class="en-tab-name">${esc(b.name)}</span><small>${have}/${max}${busy ? ' · ⚙' : ''}</small><i class="en-tab-bar" style="width:${max ? (have / max) * 100 : 0}%"></i></button>`;
  }).join('');
  const b = BRANCH_BY_ID[eng.branch];
  return `<div class="eng br-${eng.branch}" role="dialog" aria-label="Trench Engineering">
    <header class="en-head painted-head" style="--ph:url('${sprite('interiors/academy.webp')}')">
      <div class="grow"><h2>Trench Engineering</h2><p class="sub">Naval Academy Lv ${arch}${arch ? '' : ' · unlocks at Dome Tier 2'}</p></div>
      ${arch ? '<button class="btn sm sapphire" data-act="engarchive" title="Open the Naval Academy: higher levels unlock higher tiers">▲ Lab</button>' : ''}
      <button class="bs-close" data-act="engclose" aria-label="Close Trench Engineering">✕</button>
    </header>
    ${strip(s)}
    <nav class="en-tabs">${tabs}</nav>
    <div class="en-body" data-keep="eng">
      <p class="en-tagline">${esc(b.tagline)}</p>
      <div class="en-chips">${bonusChips(s, eng.branch)}</div>
      ${tree(s, eng.branch)}
    </div>
    ${drawer(s, eng.node)}
  </div>`;
}
