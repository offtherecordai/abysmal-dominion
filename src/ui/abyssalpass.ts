/**
 * The Abyssal Pass: 30 tiers in one horizontal strip, the Free track on top and the Premium track below, a one-tap
 * CLAIM ALL, and the unlock button. Opened from the Pass button on the Dome rail and from the Shop's Pass tab.
 * Rules in monetization/seasonPass.ts.
 */
import { fmtTime } from '../core/format';
import type { GameState } from '../core/state';
import { PASS_LEVELS, PASS_NAME, PASS_TRACK, XP_PER_LEVEL, passEndsAt, passLevel, passReady } from '../monetization/seasonPass';
import { CATALOG } from '../monetization/catalog';
import { rIcons } from './compact';
import { freePacksOn } from '../core/enforcer';

export const PASS_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14v18l-7-4-7 4z"/><path d="M9 8h6M9 12h6"/></svg>';
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

export function passPanel(s: GameState): string {
  const p = s.seasonPass, lv = passLevel(p.xp), ready = passReady(s), end = passEndsAt(s);
  const into = lv >= PASS_LEVELS ? XP_PER_LEVEL : p.xp - lv * XP_PER_LEVEL;
  const sku = CATALOG.find((x) => x.sku === 'relic_pass');
  const price = freePacksOn(s) ? 'FREE' : sku && sku.price.kind === 'real' ? `$${sku.price.usd}` : '';
  const cell = (level: number, track: 'free' | 'premium') => {
    const t = PASS_TRACK[level - 1], reached = lv >= level;
    const claimed = (track === 'free' ? p.claimedFree : p.claimedPremium).includes(level);
    const locked = track === 'premium' && !p.premium;
    const can = reached && !claimed && !locked;
    const st = claimed ? 'done' : can ? 'ready' : reached && locked ? 'earned' : 'locked';
    return `<button class="ap-cell ${track} ${st}" data-act="passclaim" data-v="${level}" data-track="${track}" ${can ? '' : 'disabled'} aria-label="Tier ${level} ${track}">
      ${rIcons(t[track], 2)}${claimed ? '<i class="ap-ok">✓</i>' : locked ? `<i class="ap-lock">${LOCK}</i>` : ''}</button>`;
  };
  const cols = PASS_TRACK.map((t) => `<div class="ap-col${lv >= t.level ? ' on' : ''}${t.level === lv + 1 ? ' next' : ''}${t.level % 5 === 0 ? ' big' : ''}">${cell(t.level, 'free')}<b class="ap-n">${t.level}</b>${cell(t.level, 'premium')}</div>`).join('');
  return `<div class="ap">
    <div class="ap-head"><span class="ap-ico">${PASS_SVG}</span><span class="grow"><b>${PASS_NAME}</b><small>Season ${p.season} · ends in <u data-until="${end}">${fmtTime((end - s.now) / 1000)}</u></small></span>
      <span class="ap-tier"><small>TIER</small><b>${lv}<i>/${PASS_LEVELS}</i></b></span></div>
    <div class="ap-bar"><i style="width:${Math.min(100, (into / XP_PER_LEVEL) * 100).toFixed(0)}%"></i><small>${lv >= PASS_LEVELS ? 'MAX' : `${into}/${XP_PER_LEVEL} · Daily Activity fills it`}</small></div>
    <div class="ap-rows"><span class="ap-lab free">FREE</span><span class="ap-lab prem">PREMIUM</span></div>
    <div class="ap-strip" data-keepscroll="ap">${cols}</div>
    <div class="ap-foot">${p.premium ? '<span class="ap-own">✓ Premium unlocked</span>' : `<button class="btn ap-buy" data-act="buy" data-v="relic_pass">UNLOCK PREMIUM${price ? ` · ${price}` : ''}</button>`}
      <button class="btn glow ap-all" data-act="passclaimall" ${ready ? '' : 'disabled'}>CLAIM ALL${ready ? ` · ${ready}` : ''}</button></div>
  </div>`;
}
export const passModal = (s: GameState) => `<div class="info-sheet ap-sheet">${passPanel(s)}</div>`;
