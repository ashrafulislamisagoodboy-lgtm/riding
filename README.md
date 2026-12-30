# Coastal Downhill

A downhill longboard race on a coastal road, in one HTML file and three thousand
lines of three.js. You ride a long sweeping descent against Ren — she takes the
racing line, you take whatever the road will give you — past roadworks, cones,
puddles, guardrails, telegraph poles and the sea.

Open `index.html` from any static server. There is no build step; three.js comes
from a CDN through an import map, and everything else is in the file.

```
node tools/serve.mjs            # then http://localhost:8080
python3 -m http.server 8000     # or any static server you like
```

`tools/serve.mjs` is the one the preview pane runs: it sends
`Cache-Control: no-store` on everything, because a browser is otherwise free to
reuse `index.html` from its own cache and keep showing a bug that is already
fixed. It also stamps the HTML with `X-Build` (size + mtime) and the page logs
that same identity to the console, so the copy you are looking at can always be
told apart from the one on disk.

## Controls

| Key | |
| --- | --- |
| ↑ / W | push — the only way to go faster |
| ← → / A D | carve left and right |
| Space | hop |
| Shift / ↓ | tuck or skid |
| M | sound on/off |
| F | fullscreen |
| Esc | pause |

## Screenshot mode

Every comparison still in this project is taken from a fixed frame, so two
screenshots of the same URL are the same picture:

| URL | |
| --- | --- |
| `index.html?shot=start` | the start line — 3.00 m, standing, Ren 7.40 m ahead and off her line |
| `index.html?shot=8s` | 8.00 s in — 134.88 m, 87.6 km/h, Ren 20.26 m up the road |
| `index.html?shot=16s` | 16.00 s in — 352.45 m, 101.0 km/h, Ren 15.52 m ahead, on the inside |
| `&hud=0` | hide the HUD as well |
| `&assets=0` | skip the asset fetch |

Those URLs are the browser's half of it. The stills in this repository are
shot without a browser at all, from the same entry point:

```
cd tools && npm install     # once: jsdom + three + acorn, dev only
npm run shots               # screens/shot_start.png, shot_8s.png, shot_16s.png
W=1920 H=1080 npm run shots 8s
```

`tools/shots.mjs` extracts the module script out of `index.html`, boots it in
jsdom over a software canvas (so the painted textures are really painted),
calls `GAME.applyShot()` for each frame, and rasterises the scene with its own
renderer.

### Switches live in the URL, not in the environment

A browser has no `process.env`, and the page builds its entire scene graph the
moment the module is evaluated, so a single Node-ism there does not warn — it
throws inside `buildTerrain` and the game never appears. Every switch that is
not a player decision therefore goes through `GAME.config`:

| | |
| --- | --- |
| `?debug=verge` | paint the dirt verge magenta, so the tint can be seen |
| `?verge=1` | the same switch, spelled the short way |
| `?debug=all` | every debug switch at once |
| `?debug=0` | force one off again |

`CONFIG.flag(name)` reads the URL first, then `import.meta.env.VITE_<NAME>` if
the page is ever bundled (a plain `<script type="module">` has no
`import.meta.env`, so that read is guarded rather than assumed), then the
default at the call site. Nothing in the game touches `process`, `require`,
`Buffer`, `__dirname` or `global`; the only files that may are the Node tools.

Node is more forgiving than a browser — it has `process`, `require`, `Buffer` —
and that asymmetry once shipped a `process.env` debug probe inside
`buildTerrain`: every still rendered perfectly while the page threw
`ReferenceError` on load. Two gates now stop that: `tools/extract.mjs` refuses
to emit a module that reaches for a Node-only global, and `node
tools/browserboot.mjs` boots the game in jsdom with `process` removed, builds
the terrain, the verge, the road and the 8 s frame, and expects all of it to
work. `node tools/browserverify.mjs` goes one step further and checks the page
the web server is actually sending: it fetches `/`, asserts `Cache-Control:
no-store` and `X-Build`, runs the script out of those exact bytes with no Node
globals, captures `window.onerror`, and verifies the scene graph, the config
switch and a rendered frame — twice, once plain and once with `?debug=verge`.
Run all three before trusting a still. No GPU, no browser, no wall clock — the same commit always produces
the same bytes, which is what makes two screenshots comparable.

