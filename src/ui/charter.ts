// My Covenant's charter, the same screen in server and offline play: the header (flag, tag and full name), the
// roster grouped by tier title with Warlord Badges, the Covenant Flags and the Warlord's controls. Rules live in
// core/covorder.ts; every button here is also checked by the command or server handler it calls.
import type { GameState } from '../core/state';
import * as C from '../core/covenant';
import * as A from '../core/actions';
import { covTier } from '../core/accord';
import * as O from '../core/covorder';
import type { BadgeId, CovOrder, TierLevel } from '../core/covorder';
import { esc, sprite } from './html';
import { fmtNum } from '../core/format';
import { POW, PPL, stat } from './compact';
import { avatarHtml } from './avatar';
import { isAvatarImage, ownAvatar } from '../core/avatar';
import type { UiState } from './types';

export interface CharterMember { id: string; name: string; tier: TierLevel; badges: BadgeId[]; power: number; you: boolean; online?: boolean; avatar?: string }
export interface Charter { server: boolean; name: string; tag: string; members: number; max: number; flag: number; order: CovOrder; warlord: boolean; roster: CharterMember[] }

/** Your Covenant as one view, from the server's roster or the offline simulation. */
export function charterOf(s: GameState, ui: Pick<UiState, 'net'>): Charter | null {
  const mine = ui.net?.covenants?.mine;
  if (ui.net) {
    if (!mine) return null;
    const order = O.normalizeOrder(mine.order);
    const roster = mine.roster.map((r) => ({ id: r.id, name: r.name, tier: r.tier ?? 1, badges: r.badges ?? [], power: r.power, you: r.you, avatar: r.you ? ownAvatar(s) : r.avatar }));
    return { server: true, name: mine.name, tag: mine.tag, members: mine.members, max: mine.max, flag: mine.flag ?? order.flag, order, warlord: mine.warlord, roster: sortRoster(roster) };
  }
  if (!C.inCovenant(s)) return null;
  const order = C.orderOf(s), you = A.totalPower(s);
  const roster: CharterMember[] = [
    { id: 'you', name: s.commander, tier: covTier(s) ?? 1, badges: O.badgesOf(order, 'you'), power: you, you: true, online: true, avatar: ownAvatar(s) },
    ...C.covMembers(s, you).map((m) => ({ id: m.id, name: m.name, tier: m.tier, badges: O.badgesOf(order, m.id), power: m.power, you: false, online: m.online })),
  ];
  return { server: false, name: s.covenant.name, tag: s.covenant.tag, members: roster.length, max: 30, flag: order.flag, order, warlord: C.isWarlordOffline(s), roster: sortRoster(roster) };
}
const sortRoster = (r: CharterMember[]) => [...r].sort((a, b) => (a.tier === b.tier ? b.power - a.power : b.tier - a.tier));

export const flagImg = (id: number, cls = '') => `<img class="cflag ${cls}" src="${sprite(O.FLAG_BY_ID[id]?.art ?? 'flags/flag_01')}" alt="" draggable="false">`;
export const badgeIcon = (id: BadgeId, cls = '') => {
  const b = O.BADGE_BY_ID[id];
  return `<i class="cbadge ${cls}" style="--bc:${b.color}" title="${esc(`${b.name}: ${b.label} +${b.pct}%`)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${b.icon}"/></svg></i>`;
};
/** A member's badges, for viewers in the same Covenant only (rows from outside never carry them). */
export const badgeRow = (ids: BadgeId[]) => (ids.length ? `<span class="cb-row">${ids.map((b) => badgeIcon(b)).join('')}</span>` : '');

/** The header: the equipped flag, the tag and the full name, which wraps and shrinks instead of being cut off. */
/** The Warlord's pinned announcement, shown to every member under the Covenant header. */
export const noticeBar = (c: Charter) => (c.order.notice ? `<div class="ch-notice" role="note"><b>📌 Warlord</b><span>${esc(c.order.notice.text)}</span></div>` : '');
export function charterHead(c: Charter, extra = ''): string {
  const you = c.roster.find((m) => m.you);
  const long = c.name.length > 16 ? ' long' : '';
  return `<header class="ch-head">${flagImg(c.flag, 'ch-flag')}
    <div class="ch-id grow"><span class="ch-tag">[${esc(c.tag)}]</span><h2 class="ch-name${long}">${esc(c.name.toUpperCase())}</h2>
      <p class="ch-sub">${stat(PPL, `${c.members}/${c.max}`)}${you ? ` · <b class="ch-title t${you.tier}">${esc(O.titleOf(c.order, you.tier))}</b>` : ''}${badgeRow(you?.badges ?? [])}</p></div>${extra}</header>${noticeBar(c)}`;
}

