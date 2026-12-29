# Coastal Downhill

A downhill longboard race on a coastal road, in one HTML file and three thousand
lines of three.js. You ride a long sweeping descent against Ren — she takes the
racing line, you take whatever the road will give you — past roadworks, cones,
puddles, guardrails, telegraph poles and the sea.

Open `index.html` from any static server. There is no build step; three.js comes
from a CDN through an import map, and everything else is in the file.

```
python3 -m http.server 8000     # then http://localhost:8000
```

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

Part 5 of 20 is the shape of the water, and nothing else: at this stage a puddle
is a dark wash of wet asphalt over the dry road, with no reflection in it yet.
The reflection is the next part's job, and the mirror shader is still in the page
waiting for it — `WET.mirrorShader`, defined and attached to nothing.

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

Measured on the 8 s still (`screens/part5_8s.png`): the wet road is luma 41
against 23 for the dry, and carries *less* blue cast than the dry tarmac (49 %
against 61 %) — the wash adds no colour of its own.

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
s5check   42 checks   the wet patches: 36.8 % coverage, long ragged shapes,
                     dark-not-blue water, the line through it, both measured
                     on the live field and on the rendered 8 s frame
wetcheck  28 checks   the wet road's interface and geometry: the plan, the
                     field the spray reads, one ribbon per stretch on its
                     own spline, nothing reflecting yet
```

plus the part suites from earlier work (`gfx`, `g2`–`g8`, `car`, `ren`, `hud`,
`prop`, `veg`, `wet`, `sound`, `trick`, …), all green.
