"""Regression tests for the read-only PR check selector."""
import subprocess
import unittest
from unittest.mock import patch

from tools.ci_plan import ALL, browsers_for, changed_paths, select


class CheckSelectionTests(unittest.TestCase):
    def test_only_prepare_browsers_in_the_selected_suites(self):
        for suites in [set(), {'models', 'packages'}]:
            self.assertEqual(browsers_for(suites), [])
        self.assertEqual(browsers_for({'sdk-performance'}), ['chromium'])
        self.assertEqual(browsers_for({'demo', 'bay-performance'}), ['chromium', 'webkit'])
        for suites in [ALL, {'react'}, {'site'}, {'runtime'}]:
            self.assertEqual(browsers_for(suites), ['chromium', 'firefox', 'webkit'])

    def test_prose_only_keeps_the_unconditional_design_job(self):
        self.assertEqual(select(['README.md', 'docs/15-testing-and-performance.md']), set())
        self.assertEqual(select(['docs/evidence/brief-tokens.json']), {'models'})
        self.assertEqual(select(['packages/react/README.md']), {'models', 'packages'})

    def test_independent_inputs_skip_unrelated_browsers(self):
        for path, expected in [
            ('packages/core/test/session.test.js', set()),
            ('site-tests/model.test.mjs', set()),
            ('examples/brief/sky.host.json', set()),
            ('examples/browser/shared-scenario.mjs', {'runtime'}),
            ('runtime-tests/player_test.py', {'runtime'}),
            ('packages/react/src/index.js', {'packages', 'react'}),
            ('packages/studio/src/editing.js', {'packages', 'site'}),
            ('studio-tests/canvas_test.py', {'site'}),
            ('tools/render_video.py', {'site'}),
            ('site/bay/game.css', {'site', 'bay-performance'}),
            ('demo/tests/browser_test.py', {'demo'}),
            ('demo/src/style.css', {'demo', 'site'}),
        ]:
            with self.subTest(path=path):
                self.assertEqual(select([path]), expected | {'models'})

    def test_core_and_schemas_fan_out_to_consumers_and_benchmarks(self):
        consumers = ALL - {'demo', 'preflight'}
        for path in ['schemas/tour.schema.json', 'packages/core/src/director.js', 'tools/build_runtime.py']:
            self.assertEqual(select([path]), consumers)
        self.assertEqual(select(['packages/core/src/surface.js']), consumers | {'preflight'})
        self.assertIn('preflight', select(['performance/fixture.html']))

    def test_no_truncation_or_splitting_names_and_both_sides_of_moves(self):
        paths = [f'docs/{i}.md' for i in range(350)] + ['demo/tests/old name.py', 'runtime-tests/new\nname.py']
        with patch('subprocess.check_output', return_value=('\0'.join(paths) + '\0').encode()) as diff:
            self.assertEqual(select(changed_paths('abc')), {'models', 'demo', 'runtime'})
            self.assertIn('--no-renames', diff.call_args.args[0])

    def test_unknown_inputs_ci_changes_and_missing_history_run_everything(self):
        for paths in [[], ['new/subsystem'], ['README.md', '.github/workflows/checks.yml'],
                      ['demo/requirements-browser.txt'], ['tools/install_test_browser.sh']]:
            self.assertEqual(select(paths), ALL)
        with patch('subprocess.check_output', side_effect=subprocess.CalledProcessError(128, 'git')):
            self.assertEqual(select(changed_paths('missing')), ALL)
        self.assertEqual(select(changed_paths(None)), ALL)