export type CharterPage = NonNullable<UiState['covPage']>;
export function charterNav(c: Charter, cur: CharterPage): string {
  const pick = c.order.picks > 0 && c.warlord;
  const items: [CharterPage, string, boolean][] = [['members', 'Members', false], ['flags', 'Flags', pick], ['warlord', c.warlord ? 'Warlord' : 'Charter', false]];
  return `<nav class="ch-nav">${items.map(([k, n, dot]) => `<button class="${cur === k ? 'on' : ''}" data-act="covpage" data-v="${k}">${n}${dot ? '<i class="pip"></i>' : ''}</button>`).join('')}</nav>`;
}

/** The roster, grouped by tier title (Warlord first). The Warlord taps a member to set their tier, badges or remove them. */
export function membersPage(c: Charter, openId: string | null | undefined): string {
  const groups = ([5, 4, 3, 2, 1] as TierLevel[]).map((t) => [t, c.roster.filter((m) => m.tier === t)] as const).filter(([, l]) => l.length);
  return `<div class="ch-roster">${groups.map(([t, list]) => `<div class="ch-group"><div class="ch-gh t${t}"><b>${esc(O.titleOf(c.order, t, list.length !== 1 || t !== 5))}</b><small>${list.length}</small></div>
    ${list.map((m) => memberRow(c, m, openId === m.id)).join('')}</div>`).join('')}</div>`;
}
function memberRow(c: Charter, m: CharterMember, open: boolean): string {
  const tap = c.warlord ? ` data-act="covmem" data-v="${esc(m.id)}"` : '';
  const row = `<button class="ch-mem${m.you ? ' you' : ''}${open ? ' open' : ''}"${tap}${c.warlord ? '' : ' tabindex="-1"'}>${avatarHtml(m.avatar, m.name)}
    <span class="grow ch-mn"><b>${esc(m.name)}${m.you ? ' <small>(you)</small>' : ''}</b>${badgeRow(m.badges)}</span>
    ${c.server && !m.you && isAvatarImage(m.avatar) ? `<span class="ch-rep" role="button" data-act="avatarreport" data-v="${esc(m.id)}" title="Report this photo" aria-label="Report this photo">⚑</span>` : ''}${stat(POW, fmtNum(m.power), 'ch-pow')}${m.online === undefined ? '' : `<i class="cv-on${m.online ? ' on' : ''}" title="${m.online ? 'Online' : 'Offline'}"></i>`}</button>`;
  return open ? row + memberCard(c, m) : row;
}
/** The Warlord's card for one member: tier, badges (each badge has one holder; two per member) and removal. */
function memberCard(c: Charter, m: CharterMember): string {
  const lockMembers = O.locked(c.order, 'members');
  const holder = (b: BadgeId) => Object.entries(c.order.badges).find(([, l]) => l.includes(b))?.[0];
  const nameOf = (id: string) => c.roster.find((r) => r.id === id || (id === 'you' && r.you))?.name ?? '';
  const tiers = m.tier === 5 ? '' : `<div class="ch-tiers">${([4, 3, 2, 1] as TierLevel[]).map((t) => `<button class="${m.tier === t ? 'on' : ''}" data-act="covtier" data-v="${esc(m.id)}" data-p="${t}" ${lockMembers ? 'disabled' : ''}>${esc(O.titleOf(c.order, t))}</button>`).join('')}</div>`;
  const badgeId = c.server ? m.id : m.you ? 'you' : m.id;
  const badges = O.BADGES.map((b) => {
    const h = holder(b.id), mineB = m.badges.includes(b.id);
    return `<button class="ch-bdg${mineB ? ' on' : ''}" data-act="covbadge" data-v="${esc(badgeId)}" data-p="${b.id}" aria-pressed="${mineB}">${badgeIcon(b.id)}<span><b>${esc(b.name)}</b><small>${esc(b.label)} +${b.pct}%</small>${h && !mineB ? `<em>${esc(nameOf(h))}</em>` : ''}</span></button>`;
  }).join('');
  const remove = m.you || m.tier === 5 ? '' : `<button class="btn sm ghost danger-t" data-act="covremove" data-v="${esc(m.id)}" ${lockMembers ? 'disabled' : ''}>Remove from Covenant</button>`;
  return `<div class="ch-card">${tiers}${lockMembers && !m.you ? `<p class="ch-lock">${lockIco}${esc(O.lockReason('members'))}</p>` : ''}
    <div class="ch-bgrid">${badges}</div><div class="ch-card-f">${remove}</div></div>`;
}

