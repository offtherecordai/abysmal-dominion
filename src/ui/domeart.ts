import DOME_FILES from './domeart-files.json';

/**
 * The Royal Dome: the painting the Dominion is drawn on, and everything the game needs to know about it, in one place.
 * Every number is in the painting's own pixels (1199 x 1312), measured from the approved artwork
 * (assets/art/royal_dome_approved.png, the art team's revised Royal Dome: 28 pads round a round centre platform on a
 * solid reinforced foundation; royal_dome_reference_with_palace.png is the look the palace is matched to;
 * tools/royal-dome.py makes the game's copies and the glass mask). To fit a new painting, change this file and re-run
 * the tool: nothing else in the game holds coordinates of the painting.
 *
 * The Magma Core stands on the centre platform and the game's other 28 buildings on the 28 pads: one each.
 */

/** The game's copies of the painting, named after their contents by tools/royal-dome.py (so phones fetch a changed one). */
const FILES = DOME_FILES as Record<'floor' | 'floor@2x' | 'glass-mask', string>;

export const DOME_ART = {
  /** the painting, and a copy at twice the size for sharp screens (resampled, not redrawn) */
  file: FILES.floor,
  file2x: FILES['floor@2x'],
  /** where the ocean shows through the glass (the frame, pillars and crystal posts left out): fish swim only there */
  glassMask: FILES['glass-mask'],
  w: 1199,
  h: 1312,
  /** how flat the floor is seen: a pad's depth on screen over its width */
  slant: 0.5,
  /** the first view: zoom as a multiple of the fitted zoom, centred here */
  start: { k: 1.6, cx: 600, cy: 570 },
  /** the marble floor inside the railing: an ellipse */
  deck: { cx: 600, cy: 655, rx: 580, ry: 330 },
  /** the round centre platform the Magma Core stands on (its middle, and its width) */
  platform: { cx: 600, cy: 550, w: 300 },
  /** the lanterns on the railing: their glowing heads [x, y, radius] */
  lanterns: [[441, 302, 9], [759, 306, 9], [150, 383, 10], [1048, 383, 10], [39, 594, 12], [1160, 593, 12], [243, 900, 13], [957, 901, 13]] as [number, number, number][],
  /** warm lights on the dome's frame */
  studs: [[90, 86, 6], [357, 90, 7], [842, 86, 7], [1110, 87, 6], [264, 363, 6], [930, 360, 6], [743, 15, 5], [456, 15, 5]] as [number, number, number][],
  /** cyan crystals: the platform's four crystal points, the frame's centre column, the floor's centre line, the crystal
   *  posts on the railing, the front pillars and the foundation, and the crystals in the rocks below */
  crystals: [[600, 483, 8], [600, 617, 8], [462, 548, 8], [737, 548, 8], [600, 180, 7], [600, 370, 7], [601, 829, 7],
    [74, 438, 10], [1125, 438, 10], [97, 870, 9], [1106, 869, 9], [75, 995, 8], [1124, 995, 8], [325, 1071, 8], [875, 1071, 8],
    [597, 1248, 10], [407, 1207, 8], [1064, 1189, 9], [135, 1165, 9]] as [number, number, number][],
  /** the glowing cyan inlay lines energy travels along (polylines) */
  paths: [
    [[600, 634], [600, 975]], [[452, 548], [388, 542]], [[748, 548], [812, 542]],
  ] as [number, number][][],
  /** the light that travels along them: 'warm' for gold inlays, 'cyan' for glowing ones */
  pathGlow: 'cyan' as 'warm' | 'cyan',
  /** the band of water behind the glass where the fish swim (painting y): lanes from the old dome move down by this */
  swimShift: 30,
} as const;

/** A building spot: [x, y, width]. (x, y) is the middle of its pad on the deck; width is the building picture's width. */
export type Slot = [number, number, number];

/** The 28 painted pads ([x, y, width across the gold rim]), back to front, named by row and side. */
const PADS = {
  backL: [473, 385, 112], backR: [725, 385, 115],
  outer1L: [236, 425, 107], outer1R: [963, 425, 106],
  inner1L: [388, 455, 103], inner1R: [812, 455, 104],
  edge1L: [141, 512, 113], edge1R: [1060, 512, 113],
  inner2L: [326, 538, 115], inner2R: [874, 538, 114],
  outer2L: [233, 620, 116], outer2R: [966, 620, 116],
  inner3L: [414, 657, 118], inner3R: [788, 657, 118],
  edge2L: [111, 683, 115], centre: [600, 707, 124], edge2R: [1090, 683, 116],
  outer3L: [325, 740, 119], outer3R: [876, 740, 118],
  edge3L: [172, 803, 118], inner4L: [478, 803, 117], inner4R: [723, 803, 118], edge3R: [1026, 803, 118],
  outer4L: [326, 878, 123], front: [600, 885, 127], outer4R: [874, 878, 121],
  frontL: [469, 948, 121], frontR: [731, 948, 117],
} satisfies Record<string, Slot>;
/** A building's picture across its pad: just inside the gold rim, so its base sits on the pad. */
const pad = (k: keyof typeof PADS): Slot => [PADS[k][0], PADS[k][1], Math.round(PADS[k][2] * 0.95)];

/**
 * Which building stands on which pad: the tier 1 buildings in the middle and round the platform, the rest round
 * them, mirrored left and right; the resource spots along the outside. Every plot of the game has a spot
 * (tests/painted-layout.test.ts).
 */
export const SLOTS: Record<string, Slot> = {
  p_magmacore: [DOME_ART.platform.cx, DOME_ART.platform.cy, 240],
  p_messhall: pad('centre'), p_barracks: pad('front'),
  p_exchanger: pad('inner3L'), p_sickbay: pad('inner3R'),
  p_hullbay: pad('inner4L'), p_dome: pad('inner4R'),
  p_quarters: pad('frontL'), p_goliathbay: pad('frontR'),
  p_archive: pad('inner2L'), p_hall: pad('inner2R'),
  p_temple: pad('inner1L'), p_mirror: pad('inner1R'),
  p_beacon: pad('backL'), p_subdock: pad('backR'),
  p_spearbay: pad('outer3L'), p_diverbay: pad('outer3R'),
  p_vault: pad('outer4L'), p_bulkhead: pad('outer4R'),
  o1: pad('outer2L'), o2: pad('outer2R'),
  o3: pad('edge2L'), o4: pad('edge2R'),
  o5: pad('edge1L'), o6: pad('edge1R'),
  o7: pad('outer1L'), o8: pad('outer1R'),
  o9: pad('edge3L'), o10: pad('edge3R'),
};

/** The walkable floor's edge as a polygon (for the crew's walks): just inside the railing. */
export const DECK_EDGE: [number, number][] = Array.from({ length: 40 }, (_, i) => {
  const a = (i / 40) * Math.PI * 2, d = DOME_ART.deck;
  return [Math.round(d.cx + Math.cos(a) * (d.rx - 18)), Math.round(d.cy + Math.sin(a) * (d.ry - 14))];
});
/** Where the lantern posts stand on the floor (the crew walk round them). */
export const LAMP_POSTS: [number, number][] = DOME_ART.lanterns.map(([x, y]) => [x, y + 40]);
