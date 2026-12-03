import { BUILDINGS, BUILDING_IDS, type BuildingId } from '../data/buildings';
import { EXPEDITIONS } from '../data/pve';
import { GEAR_SLOTS, HEROES, HERO_BY_ID, LEGENDARY_PITY, MAX_STARS, RECRUIT_RATES } from '../data/heroes';
import { RESEARCH } from '../data/research';
import { RESOURCES, RESOURCE_IDS } from '../data/resources';
import { TROOPS, TROOP_CLASSES, TROOP_TIERS, squadSize, type Squad } from '../data/troops';
import {
  armyMods, buildCheck, builderSlots, canClaimMonthly, canFreeFinish, gemsToFinish, hasPermanentSecondBuilder,
  heroBusy, homePower, marchCapacity, marchSlots, monthlyCardActive, researchCheck,
} from '../core/actions';
import { armyPower, type BattleReport } from '../core/combat';
import {
  buildingCost, buildingTime, maxTrainBatch, productionPerHour, researchCost, researchTime, storageCap, trainCost, trainTime, troopTier,
} from '../core/economy';
import { fmtNum, fmtTime } from '../core/format';
import { gearForgeCost, heroLevelCap, heroLevelCost, heroPower, heroStats, isRecruited, starUpCost } from '../core/heroes';
import { PERMANENT, dayIndex, type GameState, type QueueItem } from '../core/state';
import { SANCTUM_REQUIRED_VENTS, canAttackTile, ownedVents, tileById, travelSeconds } from '../core/world';
import { CATALOG, type Grant, type StoreCategory } from '../monetization/catalog';
import { PASS_LEVELS, PASS_TRACK, XP_PER_LEVEL, passLevel } from '../monetization/seasonPass';
import { purchasesRemaining, type StoreService } from '../monetization/store';
import { VIP_TIERS, nextVipTier, vipLevel, vipPerks } from '../monetization/vip';
import { costHtml, esc, sprite, stars } from './html';

export type Tab = 'base' | 'research' | 'barracks' | 'heroes' | 'expeditions' | 'map' | 'store';
export const TABS: { id: Tab; label: string }[] = [
  { id: 'base', label: 'Dominion' }, { id: 'research', label: 'Tide Archive' }, { id: 'barracks', label: 'Barracks' },
  { id: 'heroes', label: 'Heroes' }, { id: 'expeditions', label: 'Expeditions' }, { id: 'map', label: 'Trench Map' },
  { id: 'store', label: 'Store' },
];

export interface UiState {
  tab: Tab;
  selectedBuilding: BuildingId;
  selectedTile: string | null;
  selectedHero: string;
  storeCat: StoreCategory | 'all';
  march: Squad;
  marchHero: string;
  trainCount: Record<string, number>;
  selectedExp: string;
  timeScale: number;
  dev: boolean;
}

// ---------------- Top bar ----------------
export function topbar(s: GameState, ui: UiState): string {
  const prod = productionPerHour(s), cap = storageCap(s);
  const res = RESOURCE_IDS.map((r) => `<div class="res ${s.resources[r] >= cap ? 'cap' : ''}" title="${RESOURCES[r].name} — cap ${fmtNum(cap)}">
    <i style="background:var(--${r})"></i><b data-res="${r}">${fmtNum(s.resources[r])}</b>
    <span class="rate">${prod[r] >= 0 ? '+' : ''}${fmtNum(prod[r])}/h</span></div>`).join('');
  return `<header class="topbar">
    <div class="brand"><img src="${sprite('obelisk')}" alt=""><div>Abysmal Dominion<small>Trench Floor · Season ${s.seasonPass.season}</small></div></div>
    <div class="res-row">${res}
      <div class="res" title="Tide Gems (premium)"><i style="background:var(--gems)"></i><b data-gems>${fmtNum(s.gems)}</b></div>
      <div class="res" title="Universal speed-ups"><span>⏱</span><b>${fmtTime(s.speedupMinutes * 60)}</b></div>
    </div>
    <span class="pill" title="VIP level">VIP ${vipLevel(s.vipPoints)}</span>
    <span class="pill" title="Home army power">⚔ ${fmtNum(homePower(s))}</span>
    ${ui.dev ? `<div class="devclock" title="Development clock speed. Hidden in production builds unless ?dev is set.">dev clock
      ${[1, 60, 600].map((x) => `<button data-act="timescale" data-v="${x}" class="${ui.timeScale === x ? 'on' : ''}">×${x}</button>`).join('')}
      <button data-act="skip" data-v="3600">+1h</button></div>` : ''}
  </header>`;
}

export function tabs(ui: UiState) {
  return `<nav class="tabs">${TABS.map((t) => `<button data-act="tab" data-v="${t.id}" class="${ui.tab === t.id ? 'active' : ''}">${t.label}</button>`).join('')}</nav>`;
}

