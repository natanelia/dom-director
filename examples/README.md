# Example scripts

The JSON files below are canonical script fixtures validated against the repository schema and design checks. They demonstrate the data contract; most need a host application to register semantic targets, conditions, actions, or isolated fixtures before they can run.

| File | Demonstrates |
|---|---|
| [minimal.tour.json](minimal.tour.json) | Simple camera, annotation, cursor, and reset |
| [narrated-settings.tour.json](narrated-settings.tour.json) | Narration phrase anchors, captions, transcript; text-only until an approved audio asset is supplied |
| [guided-task.tour.json](guided-task.tour.json) | User-driven condition gate and timeout; consumed by the runnable guide below |
| [branching.tour.json](branching.tour.json) | Accessible choices in an acyclic scene graph |
| [safe-fixture.tour.json](safe-fixture.tour.json) | Separate host action and outcome gate; requires a real isolated fixture implementation |
| [semantic-map.tour.json](semantic-map.tour.json) | Registered non-DOM semantic target projected by a host |
| [seek.command.json](seek.command.json) | Revision-checked, presentation-only agent seek |
| [preview.command.json](preview.command.json) | Static agent preview request |
| [blocked-seek.diagnostic.json](blocked-seek.diagnostic.json) | Machine-readable recovery choices |
| [media/settings.en.vtt](media/settings.en.vtt) | Caption interchange derived from the narrated-settings fixture |

## Runnable browser consumers

- [Watch-mode SDK example](browser/index.html) uses real application controls and the optional native player.
- [Guide-mode task example](browser/guided-task.html) loads the guided-task script, waits for a host-owned form-validity condition, and lets the learner pause, correct the value, resume, and advance at the scene boundary.

From the repository root, run **python3 tools/build_runtime.py** and serve the root directory (for example, **python3 -m http.server 8080**). Open **http://localhost:8080/examples/browser/guided-task.html** or **/examples/browser/**.

The guide example uses browser-side validation only and grants only its declared condition capability. It performs no application action, network submission, or production-data mutation. The word “safe” in a fixture filename does not grant permission or establish sandboxing; the host must implement and authorize every action and condition. None of these examples contacts a production app or contains a voice recording.
