# Playable product demos

Run `python3 tools/preview_site.py` from the repository root after making a fresh [allowlisted build](../DEPLOYMENT.md). Open the printed URL to see Skyline flight. Choose Bay Run for the boat. Both exercise the same core playback and guidance API that an integrating team uses. The [Marina Bay guide](../docs/marina-bay.md) covers controls, shot direction, asset sources and rendering limits.

| Host | Player | Editor |
| --- | --- | --- |
| Skyline flight | `./` | `studio.html` |
| Bay Run | `?example=run` | `studio.html?example=run` |
| Earth Observatory | `?example=earth` | `studio.html?example=earth` |
| Orbit dashboard | `?example=orbit` | `studio.html?example=orbit` |

## How the experience works

The header and player share a real stage. `app-entry.mjs` selects the host and `player-view.mjs` binds shared transport, transcript and opt-in media controls. `bay-demo.mjs` projects the story onto local geometry during Watch. Take control freezes the presentation clock. Try and Guide use separate fixtures and actual input. The live 3D app, directed pose sampler and renderers are under `bay/`. The interface and captions remain sharp outside the 3D post-processing passes.

The [Earth example](../docs/earth-demo.md) demonstrates eight temporary host actions. The canonical Orbit script is `orbit.tour.json`. Its host in `app.mjs` keeps approval manual, even in Watch. A seek never repeats an approval. The original fixture-specific prototype remains at `prototype/`. Sound starts off. This site uses no remote model or analytics and persists no work by default.

## Create or inspect a tour

Open `studio.html?draft=agent` to supply a goal and copy a small host-approved catalog. Paste the [agent brief](../docs/agent-brief.md) and review the proposed scenes. A local example is included. Use the resulting draft to edit all four tracks. Save the project before leaving the tab. Download a Tour directly from its review to use with a matching host.

`agent.html` demonstrates the in-process JSON bridge over a synthetic reporting app. It discovers public target metadata, accepts a brief or a full script, validates, previews and requires review of the exact script before loading. Editing invalidates review. Private input values stay out of discovery and inspection. Missing targets fail explicitly. Approving a script grants no application effects. The host denies the adversarial action example.

## Reproduce the checks

Build into a new `site-dist/`. With the [pinned browser dependencies](../demo/requirements-browser.txt), run `site-tests/bay_browser_test.py`, `site-tests/browser_test.py` and `site-tests/storyboard_test.py` using Python and each supported `BROWSER_ENGINE` value. Also run the [Studio tests](../docs/studio-workspace.md) and [local publication verifier](../DEPLOYMENT.md). The [product review](../docs/product-reassessment.md) records the scope of the evidence.

On Linux, headless Firefox can expose only the software fallback. CI repeats its WebGL probe with a virtual display and Mesa. This invocation requires a graphics context and fails if it is unavailable. It checks shader compilation, repeated draws, resource cleanup, resizing and context loss. It does not measure hardware GPU throughput.

```sh
BROWSER_ENGINE=firefox BAY_TEST_WINDOW=1 LIBGL_ALWAYS_SOFTWARE=1 \
  xvfb-run -a -s '-screen 0 1280x720x24' python3 site-tests/bay_browser_test.py \
    MarinaBayTests.test_real_webgl_postprocessing_shadow_cache_and_partial_setup_cleanup
```