// ---------------- Side panel: queues + log ----------------
function queueBox(s: GameState, q: QueueItem, label: string) {
  const total = q.endAt - q.startAt, left = Math.max(0, q.endAt - s.now);
  const pct = total > 0 ? Math.min(100, ((total - left) / total) * 100) : 100;
  const free = canFreeFinish(s, q);
  return `<div class="queue"><div class="row"><span>${label}</span><b data-until="${q.endAt}">${fmtTime(left / 1000)}</b></div>
    <div class="bar"><div data-bar="${q.startAt},${q.endAt}" style="width:${pct}%"></div></div>
    <div class="acts">${free ? `<button class="btn sm glow" data-act="freefinish" data-v="${q.id}">Free finish (VIP)</button>` : ''}
      <button class="btn sm ghost" data-act="speedup" data-v="${q.id}" data-min="15" ${s.speedupMinutes ? '' : 'disabled'}>-15m</button>
      <button class="btn sm ghost" data-act="speedup" data-v="${q.id}" data-min="60" ${s.speedupMinutes ? '' : 'disabled'}>-1h</button>
      <button class="btn sm" data-act="gemfinish" data-v="${q.id}">◆ ${gemsToFinish(left / 1000)}</button></div></div>`;
}

export function side(s: GameState): string {
  const builds = s.queues.build.map((q) => queueBox(s, q, `🔨 ${BUILDINGS[q.target as BuildingId].name} → ${q.amount}`));
  const slots = builderSlots(s);
  for (let i = builds.length; i < slots; i++) builds.push(`<div class="slot-empty">Builder ${i + 1} idle — pick a structure on the Dominion view.</div>`);
  if (slots < 2) builds.push(`<div class="slot-locked"><span>🔒 Second builder</span><button class="btn sm" data-act="gotostore" data-v="builder">Unlock</button></div>`);
  else if (!hasPermanentSecondBuilder(s)) builds.push(`<div class="slot-empty">2nd builder expires in ${fmtTime((s.secondBuilderUntil - s.now) / 1000)}</div>`);
  const rq = s.queues.research ? queueBox(s, s.queues.research, `📜 ${RESEARCH.find((r) => r.id === s.queues.research!.target)!.name} ${s.queues.research.amount}`) : `<div class="slot-empty">Archive idle</div>`;
  const tq = s.queues.train ? queueBox(s, s.queues.train, `⚓ ${s.queues.train.amount}× ${TROOPS[s.queues.train.target as keyof typeof TROOPS].name}`) : `<div class="slot-empty">Barracks idle</div>`;
  const marches = s.marches.map((m) => {
    const name = m.target.type === 'expedition' ? EXPEDITIONS.find((e) => e.id === m.target.id)!.name : tileById(s.world, m.target.id)!.name;
    const out = s.now < m.arriveAt;
    return `<div class="queue"><div class="row"><span>${out ? '➜' : '⟲'} ${esc(name)} · ${squadSize(m.squad)}</span><b data-until="${out ? m.arriveAt : m.returnAt}">${fmtTime(((out ? m.arriveAt : m.returnAt) - s.now) / 1000)}</b></div>
      <div class="bar"><div data-bar="${m.departAt},${m.returnAt}" style="width:${Math.min(100, ((s.now - m.departAt) / (m.returnAt - m.departAt)) * 100)}%"></div></div></div>`;
  }).join('') || `<div class="slot-empty">No active marches (${marchSlots(s)} slots)</div>`;
  const monthly = canClaimMonthly(s) ? `<div class="card"><h3>Monthly Supply Card</h3><div class="row-flex"><span class="grow">100 ◆ + 15m speed-up ready</span><button class="btn sm glow" data-act="claimmonthly">Claim</button></div></div>` : '';
  return `<aside class="side">${monthly}
    <div class="card"><h3>Builders (${s.queues.build.length}/${slots})</h3>${builds.join('')}</div>
    <div class="card"><h3>Research</h3>${rq}</div>
    <div class="card"><h3>Training</h3>${tq}</div>
    <div class="card"><h3>Marches</h3>${marches}</div>
    <div class="card"><h3>Dispatches</h3><div class="log">${s.log.slice(0, 25).map((l) => `<div>${esc(l.text)}</div>`).join('')}</div></div>
  </aside>`;
}

