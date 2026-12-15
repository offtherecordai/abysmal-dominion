/**
 * The Dome's engagement loops on screen (rules in core/loops.ts): bubbles over the buildings, the deal chips on the
 * top-right rail, the $0.99 First Purchase showcase, the Supply Chain ladder, the Auto-Dredge Pass card, Abyssal
 * Roulette (with its spinning wheel) and the Covenant Pack Gift Chests.
 */
import type { GameState, QueueItem } from '../core/state';
import { fmtNum, fmtTime } from '../core/format';
import * as Lp from '../core/loops';
import { loops } from '../core/loopstate';
import { SKU_BY_ID, type Grant } from '../monetization/catalog';
import { chainSkus, chainStepDone, purchasesRemaining, skuVisible, type StoreService } from '../monetization/store';
import { valuePct } from '../monetization/valuation';
import { playTap } from '../platform/sfx';
import { HERO_BY_ID } from '../data/heroes';
import { GEAR_SVG, heroPortrait, heroShort } from './art';
import { grantFace, rIcons } from './compact';
import { AUTO_ICON, CHIP_ICON } from './common';
import { CRY, esc, priceHtml, resIcon, uiSprite } from './html';
import { flyBurst } from './flyfx';

// ---------------- Bubbles over the buildings ----------------
export type BubbleKind = 'harvest' | 'trained' | 'research' | 'built' | 'idle';
export interface Bubble { plot: string; kind: BubbleKind; icon: string; act: string; v: string; label: string; full?: boolean }
const FLASK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3" fill="#0b2a44" stroke="#7dd3fc" stroke-width="1.8"/><path d="M7.2 15h9.6l1.4 2.6a1 1 0 0 1-.9 1.4H6.7a1 1 0 0 1-.9-1.4z" fill="#38f0d0"/><circle cx="11" cy="16.6" r=".9" fill="#e0fffa"/><circle cx="13.6" cy="15.8" r=".6" fill="#e0fffa"/></svg>';
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 8h-4v9H9v-9H5z" fill="#34d399" stroke="#ecfdf5" stroke-width="1.4" stroke-linejoin="round"/></svg>';
const SUB = () => `<img src="${uiSprite('icon_drydock')}" alt="" draggable="false">`;
const ZZ = '<svg viewBox="0 0 24 24" aria-hidden="true"><text x="4" y="17" font-size="13" font-weight="900" fill="#fde68a" font-family="sans-serif">z</text><text x="11" y="12" font-size="10" font-weight="900" fill="#fde68a" font-family="sans-serif">z</text></svg>';

