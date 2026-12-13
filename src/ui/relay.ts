/**
 * The Sonar Relay (hero recruitment terminal): spend Standard or Deep-Pulse Relay Beacons on scans for BioTags,
 * Combat Manuals, Rig Plating, Blank BioTags or a rare direct recruit. Also the scan results, the published odds,
 * and the Find BioTags sheet. Rules in core/heroes.ts (relayScan) and data/heroes.ts (SCAN_TABLE).
 */
import { fmtTime } from '../core/format';
import { freeScanAt, freeScanReady } from '../core/heroes';
import { BEACON_NAME, HERO_BY_ID, PITY, RARITY_NAME, SCAN_TABLE, UNLOCK_TAGS, type KeyType, type ScanEntry } from '../data/heroes';
import { MATERIALS } from '../data/materials';
import { blankName, heroTagName, isRecruited, type ScanResult } from '../core/heroes';
import * as P from '../core/progress';
import { fmtNum } from '../core/format';
import type { GameState } from '../core/state';
import { RARITY_COLOR, heroPortrait } from './art';
import { consIcon, esc, matIcon } from './html';
import { tutClass } from './common';
import type { UiState } from './types';

const entryLabel = (e: ScanEntry) => {
  const n = e.min === e.max ? `${e.min}` : `${e.min}-${e.max}`;
  switch (e.kind) {
    case 'tags': return `${n} ${RARITY_NAME[e.rarity!]} hero BioTags`;
    case 'manuals': return `${n} Combat Manuals`;
    case 'plating': return `${n} ${MATERIALS.rigPlating.name}`;
    case 'blank': return `${n} ${blankName(e.rarity!)}${e.max > 1 ? 's' : ''}`;
    case 'hero': return `Direct recruit: a ${RARITY_NAME[e.rarity!]} hero`;
  }
};
export function oddsTable(key: KeyType): string {
  return `<table class="board relay-odds">${SCAN_TABLE[key].map((e) => `<tr><td>${esc(entryLabel(e))}</td><td>${e.pct}%</td></tr>`).join('')}</table>
    <p class="meta">${key === 'silver' ? `Veteran BioTags guaranteed at least every ${PITY.silverEpic} scans.` : `An Apex hero is recruited directly by scan ${PITY.goldMythic} at the latest.`} Heroes within a grade are equally likely. A direct recruit of a hero you already command becomes their full recruit cost in BioTags.</p>`;
}

const BEACON_ICON = (key: KeyType) => `<svg class="relay-ico ${key}" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="30" r="5"/><path d="M14 20a14 14 0 0 1 20 0M9 14a21 21 0 0 1 30 0"/>${key === 'gold' ? '<path d="M4 8a28 28 0 0 1 40 0"/>' : ''}<path d="M24 35v9"/></svg>`;

