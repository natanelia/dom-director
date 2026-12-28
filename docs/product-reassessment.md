# DOM Director product review and delivery checklist

Started 27 December 2026 UTC against `f95f01e`. Completed locally on 28 December 2026 UTC. The evidence below the 14 items records what changed, how it was measured, which checks initially failed and what is still unverified.

## What deserves to exist

The moment worth building for is the handoff. A person sees a short explanation, takes control of the same interface and completes a task. A team can repair a changed step without re-recording the whole walkthrough. Product educators and support engineers who can work with their application's developers are the primary audience. Launch and sales teams can reuse the edited story, and developers can integrate a controlled surface.

The flagship should answer three questions in order. Can I see what the product does? Can I do it myself? Can my team make and maintain one? At the start of this review, the Earth demo changed a live app, but hid sound, repeated its instruction in two places and spent much of the opening screen on a slogan. The agent example made three generic scenes in a separate editor. It had no direct route from a concise agent response to Studio’s four tracks. The runtime had extensive examples and regression tests, with no exhaustive safety check of command sequences.

This is a product hypothesis based on the source and the working examples. It takes interviews and observed completion on real host apps to establish demand or conversion. Avoid promising a recording tool for any URL. Integrators must register targets, authorize behavior and own changes to their app. An agent can write the full presentation while a person retains review, media and publication decisions.

## Revised flagship after the request for a playable Singapore twin

Use one hand-built, three-dimensional Marina Bay setting for the two replacement demos. The skyline tour teaches camera and lighting controls. The bay run teaches piloting a boat and completing a circuit. Show them first in the player and Studio. Keep the former Earth and Orbit examples at explicit, unadvertised compatibility URLs for saved links, existing edits and regression evidence. The original self-contained prototype stays separate. References to Earth in the initial criteria below also apply to the new flagship tours.

The strongest proof is the handoff from a moving shot to the same place under the visitor’s control. Both experiences need mouse, keyboard and touch input, responsive layouts, accessible alternatives, opt-in narrated tours, captions, real practice gates, a way out and a clean restart. Keep models, materials and motion local. This is an illustrated spatial approximation. No live map, measured traffic, navigation, safety guidance or endorsement is implied.

## Work and acceptance criteria

