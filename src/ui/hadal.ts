/**
 * The Hadal War on the client: the Events tab panel (registration, the live war, results) and the full-screen
 * battlefield. Everything shown comes from the game server (server/src/hadal.ts): the client never simulates the war,
 * it draws the snapshot it receives every second and sends the node the player tapped.
 */
import { HADAL, HADAL_EDGES, HADAL_NODE, HADAL_NODES, type HadalSide } from '../data/hadal';
import type { HView } from '../core/hadal';
import { fmtTime } from '../core/format';
import { esc, sprite } from './html';
import { rIcons } from './compact';
import { hadalRewards, warNight } from '../core/hadal';

export interface HadalSide_ { id: string; name: string; tag: string }
export interface HadalStatus { inCovenant: boolean; officer: boolean; queued: boolean; queuedAt: number; waiting: number; match: { id: string; side: HadalSide; opp: HadalSide_; startedAt: number } | null; history: { at: number; opp: HadalSide_; result: 'win' | 'draw' | 'loss'; score: [number, number]; night?: boolean; fought?: number; top?: { name: string; kills: number; caps: number }[] }[] }
let status: HadalStatus | null = null;
export const setHadalStatus = (s: HadalStatus | null) => { status = s; };
export const hadalStatus = () => status;
const COLOR: Record<HadalSide, string> = { a: '#2dd4bf', b: '#fb923c' };

/** The Events tab: what the Hadal War is, registration, the war in progress, and past results. */
export function hadalPanel(online: boolean, now: number): { body: string; footer: string } {
  const rules = `<ul class="hw-rules"><li><b>Two real Covenants</b>, one battlefield, 40 minutes. Every member who enters brings one squadron (its strength grows with fleet power, as a square root).</li>
    <li>Hold <b>Control Points</b> (+${HADAL.pointScore}/s) and <b>Power Stations</b> (+${HADAL.stationScore}/s, +${HADAL.stationDmg * 100}% damage for your side, faster <b>Supply Tunnels</b>). Sinking a squadron scores ${HADAL.killScore}.</li>
    <li>First to ${HADAL.winScore.toLocaleString('en-US')} or the higher score at the end wins. Sunk squadrons return to their Home Trench after ${HADAL.respawnMs / 1000} s.</li></ul>`;
  const rewards = `<div class="hw-rew">${(['win', 'draw', 'loss'] as const).map((r) => `<div><b>${r === 'win' ? 'Victory' : r === 'draw' ? 'Draw' : 'Defeat'}</b>${rIcons(hadalRewards(r))}</div>`).join('')}</div>`;
  const wn = warNight(now);
  const night = `<div class="hw-night${wn.live ? ' live' : ''}"><b>🌙 War Night${wn.live ? ' · LIVE' : ''}</b><small>${wn.live ? `Wars started now pay ×${HADAL.nightBonus}. Ends in ${fmtTime((wn.endAt - now) / 1000)}.` : `Wednesdays 18:00–24:00 UTC: most Covenants register then, and wars started then pay ×${HADAL.nightBonus}. Next in ${fmtTime((wn.startAt - now) / 1000)}.`}</small></div>`;
  const head = `<div class="hw-head"><img src="${sprite('map/citadel')}" alt="" draggable="false"><div><h2>THE HADAL WAR</h2><p>Covenant against Covenant, live, on a battlefield of its own.</p></div></div>`;
  if (!online) return { body: `${head}${night}${rules}<p class="meta hw-note">The Hadal War is fought between real Covenants on the game server. Sign in online to take part.</p>${rewards}`, footer: '' };
  const st = status;
  if (!st) return { body: `${head}<p class="meta">Checking your Covenant's war status…</p>`, footer: '' };
  if (!st.inCovenant) return { body: `${head}${rules}<p class="meta hw-note">Join a Covenant to fight in the Hadal War.</p>${rewards}`, footer: '' };
  const ago = (t: number) => { const m = Math.max(0, Math.round((now - t) / 60_000)); return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };
  const wins = st.history.filter((h) => h.result === 'win').length;
  const hist = st.history.length ? `<div class="hw-hist"><h3>War record <small>${wins} won of ${st.history.length}</small></h3>${st.history.map((h) => `<details class="hw-h ${h.result}"><summary><b>${h.result === 'win' ? '🏆 Victory' : h.result === 'draw' ? 'Draw' : 'Defeat'}</b><span class="grow">vs [${esc(h.opp.tag)}] ${esc(h.opp.name)}<small>${ago(h.at)}${h.night ? ' · War Night' : ''}${h.fought ? ` · ${h.fought} fought` : ''}</small></span><em>${h.score[0].toLocaleString('en-US')}–${h.score[1].toLocaleString('en-US')}</em></summary>
    ${h.top?.length ? `<div class="hw-top3">${h.top.map((t, i) => `<span><b>${i + 1}</b>${esc(t.name)}<small>${t.kills} sunk · ${t.caps} captures</small></span>`).join('')}</div>` : '<p class="meta">No commander stats for this war.</p>'}</details>`).join('')}</div>` : '';
  if (st.match) {
    const left = Math.max(0, st.match.startedAt + HADAL.lengthMs - now);
    return { body: `${head}${night}<div class="hw-live"><b>⚔ AT WAR</b><span>vs [${esc(st.match.opp.tag)}] ${esc(st.match.opp.name)}</span><small>${fmtTime(left / 1000)} left · you fight for the ${st.match.side === 'a' ? 'West' : 'East'}</small></div>${rules}${rewards}${hist}`,
      footer: '<button class="btn glow" data-act="hadalenter">ENTER THE BATTLEFIELD</button>' };
  }
  const queue = st.queued ? `<div class="hw-q"><b>Registered</b><small>Waiting for another Covenant to register (${fmtTime(Math.max(0, st.queuedAt + HADAL.queueMs - now) / 1000)} left). You are only ever matched with a real Covenant.</small></div>`
    : `<p class="meta">${st.waiting ? `${st.waiting} Covenant${st.waiting === 1 ? ' is' : 's are'} waiting for an opponent: register to start a war now.` : 'No Covenant is waiting: register and the next one to register is your opponent.'}</p>`;
  const footer = !st.officer ? '<p class="meta hw-note">Your officers and Warlord register the Covenant.</p>'
    : st.queued ? '<button class="btn ghost" data-act="hadalqueue" data-v="cancel">WITHDRAW REGISTRATION</button>' : '<button class="btn glow" data-act="hadalqueue">REGISTER THE COVENANT</button>';
  return { body: `${head}${night}${queue}${rules}${rewards}${hist}`, footer };
}

