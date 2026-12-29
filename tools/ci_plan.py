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
    # Design checks (including local links) always run. Package READMEs also
    # ship in the archives, so handle them with their packages below.
    if path.startswith(('docs/', 'tests/', '.github/ISSUE_TEMPLATE/')) or path in {
        'README.md', 'AGENTS.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'DEPLOYMENT.md',
        'PUBLISHING.md', 'SECURITY.md', 'THIRD_PARTY_NOTICES.md', 'llms.txt',
        '.github/pull_request_template.md', 'requirements-dev.txt', 'tools/check_design.py',
    }:
        return set()
    if path.startswith(('packages/core/test/', 'packages/studio/test/', 'packages/react/test/',
                        'examples/brief/')) or path in {
        'site-tests/build_test.py', 'site-tests/preview_test.py', 'site-tests/deployment_contract_test.py',
        'studio-tests/publication_test.py', 'studio-tests/startup_test.py', 'demo/tests/model.test.cjs',
    } or (path.startswith('site-tests/') and path.endswith('.test.mjs')):
        return {'models'}
    if path.startswith('packages/') and path.endswith(('.d.ts', '/README.md')):
        return {'packages'}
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


def browsers_for(suites):
    if suites & {'runtime', 'react', 'site'}:
        return ['chromium', 'firefox', 'webkit']
    if 'demo' in suites:
        return ['chromium', 'webkit']
    if suites & {'sdk-performance', 'bay-performance'}:
        return ['chromium']
    return []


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
        print('browsers=' + json.dumps(browsers_for(suites)), file=output)