/** Finished work the commander has not tapped yet (client-side: the server finishes queues on its own). */
const done = new Map<string, { kind: BubbleKind; label: string; at: number }>();
let snap: { train: QueueItem | null; research: QueueItem | null; build: QueueItem[] } | null = null;
const plotOf = (s: GameState, b: string) => Object.entries(s.plots).find(([, p]) => p.building === b && p.level > 0)?.[0] ?? null;
/** Compare the queues with the last look: anything that finished (rather than being cancelled) leaves a bubble. */
export function noteCompletions(s: GameState) {
  const q = s.queues, cur = { train: q.train, research: q.research, build: [...q.build] };
  if (snap) {
    const finished = (it: QueueItem | null, now: QueueItem | null) => !!it && (!now || now.id !== it.id) && s.now >= it.endAt - 2000;
    if (finished(snap.train, q.train)) { const p = plotOf(s, 'barracks'); if (p) done.set(p, { kind: 'trained', label: `${fmtNum(snap.train!.amount)} subs ready`, at: s.now }); }
    if (finished(snap.research, q.research)) { const p = plotOf(s, 'archive'); if (p) done.set(p, { kind: 'research', label: 'Research complete', at: s.now }); }
    for (const it of snap.build) if (!q.build.some((x) => x.id === it.id) && s.now >= it.endAt - 2000) done.set(it.target, { kind: 'built', label: `Lv ${it.amount} complete`, at: s.now });
  }
  snap = cur;
  for (const [k, d] of done) if (s.now - d.at > 15 * 60_000) done.delete(k);
}
export function takeDone(plot: string) { const d = done.get(plot); done.delete(plot); return d ? { ...d, icon: bubbleIcon(d.kind) } : null; }
const bubbleIcon = (k: BubbleKind) => (k === 'trained' ? SUB() : k === 'research' ? FLASK : k === 'built' ? ARROW : ZZ);
/** Every bubble to draw on the Dome floor: harvest caches first, then finished work, then idle buildings. */
export function bubblesFor(s: GameState, idle: Set<string>): Bubble[] {
  if (!s.tutorial.done) return [];
  const out: Bubble[] = [], used = new Set<string>();
  for (const id of Lp.harvestReady(s)) {
    const c = Lp.harvestCache(s, id)!;
    // The label names the resource but not the amount: the amount grows every second, and the scene is only redrawn when its markup changes.
    out.push({ plot: id, kind: 'harvest', icon: resIcon(c.resource, 'pb-res'), act: 'harvest', v: id, label: `Harvest ${Lp.resShort(c.resource)}`, full: c.full }); used.add(id);
  }
  for (const [id, d] of done) if (!used.has(id)) { out.push({ plot: id, kind: d.kind, icon: bubbleIcon(d.kind), act: 'bubdone', v: id, label: d.label }); used.add(id); }
  for (const id of idle) if (!used.has(id)) { out.push({ plot: id, kind: 'idle', icon: ZZ, act: 'selplot', v: id, label: 'Idle: tap to start' }); used.add(id); }
  return out;
}
/** A finished-work bubble's burst: icons into the Power badge, with its label. */
export function burstDone(el: Element, d: { icon: string; label: string }) {
  flyBurst({ from: el.getBoundingClientRect(), to: document.querySelector('.hp-power'), icon: d.icon, n: 5, text: d.label });
}

// ---------------- Top-right rail: deal chips ----------------
const FOLD_KEY = 'ad.rail.fold';
let folded: boolean | null = null;
export function railFolded(): boolean {
  if (folded === null) { try { folded = localStorage.getItem(FOLD_KEY) === '1'; } catch { folded = false; } }
  return folded;
}
export function toggleRailFold() { folded = !railFolded(); try { localStorage.setItem(FOLD_KEY, folded ? '1' : '0'); } catch { /* no storage */ } }
const bang = (on: boolean) => (on ? '<i class="al-bang">!</i>' : '');
export const WHEEL_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="#1e1b4b" stroke="#fde68a" stroke-width="1.6"/><path d="M12 12V2.5M12 12l8.2-4.7M12 12l8.2 4.7M12 12v9.5M12 12l-8.2 4.7M12 12L3.8 7.3" stroke="#a78bfa" stroke-width="1.4"/><circle cx="12" cy="12" r="2.6" fill="#fde68a"/><path d="M12 .8l1.8 3h-3.6z" fill="#f87171"/></svg>';
/** First Purchase, Abyssal Roulette and a waiting Auto-Dredge haul: the shimmering deals at the top of the rail. */
export function dealChips(s: GameState): string[] {
  const out: string[] = [];
  const fp = SKU_BY_ID.first_topup;
  if (fp && skuVisible(s, fp) && purchasesRemaining(s, fp) > 0) out.push(`<button class="al-chip deal-chip fp-chip" data-act="fpopen" title="First Purchase: an Apex hero, a permanent Builder Drone and more for $0.99" aria-label="First Purchase offer, $0.99"><span class="al-ico fp-face">${heroPortrait('korrath', 'fp-ava')}</span><b>$0.99</b>${bang(true)}</button>`);
  out.push(`<button class="al-chip deal-chip rw-chip" data-act="evgo" data-v="roulette" title="${Lp.ROULETTE_NAME}: a free spin every day" aria-label="${Lp.ROULETTE_NAME}"><span class="al-ico rw-spinico">${WHEEL_SVG}</span><b>Spin</b>${bang(Lp.rouletteDot(s) > 0)}</button>`);
  const haul = loops(s).haul;
  if (haul) out.push(`<button class="al-chip deal-chip haul-chip" data-act="autohaul" title="${haul.mode === 'dredge' ? 'Auto-Dredge' : 'Auto-Hunt'} haul waiting" aria-label="Claim the Auto-Dredge haul"><span class="al-ico">${AUTO_ICON}</span><b>Haul</b>${bang(true)}</button>`);
  return out;
}
export const foldChip = () => `<button class="al-chip fold-chip${railFolded() ? ' folded' : ''}" data-act="railfold" title="${railFolded() ? 'Show every shortcut' : 'Tuck shortcuts away'}" aria-label="${railFolded() ? 'Show shortcuts' : 'Hide shortcuts'}"><span class="al-ico">${railFolded() ? '▾' : '▴'}</span></button>`;

