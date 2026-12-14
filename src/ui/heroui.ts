/**
 * HEROES tab: a roster grid of all 20 commanders with rarity tier frames, and a detailed hero view with
 * Combat Manual levelling, BioTag recruiting and Clearance Rank promotion, the three fleet / Sortie Skills and the four gear slots.
 * The gear modal forges, enhances, masters, unequips and equips pieces from the Armory.
 */
import { freeScansReady } from '../core/heroes';
import { GEAR_DEFS, GEAR_MAX_LEVEL, GEAR_MAX_STARS, GEAR_SLOTS, GEAR_STAT_KEYS, GEAR_STAT_LABEL, GEAR_TIERS, HEROES, HERO_BY_ID, MANUAL_XP, MASTERY_PCT_PER_STAR,
  MAX_SKILL_LEVEL, MAX_STEP, RANK_NAMES, RARITY_NAME, SKILL_KIND_TEXT, SKILL_MANUAL_COST, SKILL_SLOT_NAME, STEP_SORTIE_PCT, STEP_STAT_PCT, TIERS_PER_RANK, UNLOCK_TAGS,
  gearTier, heroXpNeed, rankOf, type GearSlot, type GearStatKey, type SkillKind } from '../data/heroes';
import { TROOPS } from '../data/troops';
import { RESOURCE_IDS, type ResourceBag } from '../data/resources';
import { ARMORY_MAX, GEAR_FORGE_COST, blankName, canRecruit, gearEnhanceCost, gearStarCost, gearStats, heroLevelCap, heroPower, heroStats, heroTagName, isFav, isRecruited, manualsToCap, manualsToNext, promoteCost, promotesRank, rankLabel, skillPct, tierInRank } from '../core/heroes';
import * as A from '../core/actions';
import * as P from '../core/progress';
import { fmtNum } from '../core/format';
import type { GameState } from '../core/state';
import { CLASS_COLOR, RARITY_COLOR, classIcon, gearArt, heroIdle, heroPortrait, heroShort } from './art';
import { CBM, PFL, SKM, costHtml, esc, sprite, uiSprite } from './html';
import { COUNTER_PCT, FACTIONS, FACTION_BY_ID, FACTION_CHAMPIONS, FACTION_OF, crestArt, type FactionBonus, type FactionId } from '../data/factions';
import { factionProgress } from '../core/factions';
import * as Sp from '../core/sparring';

