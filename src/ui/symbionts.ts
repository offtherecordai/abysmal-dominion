/**
 * Symbionts & Recon Probes on screen: the linked companion and its Field Pulse, then every companion with its art,
 * level, mutation tier, live effect, and the bond / feed / mutate / link controls. Rules in core/systems/benthicProbes.ts.
 */
import * as Pb from '../core/systems/benthicProbes';
import { SYMBIONT_IDS, type SymbiontId } from '../core/systems/state';
import { MATERIALS, materialName } from '../data/materials';
import { fmtNum, fmtTime } from '../core/format';
import type { GameState } from '../core/state';
import { esc, matIcon } from './html';
import { sysHead } from './surgeui';

const RARITY: Record<string, string> = { rare: '#4f8dff', epic: '#9b6bff', mythic: '#5eead4' };
/** Vector companions: bioluminescent line art in each one's colour. */
export const SYMBIONT_ART: Record<SymbiontId, string> = {
  eel: `<svg viewBox="0 0 120 80" aria-hidden="true"><path class="sy-body" d="M8 52c14-22 30 8 46-10s28-26 44-14c8 6 10 14 6 18-6 6-14-4-22 2-12 9-20 26-40 22C28 67 18 60 8 52z"/>
    <path class="sy-glow" d="M30 50l6-8 4 6 6-9 4 7 7-10"/><circle class="sy-eye" cx="99" cy="33" r="2.6"/><path class="sy-fin" d="M60 34c4-8 12-12 18-12"/></svg>`,
  nautilus: `<svg viewBox="0 0 120 80" aria-hidden="true"><path class="sy-body" d="M70 14a26 26 0 1 1-30 40c-6-9 0-22 12-22 9 0 14 8 10 15-3 5-10 4-11-1"/>
    <path class="sy-fin" d="M40 54c-10 2-20 8-26 16M44 58c-8 6-12 12-14 18M36 50c-12-2-22 0-30 4"/><circle class="sy-glow" cx="88" cy="40" r="4"/><path class="sy-ring" d="M80 26l14-10M96 40h16M80 54l14 10"/></svg>`,
  mantis: `<svg viewBox="0 0 120 80" aria-hidden="true"><path class="sy-body" d="M30 50l20-14h26l14 10-10 12H42z"/><path class="sy-fin" d="M50 36l-6-18 14 8M76 36l10-16 4 14"/>
    <path class="sy-glow" d="M90 46l18-14-4 18zM30 50L10 38l6 18z"/><circle class="sy-eye" cx="62" cy="44" r="3"/><path class="sy-ring" d="M44 58l-6 12M70 58l4 12M58 58v12"/></svg>`,
  larva: `<svg viewBox="0 0 120 80" aria-hidden="true"><path class="sy-body" d="M18 46c0-14 16-22 34-20 12 1 18 8 30 6s20-8 26 0-2 20-14 22c-16 3-22-6-36-4S18 62 18 46z"/>
    <circle class="sy-glow" cx="40" cy="44" r="3"/><circle class="sy-glow" cx="56" cy="40" r="2.4"/><circle class="sy-glow" cx="72" cy="42" r="2.8"/><circle class="sy-glow" cx="88" cy="38" r="2.2"/>
    <path class="sy-ring" d="M30 30c-4-8 0-14 6-18M50 26c0-8 6-12 12-14M74 28c4-6 10-8 16-8"/><circle class="sy-eye" cx="102" cy="40" r="2.4"/></svg>`,
};

function effectLine(s: GameState, id: SymbiontId): string {
  const st = Pb.owned(s, id); const k = st ? Pb.scale(st) : 1, p = (n: number) => `${(n * k).toFixed(1).replace(/\.0$/, '')}%`;
  if (id === 'eel') return `Stuns enemy Divers 2 s every 10 s · Spearheads +${p(10)} attack speed`;
  if (id === 'nautilus') return `Scans reach +${p(20)} · Field Pulse: +${p(15)} harvesting yield`;
  if (id === 'mantis') return `Goliaths and Striker escorts +${p(12)} armor-penetration`;
  return `Restores ${p(8)} hull to all allies every 12 s · Hullguards +${p(15)} hull`;
}

