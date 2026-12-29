#!/usr/bin/env bash
# CI-only dependency installation. Keep test failures distinct from slow mirrors.
set -euo pipefail
browser="${BROWSER_ENGINE:-chromium}"
case "$browser" in chromium|firefox|webkit) ;; *) echo 'Unknown test browser' >&2; exit 2 ;; esac
if [[ $# != 0 && ( "${GITHUB_ACTIONS:-}" != true || ( "$1" != --prepare && "$1" != --prepared ) ) ]]; then
  echo 'Dependency staging is only available in the Checks workflow.' >&2
  exit 2
fi
options=(--with-deps)
if [[ "${GITHUB_ACTIONS:-}" == 'true' ]]; then
  # Retain the runner's regional sources. Configure time bounds, not a global mirror.
  sudo python3 - <<'PY'
from pathlib import Path
Path('/etc/apt/apt.conf.d/99-director-ci-timeouts').write_text('''Acquire::Retries "2";
Acquire::http::Timeout "30";
Acquire::https::Timeout "30";
Acquire::Languages "none";
''')
PY
fi

# Only Checks shares dependencies. The standalone installer, including Pages,
# continues to resolve its own dependencies directly with Playwright.
if [[ "${1:-}" == --prepare ]]; then
  dir="${RUNNER_TEMP:?}/browser-deps"
  python3 -m pip download --disable-pip-version-check --only-binary=:all: --timeout 30 --retries 2 \
    -d "$dir" -r demo/requirements-browser.txt
  python3 -m pip install --no-index --find-links "$dir" -r demo/requirements-browser.txt
  # Let Playwright select the packages and apt verify the signed indexes and
  # downloads. Use a fresh archive directory on this disposable preparation VM.
  sudo mkdir -p /var/cache/apt/director/partial
  sudo tee /etc/apt/apt.conf.d/99-director-download >/dev/null <<'EOF'
Dir::Cache::archives "/var/cache/apt/director";
APT::Get::Download-Only "true";
EOF
  timeout 480 python3 -m playwright install-deps "$browser"
  if [[ "$browser" != chromium ]]; then
    timeout 180 sudo apt-get install --yes --no-install-recommends pulseaudio
  fi
  cp /var/cache/apt/director/*.deb "$dir/"
  echo "${ImageVersion:?}" > "$dir/image-version"
  exit 0
elif [[ "${1:-}" == --prepared ]]; then
  dir="${RUNNER_TEMP:?}/browser-deps"
  python3 -m pip install --no-index --find-links "$dir" -r demo/requirements-browser.txt
  # During a hosted image rollout the installed base packages can differ.
  # Keep the standard --with-deps path when the runner image has changed.
  if [[ "$(<"$dir/image-version")" == "${ImageVersion:?}" ]]; then
    # apt can otherwise download a repository copy even for an explicit
    # .deb path. Use only this engine's already verified archive cache.
    mkdir -p "$dir/partial"
    timeout 480 sudo apt-get -o Dir::Cache::archives="$dir" install \
      --no-download --yes --no-install-recommends "$dir"/*.deb
    options=()
  fi
else
  python3 -m pip install --disable-pip-version-check --timeout 30 --retries 2 -r demo/requirements-browser.txt
fi
# This bounds infrastructure setup only, not test execution or assertions.
if [[ "${GITHUB_ACTIONS:-}" == 'true' && "$browser" == chromium ]]; then
  # Every Chromium job uses Playwright's default headless shell. The windowed
  # WebGL check uses Firefox. Keep full installs available for local debugging.
  options+=(--only-shell)
fi
timeout 480 python3 -m playwright install "${options[@]}" "$browser"
if [[ "${GITHUB_ACTIONS:-}" == 'true' && ( "$browser" == 'firefox' || "$browser" == 'webkit' ) ]]; then
  # Give Firefox and WebKit's GStreamer backend a clocked output device
  # on headless Linux. Keep the browser's own media clock and autoplay policy.
  if ! command -v pulseaudio >/dev/null; then
    timeout 180 sudo apt-get install --yes --no-install-recommends pulseaudio
  fi
  pulseaudio --start --exit-idle-time=-1
  # Keep the output buffer short. The default rewind buffer can leave
  # Firefox's media clock at zero for a second after the playing event.
  pactl load-module module-null-sink sink_name=director_test_output norewinds=1
  pactl set-default-sink director_test_output
  test "$(pactl get-default-sink)" = director_test_output
  pactl list short sinks
fi