- [x] **1. Let visitors experience the handoff quickly.** Lead with the live demo, a plain description of the problem and an obvious route to hands-on practice. Keep both Earth and the Orbit product dashboard reachable. Expose Studio and the agent path without requiring a source checkout. Show how this helps launches, onboarding, support and integration, with a useful action for each audience. Make the page title, description, examples, notes, README and developer entry points agree about what is available. Keep the archived prototype intact.
- [x] **2. Direct a legible film on a working interface.** Keep the eight Earth checkpoints and real Watch, Try and Guide semantics. Frame the active control and its result, keep highlights inside the stage, remove repeated coaching, keep the pause target stable, and make the viewer's next action obvious. Inspect desktop and narrow screenshots during motion, at pause and at handoff. Verify keyboard, exit, reduced motion and transcript access.
- [x] **3. Give voice and captions independent controls.** Prepare an original English narration for the flagship. Align short phrase captions and the full transcript to the same script, use the existing narration clock, offer explicit sound opt-in and keep silent playback functional after media failure. Check for zero default media fetches, time continuity and frozen pause, across scene changes and takeover. Offer matching prepared narration in Studio with an explicit choice. Preserve local voice replacement and text-only editing. Document audio provenance and account for every published byte.
- [x] **4. Let an agent author an entire draft with a compact reply.** Design a versioned, closed JSON brief with stable scene IDs, approved semantic targets, concise lines and optional direction. Generate timing, camera moves, cursor travel, voice scripts and CC deterministically. Produce both a validated linear Watch Tour and an editable Studio project from that brief. Keep rich projects and interactive scripts independent. Reject unknown targets, duplicate keys, executable fields, external assets, excess size and invalid timing with useful paths. Test data-only behavior, determinism, continuity and negative cases. Include schema, types, working examples and packed-package checks.
- [x] **5. Finish the authoring loop.** Let creators specify a goal and copy a small, approved catalog and output instructions. Accept an agent's reply, show a scene-by-scene review, and require a deliberate action to use it. Preserve existing work on rejection or cancellation. Invalidate old reviews on edits. Demonstrate preview, editing, undo, save/reopen, subtitle export and the runnable Tour. Supply an offline command for agents to validate and build files without operating the GUI. No live provider, telemetry, autosave, grants or hidden host calls.
- [x] **6. Measure token spend.** Compare the serialized agent context and reply with the equivalent full JSON outputs on matched stories of several lengths. Count real tokens with a named tokenizer as well as bytes. Report the setup cost, savings and limits of this comparison. Add a repeatable regression check, keeping tokenizer tooling out of production.
- [x] **7. Check the dangerous transitions formally.** Specify an independent finite model and explore bounded command and asynchronous completion sequences against actual playback code. Check blocked seeks, no effects on seek, at-most-once successful dispatch per visit, interrupted work, unknown outcomes, pause ownership, stop and terminal destruction in the stated scope. Report bounds, states, transitions and reproducible counterexamples. Put the check in the normal test path and repair any demonstrated defects. State exactly what remains outside the model.
- [x] **8. Improve maintainability and measure the hot paths.** Keep parsing, planning, presentation, media and host authority separate. Remove repeated per-frame project scans and redundant display writes where measurements justify the change. Preserve live geometry checks and permission checks. Compare matched before/after samples and run the repository benchmark and 100-cycle cleanup check. Keep the core dependency-free.
- [x] **9. Verify the integrated result.** Run design, types, model, package, browser, accessibility, media and deployment-contract checks against freshly staged output. Exercise all three supported engines where available. Check actual agent and playback interactions, review screenshots, retain incomplete audit findings, inspect the diff and obtain independent code review. Report failures and environment gaps separately from passed checks. Record the actual branch, commits, PR and publication state.
- [x] **10. Build a recognizable Marina Bay scene.** Lay out water, promenades, the three towers with a continuous SkyPark, ArtScience Museum, Helix Bridge, Flyer, gardens and downtown skyline. Add legible changes of light, water, reflections and scale. Inspect real browser views from air and water. Use the same projected geometry when WebGL is unavailable. Keep assets original, named and local.
- [x] **11. Make both examples playable.** Support free camera movement, landmark selection, time of day, labels and reset. Add a steerable boat, progressive course, speed, boost, an accessible route aid and completion feedback. Match the map to the water, keep manual and scripted state separate, test fixed-step motion and pause on takeover, exit or hidden pages. Preserve steering and an obvious exit on narrow screens.
- [x] **12. Direct and deliver both new stories.** Make the two Marina Bay examples the primary public and Studio destinations. Give each a bespoke shot sequence, opt-in English narration, linked timed captions, transcript, Watch, Try and Guide, an agent catalog and an editable project. Verify the local render path and handoff. Document all added build paths, legacy entry points, performance costs and verification limits. Exercise the actual experiences in the staged publishing checks.
- [x] **13. Rebuild the web layout around the experience.** After the owner's layout feedback, replace the tall sales introduction and stacked panels with an opening frame from the real 3D scene. Fit the shot, promise, immediate actions and example switcher into the initial desktop view. Show a large composition over a compact reading area on phones. Make Studio a working editor with a larger scene, real shot previews, clear inspector names and accessible return from interaction. Inspect desktop, tablet, short, narrow, portrait and reduced-motion states for occlusion, readability, focus, control accessibility and clipped shots.
- [x] **14. Add photographic post-processing.** Protect bright roofs, bring out shadows and keep soft reflected light around the promenade and lit glass. Use daylight-dependent contrast and color, a subtle edge falloff and stable treatment of gradients. Keep text and input outside the effect. Inspect daylight, dusk, night and moving water in the real renderer. Preserve repeatable seeking, correct resizing, teardown, automatic fallback and a measured software frame cost. Include the treatment in both standalone films.

