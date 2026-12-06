/**
 * Thermal Breach on screen: the burning-dome art that replaces your Home Dome on the Trench Map, the hull plate
 * under its nameplate, the alert chip, the silver-framed Thermal Breach Status screen (live hull gauge, burn
 * timer, Extinguish and Repair) and the system notice after a forced teleport. Rules are in core/breach.ts.
 */
import {
  BREACH_BURN_MIN, BREACH_REBUILT_HULL, breachLeft, burnRate, extinguishCost, hullFailsIn, hullPct, repairQuote, thermalBreachActive,
  type TileBreach,
} from '../core/breach';
import { fmtNum } from '../core/format';
import { MIN, type GameState } from '../core/state';
import { RESOURCES } from '../data/resources';
import { BREACH_ART, hasArt } from './art';
import { CRY, esc, sprite } from './html';
import { plumeIcon, thermalBreach } from './thermal';

export { BREACH_ART } from './art';

const pad = (n: number) => String(n).padStart(2, '0');
/** Burn time left as the gauges show it: `MM:SS`. */
export function burnClock(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${pad(Math.floor(sec / 60))}:${pad(sec % 60)}`;
}
/** Gauge colour band: sound (emerald), strained (violet), failing (magenta). */
export const hullLevel = (pct: number): 'ok' | 'warn' | 'low' => (pct >= 70 ? 'ok' : pct >= 35 ? 'warn' : 'low');

// ---------------- Trench Map ----------------
/**
 * How the breach art sits on a dome: the sprite is square, wider than the dome's own box (the jets need the room),
 * and its dome is centred a little left of and above the middle. All fractions of the sprite.
 */
export const BREACH_FIT = { width: 1.52, cx: 0.507, cy: 0.455 } as const;

const h01 = (i: number, salt: number) => { let x = Math.imul(i + 1, 2654435761) ^ (salt * 40503); x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x >>> 0) % 1000) / 1000; };

/**
 * The burning dome for the map: the painted Thermal-Breach sprite (plasma jets up and out, vent plumes) with a
 * breathing glow and a few rising bubbles. The jets fade out inside the sprite's own box, and the map draws a
 * burning dome beneath its neighbours, so nothing spills onto adjacent tiles or over their badges. Until the
 * sprite has loaded, the dome keeps its own art under the procedural plasma vents.
 */
export function breachArt(): string {
  if (!hasArt(BREACH_ART)) return thermalBreach(3, 'sea-tb');
  const bub = Array.from({ length: 6 }, (_, i) => `<b class="sb-bub" style="--x:${(30 + h01(i, 3) * 40).toFixed(0)}%;--s:${(2.5 + h01(i, 4) * 3.5).toFixed(1)}px;--d:${(2.6 + h01(i, 5) * 2.2).toFixed(2)}s;--dl:-${(h01(i, 6) * 4).toFixed(2)}s;--dx:${((h01(i, 7) - 0.5) * 26).toFixed(0)}px"></b>`).join('');
  return `<span class="sea-breach" aria-hidden="true" style="width:${BREACH_FIT.width * 100}%;translate:-${BREACH_FIT.cx * 100}% -${BREACH_FIT.cy * 100}%"><i class="sb-glow"></i><img src="${sprite(BREACH_ART)}" alt="" draggable="false">${bub}</span>`;
}
/** True when the painted sprite stands in for the dome (so the dome's own art is hidden). */
export const breachSwapped = () => hasArt(BREACH_ART);

/** The plate under a burning dome's nameplate: burn timer and a small hull gauge. Kept live by `refreshBreach`. */
export function breachPlate(s: GameState, b: TileBreach): string {
  return `<span class="sea-burn" data-breach="lv" data-lv="${hullLevel(b.hull)}">${plumeIcon}<b data-breach="clock">${burnClock(b.until - s.now)}</b><span class="sb-bar"><i data-breach="bar" style="width:${b.hull}%"></i></span><em data-breach="hull">${b.hull}%</em></span>`;
}
/** The world-map pin badge of a burning dome. */
export const breachPin = (s: GameState, b: TileBreach) => `<i class="pin-siege l3 pin-burn">${plumeIcon}BREACH <u data-breach="clock">${burnClock(b.until - s.now)}</u></i>`;

// ---------------- HUD ----------------
/** Alert-rail chip while the dome burns: the burn timer over the hull reading. Opens the status screen. */
export function breachChip(s: GameState): string {
  if (!thermalBreachActive(s)) return '';
  const hull = hullPct(s);
  return `<button class="al-chip tb-chip" data-act="breach" data-breach="lv" data-lv="${hullLevel(hull)}" title="Thermal Breach: hull integrity ${hull}% and draining. Tap for Extinguish and Repair." aria-label="Thermal Breach status">
    <span class="al-ico">${plumeIcon}</span><b data-breach="clock">${burnClock(breachLeft(s))}</b><small>Hull <u data-breach="hull">${hull}%</u></small></button>`;
}

// ---------------- Thermal Breach Status ----------------
function forecast(s: GameState): string {
  if (!thermalBreachActive(s)) return hullPct(s) >= 100 ? 'The hull is sound.' : 'The breach is sealed. The hull regenerates slowly while the Magma Core keeps up with the cold: repair it to be ready for the next siege.';
  const fails = hullFailsIn(s);
  if (fails !== null) return `Hull fails in ${burnClock(fails * MIN)}: the dome will be force-teleported.`;
  const left = Math.max(0, Math.round(s.thermal.integrity - burnRate(s) * (breachLeft(s) / MIN)));
  return `The hull will hold: about ${left}% left when the burn ends.`;
}
const resCost = (s: GameState, key: 'obsidian' | 'ventgas', n: number, hook: string) =>
  `<span class="tbm-res${s.resources[key] < n ? ' short' : ''}" style="--rc:var(--${key})" title="${esc(RESOURCES[key].name)}"><u data-breach="${hook}">${fmtNum(n)}</u> ${RESOURCES[key].short}</span>`;

/**
 * Silver-framed status screen for your dome's hull: burn timer, live hull integrity gauge, Extinguish and Repair.
 * It opens from a tap on the burning dome (or the alert chip), and stays useful after the burn as the repair screen.
 */
export function breachModal(s: GameState): string {
  const on = thermalBreachActive(s), hull = hullPct(s), lv = hullLevel(hull);
  const left = breachLeft(s), q = repairQuote(s), xc = extinguishCost(s);
  const canRepair = q.missing >= 0.5 && (q.points >= 1 || q.points >= q.missing);
  const partial = canRepair && q.points < q.missing;
  const bill = canRepair ? q.cost : q.fullCost;
  const burnPct = on ? Math.max(0, Math.min(100, (left / (BREACH_BURN_MIN * MIN)) * 100)) : 0;
  const state = on ? '<span class="tbm-state on">Burning</span>' : hull < 100 ? '<span class="tbm-state off">Sealed</span>' : '<span class="tbm-state ok">Hull sound</span>';
  const cause = on && s.breach.attacker ? `Hull cracked by <b>${esc(s.breach.attacker)}</b>` : on ? 'Hull cracked in a Dome Siege' : 'No Thermal Breach is burning';
  return `<div class="bulkhead tbm${on ? ' on' : ''}">
    <header class="tbm-head"><span class="tbm-ico">${plumeIcon}</span><div><h2>Thermal Breach Status</h2><p>${cause}</p></div>${state}</header>
    <div class="tbm-timer${on ? '' : ' idle'}"><div class="tbm-lab"><span>Burn time left</span><span>${BREACH_BURN_MIN}:00 burn window</span></div>
      <b class="tbm-clock" data-breach="clock">${on ? burnClock(left) : '--:--'}</b>
      <span class="tbm-track"><i data-breach="burnbar" style="width:${burnPct.toFixed(1)}%"></i></span></div>
    <div class="tbm-hull" data-breach="lv" data-lv="${lv}"><div class="tbm-lab"><span>Base Hull Integrity</span><span>${on ? `−${burnRate(s).toFixed(1).replace(/\.0$/, '')}% per minute` : 'Stable'}</span></div>
      <div class="tbm-gauge" role="meter" aria-label="Base Hull Integrity" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${hull}"><i data-breach="bar" style="width:${hull}%"></i><b data-breach="hull">${hull}%</b></div>
      <p class="tbm-fore" data-breach="forecast">${esc(forecast(s))}</p></div>
    <p class="tbm-rule">At 0% the breach clears and the dome is force-teleported to random open water on Ring 3 or Ring 4, back at ${BREACH_REBUILT_HULL}% hull.</p>
    <div class="tbm-acts">
      <div class="tbm-act"><button class="btn glow" data-act="extinguish" data-breach="xbtn" ${on && s.crystals >= xc ? '' : 'disabled'}>Extinguish</button>
        <span class="tbm-cost">${on ? `${CRY}<u data-breach="xcost">${fmtNum(xc)}</u>` : 'Nothing is burning'}</span><small>Puts the breach out at once</small></div>
      <div class="tbm-act"><button class="btn" data-act="repairhull" data-breach="rbtn" ${canRepair ? '' : 'disabled'}>Repair</button>
        <span class="tbm-cost">${q.missing >= 0.5 ? `${resCost(s, 'obsidian', bill.obsidian ?? 0, 'rore')}${resCost(s, 'ventgas', bill.ventgas ?? 0, 'rgas')}` : 'Hull at 100%'}</span>
        <small data-breach="rnote">${q.missing < 0.5 ? 'No repairs needed' : partial ? `Patches +${Math.floor(q.points)}% with the stores on hand` : canRepair ? `Restores the hull to 100%${on ? ' (it keeps burning)' : ''}` : 'Not enough stores to patch the hull'}</small></div>
    </div>
    <div class="tbm-foot"><button class="btn sm ghost" data-act="breachdome">Dome details</button><button class="btn sm ghost" data-act="closemodal">Close</button></div></div>`;
}

/** Silver-framed system notice after a forced teleport: where the dome was, and where it stands now. */
export function breachNoticeModal(s: GameState): string {
  const n = s.breach.notice;
  if (!n) return '';
  return `<div class="bulkhead tbn"><span class="tbn-tag">System notice</span><h2>Forced Teleport</h2>
    <p>Base Hull Integrity reached <b>0%</b>. The Thermal Breach was cleared and your dome was relocated out of the burning site.</p>
    <div class="tbn-coords"><div><small>Old position</small><b>(${n.from.X}, ${n.from.Y})</b></div><i aria-hidden="true">→</i><div class="new"><small>New position</small><b>(${n.to.X}, ${n.to.Y})</b></div></div>
    <p class="tbn-place">${esc(n.place)}</p>
    <ul class="tbn-list"><li>Hostile fleets sailing on the old coordinate have lost your trail.</li><li>Your own fleets at sea will come home to the new coordinate.</li><li>The hull was rebuilt to ${hullPct(s)}%: repair it before the next siege.</li></ul>
    <div class="gv-btns"><button class="btn ghost" data-act="breachack">Acknowledge</button><button class="btn glow" data-act="breachgo">View on map</button></div></div>`;
}

/** Home Dome popup: the hull reading and the way into the status screen, while it burns or needs repair. */
export function breachHomeCard(s: GameState): string {
  const on = thermalBreachActive(s), hull = hullPct(s);
  if (!on && hull >= 100) return '';
  return `<div class="card mt tb-card${on ? ' on' : ''}"><h3>${on ? 'Thermal Breach' : 'Hull integrity'}</h3>
    <div class="tbm-hull" data-breach="lv" data-lv="${hullLevel(hull)}"><div class="tbm-gauge"><i data-breach="bar" style="width:${hull}%"></i><b data-breach="hull">${hull}%</b></div></div>
    <p class="meta">${on ? `Burning for another <b data-breach="clock">${burnClock(breachLeft(s))}</b>. Extinguish it or repair the hull before it reaches 0.` : 'The hull is damaged. Repair it before the next siege.'}</p>
    <button class="btn sm${on ? ' glow' : ''}" data-act="breach">Thermal Breach Status</button></div>`;
}

// ---------------- Live refresh ----------------
/**
 * Keep every breach readout on screen ticking between renders: burn clocks, hull gauges and their colour band,
 * the forecast, and the Extinguish and Repair prices with their buttons.
 */
export function refreshBreach(root: ParentNode, s: GameState) {
  const els = root.querySelectorAll<HTMLElement>('[data-breach]');
  if (!els.length) return;
  const on = thermalBreachActive(s), hull = hullPct(s), left = breachLeft(s);
  let q: ReturnType<typeof repairQuote> | null = null;
  const quote = () => (q ??= repairQuote(s));
  const can = () => { const r = quote(); return r.missing >= 0.5 && (r.points >= 1 || r.points >= r.missing); };
  const set = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };
  els.forEach((el) => {
    switch (el.dataset.breach) {
      case 'clock': if (on) set(el, burnClock(left)); break;
      case 'hull': set(el, `${hull}%`); break;
      case 'bar': el.style.width = `${hull}%`; break;
      case 'lv': el.dataset.lv = hullLevel(hull); break;
      case 'burnbar': el.style.width = `${on ? Math.max(0, Math.min(100, (left / (BREACH_BURN_MIN * MIN)) * 100)).toFixed(1) : 0}%`; break;
      case 'forecast': set(el, forecast(s)); break;
      case 'xcost': set(el, fmtNum(extinguishCost(s))); break;
      case 'xbtn': (el as HTMLButtonElement).disabled = !(on && s.crystals >= extinguishCost(s)); break;
      case 'rore': set(el, fmtNum((can() ? quote().cost : quote().fullCost).obsidian ?? 0)); break;
      case 'rgas': set(el, fmtNum((can() ? quote().cost : quote().fullCost).ventgas ?? 0)); break;
      case 'rbtn': (el as HTMLButtonElement).disabled = !can(); break;
      default: break;
    }
  });
}
