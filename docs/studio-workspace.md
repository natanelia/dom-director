# Studio: the video-style editing workspace

Implementation candidate from design #22, model/media work #23–#25, and workspace #26. Check the current PR, deployment and public-verification runs before treating a particular revision as published. Studio packages remain private and unpublished to npm.

Open `studio.html` for Skyline flight or `studio.html?example=run` for Bay Run. The [two Marina Bay films](marina-bay.md) share a playable city. The scene rail previews each supported shot. **Try controls** pauses the preview to let you use the actual app. Return to editing to restore the directed view. Use `?example=earth` or `?example=orbit` for the older fixtures. The playhead synchronizes the camera, cursor, voiceover and closed captions. Visual playback never dispatches application actions.

**Agent draft** supplies a goal, approved target labels and [reply instructions](agent-brief.md). Paste the response or load a local example. Check the proposed scenes before using the draft or downloading the reviewed Tour. Changing the inputs invalidates the review. Save the rich project to keep later edits. A Tour records the linear review, while a project can contain local takes, word links and extra tracks. The [offline CLI](brief-cli.md) supports the same brief.

## Use the workspace

Open the sample, select a timeline clip or use CC / Voice / Cursor / Camera, and edit its inspector. Text previews immediately; leaving a field commits a valid edit. Invalid input remains visible and blocks preview/export rather than silently playing an older version. Escape discards an uncommitted field edit. Undo/redo operate on committed project changes; native text-field shortcuts remain native.

Preview tour starts from the beginning. The transport supports play/pause, stop, restart, seeking, a selected-clip loop, sound and captions. Camera zoom changes the authored composition; Canvas view only magnifies the editor; Timeline zoom changes time-axis scale. Motion off respects reduced-motion viewing. The app remains inert while editing and previewing, so a simulated click never becomes a real app action.

The timeline supports selecting, moving, trimming, splitting, duplicating and deleting clips, snapping, explicit ripple movement, track visibility and locks. Exact timing inputs and the Clip list provide alternatives to dragging. Scenes can be added from approved focus choices, reordered, [duplicated with all their tracks and independent timing links](scene-duplication.md), and deleted. Illegal overlap, missing targets and locked-track changes fail explicitly.

## Intro and outro title cards

1. Choose **Add scene → Intro** to insert a card before the first scene, or **Outro** to put one after the last scene. Either works on its own.
2. In **Title card**, edit **Product name** and **Tagline**. For example, open with “Atlas” and “Find your next route”, then end with “Plan your first trip”. Keep at least one of the name, tagline or logo. Long lines wrap to fit.
3. Use **Choose logo** for a local PNG, JPEG or WebP up to 4 MiB. Studio saves a static, proportionally resized copy in the project. Transparent backgrounds work. Add a **Logo description** when the image conveys something the text leaves out. Choose contrasting text and background colors.
4. Set **Scene duration (s)** from 0.25 to 180 seconds. The default is three seconds. **Scene title** labels the timeline and exported chapter. Changing it leaves the on-screen wording alone.
5. Use **Preview tour** to watch from the beginning. **Save project** keeps the cards and logo in the `.director` file.

When there's a card at the other end, the new one starts with a copy of its logo, colors and text. Edit the closing line independently. Duration, captions and narration are separate. You can also move, duplicate, delete and undo cards like other scenes.

Adding an intro shifts the following scenes and their audio and subtitles together. Locked tracks can block that shift. Cards start silent and stay visible with **CC** off. You can add a caption separately. Camera and cursor controls apply only to app scenes. A card belongs to the Studio project and rendered video. A core Tour or subtitle file cannot represent its artwork.

## Four editing tracks

**CC.** Edit text, timing, font family, weight, size, color, outline, background, width, padding, alignment and position. Apply themes to a caption, its language track or project default. Overrides remain explicit. Import a plain VTT/SRT file as a reviewed language track. Optional word highlighting has editable word boundaries; evenly distributed words are an approximate authoring starting point, not speech alignment. Changing a caption with word timing asks before clearing those timings and does not rewrite voice audio.

**Voice.** Edit narration text separately from the actual take. Import audio, select an available take, load a measured waveform, set source trim, volume and fades. Microphone recording is requested only after Record take, only where browser recording APIs are available. Otherwise import remains available. Cancellation releases late-arriving streams and cannot close an unrelated newer dialog. No recording is uploaded automatically.

The [A/B voice comparison](voice-audition.md) lets you listen to the current clip and proposed take before replacing anything. Opening it is silent; explicit Listen buttons play sound even when tour preview is muted. Switching, closing or editing stops the audition without changing the draft or playhead.

Replacing a take has a review step. Keep scene timing accepts the full take only when it fits. [Fit scene to voice](voice-retiming-review.md) shows exact before/after positions for captions, authored words, camera/cursor keys and gestures, later-scene movement, and the voice source window before committing. Expand each track group and page through longer lists; hidden-language and off-window items remain visible in the review. Cancel leaves the draft unchanged; one Undo restores an accepted replacement. Audio is never time-stretched. Project timing uses whole milliseconds; decoded audio metadata is quantized to the nearest millisecond while original bytes and decoded samples are unchanged.

**Voice identity / delivery style.** The integration accepts an explicit host-owned provider via `connectVoiceProvider`. Only the provider's declared voices and styles are offered. Generate requires confirmation before sending authored narration. Responses retain their initiating revision and provider; stale results cannot replace newer edits. The public Studio has **no connected voice-generation service**. It does not claim that volume or fades change a speaker's delivery, nor does it offer a fake AI generator. Tests use a declared synthetic provider, not a production voice service.

