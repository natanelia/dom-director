# Candidate evidence summaries

The [December product verification](product-validation.json) covers the `87cf318` application build, Firefox test output adjustment at `c288d81` and local export checks at `e87f964`. It records per-engine test counts, build hashes, scope of the finite model, media checks, incomplete accessibility findings, SDK and renderer performance, and offline verification. Read the [delivery checklist](../product-reassessment.md) for the rationale, fixes and limits. The older summaries below retain their original revisions.

The [five authoring comparisons](brief-tokens.json) measure a complete context and reply against the equivalent Tour and editable project. The [Waterfront discovery trial](agent-trial.json) includes a fresh goal, the exact context, a writing agent's first reply and the hashes of all three output files. See the [CLI guide](../brief-cli.md) for setup. To replay the trial, save the goal and catalog together as `waterfront.host.json` and the reply as `waterfront.brief.json`, then run the three commands in the record.

[Performance and 100-cycle resource cleanup](performance.json) records the exact measured integration commit, raw-artifact digest, environment, workload method and rounded summary. It is not a speedup or universal FPS claim.

[Paired surface preflight](surface-preflight.json) preserves the original PR #55 Chromium run's full paired samples and correctness observations from the workflow log. It measures explicitly opted-in surface construction, not whole-page startup or animation throughput. The named baseline and candidate used identical surface dependencies in that run.

[Automated accessibility, keyboard and CSP review](accessibility.json) records six states with zero reported violations at the tested commit. It also preserves the number of incomplete contrast findings instead of treating them as passed. Screenshots and full findings are in the linked CI artifact; artifact retention is finite.

Reproduce fresh measurements from `performance/run.py` and the [staged site review job](../../.github/workflows/site-checks.yml). Results apply to their named commits and fixtures. [Issue 19](https://github.com/natanelia/dom-director/issues/19) tracks hands-on device and assistive-technology acceptance. See the [release report](../release-candidate.md) for scope and supported integration boundaries.
