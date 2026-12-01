"""Caption-level transcript navigation through the actual native controls and SDK."""
from harness import BrowserFixture
from player_test import TOUR


class TranscriptTests(BrowserFixture):
    def setUp(self):
        super().setUp()
        self.page.evaluate("""tour=>{
          window.tour=structuredClone(tour);
          window.tour.scenes[0].narration={transcript:'Complete explanation with extra context.',cues:[
            {id:'first',startMs:0,endMs:1000,text:'Find Save.'},
            {id:'second',startMs:1500,endMs:2500,text:'<img src=x onerror=alert(1)> Confirm the change.'}
          ]};
          window.observers=new Set();window.saved=false;window.reads=0;
          window.guidance=sdk.createGuidance({authorize:()=>true,conditions:{
            saved:{evidence:'server',read:()=>{reads++;return {satisfied:saved,revision:Number(saved)};},
              subscribe:fn=>{observers.add(fn);return()=>observers.delete(fn);}}
          }});
          window.director=sdk.createDirector({surface:options(),targets:{'app.save':()=>document.querySelector('#target')},guidance});
        }""",TOUR)

    def open_transcript(self):
        self.assertTrue(self.page.evaluate('director.load(tour).ok'))
        self.page.evaluate('window.controls=sdk.mountControls(director,document.body)')
        self.page.locator('[data-director-controls] summary').click()
        self.toggle=self.page.get_by_role('button',name='Show timed captions',exact=True)
        self.jumps=self.page.locator('[data-director-caption-jump]')

    def test_caption_seek_is_exact_paused_and_plain_text(self):
        self.open_transcript()
        self.assertIn('Complete explanation with extra context.',self.page.locator('[data-director-controls] details').inner_text())
        self.assertEqual(self.jumps.count(),0)
        self.page.locator('[data-command="captions"]').click()
        self.toggle.click()
        self.assertEqual(self.jumps.count(),2)
        self.assertEqual(self.page.get_by_role('button',name='Hide timed captions').get_attribute('aria-expanded'),'true')
        self.assertEqual(self.jumps.nth(1).inner_text(),'0:01.500 — <img src=x onerror=alert(1)> Confirm the change.')
        self.assertEqual(self.jumps.nth(1).locator('img').count(),0)
        self.jumps.nth(1).focus()
        self.jumps.nth(1).press('Enter')
        state=self.page.evaluate('director.inspect()')
        self.assertEqual((state['sceneId'],state['timeMs'],state['status']),('intro',1500,'paused'))
        self.assertFalse(state['captionsEnabled'])
        self.assertTrue(self.jumps.nth(1).evaluate('el=>el===document.activeElement'))
        self.assertEqual(self.page.evaluate('clicks'),0)
        self.page.get_by_role('button',name='Hide timed captions').click()
        self.assertFalse(self.jumps.nth(1).is_visible())
        self.toggle.click()
        self.assertEqual(self.jumps.count(),2)

    def test_caption_seek_cannot_cross_unresolved_gate(self):
        self.page.evaluate("""tour.capabilities=['condition:saved'];
          tour.scenes[0].cues.push({id:'saved-gate',kind:'gate',at:1000,conditionRef:'saved',timeoutMs:5000,instruction:'Confirm Save.'});""")
        self.open_transcript()
        self.toggle.click()
        self.jumps.nth(1).click()
        state=self.page.evaluate('director.inspect()')
        self.assertEqual(state['timeMs'],0)
        self.assertIsNone(state['waitingFor'])
        self.assertIn('Seeking cannot execute or bypass a host-state dependency.',self.page.locator('[data-director-controls] [role="status"]').inner_text())
        self.assertEqual(self.page.evaluate('[clicks,reads,observers.size]'),[0,0,0])

    def test_detached_controls_ignore_caption_clicks_until_reattached(self):
        self.open_transcript()
        self.page.evaluate("""window.captionToggle=document.querySelector('[data-director-timed-captions]').previousElementSibling;
          controls.element.remove();captionToggle.click();""")
        self.assertEqual(self.page.evaluate("captionToggle.getAttribute('aria-expanded')"),'false')
        self.assertEqual(self.page.evaluate("controls.element.querySelectorAll('[data-director-caption-jump]').length"),0)
        self.page.evaluate('document.body.append(controls.element)')
        self.toggle.click()
        self.assertEqual(self.jumps.count(),2)
        self.page.evaluate("""window.retainedJump=controls.element.querySelectorAll('[data-director-caption-jump]')[1];
          controls.element.remove();retainedJump.click();""")
        state=self.page.evaluate('director.inspect()')
        self.assertEqual((state['sceneId'],state['timeMs'],state['status']),('intro',0,'ready'))
        self.page.evaluate('document.body.append(controls.element)')
        self.jumps.nth(1).click()
        state=self.page.evaluate('director.inspect()')
        self.assertEqual((state['sceneId'],state['timeMs'],state['status']),('intro',1500,'paused'))
        self.assertEqual(self.page.evaluate('[clicks,reads,observers.size]'),[0,0,0])

    def test_reload_replaces_caption_buttons_and_no_caption_scene_keeps_transcript(self):
        self.open_transcript()
        self.toggle.click()
        self.page.evaluate("""window.oldJump=document.querySelector('[data-director-caption-jump]');
          delete tour.scenes[0].narration;window.reloaded=director.load(tour);oldJump.click();""")
        self.assertTrue(self.page.evaluate('reloaded.ok'))
        self.assertEqual(self.jumps.count(),0)
        self.assertEqual(self.toggle.count(),0)
        self.assertEqual(self.page.evaluate('director.inspect().status'),'ready')
        self.assertIn('Find the real save control.',self.page.locator('[data-director-controls] details').text_content())
        self.page.evaluate('controls.destroy();director.destroy()')
        self.assertEqual(self.page.locator('[data-director-controls]').count(),0)
