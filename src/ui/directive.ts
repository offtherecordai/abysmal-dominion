/**
 * The 5-Day Trench Directive on screen: the five phase tabs (today lit), today's points against the three supply
 * pods, how points are earned, and the Daily Top-100, Individual and Covenant boards. Rules in
 * core/systems/trenchDirective.ts; real boards from server/src/directive.ts.
 */
import * as Dr from '../core/systems/trenchDirective';
import { dayIndex, type GameState } from '../core/state';
import { fmtNum, fmtTime } from '../core/format';
import { rewardTiles } from './common';
import { esc } from './html';
import { sysHead } from './surgeui';

export interface DirectiveBoard { day: { rank: number; name: string; score: number; you: boolean }[]; cycle: { rank: number; name: string; tag: string; score: number; you: boolean }[]; covenants: { rank: number; tag: string; total: number; you: boolean }[]; you: { day: number; cycle: number } }
export interface DirectiveUi { tab: 'today' | 'daily' | 'cycle'; board: DirectiveBoard | null }
export const newDirectiveUi = (): DirectiveUi => ({ tab: 'today', board: null });

function phases(s: GameState): string {
  const day = dayIndex(s.now), ph = Dr.phaseOf(day), d = Dr.directive(s);
  return `<div class="dr-phases">${Dr.PHASES.map((p, i) => `<div class="dr-ph${i === ph ? ' on' : i < ph ? ' past' : ''}" style="--pc:${p.color}"><small>Day ${i + 1}</small><b>${p.short}</b><em>${fmtNum(d.scores[i])}</em></div>`).join('')}</div>`;
}

function today(s: GameState): string {
  const day = dayIndex(s.now), ph = Dr.phaseOf(day), p = Dr.PHASES[ph], d = Dr.directive(s), pods = Dr.PODS[ph];
  const top = pods[2], pct = Math.min(100, (d.today / top) * 100);
  const podRow = pods.map((need, t) => {
    const got = d.pods.includes(t), can = !got && d.today >= need;
    return `<div class="dr-pod${got ? ' got' : can ? ' ready' : ''}"><b>Supply Pod ${['I', 'II', 'III'][t]}</b><small>${fmtNum(need)} pts</small>${rewardTiles(Dr.podReward(ph, t))}
      ${got ? '<span class="meta">Claimed</span>' : `<button class="btn sm${can ? ' glow' : ''}" data-act="dirpod" data-v="${t}" ${can ? '' : 'disabled'}>Claim</button>`}</div>`;
  }).join('');
  const ways = Dr.POINTS[ph].map(([what, pts]) => `<li><span>${esc(what)}</span><b>+${pts}</b></li>`).join('');
  return `<div class="fe-card dr-today" style="--fc:${p.color}"><div class="row"><b>${esc(p.name)}</b><span class="fe-eta" data-until="${Dr.phaseEndsAt(s)}">${fmtTime((Dr.phaseEndsAt(s) - s.now) / 1000)}</span></div>
      <p class="meta">${esc(p.text)}</p>
      <div class="dr-pts"><span class="dr-big">${fmtNum(d.today)}</span><span class="meta">points today · ${fmtNum(Dr.cycleTotal(s))} this Directive</span></div>
      <div class="dr-track"><div class="dr-fill" style="width:${pct}%"></div>${pods.map((n) => `<i style="left:${(n / top) * 100}%"></i>`).join('')}</div></div>
    <div class="dr-pods">${podRow}</div>
    <h3 class="fe-h">Points today</h3><ul class="dr-ways">${ways}</ul>`;
}

function rows(list: { rank: number; name: string; score: number; you: boolean; tag?: string }[], empty: string): string {
  return list.length ? `<div class="dr-board">${list.map((r) => `<div class="lb-row${r.you ? ' you' : ''}"><b>#${r.rank}</b><span class="grow">${r.tag ? `[${esc(r.tag)}] ` : ''}${esc(r.name)}</span><em>${fmtNum(r.score)}</em></div>`).join('')}</div>` : `<p class="meta">${empty}</p>`;
}

