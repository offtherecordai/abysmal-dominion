/**
 * HEROES tab: a roster grid of all 20 commanders with rarity tier frames, and a detailed hero view with
 * Combat Manual levelling, signature star-ups, the three fleet / Sortie Skills and the four gear slots.
 * The gear modal forges, enhances, masters, unequips and equips pieces from the Armory.
 */
import { GEAR_DEFS, GEAR_MAX_LEVEL, GEAR_MAX_STARS, GEAR_SLOTS, GEAR_STAT_KEYS, GEAR_STAT_LABEL, GEAR_TIERS, HEROES, HERO_BY_ID, MANUAL_XP, MASTERY_PCT_PER_STAR,
  MAX_SKILL_LEVEL, MAX_STARS, SKILL_KIND_TEXT, SKILL_MANUAL_COST, SKILL_SLOT_NAME, gearTier, heroXpNeed, type GearSlot, type GearStatKey } from '../data/heroes';
import { TROOPS } from '../data/troops';
import { RESOURCE_IDS, type ResourceBag } from '../data/resources';
import { ARMORY_MAX, GEAR_FORGE_COST, gearEnhanceCost, gearStarCost, gearStats, heroLevelCap, heroPower, heroStats, isRecruited, manualsToCap, manualsToNext, skillPct, starUpCost } from '../core/heroes';
import * as A from '../core/actions';
import * as P from '../core/progress';
import { fmtNum } from '../core/format';
import type { GameState } from '../core/state';
import { CLASS_COLOR, RARITY_COLOR, classIcon, gearArt, heroPortrait, heroShort } from './art';
import { costHtml, esc } from './html';

