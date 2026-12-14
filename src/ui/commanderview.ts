/**
 * The Commander screen (tap the Power badge): the Pressure Rig bay with the exosuit and its six pieces as slot
 * cards left and right (a card opens that piece on the Pressure Rig screen; the suit opens the crest), Power and
 * Covenant, and along the bottom Skins, Fleet, Leaderboards and Settings.
 */
import * as A from '../core/actions';
import * as Rg from '../core/systems/pressureRig';
import * as C from '../core/covenant';
import { fmtNum } from '../core/format';
import { tilePos, toCoord, placeName } from '../core/mapgeo';
import { domeName, equippedBadge, equippedSkin } from '../core/profile';
import type { GameState } from '../core/state';
import { homeTile } from '../core/world';
import { TROOPS, TROOP_CLASSES, squadSize } from '../data/troops';
import { TROOP_ART } from './art';
import { subTabs } from './compact';
import { esc, sprite } from './html';
import { settingsBody } from './modals';
import { frameCards, nameFields, nameplateHtml, ownerButton, profileChips, skinCards } from './profile';
import { newRigUi, rigBay, rigPanel } from './rig';
import { avatarHtml } from './avatar';
import { ownAvatar } from '../core/avatar';
import { badgeRow } from './charter';
import { myBadges } from '../core/covorder';
import type { UiState } from './types';
import { stanceRow } from './stance';

export type CmdTab = 'rig' | 'skins' | 'fleet' | 'boards' | 'settings';

function fleetTab(s: GameState): string {
  const out = s.marches.filter((m) => m.returnAt > s.now).length;
  const rows = TROOP_CLASSES.map((c) => `<div class="crow cm-unit"><img src="${sprite(TROOP_ART[c])}" alt="" draggable="false"><b class="cr-t">${esc(TROOPS[c].name)}</b><span class="cr-n">${fmtNum(s.troops[c])}</span>${s.wounded[c] ? `<span class="cm-dmg" title="Damaged">✚ ${fmtNum(s.wounded[c])}</span>` : ''}</div>`).join('');
  return `<div class="cm-stats three"><span><small>Subs</small><b>${fmtNum(squadSize(s.troops))}</b></span><span><small>Fleets out</small><b>${out}/${A.marchSlots(s)}</b></span><span><small>Per fleet</small><b>${fmtNum(A.marchCapacity(s))}</b></span></div>
    <div class="crows">${rows}</div>
    <div class="st-card"><h3>Battle stances</h3>${stanceRow(s, 'attack')}${stanceRow(s, 'defense')}</div>
    <div class="cm-btns"><button class="btn glow" data-act="tab" data-v="barracks">DRYDOCK</button><button class="btn" data-act="gosys" data-v="vault">OBSERVATION VAULT</button></div>`;
}

/** `boards` draws the Leaderboards (they live in the lazily loaded screens module, which also holds this one). */
export function commanderView(s: GameState, ui: UiState, boards: () => string, canInstall = false): string {
  const tab: CmdTab = ui.cmdTab ?? 'skins';
  const mine = ui.net?.covenants?.mine;
  const cov = mine ? `[${mine.tag}] ${mine.name}` : !ui.net && C.inCovenant(s) ? `[${s.covenant.tag}] ${s.covenant.name}` : '—';
  const hp = tilePos(homeTile(s.world)), hc = toCoord(hp.x, hp.y), chips = profileChips(s);
  // The Rig tab shows the full Pressure Rig, so the bay is not drawn twice.
  const top = `<section class="cm-top${tab === 'rig' ? ' no-bay' : ''}">${tab === 'rig' ? '' : rigBay(s, { sel: null, act: 'cmdrig', fig: 'profcrest' })}
      <div class="cm-mid"><button class="cm-ava" data-act="avatarpick" aria-label="Change avatar">${avatarHtml(ownAvatar(s), s.commander, 'ava-l')}<em>✎</em></button><b class="cm-name">${esc(s.commander)}</b>${badgeRow(myBadges(s))}${nameplateHtml(s, 'pf-plate')}<small>(${hc.X}, ${hc.Y}) ${esc(placeName(hp.x, hp.y))}</small></div></section>
    <div class="cm-stats"><span><small>Power</small><b>${fmtNum(A.totalPower(s))}</b></span><button data-act="tab" data-v="covenant"><small>Covenant</small><b>${esc(cov)}</b></button></div>
    ${chips ? `<div class="pf-chips">${chips}</div>` : ''}${ownerButton(s)}`;
  const body = tab === 'rig' ? rigPanel(s, ui.xp?.ops.rig ?? newRigUi()) : tab === 'fleet' ? fleetTab(s) : tab === 'boards' ? boards()
    : tab === 'settings' ? `<h3 class="sect">Names</h3>${nameFields(s, ui)}${settingsBody(s, ui, canInstall, true)}`
    : `<h3 class="sect">Dome skins</h3><div class="pf-grid">${skinCards(s)}</div><h3 class="sect">Nameplate frames</h3><div class="pf-grid">${frameCards(s)}</div>
       <p class="meta">Wearing <b>${esc(equippedSkin(s).name)}</b> on <b>${esc(domeName(s))}</b> with the <b>${esc(equippedBadge(s).name)}</b> frame.</p>`;
  return `<div class="pane cpane commander"><header class="pane-head cp-head"><button class="ph-back" data-act="tab" data-v="base" title="Back to your Dominion" aria-label="Back">«</button><div class="ph-t"><h2>Commander</h2></div></header>
    <div class="pane-body cp-body" data-keep="pane">${top}<div class="cm-body">${body}</div></div>
    ${subTabs('cmdtab', tab, [['rig', 'Rig', Rg.upgradableSlots(s) > 0], ['skins', 'Skins'], ['fleet', 'Fleet'], ['boards', 'Leaderboards'], ['settings', 'Settings']])}</div>`;
}