function daily(s: GameState, du: DirectiveUi, online: boolean): string {
  const list = online ? du.board?.day ?? [] : Dr.offlineBoard(s).slice(0, 100);
  const you = online ? du.board?.you.day ?? 0 : Dr.offlineBoard(s).find((r) => r.you)?.rank ?? 0;
  const pay = Dr.DAILY_PAYOUT.map(([max, g], i) => `<div class="dr-pay"><b>${i === 0 ? '#1' : `#${(Dr.DAILY_PAYOUT[i - 1][0] as number) + 1}-${max}`}</b>${rewardTiles(g)}</div>`).join('');
  return `<div class="fe-card"><div class="row"><b>Daily Top-100 Sector board</b><span class="meta">${you ? `You: #${you}` : 'Unranked'}</span></div><p class="meta">Resets at 00:00 UTC; payouts arrive by mail.</p></div>
    ${rows(list.slice(0, 100), online && !du.board ? 'Loading the board…' : 'Nobody has scored yet today.')}
    <h3 class="fe-h">Daily payouts</h3>${pay}`;
}

function cycle(s: GameState, du: DirectiveUi, online: boolean): string {
  const total = Dr.cycleTotal(s), c = Dr.cycleOf(dayIndex(s.now));
  const off = online ? null : Dr.offlineCycleRank(c, total, s.covenant?.tag ?? '');
  const solo = online ? du.board?.you.cycle ?? 0 : off!.solo;
  const indiv = online ? rows(du.board?.cycle ?? [], du.board ? 'Nobody has scored this Directive yet.' : 'Loading…') : `<p class="meta">You stand #${solo} of ${Dr.RIVALS + 1} commanders${s.covenant?.tag ? ` · your Covenant #${off!.cov}` : ''}.</p>`;
  const covs = online ? rows((du.board?.covenants ?? []).map((r) => ({ rank: r.rank, name: `[${r.tag || '???'}]`, score: r.total, you: r.you })), 'No Covenant has scored yet.') : '';
  return `<div class="fe-card"><div class="row"><b>5-day total · ${fmtNum(total)}</b><span class="fe-eta" data-until="${Dr.cycleEndsAt(s)}">${fmtTime((Dr.cycleEndsAt(s) - s.now) / 1000)}</span></div>
      <p class="meta">Top finishers earn Mythic Bio-Signatures and Abyssal Pearls; the top ten wear the Directive Vanguard frame.</p></div>
    <h3 class="fe-h">Individual</h3>${indiv}${online ? `<h3 class="fe-h">Covenant</h3>${covs}` : ''}
    <h3 class="fe-h">End-of-Directive rewards</h3>
    <div class="dr-pay"><b>#1</b>${rewardTiles(Dr.cyclePayout(c, 1, 1))}</div><div class="dr-pay"><b>#4-10</b>${rewardTiles(Dr.cyclePayout(c, 5, 1))}</div><div class="dr-pay"><b>#11-100</b>${rewardTiles(Dr.cyclePayout(c, 50, 1))}</div>
    ${Dr.directive(s).history.length ? `<h3 class="fe-h">Past Directives</h3>${Dr.directive(s).history.map((h) => `<p class="meta">Directive ${h.cycle}: ${fmtNum(h.total)} pts${h.rank ? ` · #${h.rank}` : ''}</p>`).join('')}` : ''}`;
}

export function directiveScreen(s: GameState, du: DirectiveUi, online: boolean): string {
  const tabs = ([['today', 'Today'], ['daily', 'Daily Top 100'], ['cycle', '5-Day Boards']] as const).map(([k, n]) => `<button class="xt${du.tab === k ? ' on' : ''}" data-act="dirtab" data-v="${k}">${n}</button>`).join('');
  const body = du.tab === 'daily' ? daily(s, du, online) : du.tab === 'cycle' ? cycle(s, du, online) : today(s);
  return `<section class="ex-screen dr-screen">${sysHead('Trench Directive', `Day ${Dr.phaseOf(dayIndex(s.now)) + 1} of 5 · a new phase at 00:00 UTC`)}
    <nav class="xt-row">${tabs}</nav><div class="ex-body sy-body">${phases(s)}${body}</div></section>`;
}
