import { sprite } from './html';
import FX from './palacefx.json';

/**
 * The Magma Core's living crystal: the centrepiece of the Dominion.
 *
 * Every layer is light laid over the painting, never a new drawing: each is clipped to a mask cut from the painting
 * itself (tools/palace-fx.py), weighted by how bright each facet already is, so the light runs along the facets the
 * artist drew and the dark facet edges stay dark. The crystal is never washed out into a ball of light.
 *
 *   aura     a soft cyan glow behind the crystal that breathes (5.9 s)
 *   glow     the crystal itself brightens and dims a little, out of step with the aura (7.7 s)
 *   flow     energy rising up through the crystal (4.6 s)
 *   facets   two slow pools of light wander across the facets, so each facet catches the light in turn (11 s / 13 s)
 *   shimmer  a bright diagonal shimmer crosses the crystal, then rests (8.3 s)
 *   halo     a thin golden ring of energy, tilted like the floor, turns slowly round the crystal (17 s); at stage 3,
 *            which has its halo painted on, a gleam travels round that instead (12 s)
 *
 * The timings share no common beat, so nothing pulses in lockstep. The light it throws on the plaza is .pd-core-glow;
 * the motes drifting up from it are drawn by paintedfx.ts. All of it is CSS: transforms and opacity only, run by the
 * graphics chip, no script per frame. Low-powered phones (.pd-host.lite) keep the aura and the motes; reduced
 * motion keeps the crystal lit but still.
 */

type Box = [number, number, number, number];
const DATA = FX as unknown as Record<string, { crystal: Box; ring?: Box; ringCentre?: [number, number] }>;
const pc = (v: number) => `${(v * 100).toFixed(2)}%`;
const at = ([x, y, w, h]: Box) => `left:${pc(x)};top:${pc(y)};width:${pc(w)};height:${pc(h)}`;

/** The picture key of a Magma Core stage: magmacore, magmacore-s2, magmacore-s3. */
export const palaceKey = (stage: 1 | 2 | 3) => (stage > 1 ? `magmacore-s${stage}` : 'magmacore');

/**
 * The Magma Core's picture with its crystal effects, in place of the plain <img class="pd-art">. `cls` and `style`
 * are what the plain picture would have had (its state classes and its place on the plot).
 */
export function palaceArt(stage: 1 | 2 | 3, url: string, cls: string, style: string): string {
  const key = palaceKey(stage), d = DATA[key];
  if (!d) return `<img class="pd-art${cls}" src="${url}" alt="" draggable="false" decoding="async" style="${style}">`;
  const [x, y, w, h] = d.crystal;
  const aura = `left:${pc(x + w / 2)};top:${pc(y + h * 0.52)};width:${pc(w * 2.3)}`;
  const mask = (file: string) => `--m:url('${sprite(`buildings/painted/fx/${file}.webp`)}')`;
  const ring = d.ring && d.ringCentre
    ? `<i class="px-ring" style="${at(d.ring)};${mask(`${key}-ring`)}"><b style="left:${pc((d.ringCentre[0] - d.ring[0]) / d.ring[2])};top:${pc((d.ringCentre[1] - d.ring[1]) / d.ring[3])}"></b></i>`
    : '';
  // a golden energy halo slowly turning round the crystal (stage 3 has its own painted halo, which the gleam turns)
  const halo = d.ring ? '' : `<i class="px-halo" style="left:${pc(x + w / 2)};top:${pc(y + h * 0.42)};width:${pc(w * 1.55)}"><b></b></i>`;
  return `<span class="pd-art pd-palace${cls}" style="${style}"><i class="px-aura" style="${aura}"></i><img src="${url}" alt="" draggable="false" decoding="async">${halo}`
    + `<i class="px-crys" style="${at(d.crystal)};${mask(`${key}-crystal`)}"><b class="px-glow"></b><b class="px-flow"></b><b class="px-fac"></b><b class="px-shim"></b></i>${ring}</span>`;
}