## Trade-offs that matter after the first demo

| Temptation | Consequence | Design decision |
| --- | --- | --- |
| Send the whole DOM to a model | Leaks values and makes small edits expensive | Export approved IDs and labels plus the author's intent. Treat every returned field as data. |
| Make a simulated click authoritative | Seeking or retrying could repeat an application change | Keep generated drafts visual-only. Require an explicit host integration for effects. |
| Infer a missing target from a similar label | The camera could point at the wrong operation after a redesign | Stop at the offending scene and require a corrected target ID. |
| Use voice as the only explanation | Muted, blocked or inaccessible audio loses the story | Ship timed CC and a complete transcript. Keep playback independent of provider access. |
| Convert a rich project back through a smaller format | Edits, timing links and local takes can disappear | Compile forward into two validated outputs. Keep existing projects editable in their own format. |
| Optimize by caching everything | Stale geometry or permissions can outlive a host change | Precompute immutable timeline data only. Recheck the live host at its existing boundaries. |
| Call tests proof of a flawless release | Hidden assumptions become a support promise | Publish the model bounds, measured conditions, open manual checks and actual deployment state. |

## What real adoption would still need to establish

Ask a new creator to produce a three-scene walkthrough, then rename one target and revise one line. Observe time to a usable preview, manual repairs and whether unrelated edits survive. Ask a first-time viewer to complete the same live task with sound off, then return to it after an interruption. Compare successful unassisted completion and wrong turns with their existing help material. Record this through consented sessions without adding tracking to the product. Physical mobile and assistive-technology acceptance remain separate work with the relevant devices and people.

## Delivery evidence

### The product decision

Build for teams that can register controls on their own app. The recurring problem is keeping an explanation accurate as the interface changes, especially when a user needs to complete the next step unaided. A short film teaches the action. The working interface lets the viewer do it, and the timeline lets its author repair one scene. The two Singapore experiences make the transfer of control visible. Orbit still provides a conventional dashboard, a condition and an approval that cannot be delegated to a simulated click.

The [validation record](evidence/product-validation.json) ties each measurement to the tested build. The [public guide](../site/README.md) maps the entry points. [Marina Bay](marina-bay.md) covers flying, racing, handoff and accessible controls. [Studio](studio-workspace.md) explains editing and recovery. The free camera, speedboat, gates and controls are implemented by the host. A writing agent supplies scene choices and lines within a reviewed catalog. Generating an arbitrary app, managing its data and approving actions are outside the author's brief.

### Authoring, sound and verification

- The [agent reply format](agent-brief.md), [schema](../schemas/brief.schema.json), [examples](../examples/brief/) and [offline command](brief-cli.md) produce camera, cursor, narration text and captions for each scene. Studio accepts the resulting project. Watch accepts a validated linear Tour on the matching host. New writing needs its own recording if speech is desired. The host owns practice conditions and effects. Human review precedes applying a browser draft.
- Across the [five measured stories](evidence/brief-tokens.json), the serialized context and reply used 367–638 tokens with `o200k_base`. Skyline used 312 for context and 269 for the reply. Bay Run used 308 and 270. Their equivalent expanded Studio project outputs alone used 2,575 and 2,519. These counts measure representation size. Provider pricing, retries and chat overhead vary.
- In the [Waterfront discovery trial](evidence/agent-trial.json), a writing agent received a new goal and the Skyline catalog. Its first reply directed the viewer to the museum, the Helix Bridge and the night controls. It compiled unchanged into a 29-second project, Watch Tour and WebVTT file. The context used 328 tokens and the reply 119, compared with 699 for the Tour and 1,279 for the editable project. This is one observed result. The record includes the input, reply and file hashes.
- The 12 Marina Bay and eight Earth recordings are [original synthetic English takes](../THIRD_PARTY_NOTICES.md). Every decoded take lasts seven seconds at 48 kHz. Peak levels remained below full scale. The 12 phrase transitions in the two Marina Bay tours matched the start of the second utterance after a measured pause, using 10 ms windows at a −46 dB threshold. Voice starts off in the public player. Captions, transcript, motion controls and exit remain available independently.
- The [finite effect model](../verification/effect-safety/README.md) compared real runtime behavior across 3,243 replays, 222 reachable abstract states and 2,421 enabled transitions. The longest representative was 13 steps within a cap of 16. No reachable abstract states remained unexpanded. This covers one Guide scene, a persistent action in one visit and defined asynchronous outcomes. It cannot establish the correctness of arbitrary hosts, longer histories with hidden state, media, shaders or the whole application.