/** The timed free Signal: a glowing FREE button when ready, else the live countdown to the next one. */
function freeRow(s: GameState, key: KeyType): string {
  const name = key === 'silver' ? 'Standard Signal' : 'Elite Signal', every = key === 'silver' ? '8h' : '48h';
  if (freeScanReady(s, key)) return `<button class="btn glow big rl-free" data-act="recruitfree" data-v="${key}"><i class="rl-bang">!</i>FREE ${name}</button>`;
  const at = freeScanAt(s, key);
  return `<div class="rl-free wait"><small>Free ${name} · every ${every}</small><b data-until="${at}">${fmtTime((at - s.now) / 1000)}</b></div>`;
}
export function relayModal(s: GameState, ui: UiState): string {
  const card = (key: KeyType) => {
    const have = key === 'silver' ? s.silverKeys : s.goldKeys, p = key === 'silver' ? s.pity.silverEpic : s.pity.goldMythic, cap = key === 'silver' ? PITY.silverEpic : PITY.goldMythic;
    return `<div class="card relay-card ${key}">${BEACON_ICON(key)}<h3>${BEACON_NAME[key]}<span class="relay-have">${have}</span></h3>
      <p class="meta">${key === 'silver' ? 'Mostly Standard BioTags, manuals and plating; a sliver of Apex.' : 'Veteran and Apex BioTags, Blank BioTags and the best chance of a direct recruit.'}</p>
      <div class="relay-pity"><i style="width:${Math.min(100, (p / cap) * 100)}%"></i><small>${key === 'silver' ? 'Veteran guarantee' : 'Apex recruit guarantee'} · ${p}/${cap}</small></div>
      ${freeRow(s, key)}
      <div class="row-flex mt"><button class="btn big${key === 'gold' ? ' glow' : ''}${key === 'silver' ? tutClass(ui, s, 'recruit-silver') : ''}" data-act="recruit" data-v="${key}" data-n="1" ${have ? '' : 'disabled'}>Scan ×1</button>
        <button class="btn big${key === 'gold' ? ' glow' : ''}" data-act="recruit" data-v="${key}" data-n="10" ${have >= 10 ? '' : 'disabled'}>Scan ×10</button>
        ${key === 'silver' && P.beaconFreeReady(s) ? '<button class="btn glow big" data-act="beaconfree">Free daily Beacon</button>' : ''}
        ${key === 'gold' ? '<button class="btn ghost big" data-act="gotostore" data-v="heroes">Get Beacons</button>' : ''}</div>
      ${key === 'gold' ? `<div class="relay-free"><b>Free route to an Apex hero</b><p>Scan ${cap} is a guaranteed Apex recruit: <b>${Math.max(0, cap - p)}</b> to go. Free Deep-Pulse Beacons come from the last Directive chest each day, login Day 7, Chapter Chests and events: about three weeks of play.</p>
        <button class="btn sm ghost" data-act="relayfree">Today's Directives ➜</button></div>` : ''}
      <details class="relay-details"><summary>Published odds</summary>${oddsTable(key)}</details></div>`;
  };
  return `<div class="beacon relay"><h2>📡 Sonar Relay</h2><p class="sub">Ping the trench with Relay Beacons to pick up BioTags. Collect a hero's BioTags to recruit them in the Roster.</p>
    <div class="recruit-row">${card('silver')}${card('gold')}</div></div>`;
}

/** The scan results pop-up: one tile per scan. */
/** How long the full reveal runs (ms): the sweep, then one card every 85 ms; a big pull holds a moment longer. */
export const REVEAL_SWEEP_MS = 750;
export const revealLength = (results: ScanResult[]) => REVEAL_SWEEP_MS + results.length * 85 + (bigPull(results) ? 700 : 250);
const RANK: Record<string, number> = { rare: 1, epic: 2, mythic: 3 };
/** The best thing in a scan, for the blip's colour and the size of the moment: a direct recruit, then Apex, Veteran, Standard. */
export function bestOf(results: ScanResult[]): 'recruit' | 'mythic' | 'epic' | 'rare' {
  if (results.some((r) => r.kind === 'hero' && !r.converted)) return 'recruit';
  const top = Math.max(0, ...results.filter((r) => r.heroId || r.kind === 'blank').map((r) => RANK[r.rarity ?? 'rare'] ?? 1));
  return top >= 3 ? 'mythic' : top === 2 ? 'epic' : 'rare';
}
/** The hero to show first in the roster after a scan: a fresh recruit, else the rarest hero whose BioTags came up. */
export function newestHero(results: ScanResult[]): string | null {
  const heroes = results.filter((r) => (r.kind === 'hero' || r.kind === 'tags') && r.heroId);
  const pick = heroes.find((r) => r.kind === 'hero' && !r.converted) ?? [...heroes].sort((a, b) => (RANK[b.rarity ?? 'rare'] ?? 1) - (RANK[a.rarity ?? 'rare'] ?? 1))[0];
  return pick?.heroId ?? null;
}
export const bigPull = (results: ScanResult[]) => { const b = bestOf(results); return b === 'recruit' || b === 'mythic'; };

export function scanResultsModal(s: GameState, key: KeyType, results: ScanResult[], at = 0): string {
  const tile = (r: ScanResult) => {
    const col = r.rarity ? RARITY_COLOR[r.rarity] : '#4f8dff';
    if ((r.kind === 'tags' || r.kind === 'hero') && r.heroId) {
      const h = HERO_BY_ID[r.heroId], st = s.heroes[r.heroId], need = UNLOCK_TAGS[h.rarity];
      const line = r.kind === 'hero' && !r.converted ? '<b class="rr-new">RECRUITED!</b>' : `+${r.amount} ${esc(heroTagName(r.heroId))}${r.amount === 1 ? '' : 's'}`;
      const prog = isRecruited(st) ? `<small>${fmtNum(st!.signatures)} BioTags banked</small>` : `<small>${fmtNum(st?.signatures ?? 0)} / ${need} to recruit</small>`;
      return `<div class="rr rar-${h.rarity}${r.kind === 'hero' ? ' contact' : ''}" style="--rc:${col}">${heroPortrait(h.id, 'rr-img')}<b>${esc(h.name.split(' ').slice(-1)[0])}</b><span>${RARITY_NAME[h.rarity].toUpperCase()}${r.pity ? ' · GUARANTEE' : ''}</span><span class="meta">${line}</span>${prog}</div>`;
    }
    const text = r.kind === 'manuals' ? `${r.amount} Combat Manuals` : r.kind === 'plating' ? `${r.amount} ${MATERIALS.rigPlating.name}` : `${r.amount} ${blankName(r.rarity!)}${r.amount === 1 ? '' : 's'}`;
    const ico = r.kind === 'manuals' ? consIcon('combat_manual', 'rr-art') : r.kind === 'plating' ? matIcon(MATERIALS.rigPlating.art, 'rr-art') : '<i class="bt-chip" aria-hidden="true"></i>';
    return `<div class="rr item${r.rarity ? ` rar-${r.rarity}` : ''}" style="--rc:${col}"><span class="rr-ico">${ico}</span><span class="meta">${text}</span></div>`;
  };
  const left = key === 'silver' ? s.silverKeys : s.goldKeys;
  // The reveal plays once: a re-render after it (or after a skip) shows the results at rest.
  const playing = at > 0 && performance.now() - at < revealLength(results);
  const best = bestOf(results);
  const cards = results.map((r, i) => tile(r).replace('style="--rc:', `style="--d:${i};--rc:`)).join('');
  return `<div class="rv rv-${best}${playing ? ' playing' : ''}"${playing ? ' data-act="rvskip" role="button" aria-label="Tap to skip"' : ''}>
    ${playing ? `<div class="rv-sonar" aria-hidden="true"><i></i><i></i><i></i><b class="rv-blip"></b></div><small class="rv-skip">Tap to skip</small>` : ''}
    <h2>${best === 'recruit' ? 'New hero!' : 'Relay contacts'}</h2><div class="recruit-results">${cards}</div>
    <div class="row-flex mt rv-acts">${left ? `<button class="btn" data-act="recruit" data-v="${key}" data-n="1">Scan again · ${left} left</button>` : ''}<button class="btn ghost" data-act="openroster" data-v="${esc(newestHero(results) ?? '')}">Open the Roster</button></div></div>`;
}

/** Where a hero's BioTags come from, with a button to each. */
export function findTagsModal(s: GameState, heroId: string): string {
  const h = HERO_BY_ID[heroId];
  if (!h) return '';
  const st = s.heroes[heroId], need = UNLOCK_TAGS[h.rarity];
  const src = (go: string, title: string, text: string) => `<button class="ft-src" data-act="findgo" data-v="${go}"><b>${title}</b><small>${text}</small><span aria-hidden="true">›</span></button>`;
  return `<h2>Find ${esc(heroTagName(heroId))}s</h2>
    <p class="sub">${isRecruited(st) ? `Promote ${esc(h.name)} with more BioTags.` : `${fmtNum(st?.signatures ?? 0)} of ${need} to recruit this ${RARITY_NAME[h.rarity]} hero.`}</p>
    <div class="ft-list">
      ${src('sublevel', 'Sub-Level Push milestones', 'Boss and guardian stages, Depth Milestones and Depths chests drop 1-3 BioTags.')}
      ${src('hunt', 'Sea Monster hunts', 'Every hunt and Kraken rally brings back BioTags of a random hero.')}
      ${src('relay', 'Sonar Relay', `Scan with Relay Beacons. ${s.silverKeys + s.goldKeys} Beacon${s.silverKeys + s.goldKeys === 1 ? '' : 's'} ready.`)}
    </div>
    <p class="meta mt">${blankName(h.rarity)}s turn into ${esc(heroTagName(heroId))}s one for one: you hold ${s.blankTags[h.rarity]}.</p>`;
}
