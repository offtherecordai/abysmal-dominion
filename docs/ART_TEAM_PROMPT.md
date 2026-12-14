# Art team prompt — Abysmal Dominion (December 2026)

You are the art team for **Abysmal Dominion**, a mobile strategy and city-building game set in the deep sea. Players run
an underwater Dome, command submarine fleets and join Covenants (teams of players) to fight Leviathans and each other. The
game's features are built; the pieces below are still missing art. Please create every item in this brief, matching the
existing style shown in the `references/` folder, and deliver files with the **exact names, sizes and formats** listed.

---

## Style rules (apply to everything)

- **Look:** hand-painted, semi-realistic 2.5D game art. Deep ocean blues and teals, glowing bioluminescent cyan and
  violet accents, warm orange-gold light from magma and lamps. Machinery is brass, copper and dark riveted iron with
  wear and barnacles.
- **Lighting:** main light from the upper left, soft cyan rim light from behind, gentle caustic shimmer where it fits.
- **Match the references:** `references/` holds existing game art. New pieces should look like they belong next to them:
  `dome_interior.jpg` (interiors), `hero_cassia.webp` (hero portraits), `beast_angler.webp` (creatures),
  `sub_striker.webp` and `sub_dreadnought.webp` (submarines), `ev_storm.webp` (event headers), `skin_abyssal_ember_thumb.webp`
  (shop thumbnails), `kelp_grove.webp`, `bastion.webp`, `temple_arch.webp`, `magmacore.webp` (map props and buildings).
- **No text** in any image (no letters, numbers, labels or UI). The game adds text itself.
- **Originals only:** no logos, real brands, real people, or characters, creatures or ships from existing games,
  films, comics or books.
- **Transparent backgrounds** where it says "transparent": true alpha PNG. No checkerboard pattern, no white box.
- **Format:** PNG (the game converts to WebP itself). Size in pixels, width × height.
- **Facing:** creatures and submarines face **right** unless stated otherwise.

---

## Priority 1 — Six biomes (the Trench Map's regions)

Each region of the sea floor gets its own look. For **each** of the six biomes below, deliver:

| File | Size | Notes |
|---|---|---|
| `biome_<id>_tile.png` | 1024 × 1024 | Seamless, tileable seabed texture seen from above at a 3/4 angle. Must repeat with no visible seams on all four edges. |
| `biome_<id>_prop1.png` … `prop3.png` | about 400 px on the long side, transparent | Three set pieces that sit on that floor (see ideas below). |
| `biome_<id>_node.png` | about 300 px wide, transparent | A resource deposit typical of the biome (a mineable vein, vent or cache). |
| `biome_<id>_creature.png` | 560 px wide, transparent | A creature that lives there, side view facing right, like `references/beast_angler.webp`. |
| `biome_<id>_header.png` | 1200 × 400 | A wide scenic painting of the biome for event headers, like `references/ev_storm.webp`. |

The biomes:
1. **`forest` — Bioluminescent Forests:** towering glowing kelp and coral, soft cyan and violet light, drifting spores.
   Props: giant glowing kelp stalk, coral arch, spore-pod cluster.
2. **`volcanic` — Volcanic Fields:** black basalt, cracked lava seams, hydrothermal chimneys venting orange smoke.
   Props: smoking chimney stack, lava-cracked boulder, sulphur crystal spire.
3. **`graveyard` — The Graveyard:** a field of sunken shipwrecks and old submarines, rust, torn hulls, ghostly light.
   Props: broken hull section, rusted anchor and chain, half-buried conning tower.
4. **`rift` — Midnight Rift:** a near-black canyon edge falling into darkness, faint blue glow from below, jagged cliffs.
   Props: cliff-edge rock spur, glowing fissure, hanging rock column.
5. **`empire` — Lost Empire:** ruins of a drowned ancient civilisation, carved stone, collapsed columns, faint golden
   glyph glow. Props: broken column, toppled statue head, glyph-carved arch.
6. **`depths` — Forbidden Depths:** the deepest zone, crushing pressure, pale bone-white rock, eerie red bioluminescence.
   Props: bone-like rock ribs, red glowing vent, pressure-cracked crystal.

---

## Priority 2 — Submarine abilities (combat effects)