### Regressions found and repaired

An independent code review identified a seek across unavailable audio ranges and a reentrant Play during coincident barriers. The resulting fixes preserve the original position or use the configured media failure policy, and prevent the clock starting before the next barrier. Browser checks also exposed a stale lap readout after the film, a false steering credit for coasting straight ahead and missing mouse-only drag input on touch-capable Firefox. The focused follow-up covered capture cleanup, simultaneous inputs and fragment derivatives across the water horizon. The [shader probe](../site-tests/bay_gpu.js) checks actual compilation, resizing, repeatability, wake changes, partial initialization failures, cleanup and fallback after a synthetic context-loss event.

Two timing issues also appeared during the integrated checks. The Orbit cursor could reach its destination while the range input still showed an earlier time. The strengthened first-arrival assertion reproduced the mismatch in all three engines. The host now presents the actual rounded playback position and skips unchanged positions. The narration clock could fall back to text on a seek to a new take with a local file server that ignored byte ranges. The [local preview](../tools/preview_site.py) now serves single MP3 ranges from a verified snapshot. A full response handles conditional requests without a matching validator. The preview is explicit, local and separate from the SDK.

The initial software lighting prototype added about four milliseconds to the median desktop orbit draw in both matched comparisons. Drawing the opaque city before the ground avoids shading pavement behind buildings. The shadow and light samplers use the same spatial coordinates. The final filter combines the red and blue channel calculations without changing the result in 168 comparison cases spanning 13,168,752 pixels. More detailed edge filtering stays on settled covers and exports. A review caught a discontinuity when a dark cell bordered a bright light and a missed WebGL upload error. The corrected sampler includes all four neighbours. An initialization error now releases the renderer's resources and selects the fallback.

### Where time goes

The [SDK benchmark](../performance/run.py) includes the host update and the synchronous player callback. It excludes paint and rasterization. On the same Linux and Chromium build, with five warmups and 20 measured runs of 30 frames per workload, the 95th percentile stayed within the provisional 3 ms budget.

| Host fixture | Original `f95f01e` | Candidate `87cf318` |
| --- | ---: | ---: |
| 1,000 static elements | 0.4 ms | 0.4 ms |
| 10,000 static elements | 0.4 ms | 0.4 ms |
| 1,000 updating elements | 2.5 ms | 1.9 ms |

The 100-cycle cleanup check ended with no owned observers, listeners, animation frames or overlays, with restored styles and unchanged host DOM. Its counters cover those resources only. The paired surface construction check passed all nine correctness cases.

The [Studio comparison](../performance/studio.mjs) used the same projects and sampled positions in both versions, running original, candidate, candidate, original. Each pass included five warmups and 20 runs of 1,024 samples. Output checksums matched. With 60 scenes and 660 clips, the 95th percentile of the per-run mean sample time went from 129.9–169.8 µs to 14.0–16.1 µs. Building the timeline index costs time upfront. The corresponding setup figures were 13.9–14.9 ms and 14.1–17.5 ms. With just three scenes and 15 clips, the sampling figures were 22.4–23.2 µs and 12.7–18.4 µs. The change matters most for larger projects that are sampled many times.