### The look has a gate too

`node tools/p2check.mjs` covers the parts of the picture that can be measured
instead of argued about: the palette inks (sky, sea, grass tile, asphalt tile),
the light rig (a warm sun at a high angle, a soft cool hemisphere, the two
balanced so a sunlit surface receives about one unit of light), the shadow rig
(a 76 m box that rides with her, 2048², a blurred edge), a contact shadow on the
player and on every car, and the light-blue distance fog. Then it measures
`screens/shot_8s.png` itself — the zenith at the top of the frame, the pale sky
line, the grass, the sea, the haze band, the whiteness of the clouds and a
near-black-pixel count across the road — because a green tick is not a
screenshot. Re-render before running it: it reads the still, not the code.

Screenshot mode hides the menu, the roads sheet, the results card and the boot
curtain, seats her and Ren at the recorded distances, snaps the chase camera to
its rig instead of easing into it, paints the HUD once with those numbers, and
then freezes the simulation: `update()` returns immediately, so the clock, the
speed, the spray, the traffic and the camera all stand still. The traffic is
nudged clear of the lens first — a comparison frame may not have a car sitting
inside the camera.

## Assets

`assets/` holds everything the game loads over the network:

```
assets/manifest.json          what to load, with byte counts and SHA-256
assets/textures/*.png         two seamless 1024² ground textures
assets/models/crate.glb       a glTF 2.0 crate for the verge
assets/LICENSES.md            provenance and license for every file
```

`tools/make_assets.mjs` writes all of it, deterministically, with no
dependencies: `node tools/make_assets.mjs` repaints the grass and the tarmac
from noise and brush stamps, builds the crate as a binary glTF with its timber
texture packed into the buffer, and rewrites the manifest with fresh hashes. Run
it twice and you get byte-identical files. Everything in the folder is dedicated
CC0-1.0; `assets/LICENSES.md` says so file by file and explains what to do when
someone adds the first third-party model.

The game loads it in the background while you are already riding, reports
progress in the boot curtain's bar, and swaps the big files in where the
procedural ones were serving. If a file is missing, blocked, or the page was
opened from `file://`, the pipeline says so in the console (`GAME.assets`) and
every item falls back:

| asset | stand-in |
| --- | --- |
| `grass_1024.png` | the 512² painted canvas tile |
| `asphalt_1024.png` | the 512² painted canvas tile |
| `crate.glb` | a crate built in the scene graph out of the same timber tints |

## The palette

Part 2 of 20 replaced the acid neon green and the flat baby blue with a coast
that reads like a summer afternoon:

| | |
| --- | --- |
| grass | `#58b368`, light `#6abf78`, shade `#3f8c55` |
| tarmac | `#30363f` |
| ocean | `#1fb6c9` at the sand, `#0e6f8a` offshore |
| sky | zenith `#0b6fe0`, mid `#1f8cff`, horizon `#c9efff` |
| haze | `#cbe8f8`, from 300 m to 2400 m (the sea hazes later: 1100 → 5200 m) |
| wet road | `#46708c` under the sky's reflection — water over tarmac, not a pale sheet |
| sun | `#fff0d4` at 2.05, 66° up, over her left shoulder |
| fill | hemisphere `#c8e4f7` over `#4f9b60` at 2.35 |

The sun stands at 66°, so a one-metre object throws a 45 cm shadow, and the
shadow camera is a tight box that follows her rather than a map stretched to the
horizon — short shadows, no long black streaks. Shadow is the sun's light only:
the hemisphere fill is left alone, which is why shade goes blue-grey instead of
black. Every body that touches the tarmac (her board, the tyres) also gets a soft
contact gradient underneath, so nothing looks like it is hovering.

