# 19 · Worked journeys

The JSON files in [examples](../examples/README.md) are canonical script fixtures. The browser consumers under [examples/browser](../examples/browser/) show how to bind those scripts to real host DOM and application state. The runtime and framework-neutral SDK are implemented under `packages/core/`; the examples deliberately keep host behavior in the application.

## A. A simple overview

[Minimal tour](../examples/minimal.tour.json) frames a dashboard region, explains it, points to a control, and returns to the overview. No effects or narration assets are needed. The [minimal browser consumer](../examples/browser/index.html) shows target registration, camera cues, annotations, pointer cues, and the native player controls.

## B. Narrated explanation with captions

[Narrated settings](../examples/narrated-settings.tour.json) uses authored narration cue timings as anchors for camera/cursor/highlight cues. The fixture intentionally includes **text and timing only**, not a voice recording. Without an approved audio asset the runtime treats it as text-only timed playback; adding an asset later must validate duration/timing and autoplay behavior.

The [WebVTT sidecar](../examples/media/settings.en.vtt) is generated from the same caption cues. Changing narration should regenerate both the sidecar and dependent cue offsets. The captions remain outside the zoomed application and are also available in the transcript.

## C. Guide a user through validation

[Guided task](../examples/guided-task.tour.json) highlights an inspector and waits for a host condition indicating a valid selection. The [runnable shared-scenario consumer](../examples/browser/shared-scenario.html) connects that condition to a real native form, keeps the learner in control, and demonstrates lifecycle cleanup. The gate is based on domain validity, not a click count. It times out into a paused explanation rather than asserting success.

This is useful for complex editors, forms, and settings screens. It demonstrates why presentation duration and actual completion time must be separate.

## D. Let the learner choose a path

[Branching tour](../examples/branching.tour.json) offers a basic and an advanced explanation. The [runnable branching consumer](../examples/browser/branching.html) loads that same fixture, registers real DOM targets, and uses the native player choice controls. In Guide mode the opening scene waits for an explicit accessible choice; the selected path is reflected in the visited scene path. Seeking into an unchosen branch fails with `BRANCH_REQUIRED` rather than pretending that branch was visited.

Backward navigation changes explanation, not business state. Branch labels and destinations are data; the host owns any role filtering and must not expose private features by placing them in a public script.

## E. Demonstrate a safe fixture action

[Safe fixture](../examples/safe-fixture.tour.json) contains a named action that sets a synthetic preview value, followed by a success condition. The requested action and condition appear in the script's capability list. Their actual implementation, impact classification, and grants belong to the host. The runtime never invokes a host action when seeking.

The example is not evidence that a given action is safe: the host must supply an isolated fixture. Production use should prefer user-driven Guide mode unless a narrowly defined action is explicitly authorized.

## F. Explain a spatial issue

[Semantic map targets](../examples/semantic-map.tour.json) refers to an approved map feature and an inspector panel through stable IDs. The current draft uses the page camera to frame the projected target; a native map-camera choreography is a deferred adapter, not encoded as an invented core operation.

A host can materialize the relevant feature and project its bounds. If it cannot, the director should offer a text/overlay explanation or a documented unavailable-target state. The scene must never pretend a canvas feature exists as an ordinary selector.

## G. Agent previews a real task

The agent discovers approved target IDs, creates a script, validates it, and calls static preview. The host reviews exact action parameters in host-owned UI. Execution is separately granted, and the trace reports verified outcomes rather than fabricated success.

## H. Future direction: bug explanation and reproduction

**Not implemented.** The repository does not currently include an interaction recorder, semantic-event capture pipeline, sanitized state-seed exporter, or automatic conversion from observed sessions into reproducible walkthroughs. This section describes a possible workflow, not an available feature.

If a future host adds an explicitly opted-in recorder, it could store only approved semantic events. An author could then add narration and highlights. With a sanitized state seed and isolated fixture, the result might become a replayable reproduction; without them, it would remain an annotated account of what was observed. Any exported artifact would need to distinguish those two cases.

A resulting walkthrough could inform a regression test, but the test should assert domain state and action counts independently of narration. Successful cinematic playback is not proof that a bug is fixed.
