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
- **Try it** uses a separate in-memory fixture. Real inputs and observed results earn skills. For example, the boat starts in line with the first gate. Passing through it on cruise earns course progress. The steering lesson still waits for a left or right input. The tour blocks forward seeks across unfinished skills. Reset clears practice progress.
- **Guide me** also waits at each scene boundary. Choose **Next scene** to continue. An interrupted user gesture never authorizes a persistent action.
- **CC** and voice are independent. The transcript also works when the browser blocks sound. Each prepared take has two caption intervals and an editable script. Motion off holds one framing per scene while preserving deliberate camera and boat input.
- The camera, map, boat and films share local coordinates. The simulation uses fixed 1/120-second substeps, limits catch-up and stops its input loop on blur, a hidden page, exit or teardown. Film time never advances the practice simulation.

## Edit or author a cut

Open `studio.html` or `studio.html?example=run`. Sound starts off even with the prepared takes attached. Add `voice=off` to start with scripts alone. Add `draft=agent` to open the [brief workflow](agent-brief.md). The full [Skyline](../examples/brief/sky.brief.json) and [Bay Run](../examples/brief/run.brief.json) replies also work through the [offline CLI](brief-cli.md).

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

## What the two rendering paths share

The moving boat, course, buildings and cameras use local metres. The boat supplies its position, forward direction and speed to the water. The renderer computes the bow wave and two propeller trails where the camera rays meet the water. Turning the camera, taking the controls and seeking in Studio all use the same scene clock for that sample. No trail of previous frames needs to be retained. At rest, the boat generates no foam.

Glass, shadow, distance haze and water are evaluated before the color pass. Both paths leave highlight headroom for the pale roof, mix light into nearby darker areas and keep the corners slightly darker. The detailed software path for settled covers and export also compares nearby depths to add shading where surfaces meet. Flat inclines and large depth discontinuities are excluded. The interactive software path skips this extra calculation. The [benchmark](../performance/README.md) reports software draw, scheduling and isolated color-pass times separately.

The [source inventory](../DEPLOYMENT.md) and [synthetic narration inventory](../THIRD_PARTY_NOTICES.md) list what enters the static build. None of the games requires a map key, external model, remote texture or third-party renderer.

### Light at the water's edge

The renderer bakes a single-channel, 768 by 768 light field from the low lamps, luminous rails and storefronts. Each texel spans three local metres. The 576 KiB field remains in place as the camera or time of day changes. Its outer ring is dark so clamped samples outside the model cannot light up the horizon. WebGL samples it on pavement, low surfaces and nearby water. Software uses the same field with bilinear sampling on the pavement and separate projected lamp halos. Rooms vary in brightness, the far shore has staggered tower clusters and the haze thins near the top of the skyline.

The detailed software path also keeps one row of original pixels to soften thin, high-contrast edges before the color transform. This protects the appearance of closely spaced rails and window frames. The interactive software renderer omits that pass to conserve frame time. Controls, pointer, transcript and caption text remain separate from the picture. These are approximations of lighting and lens behavior. The scene is procedurally modeled and does not reproduce surveyed buildings, a physical weather model or a live Singapore feed.

For local voice playback, [start the preview server](../DEPLOYMENT.md#build-locally). It supports byte ranges so the browser can start in the middle of a newly selected take. With other hosts, check that the active voice status survives jumps to an unloaded chapter. A media failure keeps the tour usable with captions.
