"""Runnable guide example: real form input, host condition, and user handoff."""
from harness import BrowserFixture


class GuidedTaskExampleTests(BrowserFixture):
    def install_pagehide_listener_counter(self):
        self.page.goto('about:blank')
        self.page.add_init_script("""(() => {
            const listeners = new Set();
            const add = window.addEventListener.bind(window);
            const remove = window.removeEventListener.bind(window);
            window.addEventListener = (type, listener, options) => {
                if (type === 'pagehide') listeners.add(listener);
                return add(type, listener, options);
            };
            window.removeEventListener = (type, listener, options) => {
                if (type === 'pagehide') listeners.delete(listener);
                return remove(type, listener, options);
            };
            Object.defineProperty(window, '__pagehideListenerCount', {
                get: () => listeners.size
            });
        })()""")

    def setUp(self):
        super().setUp()
        self.page.goto(f'http://127.0.0.1:{self.server.server_port}/examples/browser/guided-task.html')
        self.page.wait_for_function("document.documentElement.dataset.exampleReady === 'true'")
        self.assertEqual(self.page.locator('#example-error').text_content(), '')


    def test_form_validation_has_descriptions_without_chatty_live_regions(self):
        field = self.page.locator('#selection-id')
        self.assertEqual(field.get_attribute('aria-describedby'), 'selection-help validation')
        self.assertEqual(field.get_attribute('aria-invalid'), 'false')

        self.page.locator('#selection-form button[type="submit"]').click()
        self.assertEqual(field.get_attribute('aria-invalid'), 'true')
        self.assertEqual(self.page.locator('#validation').text_content(), 'Enter a value to continue.')

        self.assertEqual(self.page.locator('#validation').evaluate('(element) => element.tagName'), 'P')
        self.assertEqual(self.page.locator('#summary-value').evaluate('(element) => element.tagName'), 'P')

        field.fill('bad')
        self.assertEqual(field.get_attribute('aria-invalid'), 'true')
        self.assertEqual(self.page.locator('#validation').text_content(), 'This value does not match the required format.')

        field.fill('')
        self.assertEqual(field.get_attribute('aria-invalid'), 'true')
        self.assertEqual(self.page.locator('#validation').text_content(), 'Enter a value to continue.')

        field.fill('route-42')
        self.assertEqual(field.get_attribute('aria-invalid'), 'false')
        self.assertEqual(self.page.locator('#validation').text_content(), 'Valid format. The guide can continue.')

    def test_invalid_value_does_not_complete_gate_and_user_resumes(self):
        self.assertEqual(self.page.evaluate('domDirectorExample.director.inspect().status'), 'ready')

        self.page.locator('#start-guide').click()
        self.page.wait_for_function("domDirectorExample.director.inspect().waitingFor?.kind === 'gate'")

        field = self.page.locator('#selection-id')
        field.fill('bad')
        self.page.wait_for_function("(() => { const state = domDirectorExample.director.inspect(); return state.status === 'paused' && state.reasons.includes('user'); })()")
        self.assertEqual(self.page.evaluate('domDirectorExample.director.inspect().waitingFor.kind'), 'gate')
        self.assertFalse(field.evaluate('(element) => element.checkValidity()'))

        field.fill('route-42')
        field.press('Enter')
        self.page.wait_for_function('domDirectorExample.director.inspect().waitingFor === null')
        self.assertEqual(self.page.evaluate('domDirectorExample.director.inspect().status'), 'paused')
        self.assertIn('user', self.page.evaluate('domDirectorExample.director.inspect().reasons'))
        self.assertTrue(self.page.url.endswith('/examples/browser/guided-task.html'))

        self.page.locator('[data-command="play"]').click()
        self.page.wait_for_function("domDirectorExample.director.inspect().reasons.includes('step')", timeout=6000)
        self.assertEqual(self.page.evaluate('domDirectorExample.director.inspect().sceneId'), 'select')

        self.page.locator('[data-command="next"]').click()
        self.page.wait_for_function("domDirectorExample.director.inspect().sceneId === 'review'")
        self.assertEqual(self.page.locator('#summary-value').text_content(), 'route-42')
        self.assertEqual(self.page.evaluate('domDirectorExample.guidance.inspect().length'), 0)
        self.assertEqual(self.page.evaluate('domDirectorExample.observerCount'), 0)

    def test_guide_is_opt_in_and_destroy_releases_condition_subscription(self):
        self.assertEqual(self.page.evaluate('domDirectorExample.director.inspect().status'), 'ready')
        self.assertEqual(self.page.evaluate('domDirectorExample.observerCount'), 0)

        self.page.locator('#start-guide').click()
        self.page.wait_for_function("domDirectorExample.director.inspect().waitingFor?.kind === 'gate'")
        self.assertEqual(self.page.evaluate('domDirectorExample.observerCount'), 1)

        self.page.evaluate('domDirectorExample.destroy()')
        self.assertEqual(self.page.evaluate('domDirectorExample.director.inspect().status'), 'destroyed')
        self.page.wait_for_function('domDirectorExample.observerCount === 0')
        self.assertEqual(self.page.locator('[data-director-controls]').count(), 0)

    def test_manual_destroy_removes_pagehide_listener(self):
        self.install_pagehide_listener_counter()
        self.page.goto(f'http://127.0.0.1:{self.server.server_port}/examples/browser/guided-task.html')
        self.page.wait_for_function("document.documentElement.dataset.exampleReady === 'true'")
        self.assertEqual(self.page.locator('#example-error').text_content(), '')
        self.assertEqual(self.page.evaluate('window.__pagehideListenerCount'), 1)

        self.page.evaluate('domDirectorExample.destroy()')
        self.assertEqual(self.page.evaluate('window.__pagehideListenerCount'), 0)
        self.assertEqual(self.page.evaluate('domDirectorExample.director.inspect().status'), 'destroyed')

    def test_non_bfcache_pagehide_destroys_guide_and_releases_listener(self):
        self.install_pagehide_listener_counter()
        self.page.goto(f'http://127.0.0.1:{self.server.server_port}/examples/browser/guided-task.html')
        self.page.wait_for_function("document.documentElement.dataset.exampleReady === 'true'")
        self.assertEqual(self.page.evaluate('window.__pagehideListenerCount'), 1)

        self.page.locator('#start-guide').click()
        self.page.wait_for_function("domDirectorExample.director.inspect().waitingFor?.kind === 'gate'")
        self.assertEqual(self.page.evaluate('domDirectorExample.observerCount'), 1)

        self.page.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted: false}))")
        self.assertEqual(self.page.evaluate('window.__pagehideListenerCount'), 0)
        self.assertEqual(self.page.evaluate('domDirectorExample.director.inspect().status'), 'destroyed')
        self.assertEqual(self.page.evaluate('domDirectorExample.observerCount'), 0)
        self.assertEqual(self.page.locator('[data-director-controls]').count(), 0)

    def test_bfcache_lifecycle_and_navigation_leave_a_working_guide(self):
        self.page.locator('#start-guide').click()
        self.page.wait_for_function("domDirectorExample.director.inspect().waitingFor?.kind === 'gate'")
        self.assertEqual(self.page.evaluate('domDirectorExample.observerCount'), 1)

        # Exercise the persisted lifecycle branch directly. Browser automation may
        # choose a normal reload for the subsequent history traversal.
        self.page.evaluate("""() => {
            window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted: true}));
            window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted: true}));
            window.__guideBeforeNavigation = window.domDirectorExample;
        }""")
        self.assertEqual(self.page.evaluate('domDirectorExample.director.inspect().waitingFor.kind'), 'gate')
        self.assertEqual(self.page.evaluate('domDirectorExample.observerCount'), 1)
        self.assertEqual(self.page.locator('[data-director-controls]').count(), 1)

        self.page.goto(f'http://127.0.0.1:{self.server.server_port}/')
        self.page.evaluate('history.back()')
        self.page.wait_for_function(
            "window.domDirectorExample && document.documentElement.dataset.exampleReady === 'true'"
        )
        same_instance = self.page.evaluate(
            'window.domDirectorExample === window.__guideBeforeNavigation'
        )
        if same_instance:
            # The browser restored the original document from its back/forward cache.
            self.assertEqual(self.page.evaluate('domDirectorExample.director.inspect().waitingFor.kind'), 'gate')
            self.assertEqual(self.page.evaluate('domDirectorExample.observerCount'), 1)
        else:
            # A normal navigation disposes the old page and initializes a fresh guide.
            self.assertEqual(self.page.evaluate('domDirectorExample.director.inspect().status'), 'ready')
            self.assertEqual(self.page.evaluate('domDirectorExample.observerCount'), 0)
            self.page.locator('#start-guide').click()
            self.page.wait_for_function("domDirectorExample.director.inspect().waitingFor?.kind === 'gate'")
            self.assertEqual(self.page.evaluate('domDirectorExample.observerCount'), 1)
        self.assertEqual(self.page.locator('[data-director-controls]').count(), 1)
        self.assertEqual(self.page.locator('#example-error').text_content(), '')

        field = self.page.locator('#selection-id')
        field.fill('route-42')
        self.page.wait_for_function('domDirectorExample.director.inspect().waitingFor === null')
        state = self.page.evaluate('domDirectorExample.director.inspect()')
        self.assertEqual(state['status'], 'paused')
        self.assertIn('user', state['reasons'])
        self.assertEqual(self.page.locator('#summary-value').text_content(), 'route-42')
        self.assertEqual(self.page.evaluate('domDirectorExample.observerCount'), 0)

        self.page.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted: false}))")
        self.assertEqual(self.page.evaluate('domDirectorExample.director.inspect().status'), 'destroyed')
        self.assertEqual(self.page.locator('[data-director-controls]').count(), 0)
