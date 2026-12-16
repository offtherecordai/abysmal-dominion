# Art requests

Dome surroundings: DELIVERED Dec 15, 2026 (assets/art/dome_surround_source.png) and fitted (painted.ts SURROUND).

## Dome surroundings (painted.ts SURROUND)

```
ABYSMAL DOMINION — ART REQUEST: DOME SURROUNDINGS (outpainting)

Attached:
  dome_floor_REFERENCE.png  (2398 x 2624) — the existing Dome interior painting. Do not change it.
  layout_guide_magenta_is_new_art.jpg — where the new art goes: everything magenta.

TASK
Outpaint (extend) the attached painting outward on all four sides, so the camera can pan past the
current edges and always see finished, sharp artwork.

FILE TO DELIVER
  dome_surround.png
  Size: 4078 x 4304 pixels (the original plus 840 px on every side).
  If the tool cannot make an image that large, make the largest size possible with EXACTLY the same
  proportions (for example 2039 x 2152) — never stretch or squash it.
  The original painting must sit exactly in the middle, unchanged, with the same scale.
  PNG, no transparency, no text, no logos, no UI, no watermark.

WHAT TO PAINT IN THE NEW AREA (same style, same camera angle, same lighting as the original)
  TOP: the glass Dome ceiling continues upward: more curved glass panes and steel/gold ribs, the ocean
       beyond with soft light rays, distant rocks and coral silhouettes, a few small fish. No new buildings.
  LEFT and RIGHT: the Dome's curved glass wall and its base continue around; outside the glass, the
       deep ocean floor: rocky formations, bioluminescent coral and kelp (cyan, purple, magenta),
       structural foundations and pipes of the Dome, a few lamp posts like the ones on the floor.
  BOTTOM: the Dome's front foundation ring continues: dark steel architecture, gold trim, glowing cyan
       light strips, pipes, rocks and coral at its base.

STYLE RULES
  - Same 3/4 top-down perspective and scale as the original. Same detail level and sharpness everywhere.
  - Palette: royal blue, cyan, gold accents, purple/magenta coral, as in the original.
  - Light comes from above (ocean surface), with cyan glows from the light strips.
  - The new art must flow into the original's edges with NO visible line, seam or change in sharpness.
  - Do NOT add buildings, characters, labels, plots or anything that looks tappable.
  - Do NOT blur, mirror or stretch the original to fill the space. Paint new detail.
```

When it arrives: slice it into four edge strips (top, bottom, left, right; the middle is the existing floor), save under public/sprites/dome/painted/, set SURROUND.margin to 420 (painting px) and check the four edges at every zoom.

## Premium Dome (requested Dec 15, 2026)

Full brief and layout guide: sent to the owner as Art_Request_Premium_Dome.zip (layout guide made from
assets/art/dome_surround_composite.webp and the SLOTS in src/ui/painted.ts).

1. The dome environment repainted in the style of the premium reference, keeping today's framing and perspective
   exactly, with all 29 building pads painted empty (octagon, gold rim) where SLOTS puts them and an empty central plaza.
   It includes the surroundings to every edge. Largest size possible, 15:16 (1715 x 1828 at 1x), 4096 wide ideal. On
   arrival it replaces dome_floor_original*.webp and dome_surround_composite.webp, and runs through tools/dome-grade.py.
2. Magma Core stage 3 split in two on the same canvas: the body without its halo, and the halo alone, so the halo can turn.
3. Eight single coral and kelp plants on transparent backgrounds, for swaying coral along the rim.

## Royal Dome, 29 pads (requested Dec 15, 2026)

The approved Royal Dome (assets/art/royal_dome_approved.png) is the city now (src/ui/domeart.ts). It has 9 pads and the
centre platform; the game has 29 plots. Sent to the owner as Art_Request_Royal_Dome_29_Pads.zip:

1. Add 19 smaller empty pads (96 px wide at 1x) to the same picture, exactly where domeart.ts SMALL spots are; nothing
   else changes. Paint the centre platform empty (the game draws the Magma Core). 2244 x 2804 if possible.
2. (Still open) 8 single coral and kelp plants on transparent backgrounds, for swaying coral.

On arrival: replace assets/art/royal_dome_approved.png, run tools/royal-dome.py, re-measure any moved lantern or path in
domeart.ts. The slots stay as they are.

Also needed for the outer buildings: the right-hand button column covers the rightmost pads (the painting ends ~56 px
past them), so a strip of matching artwork past the left and right edges (about 160 px a side at 1x) would let the
camera bring them clear.

Superseded Dec 15, 2026 by Art_Request_Royal_Dome_All.zip, sent to the owner: job 1 (19 pads, empty platform), job 2 (widen
both sides by 160 px at 1x; on arrival, a SURROUND-style margin in painted.ts or a wider DOME_ART with every x moved
right by 160), job 3 (8 coral plants), job 4 optional (stage 3 halo as its own piece).

Dec 15, 2026: job 1 delivered as a new 29-pad Royal Dome painting with an empty raised platform (now
assets/art/royal_dome_approved.png; the 9-pad concept is kept as royal_dome_concept_9_pads.png). In the game. Still
open: job 2 (widen both sides: the outer pads end ~15 px from the painting's edges), job 3 (coral), job 4 (halo).

Dec 15, 2026 (later): the art team sent two more Royal Domes. The portrait one (1199 x 1312, 28 pads round a flat
round centre platform: exactly the game's 28 buildings plus the Magma Core) is now assets/art/royal_dome_approved.png
and in the game. Kept for the record: royal_dome_wide_alternative.png (landscape, 30 pads) and
royal_dome_concept_raised_platform.png (the 29-pad version). Its outer pads end ~80 px from the painting's edges, so
job 2 (widen) is less pressing; jobs 3 (coral) and 4 (halo) still open.

Dec 15, 2026 (evening): the revised Royal Dome (solid royal-blue-and-gold foundation, no aquarium windows) is
assets/art/royal_dome_approved.png; the previous one is kept as royal_dome_v1_aquarium_foundation.png, and the art
team's version with the palace painted on as royal_dome_reference_with_palace.png. The painted fish are taken out in
code (tools/royal-dome-nofish.py -> royal_dome_nofish.png) so the game's own fish swim there; a fish-free painting
from the art team would replace that file and make the water perfect up close.
