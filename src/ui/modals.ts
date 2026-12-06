/** Every pop-up: picks the body for the open modal and wraps it in the shared frame. */
import { isNativeApp } from '../platform/native';
/** Must match the server's DELETE_CONFIRM (server/src/social.ts). */
export const DELETE_WORD = 'DELETE';
import { stormModal } from './stormui';
import { INTRO_LORE } from '../data/content';
import { KEY_ODDS, PITY } from '../data/heroes';
import { type GameState } from '../core/state';
import { type StoreService } from '../monetization/store';
import { artThumb } from './dome';
import { profileCard } from './citadel';
import { reportView, reportsList } from './command';
import { heroPortrait } from './art';
import { veilModal, veilOverwriteModal, veilShatterModal } from './veil';
import { breachModal, breachNoticeModal } from './breach';
import { LANGS, READY_LANGS, getLang, t } from '../platform/i18n';
import { musicOn } from '../platform/audio';
import { notificationsEnabled } from '../platform/notify';
import { esc, sprite } from './html';
import * as Pf from '../core/profile';
import { enforcerKeyModal, enforcerModal, profileModal } from './profile';
import { legalLinks } from './common';
import { batteryModal, radarModal } from './mapview';
import { previewModal } from './baseview';
import { lazyHtml } from './lazy';
import type { UiState } from './types';

