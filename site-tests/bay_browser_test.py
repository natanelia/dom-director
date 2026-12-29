"""Browser acceptance of both live games in the staged SDK site."""
import json
import os
import threading
import unittest

from playwright.sync_api import sync_playwright
from browser_test import ROOT
from preview_site import preview_server


class MarinaBayTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = preview_server(ROOT / 'site-dist')
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.p = sync_playwright().start()
        cls.engine = os.environ.get('BROWSER_ENGINE', 'chromium')
        cls.windowed = os.environ.get('BAY_TEST_WINDOW') == '1'
        cls.browser = getattr(cls.p, cls.engine).launch(headless=not cls.windowed)
        cls.url = f'http://127.0.0.1:{cls.server.server_port}/'

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.p.stop()
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def setUp(self):
        self.page = self.browser.new_page(viewport={'width': 1440, 'height': 960}, has_touch=True)
        self.page.set_default_timeout(12000)
        self.errors, self.requests = [], []
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))
        self.page.on('request', lambda request: self.requests.append(request.url))

    def tearDown(self):
        self.page.close()
        self.assertEqual(self.errors, [])
        self.assertFalse([url for url in self.requests if not url.startswith(self.url)])

    def visit(self, kind):
        self.page.goto(self.url + ('' if kind == 'sky' else '?example=run'))
        self.page.wait_for_function("document.querySelector('#stage')?.dataset.runtime === 'sdk'")
        self.assertEqual(self.page.locator('#scene').get_attribute('data-kind'), kind)
        self.assertNotEqual(self.status(), 'error')
        self.assertTrue(self.page.locator('#hero-play').is_visible())

    def status(self):
        return self.page.locator('#stage').get_attribute('data-status')

    def seek(self, seconds):
        self.page.locator('#seek').evaluate("""(slider, s) => {
            slider.value = s;
            slider.dispatchEvent(new Event('input', {bubbles:true}));
        }""", seconds)

    def position(self):
        return float(self.page.locator('#seek').input_value())

    def resize_phone(self, width, height):
        self.page.set_viewport_size({'width': width, 'height': height})
        # After rotation WebKit can return before the page applies the new
        # viewport. Synchronize on the viewport, never on the expected layout.
        self.page.wait_for_function("""([w, h]) => innerWidth === w && innerHeight === h &&
            matchMedia('(orientation: landscape)').matches === (w > h)""", arg=[width, height])

    def control(self, name):
        return self.page.locator('#scene [data-control="'+name+'"]')

    def test_real_webgl_postprocessing_shadow_cache_and_partial_setup_cleanup(self):
        # Serve a document without an active game to probe WebGL in isolation.
        self.page.goto(self.url + 'LICENSE.txt')
        result = self.page.evaluate((ROOT / 'site-tests/bay_gpu.js').read_text())
        if not result['available']:
            if self.windowed:
                self.fail('The windowed graphics check requires WebGL 2.')
            self.skipTest('The launched browser does not expose WebGL 2.')
        self.assertEqual(result['faults'], 16)
        self.assertEqual(result['shadowPasses'], 4)
        self.assertTrue(result['deterministic'])
        self.assertTrue(result['fallback'])
        self.assertEqual(result['remaining'], 0)

    def test_cover_does_not_capture_scroll_or_escape_and_exit_restores_focus(self):
        page = self.page
        self.visit('sky')
        page.keyboard.press('Escape')
        self.assertTrue(page.locator('.bay-viewport').evaluate('v=>v.inert'))
        self.assertTrue(page.locator('#hero-play').is_visible())
        page.locator('#try-action').press('Enter')
        self.assertFalse(page.locator('.bay-viewport').evaluate('v=>v.inert'))
        page.locator('#exit-tour').press('Enter')
        self.assertEqual(page.evaluate('document.activeElement.id'), 'hero-play')
        self.assertTrue(page.locator('.bay-viewport').evaluate('v=>v.inert'))

    def test_both_openings_are_real_and_no_audio_or_external_requests_are_made(self):
        page = self.page
        for kind in ['sky','run']:
            self.visit(kind)
            self.assertTrue(page.locator('.bay-viewport canvas').is_visible())
            self.assertEqual(page.locator('.shot-preview canvas').count(), 2)
            self.assertTrue(page.locator('#'+kind+'-link').get_attribute('aria-current'))
            self.assertEqual(page.locator('#sound').get_attribute('aria-pressed'), 'false')
            self.assertEqual(len(json.loads(page.locator('#script-json').text_content())['scenes']), 6)
            self.assertEqual(page.locator('#transcript button').count(), 6)
            page.locator('#hero-play').click()
            page.wait_for_function("+document.querySelector('#seek').value > .35")
            page.locator('#play').click()
            pos = self.position()
            page.wait_for_timeout(280)
            self.assertAlmostEqual(self.position(), pos, delta=.03)
            page.locator('#transcript-toggle').click()
            page.locator('#transcript button').nth(4).click()
            self.assertEqual(self.position(), 28)
            page.locator('#exit-tour').click()
            self.assertTrue(page.locator('#hero-play').is_visible())
            self.assertEqual(self.position(), 0)
        self.assertFalse([url for url in self.requests if '.mp3' in url])

    def test_unavailable_bay_voice_falls_back_to_silent_timed_captions(self):
        page = self.page
        page.route('**/assets/voice.bay.*.mp3', lambda route: route.abort())
        self.visit('sky')
        page.locator('#chapter-audio').press('Enter')
        page.wait_for_function("""document.querySelector('#player-state').textContent.includes('Voice unavailable') &&
            Number(document.querySelector('#seek').value) > .4""")
        self.assertTrue(page.locator('#caption').is_visible())
        self.assertEqual(page.evaluate('document.activeElement.id'), 'play')
        page.keyboard.press('Enter')
        self.assertEqual(self.status(), 'paused')
        self.seek(4)
        self.assertIn('Three towers', page.locator('#caption-text').inner_text())
        page.locator('#transcript-toggle').press('Enter')
        self.assertIn('SkyPark', page.locator('#transcript').inner_text())

    def test_short_phones_keep_control_targets_exit_and_subtitles_in_view(self):
        page = self.page
        for kind in ['sky', 'run']:
            self.visit(kind)
            for width, height in [(568,320), (844,390), (320,568), (390,844)]:
                with self.subTest(kind=kind, width=width):
                    self.resize_phone(width, height)
                    # Check the entire target in the first frame after resize,
                    # before a click has a chance to scroll it into view.
                    box = page.locator('#hero-play').evaluate("""button => new Promise(resolve =>
                        requestAnimationFrame(() => resolve(button.getBoundingClientRect().toJSON())))""")
                    self.assertGreaterEqual(box['height'], 35)
                    self.assertGreaterEqual(box['top'], 0)
                    self.assertGreaterEqual(box['left'], 0)
                    self.assertLessEqual(box['right'], width)
                    self.assertLessEqual(box['bottom'], height)
                    page.locator('#hero-play').click()
                    # The first close-up intentionally crops other panels.
                    # Check every control during the wide reveal and on pause.
                    self.seek(4)
                    page.locator('#play').click()
                    page.wait_for_function("+document.querySelector('#seek').value>4.15")
                    targets = '#scene :is(button,input,select), #exit-tour, #play, #captions, #sound'
                    def obscured():
                        return page.locator(targets).evaluate_all("""buttons => buttons.filter(b => {
                            const r=b.getBoundingClientRect();
                            return r.width && (r.y<-.5 || r.x<-.5 || r.right>innerWidth+.5 || r.bottom>innerHeight+.5 ||
                              !b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)));
                        }).map(b=>b.id||b.dataset.control)""")
                    self.assertEqual(obscured(), [])
                    before = page.locator('#play').bounding_box()
                    page.locator('#play').click()
                    self.assertEqual(obscured(), [])
                    self.assertAlmostEqual(before['y'], page.locator('#play').bounding_box()['y'], delta=1)
                    self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'))
                    self.assertTrue(page.locator('#caption').is_visible())
                    if kind == 'sky':
                        # Native controls reserve different space for the arrow
                        # in each engine. Compare to that engine's widest option.
                        intrinsic, available, gap = self.control('museum').evaluate("""picker => {
                            const width = picker.getBoundingClientRect().width;
                            const right = picker.parentElement.getBoundingClientRect().right;
                            const left = document.querySelector('.bay-tools').getBoundingClientRect().left;
                            const original = picker.style.cssText;
                            try {
                                picker.style.maxWidth = 'none';
                                picker.style.width = 'max-content';
                                return [picker.getBoundingClientRect().width, width, left - right];
                            } finally { picker.style.cssText = original; }
                        }""")
                        self.assertLessEqual(intrinsic, available + .5)
                        self.assertGreater(gap, 0)
                    page.locator('#exit-tour').press('Enter')
                    page.locator('#hero-play').wait_for()

    def test_watch_zoom_frames_every_control_and_releases_at_the_second_phrase(self):
        page = self.page
        stage = page.locator('#stage')
        scale = '() => new DOMMatrix(getComputedStyle(document.querySelector("#scene")).transform).a'
        for kind in ['sky', 'run']:
            self.visit(kind)
            scenes = json.loads(page.locator('#script-json').text_content())['scenes']
            page.locator('#hero-play').click()
            for width, height in [(1280, 940), (320, 568), (844, 390)]:
                self.resize_phone(width, height)
                for i, scene in enumerate(scenes):
                    with self.subTest(scene=scene['id'], width=width):
                        self.seek(i * 7 + 1.6)
                        self.assertEqual(self.status(), 'paused')
                        factor = page.evaluate(scale)
                        if width == 1280:
                            self.assertGreaterEqual(factor, 1.39)
                        else:
                            self.assertTrue(1.1 < factor < 1.25, factor)
                        target = scene['id'].split('.')[-1]
                        self.assertTrue(self.control(target).evaluate("""el => {
                            const r = el.getBoundingClientRect();
                            const stage = document.querySelector('#stage').getBoundingClientRect();
                            const outline = document.querySelector('[data-kind=highlight]').getBoundingClientRect();
                            return r.left >= stage.left && r.top >= stage.top &&
                              r.right <= stage.right && r.bottom <= stage.bottom &&
                              ['left','right','top','bottom'].every(k => Math.abs(r[k]-outline[k]) < 1);
                        }"""))
                        phrase = scene['narration']['cues'][1]
                        self.seek(i * 7 + phrase['startMs'] / 1000)
                        self.assertEqual(page.evaluate(scale), 1)
                        self.assertEqual(page.locator('#caption-text').inner_text(), phrase['text'])
            self.seek(1.6)
            page.emulate_media(reduced_motion='reduce')
            page.wait_for_function("document.querySelector('#stage').dataset.reducedMotion==='true'")
            self.assertEqual(page.evaluate(scale), 1)
            page.emulate_media(reduced_motion='no-preference')
            page.wait_for_function("document.querySelector('#stage').dataset.reducedMotion==='false'")
            self.assertGreater(page.evaluate(scale), 1.1)
            page.locator('#takeover').press('Enter')
            self.assertEqual(stage.get_attribute('data-manual'), 'true')
            self.assertEqual(page.evaluate(scale), 1)
            page.locator('#exit-tour').click()

    def test_skyline_seek_is_repeatable_and_manual_handoff_freezes_the_film(self):
        page = self.page
        self.visit('sky')
        page.locator('#hero-play').click()
        self.seek(26.5)
        self.assertEqual(self.control('labels').get_attribute('aria-pressed'), 'true')
        self.assertTrue(page.locator('.bay-names').get_by_text('Helix Bridge', exact=True).is_visible())
        self.seek(34)
        self.assertGreater(float(self.control('night').input_value()), 20)
        canvas = page.locator('.bay-viewport canvas')
        night = canvas.screenshot()
        self.seek(9)
        self.assertNotEqual(night, canvas.screenshot())
        self.seek(34)
        self.assertEqual(night, canvas.screenshot())
        page.locator('#play').click()
        page.wait_for_function("+document.querySelector('#seek').value > 34.15")
        page.locator('.bay-viewport').press('ArrowRight')
        self.assertEqual(self.status(), 'paused')
        self.assertEqual(page.locator('#stage').get_attribute('data-manual'), 'true')
        self.assertEqual(page.locator('#scene').get_attribute('data-shot'), '')
        pos = self.position()
        page.wait_for_timeout(300)
        self.assertAlmostEqual(self.position(), pos, delta=.03)
        self.control('museum').press('a')
        self.assertEqual(self.control('museum').input_value(), 'museum')
        page.locator('#play').click()
        page.wait_for_function("s=>+document.querySelector('#seek').value>s+.15", arg=pos)

    def test_transport_takeover_releases_the_shot_before_motion_preferences_change(self):
        page = self.page
        for kind, time in [('sky', 30.1), ('run', 16.7)]:
            with self.subTest(kind=kind):
                self.visit(kind)
                page.locator('#hero-play').click()
                self.seek(time)
                page.locator('#takeover').press('Enter')
                self.assertEqual(page.locator('#stage').get_attribute('data-manual'), 'true')
                self.assertEqual(page.locator('#scene').get_attribute('data-shot'), '')
                field = self.control('night') if kind == 'sky' else page.locator('[data-display=clock]')
                value = lambda: field.evaluate('node => node.value ?? node.textContent')
                before = value()
                page.locator('#motion-toggle').press('Enter')
                self.assertEqual(page.locator('#stage').get_attribute('data-reduced-motion'), 'true')
                self.assertEqual(value(), before)
                self.assertAlmostEqual(self.position(), time, delta=.02)
                page.locator('#play').press('Enter')
                page.wait_for_function("document.querySelector('#scene').dataset.shot !== ''")
                self.assertEqual(page.locator('#stage').get_attribute('data-manual'), 'false')

    def test_taking_over_at_the_finish_clears_the_demonstrated_lap_immediately(self):
        page = self.page
        self.visit('run')
        page.locator('#hero-play').press('Enter')
        self.seek(42)
        lap = page.locator('[data-display=lap]')
        notice = page.locator('[data-display=notice]')
        self.assertEqual(lap.text_content(), 'Lap 2')
        self.assertIn('Lap complete', notice.text_content())
        page.locator('#takeover').press('Enter')
        self.assertEqual(page.locator('#stage').get_attribute('data-manual'), 'true')
        self.assertEqual(lap.text_content(), 'Lap 1')
        self.assertEqual(notice.text_content(), '')
        self.assertTrue(notice.is_hidden())
        self.assertEqual(self.position(), 42)

    def test_try_observes_real_actions_and_keeps_its_separate_fixture(self):
        page = self.page
        self.visit('sky')
        page.locator('#practice-start').click()
        page.wait_for_function("document.querySelector('#stage').dataset.state === 'waiting'")
        self.control('right').evaluate('button=>button.click()')
        self.assertIn('0 / 6', page.locator('#earth-progress').inner_text())
        self.seek(36)
        self.assertAlmostEqual(self.position(), 1.8, delta=.02)
        page.locator('.bay-viewport').press('ArrowRight')
        page.wait_for_function("document.querySelector('#earth-progress').textContent.startsWith('1 / 6')")
        self.control('zoom').click()
        # Native typeahead supplies trusted input. Synthetic selection must
        # never count as evidence that a viewer completed a real practice step.
        self.control('museum').press('a')
        self.assertIn('3 / 6', page.locator('#earth-progress').inner_text())
        self.control('labels').click()
        self.control('night').press('End')
        self.control('home').click()
        self.assertIn('6 / 6', page.locator('#earth-progress').inner_text())
        self.control('labels').click()
        page.locator('button[data-mode=watch]').click()
        page.wait_for_function("document.querySelector('#stage').dataset.mode === 'watch'")
        self.assertEqual(self.control('labels').get_attribute('aria-pressed'), 'false')
        page.locator('button[data-mode=try]').click()
        page.wait_for_function("document.querySelector('#stage').dataset.mode === 'try'")
        self.assertEqual(self.control('labels').get_attribute('aria-pressed'), 'true')
        page.locator('#earth-reset').click()
        page.wait_for_function("document.querySelector('#earth-progress').textContent.startsWith('0 / 6')")
        self.assertEqual(self.control('labels').get_attribute('aria-pressed'), 'false')
        page.locator('#exit-tour').click()
        page.locator('#hero-play').click()
        page.wait_for_function("document.querySelector('#stage').dataset.mode==='watch' && +document.querySelector('#seek').value>.2")

    def test_steering_practice_requires_directional_input_even_after_crossing_a_gate(self):
        page = self.page
        self.visit('run')
        page.locator('#practice-start').click()
        page.wait_for_function("document.querySelector('#stage').dataset.state === 'waiting'")
        progress = page.locator('#earth-progress')
        self.control('cruise').click()
        page.wait_for_function("document.querySelector('[data-display=gate]').textContent === 'Gate 2/9'")
        self.control('cruise').click()
        self.assertIn('1 / 6', progress.inner_text())
        view = page.locator('.bay-viewport')
        box = view.bounding_box()
        x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x, y + 30)
        self.assertIn('1 / 6', progress.inner_text())
        page.mouse.move(x + 30, y + 30)
        page.mouse.up()
        self.assertIn('2 / 6', progress.inner_text())

    def test_guide_pauses_at_boundary_even_after_success_and_waits_for_next(self):
        page = self.page
        self.visit('run')
        page.locator('#guide-start').click()
        page.wait_for_function("document.querySelector('#stage').dataset.state==='waiting'")
        self.control('throttle').click()
        page.wait_for_function("!document.querySelector('#next-step').hidden")
        self.assertEqual(self.position(), 7)
        page.locator('#next-step').click()
        page.wait_for_function("document.querySelector('#stage').dataset.scene==='bay.run.steer'")
        page.locator('#exit-tour').click()
        page.locator('#hero-play').wait_for()

    def test_boat_can_drive_boost_switch_camera_and_pause_on_blur(self):
        page = self.page
        self.visit('run')
        page.locator('#try-action').click()
        view = page.locator('.bay-viewport')
        view.press('g')
        view.press('c')
        self.assertEqual(self.control('view').get_attribute('aria-pressed'), 'true')
        self.assertEqual(self.control('assist').get_attribute('aria-pressed'), 'true')
        page.keyboard.down('w')
        page.keyboard.down('Shift')
        page.wait_for_function("parseFloat(document.querySelector('[data-display=power]').style.width) < 86")
        page.keyboard.up('Shift')
        page.wait_for_function("Number(document.querySelector('[data-display=speed]').textContent)>35")
        page.keyboard.up('w')
        self.control('cruise').click()
        page.wait_for_function("document.querySelector('[data-display=gate]').textContent==='Gate 2/9'")
        page.evaluate("window.dispatchEvent(new Event('blur'))")
        self.assertEqual(self.control('cruise').get_attribute('aria-pressed'), 'false')
        clock = page.locator('[data-display=clock]').inner_text()
        page.wait_for_timeout(280)
        self.assertEqual(clock, page.locator('[data-display=clock]').inner_text())
        self.control('home').click()
        self.assertEqual(page.locator('[data-display=speed]').inner_text(), '0')
        self.assertEqual(page.locator('[data-display=gate]').inner_text(), 'Gate 1/9')

    def test_holding_game_buttons_does_not_select_labels(self):
        page = self.page
        self.resize_phone(390, 844)
        # Playwright's touchscreen API only taps. Chromium also exposes
        # sustained touch input. Check the actual selection style in every
        # engine, including WebKit where the prefixed property matters.
        touch = page.context.new_cdp_session(page) if self.engine == 'chromium' else None
        for kind, name in [('sky', 'right'), ('run', 'throttle')]:
            with self.subTest(kind=kind):
                self.visit(kind)
                page.locator('#try-action').tap()
                buttons = page.locator('#scene button, #scene button *')
                selectable = buttons.evaluate_all("""nodes => nodes.filter(node => {
                    const style = getComputedStyle(node);
                    return (style.userSelect || style.webkitUserSelect) !== 'none';
                }).map(node => node.closest('button').ariaLabel)""")
                self.assertEqual(selectable, [])
                box = self.control(name).bounding_box()
                x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
                if touch:
                    touch.send('Input.dispatchTouchEvent', {
                        'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
                else:
                    page.mouse.move(x, y)
                    page.mouse.down()
                try:
                    page.wait_for_timeout(900)
                    self.assertTrue(page.evaluate('getSelection().isCollapsed'))
                    if kind == 'run':
                        self.assertGreater(int(page.locator('[data-display=speed]').inner_text()), 10)
                finally:
                    if touch:
                        touch.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
                    else:
                        page.mouse.up()
                self.control('help').tap()
                help_text = page.locator('.bay-help[open]')
                self.assertEqual(help_text.evaluate("""dialog => {
                    const style = getComputedStyle(dialog);
                    return style.userSelect || style.webkitUserSelect;
                }"""), 'text')

    def test_mobile_reduced_motion_real_touch_and_exit(self):
        page = self.page
        page.emulate_media(reduced_motion='reduce')
        for name, control in [('sky','labels'),('run','assist')]:
            self.visit(name)
            for width in [390,320,768]:
                self.resize_phone(width, 844)
                self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'))
                page.locator('#try-action').tap()
                self.control(control).tap()
                self.assertEqual(self.control(control).get_attribute('aria-pressed'), 'true')
                self.assertEqual(page.locator('#stage').get_attribute('data-reduced-motion'), 'true')
                self.control('help').tap()
                page.locator('.bay-help[open]').wait_for()
                page.locator('.bay-help button').tap()
                page.locator('#exit-tour').tap()
                page.locator('#try-action').wait_for()
                self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'))

    def test_voice_looks_ahead_one_chapter_only_during_playback(self):
        page = self.page
        # Observe native media elements. Browsers can ignore preload hints,
        # so a network request count alone cannot prove which take is queued.
        page.add_init_script("""window.takes = [];
          window.Audio = new Proxy(Audio, {construct(target, args) {
            const audio = Reflect.construct(target, args);
            takes.push(audio);
            return audio;
          }});""")
        self.visit('run')
        sources = """() => takes.filter(a => a.hasAttribute('src')).map(a =>
            [new URL(a.src).pathname.split('/').pop(), a.paused])"""
        self.assertEqual(page.evaluate(sources), [])
        page.locator('#chapter-audio').click()
        page.wait_for_function("+document.querySelector('#seek').value > .75")
        current = 'voice.bay.run.throttle.mp3'
        upcoming = 'voice.bay.run.steer.mp3'
        self.assertEqual(page.evaluate(sources), [[current, False], [upcoming, True]])
        page.locator('#play').click()
        self.assertEqual(page.evaluate(sources), [[current, True]])
        page.locator('#play').click()
        page.wait_for_function("takes.some(a => a.src.endsWith('steer.mp3'))")
        page.locator('#sound').click()
        self.assertEqual(page.evaluate(sources), [[current, True]])
        page.locator('#exit-tour').click()
        self.assertEqual(page.evaluate(sources), [])

    def test_seek_into_unloaded_chapters_keeps_the_media_clock(self):
        page = self.page
        self.visit('sky')
        page.locator('#chapter-audio').click()
        page.wait_for_function("+document.querySelector('#seek').value > .25")
        for target, scene in [(12.25, 'bay.sky.zoom'), (15.5, 'bay.sky.museum')]:
            with self.subTest(target=target):
                self.seek(target)
                page.locator('#play').click()
                # Check the first progressing frame, before another protocol
                # round trip can cross the end of this short chapter.
                sample = page.wait_for_function("""t => {
                  if (+document.querySelector('#seek').value <= t + .4) return false;
                  const {scene, clock, narrationError} = document.querySelector('#stage').dataset;
                  return [scene, clock, document.querySelector('#player-state').innerText, narrationError];
                }""", arg=target).json_value()
                self.assertEqual(sample, [scene, 'audio', 'Playing with narration', ''])

    def test_optional_voice_and_caption_clocks_survive_chapter_change_and_takeover(self):
        page = self.page
        self.visit('run')
        page.locator('#chapter-audio').click()
        page.wait_for_function("document.querySelector('#stage').dataset.clock === 'audio' && +document.querySelector('#seek').value>.25")
        page.locator('#captions').click()
        self.assertTrue(page.locator('#caption').is_hidden())
        page.wait_for_function("document.querySelector('#stage').dataset.clock === 'audio' && +document.querySelector('#seek').value>7.25", timeout=16000)
        self.control('view').click()
        self.assertEqual(self.status(), 'paused')
        pos = self.position()
        page.wait_for_timeout(300)
        self.assertAlmostEqual(self.position(), pos, delta=.03)
        self.assertEqual(page.locator('#sound').get_attribute('aria-pressed'), 'true')
        page.locator('#captions').click()
        self.assertTrue(page.locator('#caption').is_visible())
        self.assertTrue(any('voice.bay.run.steer.mp3' in url for url in self.requests))


if __name__ == '__main__':
    unittest.main(verbosity=2)