// ---------------- Dominion (base) ----------------
export function baseView(s: GameState, ui: UiState): string {
  const blds = BUILDING_IDS.map((id) => {
    const d = BUILDINGS[id], lvl = s.buildings[id];
    const busy = s.queues.build.some((q) => q.target === id);
    const canUp = buildCheck(s, id).ok;
    return `<button class="bld ${id} ${lvl ? '' : 'ghost'} ${ui.selectedBuilding === id ? 'sel' : ''}" style="left:${d.pos.x}%;top:${d.pos.y}%;z-index:${Math.round(d.pos.y)}" data-act="selbld" data-v="${id}" title="${esc(d.name)}">
      <img src="${sprite(d.sprite)}" alt="${esc(d.name)}"><span class="lv ${busy ? 'busy' : canUp ? 'up' : ''}">${lvl ? `Lv ${lvl}` : 'Build'}${busy ? ' ⚙' : canUp ? ' ▲' : ''}</span></button>`;
  }).join('');
  const id = ui.selectedBuilding, d = BUILDINGS[id], lvl = s.buildings[id], next = lvl + 1;
  const chk = buildCheck(s, id);
  const prodLine = d.produces ? `<dt>Output</dt><dd>${fmtNum(d.produces.perHour * Math.max(1, lvl) * (1 + 0.08 * (Math.max(1, lvl) - 1)))} ${RESOURCES[d.produces.resource].short}/h</dd>` : '';
  const detail = `<div class="card">
    <div class="row-flex"><img src="${sprite(d.sprite)}" alt="" style="width:72px;height:72px;object-fit:contain"><div><h2 style="font-size:17px">${esc(d.name)}</h2><span class="sub">Level ${lvl} / ${d.maxLevel}</span></div></div>
    <p class="sub" style="margin-top:8px">${esc(d.description)}</p>
    <dl class="kv">${prodLine}${d.storagePerLevel ? `<dt>Storage</dt><dd>+${fmtNum(d.storagePerLevel * lvl)}</dd>` : ''}
      ${next <= d.maxLevel ? `<dt>Next level time</dt><dd>${fmtTime(buildingTime(s, id, next))}</dd>` : ''}</dl>
    ${next <= d.maxLevel ? `<div class="mt">${costHtml(s, buildingCost(id, next))}</div>
      <button class="btn mt" style="width:100%" data-act="build" data-v="${id}" ${chk.ok ? '' : 'disabled'}>${lvl ? `Upgrade to Lv ${next}` : 'Construct'}</button>
      ${chk.ok ? '' : `<div class="reason">${esc(chk.reason)}</div>`}` : '<p>Max level reached.</p>'}
  </div>
  <div class="card"><h3>Economy</h3><dl class="kv">${RESOURCE_IDS.map((r) => `<dt>${RESOURCES[r].name}</dt><dd>${fmtNum(productionPerHour(s)[r])}/h</dd>`).join('')}
    <dt>Storage cap</dt><dd>${fmtNum(storageCap(s))}</dd><dt>Territory held</dt><dd>${ownedVents(s.world).length} sites</dd></dl></div>`;
  return `<h2>The Dominion</h2><p class="sub">Brass-and-sandstone Obelisk reactor, pressurised domes, docks and carved ruins on the trench floor. Select a structure to upgrade it.</p>
    <div class="base-wrap"><div class="trench">${blds}</div><div>${detail}</div></div>`;
}

// ---------------- Research ----------------
export function researchView(s: GameState): string {
  const branches = ['Economy', 'Military', 'Expedition'] as const;
  return `<h2>Tide Archive</h2><p class="sub">Decode relic inscriptions into technology. Archive Lv ${s.buildings.archive}${s.buildings.archive ? '' : ' — build the Tide Archive first'}.</p>
    ${branches.map((b) => `<h3 style="color:var(--brass);margin:14px 0 8px">${b}</h3><div class="grid">${RESEARCH.filter((r) => r.branch === b).map((r) => {
      const lvl = s.research[r.id] ?? 0, next = lvl + 1, chk = researchCheck(s, r.id);
      return `<div class="tile-card"><h4>${esc(r.name)} <span class="meta">${lvl}/${r.maxLevel}</span></h4><div class="meta">${esc(r.description)}</div>
        <div class="bar"><div style="width:${(lvl / r.maxLevel) * 100}%"></div></div>
        ${next <= r.maxLevel ? `${costHtml(s, researchCost(r.id, next))}<div class="meta">⏱ ${fmtTime(researchTime(s, r.id, next))}</div>
        <button class="btn sm" data-act="research" data-v="${r.id}" ${chk.ok ? '' : 'disabled'}>Research ${next}</button>${chk.ok ? '' : `<div class="reason">${esc(chk.reason)}</div>`}` : '<span class="meta">Mastered</span>'}
      </div>`;
    }).join('')}</div>`).join('')}`;
}