// ---------------- The battlefield ----------------
type Call = (payload: Record<string, unknown>) => Promise<{ view?: HView; error?: string; ended?: boolean } | null>;
let root: HTMLDivElement | null = null, timer: ReturnType<typeof setInterval> | null = null, last: HView | null = null, msg = '';
/** The battlefield's own markers (Art Batch 24): each side's home trench in its team lights, spires, stations, junctions. */
const NODE_ART: Record<string, string> = { base: 'hadal/base_west.webp', point: 'hadal/point.webp', station: 'hadal/station.webp', junction: 'hadal/junction.webp' };
const nodeArt = (n: { kind: string; side?: string }) => (n.kind === 'base' && n.side === 'b' ? 'hadal/base_east.webp' : NODE_ART[n.kind]);
const NODE_R: Record<string, number> = { base: 7, point: 6, station: 5.5, junction: 3.5 };

export function hadalOpen() { return !!root; }
export function closeHadal() { if (timer) clearInterval(timer); timer = null; root?.remove(); root = null; last = null; }
/** Open the battlefield: enter once, then refresh every second; a tap on a node sends your squadron there. */
export function openHadal(call: Call, onEnded: () => void) {
  closeHadal();
  root = document.createElement('div'); root.className = 'hw-root'; document.body.appendChild(root);
  root.innerHTML = '<div class="hw-load">Entering the battlefield…</div>';
  let busy = false;
  const pull = async (payload: Record<string, unknown>) => {
    if (busy && !payload.to) return;
    busy = true;
    const r = await call(payload).catch(() => null);
    busy = false;
    if (!root) return;
    if (!r) { msg = 'Connection lost: retrying…'; draw(); return; }
    if (r.ended) { msg = last?.over ? '' : 'This war has ended.'; draw(true); onEnded(); if (timer) { clearInterval(timer); timer = null; } return; }
    if (r.error) msg = r.error; else if (payload.to) msg = '';
    if (r.view) last = r.view;
    draw();
  };
  root.addEventListener('click', (ev) => {
    const t = (ev.target as HTMLElement).closest<HTMLElement>('[data-hw]');
    if (!t) return;
    if (t.dataset.hw === 'close') { closeHadal(); onEnded(); return; }
    if (t.dataset.hw === 'node' && t.dataset.v) { msg = `Sailing to ${HADAL_NODE[t.dataset.v]?.name ?? ''}…`; void pull({ to: t.dataset.v }); }
  });
  void pull({ enter: true });
  timer = setInterval(() => void pull({}), 1000);
}

