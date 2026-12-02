"""Runnable guide example: real form input, host condition, and user handoff."""
from harness import BrowserFixture


class GuidedTaskExampleTests(BrowserFixture):
    def setUp(self):
        super().setUp()
        self.page.goto(f'http://127.0.0.1:{self.server.server_port}/examples/browser/guided-task.html')
        self.page.wait_for_function("document.documentElement.dataset.exampleReady === 'true'")
        self.assertEqual(self.page.locator('#example-error').text_content(), '')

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

    def test_bfcache_navigation_preserves_live_guide_and_host_handlers(self):
        self.page.locator('#start-guide').click()
        self.page.wait_for_function("domDirectorExample.director.inspect().waitingFor?.kind === 'gate'")
        self.assertEqual(self.page.evaluate('domDirectorExample.observerCount'), 1)

        self.page.evaluate("""() => {
            window.__guideLifecycleEvents = [];
            window.__guideBeforeNavigation = window.domDirectorExample;
            addEventListener('pagehide', event => {
                window.__guideLifecycleEvents.push({type: 'pagehide', persisted: event.persisted});
            });
            addEventListener('pageshow', event => {
                window.__guideLifecycleEvents.push({type: 'pageshow', persisted: event.persisted});
            });
        }""")
        self.page.goto(f'http://127.0.0.1:{self.server.server_port}/')
        self.page.evaluate('history.back()')
        self.page.wait_for_function("""() => window.__guideLifecycleEvents?.some(
            event => event.type === 'pageshow' && event.persisted
        )""")

        events = self.page.evaluate('window.__guideLifecycleEvents')
        self.assertIn({'type': 'pagehide', 'persisted': True}, events)
        self.assertIn({'type': 'pageshow', 'persisted': True}, events)
        self.assertTrue(self.page.evaluate(
            'window.domDirectorExample === window.__guideBeforeNavigation'
        ))
        self.assertEqual(self.page.evaluate('domDirectorExample.director.inspect().waitingFor.kind'), 'gate')
        self.assertEqual(self.page.evaluate('domDirectorExample.observerCount'), 1)
        self.assertEqual(self.page.locator('[data-director-controls]').count(), 1)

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
