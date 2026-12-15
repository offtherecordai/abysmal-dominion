/**
 * Commander & Dome customization on screen, the hidden owner (Enforcer) panel, and the Trench Map cards for the
 * anti-bully rules: guarded domes, Abyssal Predators, Guard Fleets and strikes.
 *
 *  - `nameplateHtml`: the `[TAG] Dome Name` plate in the commander's Badge Frame. The Trench Map pin, the profile
 *    herald, the Ghost Veil menu and combat reports all draw the same plate.
 *  - `frameCards` / `skinCards` / `nameFields`: the cosmetics and names on the Commander screen (ui/commanderview.ts).
 *  - `enforcerModal` / `enforcerKeyModal`: owner tools. Drawn only when utils/devEnforcer.ts says so.
 */
import type { MetricsSummary } from '../core/metrics';
import type { MetricsView } from './types';
import * as A from '../core/actions';
import { fmtNum, fmtTime } from '../core/format';
import { NAME_MAX, NAME_MIN, NAME_RULE, badgeOwned, badgeRequirement, domeName, equippedBadge, equippedSkin, playerTag } from '../core/profile';
import { youAreLordAbyss } from '../core/reign';
import type { GameState } from '../core/state';
import * as Wd from '../core/warden';
import { BADGE_FRAMES, type BadgeFrame } from '../data/cosmetics';
import { DOME_SKINS, type DomeSkin } from '../data/dome';
import { ENFORCER_CRYSTAL_CAP, ENFORCER_RESOURCE_CAP, ENFORCER_VEILS, IS_DEV_BUILD, enforcerAvailable, freePacksOn, isOwner, secretTriggerEnabled } from '../utils/devEnforcer';
import { marchComposer, type ComposerUi } from './command';
import { CRY, esc, sprite } from './html';
import { crownIcon } from './icons';

// ---------------- Icons (drawn, so they stay crisp at any size and inside the palette) ----------------
/** The Warden crest: a shield with a watchful eye. */
export const wardenIcon = '<svg class="ic-warden" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 8.6 8 11 4.6-2.4 8-6 8-11V5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M7 11.5c1.6-2.2 3.2-3.2 5-3.2s3.4 1 5 3.2c-1.6 2.2-3.2 3.2-5 3.2s-3.4-1-5-3.2z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="11.5" r="1.7" fill="currentColor"/></svg>';
/** Guarded: a shield with a tick. */
export const guardIcon = '<svg class="ic-guard" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 8.6 8 11 4.6-2.4 8-6 8-11V5z" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="m8 11.5 3 3 5-5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
/** Abyssal Predator: an angler's jaw. */
export const predatorIcon = '<svg class="ic-pred" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12c3-5 6.5-7.5 10-7.5S19 7 22 12c-3 5-6.5 7.5-10 7.5S5 17 2 12z" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="m6 12 2-2 2 2 2-2 2 2 2-2 2 2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';

// ---------------- Nameplate ----------------
const plateVars = (b: BadgeFrame) => `--np-edge:${b.edge};--np-a:${b.fill[0]};--np-b:${b.fill[1]};--np-ink:${b.ink};--np-tag:${b.tag};--np-glow:${b.glow}`;
/** A `[TAG] Name` plate in a given frame. */
export function plateHtml(b: BadgeFrame, tag: string, name: string, cls = ''): string {
  return `<span class="np np-${b.id}${cls ? ` ${cls}` : ''}" style="${plateVars(b)}">${b.crest ? wardenIcon : ''}${tag ? `<b>[${esc(tag)}]</b>` : ''}<span>${esc(name)}</span></span>`;
}
/** Your dome's nameplate in the frame you wear. */
export const nameplateHtml = (s: GameState, cls = '') => plateHtml(equippedBadge(s), playerTag(s), domeName(s), cls);
/** The frame's colours as inline style, and its class, for the Trench Map tag (which is positioned by the map). */
export const nameplateAttrs = (s: GameState) => { const b = equippedBadge(s); return { cls: `np np-${b.id}`, style: plateVars(b), crest: b.crest ? wardenIcon : '' }; };