type HeroSave = NonNullable<GameState['heroes'][string]>;
const dot = (n: number) => (n > 0 ? `<i class="dot">${n > 9 ? '9+' : n}</i>` : '');
export const beaconReady = (s: GameState) => P.beaconFreeReady(s) || s.silverKeys > 0 || s.goldKeys > 0;
const RARITY_NAME = { rare: 'Rare', epic: 'Epic', mythic: 'Mythic' } as const;
const pct = (v: number) => `+${v.toFixed(1)}%`;
const starRow = (n: number, max = MAX_STARS) => `<span class="h-stars" aria-label="${n} of ${max} stars">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
const gearStarsHtml = (n: number) => `<span class="g-stars" aria-label="${n} of ${GEAR_MAX_STARS} mastery stars">${Array.from({ length: GEAR_MAX_STARS }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;

/** A hero can act on something right now: star-up, a level, or a skill. */
function heroAction(s: GameState, st: HeroSave | undefined): boolean {
  if (!st || !isRecruited(st)) return !!st && st.signatures + s.universalSignatures >= 10;
  const sc = starUpCost(st);
  return (sc != null && st.signatures + s.universalSignatures >= sc) || (st.level < heroLevelCap(st) && s.combatManuals >= manualsToNext(st));
}

function rosterCard(s: GameState, id: string, tut: string): string {
  const h = HERO_BY_ID[id], st = s.heroes[id], rec = isRecruited(st);
  const signatures = (st?.signatures ?? 0);
  return `<button class="hr-card rar-${h.rarity}${rec ? '' : ' locked'}${tut}" style="--rc:${RARITY_COLOR[h.rarity]}" data-act="selhero" data-v="${id}" title="${esc(h.name)}">
    <span class="hr-frame">${heroPortrait(id, 'hr-img')}<span class="hr-cls">${classIcon(h.specialty)}</span>${rec ? `<span class="hr-lv">Lv ${st!.level}</span>` : '<span class="hr-lock">🔒</span>'}</span>
    <span class="hr-name">${esc(heroShort(id))}</span>
    ${rec ? starRow(st!.stars) : `<span class="hr-signatures"><i style="width:${Math.min(100, signatures * 10)}%"></i><small>${signatures}/10</small></span>`}
    ${heroAction(s, st) ? dot(1) : ''}</button>`;
}

/** Roster grid: recruited heroes first (strongest first), then the locked ones by rarity. */
function rosterGrid(s: GameState, tutTarget: boolean): string {
  const rank = { mythic: 0, epic: 1, rare: 2 };
  const ids = HEROES.map((h) => h.id).sort((a, b) => {
    const ra = isRecruited(s.heroes[a]), rb = isRecruited(s.heroes[b]);
    if (ra !== rb) return ra ? -1 : 1;
    if (ra) return heroPower(s.heroes[b]!) - heroPower(s.heroes[a]!);
    return rank[HERO_BY_ID[a].rarity] - rank[HERO_BY_ID[b].rarity];
  });
  const owned = ids.filter((id) => isRecruited(s.heroes[id])).length;
  return `<section class="hr-screen">
    <header class="hr-head"><button class="hs2-back" data-act="tab" data-v="base" aria-label="Back">«</button>
      <div class="grow"><h2>Heroes</h2><p class="sub">${owned}/${HEROES.length} commanders · tap one to train, skill and gear up</p></div>
      <button class="hs2-beacon${tutTarget ? ' tut-target' : ''}" data-act="beacon" title="Sonar Beacon: recruit heroes"><span aria-hidden="true">📡</span><b>Beacon</b>${beaconReady(s) ? dot(1) : ''}</button></header>
    <div class="hr-wallet"><span title="Combat Manuals: hero XP">📘 <b>${fmtNum(s.combatManuals)}</b> Manuals</span><span title="Skill Manuals">📗 <b>${fmtNum(s.skillManuals)}</b> Skill</span><span title="Bio-Signatures usable on anyone">◆ <b>${fmtNum(s.universalSignatures)}</b> Bio-Signatures</span><span title="Essence Stones: gear Mastery">✦ <b>${fmtNum(s.relicEssence)}</b> Essence</span></div>
    <div class="hr-grid" data-keep="heroes">${ids.map((id) => rosterCard(s, id, '')).join('')}</div></section>`;
}

/** One of the four tier-framed gear boxes. */
function gearBox(heroId: string, st: HeroSave, slot: GearSlot, canAct: boolean) {
  const g = st.gear[slot], d = GEAR_DEFS[slot];
  const tier = g ? gearTier(g.level) : 0, glow = g ? Math.floor(g.level / 10) : 0;
  return `<button class="gbox t${tier}${g ? '' : ' empty'}" style="--glow:${(glow / 10).toFixed(1)}" data-act="gearopen" data-v="${heroId}" data-slot="${slot}" title="${esc(d.name)}${g ? ` · ${GEAR_TIERS[tier - 1].name} +${g.level}` : ' · empty'}">
    <span class="gbox-svg">${gearArt(slot)}</span>${g ? `<span class="gbox-lv">+${g.level}</span>` : '<span class="gbox-plus">＋</span>'}
    <span class="gbox-name">${d.label}</span>${g ? gearStarsHtml(g.stars) : '<span class="gbox-tier">Forge</span>'}${canAct ? '<i class="pip" aria-hidden="true"></i>' : ''}</button>`;
}

function heroDetail(s: GameState, id: string): string {
  const h = HERO_BY_ID[id] ?? HEROES[0], st = s.heroes[h.id], rec = isRecruited(st);
  const nameParts = /^(.*?)\s*"([^"]+)"\s*(.*)$/.exec(h.name);
  const nameHtml = nameParts ? `${esc(nameParts[1])} <em>“${esc(nameParts[2])}”</em> ${esc(nameParts[3])}` : esc(h.name);
  const idx = HEROES.findIndex((x) => x.id === h.id);
  const prev = HEROES[(idx + HEROES.length - 1) % HEROES.length].id, next = HEROES[(idx + 1) % HEROES.length].id;
  const head = `<header class="hd-head"><button class="hs2-back" data-act="herogrid" aria-label="Back to the roster">«</button>
    <div class="grow"><span class="hd-rar">${RARITY_NAME[h.rarity]} · ${esc(TROOPS[h.specialty].short)} commander</span><h2 class="hd-name">${nameHtml}</h2></div>
    <button class="hd-nav" data-act="selhero" data-v="${prev}" aria-label="Previous hero">‹</button><button class="hd-nav" data-act="selhero" data-v="${next}" aria-label="Next hero">›</button></header>`;
  const portrait = `<div class="hd-portrait rar-${h.rarity}" style="--rc:${RARITY_COLOR[h.rarity]}">${heroPortrait(h.id, 'hd-img')}<span class="hd-cls" style="--sc:${CLASS_COLOR[h.specialty]}">${classIcon(h.specialty)}</span>${rec ? starRow(st!.stars) : ''}</div>`;
  const skills = h.skills.map((sk, i) => {
    const lv = rec ? st!.skills[i] ?? 1 : 1, max = lv >= MAX_SKILL_LEVEL, cost = SKILL_MANUAL_COST[lv];
    const capped = rec && lv > st!.stars;
    const ok = rec && !max && !capped && s.skillManuals >= cost;
    const val = rec ? skillPct(st!, i as 0 | 1 | 2) : sk.pctPerLevel;
    const kind = i === 0 ? 'act' : i === 1 ? 'pas' : 'exp';
    return `<div class="hd-skill k-${kind}"><span class="hd-sk-ico" aria-hidden="true">${i === 0 ? '✹' : i === 1 ? '⛨' : '⟴'}</span>
      <div class="grow"><small>${SKILL_SLOT_NAME[i]}</small><b>${esc(sk.name)}</b><span>+${val}% ${esc(SKILL_KIND_TEXT[sk.kind])}${i === 1 && sk.kind !== 'burst' ? ` (${esc(TROOPS[h.specialty].short)})` : ''}</span></div>
      <span class="hd-sk-lv">Lv ${lv}/${MAX_SKILL_LEVEL}</span>
      ${rec ? `<button class="btn sm" data-act="skillup" data-v="${h.id}" data-i="${i}" ${ok ? '' : 'disabled'} title="${max ? 'Max level' : capped ? `Needs ${lv}★ to raise further` : `${cost} Skill Manuals`}">${max ? 'MAX' : capped ? `${lv}★` : `📗${cost}`}</button>` : ''}</div>`;
  }).join('');

  if (!rec) {
    const have = (st?.signatures ?? 0) + s.universalSignatures;
    return `<section class="hd-screen is-locked">${head}<div class="hd-body" data-keep="herodetail">
      <div class="hd-top">${portrait}<div class="hd-side"><div class="hd-power"><small>Locked</small><b>🔒</b></div>
        <p class="hd-title">${esc(h.title)}</p><div class="hr-signatures big"><i style="width:${Math.min(100, have * 10)}%"></i><small>${have}/10 Bio-Signatures</small></div></div></div>
      <div class="hd-skills">${skills}</div>
      <div class="hd-acts"><button class="btn hd-big" data-act="herostar" data-v="${h.id}" ${have >= 10 ? '' : 'disabled'}><span>Summon</span><small>${have}/10 Bio-Signatures</small></button>
        <button class="btn hd-big sapphire" data-act="beacon"><span>Sonar Beacon</span><small>Recruit with Relic Keys</small></button></div></div></section>`;
  }
  const x = st!, hs = heroStats(x), cap = heroLevelCap(x), capped = x.level >= cap;
  const need = heroXpNeed(x.level), toNext = manualsToNext(x), toCap = manualsToCap(x);
  const sc = starUpCost(x), canStar = sc != null && x.signatures + s.universalSignatures >= sc;
  const gearCan = (slot: GearSlot) => { const g = x.gear[slot]; return !g ? canPay(s, GEAR_FORGE_COST) : g.level < GEAR_MAX_LEVEL && canPay(s, gearEnhanceCost(g.level)); };
  const SHORT: Record<GearStatKey, string> = { attack: 'Sub ATK', armor: 'Hull', speed: 'Speed', sublevel: 'Sortie' };
  const bonuses = GEAR_STAT_KEYS.map((k) => `<span title="${GEAR_STAT_LABEL[k]} (from gear, fleet-wide)"><small>${SHORT[k]}</small><b>${pct(hs.gear[k])}</b></span>`).join('');
  return `<section class="hd-screen">${head}<div class="hd-body" data-keep="herodetail">
    <div class="hd-top">${portrait}
      <div class="hd-side">
        <div class="hd-power"><small>Power</small><b>${fmtNum(heroPower(x))}</b></div>
        <div class="hd-stats"><span><small>ATK</small><b>${fmtNum(hs.attack)}</b></span><span><small>DEF</small><b>${fmtNum(hs.defense)}</b></span></div>
        <div class="hd-bonus">${bonuses}</div>
      </div></div>
    <div class="hd-xp"><div class="row"><b>Lv ${x.level}<small>/${cap}</small></b><span>${capped ? 'Level cap · ascend to raise it' : `${fmtNum(x.xp ?? 0)} / ${fmtNum(need)} XP · ${MANUAL_XP} XP per manual`}</span></div>
      <div class="hd-xpbar"><i style="width:${capped ? 100 : Math.min(100, ((x.xp ?? 0) / need) * 100).toFixed(1)}%"></i></div>
      <div class="hd-acts">
        <button class="btn hd-big" data-act="herolevel" data-v="${x.id}" data-n="1" ${!capped && s.combatManuals >= toNext ? '' : 'disabled'}><span>Level Up</span><small>📘 ${capped ? '—' : fmtNum(toNext)}</small></button>
        <button class="btn hd-big ghost" data-act="herolevel" data-v="${x.id}" data-n="999" ${!capped && s.combatManuals >= toNext ? '' : 'disabled'}><span>Max</span><small>📘 ${capped ? '—' : `${fmtNum(Math.min(toCap, s.combatManuals))}/${fmtNum(toCap)}`}</small></button>
        <button class="btn hd-big sapphire" data-act="herostar" data-v="${x.id}" ${canStar ? '' : 'disabled'}><span>${sc == null ? 'Max ★' : `Ascend ${x.stars + 1}★`}</span><small>◆ ${sc == null ? '—' : `${x.signatures + s.universalSignatures}/${sc}`}</small></button>
      </div></div>
    <div class="hd-gear">${GEAR_SLOTS.map((g) => gearBox(x.id, x, g, gearCan(g))).join('')}</div>
    <div class="hd-skills">${skills}</div>
  </div></section>`;
}

