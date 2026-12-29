# Two walkthroughs of the same bay

The home page opens **Skyline flight**. Select **Bay Run** to try the other application. Each is a 42-second walkthrough of six skills. Choose **Watch demo** to play silently, **Play with voice** for synthetic English narration or **Take control** to skip the presentation. The same app remains live under the demonstration. You can continue the walkthrough from where you left it.

## How to play

| Control | Skyline flight | Bay Run |
| --- | --- | --- |
| Drag or touch the view | Orbit and change altitude. Pinch to zoom. | Steer by dragging left or right. |
| Left and right arrows or A and D | Orbit. | Turn, even at rest. |
| Up and down arrows | Change altitude. Hold Shift with any arrow to pan. | Accelerate or brake. Keep braking to reverse. |
| W and S | Zoom in and out. Plus, minus and the wheel over a focused view also work. | Throttle and brake. Cruise keeps the engine on. |
| L or the time slider | Toggle landmark names or change the hour. | Use G for Course guide and C for bow or chase camera. |
| Shift | Hold with arrows to pan. | Boost. Release to recharge. |
| R | Return to the starting viewpoint. | Restart the lap. |
| Escape | Close a dialog or leave full screen first. During Watch, pause and take over. | Same. |

Focus the game to use its keys. The native landmark list and time slider retain their own keyboard behavior. Use the on-screen buttons for discrete moves or hold them down. Open **Controls** for help, toggle the map, or fill the screen where the browser supports it. **Exit** returns to the cover. In Studio, **Try controls** switches between directing and interacting. The help dialog closes independently.

In the boat, follow the arrow and pass through the illuminated gates in order. Course guide steers while you control speed. Steering by hand temporarily overrides the guide. A shoreline collision can trigger a detour through open water. Detours never grant gate credit. Taking over partway through the directed lap lets you finish for practice. Only complete manually played laps can set a best time. Records stay in memory for that game.

## Direction, state and accessibility

- **Watch** samples a camera path or boat pose from scene time. Selecting chapters, dragging the seek bar or restoring a visual checkpoint cannot dispatch an application action. When you take the controls, the film and its voice pause. Play returns to the directed view.
- Each Watch chapter starts wide. At 550 ms the camera moves with the pointer and reaches the control at 1.45 seconds. It holds briefly, then eases back to the full scene by the start of the second spoken phrase. Silent playback uses the same cue times. On large stages the peak ranges from 1.40× to 1.58×. On stages up to 400 pixels wide or 410 pixels high it ranges from 1.16× to 1.23×. The subtitles and Exit stay outside the zoom. Taking control, practicing or choosing reduced motion keeps the full interface available.
- In the original Skyline sequence, the camera and its focus point move through the five chapter joins at matching incoming and outgoing velocities. The flight eases to rest at the finish. Reordering or independently retiming shots in Studio can change that continuity.
- **Try it** uses a separate in-memory fixture. Real inputs and observed results earn skills. For example, the boat starts in line with the first gate. Passing through it on cruise earns course progress. The steering lesson still waits for a left or right input. The tour blocks forward seeks across unfinished skills. Reset clears practice progress.
- **Guide me** also waits at each scene boundary. Choose **Next scene** to continue. An interrupted user gesture never authorizes a persistent action.
- **CC** and voice are independent. The transcript also works when the browser blocks sound. Each prepared take has two caption intervals and an editable script. Motion off holds one framing per scene while preserving deliberate camera and boat input.
- In narrated Watch playback, the browser can preload one upcoming take once the current chapter is underway. Pause, takeover, exit and disabling voice release that preload. Only the original playback element plays sound. A browser that ignores preload hints or cannot cache a response may still need to buffer at a chapter change. Silent playback requests no voice files.
- The camera, map, boat and films share local coordinates. The simulation uses fixed 1/120-second substeps, limits catch-up and stops its input loop on blur, a hidden page, exit or teardown. Film time never advances the practice simulation.

## Edit or author a cut

Open `studio.html` or `studio.html?example=run`. Sound starts off even with the prepared takes attached. Add `voice=off` to start with scripts alone. Add `draft=agent` to open the [brief workflow](agent-brief.md). The full [Skyline](../examples/brief/sky.brief.json) and [Bay Run](../examples/brief/run.brief.json) replies also work through the [offline CLI](brief-cli.md).

