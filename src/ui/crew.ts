/**
 * The Crew panel (rules in core/crew.ts): who lives in the Dome and what each role does for it, morale and its
 * reasons, upkeep, and the settlement events waiting for a team.
 */
import type { GameState } from '../core/state';
import * as Cw from '../core/crew';
import { fmtNum, fmtTime } from '../core/format';
import { esc, sprite } from './html';
import { rIcons } from './compact';

const ROLE_SPRITE: Record<Cw.CrewRole, string> = { engineer: 'engineer', scientist: 'scientist', diver: 'diver', medic: 'medic', guard: 'guard', subcrew: 'diver', worker: 'worker' };
/** The crew member's idle frame from their walking sheet (9 frames in a row). */
const face = (r: Cw.CrewRole) => `<i class="cw-face" style="background-image:url('${sprite(`dome/painted/life/crew-${ROLE_SPRITE[r]}.webp`)}')"></i>`;

/** The Dome chip: population, and a pip when a job waits or a team is ready to be thanked. */
export function crewChip(s: GameState): string {
  if (!s.crew) return '';
  const c = s.crew, ready = c.events.filter((e) => e.done || (!e.until && e.kind !== 'reactor')).length + c.events.filter((e) => e.kind === 'reactor' && !e.done).length;
  return `<button class="al-chip crew-chip" data-act="crew" title="Crew: ${Cw.population(c)}/${Cw.housing(s)} · morale ${Cw.morale(s, c).value}" aria-label="Crew"><span class="al-ico">👥</span><b>${Cw.population(c)}</b>${ready ? `<i class="al-count">${ready}</i>` : ''}</button>`;
}

/** Who is hurt and when the next one is back on duty (medics speed it up). */
function sickbay(s: GameState, c: ReturnType<typeof Cw.crew>): string {
  const hurt = Cw.CREW_ROLES.filter((r) => Cw.injuredOf(c, r) > 0);
  if (!hurt.length) return '';
  const next = Cw.nextDischarge(s), medics = Cw.working(s, c, 'medic');
  return `<div class="cw-sick"><b>✚ Sickbay · ${Cw.injuredTotal(c)} injured</b><small>${hurt.map((r) => `${Cw.injuredOf(c, r)} ${esc((Cw.injuredOf(c, r) === 1 ? Cw.ROLE_INFO[r].name : Cw.ROLE_INFO[r].plural).toLowerCase())}`).join(' · ')} · no bonus until healed</small>
    <small>Next back on duty in ${fmtTime(Math.max(0, next - s.now) / 1000)}${medics ? ` · ${medics} medic${medics === 1 ? '' : 's'} treating` : ' · train a medic to heal faster'}</small></div>`;
}

export function crewModal(s: GameState): string {
  const c = Cw.crew(s), m = Cw.morale(s, c), pop = Cw.population(c), house = Cw.housing(s), ls = Cw.lifeSupport(s), mult = Cw.moraleMult(m.value);
  const roles = Cw.CREW_ROLES.map((r) => {
    const info = Cw.ROLE_INFO[r], n = c.roles[r], busy = c.busy[r], cap = Cw.roleCap(s, r), on = Cw.working(s, c, r);
    const pct = r === 'medic' ? on * info.perHead : on * info.perHead * mult;
    const cost = Cw.trainCost(s, r);
    return `<div class="cw-role">${face(r)}<div class="grow"><div class="cw-rh"><b>${info.plural}</b><span>${n}${busy ? ` <small>(${busy} away)</small>` : ''}</span></div>
      <small>${r === 'medic' ? `+${fmtNum(pct)} morale` : `+${pct.toFixed(1)}% ${info.effect}`} · counts ${Math.min(n, cap)}/${cap} (${esc(info.buildingName)} sets the cap)</small>
      ${r === 'worker' ? `<small>Free workers can be trained into specialists.</small>` : `<div class="cw-btns"><button class="btn sm cw-train" data-act="crewtrain" data-v="${r}" ${c.roles.worker - c.busy.worker > 0 ? '' : 'disabled'}>Train<small>${fmtNum(cost.orichalcum)} alloy · ${fmtNum(cost.rations)} rations</small></button><button class="btn sm ghost" data-act="crewdemote" data-v="${r}" ${n - busy > 0 ? '' : 'disabled'}>Reassign</button></div>`}</div></div>`;
  }).join('');
  const events = c.events.map((e) => {
    const d = Cw.EVENTS[e.kind], need = Object.entries(d.need) as [Cw.CrewRole, number][];
    const btn = e.kind === 'reactor' ? `<button class="btn sm glow" data-act="crewreactor" data-v="${e.id}">Re-route ⚡</button>`
      : e.done ? `<button class="btn sm glow" data-act="crewclaim" data-v="${e.id}">Claim</button>`
      : e.until ? `<span class="cw-timer">Back in <b data-until="${e.until}">${fmtTime((e.until - s.now) / 1000)}</b></span>`
      : `<button class="btn sm" data-act="crewsend" data-v="${e.id}" ${need.every(([r, k]) => c.roles[r] - c.busy[r] >= k) ? '' : 'disabled'}>Send crew</button>`;
    return `<div class="cw-ev${e.done ? ' done' : ''}"><span class="cw-ei">${d.icon}</span><div class="grow"><b>${esc(d.title)}</b><small>${esc(d.text)}</small>
      <div class="cw-need">${need.map(([r, k]) => `<span>${face(r)}${k} ${esc(k === 1 ? Cw.ROLE_INFO[r].name : Cw.ROLE_INFO[r].plural)}</span>`).join('')}${d.minutes ? `<span>⏱ ${d.minutes} min</span>` : '<span>A short conduit puzzle</span>'}</div>
      <div class="cw-rew">${rIcons(d.reward(Math.max(1, s.plots.p_magmacore?.level ?? 1)))}${e.kind === 'rescue' ? '<span>+ 2–4 castaways join</span>' : ''}</div></div>${btn}</div>`;
  }).join('');
  return `<div class="bulkhead cw-modal">
    <h2>THE CREW</h2>
    <div class="cw-top"><span><small>POPULATION</small><b>${pop}/${house}</b><em>housing</em></span><span><small>LIFE SUPPORT</small><b class="${pop > ls ? 'bad' : ''}">${pop}/${ls}</b><em>air scrubbers</em></span>
      <span><small>MORALE</small><b class="${m.value < 50 ? 'bad' : m.value >= 80 ? 'good' : ''}">${m.value}</b><em>bonuses ×${mult.toFixed(2)}</em></span><span><small>UPKEEP</small><b class="${c.fed ? '' : 'bad'}">${fmtNum(Cw.upkeep(s))}</b><em>rations / hour</em></span></div>
    <div class="cw-morale">${m.parts.map((p) => `<span class="${p.v >= 0 ? 'up' : 'down'}">${esc(p.label)} ${p.v >= 0 ? '+' : ''}${p.v}</span>`).join('')}</div>
    <p class="meta">A new worker arrives every hour while there is housing and morale is 55 or more. Rescues bring castaways. Upgrade Crew Quarters for housing and the Dome for life support.</p>
    ${sickbay(s, c)}
    <h3>SETTLEMENT EVENTS</h3>${events || '<p class="meta">All quiet. A new job turns up every few hours (never more than three, and they never expire).</p>'}
    <h3>ROLES</h3><div class="cw-roles">${roles}</div>
    <p class="meta">${c.rescued} castaway${c.rescued === 1 ? '' : 's'} rescued · ${c.resolved} crises handled</p></div>`;
}
