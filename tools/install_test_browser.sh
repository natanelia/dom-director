#!/usr/bin/env bash
# CI-only dependency installation. Keep test failures distinct from slow mirrors.
set -euo pipefail
browser="${BROWSER_ENGINE:-chromium}"
case "$browser" in chromium|firefox|webkit) ;; *) echo 'Unknown test browser' >&2; exit 2 ;; esac
python3 -m pip install --disable-pip-version-check --timeout 30 --retries 2 -r demo/requirements-browser.txt
if [[ "${GITHUB_ACTIONS:-}" == 'true' ]]; then
  # Retain the runner's regional sources. Configure time bounds, not a global mirror.
  sudo python3 - <<'PY'
from pathlib import Path
Path('/etc/apt/apt.conf.d/99-director-ci-timeouts').write_text('Acquire::Retries "2";\nAcquire::http::Timeout "30";\nAcquire::https::Timeout "30";\n')
PY
fi
# This bounds infrastructure setup only, not test execution or assertions.
options=(--with-deps)
if [[ "${GITHUB_ACTIONS:-}" == 'true' && "$browser" == chromium ]]; then
  # Every Chromium job uses Playwright's default headless shell. The windowed
  # WebGL check uses Firefox. Keep full installs available for local debugging.
  options+=(--only-shell)
fi
timeout 480 python3 -m playwright install "${options[@]}" "$browser"
if [[ "${GITHUB_ACTIONS:-}" == 'true' && ( "$browser" == 'firefox' || "$browser" == 'webkit' ) ]]; then
  # Give Firefox and WebKit's GStreamer backend a clocked output device
  # on headless Linux. Keep the browser's own media clock and autoplay policy.
  timeout 180 sudo apt-get install --yes --no-install-recommends pulseaudio
  pulseaudio --start --exit-idle-time=-1
  # Keep the output buffer short. The default rewind buffer can leave
  # Firefox's media clock at zero for a second after the playing event.
  pactl load-module module-null-sink sink_name=director_test_output norewinds=1
  pactl set-default-sink director_test_output
  test "$(pactl get-default-sink)" = director_test_output
  pactl list short sinks
fi