Each submarine class gets a special ability that plays during battles. For **each** ability, deliver an effect
animation as a sprite strip plus an icon:

| File | Size | Notes |
|---|---|---|
| `fx_<id>.png` | 8 frames in one horizontal strip, each frame 512 × 512 (strip 4096 × 512), transparent | The effect animating from start to finish. Centre it in each frame. |
| `icon_<id>.png` | 256 × 256, transparent | A clear, readable ability icon (no text). |

The abilities (one per submarine in the fleet):
1. **`salvo` — Torpedo Salvo** (Striker): three glowing torpedoes streaking right, then a bright underwater
   explosion with a bubble burst.
2. **`flare` — Sonar Flare** (Scout): a bright expanding sonar ring that lights up the dark around it.
3. **`deflector` — Deflector Field** (Dreadnought): a hexagonal cyan energy shield shimmering on and absorbing a hit.
4. **`beacon` — Command Beacon** (Rally): a golden pulse rising from a beacon, rallying ripples spreading out.

Look at `references/sub_striker.webp` for how the submarines look.

---

## Priority 3 — Building interiors

When a player taps **Inspect** on a building, they see its inside. Only the Dome has an interior today
(`references/dome_interior.jpg`). Deliver one interior painting for each building below:

| File | Size | Notes |
|---|---|---|
| `interior_<id>.png` | 2816 × 1536 (landscape) | Same painted style, depth and lighting as the Dome interior. Leave **3 or 4 clear floor spots** where small crew figures will stand. |

Buildings:
1. **`magmacore` — Magma Core:** the Dome's glowing reactor heart, molten core in a brass containment ring, engineers'
   catwalks, heat haze.
2. **`academy` — Naval Academy:** a research hall with holographic sea charts, brass instruments, specimen tanks,
   blueprint tables.
3. **`sickbay` — Sickbay:** a medical bay with beds, diving-suit repair racks, soft green-white light, medical tanks.
4. **`drydock` — Submarine Drydock:** a flooded hangar with a submarine on a cradle, cranes, welding sparks.
5. **`messhall` — Mess Hall:** a warm canteen with long tables, kelp stew pots, porthole windows onto the sea.
6. **`quarters` — Crew Quarters:** bunks, personal lockers, warm lamps, small personal touches.

---

## Priority 4 — Four new heroes (one per faction)

The game has four hero factions. Each gets one new hero. Design **original** characters in deep-sea diving or pressure
suits, in the style of `references/hero_cassia.webp`.

| File | Size | Notes |
|---|---|---|
| `hero_<id>.png` | 600 × 750, background included | Portrait, chest up, slightly angled, dramatic underwater backdrop. |
| `hero_<id>_idle1.png`, `idle2.png`, `idle3.png` | 600 × 750 each | A 3-frame idle loop for their introduction (small movement: breathing, a lamp flicker, bubbles). |
| `crest_<faction>.png` | 256 × 256, transparent | One crest per faction (four in total). |

Factions and heroes:
1. **`brass` — The Brass Dominion** (defence and siege): a heavy, armoured engineer-commander in a brass pressure suit
   with rivets and a tower shield. Crest idea: a riveted brass gear with a shield.
2. **`drowned` — The Drowned Order** (ancient technology and curses): a mysterious, hooded figure whose suit is fused
   with ancient glowing glyph-stone. Crest idea: an eye inside a ring of glyphs.
3. **`tideborn` — The Tideborn** (scouting and resources): a lean, agile scout in a sleek suit with fins and a sonar
   lantern. Crest idea: a wave curling around a compass star.
4. **`rift` — The Rift Legion** (offence and assault): a fierce assault leader in jagged dark armour with red
   bioluminescent seams and a harpoon. Crest idea: a cracked trident.

---

## Priority 5 — Opening story scenes

A short illustrated introduction plays when a new player starts. Deliver **8 panels**:

| File | Size |
|---|---|
| `intro_01.png` … `intro_08.png` | 1080 × 1920 (portrait, phone screen) |

