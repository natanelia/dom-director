"""Visual-authoring acceptance, run against the staged site and the verified public demo."""
import json
import os
from pathlib import Path
import threading
import unittest
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class QuietStoryboardServer(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class AgentLabCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        public = os.environ.get('STORYBOARD_PUBLIC_URL')
        if public and public != 'https://natanelia.github.io/dom-director/agent.html':
            raise ValueError('Only the authorized synthetic public demo may be tested remotely.')
        cls.server = None
        if not public:
            cls.server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietStoryboardServer, directory=str(ROOT / 'site-dist')))
            cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
            cls.thread.start()
        cls.p = sync_playwright().start()
        options = {}
        if os.environ.get('PLAYWRIGHT_EXECUTABLE_PATH'):
            options['executable_path'] = os.environ['PLAYWRIGHT_EXECUTABLE_PATH']
        cls.browser = getattr(cls.p, os.environ.get('BROWSER_ENGINE', 'chromium')).launch(**options)
        cls.url = public or f'http://127.0.0.1:{cls.server.server_port}/agent.html'

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.p.stop()
        if cls.server:
            cls.server.shutdown()
            cls.server.server_close()
            cls.thread.join()

    def setUp(self):
        self.page = self.browser.new_page(viewport={'width': 1440, 'height': 1100})
        self.addCleanup(self.page.close)
        self.errors = []
        self.requests = []
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))
        self.page.on('request', lambda request: self.requests.append(request.url))
        self.page.goto(self.url + '?verify=' + os.environ.get('DEPLOYED_SHA', 'local'))
        self.page.wait_for_function("document.querySelector('#catalog').textContent.includes('app.reports')")

    def tearDown(self):
        self.page.close()
        self.assertEqual(self.errors, [])

    def script(self):
        return json.loads(self.page.locator('#agent-script').input_value())

    def review_load(self):
        self.page.locator('#validate').click()
        self.page.wait_for_function("document.querySelector('#agent-message').textContent.startsWith('Valid static plan')")
        self.page.locator('#reviewed-script').check()
        self.page.locator('#load-script').click()
        self.page.wait_for_function("document.querySelector('#agent-message').textContent.startsWith('Reviewed script loaded')")

    def start_storyboard(self):
        self.page.locator('#draft').click()
        self.page.wait_for_function("document.querySelectorAll('#storyboard-scenes button').length===3")