/** Flags 1–5 fly from the start, 6–10 unlock on team scores, 11–15 are picked one per #1 Battle Of The Abyss finish. */
export function flagsPage(c: Charter): string {
  const o = c.order, lockFlag = O.locked(o, 'rename');
  const cell = (id: number) => {
    const d = O.FLAG_BY_ID[id], open = O.flagUnlocked(o, id), on = c.flag === id;
    const pickable = d.tier === 3 && !open && o.picks > 0 && c.warlord;
    const act = pickable ? `data-act="covpick" data-v="${id}"` : open && c.warlord && !on && !lockFlag ? `data-act="covflag" data-v="${id}"` : '';
    const prog = d.goal ? `<span class="cf-bar"><i style="width:${Math.round(O.flagProgress(o, id) * 100)}%"></i></span><small>${fmtNum(Math.min(O.teamScore(o, d.goal.key), d.goal.need))}/${fmtNum(d.goal.need)} ${esc(d.goal.label)}</small>` : '';
    return `<button class="cf-cell t${d.tier}${open ? ' open' : ' locked'}${on ? ' on' : ''}${pickable ? ' pick' : ''}" ${act} ${act ? '' : 'tabindex="-1"'}>${flagImg(id)}<b>${esc(d.name)}</b>${on ? '<em>Flying</em>' : pickable ? '<em>Choose</em>' : !open && d.tier === 3 ? `<small>${lockIco}#1 finish</small>` : ''}${open ? '' : prog}</button>`;
  };
  const tier = (t: 1 | 2 | 3, title: string, note: string) => `<div class="cf-sect"><div class="sect-h">${title}</div>${note ? `<p class="meta">${note}</p>` : ''}<div class="cf-grid">${O.FLAGS.filter((x) => x.tier === t).map((x) => cell(x.id)).join('')}</div></div>`;
  const picks = o.picks > 0 ? `<div class="cf-picks">${o.picks} prestige pick${o.picks === 1 ? '' : 's'} ready${c.warlord ? ': choose a flag below' : ' for the Warlord'}</div>` : '';
  return `${picks}${lockFlag ? `<p class="ch-lock">${lockIco}${esc(O.lockReason('rename'))}</p>` : ''}
    ${tier(1, 'STANDARD', '')}${tier(2, 'EARNED BY THE TEAM', '')}${tier(3, 'PRESTIGE', `${o.prestige.length}/5 · one per #1 finish in the Battle Of The Abyss`)}`;
}