The story, one panel each:
1. A lone underwater Dome far below the surface, lights flickering.
2. Inside, deck lights fail one by one; frost on the brass walls.
3. The Magma Core lies cold and dark at the centre of the Dome.
4. Half-frozen crew huddle together in thick diving suits.
5. The commander (seen from behind, faceless) steps up to the dead reactor.
6. A spark: the Magma Core reignites in a burst of orange-gold light.
7. Warmth spreads; the crew look up as the Dome comes back to life.
8. The camera pulls back: the glowing Dome in a vast dark trench, distant lights of other Domes, a huge Leviathan
   silhouette passing in the deep.

---

## Priority 6 — Cosmetics for the shop

| File | Size | Notes |
|---|---|---|
| Fleet skins: `skin_<id>_<sub>.png` | 1024 px wide, transparent, same framing as `references/sub_striker.webp` | Three fleet skins, each covering all four subs: `scout`, `striker`, `dreadnought`, `rally`. Skins: **`ember`** (molten orange cracks on black), **`glacier`** (frosted white-blue ice plating), **`sovereign`** (polished gold and pearl). That's 12 images. |
| Skin thumbnails: `skin_<id>_thumb.png` | 256 × 210, transparent | One per fleet skin (3), like `references/skin_abyssal_ember_thumb.webp`. |
| Hero outfits: `outfit_<hero>.png` | 600 × 750 | Alternate-outfit portraits for four existing heroes: `cassia`, `orin`, `mara`, `korrath`. Same face and pose, new suit design. |
| Dome decorations: `deco_<id>.png` | about 300 px, transparent | Six small props players can place: `lantern_post`, `coral_garden`, `anchor_monument`, `kelp_arch`, `pearl_fountain`, `brass_statue`. |
| Fleet trails: `trail_<id>.png` | 8 frames, each 256 × 128, horizontal strip, transparent | Three wake trails behind a moving sub: `bubbles_gold`, `spark_violet`, `ink_shadow`. |

---

## Priority 7 — Abyssal Discovery: new species

The photography mini-game has a catalogue of sea creatures. Deliver six more:

| File | Size |
|---|---|
| `species_<id>.png` | 560 px wide, transparent, side view facing right, like `references/beast_angler.webp` |

Species: `glass_squid`, `jelly_bloom` (a bioluminescent jellyfish swarm), `gulper_eel`, `tube_worms` (a vent tube-worm
colony), `ghost_shark`, `sea_angels` (a swarm of tiny glowing sea angels). For each, also write **one short line of
lore** (a sentence about where it lives or how it behaves) in a text file `species_lore.txt`.

---

## Priority 8 — Forgotten Civilizations (puzzle mini-game)

| File | Size | Notes |
|---|---|---|
| `ruin_antechamber.png`, `ruin_glyphhall.png`, `ruin_vault.png` | 1080 × 1920 | Three drowned temple chambers: a flooded entrance hall, a hall of carved glyph walls, a sealed treasure vault. Room in the centre for a puzzle to be drawn over the art. |
| `glyph_1.png` … `glyph_8.png` | 256 × 256, transparent | Eight distinct carved symbols, glowing gold on dark stone. Simple and easy to tell apart. |
| `ruin_mechanism.png` | about 600 px, transparent | An ancient rotating stone-and-bronze ring mechanism (concentric rings). |

---

## Priority 9 — Hadal War battlefield (polish)

The live Covenant-vs-Covenant battle currently reuses existing map art. A dedicated set:

| File | Size | Notes |
|---|---|---|
| `hadal_field.png` | 1080 × 1620 (portrait) | A wide, dark, dramatic seabed battlefield seen from above, faint ancient ruins, no buildings. Left as a background behind the node map. |
| `hadal_base_west.png`, `hadal_base_east.png` | 256 × 256, transparent | Each side's fortified home trench (west: teal lights; east: orange lights). |
| `hadal_point.png`, `hadal_station.png`, `hadal_junction.png` | 256 × 256, transparent | A control-point spire, a power station (glowing generator), a small junction marker. |

---

## Delivery

- Deliver **one zip per priority section**, named `art_p1_biomes.zip`, `art_p2_abilities.zip` and so on.
- Use the file names above exactly (lowercase, underscores, no spaces).
- If an item can't meet a size exactly, deliver it **larger**, same proportions, never smaller.
- Before delivering, check: transparent backgrounds really are transparent, seabed textures repeat seamlessly, no text appears
  anywhere, and every creature and sub faces right.
