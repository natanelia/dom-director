# 14 · Authoring, packaging, distribution, and export

## Current authoring paths

Use a **core Tour** for an interactive walkthrough. Versioned JSON defines scenes and cues. Author it directly, use the [TypeScript declarations](../packages/core/src/index.d.ts) to check a script, or compile a [compact storyboard](storyboard-authoring.md) into a linear Watch tour. Keep branches, gates, actions and other advanced features in the full Tour format. The compact importer rejects scripts it cannot round-trip without loss. Preserve stable scene and cue IDs across edits so translations and reviews still refer to the same steps.

Choose targets from the host's approved catalog, validate the script and review requested capabilities before playback. The host owns callbacks and permissions. The [runnable examples](../examples/README.md) show Watch, Try and Guide, including captions, learner-selected branches and conditions.

Use a **Studio project** to edit a video-style timeline. In the [Studio workspace](studio-workspace.md), edit captions, voice takes, cursor paths and camera keyframes, preview the result and save a `.director` file. Studio uses its own rich project format. Open these files in Studio and keep them separate from the compact storyboard importer. The [local video renderer](video-export.md) exports a fixed sequence without live DOM interaction.

Studio does not support interactive branch editing, automatic speech alignment or cloud collaboration. The [release-candidate report](release-candidate.md) describes the earlier core and SDK as of 6 November 2026. It predates Studio and video export.

## Proposed authoring workflow

A unified workflow could bring target selection, localization, permission review, isolated fixture runs and distribution into a single tool. Authors could preview with effects disabled, then check motion, focus, privacy and restoration in a fixture before publishing a versioned package.

## Proposed broader visual authoring capabilities — P2

Future tools could complement Studio's timeline and caption editor with a semantic target picker, an interactive scene and branch graph, safe-area and locale previews, a permission audit, motion comparison and dry-run diagnostics. A target picker should save a semantic reference so that a change in layout preserves the author's intent.

A recording assistant may observe approved UI interactions and propose scenes. It must not record all form fields, network bodies, passwords, or private text by default. Local redaction precedes storage. Recorded click positions need semantic reconciliation and host confirmation before becoming actions. The author reviews the result before publishing.

## Proposed CLI, distinct from current tools

Future commands could include `director validate`, `director inspect`, `director preview`, `director test`, `director bundle`, and `director export`. These are **not implemented**. Current design checks are `python3 tools/check_design.py` and unit tests; see the README for setup.

Future CLI output should support both readable text and structured JSON with stable exit codes. Validation must be offline by default. Live preparation or capture requires an explicit host/test URL allowlist and should not browse arbitrary URLs from a script.

## Content packages

A bundle can contain a manifest, canonical script, locale variants, captions, transcripts, approved media, asset hashes/licenses, and app compatibility requirements. It must distinguish optional assets from required ones and record which features are unsupported without host adapters. No credentials, cookies, storage snapshots, real customer records, or production API tokens belong in it.

A future importer enforces path-traversal protection, total uncompressed size, file count, MIME policy, origin policy, and decompression limits. An archive hash detects change; signing/author trust is separate. Package identity and host capability identity are not interchangeable.

## Versions and updates

Separate schema version, script content version/hash, host integration version, and runtime version. A script can validate under the same schema while becoming incompatible with changed target semantics. A target manifest can declare deprecation aliases with explicit host review rather than heuristic fallback.

Semantic diffs highlight changed targets, instructions, timings, action inputs, permissions, and branch destinations. Any change to executable effects invalidates relevant approvals. Localization changes may rebuild timing without changing actions, but still require content review.

## Sharing and embedding

Use content ID + version + scene ID in a deep link. Keep sensitive application state out of URLs. When a shared link opens, authenticate through the host normally, preflight permissions, and offer read-only explanation when the original context is unavailable. Embeds need a documented frame/message protocol and clear boundaries around parent/child data access.

## Offline use

The core should not depend on a network. A host can bundle scripts, captions, narration, and a synthetic fixture. Offline replay cannot claim to reproduce a current server result. Optional service-worker caching is a host responsibility with explicit asset retention and update policy, not an automatically installed global worker.

## Live versus recorded outputs

**Live walkthrough:** real DOM, requires compatible host and permissions. **Static transcript/storyboard:** portable, accessible, no host effects. **Fixture package:** reproducible within its declared app/data environment. **Video:** fixed path and viewport, no live interactivity, produced by an optional capture/render pipeline.

Browser screen capture is permissioned and cannot silently choose arbitrary screen content. A deterministic export runner requires controlled viewport, fonts, assets, data, route state, and rendering readiness; media output still needs codec/container/muxing decisions. Simulated JavaScript time does not automatically control audio decoding, compositor rendering, WebGL, or every host clock. [S9, S13](21-sources.md).

The export feature should label what was captured, whether captions are burned in or sidecars, which path/locale was rendered, and whether all demonstrations ran in a fixture. No “perfect DOM to video” promise.

## Distribution strategy

Keep the minimal runtime dependency surface small. Publish only after core tests, license review, package-consumer tests, exports/types checks, and browser evidence. The current package is private and has no release workflow or npm token requirements. The [public demo](../DEPLOYMENT.md) has its own build, browser checks and deployment workflow.