import { skinArtUrl } from './skinfx';
// ---------------- Dome skin on the map ----------------
/** The ornament a skin adds to the dome on the Trench Map (and in previews). Sits over the sprite, sized by the dome. */
export function skinCrest(sk: DomeSkin): string {
  const m = sk.map; if (!m) return '';
  const c = m.glow;
  const art = m.crest === 'ring'
    ? `<ellipse cx="50" cy="66" rx="46" ry="14" fill="none" stroke="${c}" stroke-width="5" opacity=".45"/><ellipse cx="50" cy="66" rx="46" ry="14" fill="none" stroke="#bfdbfe" stroke-width="2.4" stroke-dasharray="7 5"/><g fill="#e0f2fe" stroke="${c}" stroke-width="1.2"><circle cx="5" cy="64" r="3.4"/><circle cx="95" cy="64" r="3.4"/><circle cx="50" cy="80" r="3.4"/><circle cx="25" cy="77" r="3"/><circle cx="75" cy="77" r="3"/></g>`
    : m.crest === 'fins'
      ? `<g fill="${c}" fill-opacity=".34" stroke="${c}" stroke-width="1.8" stroke-linejoin="round"><path d="M14 62 2 30l20 18z"/><path d="M86 62 98 30 78 48z"/><path d="M30 34 26 10l14 16z"/><path d="M70 34 74 10 60 26z"/></g>`
      : m.crest === 'spire'
        ? `<path d="M50 0 44 40h12z" fill="${c}" fill-opacity=".55" stroke="${c}" stroke-width="1.6" stroke-linejoin="round"/><circle cx="50" cy="3" r="3.4" fill="#f5f3ff"/><ellipse cx="50" cy="24" rx="9" ry="2.6" fill="none" stroke="${c}" stroke-width="1.6"/><ellipse cx="50" cy="34" rx="13" ry="3.4" fill="none" stroke="${c}" stroke-width="1.6"/>`
        : `<path d="M50 6 16 20v24c0 20 14 34 34 44 20-10 34-24 34-44V20z" fill="${c}" fill-opacity=".1" stroke="${c}" stroke-width="2.2" stroke-linejoin="round"/><path d="M50 16 26 26v17c0 14 10 24 24 31 14-7 24-17 24-31V26z" fill="none" stroke="#a78bfa" stroke-width="1.6" stroke-linejoin="round"/>`;
  return `<svg class="sk-crest sk-${m.crest}" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${art}</svg>`;
}
/** Inline style that tints the dome sprite for a skin. */
export const skinTint = (sk: DomeSkin) => (sk.map ? `filter:${sk.map.filter} drop-shadow(0 0 10px ${sk.map.glow}aa)` : '');
/** A small picture of the dome wearing a skin. */
export function skinPreview(sk: DomeSkin): string {
  if (sk.art) return `<span class="sk-prev art"><img src="${skinArtUrl(sk, true)}" alt="" draggable="false" loading="lazy"></span>`;
  return `<span class="sk-prev"><img src="${sprite('map_dome_home')}" alt="" draggable="false" style="${skinTint(sk)}">${skinCrest(sk)}</span>`;
}

// ---------------- Commander Profile ----------------
export interface ProfileUi { forms: { rename: string; domeName: string; devKey: string } }