// ---------------- Barracks ----------------
export function barracksView(s: GameState, ui: UiState): string {
  const tier = troopTier(s), mods = armyMods(s, null), max = maxTrainBatch(s);
  const nextTier = TROOP_TIERS.find((t) => t.tier === tier.tier + 1);
  const wounded = squadSize(s.wounded);
  return `<h2>Pressure Barracks</h2><p class="sub">Tier ${tier.tier} troops${nextTier ? ` · Tier ${nextTier.tier} unlocks at Barracks Lv ${nextTier.barracksLevel}` : ''} · batch up to ${max}.</p>
    <div class="card" style="margin-bottom:12px"><div class="counter-tri"><b>Counter triangle:</b> 🛡 Ironclads crush Sappers ➜ 🚀 Sappers flank Riflemen ➜ 🎯 Riflemen pierce Ironclads ➜ 🛡 (+50% damage)</div></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(300px,1fr))">${TROOP_CLASSES.map((c) => {
      const t = TROOPS[c], n = ui.trainCount[c] ?? 20, us = armyPower({ ironclad: 0, rifleman: 0, sapper: 0, [c]: 1 } as Squad, mods);
      return `<div class="tile-card"><div class="troop-row"><img src="${sprite(t.sprite)}" alt=""><div><h4>${esc(t.name)}</h4><div class="meta">${t.role} · strong vs ${TROOPS[t.strongVs].name.split(' ').pop()}</div>
        <div class="meta">At home: <b style="color:var(--text)">${fmtNum(s.troops[c])}</b> · power/unit ${us}</div></div></div>
        <div class="row-flex"><input type="range" min="1" max="${max}" value="${Math.min(n, max)}" data-input="train" data-v="${c}" class="grow"><input type="number" min="1" max="${max}" value="${Math.min(n, max)}" data-input="train" data-v="${c}"></div>
        ${costHtml(s, trainCost(s, c, Math.min(n, max)))}<div class="meta">⏱ ${fmtTime(trainTime(s, c, Math.min(n, max)))} · upkeep ${fmtNum(t.upkeep * Math.min(n, max))} RAT/h</div>
        <button class="btn" data-act="train" data-v="${c}" ${s.queues.train ? 'disabled' : ''}>Train ${Math.min(n, max)}</button></div>`;
    }).join('')}</div>
    <div class="card mt"><h3>Infirmary</h3><div class="row-flex"><span class="grow">${wounded} wounded troops (${TROOP_CLASSES.map((c) => `${s.wounded[c]} ${c}`).join(', ')})</span>
      ${costHtml(s, { rations: wounded * 15, orichalcum: Math.ceil(wounded * 0.5) })}<button class="btn sm" data-act="heal" ${wounded ? '' : 'disabled'}>Heal all</button></div></div>`;
}

