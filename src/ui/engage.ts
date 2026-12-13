/**
 * Something to tap the moment the game opens: the Dome's rail chips (AFK Salvage Chest, 7-Day sign-in, Sonar Intel),
 * the 7-Day sign-in sheet with its "Earn It" bonus row, and the Welcome Back summary of what the dome produced
 * while the commander was away.
 */
import { PASS_NAME, passLevel, passReady } from '../monetization/seasonPass';
import { PASS_SVG } from './abyssalpass';
import { LOGIN_REWARDS } from '../data/content';
import { RESOURCES } from '../data/resources';
import { SALVAGE_CAP_HOURS } from '../data/sublevel';
import { fmtNum, fmtTime } from '../core/format';
import * as A from '../core/actions';
import * as Cr from '../core/cmdrank';
import * as Rg from '../core/systems/pressureRig';
import { nextPrestigeTier, prestigeLevel, prestigePerks } from '../monetization/prestige';
import * as C from '../core/covenant';
import * as I from '../core/intel';
import { LOGIN_BONUS, LOGIN_BONUS_POINTS } from '../core/liveops';
import * as P from '../core/progress';
import type { GameState } from '../core/state';
import * as X from '../core/sublevel';
import { rIcons } from './compact';
import { esc, resIcon, uiSprite } from './html';
import { dealChips, foldChip, railFolded } from './loopsui';
import { realHelp, realHelpCount } from '../net/helpboard';
import { crewChip } from './crew';

/** The pod is worth a tap after an hour of filling (and when full). */
const SALVAGE_READY_MIN = 60;
export const salvageReady = (s: GameState) => X.exp(s).stage > 0 && X.salvage(s).minutes >= SALVAGE_READY_MIN;
export const signinReady = (s: GameState) => P.loginClaimable(s) || P.loginBonusReady(s);

const CAL_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><text x="12" y="18.2" text-anchor="middle" font-size="7.5" font-weight="800" fill="currentColor" stroke="none">7</text></svg>';
const RADAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12l6-6"/><circle cx="16.5" cy="9" r="1.3" fill="currentColor"/></svg>';
const RIG_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M5 21v-4c0-3 3-5 7-5s7 2 7 5v4M9 7h6"/></svg>';
const HELP_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12l4-4 4 3 3-3 4 1 3 3"/><path d="M7 8l-2 9h3l2-3 2 3 2-3 2 3h3l-2-9"/></svg>';
/** Open Covenant help requests the commander can still answer today. */
export function covHelpCount(s: GameState): number {
  if (realHelp(s)) return realHelpCount(s);
  if (!C.inCovenant(s) || C.assistsLeft(s) <= 0) return 0;
  return Math.min(C.assistsLeft(s), C.allyRequests(s, A.totalPower(s)).filter((r) => !r.helpedByYou && r.helps < r.maxHelps).length);
}
const bang = (on: boolean) => (on ? '<i class="al-bang" aria-label="Ready">!</i>' : '');

