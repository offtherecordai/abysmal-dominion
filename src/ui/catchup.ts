/** The Re-Supply Catch-Up Crate modal (core/catchup.ts). The milestones list lives on the Quests tab (ui/screens.ts). */
import { DAY, type GameState } from '../core/state';
import { veiled } from '../core/veil';
import { chips } from './common';
import { esc, uiSprite } from './html';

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