type HeroSave = NonNullable<GameState['heroes'][string]>;
const dot = (n: number) => (n > 0 ? `<i class="dot">${n > 9 ? '9+' : n}</i>` : '');
export const beaconReady = (s: GameState) => P.beaconFreeReady(s) || freeScansReady(s) > 0 || s.silverKeys > 0 || s.goldKeys > 0;
const pct = (v: number) => `+${v.toFixed(1)}%`;
const gearStarsHtml = (n: number) => `<span class="g-stars" aria-label="${n} of ${GEAR_MAX_STARS} mastery stars">${Array.from({ length: GEAR_MAX_STARS }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
/** Clearance Rank badge: the Roman numeral and five sub-tier pips. */
const rankBadge = (st: HeroSave, big = false) => `<span class="h-rank${big ? ' big' : ''}${st.step >= MAX_STEP ? ' max' : ''}" aria-label="${rankLabel(st)}, tier ${tierInRank(st)} of ${TIERS_PER_RANK}"><b>${RANK_NAMES[rankOf(st.step) - 1]}</b><span>${Array.from({ length: TIERS_PER_RANK }, (_, i) => `<i class="${i < tierInRank(st) ? 'on' : ''}"></i>`).join('')}</span></span>`;
const tagBar = (have: number, need: number, big = false) => `<span class="hr-signatures${big ? ' big' : ''}${have >= need ? ' full' : ''}"><i style="width:${Math.min(100, (have / need) * 100).toFixed(1)}%"></i><small>${fmtNum(have)} / ${fmtNum(need)} BioTags</small></span>`;

/** A hero can act on something right now: recruit, a promotion, or a level. */
function heroAction(s: GameState, id: string, st: HeroSave | undefined): boolean {
  if (!st || !isRecruited(st)) return canRecruit(s, id);
  const pc = promoteCost(st);
  return (pc != null && st.signatures >= pc) || (st.level < heroLevelCap(st) && s.combatManuals >= manualsToNext(st)) || skillUpgradable(s, st);
}
/** A skill the hero can raise now (skill level up to the hero's stars, with the Skill Manuals for it). */
const skillUpgradable = (s: GameState, st: HeroSave) => [0, 1, 2].some((i) => { const lv = st.skills[i] ?? 1; return lv < MAX_SKILL_LEVEL && lv <= st.stars && s.skillManuals >= SKILL_MANUAL_COST[lv]; });

function rosterCard(s: GameState, id: string, tut: string): string {
  const h = HERO_BY_ID[id], st = s.heroes[id], rec = isRecruited(st);
  const have = st?.signatures ?? 0, need = UNLOCK_TAGS[h.rarity], ready = !rec && have >= need;
  const foot = rec ? rankBadge(st!) : `${tagBar(have, need)}${ready ? `<button class="btn sm glow hr-recruit" data-act="herorecruit" data-v="${id}">RECRUIT</button>` : `<button class="btn sm ghost hr-find" data-act="findtags" data-v="${id}">Find BioTags</button>`}`;
  return `<div class="hr-card rar-${h.rarity}${rec ? '' : ' locked'}${ready ? ' ready' : ''}${tut}" role="button" tabindex="0" style="--rc:${RARITY_COLOR[h.rarity]}" data-act="selhero" data-v="${id}" title="${esc(h.name)}">
    <span class="hr-frame">${heroPortrait(id, 'hr-img')}<span class="hr-cls">${classIcon(h.specialty)}</span>${factionMark(id)}${isFav(s, id) ? '<span class="hr-fav" aria-label="Favourite">★</span>' : ''}${rec ? `<span class="hr-lv">Lv ${st!.level}</span>` : '<span class="hr-lock" aria-hidden="true">🔒</span>'}</span>
    <span class="hr-name">${esc(heroShort(id))}</span><span class="hr-grade">${RARITY_NAME[h.rarity]}</span>
    ${foot}${heroAction(s, id, st) ? '<i class="dot bang" aria-label="Can level up, ascend or upgrade a skill">!</i>' : ''}</div>`;
}

/** The hero's grade of Blank BioTags, offered when they can cover (part of) what is missing. */
function blankRow(s: GameState, id: string, missing: number): string {
  const r = HERO_BY_ID[id].rarity, have = s.blankTags[r];
  if (!have || missing <= 0) return '';
  const n = Math.min(have, missing);
  return `<button class="btn hd-blank" data-act="heroblank" data-v="${id}" data-n="${n}"><span>Use ${n} ${blankName(r)}${n === 1 ? '' : 's'}</span><small>${have} owned · 1 for 1 into ${esc(heroTagName(id))}s</small></button>`;
}

/** Roster grid: recruited heroes first (strongest first), then the locked ones by rarity. */
function rosterGrid(s: GameState, tutTarget: boolean): string {
  const rank = { mythic: 0, epic: 1, rare: 2 };
  const ids = HEROES.map((h) => h.id).sort((a, b) => {
    const ra = isRecruited(s.heroes[a]), rb = isRecruited(s.heroes[b]);
    if (ra !== rb) return ra ? -1 : 1;
    const fa = isFav(s, a), fb = isFav(s, b);
    if (fa !== fb) return fa ? -1 : 1;
    if (ra) return heroPower(s.heroes[b]!) - heroPower(s.heroes[a]!);
    const ca = canRecruit(s, a), cb = canRecruit(s, b);
    if (ca !== cb) return ca ? -1 : 1;
    return rank[HERO_BY_ID[a].rarity] - rank[HERO_BY_ID[b].rarity] || (s.heroes[b]?.signatures ?? 0) / UNLOCK_TAGS[HERO_BY_ID[b].rarity] - (s.heroes[a]?.signatures ?? 0) / UNLOCK_TAGS[HERO_BY_ID[a].rarity];
  });
  const owned = ids.filter((id) => isRecruited(s.heroes[id])).length;
  return `<section class="hr-screen">
    <header class="hr-head"><button class="hs2-back" data-act="tab" data-v="base" aria-label="Back">«</button>
      <div class="grow"><h2>Heroes</h2><p class="sub">${owned}/${HEROES.length} commanders · collect BioTags to recruit and promote</p></div>
      <button class="hs2-beacon${tutTarget ? ' tut-target' : ''}" data-act="beacon" title="Sonar Relay: scan for BioTags"><span aria-hidden="true">📡</span><b>Relay</b>${beaconReady(s) ? dot(1) : ''}</button></header>
    <div class="hr-wallet"><span title="Combat Manuals: hero XP">${CBM}<b>${fmtNum(s.combatManuals)}</b> Manuals</span><span title="Skill Manuals">${SKM}<b>${fmtNum(s.skillManuals)}</b> Skill</span><span title="Pulse Filaments: gear Mastery">${PFL}<b>${fmtNum(s.relicEssence)}</b> Pulse Filament</span></div>
    <div class="hr-blanks" title="Blank BioTags: each becomes one BioTag of any hero of the same grade">${(['rare', 'epic', 'mythic'] as const).map((r) => `<span class="bt-${r}"><i aria-hidden="true"></i><b>${fmtNum(s.blankTags[r])}</b> ${RARITY_NAME[r]} Blank</span>`).join('')}</div>
    ${factionsPanel(s)}
    ${sparringPanel(s)}
    <div class="hr-grid" data-keep="heroes">${ids.map((id) => rosterCard(s, id, '')).join('')}</div></section>`;
}
/** The Sparring Deck: up to three heroes train together, catching up toward your best commander. */
function sparringPanel(s: GameState): string {
  const rec = HEROES.map((h) => h.id).filter((id) => isRecruited(s.heroes[id]));
  if (rec.length < 2) return '';
  const sp = Sp.sparring(s), banked = Sp.sparBanked(s), cap = Sp.sparCap(s);
  const chips = rec.sort((a, b) => Number(sp.heroes.includes(b)) - Number(sp.heroes.includes(a)) || s.heroes[a]!.level - s.heroes[b]!.level).map((id) => {
    const on = sp.heroes.includes(id), h = s.heroes[id]!, capped = h.level >= Math.min(cap, heroLevelCap(h));
    return `<button class="sp-chip${on ? ' on' : ''}" data-act="spartoggle" data-v="${id}" aria-pressed="${on}" ${!on && sp.heroes.length >= Sp.SPAR_SLOTS ? 'disabled' : ''}>${esc(heroShort(id))}<small>Lv ${h.level}${capped ? ' · at cap' : ''}</small></button>`;
  }).join('');
  return `<details class="sp-panel"${sp.heroes.length ? ' open' : ''}><summary>⚔ Sparring Deck · ${sp.heroes.length}/${Sp.SPAR_SLOTS} training${banked ? ` · ${fmtNum(banked)} XP ready` : ''}</summary>
    <p class="meta">Heroes spar together for ${fmtNum(Sp.SPAR_XP_PER_HOUR)} XP an hour each (+${Sp.SPAR_PARTNER_BONUS * 100}% per extra partner), banked up to ${Sp.SPAR_BANK_HOURS} h, up to Lv ${cap} (three below your best commander, never below ${Sp.SPAR_MIN_CAP}).</p>
    <div class="sp-chips">${chips}</div>
    <button class="btn sm glow" data-act="sparclaim" ${banked > 0 && sp.heroes.length ? '' : 'disabled'}>Claim ${fmtNum(banked)} XP each</button></details>`;
}
/** A hero's faction crest (data/factions.ts). */
export const factionMark = (id: string) => { const f = FACTION_OF[id] ? FACTION_BY_ID[FACTION_OF[id]] : null; return f ? `<span class="hr-fac crest" style="--fc:${f.color}" title="${esc(f.name)}${FACTION_CHAMPIONS[id] ? ' · champion' : ''}"><img src="${sprite(crestArt(f.id))}" alt="${esc(f.icon)}" draggable="false"></span>` : ''; };
const bonusText = (b: FactionBonus) => [b.attack && `+${b.attack}% attack`, b.defense && `+${b.defense}% defence`, b.hp && `+${b.hp}% hull`, b.march && `+${b.march}% march`, b.dredge && `+${b.dredge}% Dredging`].filter(Boolean).join(' · ');
/** The faction's champion (Dec 2026): sails for its sets but is not needed for the collection standing. */
const champ = (s: GameState, f: FactionId) => { const id = Object.keys(FACTION_CHAMPIONS).find((k) => FACTION_CHAMPIONS[k] === f); return id ? ` · champion ${esc(HERO_BY_ID[id].name.replace(/\s*"[^"]+"\s*/, ' '))}${(s.heroes[id]?.stars ?? 0) > 0 ? ' ✓' : ''}` : ''; };
/** The four factions: what each does, its fleet sets, whom it counters, and how much of it you have collected. */
function factionsPanel(s: GameState): string {
  const rows = FACTIONS.map((f) => {
    const p = factionProgress(s, f.id), done = p.have === p.of;
    return `<div class="fc-row${done ? ' done' : ''}" style="--fc:${f.color}"><span class="fc-ic crest"><img src="${sprite(crestArt(f.id))}" alt="${esc(f.icon)}" draggable="false"></span><div class="grow"><b>${esc(f.name)}</b><small>${esc(f.role)} · counters ${esc(FACTION_BY_ID[f.counters].name.replace('The ', ''))}</small>
      <small>Two in a fleet: ${bonusText(f.set.two)} · three: ${bonusText(f.set.three)}</small>
      <small class="fc-col">${p.ids.map((id) => `<i class="${(s.heroes[id]?.stars ?? 0) > 0 ? 'on' : ''}" title="${esc(HERO_BY_ID[id].name)}"></i>`).join('')} ${p.have}/${p.of}${champ(s, f.id)}${done ? ` · standing bonus: ${bonusText(f.standing)}` : ` · collect all for ${bonusText(f.standing)} to every fleet`}</small></div></div>`;
  }).join('');
  return `<details class="fc-panel"><summary>⚑ Factions · sets, counters and collection</summary>${rows}<p class="meta">A hero-led fleet whose leading faction counters the enemy's gains +${COUNTER_PCT}% attack.</p></details>`;
}

/** One of the four tier-framed gear boxes. */
function gearBox(heroId: string, st: HeroSave, slot: GearSlot, canAct: boolean) {
  const g = st.gear[slot], d = GEAR_DEFS[slot];
  const tier = g ? gearTier(g.level) : 0, glow = g ? Math.floor(g.level / 10) : 0;
  return `<button class="gbox t${tier}${g ? '' : ' empty'}" style="--glow:${(glow / 10).toFixed(1)}" data-act="gearopen" data-v="${heroId}" data-slot="${slot}" title="${esc(d.name)}${g ? ` · ${GEAR_TIERS[tier - 1].name} +${g.level}` : ' · empty'}">
    <span class="gbox-svg">${gearArt(slot)}</span>${g ? `<span class="gbox-lv">+${g.level}</span>` : '<span class="gbox-plus">＋</span>'}
    <span class="gbox-name">${d.label}</span>${g ? gearStarsHtml(g.stars) : '<span class="gbox-tier">Forge</span>'}${canAct ? '<i class="pip" aria-hidden="true"></i>' : ''}</button>`;
}

const SKILL_SLOT_SHORT = ['Active', 'Passive', 'Sortie'] as const;
const SKILL_KIND_SHORT: Record<SkillKind, string> = { burst: 'Burst DMG', attack: 'ATK', defense: 'DEF', hp: 'Hull HP', sublevel: 'Sortie Power', salvage: 'Idle Loot', gather: 'Dredge Speed', march: 'March Speed' };

function heroDetail(s: GameState, id: string): string {
  const h = HERO_BY_ID[id] ?? HEROES[0], st = s.heroes[h.id], rec = isRecruited(st);
  const nameParts = /^(.*?)\s*"([^"]+)"\s*(.*)$/.exec(h.name);
  const nameHtml = nameParts ? `${esc(nameParts[1])} <em>“${esc(nameParts[2])}”</em> ${esc(nameParts[3])}` : esc(h.name);
  const idx = HEROES.findIndex((x) => x.id === h.id);
  const prev = HEROES[(idx + HEROES.length - 1) % HEROES.length].id, next = HEROES[(idx + 1) % HEROES.length].id;
  const head = `<header class="hd-head"><button class="hs2-back" data-act="herogrid" aria-label="Back to the roster">«</button>
    <div class="grow"><span class="hd-rar">${RARITY_NAME[h.rarity]} · ${esc(TROOPS[h.specialty].short)} commander</span><h2 class="hd-name">${nameHtml}</h2></div>
    <button class="hd-favbtn${isFav(s, h.id) ? ' on' : ''}" data-act="herofav" data-v="${h.id}" aria-pressed="${isFav(s, h.id)}" aria-label="${isFav(s, h.id) ? 'Unpin favourite' : 'Pin as favourite'}">${isFav(s, h.id) ? '★' : '☆'}</button>
    <button class="hd-nav" data-act="selhero" data-v="${prev}" aria-label="Previous hero">‹</button><button class="hd-nav" data-act="selhero" data-v="${next}" aria-label="Next hero">›</button></header>`;
  const portrait = `<div class="hd-portrait rar-${h.rarity}" style="--rc:${RARITY_COLOR[h.rarity]}">${heroPortrait(h.id, 'hd-img')}${heroIdle(h.id)}<span class="hd-cls" style="--sc:${CLASS_COLOR[h.specialty]}">${classIcon(h.specialty)}</span>${rec ? rankBadge(st!, true) : ''}</div>`;
  const skills = h.skills.map((sk, i) => {
    const lv = rec ? st!.skills[i] ?? 1 : 1, max = lv >= MAX_SKILL_LEVEL, cost = SKILL_MANUAL_COST[lv];
    const capped = rec && lv > st!.stars;
    const ok = rec && !max && !capped && s.skillManuals >= cost;
    const val = rec ? skillPct(st!, i as 0 | 1 | 2) : sk.pctPerLevel;
    const kind = i === 0 ? 'act' : i === 1 ? 'pas' : 'exp';
    return `<div class="hd-skill k-${kind}"><span class="hd-sk-ico" aria-hidden="true"><img src="${uiSprite(i === 0 ? 'skill_strike' : i === 1 ? 'skill_guard' : 'skill_passive')}" alt="" draggable="false"></span>
      <div class="grow" title="${esc(`${SKILL_SLOT_NAME[i]}: +${val}% ${SKILL_KIND_TEXT[sk.kind]}${i === 1 && sk.kind !== 'burst' ? ` (${TROOPS[h.specialty].short})` : ''}`)}"><small>${SKILL_SLOT_SHORT[i]}</small><b>${esc(sk.name)}</b><span>+${val}% ${SKILL_KIND_SHORT[sk.kind]}</span></div>
      <span class="hd-sk-lv">Lv ${lv}/${MAX_SKILL_LEVEL}</span>
      ${rec ? `<button class="btn sm" data-act="skillup" data-v="${h.id}" data-i="${i}" ${ok ? '' : 'disabled'} title="${max ? 'Max level' : capped ? `Needs Clearance Rank ${RANK_NAMES[lv - 1]} to raise further` : `${cost} Skill Manuals`}">${max ? 'MAX' : capped ? `R${RANK_NAMES[lv - 1]}` : `${SKM}${cost}`}</button>` : ''}</div>`;
  }).join('');

  if (!rec) {
    const have = st?.signatures ?? 0, need = UNLOCK_TAGS[h.rarity], ready = have >= need;
    return `<section class="hd-screen is-locked">${head}<div class="hd-body" data-keep="herodetail">
      <div class="hd-top">${portrait}<div class="hd-side"><div class="hd-power"><small>Locked</small><b>🔒</b></div>
        <p class="hd-title">${esc(h.title)}</p>${tagBar(have, need, true)}
        <p class="meta">${RARITY_NAME[h.rarity]} heroes join at ${need} ${esc(heroTagName(h.id))}s.</p></div></div>
      <div class="hd-acts"><button class="btn hd-big${ready ? ' glow' : ''}" data-act="herorecruit" data-v="${h.id}" ${ready ? '' : 'disabled'}><span>RECRUIT</span><small>${fmtNum(have)} / ${need} BioTags</small></button>
        <button class="btn hd-big sapphire" data-act="findtags" data-v="${h.id}"><span>Find BioTags</span></button></div>
      ${blankRow(s, h.id, need - have)}
      <div class="hd-skills">${skills}</div></div></section>`;
  }
  const x = st!, hs = heroStats(x), cap = heroLevelCap(x), capped = x.level >= cap;
  const need = heroXpNeed(x.level), toNext = manualsToNext(x), toCap = manualsToCap(x);
  const gearCan = (slot: GearSlot) => { const g = x.gear[slot]; return !g ? canPay(s, GEAR_FORGE_COST) : g.level < GEAR_MAX_LEVEL && canPay(s, gearEnhanceCost(g.level)); };
  const SHORT: Record<GearStatKey, string> = { attack: 'Strike', armor: 'Hull', speed: 'Speed', sublevel: 'Sortie' };
  const bonuses = GEAR_STAT_KEYS.map((k) => `<span title="${GEAR_STAT_LABEL[k]} (from gear, fleet-wide)"><small>${SHORT[k]}</small><b>${pct(hs.gear[k])}</b></span>`).join('');
  return `<section class="hd-screen">${head}<div class="hd-body" data-keep="herodetail">
    <div class="hd-top">${portrait}
      <div class="hd-side">
        <div class="hd-power"><small>Power</small><b>${fmtNum(heroPower(x))}</b></div>
        <div class="hd-stats"><span><small>ATK</small><b>${fmtNum(hs.attack)}</b></span><span><small>DEF</small><b>${fmtNum(hs.defense)}</b></span></div>
        <div class="hd-bonus">${bonuses}</div>
      </div></div>
    <div class="hd-xp"><div class="row"><b>Lv ${x.level}<small>/${cap}</small></b><span>${capped ? 'Level cap · a higher Clearance Rank raises it' : `${fmtNum(x.xp ?? 0)} / ${fmtNum(need)} XP · ${MANUAL_XP} XP per manual`}</span></div>
      <div class="hd-xpbar"><i style="width:${capped ? 100 : Math.min(100, ((x.xp ?? 0) / need) * 100).toFixed(1)}%"></i></div>
      <div class="hd-acts">
        <button class="btn hd-big" data-act="herolevel" data-v="${x.id}" data-n="1" ${!capped && s.combatManuals >= toNext ? '' : 'disabled'}><span>Level Up</span><small>${CBM}${capped ? '—' : fmtNum(toNext)}</small></button>
        <button class="btn hd-big ghost" data-act="herolevel" data-v="${x.id}" data-n="5" ${!capped && s.combatManuals >= toNext ? '' : 'disabled'}><span>+5</span><small>levels</small></button>
        <button class="btn hd-big ghost" data-act="herolevel" data-v="${x.id}" data-n="999" ${!capped && s.combatManuals >= toNext ? '' : 'disabled'}><span>Max</span><small>${CBM}${capped ? '—' : `${fmtNum(Math.min(toCap, s.combatManuals))}/${fmtNum(toCap)}`}</small></button>
      </div></div>
    ${rankPanel(s, x)}
    <div class="hd-gear">${GEAR_SLOTS.map((g) => gearBox(x.id, x, g, gearCan(g))).join('')}</div>
    ${gearSwapRow(s, x.id)}
    <div class="hd-skills">${skills}</div>
  </div></section>`;
}

