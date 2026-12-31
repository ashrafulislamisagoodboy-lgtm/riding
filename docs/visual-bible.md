# Visual bible — read off the reference frames

Ten frames from the reference game (`ride-l.pdf`, pages 1–10, timestamps 0:00.4
to 1:23.1; page 11 is an advert and is ignored), plus the current game's three
deterministic stills. Hexes are sampled from the frames, so they are approximate
but not invented. Nothing here is traced, copied or used as a texture: it is a
description of what to build in real 3D.

## 1. Character and board

* **One playable girl, one rival.** Player: about 1.65 m, slim, long dark-brown
  hair to the shoulder blades, mid-blue hoodie with the hood down and the
  sleeves pushed to the elbow, black shorts, bare legs, low white-grey
  sneakers. Ren: smaller, white hair, dark top, on a red deck.
* **Board**: a longboard, roughly 0.95 m, orange-to-red deck with a dark grip
  strip, four red-white wheels, seen clearly from behind — it is the anchor of
  every chase frame and it must never disappear under her feet.
* **Pose**: upright with the arms out for balance at speed, a deep crouch with
  the board across the line in a slide, both arms up on the end card. The
  silhouette is open — no arms glued to the body — and the hair swings with the
  turn.
* **Scale check**: her head is about one seventh of her height; the board is
  about 1.5 road-widths of her shoulder span; the guardrail comes to mid-thigh.

## 2. Road

* Two lanes, about 6.5–7 m of tarmac: **bright yellow centre line** (dashed on
  the straights, unbroken through the bends) and **white edge lines**.
* Dry tarmac is a **cool blue-grey**, not neutral grey — `#637083` in sun,
  `#7582a0` on the lit crown, `#596174` in shade — with a bright specular sheen
  down the middle and long hard cast shadows.
* Wet stretches are a **near-perfect mirror**: sky, cloud, trees, poles,
  guardrail and the rider all reflect, at maybe 85 % strength, and the
  wet/dry boundary is a ragged tongue, never a straight line.
* Markings reflect too, and the reflection of the yellow line is the brightest
  thing in the lower third of several frames.

## 3. Camera

* Third-person chase, 2.0–2.5 m behind and 1.2–1.6 m above the deck, wide lens
  (average 70–80° horizontal), looking slightly down the road so the tarmac
  fills the bottom third and the board sits near the bottom centre.
* Strong **roll (±10–15°) into slides and hairpins**; the horizon tilts, the
  rider counter-rotates. On straights the horizon is level and the road runs to
  a vanishing point near the centre.

## 4. Trees

* Painterly clusters, not single blobs: each tree is 5–15 rounded clumps of
  foliage at 3–5 tone steps — dark core `#1d3e34`, mid `#486a52`, lit `#75a066`,
  high light `#92b66a` — with a warm brown trunk visible under the canopy and a
  darkened underside where the crown overhangs the grass.
* Silhouettes vary: tall narrow ones, wide flat ones, some scrappy ones; they
  overlap into a wall along the inland side and stand alone on the sea side.
* The canopy edges are *painted* — soft, chipped, with sky showing through.

## 5. Grass

* Painted brush strokes, not noise: light patches where the sun lands, dark
  patches under the trees, dry bleached streaks on the crowns, and tufts
  (two or three blades) scattered densely within 15 m of the road.
* **Dirt at the road edge**: a sun-baked brown strip a couple of metres wide
  between the tarmac and the green, ragged on its outer edge, with gravel and
  scuff marks, worn through to grass in patches.

## 6. Ocean

* `#7fd3d8`–`#85c1c8` turquoise at the sand, `#4a8c78` teal in the middle
  distance, `#335977` deep blue offshore; white surf lines parallel to the
  shore, rocks and reef breaks in the shallows, and layered hazy headlands
  (`#5b8968` → blue-grey) receding to the right.

## 7. Sky

* Deep blue zenith (page 4 samples `#1649b4`) thinning to `#3b7ccc` and then to
  a pale cyan haze band (`#9ed3db`) at the horizon.
* **Big cumulus**: bright white tops `#fbfdfd`, pale blue-grey shaded flanks
  `#9ebbde`, warm-cream lit edges, and a flat darker base. Several towers per
  frame, different sizes, plus thin high cirrus streaks.
* One sun, upper left, warm; **no visible disc, no lens flare**; the light is
  hard enough to throw long shadows on dry tarmac.