/** The Dome's rail: the Salvage Chest fills toward 12 hours; the 7-Day and Sonar Intel buttons carry red badges. */
export function engageChips(s: GameState): string[] {
  const crewC = crewChip(s);
  // The deals lead (First Purchase, Abyssal Roulette, a waiting haul), then the sign-in, the Pass and Covenant Help;
  // the fold chip tucks the rest away so the dome stays clean.
  const deals = dealChips(s), lead: string[] = [], rest: string[] = [];
  const out = rest;
  const e = X.exp(s);
  if (e.stage > 0) {
    const sv = X.salvage(s), pct = Math.min(100, (sv.minutes / (SALVAGE_CAP_HOURS * 60)) * 100), ready = sv.minutes >= SALVAGE_READY_MIN;
    out.push(`<button class="al-chip salv-chip${ready ? ' ready' : ''}${sv.full ? ' full' : ''}" data-act="salvagechest" style="--fill:${pct.toFixed(0)}%" title="AFK Salvage Chest: Hero XP, BioTags and resources, filling for up to ${SALVAGE_CAP_HOURS}h${sv.full ? ' · FULL' : ''}" aria-label="AFK Salvage Chest ${Math.round(pct)}% full">
      <span class="al-ico"><img class="chip-ico" src="${uiSprite(ready ? 'crate_open' : 'crate_closed')}" alt="" draggable="false"></span><b>${sv.full ? 'FULL' : `${Math.floor(sv.minutes / 60)}h`}</b>${bang(ready)}</button>`);
  } else {
    out.push(`<button class="al-chip salv-chip" data-act="tab" data-v="sublevel" title="AFK Salvage Chest: clear Depths stage 1-1 to start it filling" aria-label="AFK Salvage Chest: clear the first Depths stage"><span class="al-ico"><img class="chip-ico" src="${uiSprite('crate_closed')}" alt="" draggable="false"></span><b>1-1</b></button>`);
  }
  lead.push(`<button class="al-chip si-chip" data-act="signin" title="7-Day sign-in: free rewards every day" aria-label="7-Day sign-in"><span class="al-ico">${CAL_SVG}</span><b>7-Day</b>${bang(signinReady(s))}</button>`);
  // The Abyssal Pass: a red ! the moment a tier is ready to claim.
  lead.push(`<button class="al-chip pass-chip" data-act="passopen" title="${PASS_NAME}: tier ${passLevel(s.seasonPass.xp)}/30" aria-label="${PASS_NAME}"><span class="al-ico">${PASS_SVG}</span><b>Pass</b>${bang(passReady(s) > 0)}</button>`);
  // Covenant Help: mates upgrading, researching or healing. One tap helps them all (+Honor, the Covenant token).
  const help = covHelpCount(s);
  if (help) lead.push(`<button class="al-chip help-chip" data-act="assistall" title="Covenant Help: ${help} member${help === 1 ? '' : 's'} asking · one tap helps all (+Honor)" aria-label="Help all ${help} Covenant members"><span class="al-ico">${HELP_SVG}</span><b>Help</b><i class="al-count">${help}</i></button>`);
  // The Pressure Rig, while a slot can be upgraded.
  const rg = Rg.upgradableSlots(s);
  if (rg) out.push(`<button class="al-chip rig-chip" data-act="xmode" data-v="rig" title="Pressure Rig: ${rg} slot${rg === 1 ? '' : 's'} can be upgraded" aria-label="Pressure Rig: ${rg} upgrades ready"><span class="al-ico">${RIG_SVG}</span><b>Rig</b><i class="al-bang">!</i></button>`);
  const n = I.intelAvailable(s);
  out.push(`<button class="al-chip intel-chip" data-act="radar" title="Sonar Intel: ${n} mission${n === 1 ? '' : 's'} near your dome" aria-label="Sonar Intel: ${n} missions"><span class="al-ico">${RADAR_SVG}</span><b>Intel</b>${n ? `<i class="al-count">${n}</i>` : ''}</button>`);
  return [...deals, ...(crewC ? [crewC] : []), ...lead, ...(railFolded() ? [] : rest), foldChip()];
}

/** 7-Day sign-in: the week's daily rewards, today's "Earn It" bonus, and one CLAIM ALL. */
export function signinModal(s: GameState): string {
  const can = P.loginClaimable(s), nd = P.nextLoginDay(s), today = can ? nd : P.loginBonusIdx(s);
  const pts = P.dailyPoints(s), bonusDone = P.loginBonusClaimed(s), bonusReady = P.loginBonusReady(s);
  const days = LOGIN_REWARDS.map((g, i) => {
    const got = can ? i < nd : i < s.login.streak % 7 || (s.login.streak % 7 === 0 && s.login.streak > 0);
    const isToday = i === today, bonusGot = isToday && bonusDone;
    return `<div class="si-day${got ? ' got' : ''}${isToday ? ' today' : ''}"><small>Day ${i + 1}</small>${rIcons(g, 2)}${got ? '<i class="si-ok" aria-label="Claimed">✓</i>' : ''}
      <span class="si-bonus${bonusGot ? ' got' : isToday && bonusReady ? ' ready' : ''}" title="Earn It bonus: ${LOGIN_BONUS_POINTS} daily activity points">${rIcons(LOGIN_BONUS[i], 1)}</span></div>`;
  }).join('');
  const n = (can ? 1 : 0) + (bonusReady ? 1 : 0);
  return `<div class="si-sheet"><h2>7-Day Sign-In</h2>
    <p class="meta">Day ${today + 1} of 7 · streak ${s.login.streak} day${s.login.streak === 1 ? '' : 's'} · resets 00:00 UTC</p>
    <div class="si-grid">${days}</div>
    <div class="si-earn"><b>Earn It</b><span>Bonus row: today's unlocks at <b>${LOGIN_BONUS_POINTS}</b> daily activity points (you have <b>${pts}</b>)</span>
      <div class="si-bar"><i style="width:${Math.min(100, (pts / LOGIN_BONUS_POINTS) * 100).toFixed(0)}%"></i></div></div>
    <button class="btn big${n ? ' glow' : ''} si-claim" data-act="signinall" ${n ? '' : 'disabled'}>${n ? `CLAIM ALL · ${n}` : bonusDone ? 'All claimed today ✓' : can ? 'CLAIM' : 'Bonus: earn activity points'}</button>
    ${!can && !bonusDone && !bonusReady ? '<button class="linkbtn" data-act="tab" data-v="quests">Daily missions →</button>' : ''}</div>`;
}