// ---------------- First Purchase showcase ----------------
export function firstPackModal(s: GameState, store: StoreService): string {
  const sku = SKU_BY_ID.first_topup;
  if (!sku || sku.price.kind !== 'real') return '';
  const left = purchasesRemaining(s, sku) > 0, vp = valuePct(sku.grants, sku.price.usd);
  const cells = sku.grants.filter((g) => g.type !== 'heroUnlock').map((g) => { const f = grantFace([g]); return `<span class="fp-tile t-${f.tier}" title="${esc(f.name)}">${g.type === 'gear' ? `<span class="fp-gear">${GEAR_SVG[g.slot]}</span>` : f.icon}${f.amount ? `<b>${esc(f.amount)}</b>` : ''}<small>${esc(fpLabel(g))}</small></span>`; }).join('');
  return `<div class="fp">
    <i class="fp-rays" aria-hidden="true"></i>
    <span class="fp-value">${fmtNum(Math.min(vp, 9999))}%<small>VALUE</small></span>
    <div class="fp-hero">${heroPortrait('korrath', 'fp-big')}<span class="fp-rank">APEX HERO</span></div>
    <h2 class="fp-title">HERALD'S AWAKENING</h2>
    <p class="fp-sub">${esc(HERO_BY_ID.korrath.name)} · ${esc(HERO_BY_ID.korrath.title)}</p>
    <div class="fp-cells">${cells}</div>
    ${left ? `<button class="btn glow buy-cta fp-cta" data-act="buy" data-v="first_topup">CLAIM FOR ${priceHtml(store.displayPrice(sku))}</button><small class="fp-once">One time only</small>` : '<p class="fp-owned">✓ Claimed. Korrath is in your command.</p>'}
  </div>`;
}
const fpLabel = (g: Grant) => (g.type === 'builderDrone' ? '2nd Builder' : g.type === 'gear' ? 'Mythic Harpoon' : g.type === 'crystals' ? 'Crystals' : g.type === 'acceleratorMinutes' ? 'Accelerators' : '');

// ---------------- Supply Chain ladder (Shop → Daily Deals) ----------------
export function chainLadder(s: GameState, store: StoreService): string {
  const steps = chainSkus();
  if (!steps.length || !s.tutorial.done) return '';
  const rows = steps.map((sku, i) => {
    const got = purchasesRemaining(s, sku) === 0, open = !got && (!sku.requires?.after || chainStepDone(s, sku.requires.after));
    const free = sku.price.kind === 'free', st = got ? 'done' : open ? 'open' : 'locked';
    const btn = got ? '<span class="ch-done" aria-label="Claimed">✓</span>' : open
      ? `<button class="btn ${free ? 'glow ch-free' : 'glow buy-cta'} ch-btn" data-act="buy" data-v="${sku.sku}">${free ? 'FREE' : priceHtml(store.displayPrice(sku))}</button>`
      : `<span class="ch-lockd" aria-label="Locked">🔒</span>`;
    const head = free ? `<span class="ch-chest${open ? ' glow' : ''}"><img src="${uiSprite(got ? 'chest_50_open' : 'chest_50')}" alt="" draggable="false"></span>` : `<span class="ch-n">${i + 1}</span>`;
    return `<div class="ch-step ${st}${free ? ' free' : ''}">${head}<div class="ch-items">${rIcons(sku.grants, 5)}</div>${btn}</div>`;
  }).join('<i class="ch-link" aria-hidden="true"></i>');
  return `<section class="chain"><header class="ch-head"><b>ABYSSAL SUPPLY CHAIN</b><small>Each step opens the next · resets weekly</small></header><div class="ch-ladder">${rows}</div></section>`;
}

