/** Every pop-up: picks the body for the open modal and wraps it in the shared frame. */
import { PUSH_CATEGORIES, pushPrefs } from '../platform/push';
import { gfxMode } from '../utils/gfx';
import { mailModal } from './mail';
import { passModal } from './abyssalpass';
import { avatarModal, avatarQueueModal, cropModal } from './avatarpick';
import { resupplyModal } from './catchup';
import { sfxOn, ambienceOn, ambienceVolume, effectsVolume } from '../platform/sfx';
import { hapticsOn, hapticsSupported } from '../platform/haptics';
import { truceModal } from './territory';
import { isNativeApp } from '../platform/native';
/** Must match the server's DELETE_CONFIRM (server/src/social.ts). */
export const DELETE_WORD = 'DELETE';
import { stormModal } from './stormui';
import { skinModal } from './skinview';
import { firstPackModal } from './loopsui';
import { INTRO_LORE, INTRO_STORY } from '../data/content';
import { BIOME_BY_ID, fieldById } from '../core/biomes';
import { NODE_NAME } from '../core/gather';
import { toCoord } from '../core/mapgeo';
import { findTagsModal, oddsTable, scanResultsModal } from './relay';
import { type GameState } from '../core/state';
import { type StoreService } from '../monetization/store';
import { artThumb } from './dome';
import { profileCard } from './citadel';
import { reportView, reportsList } from './command';
import { veilModal, veilOverwriteModal, veilShatterModal } from './veil';
import { breachModal, breachNoticeModal } from './breach';
import { foeFleetModal } from './foefleet';
import { cmdRankModal, signinModal, welcomeModal } from './engage';
import { BETA_LANGS, LANGS, READY_LANGS, getLang, t } from '../platform/i18n';
import { musicOn, musicVolume } from '../platform/audio';
import { notificationsEnabled } from '../platform/notify';
import { esc, sprite } from './html';
import * as Pf from '../core/profile';
import { enforcerKeyModal, enforcerModal, metricsModal } from './profile';
import { legalLinks } from './common';
import { batteryModal, radarModal } from './mapview';
import { previewModal } from './baseview';
import { lazyHtml } from './lazy';
import type { UiState } from './types';
import { crewModal } from './crew';
import { getResModal } from './getres';
import { a11y } from '../platform/a11y';