## 8. Poles, wires, guardrail

* Poles every 40–50 m on the seaward side: grey-blue concrete or steel
  (`#6a6f78`), a dark crossarm, insulator stubs, and 3–4 **thick sagging wires**
  that cross the frame diagonally and re-appear in the wet reflection.
* Guardrail: continuous beam on posts above the sea, blue-grey, following every
  seaward stretch; white delineator posts with an orange band at the verge.

## 9. Vehicles

* A handful only: a **green van** and a **white car**, low-poly but painted,
  either parked at the edge or coming the other way. They reflect in the wet
  road like everything else.

## 10. HUD

* Top left: `0:10.4` clock and a small `Ren 92 m behind` line under it.
* Top centre: a dark translucent tutorial pill — `Hold space to slide through the bend`.
* Top right: pause button and a vertical squiggly course map with a coloured dot.
* Bottom left: speed as a **huge italic white numeral** with a dark outline and
  a small `km/h` — e.g. `97`.
* Bottom right: score, same italic treatment, `×2` in gold when armed.
* Popups: gold/amber lettering with a black outline and a slight tilt
  (`Over the cones`, `+480 ×2`), rising and fading.
* End card: `You beat Ren!`, three stat columns, a yellow `Ride again` and a
  blue `Choose a road`.
* Do not copy the watermark or any advertisement text into the game.

## 11. Palette

| | reference |
| --- | --- |
| sky | zenith `#1649b4`, mid `#3b7ccc`, horizon haze `#9ed3db` |
| clouds | lit `#fbfdfd`, shade `#9ebbde` |
| tarmac dry | `#637083` / `#7582a0`, shade `#596174` |
| tarmac wet | mirror of the sky, `#487cc1` … `#b9cef0` |
| centre line | bright yellow, about `#e8b93a` in sun |
| grass | lit `#7ca15d` / `#779d60`, mid `#4a8140`, shade `#2a5c34` |
| foliage | `#1d3e34` … `#92b66a` |
| ocean | `#85c1c8` → `#4a8c78` → `#335977` |
| guardrail | blue-grey `#5b7b76` / `#779b92` |
| HUD | white with a near-black outline, gold `#e8a13a` accents |

## 11a. Part 2 — the palette, light, shadow and fog pass

Part 2 named five colours and four light behaviours. The five are inks, so they
live in `SET` (and in the one tile each is painted into); the light is one warm
sun over one soft cool sky; the shadows are short because the sun is high; the
fog is the horizon's own blue.

| | target | carried by | measured in the 8 s still |
| --- | --- | --- | --- |
| sky zenith | `#0b6fe0` | `SET.skyTop`, reached by `skyRamp` inside the 15° the lens sees | `#0070e4` at the top of the frame |
| sky horizon | `#c9efff` | `SET.skyHorizon` at the sky line | pale band above the hills, luminance 114 vs 97 at the zenith |
| grass | `#58b368` | tile ink `GRASS_INK.base`, and a *neutral* vertex tint over it | tile median `#5f9b6b`, sunlit grass `#42965a` |
| asphalt dry | `#30363f` | the painted asphalt tile | tile median `#31363f`; the dry half of the 16 s road reads grey |
| ocean | `#1fb6c9` | `oceanShore` → `oceanMid` → `oceanDeep` | near band `#2e8ab0`, shore ink `#56bcc2` |

The two bugs behind the look, and what fixed them:

- **the acid green** was not a green at all — the terrain's vertex tint was
  `#bfcdb4`, a green multiplier. Multiplied under the tile's own `#58b368` it
  took a third of the blue out, so the meadow came back two stops darker and far
  louder than the ink it was painted with. The tint is now within a few per cent
  of white (`#fff8ec` / `#f8f8f4` / `#e8eae4`) and only lifts or dips.
- **the flat baby blue** was two things at once: the sky ramp spent 40 % of its
  travel inside the 15° of sky the chase lens shows, so the top of every still
  was the pale mid stop; and the stills harness had its own copy of the old ramp
  stops. The four stops now live in `SET.skyRamp` and both the shader and the
  still read them, so the page and the shot cannot drift apart again.