The hillside's vertex tints sit within ten percent of neutral, which was the
actual cause of the neon: a shade patch that crushed blue in a green
re-saturates everything it multiplies. The fog used to end at 620 m, which
turned everything past the last headland — including the whole bay — into one
flat pale blue; the ramp now runs to 2400 m on land and 5200 m on water, so the
turquoise is still turquoise when you can see it.

## The sky

Part 7 is the sky alone. The dome is one sphere nine kilometres across, drawn
from the inside with no depth writes and no fog, and its whole look is four
colours and a height: `#c9efff` at the horizon, `#1f8cff` through the middle,
`#0b6fe0` overhead, and a slightly paler `#bfe8ff` below the line where the
dome meets the sea. The ramp is `t = pow(h, 0.62)` — the power opens the pale
band out over the first few degrees of height, so the wash above the hills is
wide and the deep blue only arrives overhead — then two smoothsteps carry it
`horizon → mid` by 42 % and `mid → top` by 82 %. A ±1 in 127 dither is added at
the end, or a gradient this long would band into rings on a 720-row frame.

There was never a sun disc in the scene, and no glare quad either: the sun has
always been a directional light with a picture-free job. What read as glare in
the early Part 7 stills was the border of the old cloud tiles, and that is gone
with them.

A cloud is now one billboarded quad carrying a painted tile — thirty-odd flat
clouds in the sky and not one stacked sprite among them. The tiles are painted
once at load into an alpha buffer, not a colour one: a soft Gaussian skirt plus
a tighter core per dab, so the body goes solid while the rim keeps a long turn.
Then a single vertical shade is laid over the finished mass — the crown white,
the underside the pale blue of `#d7ecff`, a shade brighter on her left where the
sun is, and a slow mottle on top so the white is paint rather than paper. That
order matters: colouring each dab as it is drawn is what makes clouds look like
foam of grey bubbles, and a mass painted in one colour and shaded once cannot.

The shape is four tiers of lobes — a wide flat base, a rounder body, the
cauliflower crown and a couple of bumps on its shoulders — sized so a cumulus is
about twice as wide as it is tall, stands on a base flat to three pixels, and
has a top edge that wanders fifty. The tile's border ring is multiply-faded to
nothing by an ellipse before the texture is made, so the rectangle a cloud was
painted on is provably invisible, and the strongest the paint gets inside that
ring is still mid-alpha. Nothing in a cloud is darker than `#b9` in any channel
and nothing is red-biased: white, or blue, or the blend between them.

Twelve thin streaks ride above them, painted the same way and tapered to a point
at both ends. They are the only thing in the sky that is pure white all through.

| | |
| --- | --- |
| dome | radius 9000 m, four stops, `pow(h, 0.62)`, dither ±1/255 |
| painted tiles | 4 cumulus at 384 × 240, 3 streaks at 640 × 160, 29–30 dabs each |
| cumulus | 9 huge (356–552 m, 10–15° up, 0.9–1.2 km out), 10 medium, 10 small and far |
| streaks | 12, 1.4–2.5 km wide and a tenth as tall, 9–17° up, 52–72 % opaque |
| draws | 41 sprites, seven textures between them, one quad a cloud |
| grey | none — the darkest paint in any cloud is `#b9` and every solid pixel is blue-biased |

`screens/part7_8s.png` is the 8 s frame from the chase lens, and it measures: the
top of the picture at rgb 50,138,241 and the sky just above the hills at
142,188,240, so the gradient runs pale-down as it should; 3.9 % of the frame
inside a white cumulus and 1.75 % in their pale blue undersides; and not one grey
pixel anywhere in the top 40 %, which is the whole of the brief's "no grey flat
bottoms". There is no orphan white spot in the sky that is not part of a cloud.

## The dry road

Part 4 of 20 is the road surface, and only the road surface. Tarmac is not a
colour, it is a material: a dark binder with stone showing through it, joints
where the paving stopped, patches where it did not take, and paint that the
traffic has scrubbed.