In the supplied Studio cuts, select a Camera clip to edit its wide view, approach, hold and return. These keys use the same phrase timings as the player on a fixed 960 × 540 design canvas. Changing a take or editing caption times later requires reviewing the camera keys. Existing saved projects keep their own framing.

Stock scene IDs retain their original shots. A custom or duplicated scene can reuse a shot by pointing every enabled cursor clip in that scene at the same supported destination. Ambiguous or unrecognized destinations have no special camera path. The overview remains available. No application interaction is inferred. The interactive lessons are host-authored and separate from an agent's linear Watch Tour.

The Studio preview and local video host use the same scene sampler. Local exports use detailed software geometry with a fixed pixel budget to avoid changing renderer mid-film. The exported video is a flat recording, while the hosted player keeps the live controls. For optional captions in a local MP4, use [`--subtitle-track`](video-export.md#choose-how-viewers-read-the-film). It raises the lower controls, keeps the cursor anchored to them and darkens the strip underneath. Add `--chapters` to share the scene titles as chapter markers. These are explicit command-line options.

Previously saved projects still open. The globe and route dashboard remain available at `?example=earth` and `?example=orbit` in the player and Studio. The historical prototype remains at `prototype/`.

## Visual methods and limits

This is an original illustration in three dimensions. The three towers and long SkyPark use the [hotel's architecture guide](https://www.marinabaysands.com/guides/exceptional-experiences/marina-bay-sands-architecture.html) as a visual reference. The layout draws on [Singapore's visitor map, page 18](https://www.visitsingapore.com/content/dam/desktop/global/about-singapore/traveller-information/guides/mv_main_en.pdf#page=18) and the [Marina Bay district guide](https://www.visitsingapore.com/neighbourhood/featured-neighbourhood/marina-bay/). Select the hotel, museum, Helix Bridge, Flyer, gardens, Merlion Park, Esplanade or Downtown Core. Distances, shapes, boat speed, traffic, the race course and lighting are illustrative. Use real maps for navigation. No live service, downloaded mesh or photographic texture is used.

The [Afterlight engineering guide](https://developers.openai.com/blog/building-afterlight-with-astra) informed the use of repeatable camera positions, material-specific reflections and comparisons after seeking. The code here is original. Compare the same camera looking across glass and water at noon, sunset and night, and verify the result after changing viewport size and returning.

- The WebGL 2 path draws a static city and a small moving mesh. A cached directional shadow texture covers the city. A mirrored pass supplies building reflections. The main view gets a reduced-resolution bright pass, separable diffusion, color grading, gentle edge falloff and deterministic dithering. The final pass leaves the controls and captions untouched. The light model approximates scattering and reflection. Moving objects receive city shadows and cast no dynamic shadows.
- A software rasterizer projects the same model at lower detail with its own depth, reflection, atmospheric and shadow calculations. A separate color and light pass shares the visual intent at lower cost. A stationary cover can add the detailed geometry after the opening view settles. Sustained slow WebGL frames, driver failures and context loss switch the active panel to software. The renderer draws only on a change, a scheduled cover refinement or an animation request.
- The app caps the pixel count separately for interactive views, covers and capture. There is no assumption that WebGL implies hardware acceleration. The [renderer probes](../site-tests/bay_gpu.js) exercise resource cleanup, real shaders, resize and repeated views. [Model tests](../site-tests/bay-model.test.mjs) check camera continuity, shot retiming, fixed-step dynamics, gate ordering and recovery around the waterfront.

See [asset provenance](../THIRD_PARTY_NOTICES.md) and [delivery evidence](product-reassessment.md) for the build inventory and checks.

### Model detail and compression

At the hotel, the facade has projecting fins, recessed glass, floor ledges and shaded shopfronts under the vaults. Glass in WebGL uses the city height map to suggest nearby silhouettes. A second layer behind each pane gives curtains and frames different motion as the viewpoint changes. The skyline uses setbacks, chamfered corners, sloping crowns and service floors. The trees mix overlapping leaf clusters and bent palm fronds. Distant buildings are spaced farther apart to keep the city within 32,000 high-detail and 3,600 low-detail polygons.

In Bay Run, the hull tapers to the bow and carries two outboards, seats, a helm and a raked windscreen. The screen uses the opaque reflective material so it does not acquire a building's window grid. The markers sit on tapered buoys. Their centres, the course and the steering model are unchanged.

The models are generated locally. The [mesh packer](../site/bay/gpu.mjs) compresses the **WebGL buffers**. There is no model file download. Each convex face stores its corners once and reuses them through a triangle index. Adjacent faces keep their own normals. Positions and normals retain Float32 precision. RGB and material occupy four bytes together. Facade spacing uses two unsigned 16-bit centimetre values. The city needs 32-bit indices and the boat uses 16-bit indices. The moving buffers reuse their allocation.

| Geometry | Triangles | Expanded bytes | Packed bytes including indices | Reduction |
| --- | ---: | ---: | ---: | ---: |
| Detailed city | 59,437 | 8,558,928 | 4,653,756 | 45.6% |
| Boat, active gate and next buoys | 1,279 | 184,176 | 91,546 | 50.3% |

The baseline expands the **same new models** into the 48-byte triangle vertices used at `569042a`. Counts exclude textures, driver overhead, JavaScript objects and the separate software rasterizer. [Model tests](../site-tests/bay-model.test.mjs) decode the buffers and check positions, material data, normals and triangle order.

For the visual comparison, two WebGL contexts rendered identical frames with the same fragment shaders and lighting. One used the old expanded layout and the other used packed attributes. Twelve 1280 × 720 views covered six boat shots, orbit, zoom, museum, night, daylight and a pool close-up. Before image encoding, Firefox and WebKit matched exactly. In Chromium, 524 of 11,059,200 pixels differed. The largest single channel change was 10 on a 0–255 scale and mean absolute channel error was 0.000028. These are Linux software graphics measurements. Hardware, drivers and other views may differ.

### Where to look for changes in light

Use the same hour and camera for each comparison. The [WebGL shaders](../site/bay/shaders.mjs) and [software renderer](../site/bay/software.mjs) use the supplied shot time for water, cloud and wake motion. Pausing or seeking does not accumulate an animation history.

| Technique | Where to see it | Implementation and limit |
| --- | --- | --- |
| Procedural noise | Clouds, grass, rooftops and ripples | Seeded fields at several scales. The water stays anchored to the bay when the camera turns. |
| Normal mapping | Look across the water from the bow | Two crossing wave trains bend reflections. WebGL adds fine ripples near the camera and perturbs the normals of glass and solid materials. |
| Roughness map | Watch highlights move over glass and water | A packed texture varies the width of specular highlights and the spread of reflections. Software varies water highlights and distortion. |
| Ambient occlusion | Bases of towers, trees and covered walkways | WebGL estimates blocked skylight from nearby roof heights at two scales. This overhead view cannot distinguish stacked floors. Software uses ground contact shadows and adds depth comparisons in detailed views. |
| Soft directional shadows | Move the sun across the promenade | WebGL samples four offsets around each receiver using bilinear depth comparisons. Software blurs projected shadows on the ground. |
| Subsurface scattering | Backlit foliage on the SkyPark | A thin-leaf transmission approximation lets green and gold light through the crowns. Opaque walls keep their normal shading. |
| Planar reflection | Approach the hotel from the water | A reflected camera renders the city and boat. Wave slopes displace this image and rough areas spread points of light. |
| Water caustics | The pool, the seawall and the shallow edge in daylight | Drifting patterns approximate concentrated light. WebGL also uses shoreline coverage and sun visibility. These patterns fade with distance and darkness. |
| Fresnel rim light | Turn along a glass facade or look toward the far bank | Grazing views reflect more sky and city. The WebGL path also catches highlights along metal edges. |
| Volumetric fog | Compare the far shore from the water and the sky | WebGL integrates a height-dependent density along the view ray, including both legs of a reflected path. Software uses distance and altitude haze. Neither models individual shafts of light. |
| Emissive bloom | Night windows, illuminated gates and promenade lamps | A reduced-resolution glow pass spreads light from bright pixels. WebGL preserves colored highlights above nominal white. Captions and controls remain separate. |
| ACES filmic tone mapping | Pale rooftops, sun glints and shadow detail | Both paths use the [Narkowicz fit](https://knarkowicz.wordpress.com/2016/01/06/aces-filmic-tone-mapping-curve/) with exposure tuned to the authored palette. Software caches channel curves. This approximation has limited highlight range and omits full ACES color management. |

On startup, WebGL builds one 256 × 256 material texture and projects the static city into a 768 × 768 two-channel height and shoreline texture. Including mipmaps, the two textures need about 1.83 MiB of pixel storage before driver overhead. Camera moves, daylight changes and resizes reuse both. Software adds one 256 KiB packed slope and roughness field. Both paths work offline without additional assets or dependencies.

### Software rendering cost

Two paired runs of `python3 performance/run.py --bay` compared the lighting changes with `0af4985` in headless Chromium on Linux. The second pair reversed the order. Each workload warms up for eight frames and records 48 animation callbacks. The numbers below are the means of the two median synchronous draw times in milliseconds. They include the instruments and exclude browser painting and GPU completion.

| Shot | 768 × 432 before | After | 390 × 490 before | After |
| --- | ---: | ---: | ---: | ---: |
| Flight orbit | 17.05 | 19.95 | 12.00 | 11.50 |
| Flight night | 17.45 | 19.00 | 10.70 | 12.65 |
| Boat boost | 19.25 | 20.30 | 13.70 | 15.00 |
| Course guide | 16.25 | 18.05 | 10.80 | 10.30 |

The largest increase was 2.90 ms in the wide orbit view. The two portrait boost medians with the changes were 13.0 and 17.0 ms, illustrating the variation between runs. These timings describe this local fixture. They cannot establish a device frame rate.

A second comparison against `569042a` isolated the subsequent model changes using the same paired procedure. Changes in median draw time averaged across each pair ranged from −2.50 to +1.45 ms. The wide boost view went from 20.80 to 21.00 ms and the portrait boost view from 12.55 to 13.05 ms. The software renderer works directly from the faces, so this comparison measures the new models and excludes WebGL buffer compression.

## What the two rendering paths share

The moving boat, course, buildings and cameras use local metres. The boat supplies its position, forward direction and speed to the water. The renderer computes the bow wave and two propeller trails where the camera rays meet the water. Turning the camera, taking the controls and seeking in Studio all use the same scene clock for that sample. No trail of previous frames needs to be retained. At rest, the boat generates no foam.

Glass, shadow, distance haze and water are evaluated before the color pass. Both paths leave highlight headroom for the pale roof, mix light into nearby darker areas and keep the corners slightly darker. The detailed software path for settled covers and export also compares nearby depths to add shading where surfaces meet. Flat inclines and large depth discontinuities are excluded. The interactive software path skips this extra calculation. The [benchmark](../performance/README.md) reports software draw, scheduling and isolated color-pass times separately.

The [source inventory](../DEPLOYMENT.md) and [synthetic narration inventory](../THIRD_PARTY_NOTICES.md) list what enters the static build. None of the games requires a map key, external model, remote texture or third-party renderer.

### Light at the water's edge

The renderer bakes a single-channel, 768 by 768 light field from the low lamps, luminous rails and storefronts. Each texel spans three local metres. The 576 KiB field remains in place as the camera or time of day changes. Its outer ring is dark so clamped samples outside the model cannot light up the horizon. WebGL samples it on pavement, low surfaces and nearby water. Software uses the same field with bilinear sampling on the pavement and separate projected lamp halos. Rooms vary in brightness, the far shore has staggered tower clusters and the haze thins near the top of the skyline.

The detailed software path also keeps one row of original pixels to soften thin, high-contrast edges before the color transform. This protects the appearance of closely spaced rails and window frames. The interactive software renderer omits that pass to conserve frame time. Controls, pointer, transcript and caption text remain separate from the picture. These are approximations of lighting and lens behavior. The scene is procedurally modeled and does not reproduce surveyed buildings, a physical weather model or a live Singapore feed.

For local voice playback, [start the preview server](../DEPLOYMENT.md#build-locally). It supports byte ranges so the browser can start in the middle of a newly selected take. With other hosts, check that the active voice status survives jumps to an unloaded chapter. If a decoder drops the requested offset or accepts playback without advancing past the cue, the clock can reopen the same approved take once at the last verified time. Playback denials and later stalls follow the existing failure policy. The demo keeps timed captions available and reports the media error code on the stage.