Light: sun `#fff0d4` at 65.8°, 2.7; hemisphere `#c8e4f7` / `#5c9a63` at 2.6;
those add to ≈ 1.5 units on an up-facing surface, so a sunlit meadow reads its
own ink instead of a darker, louder green. Shadows: the shadow box is 76 m
across and rides with her, 2048² at radius 3.5, so the pole's shadow is short
and its edge is soft. Contact shadows: one gradient quad under her deck and one
under every car. Fog: `#d2ecfb`, 420 → 2900 m, so the near ridges keep theirs.

`node tools/p2check.mjs` is the gate — 33 checks over the inks, the rig and the
rendered still.

## 11b. Character fix 1 — the player model, hair and outfit

She used to be eight nodes and a few capsules. She is now built: a skull and a
jaw that taper to a chin, ears that stand out of the hair with a shadow behind
them, a nose, eyes with a lash and a highlight, brows, a small mouth — and a bob
cut in layers with a side part and bands of lighter brown. Six heads tall, so a
teen and not a mascot. Every handle the rest of the game reaches for is
unchanged — the pose rig, the mirror, `browserverify` — because the rebuild kept
the contract and replaced what hangs under it.

| | ink | built from |
| --- | --- | --- |
| skin | `#f8d7bd`, shade `#dcae98`, deep `#c79383` | skull sphere + a lofted jaw, ears (with a shade bowl), a nose cone, a shade under the lip and the chin |
| hair | `#43332e` dark chocolate, dark `#2b211f`, light `#6a5244` | a parametric shell cut back at the face and at the ear, + 12 strands, 8 layer locks, 3 highlight bands, 6 fringe locks from a side part, 2 temple locks, a nape |
| hoodie | `#355c95` denim blue, dark `#1e2c59`, light `#4b74ad` | a lofted body with folds, a yoke, a hood lying flat behind the neck, baggy sleeves with cuffs that cover the wrist, a dark hem band at the hip |
| shorts / socks / shoes | `#0c131d` / `#f7f5f0` / `#0b0b12`, sole `#e8ecef` | fitted shorts whose legs ride on the thighs, ankle socks with a roll, low compact sneakers on a thin white sole |

The three bugs behind the look, and what fixed them:

- **there were no hands at all.** The forearm — lower sleeve, wrist, palm,
  fingers, thumb — was built and then only stored in `userData`; it was never
  parented to the arm, so every frame since the rebuild drew an upper sleeve
  with a cap on the elbow. `arm.add(forearm)` is the whole fix, and `p4check`
  now measures the hand against the cuff it hangs past.
- **the black bar across her brow** was the *outline hull* of the hair: a
  BackSide copy of an open shell reads as its own inside, and from a close lens
  that inside sat exactly on her eyes. The bob is open at the face, so it gets
  no hull; the shading steps do the work instead.
- **the pipe arms and the floating body** were three things: sleeve radii wider
  than her thigh, loft ends left uncapped so an open ring read as a cut pipe,
  and joints whose outline caps drew a dark seam at the knee. Sleeves are now
  arm-sized, `loft()` caps its ends (or is told which end not to), and the thigh
  and calf each cap only at the outside.

### The three judging views

`node tools/shots.mjs back side front` (or `?shot=back|side|front`) renders the
same frozen standing frame from three lenses two metres out at 50°:

- **back** — `ahead -2.05, side 0.14`: the bob on her shoulders, the hood behind
  her neck, the sleeve cuffs, the hands, the shorts below the hem.
- **side** — `ahead 0.06, side 2.05`: a true profile, her head squared to the
  lens by the frame's `head` override (the standing pose turns it away) — face,
  eye, nose, ear, jaw, and the hair hanging behind them.
- **front** — `ahead 1.80, side 0.90`: the front three-quarter.

The `head` override exists because a portrait of a rider who is looking at the
road is a portrait of her hair; it is a shot-only override and never touches
play.

### The second pass, after the first one was rejected

The first rebuild passed all 48 checks and still read wrong, because the gate
measures pixels and a pixel box cannot see a silhouette. What actually changed:

- **the stills were flat-shaded.** `tools/still.mjs` lit every triangle from its
  face normal, which turns a bob into a helmet and a hoodie into a blob — the
  real game (three.js) has always interpolated the vertex normals, so the
  screenshots were the odd ones out. Player meshes are now tagged
  `userData.smooth` and the rasteriser interpolates the light across each
  triangle for them (scenery keeps the flat path, it is cheaper).
