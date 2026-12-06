/**
 * The Dome Observation Vault on screen: the Habitation Rating and its bonuses, the dark-glass cavern with its
 * illuminated mounting pads in four sectors, the gallery of trophies, coral and monuments, and visits to other
 * commanders' Vaults with the daily Sonar Pulse. Rules in core/systems/pressureVault.ts.
 */
import * as Vt from '../core/systems/pressureVault';
import type { VaultState } from '../core/systems/state';
import { totalPower } from '../core/actions';
import { covMembers } from '../core/covenant';
import { fmtNum } from '../core/format';
import { RESOURCES } from '../data/resources';
import type { GameState } from '../core/state';
import { CRY, esc } from './html';
import { sysHead } from './surgeui';

export interface VaultVisit { id: string; name: string; tag: string; vault: VaultState; rating: number; pinged: boolean }
export interface VaultUi { tab: 'vault' | 'visit'; pad: number | null; view: VaultVisit | null; roster: { id: string; name: string; power: number }[] | null }
export const newVaultUi = (): VaultUi => ({ tab: 'vault', pad: null, view: null, roster: null });

const SHAPE: Record<Vt.VaultKind, string> = {
  trophy: '<path class="vi-b" d="M8 26c0-10 6-18 16-18s16 8 16 18c0 6-4 9-8 10v4H16v-4c-4-1-8-4-8-10z"/><circle class="vi-g" cx="18" cy="24" r="3"/><circle class="vi-g" cx="30" cy="24" r="3"/><path class="vi-l" d="M20 34h8"/>',
  coral: '<path class="vi-l" d="M24 42V24M24 30l-8-8v-8M24 26l8-8V8M16 22l-6-4M32 18l6-6"/><circle class="vi-g" cx="16" cy="12" r="2.6"/><circle class="vi-g" cx="32" cy="7" r="2.6"/><circle class="vi-g" cx="10" cy="17" r="2"/><circle class="vi-g" cx="39" cy="11" r="2"/>',
  monument: '<path class="vi-b" d="M18 42V12l6-6 6 6v30z"/><path class="vi-l" d="M14 42h20M21 16h6M21 24h6M21 32h6"/><circle class="vi-g" cx="24" cy="10" r="2"/>',
};
export const itemIcon = (id: string, cls = 'vi') => { const it = Vt.ITEM_BY_ID[id]; return it ? `<svg class="${cls}" viewBox="0 0 48 48" style="--vc:${it.color}" aria-hidden="true">${SHAPE[it.kind]}</svg>` : ''; };

/** The cavern: four sectors of four pads; a locked sector shows its bore cost. */
function cavern(v: VaultState, opts: { s?: GameState; sel?: number | null; readOnly?: boolean }): string {
  const sectors = [0, 1, 2, 3].map((k) => {
    const open = k < v.sectors;
    const pads = [0, 1, 2, 3].map((j) => {
      const i = k * 4 + j, id = v.pads[i], it = id ? Vt.ITEM_BY_ID[id] : null;
      const attrs = !open || opts.readOnly ? '' : `data-act="vaultpad" data-v="${i}"`;
      return `<button class="vt-pad${it ? ' full' : ''}${opts.sel === i ? ' sel' : ''}" ${attrs} ${!open ? 'disabled' : ''} title="${it ? esc(it.name) : open ? 'Empty pad' : 'Locked'}" style="${it ? `--vc:${it.color}` : ''}">
        ${it ? itemIcon(it.id) : ''}<i class="vt-light" aria-hidden="true"></i></button>`;
    }).join('');
    const next = k === v.sectors && !opts.readOnly && opts.s;
    const lock = open ? '' : next ? `<div class="vt-lock"><b>Sector ${k + 1}</b><button class="btn sm" data-act="vaultexpand" data-v="drills">${Vt.SECTOR_DRILLS[k + 1]} Bore Drills</button><button class="btn sm ghost" data-act="vaultexpand" data-v="alloy">${fmtNum(Vt.SECTOR_ALLOY[k + 1])} Alloy</button></div>` : `<div class="vt-lock"><b>Sector ${k + 1}</b><small>Sealed rock</small></div>`;
    return `<div class="vt-sector${open ? '' : ' locked'}">${pads}${lock}</div>`;
  }).join('');
  return `<div class="vt-cavern"><i class="vt-glass" aria-hidden="true"></i>${sectors}</div>`;
}