// ---------------- Modals ----------------
/** Everything on the Settings page: audio and haptics, the commander's name, language, the account and the legal links. */
/** `bare`: without the commander card and the name field, for the Commander screen, which shows both itself. */
export function settingsBody(s: GameState, ui: UiState, canInstall: boolean, bare = false): string {
  const slider = (act: string, v: number, label: string) => `<label class="set-vol"><span>${esc(label)}</span><input type="range" min="0" max="100" step="5" value="${Math.round(v * 100)}" data-input="${act}" aria-label="${esc(label)} volume"><b>${Math.round(v * 100)}</b></label>`;
  const tog = (act: string, on: boolean, label: string, help = '') => `<label class="toggle"><input type="checkbox" data-input="${act}" ${on ? 'checked' : ''}><span><b>${esc(label)}</b>${help ? `<small>${esc(help)}</small>` : ''}</span></label>`;
  return `${bare ? '' : profileCard(s)}
      <h3 class="set-h">Audio &amp; Haptics</h3>${tog('music', musicOn(), t('settings.music'), 'Slow, beatless theme for the Home Dome and the Trench Map; it ducks under battles and sonar alerts')}${tog('sfx', sfxOn(), 'Combat & Sonar SFX', 'Sonar pings when a hostile fleet locks on, and the dive boom as a fight opens')}${tog('ambience', ambienceOn(), 'Underwater ambience', 'The deep around you: water, the Dome’s hum, bubbles, hull creaks and distant creatures')}
      <div class="set-vols">${slider('musicvol', musicVolume(), 'Music')}${slider('ambvol', ambienceVolume(), 'Ambience')}${slider('fxvol', effectsVolume(), 'Effects')}</div>${tog('haptics', hapticsOn(), 'Haptic Vibration', hapticsSupported() ? 'Short buzzes for a sonar lock and a fight opening' : 'This device or browser cannot vibrate: the setting is kept for when it can')}${isNativeApp() ? '' : tog('notify', notificationsEnabled(), t('settings.notify'), t('settings.notifyHelp'))}
      ${bare ? '' : `<label class="toggle"><span><b>Commander name</b><small>${Pf.NAME_RULE}</small></span><input class="txt" data-input="f-rename" maxlength="${Pf.NAME_MAX}" value="${esc(ui.forms.rename || s.commander)}"><button class="btn sm" data-act="rename">Save</button></label>`}
      ${((langs) => langs.length > 1 ? `<label class="toggle"><span><b>${t('settings.lang')}</b></span><select data-input="lang">${langs.map((l) => `<option value="${l.id}" ${getLang() === l.id ? 'selected' : ''}>${l.name}${BETA_LANGS.includes(l.id) ? ' (beta)' : ''}</option>`).join('')}</select></label>` : '')(ui.dev ? LANGS : LANGS.filter((l) => READY_LANGS.includes(l.id)))}
      <h3 class="set-h">Trench &amp; Account</h3>
      <label class="toggle"><span><b>Trench</b><small>Trench #${s.trench ?? 1} · ${esc(trenchStatus(s.trench ?? 1).label)}</small></span><button class="btn sm" data-act="trenchsel">Change</button></label>
      ${ui.net ? '' : `<label class="toggle"><span><b>Save Backup</b><small>Copy a save code to keep, or paste one to restore this commander</small></span><span class="set-pair"><button class="btn sm" data-act="saveexport">Export</button><button class="btn sm ghost" data-act="saveimport">Import</button></span></label>`}
      <label class="toggle"><span><b>Restore Purchases</b><small>Bring back packs bought on this account (App Store, Google Play or card)</small></span><button class="btn sm" data-act="restore">Restore</button></label>
      <h3 class="set-h">Notifications</h3>
      ${PUSH_CATEGORIES.map((c) => tog(`push-${c.id}`, pushPrefs()[c.id], c.name, c.help)).join('')}
      <h3 class="set-h">Accessibility</h3>
      <div class="set-seg" role="radiogroup" aria-label="Text size">${(['normal', 'large', 'larger'] as const).map((m) => `<button class="${a11y().text === m ? 'on' : ''}" data-act="a11ytext" data-v="${m}" role="radio" aria-checked="${a11y().text === m}"><b>${m === 'normal' ? 'Text A' : m === 'large' ? 'Text A+' : 'Text A++'}</b><small>${m === 'normal' ? 'Standard' : m === 'large' ? '12% larger' : '25% larger'}</small></button>`).join('')}</div>
      <label class="toggle"><input type="checkbox" data-input="a11ymotion" ${a11y().motion ? 'checked' : ''}><span><b>Reduce motion</b><small>Turns off decorative animation and screen transitions</small></span></label>
      <label class="toggle"><input type="checkbox" data-input="a11ycontrast" ${a11y().contrast ? 'checked' : ''}><span><b>High contrast</b><small>Brighter secondary text and stronger outlines</small></span></label>
      <h3 class="set-h">Graphics &amp; Performance</h3>
      <div class="set-seg" role="radiogroup" aria-label="Graphics">${(['saver', 'balanced', 'high'] as const).map((m) => `<button class="${gfxMode() === m ? 'on' : ''}" data-act="gfx" data-v="${m}" role="radio" aria-checked="${gfxMode() === m}"><b>${m === 'balanced' ? 'Balanced' : m === 'high' ? 'High' : 'Battery Saver'}</b><small>${m === 'balanced' ? 'Cooler, smoother · 1.5× sharpness' : m === 'high' ? 'Sharpest · 2× sharpness' : 'Coolest · still dome skins'}</small></button>`).join('')}</div>
      ${ui.net ? `<label class="toggle"><span><b>Account recovery</b><small>Save a code so you can get this account back on a new phone or browser</small></span><button class="btn sm" data-act="recovery">Open</button></label>` : ''}
      ${isNativeApp() ? '' : `<div class="mt">${canInstall ? `<button class="btn glow" data-act="install">${t('settings.install')}</button>` : `<p class="meta">${t('settings.installed')}</p>`}</div>`}
      ${ui.dev ? `<p class="meta mt">Region: ${esc(s.compliance.region)} · Pop-up cap ${s.compliance.popupDailyCap}/day · Save v${s.version}</p>` : ''}${ui.net?.userId ? `<p class="meta mt">Player ID ${esc(ui.net.userId)}</p>` : ''}
      ${ui.net ? `<label class="toggle"><span><b>Delete account</b><small>Erase this account and everything in it for good</small></span><button class="btn sm danger" data-act="delacct">Delete</button></label>` : ''}
      ${legalLinks()}`;
}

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
  else if (m.kind === 'recruit') body = scanResultsModal(s, m.key, m.results, m.at ?? 0);
  else if (m.kind === 'findtags') body = findTagsModal(s, m.heroId);
  else if (m.kind === 'report' && s.reports?.[0]) body = reportView(s, s.reports[0]);
  else if (m.kind === 'reports') body = reportsList(s);
  else if (m.kind === 'reportview') { const r = s.reports?.find((x) => x.id === m.id); body = r ? reportView(s, r) : reportsList(s); }
  else if (m.kind === 'playback') { const r = s.reports?.find((x) => x.id === m.id), round = m.round, speed = m.speed; body = r ? lazyHtml('screens', (M) => M.playbackModal(s, r, round, speed)) : ''; }
  else if (m.kind === 'xsquad') { const d = m.draft, p = m.pick, g = m.g, tg = m.target; body = lazyHtml('screens', (M) => M.squadModal(s, d, p, g, tg)); }
  else if (m.kind === 'xreward') { const t = m.title, gr = m.grants, n = m.note, tg = m.tag, ch = m.chest, pt = m.pts; body = lazyHtml('screens', (M) => M.rewardModal(t, gr, n, tg, ch, pt)); }
  else if (m.kind === 'biome') body = biomeCard(m.id);
  else if (m.kind === 'intro' && (m.step ?? 0) < INTRO_STORY.length) body = introPanel(m.step ?? 0);
  else if (m.kind === 'intro') body = `<div class="intro"><span class="intro-core" style="${artThumb('p_magmacore')}" aria-hidden="true"></span><h2>Abysmal Dominion</h2>${INTRO_LORE.map((l) => `<p>${esc(l)}</p>`).join('')}<button class="btn big intro-cta" data-act="closemodal">${t('intro.begin')}</button>${legalLinks('By playing you agree to our')}</div>`;
  else if (m.kind === 'settings') body = `<h2>${t('settings.title')}</h2>${settingsBody(s, ui, m.canInstall)}`;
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
  else if (m.kind === 'skin') body = skinModal(s, store, m.id);
  else if (m.kind === 'firstpack') body = firstPackModal(s, store);
  else if (m.kind === 'packitem') { const id = m.id, n = m.n, q = m.q; body = lazyHtml('screens', (M) => M.packModal(s, id, n, q)); if (!body) return ''; }
  else if (m.kind === 'radar') body = radarModal(s);
  else if (m.kind === 'veil') body = veilModal(s, store);
  else if (m.kind === 'veilconfirm') body = veilOverwriteModal(s, m.tier);
  else if (m.kind === 'veilshatter') body = veilShatterModal();
  else if (m.kind === 'truceconfirm') body = truceModal(m.tag);
  else if (m.kind === 'resupply') body = resupplyModal(s);
  else if (m.kind === 'info') { const k = m.key; body = lazyHtml('screens', (M) => M.infoModal(s, k)); }
  else if (m.kind === 'sheet') { const k = m.key; body = lazyHtml('screens', (M) => M.sheetModal(s, ui, k)); }
  else if (m.kind === 'foefleet') body = foeFleetModal(s, m.id);
  else if (m.kind === 'signin') body = signinModal(s);
  else if (m.kind === 'cmdrank') body = cmdRankModal(s);
  else if (m.kind === 'abyssalpass') body = passModal(s);
  else if (m.kind === 'mail') body = mailModal(s, m.tab);
  else if (m.kind === 'trench') body = trenchModal(s);
  else if (m.kind === 'savecode') body = saveCodeModal(m.code, m.mode, m.err);
  else if (m.kind === 'welcomeback') body = welcomeModal(m.w);
  else if (m.kind === 'breach') body = breachModal(s);
  else if (m.kind === 'breachnotice') body = breachNoticeModal(s);
  else if (m.kind === 'avatar') body = avatarModal(s, !!ui.net);
  else if (m.kind === 'avatarcrop') body = cropModal();
  else if (m.kind === 'avatarqueue') body = avatarQueueModal(m.list);
  else if (m.kind === 'enforcer') body = enforcerModal(s, ui.net?.userId ?? null);
  else if (m.kind === 'metrics') body = metricsModal(m.report, m.error);
  else if (m.kind === 'enforcerkey') body = enforcerKeyModal(ui);
  else if (m.kind === 'storm') body = stormModal(s, store, !!ui.dev);
  else if (m.kind === 'crew') body = crewModal(s);
  else if (m.kind === 'getres') body = getResModal(s, m.plot);
  else if (m.kind === 'odds') body = `<h2>Published Odds · Sonar Relay</h2><h3>Standard Relay Beacon</h3>${oddsTable('silver')}<h3>Deep-Pulse Relay Beacon</h3>${oddsTable('gold')}`;
  // The Battle Log keeps its scroll position when the app re-renders under it.
  const keep = m.kind === 'reportview' ? ` data-keep="log-${esc(m.id)}"` : m.kind === 'report' ? ' data-keep="log-latest"' : '';
  return `<div class="modal-back" data-act="closemodal"><div class="modal ${m.kind}" data-stop${keep}><button class="modal-x" data-act="closemodal" aria-label="Close">✕</button>${body}</div></div>`;
}