/** The commander's standing chips: Lord Abyss, Abyssal Predator, Warden Honor, Enforcer Overdrive. */
export function profileChips(s: GameState): string {
  const pred = Wd.isPredator(s), honor = s.warden?.honor ?? 0;
  return [
    youAreLordAbyss(s) ? `<span class="pf-chip lord">${crownIcon}Lord Abyss</span>` : '',
    pred ? `<span class="pf-chip pred" title="Three raids on far weaker domes in 72 hours">${predatorIcon}${Wd.PREDATOR_TITLE} · <b data-until="${Wd.predatorUntil(s)}">${fmtTime((Wd.predatorUntil(s) - s.now) / 1000)}</b></span>` : '',
    honor ? `<span class="pf-chip honor" title="Predators you drove off while guarding smaller domes">${guardIcon}Warden Honor ${honor}</span>` : '',
    A.overdriveOn(s) ? `<span class="pf-chip od">${wardenIcon}Enforcer Overdrive</span>` : '',
  ].join('');
}
/** Nameplate frames: each a sample plate with Equip, its Crystal price, or how it is earned. */
export function frameCards(s: GameState): string {
  const worn = equippedBadge(s);
  return BADGE_FRAMES.filter((b) => b.unlock.kind !== 'exclusive' || badgeOwned(s, b.id)).map((b) => {
    const owned = badgeOwned(s, b.id), on = worn.id === b.id;
    const cta = owned ? `<button class="btn sm ${on ? 'ghost' : 'glow'}" data-act="badgeequip" data-v="${b.id}" ${on ? 'disabled' : ''}>${on ? 'Equipped' : 'Equip'}</button>`
      : b.unlock.kind === 'crystals' ? `<button class="btn sm" data-act="badgeunlock" data-v="${b.id}" ${s.crystals < b.unlock.cost ? 'disabled' : ''}>${CRY}${fmtNum(b.unlock.cost)}</button>`
      : b.unlock.kind === 'store' ? `<button class="btn sm ghost" data-act="gotostore" data-v="skins">${esc(badgeRequirement(b))}</button>`
      : `<span class="pf-lock">${esc(badgeRequirement(b))}</span>`;
    return `<div class="pf-card${on ? ' on' : ''}${owned ? '' : ' locked'}">${plateHtml(b, playerTag(s), domeName(s), 'pf-sample')}<h4>${esc(b.name)}</h4>${cta}</div>`;
  }).join('');
}
/** Dome skins: each a tinted dome with Equip, its Crystal price, or the way to the Shop. */
export function skinCards(s: GameState): string {
  const skin = equippedSkin(s);
  return DOME_SKINS.filter((k) => k.source !== 'exclusive' || s.skins.owned.includes(k.id)).map((k) => {
    const owned = s.skins.owned.includes(k.id), on = skin.id === k.id;
    const cta = owned ? `<button class="btn sm ${on ? 'ghost' : 'glow'}" data-act="equipskin" data-v="${k.id}" ${on ? 'disabled' : ''}>${on ? 'Equipped' : 'Equip'}</button>`
      : k.source === 'crystals' && k.crystals ? `<button class="btn sm" data-act="skinunlock" data-v="${k.id}" ${s.crystals < k.crystals ? 'disabled' : ''}>${CRY}${fmtNum(k.crystals)}</button>`
      : `<button class="btn sm ghost" data-act="gotostore" data-v="${k.source === 'pass' ? 'pass' : 'skins'}">${k.source === 'pass' ? 'Abyssal Pass' : 'Shop'}</button>`;
    return `<div class="pf-card skin${on ? ' on' : ''}${owned ? '' : ' locked'}"><button class="pf-skinprev" data-act="skinview" data-v="${k.id}" aria-label="Preview ${esc(k.name)}">${skinPreview(k)}</button><h4>${esc(k.name)}</h4>${cta}</div>`;
  }).join('');
}
/** The two name fields: the commander and the dome. */
export function nameFields(s: GameState, ui: ProfileUi): string {
  const field = (label: string, key: 'rename' | 'domeName', value: string, act: string) => `<label class="pf-field"><span>${label}</span><input class="txt" type="text" data-input="f-${key}" minlength="${NAME_MIN}" maxlength="${NAME_MAX}" autocomplete="off" spellcheck="false" value="${esc(value)}"><button class="btn sm" data-act="${act}">Save</button></label>`;
  return `<div class="pf-fields">${field('Commander', 'rename', ui.forms.rename || s.commander, 'rename')}${field('Dome', 'domeName', ui.forms.domeName || domeName(s), 'domename')}</div><p class="meta">${NAME_RULE}. Change them any time.</p>`;
}
/** The way into the owner tools. Drawn only where utils/devEnforcer.ts allows it. */
export const ownerButton = (s: GameState) => (enforcerAvailable(s) ? `<button class="pf-enf" data-act="enforceropen">${wardenIcon}<span><b>Enforcer tools</b><small>${isOwner(s) ? 'Owner account' : 'Developer build'}</small></span></button>` : '');

// ---------------- Owner / Enforcer panel ----------------
/** The key prompt behind the seven-tap trigger. */
export function enforcerKeyModal(ui: ProfileUi): string {
  return `<div class="enf"><h2 class="enf-title">${wardenIcon}Owner access</h2>
    <p class="meta">Enter the owner key this build was made with.</p>
    <label class="pf-field"><span>Key</span><input class="txt" type="password" data-input="f-devKey" autocomplete="off" spellcheck="false" value="${esc(ui.forms.devKey)}"><button class="btn sm" data-act="enforcerkey">Unlock</button></label></div>`;
}
/** Is there a way in at all (so the crest knows whether seven taps should do anything)? */
export const secretAvailable = () => IS_DEV_BUILD || secretTriggerEnabled();

