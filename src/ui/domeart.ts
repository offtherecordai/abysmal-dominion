/**
 * The Royal Dome: the painting the Dominion is drawn on, and everything the game needs to know about it, in one place.
 * Every number is in the painting's own pixels (1199 x 1312), measured from the approved artwork
 * (assets/art/royal_dome_approved.png, the art team's Royal Dome with 28 pads round a round centre platform;
 * tools/royal-dome.py makes the game's copies and the glass mask). To fit a new painting, change this file and re-run
 * the tool: nothing else in the game holds coordinates of the painting.
 *
 * The Magma Core stands on the centre platform and the game's other 28 buildings on the 28 pads: one each.
 */

export const DOME_ART = {
  /** the painting, and a copy at twice the size for sharp screens (resampled, not redrawn) */
  file: 'dome/royal/floor.webp',
  file2x: 'dome/royal/floor@2x.webp',
  /** where the ocean shows through the glass (the frame, pillars and hangings left out): fish swim only there */
  glassMask: 'dome/royal/glass-mask.webp',
  w: 1199,
  h: 1312,
  /** how flat the floor is seen: a pad's depth on screen over its width */
  slant: 0.5,
  /** the first view: zoom as a multiple of the fitted zoom, centred here */
  start: { k: 1.6, cx: 600, cy: 560 },
  /** the marble floor inside the railing: an ellipse */
  deck: { cx: 600, cy: 653, rx: 575, ry: 338 },
  /** the round centre platform the Magma Core stands on (its middle, and its width) */
  platform: { cx: 600, cy: 540, w: 266 },
  /** the lanterns on the railing: their glowing heads [x, y, radius] */
  lanterns: [[461, 311, 9], [737, 311, 9], [177, 387, 10], [1022, 392, 10], [61, 580, 11], [1139, 580, 11], [254, 929, 13], [949, 929, 13]] as [number, number, number][],
  /** warm lights on the front pillars and arches and on the dome's frame */
  studs: [[273, 1007, 8], [919, 1008, 8], [475, 1039, 8], [725, 1040, 8], [254, 1154, 7], [483, 1165, 7], [721, 1181, 7], [944, 1155, 7],
    [384, 130, 6], [815, 130, 6], [302, 360, 6], [893, 359, 6]] as [number, number, number][],
  /** cyan crystals: the platform's four crystal points, the frame's centre column, the crystals on the front pillars */
  crystals: [[600, 476, 8], [600, 607, 8], [477, 540, 8], [722, 540, 8], [600, 40, 8], [600, 133, 7], [600, 247, 7],
    [151, 880, 9], [1048, 880, 9], [160, 1227, 8], [1040, 1227, 8]] as [number, number, number][],
  /** the glowing cyan inlay lines energy travels along (polylines) */
  paths: [
    [[600, 612], [600, 985]], [[474, 538], [300, 535]], [[726, 538], [900, 535]],
  ] as [number, number][][],
  /** the light that travels along them: 'warm' for gold inlays, 'cyan' for glowing ones */
  pathGlow: 'cyan' as 'warm' | 'cyan',
  /** the band of water behind the glass where the fish swim (painting y): lanes from the old dome move down by this */
  swimShift: 30,
} as const;

/** A building spot: [x, y, width]. (x, y) is the middle of its pad on the deck; width is the building picture's width. */
export type Slot = [number, number, number];

/** The 28 painted pads ([x, y, inner width]), back to front, named by row and side. */
const PADS = {
  backL: [482, 376, 82], backR: [716, 376, 82],
  outer1L: [268, 418, 86], outer1R: [934, 418, 80],
  inner1L: [406, 448, 80], inner1R: [792, 448, 80],
  edge1L: [171, 508, 82], edge1R: [1027, 508, 82],
  inner2L: [344, 529, 85], inner2R: [855, 529, 85],
  outer2L: [253, 606, 87], outer2R: [950, 607, 87],
  inner3L: [417, 638, 90], inner3R: [781, 638, 90],
  edge2L: [130, 670, 90], centre: [599, 694, 99], edge2R: [1070, 669, 87],
  outer3L: [328, 726, 92], outer3R: [873, 726, 90],
  edge3L: [187, 789, 94], inner4L: [482, 788, 92], inner4R: [716, 788, 92], edge3R: [1013, 789, 95],
  outer4L: [330, 866, 96], front: [599, 870, 99], outer4R: [870, 866, 97],
  frontL: [477, 938, 100], frontR: [728, 938, 96],
} satisfies Record<string, Slot>;
/** A building's picture across its pad: a little wider than the pad's inner marble, so its base meets the gold rim. */
const pad = (k: keyof typeof PADS): Slot => [PADS[k][0], PADS[k][1], Math.round(PADS[k][2] * 1.12)];

/**
 * Which building stands on which pad: the tier 1 buildings in the middle and round the platform, the rest round
 * them, mirrored left and right; the resource spots along the outside. Every plot of the game has a spot
 * (tests/painted-layout.test.ts).
 */
export const SLOTS: Record<string, Slot> = {
  p_magmacore: [DOME_ART.platform.cx, DOME_ART.platform.cy, 232],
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
