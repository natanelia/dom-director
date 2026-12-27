# Bounded verification of effect safety

Run `npm run verify:effects` from the repository root with Node 22 or later and Python 3.
It embeds the repository schemas and prints the coverage report. The [core conformance
test](../../packages/core/test/effect-safety-conformance.test.js) runs the same exploration
in the normal core suite and checks three deliberately faulty instances.

## What was checked

The [finite model](model.mjs) imports no production code. The [runtime harness](runtime.mjs)
compiles a Guide tour and runs the real [Session](../../packages/core/src/session.js),
[TimelineClock](../../packages/core/src/clock.js) and
[createGuidance](../../packages/core/src/guidance.js) together. A single 300 ms scene
has one persistent save action at 100 ms. It stays in the same run and visit across
stop and replay. All effects operate on synthetic data.

The abstract state is the product of playback intent, position, barrier state, host
receipt, playback acknowledgment and two flags for outstanding cancelled host work.
The model distinguishes authorizing, dispatched, succeeded, unknown and definitely
not started. A host confirmation of success does not itself move the playhead or
acknowledge the barrier on behalf of playback.

| Safety property | Observable check |
| --- | --- |
| Seek is visual only | No adapter entry or dispatch. Seeking past an unacknowledged save returns `SEEK_BARRIER` and pauses at the old position. Landing on the action is legal. |
| Dispatch is bounded | A second dispatch requires an explicit host finding that the previous attempt never started. The idempotency key stays stable within this visit. |
| Cancellation preserves evidence | Interrupting an approval leaves the receipt not started. Interrupting a dispatched write leaves it unknown. Late callbacks cannot acknowledge, dispatch or change the current position. |
| A user pause belongs to the user | Completing a pending action while paused must leave presentation time frozen until explicit playback. |
| Stop and destroy are safe | Stop returns to ready at zero while retaining receipts. Destroy rejects later controls, permits repeated destruction and removes active work and timers. |
| Unknown outcomes require reconciliation | Replaying or retrying cannot replace an unknown outcome with success. Host evidence can confirm success, confirm non-execution or leave the outcome unknown. |

Each step compares command diagnostics, barrier entries, dispatches, completion events,
status, clock motion, position, pending error, ledger, deferred host work and deadline
ownership. Separate checks in the [explorer](check.mjs) enforce the seek, dispatch,
acknowledgment and unknown-outcome properties independently of the expected observations.

## Bounds and coverage

| Measurement | Result |
| --- | ---: |
| All enabled nonempty histories through length 3 | 891 |
| Reachable abstract states, including the initial state | 222 |
| Distinct state and enabled-command pairs | 2,421 |
| Fresh runtime replays, including the short histories | 3,243 |
| Longest replay in steps | 13 |
| Configured depth cap | 16 |
| Reachable abstract states left unexpanded | 0 |

The explorer traverses histories breadth first. Beyond length three it expands one
shortest representative for each abstract state and checks every outgoing transition,
including self-loops and returns to previously visited states. Every replay starts
with fresh objects and checks every prefix. The graph closed before the cap. Longer
histories that reach the same abstract state could still differ in hidden runtime
state. The bound does not imply that all histories through length 13 were executed.

## Replay a witness

After the schema build, supply the reported command sequence directly. For example,
this run stops a dispatched action, releases its stale completion, obtains explicit
evidence of success and plays back to the barrier.

```sh
node verification/effect-safety/check.mjs play tick allow stop late-effect confirm-success play tick
```

Failures print a shortest failing prefix among the explored histories and the assertion
difference. The mutation tests detect a missing seek barrier in one step and two
five-step failures involving lost pause ownership and false acknowledgment after
interruption. Those faults are injected only into individual test instances.

| Commands | Scheduler decision |
| --- | --- |
| `play`, `pause`, `tick`, `stop`, `destroy`, `retry` | Issue a control or advance the presentation clock 100 ms and sample. Invalid retries and controls after destruction are included. |
| `seek-before`, `seek-at`, `seek-after` | Seek to 0, 100 or 200 ms. |
| `play-stop`, `play-rewind`, `play-destroy` | At the unresolved cue, interrupt play before the queued adapter invocation runs. Each pair counts as one step. |
| `allow`, `deny` | Complete the host precondition, granting or denying the subsequent permission check. |
| `succeed`, `fail`, `timeout` | Resolve or reject a dispatched operation, or fire the active deadline while authorizing or executing. |
| `late-check`, `late-effect` | Release all cancelled promises of that kind, even if a newer operation is active. |
| `confirm-success`, `confirm-absent`, `unconfirmed` | Ask the host to reconcile an unknown receipt with one of its three supported responses. |

## Assumptions and exclusions

Presentation and deadline time are injected separately. Only an explicit timeout
fires a deadline. Except for the three paired interruptions, promise continuations
drain between commands. The model groups stale callbacks of the same kind, assumes
truthful host reconciliation and does not model cancellation within reconciliation.
The first grant is immediate. The second is checked after a deferred precondition.

This is a bounded conformance check for one visit. It leaves other microtask
interleavings, multiple cues or visits, scene changes, conditions, fixture resets,
branching, reentrant observers, media, DOM, persistence, network behavior and external
exactly-once execution outside the claim. It establishes no general liveness or
bug-free guarantee. The wider unit and browser suites exercise additional cases.