export function enforcerModal(s: GameState, account: string | null): string {
  const tests = (s.warden?.domes ?? []).filter((d) => d.test);
  const od = A.overdriveOn(s), fp = freePacksOn(s);
  const row = (v: string, title: string, sub: string, cls = '') => `<button class="enf-row${cls ? ` ${cls}` : ''}" data-act="enforcer" data-v="${v}"><span><b>${title}</b><small>${sub}</small></span><i aria-hidden="true">›</i></button>`;
  return `<div class="enf"><h2 class="enf-title">${wardenIcon}Enforcer tools</h2>
    <p class="meta">Owner only. Nothing here is shown to players.${account ? ` Account id: <code>${esc(account)}</code>` : ''}</p>
    ${isOwner(s) ? '' : '<p class="enf-warn">This account is not marked as the owner yet: grants will be refused until it is.</p>'}
    <h3 class="sect">Business</h3>
    <button class="enf-row" data-act="avatarqueue"><span><b>Avatar review</b><small>Approve or reject uploaded photos</small></span><i aria-hidden="true">›</i></button>
    <button class="enf-row" data-act="metricsopen"><span><b>Retention and spend</b><small>Day-1 and day-7 return rate, share who pay, spend per payer</small></span><i aria-hidden="true">›</i></button>
    <h3 class="sect">Grants</h3>
    ${row('cosmetics', 'Unlock all badges and dome skins', 'Every frame and skin, Enforcer exclusives included')}
    ${row('resources', 'Grant max resources', `Each resource to ${fmtNum(ENFORCER_RESOURCE_CAP)}, Crystals to ${fmtNum(ENFORCER_CRYSTAL_CAP)}`)}
    ${row('veils', 'Grant Ghost Veil packs', `+${ENFORCER_VEILS} of each tier: 2H, 8H, 24H, 3D, 7D, 30D`)}
    ${row('core', 'Instant Magma Core and dome max', 'Magma Core to its top level, hull 100%, Oxygen full')}
    ${row('freepacks', `Free Shop Packs: ${fp ? 'ON' : 'OFF'}`, 'Claim any Shop pack for $0 without payment', fp ? 'on' : '')}
    ${row('marchpacks', 'Unlock all March Packs', 'Permanently unlocks all 3 Shop march queues')}
    <h3 class="sect">Combat</h3>
    ${row('overdrive', `Enforcer Overdrive: ${od ? 'ON' : 'OFF'}`, `Fleets and heroes fight at +${A.OVERDRIVE_PCT}% attack, defense and hull`, od ? 'on' : '')}
    <h3 class="sect">Trench Map tests</h3>
    ${row('bully', 'Spawn test bully', 'A high-power aggressor near your dome: raids the nearest test small dome within minutes')}
    ${row('small', 'Spawn test small dome', 'A low-power allied dome near yours: post a Picket Fleet on it')}
    ${tests.length ? row('clear', `Remove test domes (${tests.length})`, tests.map((d) => `${d.name} (${d.X}, ${d.Y})`).join(' · ')) : ''}
    <button class="btn ghost enf-lock" data-act="enforcerlock">Lock owner tools on this device</button></div>`;
}

/** The owner's numbers: how many come back, how many pay, how much. Counts only, no player data. */
export function metricsModal(report: MetricsView | null, error?: string): string {
  if (error) return `<div class="enf"><h2 class="enf-title">Retention and spend</h2><p class="enf-warn">${esc(error)}</p><button class="btn ghost" data-act="enforceropen">Back</button></div>`;
  if (!report) return '<div class="enf"><h2 class="enf-title">Retention and spend</h2><p class="meta">Loading…</p></div>';
  const p = (v: number | null) => (v == null ? '<small>not enough days yet</small>' : `${v}%`), usd = (v: number | null) => (v == null ? '—' : `$${v.toFixed(2)}`);
  const block = (title: string, m: MetricsSummary) => `<h3 class="sect">${title}</h3><div class="mx-grid">
    <div><small>New players</small><b>${fmtNum(m.players)}</b></div><div><small>Back next day</small><b>${p(m.d1)}</b></div><div><small>Back after 7 days</small><b>${p(m.d7)}</b></div>
    <div><small>Back after 30 days</small><b>${p(m.d30)}</b></div><div><small>Ever paid</small><b>${p(m.conversion)}</b></div><div><small>Spend per payer</small><b>${usd(m.arppu)}</b></div>
    <div><small>Spend per player</small><b>${usd(m.arpu)}</b></div><div><small>Revenue</small><b>${usd(m.revenue)}</b></div></div>`;
  const rows = report.cohorts.slice(0, 14).map(({ day, c }) => `<tr><td>${day}</td><td>${c.size}</td><td>${c.size ? Math.round((c.d1 / c.size) * 100) : 0}%</td><td>${c.size ? Math.round((c.d7 / c.size) * 100) : 0}%</td><td>${c.payers}</td><td>$${c.revenue.toFixed(2)}</td></tr>`).join('');
  return `<div class="enf"><h2 class="enf-title">Retention and spend</h2>
    <p class="meta">Change one thing at a time, then compare the next two weeks with these numbers. Counts only: no player data is stored.</p>
    ${block('Last 30 days of sign-ups', report.last30)}${block('Last 90 days of sign-ups', report.summary)}
    <h3 class="sect">By sign-up day</h3><table class="board mx-table"><tr><th>Day</th><th>New</th><th>D1</th><th>D7</th><th>Payers</th><th>Revenue</th></tr>${rows || '<tr><td colspan="6">No sign-ups recorded yet.</td></tr>'}</table>
    <button class="btn ghost" data-act="enforceropen">Back</button></div>`;
}

