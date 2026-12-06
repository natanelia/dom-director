"""Retained native scene/branch controls must not command another walkthrough."""
from harness import BrowserFixture
from player_test import TOUR


class ControlsLifecycleTests(BrowserFixture):
    def setUp(self):
        super().setUp()
        self.page.evaluate("""tour=>{
          const script=structuredClone(tour);
          script.scenes=[
            {id:'intro',title:'Introduction',summary:'Choose a route.',durationMs:500,cues:[],
              narration:{transcript:'Choose a route.',cues:[{id:'intro-caption',startMs:0,endMs:250,text:'Choose the next scene.'}]},
              choices:[{id:'continue',label:'Continue',next:'next'}]},
            {id:'next',title:'Next',summary:'Next step.',durationMs:500,cues:[]}
          ];
          let now=0,serial=0;
          const frames=new Map();
          window.advance=ms=>{
            now+=ms;
            const pending=[...frames];frames.clear();
            for(const [,frame] of pending)frame(now);
          };
          window.director=sdk.createDirector({surface:options(),
            targets:{'app.save':()=>document.querySelector('#target')},
            scheduler:{now:()=>now,request:fn=>{frames.set(++serial,fn);return serial;},
              cancel:id=>frames.delete(id)}});
          window.host=document.querySelector('#controls');
          window.reload=()=>director.load(script);
          window.mount=()=>{window.controls=sdk.mountControls(director,host);};
          window.state=()=>{const s=director.inspect();
            return [s.sceneId,s.timeMs,s.status,s.choices.map(c=>c.id)];};
          const listenerLedger=new WeakMap();
          const add=EventTarget.prototype.addEventListener;
          const remove=EventTarget.prototype.removeEventListener;
          EventTarget.prototype.addEventListener=function(type,listener,options){
            if(this instanceof HTMLButtonElement&&typeof listener==='function'){
              let events=listenerLedger.get(this);
              if(!events)listenerLedger.set(this,events=new Map());
              let callbacks=events.get(type);
              if(!callbacks)events.set(type,callbacks=new Set());
              callbacks.add(listener);
            }
            return add.call(this,type,listener,options);
          };
          EventTarget.prototype.removeEventListener=function(type,listener,options){
            if(this instanceof HTMLButtonElement)listenerLedger.get(this)?.get(type)?.delete(listener);
            return remove.call(this,type,listener,options);
          };
          window.listenerCount=element=>[...(listenerLedger.get(element)?.values()||[])]
            .reduce((count,listeners)=>count+listeners.size,0);
        }""", TOUR)

    def start_branch(self):
        self.assertTrue(self.page.evaluate('reload().ok'))
        self.assertTrue(self.page.evaluate('director.play().ok'))
        self.page.evaluate('advance(500)')
        self.assertEqual(self.page.evaluate('state()'), ['intro',500,'waiting',['continue']])

    def mount_branch(self):
        self.start_branch()
        self.page.evaluate('mount()')
        self.page.locator('[data-director-controls] summary').click()

    def assert_still_waiting(self):
        self.assertEqual(self.page.evaluate('state()'), ['intro',500,'waiting',['continue']])
        self.assertEqual(self.page.evaluate('clicks'), 0)

    def test_detached_controls_ignore_commands_until_reattached(self):
        self.mount_branch()
        self.page.evaluate("""()=>{
          window.oldJump=controls.element.querySelector('details button');
          window.oldChoice=controls.element.querySelector('[aria-label="Choose the next scene"] button');
          controls.element.remove();oldJump.click();
        }""")
        self.assert_still_waiting()
        self.page.evaluate('oldChoice.click()')
        self.assert_still_waiting()
        self.page.evaluate('host.append(controls.element)')
        self.page.get_by_role('button',name='Continue',exact=True).click()
        self.assertEqual(self.page.evaluate('state()'), ['next',0,'playing',[]])
        self.page.get_by_role('button',name='Go to Introduction',exact=True).press('Enter')
        self.assertEqual(self.page.evaluate('state()'), ['intro',0,'paused',[]])
        self.page.evaluate('controls.destroy();director.destroy()')

    def test_reload_invalidates_retained_buttons_with_reused_ids(self):
        self.mount_branch()
        self.page.evaluate("""()=>{
          window.oldJump=controls.element.querySelector('details button');
          window.oldChoice=controls.element.querySelector('[aria-label="Choose the next scene"] button');
        }""")
        self.start_branch()
        self.assertTrue(self.page.evaluate('!oldJump.isConnected&&!oldChoice.isConnected'))
        self.page.evaluate('oldJump.click()')
        self.assert_still_waiting()
        self.page.evaluate('oldChoice.click()')
        self.assert_still_waiting()
        self.page.get_by_role('button',name='Continue',exact=True).click()
        self.assertEqual(self.page.evaluate('state()'), ['next',0,'playing',[]])
        self.page.evaluate('controls.destroy();director.destroy()')

    def test_rebuild_and_destroy_release_retained_button_listeners(self):
        self.mount_branch()
        self.page.get_by_role('button',name='Show timed captions',exact=True).click()
        self.page.evaluate("""()=>{
          window.retainedSceneJump=controls.element.querySelector('details button:not([data-director-timed-captions])');
          window.retainedCaptionToggle=controls.element.querySelector('[data-director-timed-captions]').previousElementSibling;
          window.retainedCaptionJump=controls.element.querySelector('[data-director-caption-jump]');
          window.retainedChoice=controls.element.querySelector('[aria-label="Choose the next scene"] button');
        }""")
        self.assertEqual(self.page.evaluate('[listenerCount(retainedSceneJump),listenerCount(retainedCaptionToggle),listenerCount(retainedCaptionJump),listenerCount(retainedChoice)]'),[1,1,1,1])

        self.start_branch()
        self.assertEqual(self.page.evaluate('[listenerCount(retainedSceneJump),listenerCount(retainedCaptionToggle),listenerCount(retainedCaptionJump),listenerCount(retainedChoice)]'),[0,0,0,0])
        self.assertTrue(self.page.evaluate('!retainedSceneJump.isConnected&&!retainedCaptionToggle.isConnected&&!retainedCaptionJump.isConnected&&!retainedChoice.isConnected'))

        self.page.get_by_role('button',name='Show timed captions',exact=True).click()
        self.page.evaluate("""()=>{
          window.currentSceneJump=controls.element.querySelector('details button:not([data-director-timed-captions])');
          window.currentCaptionToggle=controls.element.querySelector('[data-director-timed-captions]').previousElementSibling;
          window.currentCaptionJump=controls.element.querySelector('[data-director-caption-jump]');
          window.currentChoice=controls.element.querySelector('[aria-label="Choose the next scene"] button');
        }""")
        self.assertEqual(self.page.evaluate('[listenerCount(currentSceneJump),listenerCount(currentCaptionToggle),listenerCount(currentCaptionJump),listenerCount(currentChoice)]'),[1,1,1,1])

        self.page.evaluate('controls.destroy()')
        self.assertEqual(self.page.evaluate('[listenerCount(currentSceneJump),listenerCount(currentCaptionToggle),listenerCount(currentCaptionJump),listenerCount(currentChoice)]'),[0,0,0,0])
        self.page.evaluate('director.destroy()')

    def test_destroyed_controls_remain_inert_even_if_root_is_reattached(self):
        self.mount_branch()
        self.page.evaluate("""()=>{
          const root=controls.element;
          window.oldJump=root.querySelector('details button');
          window.oldChoice=root.querySelector('[aria-label="Choose the next scene"] button');
          controls.destroy();controls.destroy();host.append(root);
          oldJump.click();
        }""")
        self.assert_still_waiting()
        self.page.evaluate('oldChoice.click()')
        self.assert_still_waiting()
        self.page.evaluate('controls.element.remove();mount()')
        self.page.get_by_role('button',name='Continue',exact=True).click()
        self.assertEqual(self.page.evaluate('state()'), ['next',0,'playing',[]])
        self.page.evaluate('controls.destroy();director.destroy()')

    def test_detached_toolbar_controls_ignore_commands_until_reattached(self):
        self.assertTrue(self.page.evaluate('reload().ok'))
        self.page.evaluate('mount()')
        self.page.evaluate("""()=>{
          window.detachedRoot=controls.element;
          window.detachedPlay=detachedRoot.querySelector('[data-command="play"]');
          window.detachedRate=detachedRoot.querySelector('[aria-label="Playback speed"]');
          window.detachedProgress=detachedRoot.querySelector('[aria-label="Scene position"]');
          detachedRoot.remove();
          detachedPlay.click();
          detachedRate.value='2';
          detachedRate.dispatchEvent(new Event('change',{bubbles:true}));
          detachedProgress.value='100';
          detachedProgress.dispatchEvent(new Event('input',{bubbles:true}));
          detachedRoot.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',code:'ArrowRight',bubbles:true}));
        }""")
        self.assertEqual(self.page.evaluate('state()'), ['intro',0,'ready',[]])
        self.assertEqual(self.page.evaluate('director.inspect().rate'),1)
        self.page.evaluate('host.append(detachedRoot)')
        self.page.evaluate("detachedRoot.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',code:'ArrowRight',bubbles:true}))")
        self.assertEqual(self.page.evaluate('director.inspect().timeMs'), self.page.evaluate('Math.min(director.inspect().durationMs,5000)'))
        self.assertEqual(self.page.evaluate('director.inspect().status'),'paused')
        self.page.evaluate('director.seek({timeMs:0})')
        self.page.get_by_role('button',name='Play walkthrough').click()
        self.assertEqual(self.page.evaluate('director.inspect().status'),'playing')
        self.page.evaluate('controls.destroy();director.destroy()')

