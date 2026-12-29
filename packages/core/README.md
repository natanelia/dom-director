# DOM Director core — implementation candidate

Framework-neutral native ES modules with TypeScript declarations and no runtime dependencies. This candidate is private, not published to npm. See the [root quick start](../../README.md), [package preparation](../../PUBLISHING.md) and [release evidence](../../docs/release-candidate.md).

From a source checkout, run `python3 tools/build_runtime.py` at the root to embed the canonical schemas. The camera-only `src/surface.js` entry does not require that build. Packed artifacts contain generated schemas and declarations; the public package entry is `@dom-director/core`, with a camera-only `@dom-director/core/surface` subpath.

## Camera and surface

```js
import {createCamera} from './packages/core/src/index.js';
const camera = createCamera({
  viewport: document.querySelector('#viewport'),
  scene: document.querySelector('#scene'),
  overlay: document.querySelector('#overlay'),
  insets: {bottom: 80},
});
await camera.focus(() => document.querySelector('[data-tour="save"]'), {
  durationMs: 700, paddingPx: 24, maxScale: 3,
});
await camera.reset();
camera.destroy();
```

The host supplies an intentional, initially untransformed wrapper inside a clipped viewport and an independent overlay. Only positive uniform 2D scale and translation are supported. Unsupported ancestors and fixed/sticky descendants select overlay-only mode; `allowPositioned:true` explicitly accepts changed containing-block semantics. No application DOM is silently reparented. Rotation, skew, perspective, CSS zoom and individual transform properties are not approximated.

Camera motion resolves with `completed`, `interrupted` or `destroyed`; malformed input throws `DirectorError`. An AbortSignal cancels a shot without undoing host actions. Reduced motion restores the non-moving overview. Camera focus does not steal keyboard focus.

A managed host can pass a synchronous `projectCamera(camera, box)` function to `createDirector` to adapt the sampled pose to the current safe rectangle. Return a finite `{x, y, scale}` with positive scale. Keep it pure and cheap. It can also run for the previous scene’s cursor departure. The scene, pointer and highlights use the resulting pose together. The timeline retains its original coordinates for replay and resize. Reduced motion and overlay-only mode bypass the function. This hook belongs to trusted host code and cannot be supplied in a Tour.

## Data-only scripts and playback

`compile(jsonTextOrPlainObject)` returns a frozen plan or bounded diagnostics. It validates the canonical schema, resolves narration anchors, checks graph reachability and visual-track conflicts, and never resolves targets or fetches assets. `preview` exposes planned scenes and requested capabilities without copying action arguments.

JSON transport rejects duplicate/reserved keys, invalid Unicode, excessive size/depth, non-finite values and executable data. Host object inputs must be ordinary plain data, not accessors, class instances or proxies. Treat JSON text as the untrusted transport boundary and host resolver functions as separately trusted code.

```js
import {createDirector, mountControls} from './packages/core/src/index.js';
const director = createDirector({
  surface: {viewport, scene, overlay},
  targets: {'app.save': () => document.querySelector('#save')},
});
const result = director.load(script);
if (!result.ok) console.warn(result.diagnostics);
const controls = mountControls(director, controlsContainer);
// Explicit controls call play(), pause(), seek({sceneId,timeMs}), setRate(),
// choose(), next(), stop(), setReducedMotion() or focusTarget().
// Cleanup: controls.destroy(); director.destroy();
```

`setReducedMotion(true)` requests reduced motion for the lifetime of this director, until `setReducedMotion(false)` is called. The system preference always takes precedence: changing it cannot cancel an explicit request, and disabling the request cannot override system reduced motion.

Commands return `{ok,value,revision}` or `{ok:false,diagnostics,revision}`; malformed construction options throw. Load prepares but never autoplays. `inspect()` reports scene-local time, visited path, waiting reasons and revision. `describe()` exposes authored scene/transcript metadata, not action arguments. `on()` observes semantic transitions; `onFrame()` is the opt-in imperative frame channel. `waitForCompletion(runId,{signal})` is bound to a specific run.

Use [declarations](src/index.d.ts), the [canonical schema](../../schemas/tour.schema.json), the [minimal browser consumer](../../examples/browser/index.html) and [Orbit host](../../site/app.mjs) as the implemented contract. Older design proposals are not additional callable APIs.

## Targets and geometry

Register stable semantic IDs through `createTargetRegistry`. A DOM resolver returns one element or null. A virtual `bounds()` adapter returns a **flat** `{x,y,width,height,space:'scene'|'client'}`. Set `dynamic:true` for targets that move without observable DOM changes, or explicitly call `registry.invalidate()` for cheaper host-driven invalidation.

Secret targets cannot resolve. Private targets require an explicit `privateTargets` grant when constructing the registry. Missing, ambiguous, hidden and clipped targets fail explicitly. Reveal a clipped scroll target through a host-approved operation and retry. Native dialog/popover content requires an overlay in a compatible top-layer container; context or a large z-index cannot override that browser rule.