/** Clearance Rank: the badge, BioTags against the next sub-tier, what it adds, and the Promote button. */
function rankPanel(s: GameState, x: HeroSave): string {
  const cost = promoteCost(x), have = x.signatures, can = cost != null && have >= cost, rank = rankOf(x.step);
  const milestone = cost != null && promotesRank(x);
  const gain = cost == null ? '<p class="meta">Rank V complete: this commander is fully cleared.</p>'
    : `<p class="hd-gain">Next sub-tier: <b>+${STEP_STAT_PCT}% Unit Attack</b> · <b>+${STEP_STAT_PCT}% Unit Defense</b> · <b>+${STEP_SORTIE_PCT}% Sortie Power</b></p>
       ${milestone ? `<p class="hd-gain ms">Completes <b>Rank ${RANK_NAMES[rank]}</b>: Trench and Sortie Skills grow stronger, skill cap Lv ${Math.min(MAX_SKILL_LEVEL, rank + 2)}, level cap ${10 + (rank + 1) * 12}</p>` : ''}`;
  return `<div class="hd-rankp"><div class="row">${rankBadge(x, true)}<div class="grow"><b>Clearance ${rankLabel(x)}</b><small>Tier ${tierInRank(x)} of ${TIERS_PER_RANK} · ${x.step}/${MAX_STEP} promotions</small></div></div>
    ${cost != null ? tagBar(have, cost, true) : ''}${gain}
    <div class="hd-acts">${cost != null ? `<button class="btn hd-big${can ? ' glow' : ''}" data-act="heropromote" data-v="${x.id}" ${can ? '' : 'disabled'}><span>${milestone ? `Promote to Rank ${RANK_NAMES[rank]}` : 'Promote'}</span><small>${fmtNum(have)} / ${cost} ${esc(heroTagName(x.id))}s</small></button>` : ''}
      <button class="btn hd-big ghost" data-act="findtags" data-v="${x.id}"><span>Find BioTags</span></button></div>
    ${cost != null ? blankRow(s, x.id, cost - have) : ''}</div>`;
}