| | |
| --- | --- |
| binder | `#30363f`, cool in every channel — red never leads blue in any tint |
| tile | 7.6 m across the road × 15.24 m down it, painted at 1024 × 2048 |
| texel | 7.4 mm square, on both axes, so nothing smears along the road |
| detail | aggregate speckle, hairline and alligator cracks, cold-mix patches with saw-cut seams, polished wheel tracks, longitudinal and transverse joints, gravel spilling in off both verges |
| paint | cut-out maps with `alphaTest`, so a chip shows tarmac instead of a smear; the edge lines are worn half again as hard as the centre |

The paint keeps the reference colours (`#f6c420`, `#eef3f6`) and the verge keeps
its `#8d9196` gravel — the wear rides in the map's alpha, not in a new hue.

Two things had to be true for the texture to be visible at all. The grain is
drawn from its own seed and the shared random stream is put back exactly where
the old texture left it, so the road can change without moving a tree, a bush, a
pole or a puddle. And the road's UV tile is 2 × 7.6 m, which is what keeps the
texels square: at 18 m down the hill, every stone was stretched 2:1.

## The wet road

Part 5 of 20 is the shape of the water before anything is reflected in it: a
puddle here is a dark wash of wet asphalt over the dry road. Part 6 puts the
world back inside it — see *The reflection* below.

The plan alternates from the line — 32 m of water, 33 m of tarmac, twenty-nine
puddles down the hill — so the drop-in reads wet, dry, wet, dry. Inside a
stretch the water is not a sheet. A band whose half-width wanders between a
third of the road and all of it, leans to one side of the crown and back, and is
frayed by two octaves of noise, decides where the wet lies; a second noise
punches dry islands through it. Every edge is a melt of a third of a metre, so a
waterline is a ragged transition and never a cut.

Coverage is measured, not assumed. `WET.measure()` walks the carriageway in
half-metre steps and reports the share that is under water:

| | |
| --- | --- |
| the stage | **36.8 %** of the carriageway — 12 923 wet samples of 35 150 |
| the first 300 m | **40.0 %**, five wet runs of 32 m and four dry of 33 m |
| patches | 29 stretches of 22–32 m, 99 % of their cross-sections a metre or more wide |
| dry ground | 91 % of wet stations have dry tarmac beside the water, up to 5.0 m of it |
| waterline | median 0.40 m across, wandering 5.4 m between stations 4 m apart |

The wash is drawn `#0c1116` — near-black water standing in the voids of the
surface — and takes a grey `#74808f` back only at a grazing angle, where a wet
road behaves like a sheet of sky. Its deepest film is 78 % opaque, which leaves a
fifth of the paint showing: the centre line reads `#715d19` through the water
against `#f6c420` on dry tarmac, still yellow, still there. It is laid 32 mm over
the asphalt — over the 20 mm paint, so the line is never occluded — on one ribbon
per stretch that follows the spline at its own stations and never sinks into it.

Measured on the 8 s still of that part (`screens/part5_8s.png`): the wet road was
luma 41 against 23 for the dry, and carried *less* blue cast than the dry tarmac
(49 % against 61 %) — a wash that added no colour of its own. Part 6 changes that
on purpose: the water now carries the sky it stands under.

## The reflection

Part 6 is a real planar reflection. The three stretches nearest her each own a
384 × 384 render target, a mirror camera and a plate that shares the puddle
ribbon's geometry; as the main render reaches a plate, the scene is drawn again
from under the water — the mirror camera reflected about the plate's plane, with
an oblique near clip so the hill beneath the road cannot leak into the buffer —
and the water samples that buffer through a projection matrix of its own. Nothing
is painted on: the sky, the clouds, the trees, the guard posts, the poles and
their wires and the rider are all in the buffer because they are all in the
scene, and the same pass draws all of them.

The sample point is pushed around by three metres of ripple before it is read,
and the buffer's brightness is broken up by a fourth; the return is tinted a
little towards water blue, dimmed, and mixed over the wet asphalt by a Fresnel
term — 0.16 looking straight down, 1.0 at a grazing angle, `n = 1.33` with the
exponent relaxed to 3.2 so a still frame reads. So the water at her feet is dark
tarmac with the sky in it, and the water twenty metres up the road is a sheet of
sky with the poles standing in it upside down. The film stays 58 % opaque: the
centre line and the grain of the asphalt still show through.