function card(s: GameState, id: SymbiontId): string {
  const d = Pb.SYMBIONTS[id], st = Pb.owned(s, id), p = Pb.probes(s), linked = p.linked === id;
  const col = RARITY[d.rarity];
  if (!st) {
    const can = (s.materials.probeCatalysts ?? 0) >= d.unlock.catalysts && (s.materials.helixSamples ?? 0) >= d.unlock.helix;
    return `<div class="sy-card locked" style="--sc:${col}"><span class="sy-art">${SYMBIONT_ART[id]}</span><div class="grow"><b>${esc(d.name)}</b><small>${d.kind} · ${d.rarity.toUpperCase()}</small>
      <p class="meta">${esc(d.text)}</p><button class="btn sm${can ? ' glow' : ''}" data-act="symbond" data-v="${id}" ${can ? '' : 'disabled'}>Bond · ${d.unlock.catalysts} Catalysts${d.unlock.helix ? ` + ${d.unlock.helix} Helix` : ''}</button></div></div>`;
  }
  const cap = Math.min(Pb.MAX_LV, Pb.tierNeedsLv(st.tier) + 6), canMut = st.tier < Pb.MAX_TIER && st.lv >= Pb.tierNeedsLv(st.tier);
  const pips = Array.from({ length: Pb.MAX_TIER }, (_, i) => `<i class="${i < st.tier ? 'on' : ''}"></i>`).join('');
  return `<div class="sy-card${linked ? ' linked' : ''}" style="--sc:${col}"><span class="sy-art">${SYMBIONT_ART[id]}</span>
    <div class="grow"><div class="row"><b>${esc(d.name)}</b>${linked ? `<em class="sy-tag">Linked · ${p.link === 'march' ? 'March' : 'Squad'}</em>` : ''}</div>
      <small>${d.kind} · Lv ${st.lv}/${cap} · Mutation <span class="sy-pips">${pips}</span></small>
      <p class="sy-eff">${effectLine(s, id)}</p>
      <div class="sy-acts">
        <button class="btn sm" data-act="symfeed" data-v="${id}|1" ${st.lv >= cap ? 'disabled' : ''}>Feed · ${Pb.feedCost(st.lv)}</button>
        <button class="btn sm ghost" data-act="symfeed" data-v="${id}|5" ${st.lv >= cap ? 'disabled' : ''}>×5</button>
        ${st.tier < Pb.MAX_TIER ? `<button class="btn sm${canMut ? ' glow' : ' ghost'}" data-act="symmutate" data-v="${id}" ${canMut ? '' : 'disabled'} title="${canMut ? '' : `Reach level ${Pb.tierNeedsLv(st.tier)}`}">Mutate · ${Pb.TIER_COST[st.tier]} Helix</button>` : '<span class="meta">Fully mutated</span>'}
        ${linked ? '' : `<button class="btn sm ghost" data-act="symlink" data-v="${id}">Link</button>`}
      </div></div></div>`;
}

export function symbiontScreen(s: GameState): string {
  const p = Pb.probes(s), on = Pb.pulseOn(s), ready = Pb.pulseReadyAt(s);
  const mats = (['nutrientSlurry', 'helixSamples', 'probeCatalysts'] as const).map((m) => `<span class="sy-mat" title="${esc(MATERIALS[m].name)}">${matIcon(MATERIALS[m].art)}<b>${fmtNum(s.materials[m] ?? 0)}</b> <small>${esc(materialName(m, s.materials[m] ?? 0))}</small></span>`).join('');
  const lk = p.linked ? Pb.SYMBIONTS[p.linked] : null;
  const pulse = !lk ? '<p class="meta">Link a companion to use the Field Pulse.</p>'
    : on ? `<p class="sy-pulse on">Field Pulse active · <b data-until="${p.pulseAt + Pb.PULSE_MS}">${fmtTime((p.pulseAt + Pb.PULSE_MS - s.now) / 1000)}</b> left (+50% effect)</p>`
    : s.now < ready ? `<p class="meta">Field Pulse recharging · <span data-until="${ready}">${fmtTime((ready - s.now) / 1000)}</span></p>`
    : '<button class="btn glow" data-act="sympulse">Tactical Field Pulse · 2 h</button>';
  return `<section class="ex-screen sy-screen">${sysHead('Symbionts &amp; Probes', 'Companions that dive with your squad')}
    <div class="ex-body sy-body">
      <div class="sy-mats">${mats}</div>
      <div class="fe-card"><div class="row"><b>${lk ? esc(lk.name) : 'No companion linked'}</b></div>
        <div class="sy-to"><span class="meta">Deploy with</span>
          <button class="btn sm${p.link === 'squad' ? ' glow' : ' ghost'}" data-act="symto" data-v="squad">5-hero squad</button>
          <button class="btn sm${p.link === 'march' ? ' glow' : ' ghost'}" data-act="symto" data-v="march">Primary march</button></div>
        <p class="meta">${p.link === 'squad' ? 'It fights beside your heroes in Sub-Level, Crucible, Trial and Freighter battles.' : 'Its bonus rides with the crews of every fleet you send.'}</p>
        ${pulse}</div>
      ${SYMBIONT_IDS.map((id) => card(s, id)).join('')}
      <p class="meta fe-foot">Nutrient Slurry and Helix Samples come from Sea Monster hunts, Kraken rallies and the Benthic Surge.</p>
    </div></section>`;
}
