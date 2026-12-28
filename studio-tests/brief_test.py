"""Review compact, local agent replies against the active Studio host."""
import json
from pathlib import Path
import unittest

from browser_test import StudioTests


class StudioBriefTests(StudioTests):
    def example_review(self):
        self.page.locator('#agent-draft').click()
        self.page.locator('#brief-example').click()
        self.page.locator('#brief-review').click()
        self.page.locator('#brief-result').wait_for()

    def test_context_is_public_metadata_and_clipboard_work_cannot_outlive_input(self):
        page = self.page
        self.edit('#project-title', 'Secret project title')
        self.edit('#caption-text', 'Private presentation copy.')
        page.evaluate("""() => {
          document.querySelector('#metrics').dataset.secret = 'Hidden account value';
          Object.defineProperty(navigator, 'clipboard', {value: {writeText(text) {
            window.copied = text;
            return new Promise((resolve, reject) => {window.finishCopy = reject;});
          }}});
        }""")
        before = len(self.requests)
        page.locator('#agent-draft').click()
        page.locator('#brief-goal').fill('Find the last stop.')
        page.locator('#brief-copy').click()
        text = page.evaluate('window.copied')
        self.assertEqual(text, page.locator('#brief-context').input_value())
        self.assertLess(len(text.encode()), 1600)
        context = json.loads(text)
        self.assertEqual(context['goal'], 'Find the last stop.')
        self.assertEqual(set(context), {'goal', 'catalog', 'instructions', 'example'})
        self.assertEqual([item['id'] for item in context['catalog']],
                         ['orbit.overview', 'orbit.metrics', 'orbit.map', 'orbit.review', 'orbit.action'])
        self.assertTrue(all(set(item) == {'id', 'label'} for item in context['catalog']))
        for excluded in ['Secret project title', 'Private presentation copy.', 'Hidden account value', 'earth.']:
            self.assertNotIn(excluded, text)
        page.locator('#brief-goal').fill('Compare two routes.')
        page.evaluate('window.finishCopy()')
        self.assertFalse(page.locator('#brief-inspect').evaluate('node => node.open'))
        self.assertEqual(page.locator('#brief-copy-status').inner_text(), '')
        page.locator('#brief-copy').click()
        page.evaluate('window.finishCopy()')
        page.locator('#brief-context').wait_for()
        self.assertTrue(page.locator('#brief-context').evaluate(
            'node => node.readOnly && node.selectionStart === 0 && node.selectionEnd === node.value.length'))
        page.locator('#brief-copy').click()
        page.keyboard.press('Escape')
        page.locator('#agent-draft').click()
        page.evaluate('window.finishCopy()')
        self.assertFalse(page.locator('#brief-inspect').evaluate('node => node.open'))
        self.assertEqual(self.requests[before:], [])

    def test_invalid_replies_stale_reviews_and_cancel_preserve_the_project(self):
        page = self.page
        before = self.project()
        self.example_review()
        original = page.locator('#brief-reply').input_value()
        page.locator('#brief-edit').click()
        self.assertEqual(page.evaluate('document.activeElement.id'), 'brief-reply')
        page.locator('#brief-goal').fill('Revise the goal.')
        self.assertTrue(page.locator('#brief-apply').is_hidden())
        page.locator('#brief-review').click()
        page.locator('#brief-edit').click()
        page.locator('#brief-reply').fill(original.replace('orbit.map', 'earth.globe'))
        self.assertTrue(page.locator('#brief-tour').is_hidden())
        self.assertTrue(page.locator('#brief-apply').is_hidden())
        page.locator('#brief-review').click()
        self.assertIn('/scenes/1/target', page.locator('#brief-error').inner_text())
        page.locator('#brief-reply').fill('{"version":1,"version":1}')
        page.locator('#brief-review').click()
        self.assertIn('duplicate', page.locator('#brief-error').inner_text())
        page.locator('#brief-reply').fill(original)
        page.locator('#brief-review').click()
        # Simulate a change that does not fire an input event.
        page.locator('#brief-reply').evaluate("field => field.value += ' '")
        page.locator('#brief-apply').click()
        self.assertIn('input changed', page.locator('#brief-error').inner_text())
        page.keyboard.press('Escape')
        self.assertEqual(self.project(), before)
        self.example_review()
        page.locator('#project-title').evaluate("""field => {
          field.value = 'Newer edit';
          field.dispatchEvent(new Event('change'));
        }""")
        page.locator('#brief-tour').click()
        self.assertIn('project changed', page.locator('#brief-error').inner_text())
        self.assertTrue(page.locator('#brief-apply').is_hidden())
        page.get_by_role('button', name='Cancel', exact=True).click()
        self.assertEqual(self.project(), {**before, 'title': 'Newer edit'})

    def test_pending_fields_and_locked_tracks_survive_draft_attempts(self):
        page = self.page
        self.edit('#caption-size', '999')
        page.locator('#agent-draft').click()
        self.assertFalse(page.locator('#dialog').is_visible())
        self.assertEqual(page.locator('#caption-size').input_value(), '999')
        page.locator('#caption-size').press('Escape')
        page.get_by_role('button', name='Lock Camera', exact=True).click()
        before = self.project()
        self.example_review()
        page.locator('#brief-apply').click()
        self.assertIn('Unlock', page.locator('#brief-error').inner_text())
        page.keyboard.press('Escape')
        self.assertEqual(self.project(), before)

    def test_reviewed_tour_and_project_are_exact_and_edits_can_be_saved(self):
        page = self.page
        page.goto(self.fixture_url() + '&draft=agent')
        page.locator('#brief-example').click()
        reply = json.loads(page.locator('#brief-reply').input_value())
        reply['scenes'][0].update(id='camera', durationMs=4751, line='Inspect <strong>this</strong> route.')
        page.locator('#brief-reply').fill(json.dumps(reply))
        page.locator('#brief-review').click()
        expected = page.evaluate("""async () => {
          const {compileBrief} = await import('./studio-sdk/brief.js');
          const context = JSON.parse(document.querySelector('#brief-context').value);
          return compileBrief(document.querySelector('#brief-reply').value, context.catalog).value;
        }""")
        self.assertEqual(page.locator('#brief-scenes li').count(), 3)
        self.assertIn('4.751s', page.locator('#brief-scenes').inner_text())
        self.assertIn('Camera → orbit.review', page.locator('#brief-scenes').inner_text())
        self.assertIn('Click ring → orbit.action', page.locator('#brief-scenes').inner_text())
        self.assertEqual(page.locator('#brief-scenes p strong').count(), 0)
        with page.expect_download() as download:
            page.locator('#brief-tour').click()
        self.assertEqual(json.loads(Path(download.value.path()).read_text()), expected['tour'])
        self.assertTrue(page.locator('#dialog').is_visible())
        self.assertEqual(page.locator('#project-title').input_value(), 'A living product story')
        page.locator('#brief-apply').click()
        self.assertEqual(self.project(), expected['project'])
        self.assertEqual(page.locator('#studio').get_attribute('data-playback'), 'paused')
        self.assertEqual(float(page.locator('#seek').input_value()), 0)
        self.assertEqual(page.locator('#caption-text').input_value(), reply['scenes'][0]['line'])
        self.edit('#caption-text', 'Start at the route summary.')
        page.locator('#preview-tour').click()
        page.wait_for_function("Number(document.querySelector('#seek').value) > .1")
        page.locator('#stop').click()
        self.assertEqual(page.locator('#caption-overlay').inner_text(), 'Start at the route summary.')
        page.locator('#export-open').click()
        with page.expect_download() as download:
            page.get_by_role('button', name='VTT', exact=True).click()
        self.assertIn('Start at the route summary.', Path(download.value.path()).read_text())
        bundle = self.bundle()
        page.locator('#undo').click()
        self.assertEqual(self.project(), expected['project'])
        page.locator('#project-file').set_input_files(
            {'name': 'agent.director', 'mimeType': 'application/octet-stream', 'buffer': bundle})
        page.get_by_role('button', name='Open project', exact=True).click()
        page.wait_for_function("document.querySelector('#status').textContent.startsWith('Project reopened')")
        self.assertEqual(self.project(), json.loads(bundle.splitlines()[0])['project'])
        self.assertEqual(page.locator('#caption-text').input_value(), 'Start at the route summary.')
        self.assertFalse([url for url in self.requests if '.mp3' in url])

    def test_one_undo_restores_local_take_and_selection_resets_on_apply(self):
        page = self.page
        self.import_voice(2)
        page.get_by_role('button', name='Keep scene timing', exact=True).click()
        before = self.bundle()
        page.locator('#scene-list [data-scene="story"]').click()
        page.locator('#clip-list').click()
        page.locator('#selection-scene').click()
        page.locator('#selection-apply').click()
        self.example_review()
        page.locator('#brief-apply').click()
        self.assertEqual(float(page.locator('#seek').input_value()), 0)
        self.assertEqual(page.locator('#stage').get_attribute('data-scene'), 'count')
        self.assertTrue(page.locator('#caption-text').is_visible())
        self.assertEqual(page.locator('#lanes [data-clip][aria-pressed=true]').count(), 1)
        page.locator('#undo').click()
        self.assertEqual(self.bundle(), before)
        page.locator('#redo').click()
        self.import_voice(1)
        page.get_by_role('button', name='Keep scene timing', exact=True).click()
        self.assertEqual(len(self.project()['assets']), 1)
        page.locator('#undo').click()
        page.locator('#undo').click()
        self.assertEqual(self.bundle(), before)

    def test_earth_deep_link_keyboard_mobile_review_and_exit(self):
        page = self.page
        page.set_viewport_size({'width': 320, 'height': 740})
        page.emulate_media(reduced_motion='reduce')
        page.goto(self.url + '?example=earth&draft=agent')
        page.locator('#brief-goal').wait_for()
        self.assertEqual(page.evaluate('document.activeElement.id'), 'brief-goal')
        context = json.loads(page.locator('#brief-context').input_value())
        self.assertTrue(all(item['id'].startswith('earth.') for item in context['catalog']))
        page.locator('#brief-example').press('Enter')
        page.locator('#brief-review').press('Enter')
        self.assertEqual(page.locator('#brief-scenes li').count(), 3)
        self.assertTrue(page.locator('#dialog').evaluate("""d =>
          d.scrollWidth <= d.clientWidth && d.getBoundingClientRect().right <= innerWidth &&
          [...d.querySelectorAll('#dialog-actions button:not([hidden])')].every(b =>
            b.getBoundingClientRect().bottom <= innerHeight)"""))
        page.keyboard.press('Escape')
        self.assertEqual(page.evaluate('document.activeElement.id'), 'agent-draft')
        self.assertEqual(page.locator('#scene-list li').count(), 8)
        page.locator('#agent-draft').press('Enter')
        page.locator('#brief-example').press('Enter')
        page.locator('#brief-review').press('Enter')
        page.locator('#brief-apply').press('Enter')
        self.assertEqual(page.locator('#scene-list li').count(), 3)
        self.assertEqual(page.locator('#studio').get_attribute('data-host'), 'earth')
        self.assertEqual(page.locator('#motion').get_attribute('aria-pressed'), 'true')
        self.assertFalse([url for url in self.requests if '.mp3' in url])

    def test_narrated_earth_requires_explicit_switch_sound_and_play(self):
        page = self.page
        page.goto(self.url + '?example=earth')
        self.edit('#project-title', 'Unsaved story')
        self.assertEqual(self.project()['assets'], [])
        page.locator('#voice-example').click()
        page.keyboard.press('Escape')
        self.assertEqual(page.locator('#project-title').input_value(), 'Unsaved story')
        page.locator('#voice-example').click()
        page.get_by_role('button', name='Open Narrated Earth example', exact=True).click()
        page.wait_for_url('**/studio.html?example=earth&voice=on')
        page.locator('#studio[data-ready=true]').wait_for()
        self.assertEqual(page.locator('#sound').get_attribute('aria-pressed'), 'false')
        project = self.project()
        samples = {'voice.' + scene['id'] for scene in project['scenes']}
        self.assertEqual({asset['sample'] for asset in project['assets']}, samples)
        self.assertEqual(len(project['tracks'][3]['clips']), 16)
        page.locator('#play').click()
        page.wait_for_function("Number(document.querySelector('#seek').value) > .1")
        page.locator('#stop').click()
        page.locator('#sound').click()
        page.locator('#captions').click()
        self.assertFalse([url for url in self.requests if '.mp3' in url])
        page.locator('#play').click()
        page.wait_for_function("document.querySelector('#studio').dataset.playback === 'playing'", timeout=20000)
        self.assertEqual({url.rsplit('/', 1)[-1] for url in self.requests if '.mp3' in url},
                         {sample + '.mp3' for sample in samples})
        self.assertTrue(page.locator('#caption-overlay').is_hidden())
        page.locator('#stop').click()
        page.locator('#captions').click()
        self.assertTrue(page.locator('#caption-overlay').is_visible())


def load_tests(loader, tests, pattern):
    return unittest.TestSuite(StudioBriefTests(name) for name in StudioBriefTests.__dict__ if name.startswith('test_'))