class AgentBriefTests(AgentLabCase):
    def test_context_contains_only_approved_metadata_and_supports_manual_copy(self):
        page = self.page
        page.locator('#private-title').fill('SYNTHETIC_PRIVATE_REPORT')
        page.locator('#secret').fill('SYNTHETIC_PRIVATE_PASSWORD')
        page.locator('#brief-goal').fill('Find the report title.')
        page.evaluate("""() => Object.defineProperty(navigator, 'clipboard', {
          value: {writeText(text) { window.copied = text; return Promise.resolve(); }}
        })""")
        page.locator('#copy-context').click()
        text = page.evaluate('window.copied')
        self.assertEqual(text, page.locator('#brief-context').input_value())
        context = json.loads(text)
        self.assertEqual(context['goal'], 'Find the report title.')
        self.assertEqual(set(context), {'goal', 'catalog', 'instructions', 'example'})
        self.assertEqual({t['id'] for t in context['catalog']}, {'app.filters', 'app.publish', 'app.reports'})
        self.assertTrue(all(set(t) == {'id', 'label'} for t in context['catalog']))
        self.assertNotIn('SYNTHETIC_', text)
        self.assertNotIn('app.secret', text)
        self.assertNotIn('demo.submit', text)
        self.assertEqual(text, page.evaluate('JSON.stringify(JSON.parse(window.copied))'))
        page.evaluate("""() => {
          navigator.clipboard.writeText = () => new Promise((_, reject) => { window.rejectCopy = reject; });
        }""")
        page.locator('#copy-context').click()
        page.locator('#brief-goal').fill('Check the title again.')
        page.evaluate('window.rejectCopy()')
        self.assertTrue(page.locator('#brief-context').is_hidden())
        self.assertEqual(page.locator('#brief-copy-status').inner_text(), '')
        page.locator('#copy-context').click()
        page.evaluate('window.rejectCopy()')
        page.locator('#brief-context').wait_for()
        self.assertTrue(page.locator('#brief-context').evaluate(
            "el => document.activeElement === el && !el.selectionStart && el.selectionEnd === el.value.length"))
        page.locator('#brief-goal').fill('  ')
        self.assertTrue(page.locator('#copy-context').is_disabled())
        self.assertEqual(page.locator('#brief-context').input_value(), '')

    def test_keyboard_review_compiles_exact_watch_tour_and_keeps_load_and_play_separate(self):
        page = self.page
        page.set_viewport_size({'width': 390, 'height': 844})
        page.emulate_media(reduced_motion='reduce')
        self.assertGreater(page.locator('a[href="./studio.html?draft=agent"]').count(), 0)
        page.locator('#brief-example').press('Enter')
        self.assertEqual(page.evaluate('document.activeElement.id'), 'brief-reply')
        reply = json.loads(page.locator('#brief-reply').input_value())
        reply['scenes'][0].update(line='Inspect <strong>this</strong> report.', durationMs=4701)
        page.locator('#brief-reply').fill(json.dumps(reply))
        page.locator('#brief-review').press('Enter')
        self.assertEqual(page.evaluate('document.activeElement.id'), 'brief-title')
        self.assertEqual(page.locator('#brief-scenes li').count(), 3)
        self.assertEqual(page.locator('#brief-scenes p strong').count(), 0)
        self.assertIn('4.701s', page.locator('#brief-scenes').inner_text())
        self.assertIn('Click ring → app.publish', page.locator('#brief-scenes').inner_text())
        self.assertFalse(page.evaluate('document.documentElement.scrollWidth > innerWidth'))
        self.assertEqual(page.locator('#agent-script').input_value(), '')
        self.assertTrue(page.locator('#brief-replace').is_hidden())
        expected = page.evaluate("""async () => {
          const {compileBrief} = await import('./studio-sdk/brief.js');
          const {catalog} = JSON.parse(document.querySelector('#brief-context').value);
          return compileBrief(document.querySelector('#brief-reply').value, catalog).value.tour;
        }""")
        page.locator('#brief-apply').press('Enter')
        self.assertEqual(page.evaluate('document.activeElement.id'), 'validate')
        self.assertEqual(self.script(), expected)
        self.assertEqual(expected['modes'], ['watch'])
        self.assertEqual(expected['capabilities'], [])
        self.assertFalse(page.locator('#reviewed-script').is_checked())
        self.assertTrue(page.locator('[data-command=play]').is_disabled())
        self.assertEqual([item['command'] for item in json.loads(page.locator('#command-log').inner_text())],
                         ['discoverTargets'])
        self.review_load()
        self.assertEqual(page.locator('[data-command=play]').inner_text(), 'Play')
        page.locator('#agent-play').press('Enter')
        page.wait_for_function("Number(document.querySelector('[aria-label=\"Scene position\"]').value)>100")
        self.assertIn('<strong>this</strong>', page.locator('[data-director-caption]').inner_text())
        self.assertEqual(page.locator('#agent-overlay [data-kind=cursor]').count(), 0)
        page.locator('#agent-stop').press('Enter')
        self.assertEqual(page.locator('#action-count').inner_text(), '0 clicks')
        self.assertFalse(page.evaluate('document.documentElement.scrollWidth > innerWidth'))

    def test_rejection_cancel_and_stale_review_preserve_the_existing_tour(self):
        page = self.page
        page.locator('#denied-action').click()
        raw = page.locator('#agent-script').input_value()
        page.locator('#brief-example').click()
        reply = page.locator('#brief-reply').input_value()
        for invalid, reason in [
            (reply.replace('app.filters', 'app.secret'), '/scenes/1/target'),
            (reply.replace('"version":', '"version": 1, "version":'), 'duplicate'),
            (reply.replace('"scenes":', '"actions":[], "scenes":'), '/actions'),
            (reply.ljust(32769), '32 KiB'),
        ]:
            page.locator('#brief-reply').fill(invalid)
            page.locator('#brief-review').click()
            self.assertIn(reason, page.locator('#brief-status').inner_text())
            self.assertTrue(page.locator('#brief-apply').is_hidden())
            self.assertEqual(page.locator('#agent-script').input_value(), raw)
        page.locator('#brief-reply').fill(reply)
        page.locator('#brief-review').click()
        self.assertTrue(page.locator('#brief-apply').is_disabled())
        page.locator('#brief-replace').check()
        page.locator('#brief-cancel').click()
        self.assertEqual(page.evaluate('document.activeElement.id'), 'brief-reply')
        self.assertEqual(page.locator('#agent-script').input_value(), raw)
        page.locator('#brief-review').click()
        page.locator('#brief-goal').fill('Check it again.')
        self.assertTrue(page.locator('#brief-result').is_hidden())
        page.locator('#brief-review').click()
        page.locator('#brief-reply').fill(reply + ' ')
        self.assertTrue(page.locator('#brief-result').is_hidden())
        page.locator('#brief-review').click()
        page.locator('#brief-replace').check()
        page.locator('#brief-reply').evaluate("el => el.value += ' '")
        page.locator('#brief-apply').click()
        self.assertIn('changed', page.locator('#brief-status').inner_text())
        self.assertEqual(page.locator('#agent-script').input_value(), raw)
        page.locator('#brief-review').click()
        page.locator('#agent-script').fill(raw + ' ')
        self.assertTrue(page.locator('#brief-result').is_hidden())
        page.locator('#brief-review').click()
        page.locator('#new-agent').click()
        self.assertTrue(page.locator('#brief-result').is_hidden())

    def test_seeking_through_a_click_only_draws_the_visual_gesture(self):
        page = self.page
        page.emulate_media(reduced_motion='no-preference')
        reply = {'version': 1, 'title': 'Review a report', 'scenes': [
            {'id': 'review', 'target': 'app.publish', 'line': 'Check the report.', 'click': True,
             'durationMs': 2500},
        ]}
        page.locator('#brief-reply').fill(json.dumps(reply))
        page.locator('#brief-review').click()
        page.locator('#brief-apply').click()
        self.review_load()
        position = page.locator('[aria-label="Scene position"]')
        pointer = page.locator('#agent-overlay [data-kind=cursor]')
        for time_ms, gesture in [(1400, 'click'), (2300, 'point'), (1400, 'click')]:
            position.evaluate("""(slider, value) => {
              slider.value = value;
              slider.dispatchEvent(new Event('input', {bubbles:true}));
            }""", time_ms)
            page.locator(f'#agent-overlay [data-gesture="{gesture}"]').wait_for()
            ring = pointer.evaluate("node => getComputedStyle(node, '::before').content !== 'none'")
            self.assertEqual(ring, gesture == 'click')
            self.assertEqual(page.locator('#action-count').inner_text(), '0 clicks')
            self.assertEqual(page.locator('[data-command=play]').inner_text(), 'Play')

    def test_pending_storyboard_edits_and_history_survive_review_until_explicit_replacement(self):
        page = self.page
        self.start_storyboard()
        before = self.script()
        page.locator('#brief-example').click()
        page.locator('#brief-review').click()
        page.locator('#storyboard-title').fill('Unfinished scene')
        self.assertTrue(page.locator('#brief-result').is_hidden())
        page.locator('#brief-review').click()
        self.assertIn('Apply or discard', page.locator('#brief-status').inner_text())
        self.assertEqual(page.locator('#storyboard-title').input_value(), 'Unfinished scene')
        self.assertEqual(self.script(), before)
        page.locator('#storyboard-apply').click()
        page.locator('#brief-review').click()
        page.locator('#brief-cancel').click()
        page.locator('#storyboard-undo').click()
        self.assertEqual(self.script(), before)
        self.review_load()
        page.locator('#brief-review').click()
        page.locator('#brief-replace').check()
        page.locator('#brief-apply').click()
        self.assertTrue(self.script()['id'].startswith('brief.'))
        self.assertTrue(page.locator('#storyboard-undo').is_disabled())
        self.assertFalse(page.locator('#reviewed-script').is_checked())
        page.locator('#agent-play').click()
        page.wait_for_function("document.querySelector('#agent-message').textContent.startsWith('CAPABILITY_DENIED')")
        self.assertEqual(page.locator('#action-count').inner_text(), '0 clicks')