// ---------------- Heroes ----------------
export function heroesView(s: GameState, ui: UiState): string {
  const list = HEROES.map((h) => {
    const st = s.heroes[h.id], rec = isRecruited(st);
    return `<button class="tile-card" style="text-align:left;cursor:pointer;${ui.selectedHero === h.id ? 'border-color:var(--glow)' : ''};${rec ? '' : 'opacity:.6'}" data-act="selhero" data-v="${h.id}">
      <header><img src="${sprite(h.sprite)}" alt=""><div><h4>${esc(h.name)}</h4><div class="meta rar-${h.rarity}">${h.rarity.toUpperCase()} · ${TROOPS[h.specialty].role}</div>
      ${rec ? stars(st.stars) : `<span class="meta">Shards ${s.heroes[h.id]?.shards ?? 0}/30</span>`}</div></header></button>`;
  }).join('');
  const h = HERO_BY_ID[ui.selectedHero], st = s.heroes[h.id], rec = isRecruited(st);
  let detail = `<div class="card"><header class="row-flex"><img src="${sprite(h.sprite)}" style="width:96px;height:96px;object-fit:contain" alt=""><div><h2>${esc(h.name)}</h2><div class="sub" style="margin:0">${esc(h.title)}</div>
    <div class="meta rar-${h.rarity}">${h.rarity.toUpperCase()} · commands ${TROOPS[h.specialty].name}s</div></div></header>`;
  if (rec) {
    const hs = heroStats(st), sc = starUpCost(st), lc = heroLevelCost(st);
    detail += `<dl class="kv mt"><dt>Stars</dt><dd>${stars(st.stars, MAX_STARS)}</dd><dt>Level</dt><dd>${st.level} / ${heroLevelCap(st)}</dd>
      <dt>Attack / Defense</dt><dd>${hs.attack} / ${hs.defense}</dd><dt>${esc(h.skill.name)}</dt><dd>+${hs.specialtyBuffPct}% ${h.specialty} stats</dd>
      <dt>Hero power</dt><dd>${fmtNum(heroPower(st))}</dd><dt>Shards</dt><dd>${st.shards} (+${s.universalShards} universal)</dd></dl>
      <div class="row-flex mt"><button class="btn sm" data-act="herolevel" data-v="${h.id}" ${st.level >= heroLevelCap(st) ? 'disabled' : ''}>Level up</button>${costHtml(s, lc)}</div>
      <div class="row-flex mt"><button class="btn sm glow" data-act="herostar" data-v="${h.id}" ${sc != null && st.shards + s.universalShards >= sc ? '' : 'disabled'}>Ascend ★</button><span class="meta">${sc == null ? 'Max stars' : `${sc} shards`}</span></div>
      <h3 style="margin-top:16px">Relic gear</h3><div class="grid" style="grid-template-columns:repeat(3,1fr);gap:6px">${GEAR_SLOTS.map((slot) => {
        const g = st.gear[slot], nl = (g?.level ?? 0) + 1;
        return `<div class="pass-lv"><b>${slot}</b>${g ? `<span>${esc(g.name)} +${g.level}</span><span>⚔${g.attack} 🛡${g.defense}</span>` : '<span class="meta">Empty</span>'}
          ${nl <= 10 ? `${costHtml(s, gearForgeCost(slot, nl))}<button class="btn sm" data-act="forge" data-v="${h.id}" data-slot="${slot}">${g ? 'Upgrade' : 'Forge'}</button>` : '<span>MAX</span>'}</div>`;
      }).join('')}</div>`;
  } else {
    detail += `<p class="sub mt">Not yet recruited. Collect 30 shards to summon, or recruit with Abyss Keys.</p>
      <button class="btn glow" data-act="herostar" data-v="${h.id}" ${(s.heroes[h.id]?.shards ?? 0) + s.universalShards >= 30 ? '' : 'disabled'}>Summon (30 shards)</button>`;
  }
  detail += '</div>';
  const shrine = s.buildings.shrine > 0;
  return `<h2>Relic Shrine</h2><p class="sub">Recruit and ascend commanders. Each hero buffs their specialty class and lends an army-wide aura.</p>
    <div class="card" style="margin-bottom:12px"><div class="row-flex"><span class="grow">🗝 <b>${s.abyssKeys}</b> Abyss Keys · Legendary pity ${s.recruitPity}/${LEGENDARY_PITY} · Rates: ${Math.round(RECRUIT_RATES.rare * 100)}% rare / ${Math.round(RECRUIT_RATES.epic * 100)}% epic / ${Math.round(RECRUIT_RATES.legendary * 100)}% legendary</span>
      <button class="btn glow" data-act="recruit" ${s.abyssKeys > 0 ? '' : 'disabled'}>Recruit ×1</button>
      <button class="btn glow" data-act="recruit10" ${s.abyssKeys >= 10 ? '' : 'disabled'}>Recruit ×10</button>
      <button class="btn ghost" data-act="gotostore" data-v="heroes">Get keys</button></div>${shrine ? '' : '<div class="meta mt">Tip: the Relic Shrine building unlocks at Obelisk Lv 3 (recruiting works before it — the hall adds gear forging bonuses later).</div>'}</div>
    <div class="map-wrap" style="grid-template-columns:minmax(0,1fr) minmax(300px,380px)"><div class="grid">${list}</div><div>${detail}</div></div>`;
}

// ---------------- March composer (shared by expeditions + map) ----------------
function marchComposer(s: GameState, ui: UiState, act: string, target: string, disabledReason?: string) {
  const heroes = HEROES.filter((h) => isRecruited(s.heroes[h.id]));
  const mods = armyMods(s, ui.marchHero || null);
  const cap = marchCapacity(s);
  return `<div class="card mt"><h3>Compose march · capacity ${cap}${act === 'launchexp' ? ` → ${esc(EXPEDITIONS.find((e) => e.id === target)?.name ?? '')}` : ''}</h3>
    ${TROOP_CLASSES.map((c) => `<div class="row-flex"><img src="${sprite(TROOPS[c].sprite)}" style="width:28px;height:28px;object-fit:contain" alt=""><span style="width:80px">${c}</span>
      <input type="range" class="grow" min="0" max="${s.troops[c]}" value="${Math.min(ui.march[c], s.troops[c])}" data-input="march" data-v="${c}"><b style="width:40px;text-align:right">${Math.min(ui.march[c], s.troops[c])}</b></div>`).join('')}
    <div class="row-flex mt"><span>Hero</span><select data-input="marchhero" class="grow"><option value="">— none —</option>${heroes.map((h) => `<option value="${h.id}" ${ui.marchHero === h.id ? 'selected' : ''} ${heroBusy(s, h.id) ? 'disabled' : ''}>${esc(h.name)} ${'★'.repeat(s.heroes[h.id].stars)}${heroBusy(s, h.id) ? ' (deployed)' : ''}</option>`).join('')}</select></div>
    <div class="row-flex mt"><span class="grow">March power <b>${fmtNum(armyPower(clampSquad(s, ui.march), mods))}</b> · ${squadSize(clampSquad(s, ui.march))}/${cap}</span>
      <button class="btn sm ghost" data-act="marchauto">Auto-fill</button>
      <button class="btn" data-act="${act}" data-v="${target}" ${disabledReason ? 'disabled' : ''}>Launch</button></div>${disabledReason ? `<div class="reason">${esc(disabledReason)}</div>` : ''}</div>`;
}
export const clampSquad = (s: GameState, q: Squad): Squad => ({ ironclad: Math.min(q.ironclad, s.troops.ironclad), rifleman: Math.min(q.rifleman, s.troops.rifleman), sapper: Math.min(q.sapper, s.troops.sapper) });

