/**
 * SonarAlertOverlay: the Perimeter Sonar warning, drawn over the whole app on every screen (the Dominion, the Trench
 * Map, the Sub-Level Push, Heroes, menus and battles alike). It lives in its own host element beside #app, so the
 * app's full re-renders never wipe it, and it reads the hostile locks from the save (core/sonar.ts) on every frame.
 *
 *  - Screen edges: a thin pulsing red glow that hugs the outer 14px of the screen and fades inward, so it never
 *    covers the HUD, the buttons or the map; red-and-amber for a Covenant Rally. Under 30 seconds to impact the
 *    pulse quickens. A friendly Tether Support march answering your call shimmers teal-cyan
 *    for three seconds instead. The edges never take a tap (pointer-events: none).
 *  - The SONAR PERIMETER ALERT bar under the HUD: attacker, target and a live T-minus countdown for the soonest lock,
 *    "+N More" for the rest, and an Acknowledge / Mute Ping button. Tapping it opens the Defense Response Drawer:
 *    Activate Ghost Veil, Request Tether Support, and Recall Subs / View on Map.
 *  - The acoustic cue (platform/sfx.ts) sounds when a lock is first detected and repeats until acknowledged.
 */
import { fmtClock } from '../core/format';
import { TARGET_NAME, URGENT_MS, garrisonFor, garrisonsSent, threats, type Threat } from '../core/sonar';
import type { GameState } from '../core/state';
import { veilCooldown, veilLeft, veiled, veilsOwned, veilClock } from '../core/veil';
import { playSonarPing } from '../platform/sfx';
import { setDuck } from '../platform/audio';
import { HAPTIC, vibrate } from '../platform/haptics';
import { esc } from './html';

/** Repeat the ping this often until acknowledged (quicker once impact is under 30 seconds). */
const REPING_MS = 14_000, REPING_URGENT_MS = 6_000;
const SHIMMER_MS = 3000;

/** The edge warning: four thin strips round the very rim of the screen (14px), fading inward to nothing. */
const FRAME = '<i class="se-f t"></i><i class="se-f b"></i><i class="se-f l"></i><i class="se-f r"></i>';
const RADAR = '<svg class="sb-radar" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14"/><circle cx="16" cy="16" r="9"/><circle cx="16" cy="16" r="4"/><path class="sb-sweep" d="M16 16L16 2A14 14 0 0 1 29 11Z"/><circle class="sb-blip" cx="23" cy="9" r="2.2"/></svg>';

export interface SonarUiInfo { modalOpen: boolean; tab: string }

