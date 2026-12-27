# DOM Director product review and delivery checklist

Started 27 December 2026 against `f95f01e`. This file is the working agreement for the product pass. The checkboxes track shipped-in-branch behavior. Evidence, exceptions and publication state belong below them.

## What deserves to exist

The moment worth building for is the handoff. A person sees a short explanation, takes control of the same interface and completes a task. A team can repair a changed step without re-recording the whole walkthrough. Product educators and support engineers who can work with their application's developers are the primary audience. Launch and sales teams can reuse the edited story, and developers can integrate a controlled surface.

The flagship should answer three questions in order. Can I see what the product does? Can I do it myself? Can my team make and maintain one? The current Earth demo really changes a live app, but hides sound, repeats its instruction in two places and spends much of the opening screen on a slogan. The agent example makes three generic scenes in a separate editor. It has no direct route from a concise agent response to Studio's four tracks. The runtime has extensive examples and regression tests, with no exhaustive safety check of command sequences.

This is a product hypothesis based on the source and the working examples. It takes interviews and observed completion on real host apps to establish demand or conversion. Avoid promising a recording tool for any URL. Integrators must register targets, authorize behavior and own changes to their app. An agent can write the full presentation while a person retains review, media and publication decisions.

## Work and acceptance criteria

- [ ] **1. Let visitors experience the handoff quickly.** Lead with the live demo, a plain description of the problem and an obvious route to hands-on practice. Keep both Earth and the Orbit product dashboard reachable. Expose Studio and the agent path without requiring a source checkout. Show how this helps launches, onboarding, support and integration, with a useful action for each audience. Make the page title, description, examples, notes, README and developer entry points agree about what is available. Keep the archived prototype intact.
- [ ] **2. Direct a legible film on a working interface.** Keep the eight Earth checkpoints and real Watch, Try and Guide semantics. Frame the active control and its result, keep highlights inside the stage, remove repeated coaching, keep the pause target stable, and make the viewer's next action obvious. Inspect desktop and narrow screenshots during motion, at pause and at handoff. Verify keyboard, exit, reduced motion and transcript access.
- [ ] **3. Give voice and captions independent controls.** Prepare an original English narration for the flagship. Align short phrase captions and the full transcript to the same script, use the existing narration clock, offer explicit sound opt-in and keep silent playback functional after media failure. Check for zero default media fetches, time continuity and frozen pause, across scene changes and takeover. Offer matching prepared narration in Studio with an explicit choice. Preserve local voice replacement and text-only editing. Document audio provenance and account for every published byte.
- [ ] **4. Let an agent author an entire draft with a compact reply.** Design a versioned, closed JSON brief with stable scene IDs, approved semantic targets, concise lines and optional direction. Generate timing, camera moves, cursor travel, voice scripts and CC deterministically. Produce both a validated linear Watch Tour and an editable Studio project from that brief. Keep rich projects and interactive scripts independent. Reject unknown targets, duplicate keys, executable fields, external assets, excess size and invalid timing with useful paths. Test data-only behavior, determinism, continuity and negative cases. Include schema, types, working examples and packed-package checks.
- [ ] **5. Finish the authoring loop.** Let creators specify a goal and copy a small, approved catalog and output instructions. Accept an agent's reply, show a scene-by-scene review, and require a deliberate action to use it. Preserve existing work on rejection or cancellation. Invalidate old reviews on edits. Demonstrate preview, editing, undo, save/reopen, subtitle export and the runnable Tour. Supply an offline command for agents to validate and build files without operating the GUI. No live provider, telemetry, autosave, grants or hidden host calls.
- [ ] **6. Measure token spend.** Compare the serialized agent context and reply with the equivalent full JSON outputs on matched stories of several lengths. Count real tokens with a named tokenizer as well as bytes. Report the setup cost, savings and limits of this comparison. Add a repeatable regression check, keeping tokenizer tooling out of production.
- [ ] **7. Check the dangerous transitions formally.** Specify an independent finite model and explore bounded command and asynchronous completion sequences against actual playback code. Check blocked seeks, no effects on seek, at-most-once successful dispatch per visit, interrupted work, unknown outcomes, pause ownership, stop and terminal destruction in the stated scope. Report bounds, states, transitions and reproducible counterexamples. Put the check in the normal test path and repair any demonstrated defects. State exactly what remains outside the model.
- [ ] **8. Improve maintainability and measure the hot paths.** Keep parsing, planning, presentation, media and host authority separate. Remove repeated per-frame project scans and redundant display writes where measurements justify the change. Preserve live geometry checks and permission checks. Compare matched before/after samples and run the repository benchmark and 100-cycle cleanup check. Keep the core dependency-free.
- [ ] **9. Verify the integrated result.** Run design, types, model, package, browser, accessibility, media and deployment-contract checks against freshly staged output. Exercise all three supported engines where available. Check actual agent and playback interactions, review screenshots, retain incomplete audit findings, inspect the diff and obtain independent code review. Report failures and environment gaps separately from passed checks. Record the actual branch, commits, PR and publication state.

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

Pending implementation and verification. This section will be updated against the checklist.