function reportHtml(r: BattleReport | null) {
  if (!r) return '';
  const row = (lbl: string, a: Squad, b: Squad) => `<tr><td>${lbl}</td>${TROOP_CLASSES.map((c) => `<td>${a[c]} → ${b[c]}</td>`).join('')}</tr>`;
  return `<div class="card mt"><h3>Last battle report</h3><div class="report"><div class="${r.winner === 'attacker' ? 'win' : 'loss'}">${r.winner === 'attacker' ? 'VICTORY' : 'DEFEAT'} in ${r.rounds.length} rounds</div>
    <table style="width:100%;font-size:12px"><tr><td></td>${TROOP_CLASSES.map((c) => `<td>${c}</td>`).join('')}</tr>${row('You', r.attackerStart, r.attackerEnd)}${row('Enemy', r.defenderStart, r.defenderEnd)}</table>
    <div class="meta">Power ${fmtNum(r.attackerPower)} vs ${fmtNum(r.defenderPower)}</div></div></div>`;
}

// ---------------- Expeditions ----------------
export function expeditionsView(s: GameState, ui: UiState): string {
  const spriteFor: Record<string, string> = { eel_swarm: 'beast_eel', brine_crab: 'beast_crab', carved_sentinel: 'guardian_sentinel', trench_leviathan: 'beast_leviathan', sanctum_colossus: 'guardian_colossus' };
  return `<h2>Expeditions</h2><p class="sub">Hunt abyssal beasts and topple stone guardians for resources, hero shards, keys and season-pass XP.</p>
    <div class="grid">${EXPEDITIONS.map((e) => {
      const ep = armyPower(e.enemy, { tier: e.enemyTier, attackPct: 0, defensePct: 0, hpPct: 0 });
      const rewards = [...RESOURCE_IDS.filter((r) => e.reward[r]).map((r) => `${fmtNum(e.reward[r]!)} ${RESOURCES[r].short}`), e.reward.heroShards ? `${e.reward.heroShards} shards` : '', e.reward.keys ? `${e.reward.keys} 🗝` : '', `${e.reward.passXp} pass XP`].filter(Boolean);
      return `<div class="tile-card" style="${ui.selectedExp === e.id ? 'border-color:var(--glow)' : ''}"><header><img src="${sprite(spriteFor[e.id])}" alt=""><div><h4>${esc(e.name)}</h4><div class="meta">${e.kind === 'beast' ? 'Abyssal beast' : 'Stone guardian'} · power ${fmtNum(ep)}</div></div></header>
        <div class="meta">${esc(e.description)}</div><div class="chips">${rewards.map((r) => `<span>${r}</span>`).join('')}</div>
        <div class="meta">Travel ${fmtTime(e.travel)} each way</div>
        <button class="btn sm ${ui.selectedExp === e.id ? 'glow' : 'ghost'}" data-act="selexp" data-v="${e.id}">${ui.selectedExp === e.id ? '✓ Target selected' : 'Select target'}</button></div>`;
    }).join('')}</div>
    ${marchComposer(s, ui, 'launchexp', ui.selectedExp)}
    ${reportHtml(s.lastReport ?? null)}`;
}