On a managed surface a target may have its own positive uniform 2D scale. Keep the elements between that target and the scene at unit scale. For example, a scaled panel can be a target itself, but measuring a button inside that panel reports `UNSUPPORTED_TRANSFORM`. This applies even when the panel and button appear in the same snapshot. Each snapshot rechecks transforms and tests clipping separately for each target.

The geometry cache measures before writes, distinguishes invalidation from changed coordinates, and suppresses subpixel DOMRect round-trip noise. The noise comparison retains accepted numeric geometry, so repeated small true movements accumulate rather than disappearing indefinitely.

The director pauses active playback and defers rendering while its connected viewport has zero width or height. Once layout returns, a resize or other geometry invalidation redraws the paused presentation; an explicit `play()` resumes it. Disconnected surfaces and invalid targets in a nonempty viewport still fail their normal checks.

## Narration, captions and controls

Provide `narration:{resolveAsset, ...}` to opt into prepared media. The resolver is host-owned; script URI declarations alone do not authorize network access. Silent playback uses presentation time. Opted-in audio has guarded timestamp, startup, stall and early-end handling. `onFailure:'pause'` is explicit recovery; `'text'` continues captioned playback. Playback never completes solely because an untrusted end event fired.

A paused seek may land on a host checkpoint. The clock stays stopped until every checkpoint due there has cleared, including after a reentrant Play. For media with known seekable intervals, a distant request outside those intervals uses the configured failure policy before invoking play. A nonseekable or progressive take already aligned within 100 ms can resume in place. Use byte-range support for precise mid-take restarts. See [bounded verification](../../verification/effect-safety/README.md) for the independent effect model and its scope.

Use `setNarrationEnabled`, `setVolume`, `setCaptions`, `exportCaptions` and the optional native controls. Captions and transcript remain available without sound. Pointer gestures only draw an explanation; they never dispatch trusted input or consent.

Sequential cursor cues ease from the preceding cursor destination, including across scene boundaries. Their positions follow presentation time during playback and seeking. The first cursor enters from the viewport center. After it appears, one neutral pointer remains visible between cues and through scenes without cursor cues; click, touch and drag gestures keep their authored intervals. Stopping, reloading or seeking before the first cue clears the pointer, and reduced motion hides it.

Active scene targets follow the camera. At a scene boundary, the pointer carries its visible position relative to the viewport until the next cue moves it toward its new target. Ordinary pointer motion stays inside the surface's safe area, so a pan cannot carry it offscreen. Explicit drag paths and client-space targets keep their exact coordinates. Completed scenes retain only numeric cursor coordinates, so previous-route elements can unmount.

To move the cursor while a scene pans, start a `point` cue with the camera cue. Ordinary cursor travel uses that camera's remaining duration and easing, capped at the cursor cue's end, while its destination is projected through the current camera on every frame. This works when the camera frames a panel and the cursor points to a control inside it. Without an overlapping camera, cursor travel keeps its usual duration; explicit drags retain their own duration and linear path.

If a click or touch should appear later, end the initial `point` cue at that gesture's start. The pointer arrives first and the gesture starts at the same destination, with no second departure. Orbit uses explicit point travel from `0–900 ms` alongside each `0–1200 ms` pan, preserving its existing `900 ms` cues. Future cursor targets are not measured or moved toward before their authored cue starts.

## Guided tasks and checkpoints

`createGuidance` owns registered conditions, actions, fixture reset and a default-deny authorization callback. Conditions can observe level state or new revisions with explicit evidence. Actions validate arguments, recheck authorization and retain bounded effect evidence. Persistent actions require Guide mode plus idempotency or reconciliation. Unknown outcomes cannot silently retry.

Try mode requires an isolated resettable fixture. `setMode` and `resetFixture` are cancellable host preparations. Gates expose hints, retry and more-time controls. Native controls reveal authored hints one at a time in order, let the learner hide them, and clear the revealed text when the gate, visit or run changes. Hints are plain text, use a persistent polite announcement region for assistive technology, and never execute host actions. Visual seek cannot execute or cross an unresolved effect dependency.

`createCheckpointStore(director,{versions,verify,authorize})` stores bounded, in-memory **same-run visual positions**. Capture/restore pause playback; restore verifies current script/host/fixture versions, path and effect evidence. It never restores business data, resets permissions or persists across reloads. Defaults do not grant checkpoint operations.

## Agent integration

`createAgentBridge` accepts serialized canonical command envelopes, explicit command/target grants, a client ID and default-deny authorization. Its ten command types cover discovery, static validation/preview, inspection, load and playback control. It enforces revisions, request identity, bounded storage/concurrency and cancellation. The host's effect policy remains independent of agent permissions.

`proposeTargetRepair` produces a hashed narrow JSON Patch proposal requiring host review; it does not apply it, scrape selectors or grant capabilities. The [agent playground](../../site/agent.mjs) demonstrates the actual bridge using a deterministic draft helper. No model provider, remote transport, authentication service or persistence is installed.

## Verification

Build schemas, then run `node --test packages/core/test/*.test.js`. The browser workflow runs actual HTTP fixtures in Chromium, Firefox and WebKit. Clean tarball/TypeScript consumers, site end-to-end tests, repeated-resource cleanup and measured performance are separate checks. See the release report for exact evidence and manual acceptance still required.
