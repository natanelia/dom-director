"""Runnable branching example: accessible choices and explicit learner progression."""
from harness import BrowserFixture


class BranchingExampleTests(BrowserFixture):
    def setUp(self):
        super().setUp()
        self.page.goto(f'http://127.0.0.1:{self.server.server_port}/examples/browser/branching.html')
        self.page.wait_for_function("document.documentElement.dataset.exampleReady === 'true'")
        self.assertEqual(self.page.locator('#example-error').text_content(), '')

    def test_branch_is_chosen_by_the_learner_and_changes_the_live_scene(self):
        self.assertEqual(self.page.evaluate('domDirectorBranchingExample.director.inspect().status'), 'ready')
        self.assertEqual(self.page.locator('[aria-label="Choose the next scene"] button').count(), 0)

        # A branch cannot be reached by seeking before the learner chooses it.
        result = self.page.evaluate("""() => {
            const result = domDirectorBranchingExample.director.seek({sceneId:'advanced', timeMs:0});
            return {ok:result.ok, code:result.diagnostics?.[0]?.code};
        }""")
        self.assertEqual(result, {'ok': False, 'code': 'BRANCH_REQUIRED'})

        # A rejected seek pauses the session. Resume through the player rather than
        # treating the paused session as a fresh start.
        self.assertEqual(self.page.evaluate('domDirectorBranchingExample.director.inspect().status'), 'paused')
        self.assertFalse(self.page.locator('#start-guide').is_enabled())
        play = self.page.locator('[data-command="play"]')
        self.assertTrue(play.is_enabled())
        play.click()
        self.page.wait_for_function("domDirectorBranchingExample.director.inspect().choices.length === 2")
        choices = self.page.locator('[aria-label="Choose the next scene"] button')
        self.assertEqual(choices.all_text_contents(), ['Explain basic filters', 'Explain advanced rules'])

        advanced = choices.nth(1)
        advanced.focus()
        advanced.press('Enter')
        self.page.wait_for_function("domDirectorBranchingExample.director.inspect().sceneId === 'advanced'")
        state = self.page.evaluate('domDirectorBranchingExample.director.inspect()')
        self.assertEqual([entry['sceneId'] for entry in state['path']], ['choose', 'advanced'])
        self.assertEqual(state['status'], 'playing')
        self.assertEqual(self.page.locator('#tour-status').get_attribute('data-scene'), 'advanced')

    def test_stop_returns_to_entry_without_replaying_or_mutating_app_state(self):
        self.page.locator('#start-guide').click()
        self.page.wait_for_function("domDirectorBranchingExample.director.inspect().choices.length === 2")
        self.page.locator('[aria-label="Choose the next scene"] button').first.click()
        self.page.wait_for_function("domDirectorBranchingExample.director.inspect().sceneId === 'basic'")

        self.page.locator('#active-only').check()
        self.assertEqual(self.page.locator('#filter-state').text_content(), 'Only active items are visible.')
        self.page.locator('[data-command="stop"]').click()
        state = self.page.evaluate('domDirectorBranchingExample.director.inspect()')
        self.assertEqual(state['sceneId'], 'choose')
        self.assertEqual(state['status'], 'ready')
        self.assertEqual(self.page.locator('#filter-state').text_content(), 'Only active items are visible.')
        self.assertTrue(self.page.locator('#start-guide').is_enabled())

        # Stopping resets the guide, so the learner can replay it without reloading.
        self.page.locator('#start-guide').click()
        self.page.wait_for_function("domDirectorBranchingExample.director.inspect().choices.length === 2")
        self.assertEqual(self.page.locator('[aria-label="Choose the next scene"] button').count(), 2)

    def test_destroy_removes_controls_and_releases_director(self):
        self.assertEqual(self.page.locator('[data-director-controls]').count(), 1)
        self.page.evaluate('domDirectorBranchingExample.destroy()')
        self.assertEqual(self.page.evaluate('domDirectorBranchingExample.director.inspect().status'), 'destroyed')
        self.assertEqual(self.page.locator('[data-director-controls]').count(), 0)
