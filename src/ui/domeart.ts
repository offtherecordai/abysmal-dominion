/**
 * The Royal Dome: the painting the Dominion is drawn on, and everything the game needs to know about it, in one place.
 * Every number is in the painting's own pixels (1122 x 1402), measured from the approved artwork
 * (assets/art/royal_dome_approved.png; tools/royal-dome.py makes the game's copies and the glass mask). To fit a new
 * painting, change this file and re-run the tool: nothing else in the game holds coordinates of the painting.
 *
 * The artwork has 9 octagon pads and the round centre platform. The 19 smaller spots (SMALL_PADS) are where the art
 * team is adding pads (docs/ART_REQUESTS.md, "Royal Dome, 29 pads"); until then those buildings stand on the marble there.
 */

export const DOME_ART = {
  /** the painting, and a copy at twice the size for sharp screens (resampled, not redrawn) */
  file: 'dome/royal/floor.webp',
  file2x: 'dome/royal/floor@2x.webp',
  /** where the ocean shows through the glass (the ribs and the seabed's coral left out): fish swim only there */
  glassMask: 'dome/royal/glass-mask.webp',
  w: 1122,
  h: 1402,
  /** how flat the floor is seen: a pad's depth on screen over its width */
  slant: 0.53,
  /** the first view: zoom as a multiple of the fitted zoom, centred here */
  start: { k: 1.6, cx: 563, cy: 600 },
  /** the marble deck inside the rim: an ellipse */
  deck: { cx: 563, cy: 727, rx: 522, ry: 292 },
  /** the round platform the Magma Core stands on */
  platform: { cx: 563, cy: 645, w: 330 },
  /** the deck's twelve lanterns: their glowing heads [x, y, radius] */
  lanterns: [[442, 404, 9], [682, 404, 9], [236, 445, 9], [889, 445, 9], [109, 493, 9], [1013, 493, 9], [60, 620, 11], [1061, 621, 11],
    [117, 803, 11], [1006, 802, 11], [265, 933, 12], [856, 933, 12]] as [number, number, number][],
  /** gold studs where the dome's ribs meet, each with a small warm light */
  studs: [[27, 117, 5], [1091, 117, 5], [93, 174, 5], [1029, 174, 5], [154, 214, 5], [964, 213, 5], [276, 71, 4], [845, 71, 4],
    [523, 140, 6], [603, 135, 6], [560, 241, 6], [301, 351, 5], [828, 351, 5], [561, 369, 5]] as [number, number, number][],
  /** the cyan crystal stars set in the deck and the dome's centre ornament */
  crystals: [[165, 621, 7], [285, 621, 6], [370, 621, 7], [755, 621, 7], [845, 621, 6], [960, 621, 7], [563, 725, 8], [563, 830, 8],
    [563, 135, 7], [563, 255, 6]] as [number, number, number][],
  /** the glowing cyan inlay lines energy travels along (polylines) */
  paths: [
    [[160, 621], [400, 621]], [[965, 621], [726, 621]],
    [[563, 706], [563, 866]],
  ] as [number, number][][],
  /** the band of water behind the glass where the fish swim (painting y): lanes from the old dome move down by this */
  swimShift: 140,
} as const;

/** A building spot: [x, y, width]. (x, y) is the middle of its pad on the deck; width is the building picture's width. */
export type Slot = [number, number, number];

/** The 9 painted pads ([x, y, pad width]), back to front. */
const PADS: Record<string, Slot> = {
  backLeft: [407, 473, 145], backRight: [717, 473, 145], left: [261, 543, 167], right: [864, 543, 168],
  midLeft: [236, 707, 192], midRight: [891, 707, 188], lowLeft: [362, 815, 200], lowRight: [765, 815, 200], front: [563, 930, 246],
};
/** The 19 smaller spots the art team is painting pads on, each 96 px wide. */
const SMALL = 96;
const pad = (k: keyof typeof PADS): Slot => [PADS[k][0], PADS[k][1], Math.round(PADS[k][2] * 0.92)];
const small = (x: number, y: number): Slot => [x, y, Math.round(SMALL * 0.92)];

/**
 * Which building stands on which pad. The tier 1 buildings take the large pads; the resource spots, the Vault and the
 * later, smaller buildings the small ones, mirrored left and right. Every plot of the game has a spot
 * (tests/painted-layout.test.ts).
 */
export const SLOTS: Record<string, Slot> = {
  p_magmacore: [DOME_ART.platform.cx, DOME_ART.platform.cy, 255],
  p_messhall: pad('backLeft'), p_sickbay: pad('backRight'),
  p_exchanger: pad('left'), p_quarters: pad('right'),
  p_archive: pad('midLeft'), p_dome: pad('midRight'),
  p_hullbay: pad('lowLeft'), p_hall: pad('lowRight'),
  p_barracks: pad('front'),
  p_temple: small(414, 550), p_mirror: small(712, 550),
  p_beacon: small(138, 616), p_subdock: small(988, 616),
  o1: small(324, 622), o2: small(802, 622),
  o3: small(396, 730), o4: small(730, 730),
  o5: small(108, 762), p_diverbay: small(1018, 762),
  o6: small(178, 830), p_spearbay: small(948, 830),
  o7: small(216, 906), p_goliathbay: small(910, 906),
  p_vault: small(380, 904), p_bulkhead: small(746, 904),
  o8: small(336, 966), o9: small(790, 966),
  o10: small(563, 790),
};

/** The deck's edge as a polygon (for the crew's walks), traced round the deck ellipse. */
export const DECK_EDGE: [number, number][] = Array.from({ length: 36 }, (_, i) => {
  const a = (i / 36) * Math.PI * 2, d = DOME_ART.deck;
  return [Math.round(d.cx + Math.cos(a) * d.rx), Math.round(d.cy + Math.sin(a) * d.ry)];
});
/** Where the lantern posts stand on the deck (the crew walk round them). */
export const LAMP_POSTS: [number, number][] = DOME_ART.lanterns.map(([x, y]) => [x, y + 48]);