function ratingCard(s: GameState): string {
  const v = Vt.vault(s), r = Vt.rating(v), t = Vt.ratingTier(r), next = Vt.RATING_TIERS[t + 1];
  const b = Vt.buffs(s);
  const list = (Object.keys(b) as Vt.VaultBuff[]).filter((k) => b[k]).map((k) => `<span>+${b[k].toFixed(1).replace(/\.0$/, '')}% ${Vt.BUFF_TEXT[k]}</span>`).join('');
  return `<div class="fe-card vt-rating"><div class="row"><b>Habitation Rating</b><span class="vt-r">${fmtNum(r)}</span></div>
    <p class="meta">${esc(Vt.RATING_TIERS[t].name)}${next ? ` · ${fmtNum(next.min - r)} to ${esc(next.name)}` : ' · the highest tier'} · ${v.got} commendation${v.got === 1 ? '' : 's'}</p>
    ${next ? `<div class="bar vt-bar"><div style="width:${Math.min(100, ((r - Vt.RATING_TIERS[t].min) / (next.min - Vt.RATING_TIERS[t].min)) * 100)}%"></div></div>` : ''}
    <div class="vt-buffs">${list || '<span class="meta">Mount a piece to earn its bonus.</span>'}</div></div>`;
}

function costText(it: Vt.VaultItem): string {
  const c = it.cost!;
  return [c.res ? Object.entries(c.res).map(([k, n]) => `${fmtNum(n ?? 0)} ${RESOURCES[k as keyof typeof RESOURCES].short}`).join(' · ') : '', c.crystals ? `${CRY}${c.crystals}` : '', c.drills ? `${c.drills} Bore Drills` : ''].filter(Boolean).join(' · ');
}
function gallery(s: GameState, vu: VaultUi): string {
  const v = Vt.vault(s), on = new Set(Vt.placed(v));
  const card = (it: Vt.VaultItem) => {
    const avail = Vt.available(s, it.id), mounted = on.has(it.id);
    const act = avail && vu.pad !== null ? `<button class="btn sm glow" data-act="vaultplace" data-v="${vu.pad}|${it.id}">${mounted ? 'Move here' : 'Mount'}</button>`
      : avail ? (mounted ? '<span class="vt-on">Mounted</span>' : '<span class="meta">Tap a pad first</span>')
      : it.cost ? `<button class="btn sm" data-act="vaultbuy" data-v="${it.id}">${costText(it)}</button>` : '';
    return `<div class="vt-item${avail ? '' : ' locked'}${mounted ? ' on' : ''}" style="--vc:${it.color}">${itemIcon(it.id)}
      <div class="grow"><b>${esc(it.name)}</b><small>+${it.pct}% ${Vt.BUFF_TEXT[it.buff]} · ${it.rating} rating</small>
      ${!avail && it.needText ? `<small class="vt-need">${esc(it.needText)}</small>` : ''}</div>${act}</div>`;
  };
  const group = (k: Vt.VaultKind, title: string) => `<h3 class="fe-h">${title}</h3><div class="vt-items">${Vt.VAULT_ITEMS.filter((i) => i.kind === k).map(card).join('')}</div>`;
  return group('trophy', 'Milestone trophies') + group('coral', 'Bioluminescent coral') + group('monument', 'Monuments');
}