// ---------------- Auto-Dredge Pass (Shop → Cards) ----------------
export function autoPassRow(s: GameState): string {
  const a = loops(s).auto, on = a.until > s.now;
  if (!on) return '';
  const rate = Lp.autoRate(s, a.mode), seg = (m: 'dredge' | 'hunt', l: string) => `<button class="${a.mode === m ? 'on' : ''}" data-act="automode" data-v="${m}">${l}</button>`;
  return `<div class="crow sc-row ap-row"><span class="sc-rowico">${AUTO_ICON}</span><div class="grow"><b class="cr-t">${Lp.AUTO_PASS_NAME} · ${Math.ceil((a.until - s.now) / 86_400_000)}d</b><small class="meta">Idle fleets work while you are away · per fleet-hour ${rIcons(rate, 3)}</small></div>
    <div class="set-seg ap-seg" role="radiogroup" aria-label="Auto mode">${seg('dredge', 'Dredge')}${seg('hunt', 'Hunt')}</div></div>`;
}

// ---------------- Abyssal Roulette (Events) ----------------
const WEDGE_COL = ['#123a5c', '#2a1f5e'];
function wedgeIcon(s: GameState, i: number): string {
  const w = Lp.WEDGES[i], g = w.grant(Lp.featuredHero(s.now).id);
  if (g.type === 'bioSignatures') return `<span class="rw-ic${w.jackpot ? ' jack' : ''}" style="--a:${i * 36}deg">${heroPortrait(g.heroId, 'rw-hero')}<b>×${g.amount}</b></span>`;
  const f = grantFace([g]);
  return `<span class="rw-ic" style="--a:${i * 36}deg">${f.icon}<b>${esc(f.amount)}</b></span>`;
}
export function wheelHtml(s: GameState, cls = ''): string {
  const stops = Lp.WEDGES.map((w, i) => `${w.jackpot ? '#7a5a12' : WEDGE_COL[i % 2]} ${i * 36}deg ${(i + 1) * 36}deg`).join(',');
  return `<div class="rw-stage${cls ? ` ${cls}` : ''}"><i class="rw-glow" aria-hidden="true"></i><div class="rw-wheel" style="background:conic-gradient(from -18deg, ${stops})"><i class="rw-rim" aria-hidden="true"></i>${Lp.WEDGES.map((_, i) => wedgeIcon(s, i)).join('')}</div><i class="rw-ptr" aria-hidden="true"></i><span class="rw-hub" aria-hidden="true">${WHEEL_SVG}</span></div>`;
}
export function rouletteView(s: GameState): { body: string; footer: string } {
  const r = Lp.roulette(s), hero = Lp.featuredHero(s.now), free = Lp.freeSpinReady(s);
  const max = Lp.ROULETTE_MILES[Lp.ROULETTE_MILES.length - 1];
  const miles = Lp.ROULETTE_MILES.map((m, i) => {
    const got = r.got.includes(i), ready = r.spins >= m && !got;
    return `<button class="rw-mile${ready ? ' ready' : ''}${got ? ' got' : ''}" style="left:${(m / max) * 100}%" ${ready ? `data-act="rmile" data-v="${i}"` : 'disabled'} title="${m} spins: ${Lp.mileGrant(s, i).type === 'bioSignatures' ? `${(Lp.mileGrant(s, i) as { amount: number }).amount} ${heroShort(hero.id)} BioTags` : ''}"><img src="${uiSprite(got ? 'chest_100_open' : 'chest_100')}" alt="" draggable="false"><b>${m}</b></button>`;
  }).join('');
  const odds = Lp.WEDGES.map((w) => `<tr><td>${esc(w.name.replace('BioTag', `${heroShort(hero.id)} BioTag`))}</td><td>${w.weight}%</td></tr>`).join('');
  const body = `<section class="rw">
    <header class="rw-head"><span class="rw-feat">${heroPortrait(hero.id, 'rw-feat-img')}</span><div class="grow"><b class="rw-title">${Lp.ROULETTE_NAME.toUpperCase()}</b><small>Featured: <em>${esc(heroShort(hero.id))}</em> BioTags · ends in <b data-until="${Lp.rouletteEndsAt(s.now)}">${fmtTime((Lp.rouletteEndsAt(s.now) - s.now) / 1000)}</b></small></div>
      <span class="rw-chips" title="Roulette Chips">${CHIP_ICON}<b>${fmtNum(r.chips)}</b></span></header>
    ${wheelHtml(s)}
    <div class="rw-track"><div class="rw-bar"><i style="width:${Math.min(100, (r.spins / max) * 100)}%"></i></div>${miles}<small class="rw-count">${fmtNum(r.spins)} spins this week</small></div>
    <details class="rw-odds"><summary>Odds</summary><table class="board">${odds}</table><p class="meta">Each spin is independent. Milestone chests are guaranteed.</p></details></section>`;
  const one = r.chips >= 1 ? `<button class="btn glow buy-cta rw-btn" data-act="spin" data-v="1:chips">1× ${CHIP_ICON}1</button>` : `<button class="btn glow rw-btn" data-act="spin" data-v="1:crystals" ${s.crystals < Lp.SPIN_CRYSTALS ? 'disabled' : ''}>1× ${CRY}${Lp.SPIN_CRYSTALS}</button>`;
  const ten = r.chips >= 10 ? `<button class="btn glow buy-cta rw-btn" data-act="spin" data-v="10:chips">10× ${CHIP_ICON}10</button>` : `<button class="btn glow rw-btn" data-act="spin" data-v="10:crystals" ${s.crystals < Lp.SPIN10_CRYSTALS ? 'disabled' : ''}>10× ${CRY}${fmtNum(Lp.SPIN10_CRYSTALS)}</button>`;
  const footer = `<div class="rw-foot">${free ? '<button class="btn glow buy-cta rw-btn rw-free" data-act="spin" data-v="1:free">FREE SPIN</button>' : one}${ten}</div>`;
  return { body, footer };
}