**Cursor.** Select arrow, hand or dot, size, fill, outline, halo and trail. Edit keyframe targets, offsets, curve and easing; drag canvas handles or enter exact values. Add visual click, double-click and hold markers. Appearance changes preserve the authored path. These are presentation gestures, not browser-trusted input.

**Camera.** Select approved focus targets and edit position, zoom, keyframe time and easing. Add a key at the playhead, remove a key, or adjust a canvas handle. Camera/cursor source windows survive clip splitting without restarting the original easing. Timeline sampling never repeats application effects.

## Keep the project

Save project downloads a `.director` file containing the rich project and local audio chunks with checksums. Open validates the document and audio before explicitly replacing the current draft. Save before refreshing: there is no cloud or browser autosave. Original prepared sample takes are host references, so reopening needs a host that supplies those approved samples; the file is not a standalone website.

VTT/SRT export carries caption text and timing, not Studio appearance, camera motion or audio. The rich project is not the older core `Tour` JSON and must not be flattened through the small storyboard importer. The core API and older agent lab remain usable.

## Current limits

The [local video renderer](video-export.md) exports compatible Marina Bay, Earth and Orbit projects to MP4/WebM. This build does not provide browser-only video rendering, interactive project publishing, branch/wait authoring, a full audio-mixer workspace with buses/effects, automatic speech alignment, a built-in paid voice provider, arbitrary-site capture, cloud storage or collaboration. The public fixture has a 960 × 540 editing surface and approved target names. Adopting applications need their own deliberate host integration.

Physical-device microphone codecs, download behavior, on-screen keyboards, assistive technology and real-user usability remain manual acceptance work under issue #19. Linux browser-engine tests do not certify physical Safari/iOS/Android or screen readers. The Studio audit retains both automated violations and incomplete findings; user-chosen caption themes can still require contrast review.

## Verification

`node --test packages/studio/test/*.test.js` checks the model, timing, media, provider and bundle contracts. `tools/check_studio.py` installs actual tarballs and compiles typed consumers. `studio-tests/publication_test.py` proves that future internal Studio modules cannot enter the public artifact without explicit allowlisting.

`studio-tests/browser_test.py` and `review_test.py` run creator workflows in Chromium, Firefox and WebKit against staged artifacts and then the verified public revision. Permission denial/cancellation tests use explicitly synthetic recording boundaries; a separate test checks the unsupported-recording fallback without asking for a microphone. Duration-retiming assertions remain exact across engines.

`studio-tests/accessibility.py` audits the actual Studio's CC, voice, cursor, camera, word-timing, invalid-input, mobile and export-dialog states using pinned axe-core. It is a separate audit from the older demo and agent playground. Inspect its retained report, screenshots and current CI conclusion; this document does not turn a test definition into a passing result.

## Voice mix export

Export → Voice WAV renders the whole tour or the selected scene to a 48 kHz,
16-bit mono/stereo WAV. It uses enabled voice tracks, their timeline placement,
source trims, gain and fades. Gaps remain silent; simultaneous voice tracks are
mixed. Preview's Sound off switch does not mute this export. Disabled tracks and
zero-gain clips are excluded. An enabled, audible clip without a take blocks export
rather than silently dropping narration. Missing or undecodable audio also blocks it.

The operation uses local OfflineAudioContext rendering, not screen or microphone
capture. Prepared sample takes may load from the approved host; no audio is sent
to a provider. Rendering does not play through the speakers. The ready dialog reports
clipping; samples above full scale are clamped when converted to PCM16. Lower gain
and render again to avoid distortion. There is no automatic normalization or mastering.

Render and download are separate explicit actions. Cancellation, closing the progress
dialog, or a stale project revision prevents download. The browser's offline render
itself has no close API; cancellation disconnects owned nodes and discards its late
result. WAV encoding yields between blocks so cancellation remains responsive.

Exports are limited to five minutes and 64 MiB of output to bound memory. Use a
scene/range for longer projects. Source decode and browser resampling can vary across
engines; this is not a bit-identical cross-browser or physical-device certification.
Saving the editable `.director` project remains separate. A WAV contains no captions,
camera animation, cursor, project metadata or interactivity, and is not video export.

The reusable `@dom-director/studio/audio-export` entry exposes `planVoiceMix` (pure,
no loading) and `renderVoiceMix` (host-provided media bank, optional bounded range,
44.1/48 kHz, mono/stereo, AbortSignal and stage progress). It imports in Node without
creating browser globals; actual rendering needs OfflineAudioContext or an explicit
host factory. The public fixture offers only the tested 48 kHz preset.

Evidence: `packages/studio/test/audio-export.test.js` covers planning, WAV structure,
fades, overlapping tracks, clipping, failure and cancellation. `studio-tests/audio_export_test.py`
checks actual browser-rendered sample values, decoded WAV downloads and creator flows,
and is included in the existing staged and public three-engine review runner.
Test definitions alone are not passing results; inspect the associated CI run.

Platform reference: [Web Audio API 1.0 — OfflineAudioContext](https://www.w3.org/TR/webaudio-1.0/#OfflineAudioContext)
(accessed 8 November 2026). Rendering and encoding do not trigger application actions.
