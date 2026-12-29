# Contributing

Start with [AGENTS.md](AGENTS.md) and the [release-candidate report](docs/release-candidate.md). Keep PRs focused, preserve the controlled-surface and host-permission contracts, and record evidence rather than claiming broad compatibility.

## Pull request checks

The read-only [Checks workflow](.github/workflows/checks.yml) runs on pull requests and pushes to `main`. A new revision cancels earlier checks for that ref. Use **Run workflow** on Checks for the full matrix. The deployment and public playback workflows stay separate.

Design checks always run. [The selector](tools/ci_plan.py) compares the tested merge tree to the PR base, includes both sides of renames and combines all affected suites. Missing history, an empty diff, CI changes and unknown paths select the full matrix. To preview a committed branch locally, run the following from the repository root.

```sh
BASE_SHA=$(git merge-base origin/main HEAD) GITHUB_OUTPUT=/dev/stdout python3 tools/ci_plan.py
```

| Change | Additional checks |
| --- | --- |
| Markdown outside `packages/` | None |
| Pure model tests or the CLI evidence file | Generated files, syntax, models and build contracts |
| Core runtime or schemas | Models, packed consumers, runtime, React, staged site and performance |
| React bindings | Models, packed consumers and React |
| Studio package | Models, packed consumers and staged site |
| Site application | Models and staged site, plus the Bay benchmark for `site/bay/` |
| Prototype source | Models, prototype browsers and staged site, plus runtime for the shared narration MP3 |

The [staged site checks](.github/workflows/site-checks.yml) share one `staged-site` artifact. Pair it with the same checkout for reproduction. The player jobs check the exact manifest and exercise playback at a project subpath. The fixture uses a [pinned Linux FFmpeg wheel](.github/requirements-site.txt) to prepare the Orbit narration. Pages and video export use Ubuntu FFmpeg. Different encoder builds can produce different MP3 bytes. Each staged artifact is verified against its own manifest.

When multiple jobs use an engine, Checks downloads Python wheels and Ubuntu packages once for that engine. Jobs on the same Ubuntu image reuse the dependencies from this run. These artifacts expire after one day. Playwright still selects its native libraries and validates each installed browser. Single jobs, local runs and deployments use the standalone installer.

Each browser runs four groups. Earth covers the globe, Bay covers both tours and project handoff, player covers the SDK, agent, captions and voice, and editing covers the editor, canvas, startup and disclosure. To run just the focused Studio journeys for one group, use `STUDIO_REVIEW_GROUP=editing python3 studio-tests/review_test.py`. Omit the variable for all groups. Chromium also runs the automated audits, video acceptance and complete sample render.

## Fast checks

Use Node 22 and Python 3.13 as the reference environment. The core itself has no runtime dependencies.

```sh
python3 -m pip install -r requirements-dev.txt
python3 tools/check_design.py
python3 -m unittest discover -s tests -v
python3 tools/build_runtime.py
python3 tools/build_types.py
mkdir -p node_modules/@dom-director
if [ ! -e node_modules/@dom-director/core ]; then
  ln -s ../../packages/core node_modules/@dom-director/core
fi
node --test demo/tests/model.test.cjs packages/core/test/*.test.js packages/react/test/*.test.js packages/studio/test/*.test.js site-tests/*.test.mjs
python3 tools/check_packages.py
python3 tools/check_studio.py
```

The package check uses temporary clean consumers and test-only registry dependencies, with install scripts disabled. It tests packed archive contents, entry points, server rendering and positive/negative TypeScript cases. It does not publish packages.

## Browser and site checks

```sh
BROWSER_ENGINE=chromium bash tools/install_test_browser.sh
python3 -m unittest discover -s runtime-tests -p '*_test.py' -v
```

Repeat with `BROWSER_ENGINE=firefox` and `BROWSER_ENGINE=webkit` for the full runtime matrix. React's workflow tests exact React 18/19 consumers and hydration rather than mocked hooks.

FFmpeg is required only for building the public site's prepared narration. Build into a new directory; do not overwrite a user-owned directory to make a test pass.

```sh
python3 tools/build_site.py
python3 site-tests/build_test.py
python3 site-tests/browser_test.py
```

The deployment workflow additionally verifies exact staged bytes at a project subpath. The original prototype remains separate: edit `demo/src/`, rebuild `demo/index.html`, and run its model/browser checks when that source changes.

## Review

Test new behavior at the narrowest useful level and through a real consumer. Fault-inject late promises, missing targets, denied permissions and invalid media clocks. Changes to script semantics must update schema, generated declarations, examples and validation together. Record measured environments and failed experiments. Do not weaken a benchmark's correctness check to improve its timings.

Review screenshots for overflow and usable controls. Automated accessibility findings require a fix or a documented, reviewed scope decision—not silent rule exclusion. Manual screen-reader and physical-device results must be performed and recorded separately.

A PR author may record self-review, but this is not independent approval. Merge only after inspecting current changes and the relevant checks; prefer squash merge for one coherent change. Registry publication remains a separate maintainer decision.