// ---------------- Trench selector & save codes ----------------
export const TRENCHES = [1, 2, 3, 4];
/** Each Trench's population, from the server list (simulated offline). */
export function trenchStatus(n: number): { label: string; cls: string; pop: number } {
  const pop = [9200, 7400, 5100, 1400][n - 1] ?? 3000;
  return pop > 9000 ? { label: 'Crowded', cls: 'full', pop } : pop > 6000 ? { label: 'Busy', cls: 'busy', pop } : pop > 2500 ? { label: 'Smooth', cls: 'ok', pop } : { label: 'New', cls: 'new', pop };
}
export function trenchModal(s: GameState): string {
  const cur = s.trench ?? 1;
  return `<div class="info-sheet tz"><h2>Choose your Trench</h2><p class="meta">Each Trench is its own server and map. Your Trench fights the paired one in Trench vs Trench.</p>
    <div class="tz-list">${TRENCHES.map((n) => { const st = trenchStatus(n); return `<button class="tz-row${n === cur ? ' on' : ''}" data-act="settrench" data-v="${n}" ${n === cur ? 'disabled' : ''}><b>Trench #${n}</b><span class="tz-pop ${st.cls}"><i></i>${st.label}</span><small>${st.pop.toLocaleString('en-US')} commanders</small>${n === cur ? '<em>HOME</em>' : ''}</button>`; }).join('')}</div>
    <p class="meta">On launch day a new Trench moves you with a fresh dome; until sign-in arrives this sets the Trench you fight for.</p></div>`;
}
export function saveCodeModal(code: string | null, mode: 'export' | 'import', err = ''): string {
  return mode === 'export'
    ? `<div class="info-sheet sv"><h2>Save Backup</h2><p class="meta">Keep this code somewhere safe. Paste it into Import on any device to restore this commander.</p><textarea class="sv-code" readonly data-input="sv-code">${esc(code ?? '')}</textarea><button class="btn glow" data-act="savecopy">COPY CODE</button></div>`
    : `<div class="info-sheet sv"><h2>Restore a Save</h2><p class="meta">Paste a save code. This replaces the commander on this device.</p><textarea class="sv-code" data-input="sv-import" placeholder="Paste your code here">${esc(code ?? '')}</textarea>${err ? `<p class="sv-err">${esc(err)}</p>` : ''}<button class="btn glow" data-act="saveimportgo">RESTORE</button></div>`;
}

/**
 * The opening story: eight painted panels, one line each. Tap to go on; Skip goes straight to the title card (the
 * old lore and the Begin button), which follows the last panel too.
 */
function introPanel(step: number): string {
  const n = INTRO_STORY.length;
  return `<div class="intro-story" data-act="introstep" data-v="next" style="--ip:url('${sprite(`intro/intro_0${step + 1}.webp`)}')">
    <div class="is-dots" aria-hidden="true">${INTRO_STORY.map((_, i) => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</div>
    <button class="is-skip" data-act="introstep" data-v="skip">Skip</button>
    <p class="is-line">${esc(INTRO_STORY[step])}</p>
    <span class="is-next">${step < n - 1 ? 'Tap to continue' : 'Tap to begin'}</span></div>`;
}

/** A biome field's card (tap its name on the Trench Map): its painting, what grows there and where it is. */
function biomeCard(id: string): string {
  const f = fieldById(id); if (!f) return '<p class="meta">Unknown region.</p>';
  const b = BIOME_BY_ID[f.biome], c = toCoord(f.x, f.y);
  return `<div class="biome-card"><div class="bc-head" style="--bh:url('${sprite(`biomes/${b.id}_header.webp`)}')"><h2>${esc(b.name)}</h2><small>(${c.X}, ${c.Y})</small></div>
    <p>${esc(b.blurb)}</p>
    <div class="bc-row"><img src="${sprite(`biomes/${b.id}_node.webp`)}" alt="" draggable="false"><span><b>${esc(b.nodeName)}</b><small>${esc(NODE_NAME[b.node])}s here wear the region's look. Yields are the same as anywhere in this depth ring.</small></span></div>
    <div class="bc-row"><img src="${sprite(`biomes/${b.id}_creature.webp`)}" alt="" draggable="false"><span><b>${esc(b.creature)}</b><small>Lives in these waters. Harmless to fleets.</small></span></div>
    <div class="bc-props">${[1, 2, 3].map((k) => `<img src="${sprite(`biomes/${b.id}_prop${k}.webp`)}" alt="" draggable="false">`).join('')}</div>
    <button class="btn" data-act="closemodal">Close</button></div>`;
}
