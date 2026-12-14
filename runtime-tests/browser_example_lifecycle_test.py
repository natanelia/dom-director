"""Lifecycle regressions for the minimal reusable browser example."""
from harness import BrowserFixture


class BrowserExampleLifecycleTests(BrowserFixture):
    def setUp(self):
        super().setUp()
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
        self.page.goto(f'http://127.0.0.1:{self.server.server_port}/examples/browser/index.html')
        self.page.locator('#controls [data-director-controls]').wait_for()

    def test_bfcache_pagehide_keeps_the_example_live(self):
        self.assertEqual(self.page.evaluate('window.__pagehideListenerCount'), 1)
        self.page.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted: true}))")

        self.assertEqual(self.page.evaluate('window.__pagehideListenerCount'), 1)
        self.assertEqual(self.page.locator('#controls [data-director-controls]').count(), 1)

        play = self.page.locator('#controls [data-command="play"]')
        play.click()
        self.page.wait_for_function(
            "document.querySelector('#controls [data-command=play]').getAttribute('aria-label') === 'Pause walkthrough'"
        )

    def test_permanent_pagehide_releases_the_example(self):
        self.assertEqual(self.page.evaluate('window.__pagehideListenerCount'), 1)
        self.page.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted: false}))")

        self.assertEqual(self.page.evaluate('window.__pagehideListenerCount'), 0)
        self.assertEqual(self.page.locator('#controls [data-director-controls]').count(), 0)
