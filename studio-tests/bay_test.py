"""Real Studio handoff, editing and audio opt-in on the two Marina Bay hosts."""
import json
import os
import unittest

from browser_test import StudioTests


class StudioBayTests(StudioTests):
    def fixture_url(self):
        return self.url + '?verify=' + os.environ.get('DEPLOYED_SHA', 'local')

    def open_story(self, kind, extra=''):
        self.page.goto(self.fixture_url() + '&example=' + kind + extra)
        self.page.locator('#studio[data-ready=true][data-host=' + kind + ']').wait_for()

    def reopen(self, payload):
        self.page.locator('#project-file').set_input_files(
            {'name': 'bay.director', 'mimeType': 'application/x-dom-director', 'buffer': payload})
        self.page.get_by_role('button', name='Open project', exact=True).click()
        self.page.wait_for_function("document.querySelector('#status').textContent.startsWith('Project reopened')")

    def assert_project(self, kind, narrated):
        page = self.page
        project = self.project()
        self.assertEqual(project['id'], 'bay-' + kind + '-studio')
        self.assertEqual(page.locator('#studio').get_attribute('data-host'), kind)
        self.assertEqual(page.locator('#studio').get_attribute('data-playback'), 'paused')
        self.assertEqual(page.locator('#sound').get_attribute('aria-pressed'), 'false')
        self.assertTrue(page.locator('#scene.bay-app').evaluate(
            'root => root.inert && root.offsetWidth === 960 && root.offsetHeight === 540'))
        self.assertFalse(page.locator('#scene').evaluate("root => root.classList.contains('earth-live')"))
        self.assertTrue(page.locator('#scene .bay-viewport canvas').first.is_visible())
        self.assertEqual(page.locator('#scene').get_attribute('data-kind'), kind)
        self.assertEqual(page.locator('#scene').get_attribute('data-interactive'), 'false')
        shot = page.locator('#scene').get_attribute('data-shot')
        self.assertIn(shot, {scene['id'] for scene in project['scenes']})
        self.assertEqual(shot, page.locator('#stage').get_attribute('data-scene'))
        self.assertEqual(page.locator('#scene-list button').count(), 6)
        clips = {track['kind']: track['clips'] for track in project['tracks']}
        self.assertEqual(set(clips), {'captions', 'camera', 'cursor', 'voice'})
        self.assertEqual(len(clips['voice']), 6)
        assets = {asset['id']: asset['sample'] for asset in project['assets']}
        self.assertEqual(len(assets), 6 if narrated else 0)
        for scene, voice in zip(project['scenes'], clips['voice'], strict=True):
            self.assertTrue(scene['id'].startswith('bay.' + kind + '.'))
            self.assertEqual(scene['id'], voice['sceneId'])
            self.assertEqual(scene['durationMs'], voice['durationMs'])
            if narrated:
                self.assertEqual(assets[voice['assetId']], 'voice.' + scene['id'])
            else:
                self.assertIsNone(voice['assetId'])
            cc = [clip for clip in clips['captions'] if clip['sceneId'] == scene['id']]
            self.assertEqual(' '.join(clip['text'] for clip in cc), voice['script'])
            self.assertEqual(sum(clip['durationMs'] for clip in cc), scene['durationMs'])
        self.assertNotIn('error', page.locator('#status').get_attribute('class') or '')
        return project

    def test_default_skyline_and_guarded_bay_run_switches(self):
        page = self.page
        self.assert_project('sky', True)
        self.assertEqual(page.locator('#example-switch').get_attribute('href'), './studio.html?example=run')
        self.edit('#project-title', 'Keep this new title')
        page.locator('#example-switch').click()
        page.keyboard.press('Escape')
        self.assertEqual(page.locator('#project-title').input_value(), 'Keep this new title')
        page.locator('#example-switch').click()
        page.get_by_role('button', name='Open Bay Run example', exact=True).click()
        page.locator('#studio[data-ready=true][data-host=run]').wait_for()
        self.assert_project('run', True)
        self.assertEqual(page.locator('#example-switch').get_attribute('href'), './studio.html')
        self.assertFalse([url for url in self.requests if '.mp3' in url])

    def test_seek_and_edited_timing_drive_the_actual_shot_and_caption(self):
        page = self.page
        for kind in ['sky', 'run']:
            with self.subTest(kind=kind):
                self.open_story(kind)
                before = self.project()
                for index in [3, 1, 5, 0]:
                    scene = before['scenes'][index]
                    offset = sum(row['durationMs'] for row in before['scenes'][:index])
                    captions = next(t for t in before['tracks'] if t['kind'] == 'captions')
                    phrase = next(c for c in captions['clips'] if c['sceneId'] == scene['id'] and c['startMs'] > 0)
                    self.seek((offset + phrase['startMs'] + 50) / 1000)
                    self.assertEqual(page.locator('#scene').get_attribute('data-shot'), scene['id'])
                    self.assertEqual(page.locator('#stage').get_attribute('data-scene'), scene['id'])
                    self.assertEqual(page.locator('#caption-overlay').inner_text(), phrase['text'])
                    self.assertEqual(page.locator('#scene').get_attribute('data-interactive'), 'false')
                self.assertEqual(self.project(), before)
                # Reorder a scene without changing its ID. A stale absolute clock would show the wrong shot.
                page.locator('#scene-down').click()
                self.seek(.3)
                self.assertEqual(page.locator('#scene').get_attribute('data-shot'), before['scenes'][1]['id'])
                page.locator('#undo').click()
                self.assertEqual(self.project(), before)
        self.assertFalse([url for url in self.requests if '.mp3' in url])

    def test_bay_voice_cut_and_video_settings_follow_available_takes(self):
        page = self.page
        for kind, name in [('sky', 'Skyline'), ('run', 'Bay Run')]:
            with self.subTest(kind=kind):
                self.open_story(kind, '&voice=off')
                self.assert_project(kind, False)
                for narrated in (False, True):
                    if narrated:
                        page.locator('#voice-example').click()
                        page.get_by_role('button', name='Open Narrated ' + name + ' example', exact=True).click()
                        page.wait_for_url('**/studio.html*voice=on')
                        page.locator('#studio[data-ready=true]').wait_for()
                        self.assert_project(kind, True)
                    page.locator('#export-open').click()
                    page.locator('#video-open').click()
                    self.assertIn(name, page.locator('#video-summary').inner_text())
                    self.assertEqual(page.locator('#video-audio').is_checked(), narrated)
                    self.assertEqual('--silent' in page.locator('#video-command').input_value(), not narrated)
                    page.locator('#video-close').click()
        self.assertFalse([url for url in self.requests if '.mp3' in url])

    def test_each_bay_preview_loads_only_its_own_takes_after_sound_and_play(self):
        page = self.page
        for kind in ['sky', 'run']:
            with self.subTest(kind=kind):
                self.open_story(kind)
                before = len(self.requests)
                project = self.assert_project(kind, True)
                page.locator('#play').click()
                page.wait_for_function("Number(document.querySelector('#seek').value) > .12")
                page.locator('#stop').click()
                page.locator('#sound').click()
                page.locator('#captions').click()
                self.assertFalse([url for url in self.requests[before:] if '.mp3' in url])
                page.locator('#preview-tour').click()
                page.wait_for_function("""document.querySelector('#studio').dataset.playback === 'playing' &&
                    Number(document.querySelector('#seek').value) > .12""", timeout=20000)
                self.assertEqual({url.rsplit('/', 1)[-1] for url in self.requests[before:] if '.mp3' in url},
                                 {asset['sample'] + '.mp3' for asset in project['assets']})
                self.assertTrue(page.locator('#caption-overlay').is_hidden())
                page.locator('#stop').click()
                page.locator('#captions').click()
                self.assertTrue(page.locator('#caption-overlay').is_visible())

    def test_agent_briefs_have_one_catalog_and_reopen_in_their_own_host(self):
        page = self.page
        drafts = {}
        for kind in ['sky', 'run']:
            with self.subTest(kind=kind):
                self.open_story(kind, '&draft=agent')
                context = json.loads(page.locator('#brief-context').input_value())
                self.assertTrue(context['catalog'])
                for target in context['catalog']:
                    self.assertEqual(set(target), {'id', 'label'})
                    self.assertTrue(target['id'].startswith('bay.' + kind + '.'))
                page.locator('#brief-example').click()
                brief = json.loads(page.locator('#brief-reply').input_value())
                self.assertEqual(len(brief['scenes']), 3)
                # A custom scene ID should preserve the shot selected by its approved target.
                brief['scenes'][0]['id'] = 'my-start'
                page.locator('#brief-reply').fill(json.dumps(brief))
                page.locator('#brief-review').click()
                self.assertEqual(page.locator('#brief-scenes li').count(), 3)
                page.locator('#brief-apply').click()
                self.assertEqual(page.locator('#stage').get_attribute('data-scene'), 'my-start')
                self.assertEqual(page.locator('#scene').get_attribute('data-shot'), brief['scenes'][0]['target'])
                self.assertTrue(page.locator('[data-scene=my-start] .scene-art canvas').first.is_visible())
                self.assertEqual(page.locator('#studio').get_attribute('data-host'), kind)
                self.assertEqual(page.locator('#studio').get_attribute('data-voice'), 'none')
                self.edit('#caption-text', 'Welcome to the bay.')
                drafts[kind] = self.bundle()
                page.locator('#undo').click()
                page.locator('#undo').click()
                self.assert_project(kind, True)
        for kind, payload in drafts.items():
            self.reopen(payload)
            self.assertEqual(page.locator('#studio').get_attribute('data-host'), kind)
            self.assertEqual(page.locator('#caption-text').input_value(), 'Welcome to the bay.')
            self.assertEqual(self.bundle(), payload)
        self.assertFalse([url for url in self.requests if '.mp3' in url])

    def test_mixed_bay_targets_and_unknown_audio_never_replace_current_work(self):
        before = self.bundle()
        for message in ['separate example', 'prepared voice']:
            data = json.loads(before.splitlines()[0])
            if message == 'separate example':
                camera = next(track for track in data['project']['tracks'] if track['kind'] == 'camera')
                camera['clips'][0]['keys'][0]['target'] = 'bay.run.overview'
            else:
                data['project']['assets'][0]['sample'] = 'voice.bay.sky.unapproved'
            self.page.locator('#project-file').set_input_files(
                {'name': 'bad.director', 'mimeType': 'application/x-dom-director',
                 'buffer': (json.dumps(data) + '\n').encode()})
            self.page.wait_for_function("text => document.querySelector('#status.error')?.textContent.includes(text)", arg=message)
            self.assertEqual(self.bundle(), before)
        self.assertFalse([url for url in self.requests if '.mp3' in url])

    def test_game_controls_and_exit_can_receive_taps_without_scrolling(self):
        page = self.page
        for kind in ['sky', 'run']:
            self.open_story(kind)
            page.locator('#try-controls').click()
            for width, height in [(1440, 1000), (1024, 768), (390, 844), (320, 720)]:
                with self.subTest(kind=kind, width=width):
                    page.set_viewport_size({'width': width, 'height': height})
                    blocked = page.locator('#scene :is(button,select,input), #try-controls').evaluate_all("""buttons =>
                        buttons.filter(b => b.getClientRects().length).filter(b => {
                            const r = b.getBoundingClientRect();
                            return !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
                        }).map(b => b.dataset.control || b.id || b.textContent)""")
                    self.assertEqual(blocked, [])
            page.evaluate('window.scrollTo(0, document.documentElement.scrollHeight)')
            page.locator('#try-controls').click()
            self.assertTrue(page.locator('#try-controls').evaluate("""button => {
                const r = button.getBoundingClientRect();
                return button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
            }"""))
            self.assertTrue(page.locator('#save-project').is_visible())
            self.assertEqual(page.locator('#scene').get_attribute('data-interactive'), 'false')

    def test_mobile_try_handoff_pauses_preview_and_escape_returns_to_the_editor(self):
        page = self.page
        page.set_viewport_size({'width': 390, 'height': 844})
        page.emulate_media(reduced_motion='reduce')
        for kind in ['sky', 'run']:
            with self.subTest(kind=kind):
                self.open_story(kind)
                before = self.bundle()
                page.locator('#preview-tour').click()
                page.wait_for_function("Number(document.querySelector('#seek').value) > .1")
                page.locator('#try-controls').press('Enter')
                self.assertEqual(page.locator('#studio').get_attribute('data-playback'), 'paused')
                self.assertTrue(page.locator('#stage-overlays').is_hidden())
                self.assertTrue(page.locator('#scene.bay-live').evaluate("""root =>
                    !root.inert && root.offsetWidth <= innerWidth && root.offsetHeight >= 490 &&
                    root.offsetHeight <= 640 && document.documentElement.scrollWidth <= innerWidth"""))
                self.assertEqual(page.locator('#scene').get_attribute('data-interactive'), 'true')
                self.assertTrue(page.locator('#scene .bay-viewport').evaluate('node => node === document.activeElement'))
                page.locator('#scene [data-control=help]').press('Enter')
                page.locator('#scene dialog[open]').wait_for()
                page.keyboard.press('Escape')
                self.assertFalse(page.locator('#scene dialog').is_visible())
                self.assertTrue(page.locator('#scene.bay-live').is_visible())
                control = 'labels' if kind == 'sky' else 'view'
                button = page.locator('#scene [data-control=' + control + ']')
                state = button.get_attribute('aria-pressed')
                self.assertIn(state, ['true', 'false'])
                button.press('Enter')
                self.assertNotEqual(button.get_attribute('aria-pressed'), state)
                self.assertEqual(page.locator('#scene').get_attribute('data-shot'), '')
                page.keyboard.press('Escape')
                self.assertEqual(page.evaluate('document.activeElement.id'), 'try-controls')
                self.assertEqual(page.locator('#scene').get_attribute('data-interactive'), 'false')
                self.assertEqual(page.locator('#scene').get_attribute('data-shot'),
                                 json.loads(before.splitlines()[0])['project']['scenes'][0]['id'])
                self.assertTrue(page.locator('#scene').evaluate('node => node.inert'))
                self.assertFalse(page.locator('#stage-overlays').is_hidden())
                self.assertEqual(self.bundle(), before)


def load_tests(loader, tests, pattern):
    return unittest.TestSuite(StudioBayTests(name) for name in StudioBayTests.__dict__ if name.startswith('test_'))