- **the bob was three quarters as wide as her shoulders**, which is the whole
  chibi read. The strand radius went `0.116 → 0.104` and the shoulder rings
  `0.194 → 0.218`; the ratio is what a head is supposed to be against a body.
- **the shoulders were a dome.** A squashed sphere across them is a lineman's
  pads; the yoke is now a flat lofted band, and the body has a waist pinched to
  `rx 0.176` between hip and chest so the hoodie is a garment.
- **the bob's edge was a smooth rim.** Two sine layers on the tip line give the
  cut its points; six flyaways break the crown's outline; the face opening came
  in from `1.22` to `1.02` rad and the ear window from `1.06–1.98` to
  `1.34–1.86`, which is the difference between a bob and a bowl with the sides
  cut out.
- **an ink disc under the hem.** The thigh's top cap — and its outline's cap,
  which shares the geometry with a BackSide material — surfaced behind her hip
  as a flat black patch when the leg pitched forward. The top ring now starts
  at `y 0.062`, well inside the shorts, and the patch is gone
  (`tools/_pick.mjs <shot> <x> <y>` names the mesh and material under a pixel).
- **the shorts left a hole.** Seen up under the hem there was nothing but the
  hem's own hull; the seat now reaches `rz 0.131` so it fills the skirt.
- **hands were mittens**: scaled `1.32`, and the sleeves now carry a seam band
  at the shoulder, which is the line that separates an arm from a body.
- **the close frame photographed the back of her head.** `close` had no `head`
  override, so the portrait was the standing pose looking at the road. It now
  turns `0.42` rad at the lens — a number measured, not guessed, with
  `tools/_headaim.mjs`, which solves the yaw from the head and camera positions
  for every frame. Only the face and eye boxes in `p4check` moved with it.

- **the caps were inside out.** `loft()` capped the *first* ring as if it were
  the top and capped it the same way whatever order the rings came in, so every
  loft given top-to-bottom — the shorts, the shorts legs, the hem — had a flat
  cap facing into itself. From behind you could read the road through the seat.
  `'top'`/`'bottom'` now name the end by its y, and the fan is wound by the
  direction the rings were given. `tools/_wind.mjs` is the check: it lists every
  loft with its caps and whether they face out (all of them do now).
- **the thigh was a pipe.** Its outline shares the geometry, so its cap surfaced
  behind the hip as a flat dark patch whenever the leg pitched forward. The top
  of the thigh is a dome now, and the shorts' legs are deep enough to cover the
  back of it.

### The third pass, measured off page 6

Page 6 (three-quarter back view) is the proportions page: the figure is about
**6.3 heads tall**, the head is about **two thirds of the shoulder width**,
the legs are about **0.47 of the height**, and the inks are the darker ones in
the table above. Measured against that, in screen space, what had to change:

- **the head was a fifth of her, not a seventh.** Head scale `0.92 → 0.84`, ears
  tucked in, hood shrunk to lie flat on the nape instead of reading as a
  lifebuoy, bob shortened to end at the chin (the reference bob does not pass
  the jaw, whatever the older pages suggest).
- **the shorts read as a skirt with a bare hip.** The right hip showed skin all
  the way from waist to thigh because the shorts' leg tubes were parented to
  the pelvis: with her hips 55° across the board and her thighs pitched 24°,
  a pelvis tube turns away from the thigh it is meant to cover. Deepening the
  tube, widening the seat and lengthening it were all tried and none of them
  closed it — the tubes now ride on the thighs (`leg.userData.thigh`), fitted
  close, and the seat stops at the hip crease. `p4check` counts shorts meshes
  under torso *and* legs now.
- **the hoodie hem showed between her thighs.** The flared hem loft's far side
  hung in the gap between the legs as a pointed blue tongue in profile; capping
  it differently did not help because the wall itself shows. The flare is gone;
  the dark hem band alone closes the hoodie's lower edge.
- **the shoes were platforms.** Sole profile `0.013 → 0.010`, narrower and
  shallower extrude, shoe scaled `0.88`: a low black sneaker with a thin white
  line, as drawn.
- **legs slimmed** (thigh top `rx 0.076 → 0.073`, knee sphere `0.066 → 0.059`,
  sock rings down) so the bare leg reads as a leg, and the p4check ink targets
  moved with the palette: hoodie `#355c95`, socks `#f7f5f0`, and the brow-band
  check now asks for brown *and* not-too-much near-black, because the new bob's
  roots legitimately are near-black — the bar it guards against leaves no brown
  at all.