class StoryboardTests(AgentLabCase):
    def setUp(self):
        super().setUp()
        self.start_storyboard()

    def test_edit_caption_timing_target_and_export_without_private_values(self):
        self.page.locator('#private-title').fill('PRIVATE_TITLE_DO_NOT_EXPORT')
        self.page.locator('#secret').fill('PRIVATE_PASSWORD_DO_NOT_EXPORT')
        self.assertEqual(self.page.locator('#storyboard-target option').count(), 3)
        self.assertNotIn('app.secret', self.page.locator('#storyboard-target').inner_text())
        self.page.locator('#storyboard-title').fill('Review the report')
        self.page.locator('#storyboard-description').fill('A caption written in the visual editor.')
        self.page.locator('#storyboard-duration').fill('4200')
        self.page.locator('#storyboard-transition').fill('700')
        self.page.locator('#storyboard-target').select_option('app.publish')
        self.page.locator('#storyboard-cursor').uncheck()
        self.page.locator('#storyboard-apply').click()
        script = self.script()
        first = script['scenes'][0]
        self.assertEqual(first['title'], 'Review the report')
        self.assertEqual(first['durationMs'], 4200)
        self.assertEqual(first['narration']['cues'][0]['endMs'], 4200)
        self.assertEqual(first['narration']['transcript'], 'A caption written in the visual editor.')
        self.assertEqual(script['targets']['target.scene0']['ref'], 'app.publish')
        self.assertFalse(any(cue['kind'] == 'cursor' for cue in first['cues']))
        with self.page.expect_download() as download:
            self.page.locator('#storyboard-download').click()
        exported = Path(download.value.path()).read_text()
        self.assertEqual(json.loads(exported), script)
        self.assertNotIn('PRIVATE_', exported)
        self.assertFalse([url for url in self.requests if not url.startswith(self.url.rsplit('/', 1)[0]) and not url.startswith('blob:')])

    def test_reorder_duplicate_remove_and_history_preserve_stable_ids(self):
        original = self.script()
        self.page.locator('#storyboard-down').click()
        moved = self.script()
        self.assertEqual(moved['entryScene'], 'scene1')
        self.assertEqual(moved['scenes'][1]['cues'], original['scenes'][0]['cues'])
        self.page.locator('#storyboard-undo').click()
        self.assertEqual(self.script(), original)
        self.page.locator('#storyboard-redo').click()
        self.assertEqual(self.script(), moved)
        self.page.locator('#storyboard-duplicate').click()
        duplicated = self.script()
        self.assertEqual(len(duplicated['scenes']), 4)
        ids = [cue['id'] for scene in duplicated['scenes'] for cue in scene['cues']]
        self.assertEqual(len(ids), len(set(ids)))
        self.page.locator('#storyboard-remove').click()
        self.assertEqual(self.script(), moved)
        self.page.locator('#storyboard-undo').click()
        self.assertEqual(self.script(), duplicated)
        self.page.locator('#storyboard-add').click()
        self.assertTrue(self.page.locator('#storyboard-redo').is_disabled())

    def test_dirty_fields_pause_playback_and_block_previous_approval(self):
        self.review_load()
        self.page.locator('#agent-play').click()
        self.page.wait_for_function("Number(document.querySelector('[aria-label=\"Scene position\"]').value)>100")
        self.page.locator('#storyboard-title').fill('Changed while playing')
        self.assertFalse(self.page.locator('#reviewed-script').is_checked())
        self.assertEqual(self.page.locator('[data-command="play"]').inner_text(), 'Play')
        self.page.locator('#reviewed-script').check()
        self.page.locator('#agent-play').click()
        self.page.wait_for_function("document.querySelector('#agent-message').textContent.startsWith('CAPABILITY_DENIED')")
        self.page.locator('#validate').click()
        self.assertIn('Apply or discard', self.page.locator('#agent-message').inner_text())
        self.page.locator('#storyboard-apply').click()
        self.page.locator('#agent-play').click()
        self.page.wait_for_function("document.querySelector('#agent-message').textContent.startsWith('CAPABILITY_DENIED')")
        self.review_load()
        self.page.locator('#agent-play').click()
        self.page.wait_for_function("document.querySelector('[data-command=play]').textContent==='Pause'")
        self.assertEqual(self.page.locator('#action-count').inner_text(), '0 clicks')

    def test_invalid_timing_is_not_written_and_can_be_discarded(self):
        before = self.page.locator('#agent-script').input_value()
        self.page.locator('#storyboard-transition').fill('5000')
        self.page.locator('#storyboard-apply').click()
        self.assertIn('Invalid storyboard', self.page.locator('#storyboard-status').inner_text())
        self.assertEqual(self.page.locator('#agent-script').input_value(), before)
        self.page.locator('#storyboard-discard').click()
        self.assertEqual(self.page.locator('#storyboard-transition').input_value(), '900')
        self.assertEqual(self.page.locator('#agent-script').input_value(), before)

    def test_advanced_json_is_preserved_and_history_cannot_overwrite_it(self):
        self.page.locator('#storyboard-add').click()
        self.page.locator('#denied-action').click()
        advanced = self.page.locator('#agent-script').input_value()
        self.page.locator('#storyboard-import').click()
        self.assertIn('without losing data', self.page.locator('#storyboard-status').inner_text())
        self.assertEqual(self.page.locator('#agent-script').input_value(), advanced)
        self.assertTrue(self.page.locator('#storyboard-undo').is_disabled())
        self.assertTrue(self.page.locator('#storyboard-apply').is_disabled())
        self.review_load()
        self.page.locator('#agent-play').click()
        self.page.wait_for_function("document.querySelector('#agent-message').textContent.includes('CAPABILITY_DENIED')")
        self.assertEqual(self.page.locator('#action-count').inner_text(), '0 clicks')

    def test_raw_json_reimport_is_explicit_and_unknown_targets_are_refused(self):
        script = self.script()
        script['targets']['target.scene0']['ref'] = 'app.secret'
        raw = json.dumps(script)
        self.page.locator('#agent-script').fill(raw)
        self.assertTrue(self.page.locator('#storyboard-apply').is_disabled())
        self.page.locator('#storyboard-import').click()
        self.assertIn('outside the approved catalog', self.page.locator('#storyboard-status').inner_text())
        self.assertEqual(self.page.locator('#agent-script').input_value(), raw)
        script['targets']['target.scene0']['ref'] = 'app.reports'
        self.page.locator('#agent-script').fill(json.dumps(script))
        self.page.locator('#storyboard-import').click()
        self.assertFalse(self.page.locator('#storyboard-apply').is_disabled())
        self.assertEqual(self.script(), script)

    def test_text_is_not_interpreted_as_markup(self):
        self.page.locator('#storyboard-title').fill('<img src=x onerror="window.injected=1">')
        self.page.locator('#storyboard-description').fill('<script>window.injected=1</script>')
        self.page.locator('#storyboard-apply').click()
        self.assertEqual(self.page.locator('#storyboard-scenes img').count(), 0)
        self.assertFalse(self.page.evaluate('!!window.injected'))
        self.assertIn('<img', self.page.locator('#storyboard-scenes button').first.inner_text())
        self.review_load()
        self.assertFalse(self.page.evaluate('!!window.injected'))

    def test_keyboard_focus_survives_scene_and_history_boundaries(self):
        def activate(selector):
            control = self.page.locator(selector)
            control.focus()
            self.page.keyboard.press('Enter')

        def assert_focus(selector):
            self.assertTrue(self.page.locator(selector).evaluate(
                '(element) => element === document.activeElement'))

        # Keep focus on a still-usable control; move to the current scene only
        # when a structural action or history operation disables that control.
        activate('#storyboard-down')
        assert_focus('#storyboard-down')
        activate('#storyboard-down')
        self.assertTrue(self.page.locator('#storyboard-down').is_disabled())
        assert_focus('#storyboard-scenes button[aria-current="step"]')
        self.assertEqual(self.script()['scenes'][-1]['id'], 'scene0')

        activate('#storyboard-undo')
        assert_focus('#storyboard-undo')
        activate('#storyboard-undo')
        self.assertTrue(self.page.locator('#storyboard-undo').is_disabled())
        assert_focus('#storyboard-scenes button[aria-current="step"]')

        activate('#storyboard-remove')
        assert_focus('#storyboard-remove')
        activate('#storyboard-remove')
        self.assertEqual(len(self.script()['scenes']), 1)
        self.assertTrue(self.page.locator('#storyboard-remove').is_disabled())
        assert_focus('#storyboard-scenes button[aria-current="step"]')

    def test_host_invalidation_recovers_focus_from_removed_scene(self):
        selected = self.page.locator('#storyboard-scenes button[aria-current="step"]')
        selected.focus()
        # A host may invalidate after replacing the JSON while focus is in the editor.
        self.page.locator('#agent-script').dispatch_event('input')
        self.assertEqual(self.page.locator('#storyboard-scenes button').count(), 0)
        self.assertTrue(self.page.locator('#storyboard-import').evaluate(
            '(element) => element === document.activeElement'))

    def test_raw_json_invalidation_does_not_steal_host_focus(self):
        raw = self.page.locator('#agent-script')
        raw.focus()
        raw.press('End')
        raw.press('Space')
        self.assertTrue(self.page.locator('#storyboard-apply').is_disabled())
        self.assertTrue(raw.evaluate('(element) => element === document.activeElement'))

    def test_keyboard_mobile_and_history_bound(self):
        self.page.set_viewport_size({'width': 390, 'height': 844})
        self.page.emulate_media(reduced_motion='reduce')
        self.page.locator('#storyboard-add').focus()
        self.page.keyboard.press('Enter')
        self.assertEqual(len(self.script()['scenes']), 4)
        self.assertFalse(self.page.evaluate('document.documentElement.scrollWidth>innerWidth'))
        for _ in range(35):
            self.page.locator('#storyboard-add').click()
        count = 0
        while self.page.locator('#storyboard-undo').is_enabled():
            self.page.locator('#storyboard-undo').click()
            count += 1
            self.assertLessEqual(count, 29)
        self.assertEqual(count, 29)
        self.assertGreater(len(self.script()['scenes']), 3)


if __name__ == '__main__':
    unittest.main(verbosity=2)