/** What the dome produced while the commander was away (5 minutes or more). */
export interface WelcomeBack { awayMs: number; gains: Partial<Record<string, number>> }
export function welcomeModal(w: WelcomeBack): string {
  const order = ['obsidian', 'ventgas', 'rations', 'orichalcum'] as const;
  const rows = order.filter((r) => (w.gains[r] ?? 0) > 0).map((r) => `<div class="wb-row">${resIcon(r)}<span>${esc(RESOURCES[r].name)}</span><b>+${fmtNum(Math.floor(w.gains[r]!))}</b></div>`).join('');
  return `<div class="wb-sheet"><img class="wb-art" src="${uiSprite('crate_open')}" alt="" draggable="false">
    <h2>Welcome Back!</h2><p class="meta">You were away <b>${fmtTime(w.awayMs / 1000)}</b>. Your dome kept working:</p>
    <div class="wb-rows">${rows}</div>
    <button class="btn big glow wb-claim" data-act="welcomeclaim">CLAIM</button></div>`;
}

/** Commander Rank: the Prestige level and its perks, and the two daily freebies. */
export function cmdRankModal(s: GameState): string {
  const lvl = prestigeLevel(s.prestigePoints), perks = prestigePerks(s), nxt = nextPrestigeTier(s.prestigePoints);
  const ptsReady = Cr.cmdPointsReady(s), chestReady = Cr.cmdChestReady(s), streak = Cr.cmdStreakNext(s);
  const prog = nxt ? Math.min(100, (s.prestigePoints / nxt.pointsRequired) * 100) : 100;
  const perk = (v: number, label: string, unit = '%') => (v ? `<span><b>+${v}${unit}</b>${label}</span>` : '');
  return `<div class="cr-sheet"><div class="cr-head"><span class="cr-badge"><small>CMD</small><b>${lvl}</b></span>
      <div class="grow"><h2>Commander Rank ${lvl}</h2><p class="meta">${fmtNum(s.prestigePoints)}${nxt ? ` / ${fmtNum(nxt.pointsRequired)} to Rank ${nxt.level}` : ' · top rank'}</p><div class="si-bar"><i style="width:${prog.toFixed(0)}%"></i></div></div></div>
    <div class="cr-perks">${perk(perks.buildSpeedPct, ' build speed') + perk(perks.productionPct, ' production') + perk(perks.researchSpeedPct, ' research speed') + perk(perks.troopAttackPct, ' troop attack') + perk(perks.freeFinishMinutes, ' min Free Finish', '') + perk(perks.extraMarches, ' march queue', '')}${lvl ? '' : '<span class="meta">Rank 1 unlocks your first perks</span>'}</div>
    <div class="cr-daily">
      <button class="cr-claim${ptsReady ? ' ready' : ''}" data-act="cmdpoints" ${ptsReady ? '' : 'disabled'}><b>Daily Commander Points</b><span>+${Cr.cmdPointsFor(streak)} · day ${streak} streak</span><em>${ptsReady ? 'CLAIM' : '✓ Claimed'}</em></button>
      <button class="cr-claim${chestReady ? ' ready' : ''}" data-act="cmdchest" ${chestReady ? '' : 'disabled'}><b>Daily Free Chest</b>${rIcons(Cr.cmdChestGrants(s), 3)}<em>${chestReady ? 'CLAIM' : '✓ Opened'}</em></button>
    </div>
    <button class="linkbtn" data-act="gotostore" data-v="prestige">All rank perks →</button></div>`;
}

/** The CMD badge by the Power pill: Commander Rank, with a red ! while a daily freebie waits. */
export const cmdBadge = (s: GameState) => `<button class="rail-btn hp-cmd" data-act="cmdrank" title="Commander Rank ${prestigeLevel(s.prestigePoints)}: daily Commander Points and a free chest" aria-label="Commander Rank"><small>CMD</small><b>${prestigeLevel(s.prestigePoints)}</b>${Cr.cmdReady(s) ? '<i class="al-bang">!</i>' : ''}</button>`;