// ---------------- World map ----------------
export function mapView(s: GameState, ui: UiState): string {
  const w = s.world;
  const allianceColor = (o: string) => o === 'player' ? w.playerAlliance.color : w.alliances.find((a) => a.id === o)?.color;
  const glyph: Record<string, string> = { vent: '♨', ruin: '⌂', sanctum: '✦', home: '◉', rival: '⚑', trench: '' };
  const cells = w.tiles.map((t) => {
    const oc = t.owner !== 'neutral' ? allianceColor(t.owner) : null;
    return `<button class="cell ${t.kind} ${ui.selectedTile === t.id ? 'sel' : ''}" data-act="seltile" data-v="${t.id}" title="${esc(t.name)}">
      ${oc ? `<span class="own" style="--oc:${oc}"></span>` : ''}<span class="glyph">${glyph[t.kind]}</span>${t.level ? `<span>L${t.level}</span>` : ''}</button>`;
  }).join('');
  const t = ui.selectedTile ? tileById(w, ui.selectedTile) : null;
  let detail = `<div class="card"><h3>Territory</h3><p class="meta">Select a thermal vent, ruin or the Central Sanctum. Held sites pay hourly income to Brass Tide and must be defended from rival raids.</p>
    <dl class="kv"><dt>Held by Brass Tide</dt><dd>${ownedVents(w).length} sites</dd><dt>Sanctum unlock</dt><dd>${ownedVents(w).length}/${SANCTUM_REQUIRED_VENTS} sites</dd></dl></div>`;
  if (t) {
    const chk = canAttackTile(w, t);
    const ownerName = t.owner === 'player' ? `[${w.playerAlliance.tag}] ${w.playerAlliance.name}` : t.owner === 'neutral' ? 'Unclaimed (feral garrison)' : (() => { const a = w.alliances.find((x) => x.id === t.owner)!; return `[${a.tag}] ${a.name}`; })();
    const gp = armyPower(t.garrison, { tier: t.garrisonTier, attackPct: 0, defensePct: 0, hpPct: 0 });
    detail = `<div class="card"><h3>${esc(t.name)}${t.level ? ` · Lv ${t.level}` : ''}</h3><dl class="kv"><dt>Holder</dt><dd>${esc(ownerName)}</dd>
      <dt>Garrison</dt><dd>${squadSize(t.garrison)} (T${t.garrisonTier}) · ⚔ ${fmtNum(gp)}</dd>
      ${RESOURCE_IDS.filter((r) => t.income[r]).map((r) => `<dt>${RESOURCES[r].short} income</dt><dd>+${fmtNum(t.income[r]!)}/h</dd>`).join('')}
      ${t.kind !== 'home' ? `<dt>Travel</dt><dd>${fmtTime(travelSeconds(w, t))}</dd>` : ''}</dl></div>
      ${t.kind === 'home' || t.kind === 'trench' ? '' : marchComposer(s, ui, 'attacktile', t.id, chk.ok ? undefined : chk.reason)}`;
  }
  const legend = [{ c: w.playerAlliance.color, n: `[${w.playerAlliance.tag}] ${w.playerAlliance.name} (you)` }, ...w.alliances.map((a) => ({ c: a.color, n: `[${a.tag}] ${a.name}` }))];
  return `<h2>Trench Map</h2><p class="sub">Alliance territory war over thermal vents, carved ruins and the Central Sanctum. ♨ vent · ⌂ ruin · ✦ sanctum · ◉ your dominion · ⚑ rival stronghold</p>
    <div class="map-wrap"><div><div class="map" style="grid-template-columns:repeat(${w.size},1fr)">${cells}</div>
    <div class="legend">${legend.map((l) => `<span style="--c:${l.c}">${esc(l.n)}</span>`).join('')}</div>${reportHtml(s.lastReport ?? null)}</div><div>${detail}</div></div>`;
}

// ---------------- Store ----------------
function grantLabel(g: Grant): string {
  switch (g.type) {
    case 'gems': return `${fmtNum(g.amount)} ◆`;
    case 'resources': return RESOURCE_IDS.filter((r) => g.bag[r]).map((r) => `${fmtNum(g.bag[r]!)} ${RESOURCES[r].short}`).join(' · ');
    case 'speedupMinutes': return `${fmtTime(g.amount * 60)} speed-ups`;
    case 'abyssKeys': return `${g.amount} 🗝 keys`;
    case 'heroShards': return `${g.amount} ${g.heroId === 'universal' ? 'universal' : HERO_BY_ID[g.heroId].name.split(' ')[0]} shards`;
    case 'vipPoints': return `${g.amount} VIP pts`;
    case 'secondBuilder': return g.days === 'permanent' ? 'Permanent 2nd builder' : `2nd builder ${g.days}d`;
    case 'monthlyCard': return `${g.days}-day supply card`;
    case 'seasonPass': return g.tier === 'elite' ? 'Premium pass +10 levels' : 'Premium pass track';
  }
}