export class SonarAlertOverlay {
  private edge: HTMLElement;
  private ally: HTMLElement;
  private barHost: HTMLElement;
  /** Toasts land here while the bar shows: under the bar, above the drawer, never over either. */
  readonly toastSlot: HTMLElement;
  private drawer = false;
  private focus: string | null = null;
  private acked = new Set<string>();
  private pinged = new Map<string, number>();
  private seenGarrison = new Set<string>();
  private primed = false;
  private shimmerUntil = 0;
  private lastPing = 0;
  private key = '';
  private edgeKey = '';
  private barH = -1;
  private hudEl: Element | null = null;
  private hudSize = '';
  private hudAt = 0;
  /** Set when the HUD or an alert strip changes size (ResizeObserver): only then is the bar's anchor measured again. */
  private hudDirty = true;
  private watched: Element[] = [];
  private ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { this.hudDirty = true; }) : null;
  private barKey = '';

  constructor(host: HTMLElement) {
    host.classList.add('sonar-host');
    host.innerHTML = '<div class="sonar-edge" aria-hidden="true"></div><div class="sonar-edge m-ally" aria-hidden="true"></div><div class="sonar-bar-host"><div class="sonar-bar-body"></div><div class="sonar-toast-slot" aria-live="polite"></div></div>';
    this.edge = host.children[0] as HTMLElement;
    this.ally = host.children[1] as HTMLElement;
    this.barHost = host.children[2].children[0] as HTMLElement;
    this.toastSlot = host.children[2].children[1] as HTMLElement;
  }

  toggleDrawer() { this.drawer = !this.drawer; this.key = ''; }
  openDrawer() { if (!this.drawer) { this.drawer = true; this.key = ''; } }
  closeDrawer() { if (this.drawer) { this.drawer = false; this.key = ''; } }
  setFocus(id: string) { this.focus = id; this.key = ''; }
  /** Acknowledge every lock on the sonar now: the ping stops repeating (a new lock pings again). */
  acknowledge(s: GameState) { for (const t of threats(s)) this.acked.add(t.id); this.key = ''; }

  /** Run every frame and after every render. Cheap when nothing changed: only the countdown text is touched. */
  update(s: GameState, info: SonarUiInfo) {
    const list = threats(s), wall = Date.now();
    const live = new Set(list.map((t) => t.id));
    for (const id of [...this.acked]) if (!live.has(id)) this.acked.delete(id);
    for (const id of [...this.pinged.keys()]) if (!live.has(id)) this.pinged.delete(id);
    if (this.focus && !live.has(this.focus)) this.focus = null;
    if (!list.length) this.drawer = false;
    const top = list.find((t) => t.id === this.focus) ?? list[0];
    const soonest = list[0];
    const urgent = !!soonest && soonest.arriveAt - s.now < URGENT_MS;

    // Friendly Tether Support marches answering your call: a three-second teal shimmer, once each.
    for (const g of garrisonsSent(s)) {
      const k = `${g.for}:${g.sentAt}`;
      if (this.seenGarrison.has(k)) continue;
      this.seenGarrison.add(k);
      if (this.primed) this.shimmerUntil = wall + SHIMMER_MS;
    }

    // The acoustic cue: on first detection, then again until acknowledged.
    const unacked = list.filter((t) => !this.acked.has(t.id));
    if (unacked.length) {
      const due = unacked.some((t) => { const p = this.pinged.get(t.id); return p == null || wall - p > (urgent ? REPING_URGENT_MS : REPING_MS); });
      if (due) {
        playSonarPing(urgent);
        // A new lock (not a repeat) buzzes too.
        if (unacked.some((t) => !this.pinged.has(t.id))) vibrate(HAPTIC.sonar);
        for (const t of unacked) this.pinged.set(t.id, wall);
        this.lastPing = wall;
      }
    }
    // The ambient theme ducks while a lock stands unacknowledged, and under each ping.
    setDuck('sonar', unacked.length > 0 || wall - this.lastPing < 3000);
    this.primed = true;

    // Edges.
    const mode = !list.length ? '' : list.some((t) => t.kind === 'rally') ? 'rally' : 'march';
    const shimmer = wall < this.shimmerUntil;
    const ek = `${mode}|${urgent}|${shimmer}`;
    if (ek !== this.edgeKey) {
      this.edgeKey = ek;
      this.edge.className = `sonar-edge${mode ? ` on m-${mode}` : ''}${urgent ? ' urgent' : ''}`;
      this.edge.innerHTML = mode ? FRAME : '';
      this.ally.className = `sonar-edge m-ally${shimmer ? ' on' : ''}`;
      this.ally.innerHTML = shimmer ? FRAME : '';
    }

    // The bar sits just under the HUD; a modal hides it (its own header must stay clear), the edges stay.
    // A battle scene has its own header across the top: the bar steps aside there too.
    const show = !!top && !info.modalOpen && !document.querySelector('#app .xb, #app .bt');
    // It anchors under the HUD and, on screens that have one, the alert chip strip below it, so neither gets covered.
    // Measured only when the HUD itself was rebuilt or the screen changed size: reading layout every tick made the
    // browser lay out the whole page (the Trench Map's hundreds of pins included) four times a second.
    const root = document.documentElement;
    const hud = document.querySelector('#app .hud-top'), mk = `${window.innerWidth}x${window.innerHeight}`;
    // An alert strip coming or going, or either changing size, is caught without measuring: measuring on a timer
    // forced a layout of the whole page (the Trench Map's hundreds of pins too) every few seconds, mid-drag included.
    const all = [...document.querySelectorAll<HTMLElement>('#app .hud-top, #app .alert-bar')];
    if (all.length !== this.watched.length || all.some((e, i) => e !== this.watched[i])) {
      this.ro?.disconnect(); for (const e of all) this.ro?.observe(e);
      this.watched = all; this.hudDirty = true;
    }
    if (hud !== this.hudEl || mk !== this.hudSize || this.hudDirty || (!this.ro && wall - this.hudAt > 3000)) {
      this.hudEl = hud; this.hudSize = mk; this.hudAt = wall; this.hudDirty = false;
      const anchors = all.filter((e) => e.offsetParent);
      const y = anchors.length ? Math.round(Math.max(...anchors.map((e) => e.getBoundingClientRect().bottom))) : 56;
      root.style.setProperty('--sb-top', `${y + 4}px`);
    }
    // Toasts drop below the bar while it shows (styles.css).
    root.classList.toggle('sonar-bar-on', show);
    if (!show && this.toastSlot.firstChild) this.toastSlot.replaceChildren();
    const k = show ? [list.map((t) => t.id).join(','), top!.id, this.drawer, urgent, [...this.acked].join(','), veiled(s), veilCooldown(s) > 0, veilsOwned(s), !!s.covenant?.id, list.map((t) => garrisonFor(s, t.id)?.name ?? '').join(','), info.tab].join('|') : '';
    if (k !== this.key) {
      this.key = k;
      this.barHost.innerHTML = show ? this.barHtml(s, list, top!, urgent) : '';
    }
    // The Trench Map's top HUD steps down by the bar's height (styles.css: --sb-h), so neither covers the other.
    // The bar's height changes only with its content (or the screen): measured then, not every tick.
    const bk = `${show}|${this.key}|${this.hudSize}|${this.hudAt}`;
    if (bk !== this.barKey) {
      this.barKey = bk;
      const bh = show ? Math.ceil(this.barHost.querySelector<HTMLElement>('.sonar-bar')?.getBoundingClientRect().height ?? 0) + 8 : 0;
      if (bh !== this.barH) { this.barH = bh; root.style.setProperty('--sb-h', `${bh}px`); }
    }
    // Live countdowns.
    for (const el of this.barHost.querySelectorAll<HTMLElement>('[data-sonar-t]')) el.textContent = tminus(Number(el.dataset.sonarT) - s.now);
    const vl = this.barHost.querySelector<HTMLElement>('[data-sonar-veil]'); if (vl) vl.textContent = veilClock(veilLeft(s));
  }

  private barHtml(s: GameState, list: Threat[], t: Threat, urgent: boolean): string {
    const rally = t.kind === 'rally', more = list.length - 1;
    const allAcked = list.every((x) => this.acked.has(x.id));
    const head = rally ? 'SONAR ALERT // COVENANT RALLY' : 'SONAR ALERT // HOSTILE CONTACT';
    const bar = `<div class="sonar-bar k-${t.kind}${urgent ? ' urgent' : ''}" role="alert">
      <button class="sb-main" data-act="sonardrawer" aria-expanded="${this.drawer}" aria-label="${head}: ${esc(`[${t.tag}] ${t.name}`)} on your ${esc(TARGET_NAME[t.target])}">
        <span class="sb-ico">${RADAR}</span>
        <span class="sb-txt"><b>${head}</b><small><u>${t.tag ? `[${esc(t.tag)}] ` : ''}${esc(t.name)}</u><i>→ ${esc(t.target === 'pocket' ? t.label : TARGET_NAME[t.target])}</i></small></span>
        <span class="sb-t"><em>T-MINUS</em><b data-sonar-t="${t.arriveAt}">${tminus(t.arriveAt - s.now)}</b>${more > 0 ? `<i class="sb-more">+${more} More</i>` : ''}</span>
      </button>
      <button class="sb-ack${allAcked ? ' done' : ''}" data-act="sonarack" ${allAcked ? 'disabled' : ''} aria-label="${allAcked ? 'Ping muted' : 'Acknowledge and mute ping'}">${allAcked ? '<b>MUTED</b>' : '<b>ACK</b><small>Mute ping</small>'}</button>
      ${t.from ? `<div class="sb-from"><span class="sb-pill"><i aria-hidden="true">⌖</i>From ${t.tag ? `[${esc(t.tag)}] ` : ''}${esc(t.name)} • X: ${t.from.X} Y: ${t.from.Y}</span><button class="sb-loc" data-act="foelocate" data-v="${esc(t.id)}" aria-label="Locate the attacker's Home Dome on the map"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.5"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/><circle cx="12" cy="12" r="1.6"/></svg>LOCATE</button></div>` : ''}
    </div>`;
    return this.drawer ? bar + this.drawerHtml(s, list, t) : bar;
  }

  private drawerHtml(s: GameState, list: Threat[], t: Threat): string {
    const domeHit = list.some((x) => x.target === 'dome');
    // 1. Ghost Veil: only when the Home Dome is the target.
    let veil = '';
    if (domeHit) {
      veil = veiled(s)
        ? `<button class="sd-act k-veil" disabled><b>GHOST VEIL ACTIVE</b><small><span data-sonar-veil>${veilClock(veilLeft(s))}</span> left · raids bounce off</small></button>`
        : veilCooldown(s) > 0 ? `<button class="sd-act k-veil" disabled><b>ACTIVATE GHOST VEIL</b><small>Cooling down · ${veilClock(veilCooldown(s))}</small></button>`
          : `<button class="sd-act k-veil" data-act="sonarveil"><b>ACTIVATE GHOST VEIL</b><small>${veilsOwned(s) ? 'Deploy your shortest Veil on the Home Dome' : 'None held · open the Veil store'}</small></button>`;
    }
    // 2. Tether Support ping.
    const g = garrisonFor(s, t.id);
    const garrison = !s.covenant?.id ? `<button class="sd-act k-tether" disabled><b>REQUEST TETHER SUPPORT</b><small>Join a Covenant to request it</small></button>`
      : g ? `<button class="sd-act k-tether" disabled><b>${g.dome ? 'TETHER SUPPORT EN ROUTE' : 'PING SENT'}</b><small>${g.dome ? `${esc(g.name)} answered · +15% Home Dome defense on arrival` : 'Your Covenant has the coordinates'}</small></button>`
        : `<button class="sd-act k-tether" data-act="sonargarrison" data-v="${esc(t.id)}"><b>REQUEST TETHER SUPPORT</b><small>Urgent reinforcement ping to Covenant chat</small></button>`;
    // 3. Recall Subs (a held pocket) / View on Map / the convoy.
    const holder = t.target === 'pocket' ? s.marches.find((m) => m.gather?.nodeId === t.ref && m.returnAt > s.now) : undefined;
    const recall = holder ? `<button class="sd-act k-recall" data-act="recall" data-v="${esc(holder.id)}"><b>RECALL SUBS</b><small>Sail the dredging squad home</small></button>` : '';
    const view = t.at ? `<button class="sd-act k-view" data-act="gocoord" data-v="${t.at.X},${t.at.Y}"><b>VIEW ON MAP</b><small>(${t.at.X}, ${t.at.Y}) · the red march trajectory</small></button>`
      : `<button class="sd-act k-view" data-act="sonarconvoy"><b>VIEW CONVOY</b><small>Sunken Freighter Escort</small></button>`;
    const others = list.length > 1 ? `<div class="sd-list">${list.map((x) => `<button class="sd-row${x.id === t.id ? ' on' : ''} k-${x.kind}" data-act="sonarfocus" data-v="${esc(x.id)}"><span>${x.tag ? `[${esc(x.tag)}] ` : ''}${esc(x.name)}</span><small>${esc(x.target === 'pocket' ? x.label : TARGET_NAME[x.target])}${x.kind === 'rally' ? ' · Rally' : ''}</small><b data-sonar-t="${x.arriveAt}">${tminus(x.arriveAt - s.now)}</b></button>`).join('')}</div>` : '';
    return `<div class="sonar-drawer" role="dialog" aria-label="Defense Response">
      <div class="sd-head"><b>DEFENSE RESPONSE</b><small>${t.kind === 'rally' ? 'Covenant Rally' : 'Hostile march'} on your ${esc(t.target === 'pocket' ? t.label : TARGET_NAME[t.target])}</small><button class="sd-close" data-act="sonardrawer" aria-label="Close">✕</button></div>
      <div class="sd-acts">${veil}${garrison}${recall}${view}</div>${others}</div>`;
  }
}

const tminus = (ms: number) => { const sec = Math.max(0, Math.ceil(ms / 1000)); return sec >= 3600 ? fmtClock(sec) : `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`; };
