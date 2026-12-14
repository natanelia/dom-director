# 14 · Authoring, packaging, distribution, and export

## One canonical representation

Versioned JSON is the source of truth for **core Tours**. The TypeScript builder, agent tooling, and compact storyboard authoring path produce that canonical schema; they do not embed callbacks into serialized scripts. Host callbacks stay in the application integration. The video-style Studio uses a separate rich project model: a `.director` project is not a canonical Tour and must not be treated as one or flattened through the compact storyboard importer.

The simple authoring layer can accept scenes with a target, explanation, and duration and compile them to explicit cues. Advanced authors can inspect those cues. Round-tripping must preserve stable scene/cue IDs so translations, reviews, and analytics do not depend on array positions.

## Current authoring paths

The repository now has two implemented authoring paths; choose by the kind of artifact you need:

- **Core tour / guided walkthrough:** start from a host-approved semantic target catalog and a learning objective. Author canonical JSON (or the bounded compact storyboard), validate it, review requested capabilities, then load it through the host's ordinary review and playback flow. The runtime supports Watch, Try, and Guide behavior, accessible learner-selected branches, captions/transcripts, conditions, and host-owned actions. Runnable consumers are in [`examples/browser/`](../examples/README.md); the compact format and its deliberate round-trip limits are documented in [storyboard authoring](storyboard-authoring.md).
- **Video-style Studio project:** use the [Studio workspace](studio-workspace.md) to edit captions, voice takes, cursor paths, camera keyframes, and the rich project timeline, then preview and save a `.director` project. The Studio project model is distinct from the canonical core Tour and compact storyboard formats. The Studio guide is the source of truth for supported import/export and host boundaries.

These paths are implemented, but they are not interchangeable. In particular, the compact storyboard is intentionally linear; advanced branches, gates, effects, and metadata stay in canonical JSON. Studio does not currently author interactive branch graphs, provide automatic speech alignment, or offer cloud collaboration. Its local video renderer is a separate output path; an exported video does not retain live DOM interaction. See the [Studio guide](studio-workspace.md) for the implemented workspace and its current limits. The [release-candidate report](release-candidate.md) is historical evidence dated 6 November 2026 for the earlier core/SDK candidate; it explicitly predates and excludes Studio and video export, so it is not verification evidence for the Studio path.

## Proposed authoring workflow

The broader end-to-end workflow remains a design direction: prepare locale-specific timings, audit permissions, preview with effects disabled, run an isolated fixture, inspect motion/focus/privacy/restoration, and publish a content-versioned package. Some of these steps are supported by the current runtime and Studio; a unified workflow across target catalogs, branching, fixtures, localization, review, and distribution is not yet implemented.

## Proposed broader visual authoring capabilities — P2

The broader visual-authoring proposal extends beyond the implemented Studio workspace described above. It proposes a target picker, interactive scene/branch graph, track timeline, narration/caption editor, safe-area preview, breakpoint/locale previews, permission audit, motion comparison, and dry-run diagnostics. These proposed capabilities must not be read as a claim that Studio currently authors interactive branch graphs or provides every listed workflow. Where implemented, target selection should create semantic references rather than fragile pixel paths, and camera keyframes should remain constrained to supported geometry.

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

Keep the minimal runtime dependency surface small. Publish only after core tests, license review, package-consumer tests, exports/types checks, and browser evidence. The current package is private and has no release workflow or npm token requirements. A docs/demo website may follow after a real vertical slice; an attractive landing page cannot substitute for runtime correctness.