// ---------------- Modals ----------------
export function modalHtml(s: GameState, ui: UiState, store: StoreService): string {
  const m = ui.modal;
  if (!m) return '';
  let body = '';
  if (m.kind === 'offer') {
    const id = m.id;
    body = lazyHtml('store', (M) => M.offerModal(s, id, store));
    if (!body) return '';
  } else if (m.kind === 'confirmbuy') {
    const ref = m.ref, offer = !!m.offer;
    body = lazyHtml('store', (M) => M.confirmBuyModal(s, ref, offer, store));
    if (!body) return '';
  } else if (m.kind === 'preview') body = previewModal(s);
  else if (m.kind === 'beacon') body = lazyHtml('screens', (M) => M.beaconModal(s, ui));
  else if (m.kind === 'recruit') body = `<h2>Recruitment</h2><div class="recruit-results">${m.results.map((r) => `<div class="rr rar-${r.rarity}">${r.id ? heroPortrait(r.id, 'rr-img') : `<img src="${sprite(r.sprite)}" alt="">`}<b>${esc(r.name)}</b><span>${r.rarity.toUpperCase()}${r.pity ? ' · PITY' : ''}</span><span class="meta">${r.dup ? `+${r.signatures} Bio-Signatures` : 'NEW!'}</span></div>`).join('')}</div><button class="btn big mt" data-act="beacon">📡 Back to the Beacon</button>`;
  else if (m.kind === 'report' && s.reports?.[0]) body = reportView(s, s.reports[0]);
  else if (m.kind === 'reports') body = reportsList(s);
  else if (m.kind === 'reportview') { const r = s.reports?.find((x) => x.id === m.id); body = r ? reportView(s, r) : reportsList(s); }
  else if (m.kind === 'playback') { const r = s.reports?.find((x) => x.id === m.id), round = m.round, speed = m.speed; body = r ? lazyHtml('screens', (M) => M.playbackModal(s, r, round, speed)) : ''; }
  else if (m.kind === 'xsquad') { const d = m.draft, p = m.pick, g = m.g, tg = m.target; body = lazyHtml('screens', (M) => M.squadModal(s, d, p, g, tg)); }
  else if (m.kind === 'xreward') { const t = m.title, gr = m.grants, n = m.note; body = lazyHtml('screens', (M) => M.rewardModal(t, gr, n)); }
  else if (m.kind === 'intro') body = `<div class="intro"><span class="intro-core" style="${artThumb('p_magmacore')}" aria-hidden="true"></span><h2>Abysmal Dominion</h2>${INTRO_LORE.map((l) => `<p>${esc(l)}</p>`).join('')}<button class="btn big intro-cta" data-act="closemodal">${t('intro.begin')}</button>${legalLinks('By playing you agree to our')}</div>`;
  else if (m.kind === 'settings') {
    const tog = (act: string, on: boolean, label: string, help = '') => `<label class="toggle"><input type="checkbox" data-input="${act}" ${on ? 'checked' : ''}><span><b>${esc(label)}</b>${help ? `<small>${esc(help)}</small>` : ''}</span></label>`;
    body = `<h2>${t('settings.title')}</h2>${profileCard(s)}
      ${tog('music', musicOn(), t('settings.music'))}${isNativeApp() ? '' : tog('notify', notificationsEnabled(), t('settings.notify'), t('settings.notifyHelp'))}
      <label class="toggle"><span><b>Commander name</b><small>${Pf.NAME_RULE}</small></span><input class="txt" data-input="f-rename" maxlength="${Pf.NAME_MAX}" value="${esc(ui.forms.rename || s.commander)}"><button class="btn sm" data-act="rename">Save</button></label>
      ${((langs) => langs.length > 1 ? `<label class="toggle"><span><b>${t('settings.lang')}</b></span><select data-input="lang">${langs.map((l) => `<option value="${l.id}" ${getLang() === l.id ? 'selected' : ''}>${l.name}</option>`).join('')}</select></label>` : '')(ui.dev ? LANGS : LANGS.filter((l) => READY_LANGS.includes(l.id)))}
      ${ui.net ? `<label class="toggle"><span><b>Account recovery</b><small>Save a code so you can get this account back on a new phone or browser</small></span><button class="btn sm" data-act="recovery">Open</button></label>` : ''}
      ${isNativeApp() ? '' : `<div class="mt">${m.canInstall ? `<button class="btn glow" data-act="install">${t('settings.install')}</button>` : `<p class="meta">${t('settings.installed')}</p>`}</div>`}
      ${ui.dev ? `<p class="meta mt">Region: ${esc(s.compliance.region)} · Pop-up cap ${s.compliance.popupDailyCap}/day · Save v${s.version}</p>` : ''}${ui.net?.userId ? `<p class="meta mt">Player ID ${esc(ui.net.userId)}</p>` : ''}
      ${ui.net ? `<label class="toggle"><span><b>Delete account</b><small>Erase this account and everything in it for good</small></span><button class="btn sm danger" data-act="delacct">Delete</button></label>` : ''}
      ${legalLinks()}`;
  }
  else if (m.kind === 'deleteacct') {
    body = `<h2>Delete account</h2>
      <p class="meta">This permanently erases your commander: your dome and everything in it, heroes, items, Crystals, unspent purchases, rankings and your place in your Covenant. If you lead a Covenant, leadership passes to its highest-ranked member. It cannot be undone, and a recovery code will no longer bring the account back.</p>
      <div class="rec-box">
        <b>Type ${DELETE_WORD} to confirm</b>
        <input class="txt rec-in" data-input="f-delconfirm" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="10" placeholder="${DELETE_WORD}" value="${esc(ui.forms.delConfirm)}">
        <div class="rec-row"><button class="btn ghost" data-act="settings">Keep my account</button><button class="btn danger" data-act="delacctgo" ${m.busy ? 'disabled' : ''}>Delete forever</button></div>
      </div>
      ${m.err ? `<p class="rec-err">${esc(m.err)}</p>` : ''}`;
  }
  else if (m.kind === 'recovery') {
    const code = m.code;
    body = `<h2>Account recovery</h2>
      <p class="meta">Your account lives on this device. If you clear the browser, reinstall or switch phones, a recovery code brings it back.</p>
      <div class="rec-box">
        <b>Your recovery code</b>
        ${code ? `<div class="rec-code" data-act="reccopy">${esc(code)}</div>
          <div class="rec-row"><button class="btn sm glow" data-act="reccopy">Copy code</button><button class="btn sm" data-act="recnew" ${m.busy ? 'disabled' : ''}>Replace code</button></div>
          <small>Keep it somewhere safe and private. Anyone who has this code can take over the account. Replacing it makes the old code stop working.</small>`
        : code === null ? `<div class="rec-row"><button class="btn glow" data-act="recnew" ${m.busy ? 'disabled' : ''}>Create recovery code</button></div><small>This account has no recovery code yet.</small>`
        : `<small>${m.err ? 'Could not reach the server.' : 'Checking…'}</small>`}
      </div>
      <div class="rec-box">
        <b>Restore an account on this device</b>
        <input class="txt rec-in" data-input="f-recover" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" placeholder="XXXXX-XXXXX-XXXXX-XXXXX" value="${esc(ui.forms.recover)}">
        <div class="rec-row"><button class="btn sm" data-act="recrestore" ${m.busy ? 'disabled' : ''}>Restore</button></div>
        <small>This device switches to the recovered account. The account it is using now is left behind unless it has its own recovery code.</small>
      </div>
      ${m.err ? `<p class="rec-err">${esc(m.err)}</p>` : ''}`;
  }
  else if (m.kind === 'gear') { const heroId = m.heroId, slot = m.slot; body = lazyHtml('screens', (M) => M.gearModal(s, heroId, slot)); }
  else if (m.kind === 'battery') body = batteryModal(s);
  else if (m.kind === 'radar') body = radarModal(s);
  else if (m.kind === 'veil') body = veilModal(s, store);
  else if (m.kind === 'veilconfirm') body = veilOverwriteModal(s, m.tier);
  else if (m.kind === 'veilshatter') body = veilShatterModal();
  else if (m.kind === 'breach') body = breachModal(s);
  else if (m.kind === 'breachnotice') body = breachNoticeModal(s);
  else if (m.kind === 'profile') body = profileModal(s, ui);
  else if (m.kind === 'enforcer') body = enforcerModal(s, ui.net?.userId ?? null);
  else if (m.kind === 'enforcerkey') body = enforcerKeyModal(ui);
  else if (m.kind === 'storm') body = stormModal(s, store, !!ui.dev);
  else if (m.kind === 'odds') body = `<h2>Published Odds</h2><table class="board"><tr><td></td><td>Rare</td><td>Epic</td><td>Mythic</td><td>Pity</td></tr>
    ${(['silver', 'gold'] as const).map((k) => `<tr><td>${k} key</td><td>${(KEY_ODDS[k].rare * 100).toFixed(1)}%</td><td>${(KEY_ODDS[k].epic * 100).toFixed(1)}%</td><td>${(KEY_ODDS[k].mythic * 100).toFixed(1)}%</td><td>${k === 'silver' ? `Epic every ${PITY.silverEpic}` : `Mythic by ${PITY.goldMythic}`}</td></tr>`).join('')}</table>
    <p class="meta mt">Heroes within a rarity are equally likely. Duplicates convert to Bio-Signatures.</p>`;
  // The Battle Log keeps its scroll position when the app re-renders under it.
  const keep = m.kind === 'reportview' ? ` data-keep="log-${esc(m.id)}"` : m.kind === 'report' ? ' data-keep="log-latest"' : '';
  return `<div class="modal-back" data-act="closemodal"><div class="modal ${m.kind}" data-stop${keep}><button class="modal-x" data-act="closemodal" aria-label="Close">✕</button>${body}</div></div>`;
}