// ---------------- Trench Map: a guarded dome or a predator ----------------
const until = (s: GameState, at: number) => `<b data-until="${at}">${fmtTime((at - s.now) / 1000)}</b>`;

/** The card for a small dome or a predator picked on the map: what it is, who guards it, and the fleet composer. */
export function wardenDomeCard(s: GameState, ui: ComposerUi, d: Wd.WardenDome): string {
  const mine = A.totalPower(s), flagged = Wd.domeIsPredator(d);
  const g = Wd.guardOn(s, d.id), bound = Wd.guardBound(s, d.id);
  const head = `<div class="card wd-card ${d.role}"><h3>${d.role === 'bully' ? predatorIcon : guardIcon}[${esc(d.tag)}] ${esc(d.name)}${d.test ? ' <span class="tag badge">TEST</span>' : ''}</h3>`;
  if (d.role === 'small') {
    const state = g ? `<p class="wd-state guard">${guardIcon}<span><b>Guarded / Reinforced</b><small>Your Picket Fleet meets any attacker first · watch ends in ${until(s, g.holdUntil!)}</small></span></p>`
      : bound ? `<p class="wd-state guard">${guardIcon}<span><b>Picket Fleet on its way</b><small>Arrives in ${until(s, bound.arriveAt)}</small></span></p>`
      : d.safeUntil > s.now ? `<p class="wd-state safe">${guardIcon}<span><b>Recovering</b><small>Force-teleported after a Thermal Breach: no raids for ${until(s, d.safeUntil)}</small></span></p>` : '';
    return `${head}<dl class="kv"><dt>Coordinates</dt><dd>(${d.X}, ${d.Y}) · ${esc(Wd.domePlace(d))}</dd><dt>Commander power</dt><dd>${fmtNum(d.power)}</dd><dt>Hull</dt><dd>${Math.round(d.hull)}%</dd></dl>${state}
      <p class="meta">A smaller dome of your Covenant. Post a Picket Fleet and it fights for the dome with your troops, heroes and research for ${Wd.GUARD_HOURS} hours.</p></div>
      ${bound ? `<div class="card mt"><button class="btn sm ghost" data-act="recall" data-v="${bound.id}">Recall Picket Fleet</button></div>`
        : `<div class="card mt">${marchComposer(s, ui, { act: 'guard', target: d.id, travel: Wd.travelToDome(s, d), label: 'Dispatch Picket Fleet' })}</div>`}`;
  }
  const gap = Wd.powerGap(d.power, mine);
  return `${head}<dl class="kv"><dt>Coordinates</dt><dd>(${d.X}, ${d.Y}) · ${esc(Wd.domePlace(d))}</dd><dt>Commander power</dt><dd>${fmtNum(d.power)} · ${gap.toFixed(1)}x yours</dd>
      <dt>Raids on weak domes</dt><dd>${d.strikes}</dd><dt>Next raid</dt><dd>${d.nextRaidAt > s.now ? until(s, d.nextRaidAt) : 'under way'}</dd></dl>
      <p class="wd-state pred">${predatorIcon}<span><b>${flagged ? Wd.PREDATOR_TITLE : 'High-power raider'}</b><small>${flagged ? 'Flagged for repeated raids on far weaker domes.' : `Two raids on far weaker domes will flag it an ${Wd.PREDATOR_TITLE}.`} Guard the small domes near it, or strike it to drive it off the shelf.</small></span></p></div>
      <div class="card mt">${marchComposer(s, ui, { act: 'strike', target: d.id, travel: Wd.travelToDome(s, d), label: 'Strike the predator' })}</div>`;
}