const canPay = (s: GameState, c: ResourceBag) => RESOURCE_IDS.every((r) => s.resources[r] >= (c[r] ?? 0));

export function heroesScreen(s: GameState, selected: string, detail: boolean, tutTarget: boolean): string {
  return detail ? heroDetail(s, selected) : rosterGrid(s, tutTarget);
}

/** Hand the whole kit to another hero (swap every slot at once): the other recruited heroes, favourites first. */
function gearSwapRow(s: GameState, id: string): string {
  const others = HEROES.map((h) => h.id).filter((o) => o !== id && isRecruited(s.heroes[o]))
    .sort((a, b) => Number(isFav(s, b)) - Number(isFav(s, a)) || heroPower(s.heroes[b]!) - heroPower(s.heroes[a]!));
  if (!others.length) return '';
  const pieces = (o: string) => Object.keys(s.heroes[o]?.gear ?? {}).length;
  return `<details class="hd-swap"><summary>⇄ Swap all gear with another hero</summary><div class="hd-swaplist">${others.map((o) => `<button class="btn sm ghost" data-act="gearswap" data-v="${id}" data-w="${o}"${!pieces(id) && !pieces(o) ? ' disabled' : ''}>${isFav(s, o) ? '★ ' : ''}${esc(heroShort(o))}<small>${pieces(o)} piece${pieces(o) === 1 ? '' : 's'}</small></button>`).join('')}</div></details>`;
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
  const sc = gearStarCost(stars), canStar = !!g && stars < GEAR_MAX_STARS && level >= sc.needLevel && s.relicEssence >= sc.filament;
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
      ${stars >= GEAR_MAX_STARS ? '<p class="gm-max">Mastery complete</p>' : `<button class="btn glow" data-act="gearstar" data-v="${heroId}" data-slot="${slot}" ${canStar ? '' : 'disabled'}><span>Reforge ${stars + 1}★</span><small>${PFL}${sc.filament} Pulse Filaments${level < sc.needLevel ? ` · needs +${sc.needLevel}` : ''} · have ${fmtNum(s.relicEssence)}</small></button>`}
    </div>
    <div class="gm-track"><h3>Armory <small>${s.armory.length}/${ARMORY_MAX}</small></h3><div class="gm-armory">${armory}</div></div></div>`;
}

/** Is a hero sailing right now (so can't be picked for another fleet)? */
export const heroAway = (s: GameState, id: string) => A.heroBusy(s, id);