/** Where a node is drawn: on a tall screen the field stands upright (West Home Trench at the top). */
const upright = () => typeof window !== 'undefined' && window.innerHeight > window.innerWidth * 1.2;
const P = (x: number, y: number) => (upright() ? { x: 8 + y * 0.84, y: 6 + x * 1.38 } : { x: 6 + x * 0.88, y: 4 + y * 0.92 });

function draw(ended = false) {
  if (!root) return;
  const v = last;
  if (!v) { root.innerHTML = `<div class="hw-load">${esc(msg || 'Entering the battlefield…')}<button class="btn ghost" data-hw="close">Close</button></div>`; return; }
  const me = v.squads.find((q) => q.you), mySide = me?.side ?? 'a';
  const edges = HADAL_EDGES.map((e) => { const a = P(HADAL_NODE[e.a].x, HADAL_NODE[e.a].y), b = P(HADAL_NODE[e.b].x, HADAL_NODE[e.b].y); return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="hw-e${e.tunnel ? ' tunnel' : ''}"/>`; }).join('');
  const nodes = HADAL_NODES.map((n0) => {
    const n = { ...n0, ...P(n0.x, n0.y) }, st = v.nodes[n.id], r = NODE_R[n.kind], own = st?.owner, col = own ? COLOR[own] : '#64748b';
    const capPct = Math.abs(st?.cap ?? 0) / 100, capCol = (st?.cap ?? 0) < 0 ? COLOR.a : COLOR.b, circ = 2 * Math.PI * (r + 1.6);
    const ring = n.kind === 'point' || n.kind === 'station' ? `<circle cx="${n.x}" cy="${n.y}" r="${r + 1.6}" class="hw-cap" stroke="${capCol}" stroke-dasharray="${(capPct * circ).toFixed(2)} ${circ.toFixed(2)}" transform="rotate(-90 ${n.x} ${n.y})"/>` : '';
    return `<g class="hw-n k-${n.kind}" data-hw="node" data-v="${n.id}" role="button" aria-label="${esc(n.name)}"><circle cx="${n.x}" cy="${n.y}" r="${r}" fill="${col}" fill-opacity="0.28" stroke="${col}" stroke-width="0.8"/>${ring}
      <image href="${sprite(nodeArt(n))}" x="${n.x - r * 1.25}" y="${n.y - r * 1.35}" width="${r * 2.5}" height="${r * 2.5}" preserveAspectRatio="xMidYMid meet"/>
      <text x="${n.x}" y="${n.y + r + 4.2}" class="hw-lbl">${esc(n.name)}</text></g>`;
  }).join('');
  // Squadrons: on a node they ring it; under way they sit on the edge by how far they have sailed.
  const atCount: Record<string, number> = {};
  const sq = v.squads.filter((q) => q.respawn <= 0).map((q) => {
    let x = 0, y = 0;
    if (q.at) { const n = { ...HADAL_NODE[q.at], ...P(HADAL_NODE[q.at].x, HADAL_NODE[q.at].y) }, k = (atCount[q.at] = (atCount[q.at] ?? 0) + 1) - 1, ang = k * 2.4, rr = NODE_R[n.kind] + 3 + Math.floor(k / 6) * 2; x = n.x + Math.cos(ang) * rr; y = n.y + Math.sin(ang) * rr; }
    else if (q.from && q.to) { const a = P(HADAL_NODE[q.from].x, HADAL_NODE[q.from].y), b = P(HADAL_NODE[q.to].x, HADAL_NODE[q.to].y), e = HADAL_EDGES.find((z) => (z.a === q.from && z.b === q.to) || (z.b === q.from && z.a === q.to)); const f = e ? Math.max(0, Math.min(1, 1 - q.left / e.secs)) : 0.5; x = a.x + (b.x - a.x) * f; y = a.y + (b.y - a.y) * f; }
    else return '';
    const hp = q.max ? q.hp / q.max : 1;
    return `<g class="hw-s${q.you ? ' you' : ''}"><circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${q.you ? 2.4 : 1.6}" fill="${COLOR[q.side]}"/>${q.you ? `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="3.6" class="hw-you"/>` : ''}<rect x="${(x - 2).toFixed(2)}" y="${(y - 3.6).toFixed(2)}" width="${(4 * hp).toFixed(2)}" height="0.6" fill="${hp > 0.5 ? '#86efac' : hp > 0.25 ? '#fde047' : '#f87171'}"/></g>`;
  }).join('');
  const total = Math.max(1, v.score.a + v.score.b), left = Math.max(0, v.endsAt - v.t);
  const meLine = !me ? 'Watching' : me.respawn > 0 ? `Squadron sunk: back at your Home Trench in ${Math.ceil(me.respawn / 1000)} s` : `${me.at ? `Holding ${esc(HADAL_NODE[me.at].name)}` : `Sailing to ${esc(HADAL_NODE[me.dest ?? me.to ?? '']?.name ?? '…')}`} · hull ${me.hp.toLocaleString('en-US')}/${me.max.toLocaleString('en-US')}`;
  const over = v.over || ended ? `<div class="hw-over"><b>${v.winner === 'draw' ? 'DRAW' : v.winner === mySide ? 'VICTORY' : 'DEFEAT'}</b><small>${v.score[mySide].toLocaleString('en-US')} – ${v.score[mySide === 'a' ? 'b' : 'a'].toLocaleString('en-US')} · rewards are in your stores</small></div>` : '';
  root.innerHTML = `<div class="hw-top"><button class="mg-x" data-hw="close" aria-label="Close">✕</button>
      <div class="hw-score"><span style="--c:${COLOR.a}"><b>${esc(v.names.a)}</b><em>${v.score.a.toLocaleString('en-US')}</em></span><span class="hw-clock">${fmtTime(left / 1000)}</span><span style="--c:${COLOR.b}"><em>${v.score.b.toLocaleString('en-US')}</em><b>${esc(v.names.b)}</b></span></div>
      <div class="hw-bar"><i style="width:${((v.score.a / total) * 100).toFixed(1)}%;background:${COLOR.a}"></i><i style="width:${((v.score.b / total) * 100).toFixed(1)}%;background:${COLOR.b}"></i></div>
      <small class="hw-goal">First to ${HADAL.winScore.toLocaleString('en-US')} · you fight for the ${mySide === 'a' ? 'West' : 'East'}</small></div>
    <svg class="hw-map" viewBox="${upright() ? '0 0 100 150' : '0 0 100 100'}" preserveAspectRatio="xMidYMid meet"><image class="hw-field" href="${sprite('hadal/field.webp')}" x="0" y="0" width="100" height="${upright() ? 150 : 100}" preserveAspectRatio="xMidYMid slice"/>${edges}${nodes}${sq}</svg>
    <div class="hw-me"><b>${meLine}</b><small>${esc(msg || 'Tap a node to send your squadron there.')}</small></div>
    <div class="hw-feed">${v.feed.slice(0, 5).map((f) => `<p>${esc(f)}</p>`).join('')}</div>${over}`;
}