The [software scene benchmark](../performance/bay.mjs) measures an entire game draw separately from the SDK. Four camera and water workloads used eight warmups and 48 animation callbacks each. The isolated color pass runs on a copy of an already rendered frame and excludes readback and copying. Median callback intervals were 16.7 ms except for boost at the larger size, which logged 33.2 ms.

| Software buffer | Median draw across cases | Median color pass across cases | 95th percentile callback interval |
| --- | ---: | ---: | ---: |
| 768 × 432 | 17.1–23.0 ms | 2.7–3.6 ms | 33.3–33.4 ms |
| 390 × 490 | 11.6–13.5 ms | 1.7–2.8 ms | 16.7–16.8 ms |

To isolate the later lighting work, two paired runs reversed the order of the scene at `be0e138` and the final one. Both already included color grading. The change in the mean of each pair of median draw times ranged from −1.50 to +1.05 ms across the eight workloads. The largest increase was the larger buffer with the speedboat boosting. Browser scheduling, graphics drivers and hardware can change all of these figures. These are local measurements with software rendering.

### The viewer and creator paths

| Starting point | What the visitor can establish | What the host still owns |
| --- | --- | --- |
| Launch or sales | Watch a narrated camera move, change the cut and share a linear movie | Which real outcome the story should demonstrate |
| Onboarding | Take the controls, try the actual steering or view controls and restart practice | A safe fixture and a meaningful completion condition |
| Support and training | Seek by transcript, turn off motion or sound, and advance one step at a time | Accurate instructions, keyboard equivalents and escalation when the step cannot be completed |
| Product engineering | Inspect the current scene and the full validated script, including the Orbit approval boundary | Binding stable targets and deciding how application changes are authorized |
| Agent authoring | Provide one approved catalog, review the complete proposed sequence and open it in Studio | Approving the draft, any replacement media and the final handoff |

A first-time visitor can watch and immediately take control of the same view. Practice begins in a separate fixture so a demonstration cannot earn credit for the user. Skyline flight allows a choice of eight destinations, orbital movement, zoom, daylight, labels, map and reset. Bay Run adds acceleration and braking, two camera views, cruise, boost, course assistance, a nine-gate lap, restart and same-session best time. The model, course and simulated speeds are illustrative.

A creator can revise the shot, cursor, line or caption independently. Both prepared films use six seven-second scenes. The separately delivered cuts have a slightly tighter lens and adjusted cursor and subtitle positions to fill a 16:9 export and keep the controls visible. Project references resolve against the included local assets. The browser download for a generated agent draft has script text in its voice track until the creator attaches audio.

### Frame and sound checks

Both live experiences ran from first play through takeover and exit in Chromium, Firefox and WebKit. In every case, playback reached exactly 42 seconds of presentation time. The observer saw all six audio scenes, all 12 caption changes in order and no backward clock jumps. It checked successive animation frames, so its delay figures include the time until the next observation. The table compares the player's displayed position with the scheduled cue start. It cannot measure acoustic latency.

| Browser on Linux | Skyline flight elapsed | Bay Run elapsed | Longest observed delay, Skyline / Run |
| --- | ---: | ---: | ---: |
| Chromium 143 | 43.61 s | 43.38 s | 86 / 70 ms |
| Firefox 144 | 43.96 s | 43.80 s | 70 / 51 ms |
| WebKit 26 | 44.67 s | 44.77 s | 153 / 127 ms |

Elapsed times include starting the player and loading the six takes through a virtual PulseAudio output configured with `norewinds=1`. An earlier diagnostic with the default virtual output took 42.85–56.33 seconds. Audio buffering can lengthen wall time while the visuals and captions follow the media clock. Fixed-rate exports avoid these starts between scenes.

The archived prototype exposed a separate Firefox test failure. After 450 ms its seek value was zero. Across three instrumented starts with the default virtual output, two still had both the media element and the displayed time at zero after that interval, despite the browser reporting playback. With the short buffer, all three displayed more than 100 ms by 259 ms. The [Firefox CI setup](../tools/install_test_browser.sh) at `c288d81` now requests the short buffer. The original 28-test prototype suite passed with these commands. Its assertion and the historical HTML are unchanged. Both the original failure and the timing observations are in the verification archive.

