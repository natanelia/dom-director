# Public SDK demo deployment

The authorized destination is `https://natanelia.github.io/dom-director/`. In this checkout the player and Studio lead with Skyline flight and Bay Run. Earth and Orbit use explicit example parameters. The preserved standalone prototype lives at `prototype/`. Agent lab runs at `agent.html`. These changes to the source and staging inventory do not establish that this revision is live.

## Build locally

Install FFmpeg as a build tool, then from a source checkout:

```sh
python3 tools/build_runtime.py
GITHUB_SHA=$(git rev-parse HEAD) python3 tools/build_site.py
python3 tools/preview_site.py
```

Open `http://127.0.0.1:8080/` and press Ctrl+C in the terminal to stop. Use `--port 0` to choose a free port. This optional local server reads the staged files into memory once, checks each against `_build.json`, and serves that snapshot on loopback. Restart it to pick up a new build. Other hosts should serve MP3 byte ranges so browsers can seek directly into an unloaded take. Without ranges the player may continue silently after a seek.

Use a trusted build directory. The manifest detects changed bytes and cannot authenticate who made a build. The local preview permits up to 1,024 listed files and a 128 KiB manifest within a combined 32 MiB snapshot, with 32 concurrent workers and a ten-second socket inactivity timeout. These are preview limits only.

`site-dist` must not exist before the build. Remove only your own previous generated output or select another new output path. The builder stages first-party SDK modules, authored pages, canonical script, prepared narration, the original prototype and the license. It never uploads the repository tree, test dependencies, credentials or release keys.

## Staged inventory changes

[The builder](tools/build_site.py) and [byte verifier](site-tests/deployed_smoke.py) carry the exact path lists. The candidate adds the following public inputs to the earlier Earth and Orbit build.

- `site/index.html` is a source template for the existing page. `player-view.mjs` and `bay-demo.mjs` share the transport and mount the chosen game.
- The `bay/` directory includes `game.css` and only the following ES modules with the `.mjs` suffix. They are `game`, `input`, `instruments`, `graphics`, `simulation`, `shots`, `entities`, `map`, `projection`, `world`, `landmarks`, `gpu`, `shaders`, `post`, `software` and `grade`.
- `studio-brief.mjs`, `studio-sdk/brief.js` and `studio-sdk/bay.js` supply the reviewed draft flow and film data.
- `assets/` gains twelve fixed `voice.bay.*.mp3` files and eight fixed `voice.earth.*.mp3` files. The exact names come from the three sample lists. The builder never globs this directory. The [voice inventory](THIRD_PARTY_NOTICES.md) records their provenance. The six existing Orbit cuts are retained.

The offline commands, local project files, test-only probes, recordings and benchmark outputs stay outside the site. Review the inventory and the manifest when changing any shipped path.

## Acceptance and publication

The deployment workflow tests the staged SDK consumer in Chromium, Firefox and WebKit. The staged verifier exercises a project subpath, checks exact first-party bytes against the source checkout, validates an exact artifact-path allowlist, and tests both Marina Bay handoffs, sustained Orbit playback, stable pause, a real mobile/reduced-motion task and the reviewed agent flow. A successful page fetch alone is insufficient.

Only the main-branch deployment job receives Pages and identity-token write permissions. Pull requests can run acceptance but cannot publish. Publication requires all browser acceptance jobs. Repository visibility and initial Pages activation are administrator settings, not changed by application code.

After successful publication, the read-only `Verify public playback` workflow checks the exact deployed revision and bytes without authentication, then repeats real browser interaction against the public URL. Prepared audio is verified against the build manifest, not re-encoded for cross-FFmpeg bit identity. Redirects and unexpected manifest paths are rejected.

To exercise the same verifier locally after building with the expected commit:

```sh
DEPLOYED_SHA=$(git rev-parse HEAD) BROWSER_ENGINE=chromium \
  python3 site-tests/deployed_smoke.py --local-directory site-dist
```

## Rollback and claims

To roll back, review and revert the relevant site/core change on `main`, then let the normal checks rebuild and redeploy. Do not force-push history or disable acceptance checks to get a deployment through. The preserved prototype is a fallback reference, not a substitute for verifying the SDK site.

CI/browser results are synthetic acceptance evidence. Physical Safari/iOS, Android, assistive technology, arbitrary host apps and GitHub Pages security headers require separate assessment. Registry publication is not part of this workflow.