export function storeView(s: GameState, ui: UiState, store: StoreService): string {
  const lvl = vipLevel(s.vipPoints), perks = vipPerks(s), nxt = nextVipTier(s.vipPoints);
  const cats: { id: StoreCategory | 'all'; n: string }[] = [
    { id: 'all', n: 'All' }, { id: 'featured', n: 'Featured' }, { id: 'builder', n: 'Builder' }, { id: 'monthly', n: 'Monthly Card' },
    { id: 'pass', n: 'Season Pass' }, { id: 'heroes', n: 'Hero Keys & Shards' }, { id: 'speedups', n: 'Speed-ups' }, { id: 'gems', n: 'Tide Gems' }, { id: 'resources', n: 'Resources' },
  ];
  const offers = store.listOffers(s).filter((o) => ui.storeCat === 'all' || o.category === ui.storeCat);
  const pl = passLevel(s.seasonPass.xp);
  const passXpInLevel = s.seasonPass.xp - pl * XP_PER_LEVEL;
  const vip = `<div class="card"><h3>VIP ${lvl}</h3><div class="vip-bar"><div class="bar grow"><div style="width:${nxt ? Math.min(100, ((s.vipPoints - VIP_TIERS[lvl].pointsRequired) / (nxt.pointsRequired - VIP_TIERS[lvl].pointsRequired)) * 100) : 100}%"></div></div>
    <span class="meta">${fmtNum(s.vipPoints)}${nxt ? ` / ${fmtNum(nxt.pointsRequired)}` : ''} pts</span></div>
    <div class="meta mt">Build +${perks.buildSpeedPct}% · Research +${perks.researchSpeedPct}% · Train +${perks.trainSpeedPct}% · Production +${perks.productionPct}% · Free finish ≤${perks.freeFinishMinutes}m · +${perks.dailyGems} ◆/day · +${perks.extraMarchSlots} march slots</div>
    ${nxt ? `<div class="meta">Next (VIP ${nxt.level}): Build +${nxt.buildSpeedPct}%, Free finish ≤${nxt.freeFinishMinutes}m, +${nxt.dailyGems} ◆/day</div>` : ''}</div>`;
  const monthly = `<div class="card"><h3>Monthly Supply Card</h3>${monthlyCardActive(s) ? `<div class="meta">Active · ${Math.ceil((s.monthlyCard.until - s.now) / 86_400_000)} days left · ${s.monthlyCard.lastClaimDay === dayIndex(s.now) ? 'claimed today' : 'reward ready'}</div>` : '<div class="meta">Inactive</div>'}
    ${canClaimMonthly(s) ? '<button class="btn sm glow mt" data-act="claimmonthly">Claim today</button>' : ''}</div>`;
  const pass = `<div class="card"><h3>Trench Season Pass · S${s.seasonPass.season} ${s.seasonPass.premium ? '<span class="tag badge">Premium</span>' : ''}</h3>
    <div class="vip-bar"><b>Lv ${pl}/${PASS_LEVELS}</b><div class="bar grow"><div style="width:${pl >= PASS_LEVELS ? 100 : passXpInLevel}%"></div></div><span class="meta">${pl >= PASS_LEVELS ? 'MAX' : `${passXpInLevel}/${XP_PER_LEVEL} XP`}</span></div>
    <div class="pass-track mt">${PASS_TRACK.slice(0, 15).map((p) => {
      const reached = pl >= p.level, cf = s.seasonPass.claimedFree.includes(p.level), cp = s.seasonPass.claimedPremium.includes(p.level);
      return `<div class="pass-lv ${reached ? 'reached' : ''}"><b>Lv ${p.level}</b>
        <span>${p.free.map(grantLabel).join(', ')}</span><button class="btn sm ghost" data-act="passclaim" data-v="${p.level}" data-track="free" ${reached && !cf ? '' : 'disabled'}>${cf ? '✓' : 'Free'}</button>
        <span style="color:var(--brass-hi)">${p.premium.map(grantLabel).join(', ')}</span><button class="btn sm" data-act="passclaim" data-v="${p.level}" data-track="premium" ${reached && !cp && s.seasonPass.premium ? '' : 'disabled'}>${cp ? '✓' : s.seasonPass.premium ? 'Claim' : '🔒'}</button></div>`;
    }).join('')}</div><div class="meta mt">Earn pass XP from construction, research, training, expeditions and territory captures. Showing levels 1–15 of ${PASS_LEVELS}.</div></div>`;
  return `<h2>Abyssal Exchange</h2><p class="sub">Store architecture demo — purchases run through the mock payment provider (no real charges). Real money adds VIP points.</p>
    <div class="map-wrap" style="grid-template-columns:minmax(0,1fr) 340px"><div>
      <div class="store-cats">${cats.map((c) => `<button data-act="storecat" data-v="${c.id}" class="${ui.storeCat === c.id ? 'active' : ''}">${c.n}</button>`).join('')}</div>
      <div class="grid">${offers.map((o) => {
        const rem = purchasesRemaining(s, o);
        return `<div class="offer">${o.badge ? `<span class="tag badge">${esc(o.badge)}</span>` : ''}<h4>${esc(o.name)}</h4><p>${esc(o.description)}</p>
          <div class="grants">${o.grants.map((g) => `<span>${grantLabel(g)}</span>`).join('')}</div>
          ${o.limit ? `<div class="meta">${rem === Infinity ? '' : `${rem}/${o.limit.count} left (${o.limit.window})`}</div>` : ''}
          <button class="btn ${o.price.kind === 'gems' ? 'glow' : ''}" data-act="buy" data-v="${o.sku}" ${rem > 0 ? '' : 'disabled'}>${store.displayPrice(o)}</button></div>`;
      }).join('') || '<p class="meta">Nothing here right now.</p>'}</div>
    </div><div class="side">${vip}${monthly}${s.secondBuilderUntil === PERMANENT ? '' : ''}</div></div>
    <div class="mt">${pass}</div>
    <p class="meta mt">Catalog: ${CATALOG.length} SKUs. Purchase records: ${s.purchases.length}.</p>`;
}
