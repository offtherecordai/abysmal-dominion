/**
 * The Royal Dome: the painting the Dominion is drawn on, and everything the game needs to know about it, in one place.
 * Every number is in the painting's own pixels (1122 x 1402), measured from the approved artwork
 * (assets/art/royal_dome_approved.png, the art team's 29-pad Royal Dome; tools/royal-dome.py makes the game's copies and
 * the glass mask). To fit a new painting, change this file and re-run the tool: nothing else in the game holds
 * coordinates of the painting.
 *
 * The artwork has 29 octagon pads round a raised round platform at the back. The Magma Core stands on the platform;
 * the game's 28 other buildings take 28 of the pads. The front-centre pad by the steps down to the crest is left
 * as part of the floor's design.
 */

export const DOME_ART = {
  /** the painting, and a copy at twice the size for sharp screens (resampled, not redrawn) */
  file: 'dome/royal/floor.webp',
  file2x: 'dome/royal/floor@2x.webp',
  /** where the ocean shows through the glass (pillars, hangings and ribs left out): fish swim only there */
  glassMask: 'dome/royal/glass-mask.webp',
  w: 1122,
  h: 1402,
  /** how flat the floor is seen: a pad's depth on screen over its width */
  slant: 0.53,
  /** the first view: zoom as a multiple of the fitted zoom, centred here */
  start: { k: 1.5, cx: 563, cy: 560 },
  /** the marble floor, as an ellipse round its middle (the water light fades out toward its edge) */
  deck: { cx: 563, cy: 830, rx: 600, ry: 470 },
  /** the raised round platform the Magma Core stands on (centre of its top, and the top's width) */
  platform: { cx: 562, cy: 428, w: 395 },
  /** the lanterns: their glowing heads [x, y, radius] (globes on the railings, lamps on the platform) */
  lanterns: [[230, 1168, 14], [889, 1168, 14], [388, 1344, 11], [745, 1346, 11], [98, 975, 11], [1025, 975, 11], [60, 705, 9], [1063, 705, 9],
    [118, 513, 8], [1005, 513, 8], [363, 363, 8], [761, 363, 8], [410, 465, 8], [715, 465, 8]] as [number, number, number][],
  /** warm lights on the pillars and the dome's ribs */
  studs: [[140, 233, 6], [266, 238, 6], [436, 248, 6], [686, 248, 6], [856, 238, 6], [980, 232, 6], [272, 163, 5], [850, 163, 5],
    [442, 181, 5], [680, 181, 5]] as [number, number, number][],
  /** the gold stars set in the floor and the glowing cyan tanks in the pillars: they catch glints */
  crystals: [[562, 609, 9], [566, 811, 9], [562, 1019, 8], [565, 1278, 12], [28, 320, 8], [1094, 320, 8], [62, 470, 7], [1062, 470, 7]] as [number, number, number][],
  /** the gold inlay lines light travels along (polylines): the centre line, between the pads it runs through */
  paths: [
    [[563, 572], [563, 650]], [[563, 774], [563, 836]], [[563, 998], [563, 1143]], [[563, 1248], [563, 1398]],
  ] as [number, number][][],
  /** the light that travels along them: 'warm' for gold inlays, 'cyan' for glowing ones */
  pathGlow: 'warm' as 'warm' | 'cyan',
  /** the band of water behind the glass where the fish swim (painting y): lanes from the old dome move down by this */
  swimShift: 80,
} as const;

/** A building spot: [x, y, width]. (x, y) is the middle of its pad on the deck; width is the building picture's width. */
export type Slot = [number, number, number];

/** The 29 painted pads ([x, y, pad width]), named by row (back to front) and side. */
const PADS = {
  backL: [200, 393, 95], backR: [922, 393, 95],
  back2L: [152, 443, 108], back2R: [969, 443, 108],
  back3L: [198, 500, 116], back3R: [926, 500, 116],
  stepL: [280, 562, 128], stepR: [845, 562, 126],
  sideL: [133, 598, 146], innerL: [405, 620, 158], innerR: [718, 620, 158], sideR: [993, 598, 146],
  midL: [181, 692, 162], centre: [563, 712, 208], midR: [943, 692, 162],
  ringL: [343, 767, 186], ringR: [781, 767, 186],
  wallL: [111, 803, 155], wallR: [1013, 806, 153],
  bigL: [251, 922, 212], heart: [563, 916, 247], bigR: [873, 922, 212],
  lowL: [359, 1064, 208], lowR: [765, 1064, 206],
  cornerL: [90, 1112, 150], cornerR: [1033, 1112, 148],
  frontL: [378, 1205, 143], front: [563, 1195, 152], frontR: [747, 1205, 143],
} satisfies Record<string, Slot>;
const pad = (k: keyof typeof PADS): Slot => [PADS[k][0], PADS[k][1], Math.round(PADS[k][2] * 0.9)];

/**
 * Which building stands on which pad: the tier 1 buildings on the large pads down the middle, the later and smaller
 * buildings and the resource spots round them, mirrored left and right. Every plot of the game has a spot
 * (tests/painted-layout.test.ts).
 */
export const SLOTS: Record<string, Slot> = {
  p_magmacore: [DOME_ART.platform.cx, DOME_ART.platform.cy, 280],
  p_barracks: pad('heart'), p_messhall: pad('centre'),
  p_hullbay: pad('bigL'), p_dome: pad('bigR'),
  p_exchanger: pad('ringL'), p_sickbay: pad('ringR'),
  p_quarters: pad('lowL'), p_goliathbay: pad('lowR'),
  p_archive: pad('innerL'), p_hall: pad('innerR'),
  p_subdock: pad('midL'), p_spearbay: pad('midR'),
  p_vault: pad('wallL'), p_bulkhead: pad('wallR'),
  p_beacon: pad('stepL'), p_temple: pad('stepR'),
  p_diverbay: pad('back2L'), p_mirror: pad('back2R'),
  o1: pad('sideL'), o2: pad('sideR'),
  o3: pad('cornerL'), o4: pad('cornerR'),
  o5: pad('frontL'), o6: pad('frontR'),
  o7: pad('back3L'), o8: pad('back3R'),
  o9: pad('backL'), o10: pad('backR'),
};

/** The walkable floor's edge as a polygon (for the crew's walks), traced from the painting: inside the railings,
 *  round the pillars, down to the crest at the front. */
export const DECK_EDGE: [number, number][] = [
  [100, 372], [1022, 372], [1080, 450], [1090, 560], [1105, 700], [1100, 850], [1060, 935], [990, 1000], [990, 1050], [1120, 1065],
  [1120, 1180], [960, 1230], [870, 1260], [760, 1300], [720, 1400], [400, 1400], [370, 1300], [260, 1260], [160, 1230], [0, 1180],
  [0, 1065], [130, 1050], [130, 1000], [60, 935], [20, 850], [20, 700], [35, 560], [45, 450],
];
/** Where the lantern posts stand on the floor (the crew walk round them). */
export const LAMP_POSTS: [number, number][] = DOME_ART.lanterns.map(([x, y]) => [x, y + 40]);
