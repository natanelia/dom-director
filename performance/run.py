#!/usr/bin/env python3
"""Collect separate synthetic SDK and software scene measurements on loopback."""
import argparse
import json
import os
import platform
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def run_sdk(page, result, save):
    result['method'] = {
        'warmupRuns': 5, 'measuredRuns': 20, 'framesPerRun': 30,
        'clock': 'manual presentation clock, real requestAnimationFrame scheduling',
        'cpu': 'synchronous host update plus transform/player callback; excludes paint and raster',
        'comparison': 'baseline host, direct CSS transform using identical sampler, full SDK',
        'provisionalCpuP95BudgetMs': 3,
    }
    result['cleanup'] = page.evaluate('window.checkCleanup(100)')
    save()
    print('CLEANUP', json.dumps(result['cleanup']), flush=True)
    for count, updating in [(1000, False), (10000, False), (1000, True)]:
        for kind in ['baseline', 'direct', 'sdk']:
            options = {'count': count, 'updating': updating, 'kind': kind}
            value = page.evaluate('options => window.measureWorkload(options)', options)
            result['workloads'].append(value)
            save()
            print(json.dumps({k: v for k, v in value.items() if k != 'runsData'}), flush=True)
    result['budgetMet'] = all(
        w['summary']['cpuP95Ms'] < result['method']['provisionalCpuP95BudgetMs']
        for w in result['workloads'] if w['kind'] == 'sdk'
    )


def run_bay(page, result, save):
    page.add_style_tag(url='/site/bay/game.css')
    counts = {'warmups': 8, 'frames': 48}
    result['method'] = {
        **counts,
        'clock': 'Sweep seven seconds of shot time over 48 actual animation callbacks',
        'cpu': 'Synchronous software game draw and instruments, excluding browser paint',
        'interval': 'Time between animation callbacks, including scheduling',
        'grade': 'Reapply grade to a copy of a rendered still, excluding readback and copying',
        'pixelRatio': page.evaluate('devicePixelRatio'),
    }
    for width, height in [(768, 432), (390, 490)]:
        for scene in ['bay.sky.orbit', 'bay.sky.night', 'bay.run.boost', 'bay.run.assist']:
            options = {'scene': scene, 'width': width, 'height': height, **counts}
            value = page.evaluate("async o => (await import('./bay.mjs')).measureBay(o)", options)
            result['workloads'].append(value)
            save()
            print(json.dumps({k: v['p95'] if isinstance(v, dict) else v for k, v in value.items()}), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--bay', action='store_true', help='Measure the software game instead of the SDK gate')
    args = parser.parse_args()
    output = ROOT / 'performance-results'
    output.mkdir(exist_ok=True)
    path = output / ('marina-bay.json' if args.bay else 'results.json')
    result = {'commit': os.environ.get('GITHUB_SHA', 'local'), 'complete': False, 'workloads': []}
    if not args.bay:
        result['budgetMet'] = False

    def save():
        path.write_text(json.dumps(result, indent=2) + '\n')

    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(ROOT))) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch()
                page = browser.new_page(viewport={'width': 1200, 'height': 900})
                page.set_default_timeout(300000)
                errors = []
                page.on('pageerror', lambda error: errors.append(str(error)))
                page.goto(f'http://127.0.0.1:{server.server_port}/performance/fixture.html')
                page.wait_for_function('window.performanceReady')
                result['environment'] = {
                    'browser': browser.version, 'os': platform.platform(), 'python': platform.python_version(),
                }
                (run_bay if args.bay else run_sdk)(page, result, save)
                if errors:
                    raise AssertionError(errors)
                browser.close()
                result['complete'] = True
                if not args.bay:
                    print('PROVISIONAL_CPU_BUDGET_MET', result['budgetMet'])
                    if not result['budgetMet']:
                        raise AssertionError('Provisional 3ms p95 synchronous CPU budget exceeded. Inspect raw measurements.')
        finally:
            save()
            server.shutdown()
            thread.join()


if __name__ == '__main__':
    main()