Proportions at this state follow the page-6 measure: head about a seventh of
the figure, bob ending at the chin, legs slim to the ankle. (A world-space
head-count from bounding boxes overstates the head — skull box plus nose —
so measure in screen space off the back still, as page 6 was measured.)

Three probes live in `tools/` and are worth keeping: `_pick.mjs <shot> <x> <y>`
names the mesh and material under a pixel, `_headaim.mjs` solves the head yaw a
frame needs to look at its lens, and `_wind.mjs` audits the loft caps. The
rasteriser also has `RIDER=owner`, which paints each rider part a flat colour
and prints the legend, for when a pixel needs a name.

`node tools/p4check.mjs` is the gate — 48 checks over the rig, the joints, the
inks, the ear, the shorts, the socks, the hand and all four rendered stills.

## 12. Gap table — current 8 s still vs the closest reference frame

Closest reference: page 1 (0:00.4, the start) for composition and page 2
(0:10.4) for speed and the wet bend. Part numbers are the 20-part graphics plan.

| Area | Reference | Current game | Exact gap | Part |
| --- | --- | --- | --- | --- |
| Clouds | 5–10 cumulus towers, painted lumps, bright top / blue-grey flank / warm edge | 4 soft pillows, flat white, feathered edge | no tower structure, no shaded side, no warm-cool split, no busy sky | 7 |
| Sky | deep zenith → pale horizon band | deep zenith `#0070e4`, pale sky line, no banding | **Part 2 done**; tower clouds still flat | 7 |
| Grass | painted strokes, light/dark patches, dry streaks, dense tufts | `#42965a` in sun, no longer acid; tile contrast still low | **Part 2 done** for colour; stroke contrast, dry streaks and clump shadow | 9 |
| Dirt verge | sun-baked strip with ragged edge | brown ribbon present, straight outer edge | edge seam, no raggedness, missing on the seaward side | 9 |
| Trees | 3–5 tone painterly canopies, varied silhouettes, visible under-canopy shadow | uniform dark broccoli, one green, no tonal steps | needs per-clump tone, darkened undersides, silhouette variety | 10 |
| Far hills | layered blue-green ridges with texture | light blue haze band `#70a1de` at 420 m | **Part 2 done** for the haze; ridge layering and texture | 8 |
| Ocean | turquoise → teal → deep, surf lines, rocks, hazy headlands | near band `#2e8ab0`, shore `#56bcc2` | **Part 2 done** for the ramp; surf structure, islands and rocks | 8 |
| Guardrail | continuous beam + posts on every seaward stretch | exists but sparse, in some stretches only | post cadence, shadow line, coverage | 13 |
| Poles & wires | 4–6 poles a frame, thick sagging wires, grey-blue | one brown pole visible, hairline wires | colour, wire gauge and sag, crossarm detail, density | 12 |
| Road markings | bright yellow centre line, white edges | tan/brown centre pair, white edges | centre line colour and dash cadence wrong | 3 |
| Wet reflection | near-mirror with a light hand, wet/dry tongue | strong mirror, navy-tinted, no cloud in it | reflection still tinted blue and cloudless | 4 |
| Dry patches | matte grey with hard shadows | wet everywhere in the 8 s frame | dry/wet mix not visible this early | 4 |
| Rider | stylised girl, hair motion, folds, real hands and feet | boxy limbs, mitts, no feet, hair helmet | model quality and pose | 11 |
| Spray | fan of water off the rear truck in slides | a thin trail | volume, fan shape, droplets | 14 |
| Camera | 70–80° lens, low, board in the bottom third | ~46° lens, flat horizon at 8 s | lens too narrow, no roll, rider too small | 6 |
| HUD | huge italic numerals, tutorial pill, course map | present but smaller, flat; not in the offline still | typography scale, course-map squiggle, popup styling | 15 |
| Popups | gold outlined, tilted, with multiplier | plain white text | style, motion, colour | 15 |
| Houses / torii | houses on the hillside, torii at the finish | torii only at 1848 m | houses missing | 16 |
| Vehicles | green van, white car, painted low-poly | 7 cars exist, none in frame | colour and placement in view | 17 |
| Light & haze | warm hard sun, long shadows, aerial perspective | flat overcast-ish light | no cast shadows in the still, no warm/cool split | 18 |