function visitTab(s: GameState, vu: VaultUi, online: boolean): string {
  if (vu.view) {
    const v = vu.view;
    return `<div class="fe-card"><div class="row"><b>${v.tag ? `[${esc(v.tag)}] ` : ''}${esc(v.name)}</b><span class="vt-r">${fmtNum(v.rating)}</span></div>
      <p class="meta">${esc(Vt.RATING_TIERS[Vt.ratingTier(v.rating)].name)} · ${v.vault.got} commendations</p>
      <div class="vt-acts"><button class="btn sm ghost" data-act="vaultback">« Back</button>${v.pinged ? '<span class="meta">Sonar Pulse sent today</span>' : `<button class="btn sm glow" data-act="vaultpulse" data-v="${esc(v.id)}" ${Vt.pulsesLeft(s) > 0 ? '' : 'disabled'}>Send Sonar Pulse</button>`}</div></div>
      ${cavern(v.vault, { readOnly: true })}
      <div class="vt-items">${Vt.placed(v.vault).map((id) => `<div class="vt-item on" style="--vc:${Vt.ITEM_BY_ID[id].color}">${itemIcon(id)}<div class="grow"><b>${esc(Vt.ITEM_BY_ID[id].name)}</b><small>${esc(Vt.ITEM_BY_ID[id].text)}</small></div></div>`).join('')}</div>`;
  }
  const list = online ? vu.roster : covMembers(s, totalPower(s)).map((m) => ({ id: m.id, name: m.name, power: m.power }));
  const rows = (list ?? []).map((m) => `<div class="sg-mate"><span class="grow"><b>${esc(m.name)}</b><small>${fmtNum(m.power)} power</small></span><button class="btn sm" data-act="vaultvisit" data-v="${esc(m.id)}|${esc(m.name)}">View Vault</button></div>`).join('');
  const got = Vt.vault(s).log.slice(0, 6).map((l) => `<p class="meta">${esc(l.from)} sent a Sonar Pulse</p>`).join('');
  return `<div class="fe-card"><div class="row"><b>Sonar Pulse</b><span class="meta">${Vt.pulsesLeft(s)} of ${Vt.PULSES_PER_DAY} left today</span></div>
    <p class="meta">Commend a Vault you admire: you both receive ${Object.entries(Vt.PULSE_GIFT).map(([k, n]) => `${fmtNum(n ?? 0)} ${RESOURCES[k as keyof typeof RESOURCES].short}`).join(' and ')}.</p>${got}</div>
    <div class="sg-mates">${rows || (online ? '<p class="meta">Join a Covenant, or open a commander from the Raids list, to visit their Vault.</p>' : '<p class="meta">Join a Covenant to visit your teammates’ Vaults.</p>')}</div>`;
}

export function vaultScreen(s: GameState, vu: VaultUi, online: boolean): string {
  const tabs = ([['vault', 'My Vault'], ['visit', 'Visit Vaults']] as const).map(([k, n]) => `<button class="xt${vu.tab === k ? ' on' : ''}" data-act="vaulttab" data-v="${k}">${n}</button>`).join('');
  const sel = vu.pad, v = Vt.vault(s), selItem = sel !== null && v.pads[sel] ? Vt.ITEM_BY_ID[v.pads[sel]!] : null;
  const body = vu.tab === 'visit' ? visitTab(s, vu, online)
    : `${ratingCard(s)}${cavern(v, { s, sel })}
      ${sel !== null ? `<div class="fe-card vt-selbar"><div class="row"><b>Pad ${sel + 1}${selItem ? ` · ${esc(selItem.name)}` : ' · empty'}</b>${selItem ? `<button class="btn sm ghost" data-act="vaultplace" data-v="${sel}|">Take down</button>` : ''}</div><p class="meta">Pick a piece below to mount it here.</p></div>` : '<p class="meta vt-hint">Tap an illuminated pad, then a piece to mount.</p>'}
      ${gallery(s, vu)}`;
  return `<section class="ex-screen vt-screen">${sysHead('Observation Vault', 'The glass cavern off your Dome')}<nav class="xt-row">${tabs}</nav><div class="ex-body sy-body">${body}</div></section>`;
}