Cost is bounded three ways. Only the nearest three stretches get a mirror at all
— the other twenty-six keep a sky material that uses the *same* Fresnel curve, so
the hand-over between a live plate and a painted one is invisible. Each plate
refreshes every other frame, so a frame pays for at most two extra passes, and a
plate that has just come up under her is drawn at once. Painted mirror copies
from the earlier rig (`REFLECT`) are retired — they would only fight the real
one.

| | |
| --- | --- |
| mirrors | 3 of 29 stretches, 384² each, 3.5 mm clip bias off the plane |
| plane | the ribbon's own centre, `PUDDLE.lift` over the tarmac, normal 0.993 up |
| ripple | ±6 px at 1280 across, from two sines and two octaves of noise |
| tint | `#8ea8c2` at 24 %, gain 1.12, opacity 0.58 |
| passes a frame | at most 2 (`MIRROR.every = 2`), never more than 3 buffers |

`screens/part6_8s.png` is the 8 s frame from the game's chase lens: the puddle
ahead of her carries the pole's cross-arm and its wires upside down, the tree
canopy off the left verge, and the sky. The chase lens sits high enough that her
*own* mirror image falls just under the bottom edge of the frame — that is where
a mirror on the ground puts it — so `screens/part6_reflections.png` is the same
frame from a lens standing on the wet road 7.5 m up it and looking back, which is
the one place the water between her and the camera is in shot: her inverted
figure is on it, head down, arms out, with the pole beside her and the trees
behind.

## The coast and the sea

Part 8 is the coast and nothing else: the water, the shoreline under it, and the
land on the far side of it. The road, the rider, the HUD, the chase rig, the sky
and the puddles are all as Part 7 left them.

**The water** is a shader, and what it reads is a baked field. One 512² texture
covers the whole landscape and carries two distances, measured once over the
heightfield with a two-pass chamfer transform: red is how far out to sea a texel
is on a six-kilometre ramp, green the same distance on a hundred-and-thirty-metre
one. Because both are *real distances to the waterline*, the shallows hug every
headland and bend into every inlet instead of running parallel to the road.

The colour is four stops on that red ramp — `#7fe6dd` over the sand, `#22ccd6`
at the shore, `#1096bd` through the middle of the bay, `#0a5c93` out in the deep
— and the last thirty metres off the beach lift towards sand again, because water
that shallow is sand seen through a hand's depth of sea. Foam is three things at
once: a collar of white where the water meets the land, breaking bands parallel
to the beach driven by `sin(sea * 26 - t * 0.42)` so they roll in, and a foam
texture that cuts each band into segments of its own length. Sparkle is two
stretched samples of the same texture, so a glint is a dash a few metres long
rather than a dot. The shore break fades out by half a kilometre: past that a
band is a scan line, which is exactly what this part is here to remove.

**The shoreline** is a low cliff with a stone rim. The profile drops away fast
just past the verge — the sea side has a two-to-four-metre shoulder now, where it
used to have eight to twelve, because a flat verge is enough to hide the whole
bay from a camera two metres above the road — then eases onto a shallow apron
that runs out to the wash. The bottom tenth of that drop is painted stone: pale
where the sun gets at it, dark and wet where the wash reaches it, so every
coastal slope wears a rim a few metres tall and the water has an edge to meet.

**The far side** is four ridge layers and five islands. The ridges are curtains
2.25, 3.05, 4.05 and 5.3 km out, each paler and hazier than the one in front
(`#44789f` at the crest of the nearest, `#9cc4e4` on the furthest), painted with
`fog: false` because they carry their own haze in their vertex colours. The
islands are low cones 1.5–3 km out, hazed towards the fog colour by 21–38 %, and
they sit **ahead and to the right** of the run rather than square out to sea: the
camera looks down the road, and an island ninety degrees to the right is an
island nobody ever sees.

