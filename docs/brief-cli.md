# Build an agent-authored walkthrough offline

Give a writing agent one goal and a short catalog of controls. The agent writes the whole story in a [version 1 brief](agent-brief.md). The local command checks the reply and creates a Studio project, a linear Watch Tour and subtitles. It never contacts a provider, reads a page, generates audio or runs application actions.

## Try it from a clean checkout

Use Node 22 and Python 3 from the repository root. Build the embedded schemas and link the local core once, as in Studio CI. Skip the link step if the checkout already has this link.

```sh
python3 tools/build_runtime.py
mkdir -p node_modules/@dom-director
ln -s ../../packages/core node_modules/@dom-director/core
```

The Orbit example teaches a dispatcher to find the last unchecked stop. Run these commands with the supplied reply to try the entire workflow locally.

```sh
node tools/brief.mjs context examples/brief/orbit.host.json
node tools/brief.mjs check examples/brief/orbit.host.json examples/brief/orbit.brief.json
node tools/brief.mjs build examples/brief/orbit.host.json west-loop examples/brief/orbit.brief.json
```

Open `west-loop/project.director` in [Studio](studio-workspace.md). Preview the camera, pointer and captions. The Voice track contains editable narration text. Add a recording if needed, then save the edited project separately. Load `west-loop/tour.json` with [the core player](../packages/core/README.md) on a host that registers the same target IDs. Use `west-loop/captions.vtt` for timed, plain-text subtitles.

| Example | Goal and approved controls | Example agent reply |
| --- | --- | --- |
| Find the checkpoint on West Loop | [Orbit host](../examples/brief/orbit.host.json) | [3 scenes](../examples/brief/orbit.brief.json) |
| Compare clean energy in two years | [Energy host](../examples/brief/energy.host.json) | [6 scenes](../examples/brief/energy.brief.json) |
| Trace city connections after dark | [Earth host](../examples/brief/earth.host.json) | [8 scenes](../examples/brief/earth.brief.json) |
| Orbit Marina Bay Sands at sunset | [Skyline host](../examples/brief/sky.host.json) | [6 scenes](../examples/brief/sky.brief.json) |
| Steer a boat through a circuit | [Bay Run host](../examples/brief/run.host.json) | [6 scenes](../examples/brief/run.brief.json) |

## Write a different story

1. Copy a host file and change its `goal`. Keep only the public IDs and labels needed for the task. Include the surrounding panel when pointing to a small button. Keep customer data and private values out of both fields.
2. Run `context` with that host file. Share only the resulting JSON with the writing agent. The JSON includes the requested outcome, allowed targets, constraints and a short example.
3. Save the agent's raw JSON response without Markdown fences. Keep the original, host-controlled catalog for validation. Parsing and reserializing a reply before validation can hide duplicate keys.
4. Run `check` and review the lines, controls and order. A simulated click only draws a gesture. The host still needs to confirm that each frame shows the right control, and a person chooses when to play, edit or publish.
5. Run `build` with a new directory name under an existing writable parent. A new build creates independent files. It cannot merge prior edits or recordings.

Either input may be a file or `-` for standard input. Omit the reply argument to read it from standard input. Use only one input stream per command. Each input is limited to 32 KiB of UTF-8, including whitespace.

```sh
node tools/brief.mjs check examples/brief/earth.host.json < examples/brief/earth.brief.json
node tools/brief.mjs build examples/brief/earth.host.json city-lights < examples/brief/earth.brief.json
```

`context` writes the compact prompt to standard output. `check` reports scene count and duration. `build` adds the fixed filenames. Existing directories, files and symlinks are refused. Compilation and serialization finish before directory creation. If a write fails, the command removes the files it created and reports any cleanup failure.

Success exits with 0. Invalid arguments exit with 2. Input, compilation and file errors exit with 1 and write a single JSON diagnostic to standard error. For example, a renamed target in the second scene produces this response.

```json
{"ok":false,"code":"BRIEF_TARGET","path":"/scenes/1/target","message":"Choose an exact ID from the approved target catalog."}
```

Use the JSON Pointer to repair the reply. An empty pointer refers to the entire reply. The command uses `/host`, `/goal` and `/catalog` for host input and `/output` for the destination.

## What the agent reads and writes

The [measurement report](evidence/brief-tokens.json) uses `tiktoken 0.12.0` with `o200k_base`. Each cell below gives **tokens / UTF-8 bytes**. Context includes the complete goal, approved catalog, instructions and example. Each exchange pays that setup cost once and adds the compact reply.

| Scenes | Context | Reply | Exchange | Watch Tour | Studio project |
| --- | ---: | ---: | ---: | ---: | ---: |
| 3 · Orbit | 255 / 1,106 | 112 / 473 | 367 / 1,579 | 799 / 2,917 | 1,329 / 4,285 |
| 6 · Energy | 291 / 1,223 | 204 / 870 | 495 / 2,093 | 1,480 / 5,315 | 2,375 / 7,602 |
| 8 · Earth | 353 / 1,536 | 285 / 1,193 | 638 / 2,729 | 1,989 / 7,121 | 3,053 / 9,542 |
| 6 · Skyline | 312 / 1,246 | 269 / 1,061 | 581 / 2,307 | 1,564 / 5,323 | 2,575 / 7,867 |
| 6 · Bay Run | 308 / 1,233 | 270 / 1,047 | 578 / 2,280 | 1,515 / 5,169 | 2,519 / 7,693 |

Each row uses the same authored scenes and compiler-generated timing for both outputs. We count each compact JSON message separately, excluding framing newlines, bundle metadata and VTT. The Tour uses canonical key order and the project uses the Studio serializer's order. The full-output comparison counts **only** the expanded JSON an agent would have to return, giving it zero setup cost. For example, the Orbit exchange uses 432 fewer tokens than its Tour alone and 962 fewer than its Studio project alone.

These are serialized payload sizes. Actual provider charges depend on input and output rates, chat framing, retries, cached context and the tokenizer. Shorter stories or larger catalogs may offer less benefit. No model request or billing measurement was involved.

## Reproduce the measurement

The Node suite verifies byte budgets and hashes of all four serialized inputs per story, with no tokenizer dependency. To recount tokens, install the pinned development tool in a Python virtual environment. Its first run may download the encoding vocabulary. The authoring CLI requires neither that tool nor its cache.

```sh
node --test site-tests/brief-cli.test.mjs
python3 -m pip install tiktoken==0.12.0
python3 tools/measure_brief_tokens.py --check
```

Omit `--check` to print a fresh JSON report for comparison. Review changes to fixtures, the generated prompt and both outputs before replacing the recorded evidence.