[The export workflow](video-export.md) uses a local renderer with a fixed scene clock. Both 720p MP4s were encoded in a single pass from their own editable projects. Each has 1,008 distinct source frames, 168 per scene, at 24 frames per second. All 12 caption positions per project cleared the instrument panels and matched the active scene at the sampled times. The SRT and WebVTT files agreed on all 24 cues and matched the projects. These copies have captions in the picture.

The first Skyline export was interrupted after 486 frames. A direct seek comparison at 19 seconds showed identical source canvas data and occasional one-level color differences in the browser screenshot. A fresh uninterrupted export reproduced all 486 sequential frames byte for byte. The full movie was kept. Reproducibility depends on the renderer, fonts, browser and capture path.

FFprobe counted 1,008 encoded H.264 frames in each file. The AAC tracks were decoded at 48 kHz and matched against the source MP3 for each scene. The best alignment for every take was at zero additional samples. Integrated loudness was −13.1 LUFS for Skyline flight and −13.0 LUFS for Bay Run, with true peaks of −2.4 and −1.9 dBTP. The mixer reported zero clipped samples in each export.

The 1080p editions have a selectable English track and six named chapters. The first packaging attempt stripped chapter titles along with other metadata. A later visual check found that a player's default subtitle position covered the bottom row of flight controls. The [local exporter](video-export.md#choose-how-viewers-read-the-film) now supports `--subtitle-track` and `--chapters` separately. For the selectable Marina Bay cut, it raises the controls before measuring cursor targets and shades the lower strip. This leaves the live player and the default styled export unchanged.

The final high-resolution editions were rendered again with both options. Each had 1,008 distinct input frames. The encoded H.264 and AAC streams kept their hashes when the text tracks were added. All 24 subtitles and 12 chapter titles and times matched the source projects. Checking every decoded frame with FFmpeg's libass renderer found at least 83 output pixels between the lower instruments and the rendered text in both films. This compares actual subtitle bounds to the instrument positions derived from 24 sampled layouts and the saved camera at each frame. Other players may position selectable text differently. Use the captioned 720p editions for fixed placement.

An independent reviewer found that a codec may trim spaces or interpret formatting escapes. The exporter now checks a small subtitle-only MP4 before it encodes any frames. It normalizes CRLF to LF, then checks cue times and the actual text bytes. A mismatch identifies the cue without including authored text in the report. A second check covers the finished file. Disabled or empty selections fail explicitly. The same excerpt exported with only `--chapters` can still use the styled captions, and both modes work with `--silent`.

### Framing and accessibility

The page opens on a real frame from the same renderer used during play. On desktop the skyline leaves space for the headline. The picture, controls and example switcher share the first screen. Phone layouts move the introduction below the scene or, in short landscape views, keep a compact introduction over it. The editor gives the selected shot most of the available width and separates editing from interaction.

The first contrast probe found pale water behind the small location label and a low-contrast orange full stop. It sampled the scene behind the actual letter shapes using black and white masks. The revised layout shades the lower edge of the scene and uses a brighter accent. In Chromium, 400 sampled text regions across 16 viewport sizes and both covers cleared the probe's thresholds of 3:1 for large text and 4.5:1 for other text. These samples used settled frames at one display density. They cannot certify every camera position, font or display.

A 320-pixel phone screenshot revealed that the native landmark selector clipped long place names even when every control was tappable. The menu now uses more of the gap beside the controls, and the exit label replaces the full-screen icon on small screens. The [browser regression](../site-tests/bay_browser_test.py) checks the native width of the widest option and the space between the menu and the tools.