| | |
| --- | --- |
| field | 512², two ramps: 6 km depth, 130 m surf |
| water | `#7fe6dd` → `#22ccd6` → `#1096bd` → `#0a5c93`, sand fringe at the shore |
| shore | 2–4.4 m verge, bluff to a stone shelf 5 m up, a 100 m apron to the wash |
| ridges | 4 layers, 2.25 / 3.05 / 4.05 / 5.3 km, haze 0 → 24 % at the crest |
| islands | 5, 1.5–3 km, 58–92 m, haze 21–38 % |

`screens/part8_8s.png` is the 8 s frame. The water fills the right of it in the
turquoise the brief asked for, with the surf lines running in and the sparkle on
the swell; the five pale islands stand in it; the layered blue range runs across
the whole horizon behind the trees; and there is no grey rectangle lying on the
sea and no dark band along the top of the hills, because both were the old
backdrop and the old ridge were replaced rather than recoloured.

## The camera

Part 3 of 20 is camera framing only — no model was touched. The chase rig came
in and down: 5.55 m up the road behind her and 1.99 m over the tarmac, against
6.2 m and 2.35 m, still aimed 16 m ahead and still pinning the sky line at 42 %
of the frame from the top.

The lens is speed-coupled. It opens from 70° to 82° across the screen between
rest and 100 km/h, and the rig closes along the same ray by the ratio of the
tangents — `hold = tan(70°/2) / tan(fov/2)` — so the widening lens does not
shrink her: at 0, 25, 50, 75 and 100 km/h her projected height stays within
5 % of itself while the coast opens out around her. Put another way, the world
grows and she does not.

Measured on the rendered frames, not by eye. `harness/measure_player.mjs`
renders each shot twice — once with her, once without — differences the two and
reports the bounding box of what changed, so the numbers below are pixels in the
delivered PNGs:

| 1280×720 | start | 8.00 s |
| --- | --- | --- |
| rider, head to sole | **250 px** | **238 px** |
| rider plus board | 276 px | 269 px |
| her board's deck, from the top | 90 % | 89 % |
| the hill ridge, against the sky | row 299 — 41.5 % | row 295 — 41.0 % |

The board is clear of her feet and inside the frame with road under it, she sits
lower centre (48.9 % across), and Ren is ahead of her at the start line — 7.4 m
up the road and 2.45 m off her line, where her white hair and dark jacket read
against the tarmac instead of vanishing into Ren's own silhouette.

## Checking it

The `harness/` folder next to this repository holds a jsdom-based suite that
imports the game, drives it, and asserts against the live scene graph — the
lights, the fog object, the sky uniforms, the shadow camera, the spline
positions, the HUD text. Latest run:

```
s1check   78 checks   screenshot mode, the frozen frame, the asset pipeline
s2check   62 checks   palette, lights, shadows, fog, the inks
s3check   25 checks   the rig, the dolly, the measured height, Ren in frame
s4check   29 checks   the asphalt's pixels, the worn paint, the gravel, the
                     road's width and markings projected through the camera
s5check   43 checks   the wet patches: 36.8 % coverage, long ragged shapes,
                     the line through it, both measured on the live field and
                     on the rendered 8 s frame — plus the Part 6 hand-over
g4check   86 checks   the sky: one four-stop ramp and nothing else up there, the
                     painted tile's crown, underside and empty border read
                     back pixel by pixel, the 41 quads and their arcs, and the
                     delivered 8 s still measured as a picture
g5check   56 checks   the coast: a 512² field of two real distances to the
                     waterline, the four water stops and the sand under the
                     shallows, four ridge layers getting paler with distance,
                     and five islands standing where the camera looks
s6check   48 checks   the reflection: three live mirrors on the nearest
                     stretches, the plane on the ribbon, the ripple and the
                     Fresnel, her own inverted figure inside the portrait
                     frame, and both stills measured as pictures
wetcheck  28 checks   the wet road's interface and geometry: the plan, the
                     field the spray reads, one ribbon per stretch on its
                     own spline, the live mirrors taking the wash's place
```

plus the part suites from earlier work (`gfx`, `g2`–`g8`, `car`, `ren`, `hud`,
`prop`, `veg`, `wet`, `sound`, `trick`, …), all green.
