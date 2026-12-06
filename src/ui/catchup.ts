/** The Re-Supply Catch-Up Crate modal and the Stratum & Dome Milestones card (core/catchup.ts). */
import * as Cu from '../core/catchup';
import { DAY, type GameState } from '../core/state';
import { veiled } from '../core/veil';
import { chips } from './common';
import { esc, uiSprite } from './html';
import { fmtNum } from '../core/format';
const MS_BADGE: Record<Cu.MilestoneGroup, string> = { stratum: 'sublevel', dome: 'magmacore', covenant: 'covenant' };

/** Set while the lid-lift plays after the player taps claim, so a re-render mid-animation keeps the crate open. */
export const resupplyAnim = { opening: false };

export function resupplyModal(s: GameState): string {
  const c = s.resupply;
  if (!c) return '<div class="rs-wrap"><h2>Re-Supply Crate</h2><p class="meta">Already opened.</p><button class="btn" data-act="closemodal">Close</button></div>';
  const days = Math.max(1, Math.floor(c.awayMs / DAY));
  const hits = [c.raids ? `${c.raids} raid${c.raids > 1 ? 's' : ''} breached your Home Dome` : '', c.freighterRaids ? `${c.freighterRaids} Sunken Freighter ambush${c.freighterRaids > 1 ? 'es' : ''}` : ''].filter(Boolean);
  const up = veiled(s);
  return `<div class="rs-wrap">
    <div class="rs-crate${resupplyAnim.opening ? ' opened' : ''}" aria-hidden="true"><img class="rs-shut" src="${uiSprite('crate_closed')}" alt="" draggable="false"><img class="rs-open" src="${uiSprite('crate_open')}" alt="" draggable="false"></div>
    <h2>Re-Supply Catch-Up Crate</h2>
    <p class="rs-away">Welcome back, Commander. You were away <b>${days} day${days > 1 ? 's' : ''}</b>.${hits.length ? ` While you were gone: ${esc(hits.join(' and '))}. The Covenant packed extra to get you moving.` : ' The Covenant kept your berth warm.'}</p>
    <div class="rs-grants">${chips(c.grants)}</div>
    <div class="rs-veil"><b>+ 8-hour Ghost Veil</b><small>${up ? 'A Ghost Veil is already up: this one goes to your inventory.' : 'Raise it now as a buffer while you rebuild, or keep it for later. Attacking another commander shatters it.'}</small></div>
    <div class="rs-acts">${up ? '' : `<button class="btn glow" data-act="resupplyclaim" data-v="veil"${resupplyAnim.opening ? ' disabled' : ''}>CLAIM &amp; RAISE GHOST VEIL</button>`}
      <button class="btn${up ? ' glow' : ' ghost'}" data-act="resupplyclaim" data-v=""${resupplyAnim.opening ? ' disabled' : ''}>${up ? 'CLAIM CRATE' : 'CLAIM · KEEP THE VEIL'}</button></div></div>`;
}

export function milestonesCard(s: GameState): string {
  const groups = (['stratum', 'dome', 'covenant'] as const).map((g) => {
    const list = Cu.MILESTONES.filter((m) => m.group === g);
    // Show what is claimable, then the next one to reach, then the rest folded behind a count.
    const open = list.filter((m) => !Cu.milestoneClaimed(s, m.id));
    const shown = open.slice(0, 2), done = list.length - open.length;
    const rows = shown.map((m) => {
      const [a, b] = Cu.milestoneProgress(s, m), ready = Cu.milestoneReady(s, m);
      return `<div class="ms-row${ready ? ' ready' : ''}"><div class="grow"><b>${esc(m.name)}</b>${g === 'stratum' ? `<small>${esc(Cu.stratumDepth(m.need))}</small>` : ''}
          <div class="bar"><div style="width:${((a / b) * 100).toFixed(1)}%"></div></div>${chips(m.reward)}</div>
        <span class="meta">${fmtNum(a)}/${fmtNum(b)}</span><button class="btn sm${ready ? ' glow' : ''}" data-act="milestoneclaim" data-v="${m.id}" ${ready ? '' : 'disabled'}>${ready ? 'Claim' : 'Locked'}</button></div>`;
    }).join('');
    return `<div class="ms-group"><h4><img class="ms-badge" src="${uiSprite(`badge_${MS_BADGE[g]}`)}" alt="" draggable="false">${Cu.MILESTONE_GROUP_NAME[g]} <small>${done}/${list.length} claimed</small></h4>${rows || '<p class="meta">Every milestone here is claimed.</p>'}</div>`;
  }).join('');
  return `<div class="card ms-card"><h3>Stratum & Dome Milestones</h3><p class="meta">One-time bulk rewards: BioTags, Rig Plating and resource bundles.</p>${groups}</div>`;
}

export function resupplyCard(s: GameState): string {
  if (!s.resupply) return '';
  return `<div class="card rs-card"><div class="row-flex"><span class="grow"><b><img class="rs-mini" src="${uiSprite('crate_closed')}" alt="" aria-hidden="true" draggable="false">Re-Supply Catch-Up Crate</b><small class="meta"> waiting for you</small></span><button class="btn sm glow" data-act="resupply">Open</button></div></div>`;
}