const canPay = (s: GameState, c: ResourceBag) => RESOURCE_IDS.every((r) => s.resources[r] >= (c[r] ?? 0));

export function heroesScreen(s: GameState, selected: string, detail: boolean, tutTarget: boolean): string {
  return detail ? heroDetail(s, selected) : rosterGrid(s, tutTarget);
}

/** Gear detail: both upgrade tracks for one piece, unequip, and the Armory pieces that fit this slot. */
export function gearModal(s: GameState, heroId: string, slot: GearSlot): string {
  const st = s.heroes[heroId]; if (!st) return '';
  const g = st.gear[slot], d = GEAR_DEFS[slot], level = g?.level ?? 0, stars = g?.stars ?? 0;
  const tier = g ? gearTier(level) : 0;
  const now = g ? gearStats(slot, g) : {}, nxt = level < GEAR_MAX_LEVEL ? gearStats(slot, { level: level + 1, stars }) : null;
  const rows = d.stats.map(([k]) => `<div class="gm-stat"><span>${GEAR_STAT_LABEL[k as GearStatKey]}</span><b>${now[k] != null ? pct(now[k]!) : '—'}</b>${nxt && nxt[k] != null ? `<em>→ ${pct(nxt[k]!)}</em>` : ''}</div>`).join('');
  const one: ResourceBag = level === 0 ? GEAR_FORGE_COST : gearEnhanceCost(level);
  const ten: Record<string, number> = {}; let tenLv = 0;
  for (let l = level, i = 0; i < 10 && l < GEAR_MAX_LEVEL; i++, l++) { const c: ResourceBag = l === 0 ? GEAR_FORGE_COST : gearEnhanceCost(l); for (const r of RESOURCE_IDS) ten[r] = (ten[r] ?? 0) + (c[r] ?? 0); tenLv++; }
  const nextTier = GEAR_TIERS.find((t) => t.from > level);
  const sc = gearStarCost(stars), canStar = !!g && stars < GEAR_MAX_STARS && level >= sc.needLevel && s.relicEssence >= sc.essence;
  const spare = s.armory.filter((a) => a.slot === slot).sort((a, b) => b.level - a.level || b.stars - a.stars);
  const armory = spare.length ? spare.slice(0, 8).map((a) => `<div class="gm-arm"><span class="gbox mini t${gearTier(a.level)}"><span class="gbox-svg">${gearArt(slot)}</span></span><span class="grow"><b>+${a.level}</b> ${gearStarsHtml(a.stars)}<small>${GEAR_TIERS[gearTier(a.level) - 1].name}</small></span>
      <button class="btn sm" data-act="gearequip" data-v="${heroId}" data-item="${a.id}">Equip</button></div>`).join('') : `<p class="meta">No spare ${esc(d.label.toLowerCase())}s in the Armory. Unequip one from another hero to move it here.</p>`;
  return `<div class="gear-modal">
    <div class="gm-head">
      <div class="gbox big t${tier}${g ? '' : ' empty'}" style="--glow:${(Math.floor(level / 10) / 10).toFixed(1)}"><span class="gbox-svg">${gearArt(slot)}</span>${g ? `<span class="gbox-lv">+${level}</span>` : ''}</div>
      <div class="grow"><h2>${esc(d.name)}</h2><div class="gm-tier">${g ? `Tier ${tier} · ${GEAR_TIERS[tier - 1].name}` : 'Not forged yet'} · ${esc(heroShort(heroId))}</div>${gearStarsHtml(stars)}</div>
      ${g ? `<button class="btn sm ghost" data-act="gearunequip" data-v="${heroId}" data-slot="${slot}" ${s.armory.length >= ARMORY_MAX ? 'disabled' : ''} title="Move to the Armory">Unequip</button>` : ''}
    </div>
    <div class="gm-stats">${rows}</div>
    <div class="gm-track">
      <h3>${level ? 'Enhancement' : 'Forge'} <small>+${level} / +${GEAR_MAX_LEVEL}</small></h3>
      <div class="bar"><div style="width:${level}%"></div></div>
      <p class="meta">Abyssal Ore, Hydrothermal Gas and Abyssal Alloy. The frame glows brighter every 10 levels${nextTier ? `; at +${nextTier.from} it becomes <b>${nextTier.name}</b>` : ''}.</p>
      <div class="gm-btns">
        <button class="btn" data-act="gear" data-v="${heroId}" data-slot="${slot}" data-n="1" ${level >= GEAR_MAX_LEVEL || !canPay(s, one) ? 'disabled' : ''}><span>${level ? 'Enhance +1' : 'Forge'}</span>${costHtml(s, one)}</button>
        <button class="btn" data-act="gear" data-v="${heroId}" data-slot="${slot}" data-n="10" ${level >= GEAR_MAX_LEVEL || !canPay(s, one) ? 'disabled' : ''}><span>Enhance ×${tenLv}</span>${costHtml(s, ten)}</button>
      </div>
    </div>
    <div class="gm-track">
      <h3>Mastery <small>${stars}★ / ${GEAR_MAX_STARS}★ · +${stars * MASTERY_PCT_PER_STAR}%</small></h3>
      ${stars >= GEAR_MAX_STARS ? '<p class="gm-max">Mastery complete</p>' : `<button class="btn glow" data-act="gearstar" data-v="${heroId}" data-slot="${slot}" ${canStar ? '' : 'disabled'}><span>Reforge ${stars + 1}★</span><small>${sc.essence} Essence Stones${level < sc.needLevel ? ` · needs +${sc.needLevel}` : ''} · have ${fmtNum(s.relicEssence)}</small></button>`}
    </div>
    <div class="gm-track"><h3>Armory <small>${s.armory.length}/${ARMORY_MAX}</small></h3><div class="gm-armory">${armory}</div></div></div>`;
}

/** Is a hero sailing right now (so can't be picked for another fleet)? */
export const heroAway = (s: GameState, id: string) => A.heroBusy(s, id);
