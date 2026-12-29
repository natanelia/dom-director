"""Select checks for the actual merge tree, without a GitHub API token or file limit."""
import json
import os
import subprocess

ALL = frozenset({'models', 'packages', 'demo', 'runtime', 'react', 'site',
                 'sdk-performance', 'bay-performance', 'preflight'})
PREFLIGHT = {
    'packages/core/src/surface.js', 'packages/core/src/geometry.js',
    'packages/core/src/errors.js', 'packages/core/src/journal.js',
    'performance/preflight.py', 'performance/fixture.html',
}


def suites_for(path):
    if path in {'docs/evidence/brief-tokens.json', 'tools/brief.mjs', 'tools/measure_brief_tokens.py'}:
        return {'models'}
    # Design checks (including local links) always run. Package contents
    # are also checked against the packed archive allowlist.
    if path.startswith('packages/') and path.endswith(('.d.ts', '.md')):
        return {'packages'}
    if path.endswith('.md') or path.startswith(('docs/', 'tests/', '.github/ISSUE_TEMPLATE/')) or path in {
        'llms.txt', 'requirements-dev.txt', 'tools/check_design.py',
    }:
        return set()
    if path.startswith(('packages/core/test/', 'packages/studio/test/', 'packages/react/test/',
                        'examples/brief/')) or path in {
        'site-tests/build_test.py', 'site-tests/preview_test.py', 'site-tests/deployment_contract_test.py',
        'studio-tests/publication_test.py', 'studio-tests/startup_test.py', 'demo/tests/model.test.cjs',
    } or (path.startswith('site-tests/') and path.endswith('.test.mjs')):
        return {'models'}
    if path.startswith(('packages/core/', 'schemas/')) or path == 'tools/build_runtime.py':
        return {'packages', 'runtime', 'react', 'site', 'sdk-performance', 'bay-performance'}
    if path.startswith(('packages/react/', 'react-tests/')):
        return {'packages', 'react'}
    if path.startswith('package-tests/') or path in {'tools/check_packages.py', 'tools/check_studio.py', 'tools/build_types.py'}:
        return {'packages'}
    if path.startswith(('examples/', 'runtime-tests/', 'verification/')):
        return {'runtime'}
    if path.startswith('demo/tests/'):
        return {'demo'}
    if path.startswith('demo/'):
        if path == 'demo/requirements-browser.txt':
            return ALL
        if path == 'demo/assets/narration.mp3':
            # runtime-tests/narration_test.py also plays this file directly.
            return {'demo', 'site', 'runtime'}
        # The site consumes the archived HTML, styles, markup and narration.
        return {'demo', 'site'}
    if path.startswith('packages/studio/'):
        return {'packages', 'site'}
    if path.startswith('site/bay/'):
        return {'site', 'bay-performance'}
    if path.startswith(('site/', 'site-tests/', 'studio-tests/')) or path in {
        'tools/build_site.py', 'tools/preview_site.py', 'tools/install_site_tools.sh',
        'tools/render_video.py', 'tools/video-render-host.mjs', 'tools/video_tracks.py',
    }:
        return {'site'}
    if path == 'performance/bay.mjs':
        return {'bay-performance'}
    if path.startswith('performance/'):
        return {'sdk-performance', 'bay-performance'}
    # Shared infrastructure, new directories and unclassified inputs get full CI.
    return ALL


def select(paths):
    if not paths:
        return ALL
    suites = set()
    for path in paths:
        suites.update(suites_for(path))
        if path in PREFLIGHT:
            suites.add('preflight')
    if suites:
        suites.add('models')
    return suites


def shared_browsers(suites):
    # Each site browser has multiple groups. An isolated runtime, prototype,
    # React or benchmark job saves time by installing directly on its runner.
    count = len(suites & {'runtime', 'react'}) + (4 if 'site' in suites else 0)
    demo = 'demo' in suites
    benchmark = bool(suites & {'sdk-performance', 'bay-performance'})
    consumers = {'chromium': count + demo + benchmark, 'firefox': count, 'webkit': count + demo}
    return [browser for browser, jobs in consumers.items() if jobs > 1]


def changed_paths(base):
    if not base:
        return []
    try:
        # Compare the tested merge commit with its base parent. Disable rename
        # detection so moving a file exercises both its old and new consumers.
        output = subprocess.check_output(
            ['git', 'diff', '--name-only', '-z', '--no-renames', base, 'HEAD', '--'])
    except subprocess.CalledProcessError:
        print('Base unavailable. Running all checks.')
        return []
    return os.fsdecode(output).split('\0')[:-1]


if __name__ == '__main__':
    paths = changed_paths(os.environ.get('BASE_SHA'))
    suites = select(paths)
    print('Design checks plus:', ', '.join(sorted(suites)) or 'no additional suites')
    with open(os.environ['GITHUB_OUTPUT'], 'a') as output:
        print('suites=' + json.dumps(sorted(suites)), file=output)
        print('browsers=' + json.dumps(shared_browsers(suites)), file=output)
