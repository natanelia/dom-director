# Author a walkthrough with an agent

Use a brief when an agent should write a complete, editable presentation. Send a goal and a small list of public controls. The agent writes the scenes and the local compiler fills in the timeline. Review the result before opening it in Studio or playing it on a host.

The optional `@dom-director/studio/brief` entry is in the private [Studio package](../packages/studio/README.md). It uses no model service, DOM access, audio generation, network transport or storage. See the [JSON Schema](../schemas/brief.schema.json) and [TypeScript declarations](../packages/studio/src/brief.d.ts).

## Try it in the browser

In Studio, open **Agent draft**. Describe the outcome in one sentence, copy the context to your own agent and paste its JSON reply. You can also try the included example offline. **Review scenes** shows each destination and line. Download the Watch Tour or choose **Use draft** to edit the tracks. Changing the goal or reply requires another review. Cancel to keep your current cut. The Agent lab offers the same writing exercise on a small reports dashboard, with a separate approval before the player loads the Tour.

For the two Marina Bay hosts, see the complete [Skyline](../examples/brief/sky.brief.json) and [Bay Run](../examples/brief/run.brief.json) examples. The [offline CLI](brief-cli.md) builds all three files including subtitles and explains the token measurements. The agent supplies the presentation. Each host supplies its own geometry, input handlers and permissions.

## Give the agent a goal and a catalog

Choose only targets the author may share. A small catalog limits what leaves the host and how much context the agent reads. Remove live values, secrets and private labels from both the catalog and the goal.

```js
import {briefContext, compileBrief} from '@dom-director/studio/brief';

const catalog = [
  {id: 'sales.report', label: 'Sales report with date filter'},
  {id: 'sales.dates', label: 'Date filter'},
];
const context = briefContext('Show where to compare two sales periods.', catalog);
```

Copy the returned JSON string to an external writing agent. It includes the goal, catalog, output instructions and a valid example. The host supplies a single-line goal of 1–600 characters and an array of 1–64 distinct public targets. Each entry has exactly `id` and `label`. Labels allow up to 80 characters. Invalid arguments to `briefContext` throw a `DirectorError` with a diagnostic.

A reply for this catalog could look like this.

```json
{
  "version": 1,
  "title": "Compare sales periods",
  "scenes": [
    {"id": "overview", "target": "sales.report", "line": "Start with the sales report."},
    {"id": "dates", "target": "sales.dates", "frame": "sales.report", "click": true, "line": "Use the date filter to compare this month with last month."}
  ]
}
```

## Validate the original reply

Pass the original JSON string so the parser can detect repeated keys, including escaped duplicates. A prior call to `JSON.parse` loses that evidence. Trusted local callers can also supply plain, acyclic data objects. Keep proxies and executable objects outside this boundary.

```js
function review(reply) {
  const result = compileBrief(reply, catalog);
  if (!result.ok) {
    const {path, message} = result.diagnostics[0];
    throw new Error((path || 'Reply') + ' — ' + message);
  }
  return result.value;
}
```

A failure returns diagnostics without either output. A pointer such as `/scenes/1/frame` identifies the field to fix. Catalog failures use `/catalog` or a child path. An empty pointer refers to the whole document, including malformed JSON or an oversized reply. Never guess a replacement for an unknown ID.

## Version 1 contract

The only top-level fields are `version` (the number 1), `title` (up to 80 characters) and `scenes` (1–24 entries in playback order). The reply limit is 32 KiB of UTF-8, including whitespace. For object input the limit applies to its compact JSON encoding. Text must be nonblank, valid Unicode on a single line without control characters. Lengths count Unicode code points.

| Scene field | Required | Meaning |
| --- | --- | --- |
| `id` | Yes | Unique, stable scene ID up to 40 characters. Keep it when changing order or wording. |
| `target` | Yes | Exact approved ID where the pointer lands. |
| `line` | Yes | English spoken text, up to 160 characters. Also supplies captions, transcript and scene summary. |
| `title` | No | Up to 80 characters. Defaults to the target label. |
| `frame` | No | Approved camera target. For small controls choose a larger panel containing the control. Defaults to `target`. |
| `durationMs` | No | Whole milliseconds from 2500 to 30000. Omit to estimate reading time. |
| `click` | No | Boolean, off by default. Adds a visual gesture without dispatching input or changing the application. |

IDs begin with an ASCII letter and continue with ASCII letters, digits, dots, underscores or hyphens. Target IDs allow up to 80 characters. The names `constructor` and `prototype` are reserved. The compiler checks catalog membership and unique scene IDs in addition to the schema. It rejects extra fields, including selectors, actions, grants and asset references. Text remains plain text.

## What the compiler creates

Both outputs use the authored scene IDs and the same generated timing. The default duration allows the larger of 360 ms per word or 60 ms per character, adds 800 ms, rounds up to 100 ms and applies a 3500 ms minimum. Review unusually dense lines and any manual duration override. Longer captions split at whitespace near the middle, favoring punctuation. Caption durations follow relative phrase lengths. An unbroken word stays intact.

The camera and cursor travel together for 35% of the scene, capped at 1200 ms. A requested click follows a 300 ms hold and lasts 700 ms. Studio draws a ring. Core marks the pointer with `data-gesture="click"` for the host to style during that interval. Each Studio scene starts from the preceding scene's final frame and pointer destination. The first shot starts a little wider and eases in. The host must check that each frame actually contains its target and that text is readable at the intended viewport. The catalog contains no geometry.

- `project` is a frozen, validated 960 × 540 [Studio project](studio-workspace.md) with editable Camera, Cursor, Voice and English CC tracks. Voice clips hold the script and `assetId: null`. The author can add approved audio later.
- `tour` is a frozen, validated [core Tour](../packages/core/README.md) with a linear Watch path, timed captions, transcript and an outline at the pointer destination. It requests no capabilities or assets. Load it on a controlled surface with matching registered targets. Playback still needs a deliberate start.

The two files are independent. Editing the project leaves the Tour unchanged. Recompiling creates a new pair and does not merge local edits or audio. Keep the original project when revising a brief. Use the [full script format](05-script-format.md) for interactive gates, branches or authorized application effects.