The [automated public audit](../site-tests/accessibility_security.py) covered 22 states and the [Studio audit](../studio-tests/accessibility.py) covered 58. At `87cf318`, axe 4.10.3 reported zero violations. The reports retain 21 public and 53 Studio incomplete color-contrast results, covering 240 and 842 node observations respectively. A node can occur in multiple states. The earlier label warning on the scrollable JSON panel was resolved by making it a named region. Keyboard entry, Page Down, Escape and focus restoration were checked in all three engines. The local content security policy fixture also passed. Real deployment headers, assistive technology and physical touch devices require separate checks.

### What is in each build

The [staged inventory](../DEPLOYMENT.md#staged-inventory-changes) at `87cf318` has 107 files including the manifest, totaling 3,594,431 bytes before transport compression. Its 106 listed SHA-256 digests matched. The 17 files under `bay/` account for 180,703 bytes. The 12 new Marina Bay takes use 1,010,148 bytes and the eight Earth takes use 682,752. The hosted player requests no narration before opt-in. Page load and network transfer depend on the browser cache and hosting configuration.

The handoff also includes a separate single-file preview for opening from disk. It embeds the local scripts, styles and 26 narration assets along with the original standalone prototype. Audio objects for the new demos are created on demand. The file opens offline, so its initial size includes all recordings. The companion ZIP includes both this preview and the exact multi-file stage, a loopback server, the three projects, script data, subtitles, examples and the offline agent command. Those extra handoff files stay outside the Pages inventory.

For each browser, the offline checks covered silent Watch and takeover, switching demos, playing speech, seeking to an unloaded take, hiding captions, waiting for practice input, saving and reopening, the three-scene agent trial, older examples and a phone-sized touch interaction. No remote requests, policy errors or page errors were observed. Chromium and Firefox had Playwright offline mode enabled. The test WebKit build blocked even a minimal local file in that mode, so the WebKit run blocked HTTP and HTTPS directly while permitting file navigation.

### Integrated verification and release state

The [validation record](evidence/product-validation.json) identifies the original revision, tested stage, browser versions, test groups, timing conditions, artifact hashes and model limits. The following counts describe separate suites. Running the same scenario in three engines exercises three environments.

| Suite | Verified locally |
| --- | --- |
| Main Node and Python suites | 734 passing tests across the model, runtime, Studio, React bindings, site, build, preview and publication tests |
| Design, generated code and installed consumers | Design checks, both builds, generated declaration diff, core and Studio package checks, and the token comparison passed |
| Core browser suites | 115 per engine on Chromium, Firefox and WebKit |
| Public player and authoring | 15 Marina Bay, 18 compatibility and 16 agent cases per engine, including the separately run Firefox WebGL case |
| Studio | Six startup, 20 editor, 184 review and four disclosure cases per engine |
| Real React projects | Three server rendering checks each on 18.3.1 and 19.3.1. Nine browser checks on 18 in Chromium and on 19 in each engine |
| Prototype | 28 per engine after the Firefox audio setup fix. The historical model tests and standalone build also passed |
| Film and staged delivery | 27 local export checks covering 11 model and 16 Chromium cases. Playback, interaction, reduced motion, agent review, offline files and extracted projects exercised in each engine |

The headless Firefox build did not expose WebGL 2. The same shader test passed in windowed Firefox using Xvfb and Mesa. The public, Studio, runtime, React and prototype Firefox tests also passed using the revised audio setup. The lighting comparison was tested separately in each browser after a combined browser process was interrupted. These are local Linux runs with software graphics. An independent code review and focused follow-ups covered the high-risk changes. Automated review is separate from approval of a pull request.

Work is on the local branch `feat/agent-directed-product-demos` based on `f95f01e`. The tested application revision is `87cf318`. The later changes at `c288d81` and `e87f964` cover the Firefox test output and the local movie exporter respectively. Neither changes the public website. At the last remote check on 28 December UTC, main was still at `f95f01e`. The separate [open controls change](https://github.com/natanelia/dom-director/pull/91) was left untouched. No new pull request, remote branch, merge, Pages deployment or package publication was made. The existing public version was outside this local verification.