/** The Warlord's controls (other members see the switches, read-only): titles, locks, name and tag, disbanding. */
export function warlordPage(c: Charter, draft: UiState['covDraft']): string {
  const o = c.order, w = c.warlord;
  const titles = draft?.titles ?? o.titles;
  const titleLock = O.locked(o, 'titles');
  const rows = ([5, 4, 3, 2, 1] as TierLevel[]).map((t) => `<div class="cw-trow"><i class="cw-tn t${t}">${t}</i>
      <input class="txt" data-input="f-ctitle" data-i="${t - 1}" data-k="0" maxlength="${O.TITLE_MAX}" value="${esc(titles[t - 1][0])}" ${w && !titleLock ? '' : 'disabled'} aria-label="Title">
      ${t === 5 ? '<span class="cw-pl"></span>' : `<input class="txt" data-input="f-ctitle" data-i="${t - 1}" data-k="1" maxlength="${O.TITLE_MAX}" value="${esc(titles[t - 1][1])}" ${w && !titleLock ? '' : 'disabled'} aria-label="Plural">`}</div>`).join('');
  const locks = O.LOCKS.map((l) => `<label class="cw-lock${o.locks[l.id] ? ' on' : ''}"><span class="grow">${lockIco}<b>${esc(l.name)}</b></span>
      <input type="checkbox" class="sw" data-act="covlock" data-v="${l.id}" ${o.locks[l.id] ? 'checked' : ''} ${w ? '' : 'disabled'}></label>`).join('');
  const renameLock = O.locked(o, 'rename');
  const name = draft?.name ?? c.name, tag = draft?.tag ?? c.tag;
  const notice = draft?.notice ?? o.notice?.text ?? '';
  const noticeSect = w ? `<div class="cw-sect"><div class="sect-h">ANNOUNCEMENT</div><p class="meta">Pinned under the Covenant header for every member; members who are away get a notification.</p>
      <textarea class="txt cw-notice" data-input="f-cnotice" maxlength="${O.NOTICE_MAX}" rows="3" placeholder="Rally on the Kraken at 20:00 · donate to Hull Plating today" aria-label="Announcement">${esc(notice)}</textarea>
      <div class="row-flex"><button class="btn sm glow" data-act="covnotice">Pin announcement</button>${o.notice ? '<button class="btn sm ghost" data-act="covnoticeclear">Take down</button>' : ''}</div></div>` : '';
  return `${noticeSect}<div class="cw-sect"><div class="sect-h">TIER TITLES</div>${titleLock ? `<p class="ch-lock">${lockIco}${esc(O.lockReason('titles'))}</p>` : ''}
      <div class="cw-titles"><div class="cw-trow head"><i></i><small>One</small><small>Many</small></div>${rows}</div>
      ${w ? `<div class="row-flex"><button class="btn sm glow" data-act="covtitles" ${titleLock ? 'disabled' : ''}>Save titles</button><button class="btn sm ghost" data-act="covtitlesreset" ${titleLock ? 'disabled' : ''}>Defaults</button></div>` : ''}</div>
    <div class="cw-sect"><div class="sect-h">PERMISSIONS</div><p class="meta">The lowest tier that may take each leadership action.</p><div class="cw-perms">${O.PERMS.map((p) => { const cur = O.permTier(o, p.id); return `<div class="cw-perm"><b>${esc(p.name)}</b><div class="cw-pseg">${([2, 3, 4, 5] as TierLevel[]).map((t) => `<button class="${cur === t ? 'on' : ''}" data-act="covperm" data-v="${p.id}" data-p="${t}" aria-pressed="${cur === t}" ${w ? '' : 'disabled'} title="${esc(O.titleOf(o, t, t < 5))}${t < 5 ? ' and up' : ' only'}">${esc(O.titleOf(o, t, t < 5))}${t < 5 ? '+' : ''}</button>`).join('')}</div></div>`; }).join('')}</div></div>
    <div class="cw-sect"><div class="sect-h">WARLORD LOCKS</div><p class="meta">A lock stops everyone, the Warlord included, until it is switched off.</p><div class="cw-locks">${locks}</div></div>
    ${w ? `<div class="cw-sect"><div class="sect-h">NAME & TAG</div>${renameLock ? `<p class="ch-lock">${lockIco}${esc(O.lockReason('rename'))}</p>` : ''}
      <div class="cw-name"><input class="txt grow" data-input="f-cname" maxlength="24" value="${esc(name)}" ${renameLock ? 'disabled' : ''} aria-label="Covenant name"><input class="txt cw-tag" data-input="f-ctag" maxlength="4" value="${esc(tag)}" ${renameLock ? 'disabled' : ''} aria-label="Tag"></div>
      <button class="btn sm glow" data-act="covrename" ${renameLock ? 'disabled' : ''}>Save name</button></div>
    <div class="cw-sect"><div class="sect-h">DISBAND</div>${O.locked(o, 'disband') ? `<p class="ch-lock">${lockIco}${esc(O.lockReason('disband'))}</p>` : ''}
      <button class="btn sm ghost danger-t" data-act="covdisband" ${O.locked(o, 'disband') ? 'disabled' : ''}>Disband the Covenant</button></div>` : ''}`;
}

export function charterScreen(c: Charter, ui: UiState): string {
  const page: CharterPage = ui.covPage === 'flags' || ui.covPage === 'warlord' ? ui.covPage : 'members';
  const body = page === 'flags' ? flagsPage(c) : page === 'warlord' ? warlordPage(c, ui.covDraft) : membersPage(c, ui.covMember);
  return `${charterNav(c, page)}<div class="ch-body">${body}</div>`;
}

const lockIco = '<svg class="lk" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z"/></svg>';