/** The spin itself, in an overlay over the whole screen (the app re-renders freely underneath). */
let spinning = false;
export function playSpin(s: GameState, picks: number[], onDone?: () => void) {
  if (spinning || !picks.length || typeof document === 'undefined') return;
  spinning = true;
  const best = picks.reduce((b, k) => (Lp.WEDGES[k].weight < Lp.WEDGES[b].weight ? k : b), picks[0]);
  const ov = document.createElement('div'); ov.className = 'rw-spin';
  ov.innerHTML = `<div class="rw-dim"></div>${wheelHtml(s, 'big')}<div class="rw-res" hidden></div>`;
  document.body.appendChild(ov);
  const wheel = ov.querySelector<HTMLElement>('.rw-wheel')!, ptr = ov.querySelector<HTMLElement>('.rw-ptr')!;
  // Whole turns only: a fraction of a turn would shift the landing off the prize's wedge.
  const turns = picks.length > 1 ? 6 : 5, jitter = ((s.now % 1000) / 1000 - 0.5) * 20;
  const total = turns * 360 + (360 - best * 36) % 360 + jitter;
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dur = reduced ? 900 : 4600, t0 = performance.now();
  // Ease: a quick wind-up (accelerate), then a long glide that slows to a stop on the pointer.
  const ease = (t: number) => (t < 0.12 ? 0.05 * (t / 0.12) ** 2 : 0.05 + 0.95 * (1 - (1 - (t - 0.12) / 0.88) ** 4));
  let lastSeg = 0, lastTick = 0;
  const step = (now: number) => {
    const t = Math.min(1, (now - t0) / dur), a = total * ease(t);
    wheel.style.transform = `rotate(${a}deg)`;
    const seg = Math.floor((a + 18) / 36);
    if (seg !== lastSeg) { lastSeg = seg; if (now - lastTick > 40) { lastTick = now; playTap(); ptr.classList.remove('tick'); void ptr.offsetWidth; ptr.classList.add('tick'); } }
    if (t < 1) requestAnimationFrame(step); else land();
  };
  requestAnimationFrame(step);
  const land = () => {
    ov.classList.add('landed');
    ov.querySelectorAll<HTMLElement>('.rw-ic')[best]?.classList.add('win');
    const st = ov.querySelector('.rw-stage')!.getBoundingClientRect();
    for (let i = 0; i < 26; i++) {
      const p = document.createElement('i'); p.className = `rw-spark${i % 3 ? '' : ' b'}`; ov.appendChild(p);
      const ang = Math.random() * Math.PI * 2, d = 90 + Math.random() * 140;
      p.style.left = `${st.x + st.width / 2}px`; p.style.top = `${st.y + st.height * 0.12}px`;
      p.animate([{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(ang) * d}px), calc(-50% + ${Math.sin(ang) * d + 60}px)) scale(1)`, opacity: 0 }], { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => p.remove();
    }
    const hero = Lp.featuredHero(s.now).id;
    const res = ov.querySelector<HTMLElement>('.rw-res')!;
    res.innerHTML = `<b class="rw-res-t">${picks.some((k) => Lp.WEDGES[k].jackpot) ? '✦ JACKPOT ✦' : picks.length > 1 ? `${picks.length} SPINS` : 'YOU WON'}</b><div class="rw-res-g">${picks.map((k) => { const f = grantFace([Lp.WEDGES[k].grant(hero)]); return `<span class="fp-tile t-${f.tier}${Lp.WEDGES[k].jackpot ? ' jack' : ''}">${f.icon}${f.amount ? `<b>${esc(f.amount)}</b>` : ''}</span>`; }).join('')}</div><button class="btn glow rw-collect">COLLECT</button>`;
    setTimeout(() => { res.hidden = false; }, reduced ? 50 : 450);
    res.querySelector('button')!.addEventListener('click', () => { ov.remove(); spinning = false; onDone?.(); }, { once: true });
  };
}

// ---------------- Covenant Pack Gift Chests (Covenant → Gifts) ----------------
export function packGiftSection(s: GameState): string {
  const list = Lp.packGifts(s);
  if (!list.length) return '';
  const rows = list.slice().reverse().map((g) => { const t = Lp.giftTier(g.usd); return `<div class="pg-row t-${t}"><span class="pg-chest"><img src="${uiSprite(t === 'gold' ? 'chest_100' : t === 'silver' ? 'chest_75' : 'chest_50')}" alt="" draggable="false"></span>
    <div class="grow"><b>${esc(g.from)}</b> claimed ${/^[aeiou]/i.test(g.pack) ? 'an' : 'a'} <em>${esc(g.pack)}</em>!<small class="meta">${Lp.GIFT_TIER_NAME[t]} · ${rIcons(Lp.giftGrants(g.usd), 3)}</small></div>
    <button class="btn sm glow" data-act="packgift" data-v="${g.id}">CLAIM</button></div>`; }).join('');
  return `<div class="sect-h pg-h">PACK GIFTS · FROM YOUR COVENANT</div><button class="btn glow claim-all pg-all" data-act="packgift" data-v="all">CLAIM ALL · ${list.length}</button><div class="pg-list">${rows}</div>`;
}
export const packGiftCount = (s: GameState) => Lp.packGifts(s).length;
