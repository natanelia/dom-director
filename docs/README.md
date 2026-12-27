# Design and implementation index

**Implementation candidate 0.1.0-rc.0 · Canonical core language 0.1.0-draft.1**

The reusable core, React bindings and SDK-backed consumer now exist. Start with the [current README](../README.md), [release-candidate evidence](release-candidate.md), [core declarations](../packages/core/src/index.d.ts) and [React integration](../packages/react/README.md) for implemented behavior.

The 22 design chapters below preserve the original vision and trade-offs. They distinguish decided architecture, proposed behavior, deferred extensions and unproven hypotheses. A design statement containing “must” is an acceptance requirement, not automatic proof of implementation. The [milestone ledger](16-roadmap.md) connects shipped slices to their PRs; the original requirements/backlog register remains broader than the candidate.

## Build a walkthrough

Start with the [two playable Marina Bay tours](marina-bay.md). Use a [compact agent reply](agent-brief.md) in Studio or [build the files offline](brief-cli.md). The [product checklist](product-reassessment.md) tracks validation, including the [bounded effect model](../verification/effect-safety/README.md).

## Video-style Studio

Start with the [Studio workspace guide and implementation boundaries](studio-workspace.md) for the four-track editor, captions, voice takes, cursor/camera keyframes, project files and current verification commands. The rich Studio project is not the older core Tour or compact storyboard format. The public workspace entry is `studio.html`; inspect the current deployment before assuming a particular revision is live.

[DOM Director Studio design, revision 2](visual-editor-redesign.md) records the direction subsequently approved for implementation: a full video-style editor for the live DOM. Its broader scope includes linked word anchors, richer voice production and output workflows that are not all implemented. PRs #23–#26 deliver the first model, media, editing and workspace slices; the implementation guide separates these from remaining design work. The [older visual editor contract](visual-storyboard.md) remains the compatibility reference for the compact storyboard renderer and agent lab.

## Reading paths

**Product/design:** Studio workspace → Studio design → 01 → 02 → 09 → 11 → 16.  
**Runtime implementer:** current package declarations → 04 → 05 → 06 → 07 → 12 → 15.  
**Agent integration:** 10 → 05 → 12 → implemented `agent.js` and the agent consumer.  
**Reviewer:** release-candidate report → Studio workspace → 03 → 17 → ADRs → open questions.

| Document | Scope |
|---|---|
| [01 Vision](01-vision.md) | Product promise, personas, modes and boundaries |
| [02 Use cases](02-use-cases.md) | Broad opportunities and feasibility tiers |
| [03 Requirements](03-requirements.md) | Stable requirement IDs and acceptance criteria |
| [04 Architecture](04-architecture.md) | Components, ownership and lifecycle |
| [05 Script format](05-script-format.md) | Canonical JSON, scenes and references |
| [06 Camera and geometry](06-camera-and-geometry.md) | Coordinates, fitting and browser boundaries |
| [07 Timeline and playback](07-timeline-and-playback.md) | Clocks, seeks, effects and interruption |
| [08 Media, captions, cursor](08-media-captions-and-cursor.md) | Narration and simulated gestures |
| [09 Guidance and interactivity](09-guidance-and-interactivity.md) | Watch/Try/Guide and user takeover |
| [10 Agent contract](10-agent-contract.md) | Discovery, commands, permissions and repairs |
| [11 Accessibility](11-accessibility.md) | Keyboard, motion, captions and assistive technology |
| [12 Security and privacy](12-security-and-privacy.md) | Trust model and redaction |
| [13 Integrations](13-integrations.md) | Frameworks and proposed domain adapters |
| [14 Authoring and distribution](14-authoring-and-distribution.md) | Proposed authoring/distribution workflows |
| [15 Testing and performance](15-testing-and-performance.md) | Browser and measurement methodology |
| [16 Roadmap](16-roadmap.md) | Implemented slices, evidence and remaining gates |
| [17 Risks and decisions](17-decisions-and-risks.md) | Risk register and architecture decisions |
| [18 Proposed API](18-reference-api.md) | Historical design proposal; use package declarations for the actual API |
| [19 Example journeys](19-example-walkthroughs.md) | Product scenarios |
| [20 Open questions](20-open-questions.md) | Unresolved experiments and choices |
| [21 Sources](21-sources.md) | Original primary references |
| [22 Flagship demo](22-flagship-demo.md) | Creative direction and acceptance story |

## Contracts and evidence

[Tour schema](../schemas/tour.schema.json), [agent schema](../schemas/agent-command.schema.json), [diagnostic schema](../schemas/diagnostic.schema.json), [requirements](requirements.json), [backlog](backlog.json), [examples](../examples/README.md), [current implementation status](implementation-status.json), [performance summary](evidence/performance.json), and [original design-validation report](validation-report.md).

P0/P1 in the historical register are prioritization labels, not completed-work claims. P2/research items are optional or exploratory. Passing design checks alone never marks a runtime requirement verified. The separate current-status file explicitly retains manual acceptance gaps.
