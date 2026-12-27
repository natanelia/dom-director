"""Real-DOM player checks. Default transport is HTTP; memory fallback is explicit."""
import unittest
from harness import BrowserFixture

TOUR={
    'schemaVersion':'0.1.0-draft.1','id':'browser-tour','title':'Browser tour','locale':'en',
    'entryScene':'intro','modes':['watch','guide'],'capabilities':[],
    'targets':{'save':{'ref':'app.save'}},
    'scenes':[{'id':'intro','title':'Introduction','summary':'Find the real save control.','durationMs':5000,
        'narration':{'transcript':'Find Save.','cues':[{'id':'words','startMs':0,'endMs':4000,'text':'Find Save.'}]},
        'cues':[
            {'id':'focus-save','kind':'camera','at':0,'durationMs':500,'target':'save','maxScale':2},
            {'id':'ring','kind':'highlight','at':100,'durationMs':4000,'target':'save'},
            {'id':'point','kind':'cursor','at':100,'durationMs':4000,'target':'save','gesture':'click'},
            {'id':'label','kind':'annotation','at':100,'durationMs':4000,'target':'save','text':'<img src=x onerror=alert(1)> is plain text'}
        ]}]
}
class PlayerTests(BrowserFixture):
    def setUp(self):
        super().setUp()
        self.page.evaluate('(tour)=>{window.tour=tour;window.create=()=>sdk.createDirector({surface:options(),targets:{"app.save":()=>document.querySelector("#target")}})}',TOUR)
    def prepare(self):
        result=self.page.evaluate('()=>{window.director=create();return director.load(tour)}')
        self.assertTrue(result['ok'],result)
    def test_oversized_scene_highlight_clips_to_the_inner_aperture_after_resize(self):
        self.page.evaluate("""() => {
          const script = structuredClone(tour);
          script.scenes[0].cues = [{id:'ring',kind:'highlight',at:0,durationMs:4000,target:'save',style:'spotlight'}];
          const surface = {...options(), insets:{top:8,left:16,bottom:12,right:24}};
          window.director = sdk.createDirector({surface,targets:{'app.save':()=>surface.scene}});
          const start = director.load(script);
          if (!start.ok) throw Error(JSON.stringify(start.diagnostics));
        }""")
        sample = """async width => {
          const {viewport} = options();
          viewport.style.width = width + 'px';
          // Let the resize observer invalidate the paused surface before sampling.
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          const result = director.seek({sceneId:'intro',timeMs:200});
          const node = document.querySelector('[data-kind=highlight]');
          const shape = node.getBoundingClientRect(), frame = viewport.getBoundingClientRect();
          const left = frame.left + viewport.clientLeft, top = frame.top + viewport.clientTop;
          const right = left + viewport.clientWidth, bottom = top + viewport.clientHeight;
          // Hit-test the actual CSS clip. Re-enable pointer events for this probe only.
          const before = getComputedStyle(node).pointerEvents;
          node.style.pointerEvents = 'auto';
          const hit = (x,y)=>document.elementFromPoint(x,y)===node;
          const inside = hit(left+17,top+9) && hit(right-25,bottom-13);
          const outside = [hit(left+14,top+30),hit(left+50,top+5),hit(right-22,top+80),
            hit(left+100,bottom-10),hit(right+30,bottom+20)];
          node.style.pointerEvents = before;
          return {ok:result.ok,before,inside,outside,wider:shape.width>frame.width};
        }"""
        for width in [720, 560]:
            state = self.page.evaluate(sample, width)
            self.assertEqual(state, dict(ok=True,before='none',inside=True,outside=[False]*5,wider=True), width)

    def prepare_cursor_path(self):
        result=self.page.evaluate('''() => {
          const second=document.createElement('button');second.id='second';second.textContent='Next checkpoint';
          second.style.cssText='position:absolute;left:180px;top:90px;width:90px;height:50px';
          document.querySelector('#scene').append(second);
          window.cursorInputs=[];window.cursorDiagnostics=[];
          for(const type of ['pointerdown','mousedown','click'])
            document.querySelector('#scene').addEventListener(type,event=>cursorInputs.push(event.type));
          const script=structuredClone(tour);script.targets.second={ref:'app.second'};
          script.scenes=[
            {id:'intro',title:'First checkpoints',summary:'Follow two controls.',durationMs:2000,next:'next',cues:[
              {id:'cursor-first',kind:'cursor',at:0,durationMs:1000,target:'save',gesture:'click'},
              {id:'cursor-second',kind:'cursor',at:1000,durationMs:1000,target:'second',gesture:'click'}]},
            {id:'next',title:'Next checkpoint',summary:'Return to the first control.',durationMs:2000,
              narration:{transcript:'Next checkpoint.',cues:[{id:'next-words',startMs:0,endMs:2000,text:'Next checkpoint.'}]},
              cues:[{id:'cursor-next',kind:'cursor',at:0,durationMs:2000,target:'save',gesture:'click'}]}
          ];
          window.director=sdk.createDirector({surface:options(),targets:{
            'app.save':()=>document.querySelector('#target'),'app.second':()=>document.querySelector('#second')}});
          director.on(event=>{if(event.detail?.diagnostic)cursorDiagnostics.push(event.detail.diagnostic)});
          return director.load(script);
        }''')
        self.assertTrue(result['ok'],result)
    def cursor_at(self,scene_id,time_ms):
        sample=self.page.evaluate('''position => {
          const result=director.seek(position),state=director.inspect();
          const nodes=document.querySelectorAll('[data-director-overlay] [data-kind="cursor"]');
          const matrix=nodes.length===1?new DOMMatrix(getComputedStyle(nodes[0]).transform):null;
          return {result,state,count:nodes.length,diagnostics:cursorDiagnostics,
            point:matrix?{x:matrix.e,y:matrix.f}:null};
        }''',{'sceneId':scene_id,'timeMs':time_ms})
        self.assertTrue(sample['result']['ok'],sample)
        self.assertEqual(sample['state']['status'],'paused',sample)
        self.assertEqual(sample['state']['sceneId'],scene_id,sample)
        self.assertEqual(sample['state']['timeMs'],time_ms,sample)
        self.assertEqual(sample['diagnostics'],[],sample)
        self.assertEqual(sample['count'],1,sample)
        return sample['point']
    def assert_cursor_near(self,actual,expected):
        for axis in ['x','y']:
            self.assertAlmostEqual(actual[axis],expected[axis],delta=.02)
    def target_center(self,selector):
        return self.page.locator(selector).evaluate('''node => {
            const r=node.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};
        }''')
    def test_cursor_flows_between_sequential_cues_without_simulated_input(self):
        self.prepare_cursor_path()
        source=self.target_center('#target');target=self.target_center('#second')
        self.assert_cursor_near(self.cursor_at('intro',999),source)
        self.assert_cursor_near(self.cursor_at('intro',1000),source)
        self.assert_cursor_near(self.cursor_at('intro',1001),source)
        middle=self.cursor_at('intro',1250)
        self.assert_cursor_near(middle,{axis:(source[axis]+target[axis])/2 for axis in ['x','y']})
        self.assert_cursor_near(self.cursor_at('intro',1500),target)
        self.cursor_at('intro',0)
        self.assert_cursor_near(self.cursor_at('intro',1250),middle)
        self.assertEqual(self.page.evaluate('cursorInputs'),[])
        self.assertEqual(self.page.evaluate('clicks'),0)
    def test_cursor_flows_across_scene_boundaries_and_respects_reduced_motion(self):
        self.prepare_cursor_path()
        source=self.target_center('#second');target=self.target_center('#target')
        self.assert_cursor_near(self.cursor_at('intro',1999),source)
        self.assert_cursor_near(self.cursor_at('next',0),source)
        self.assert_cursor_near(self.cursor_at('next',1),source)
        middle=self.cursor_at('next',300)
        self.assert_cursor_near(middle,{axis:(source[axis]+target[axis])/2 for axis in ['x','y']})
        self.assert_cursor_near(self.cursor_at('next',600),target)
        self.cursor_at('intro',250)
        self.assert_cursor_near(self.cursor_at('next',300),middle)
        result=self.page.evaluate('director.setReducedMotion(true)')
        self.assertTrue(result['ok'],result)
        state=self.page.evaluate('director.inspect()')
        self.assertEqual(state['status'],'paused',state)
        self.assertEqual(state['caption'],'Next checkpoint.')
        self.assertEqual(self.page.locator('[data-director-overlay] [data-kind="cursor"]').count(),0)
        self.assertTrue(self.page.evaluate('director.setReducedMotion(false).ok'))
        self.assert_cursor_near(self.cursor_at('next',300),middle)
        self.assertEqual(self.page.evaluate('cursorInputs'),[])
        self.assertEqual(self.page.evaluate('clicks'),0)
    def test_superseded_camera_target_can_unmount_after_overview(self):
        result=self.page.evaluate('''() => {
          const script=structuredClone(tour);
          script.scenes[0].cues=[
            {id:'first',kind:'camera',at:0,durationMs:500,target:'save'},
            {id:'overview',kind:'camera',at:1000,durationMs:500,reset:true}
          ];
          window.director=create();
          window.cameraDiagnostics=[];
          director.on(event=>{if(event.detail?.diagnostic)cameraDiagnostics.push(event.detail.diagnostic.code)});
          return director.load(script);
        }''')
        self.assertTrue(result['ok'],result)
        self.assertTrue(self.page.evaluate('director.seek({timeMs:1500}).ok'))
        self.page.evaluate("document.querySelector('#target').remove();director.registry.invalidate()")
        state=self.page.evaluate('director.inspect()')
        self.assertEqual(state['status'],'paused',state)
        self.assertEqual(self.page.evaluate('cameraDiagnostics'),[])
        self.assertTrue(self.page.evaluate('director.seek({timeMs:3000}).ok'))
        self.assertEqual(self.page.evaluate('director.surface.pose'),{'x':0,'y':0,'scale':1})
        self.page.evaluate('director.seek({timeMs:250})')
        self.assertIn('TARGET_MISSING',self.page.evaluate('cameraDiagnostics'))
        self.assertEqual(self.page.evaluate('director.inspect().status'),'error')
    def test_real_time_play_pause_seek_and_no_simulated_clicks(self):
        self.prepare();self.page.evaluate('director.play()')
        # A fixed delay does not guarantee the first animation frame has run.
        self.page.wait_for_function('director.inspect().timeMs>100',timeout=1500)
        state=self.page.evaluate('director.inspect()');self.assertEqual(state['status'],'playing');self.assertGreater(state['timeMs'],100);self.assertLess(state['timeMs'],1500)
        self.assertEqual(self.page.evaluate('clicks'),0)
        self.page.evaluate('director.pause()');before=self.page.evaluate('director.inspect().timeMs');self.page.wait_for_timeout(80);self.assertEqual(self.page.evaluate('director.inspect().timeMs'),before)
        self.page.evaluate('director.seek({timeMs:800})');a=self.page.evaluate('director.surface.pose')
        self.page.evaluate('director.seek({timeMs:0});director.seek({timeMs:800})');b=self.page.evaluate('director.surface.pose')
        for k in a:self.assertAlmostEqual(a[k],b[k],delta=.02)
        self.assertEqual(self.page.evaluate('clicks'),0)
        self.page.locator('#target').click();self.assertEqual(self.page.evaluate('clicks'),1)
    def test_rate_change_from_barrier_completion_keeps_camera_clock_running(self):
        self.page.emulate_media(reduced_motion='no-preference')
        result=self.page.evaluate('''async()=>{
          const script=structuredClone(tour);
          script.capabilities=['condition:ready'];
          script.scenes[0].cues=[
            {id:'camera',kind:'camera',at:0,durationMs:1000,target:'save',maxScale:2},
            {id:'gate',kind:'gate',at:200,conditionRef:'ready',timeoutMs:1000,instruction:'Ready?'}];
          let now=0,serial=0,calls=0,resolve,change;
          const queue=new Map(),scheduler={now:()=>now,request:fn=>{queue.set(++serial,fn);return serial;},cancel:id=>queue.delete(id)};
          function advance(ms){
            now+=ms;const pending=[...queue.values()];queue.clear();pending.forEach(fn=>fn());
          }
          window.director=sdk.createDirector({surface:options(),targets:{'app.save':()=>document.querySelector('#target')},
            scheduler,barriers:{enter(){calls++;return new Promise(r=>{resolve=r;});}}});
          const diagnostics=[];
          director.on(event=>{
            if(event.type==='condition-satisfied')change=director.setRate(2);
            if(event.detail?.diagnostic)diagnostics.push(event.detail.diagnostic.code);
          });
          const loaded=director.load(script),played=director.play();
          advance(250);await Promise.resolve();
          const waiting=director.inspect();advance(250);resolve({completed:true});
          await new Promise(r=>setTimeout(r,0));
          const before={state:director.inspect(),pose:{...director.surface.pose}};
          advance(100);
          const after={state:director.inspect(),pose:{...director.surface.pose}};
          director.pause();advance(100);const paused=director.inspect();
          director.destroy();return {loaded,played,waiting,change,before,after,paused,calls,diagnostics,pending:queue.size};
        }''')
        self.assertTrue(result['loaded']['ok'],result)
        self.assertTrue(result['played']['ok'],result)
        self.assertEqual(result['waiting']['status'],'waiting',result)
        self.assertTrue(result['change']['ok'],result)
        self.assertEqual(result['before']['state']['timeMs'],200,result)
        self.assertEqual(result['after']['state']['status'],'playing',result)
        self.assertEqual(result['after']['state']['timeMs'],400,result)
        self.assertGreater(result['after']['pose']['scale'],result['before']['pose']['scale'],result)
        self.assertEqual(result['paused']['timeMs'],400,result)
        self.assertEqual(result['calls'],1,result)
        self.assertEqual(result['diagnostics'],[],result)
        self.assertEqual(result['pending'],0,result)
    def test_barrier_at_scene_end_allows_rate_change_then_pause_before_successor(self):
        self.page.emulate_media(reduced_motion='no-preference')
        result=self.page.evaluate('''async()=>{
          const script=structuredClone(tour);
          script.capabilities=['condition:ready'];
          script.scenes=[
            {id:'intro',title:'Introduction',summary:'First scene',durationMs:1000,next:'next',cues:[
              {id:'gate',kind:'gate',at:1000,conditionRef:'ready',timeoutMs:1000,instruction:'Ready?'}]},
            {id:'next',title:'Close-up',summary:'Focus on the real control',durationMs:1000,cues:[
              {id:'camera',kind:'camera',at:0,durationMs:1000,target:'save',maxScale:2}]}
          ];
          let now=0,serial=0,resolve,calls=0,change,paused;
          const queue=new Map(),scheduler={now:()=>now,request:fn=>{queue.set(++serial,fn);return serial;},cancel:id=>queue.delete(id)};
          function advance(ms){
            now+=ms;const pending=[...queue.values()];queue.clear();pending.forEach(fn=>fn());
          }
          window.director=sdk.createDirector({surface:options(),targets:{'app.save':()=>document.querySelector('#target')},scheduler,
            barriers:{enter(){calls++;return new Promise(r=>{resolve=r;});}}});
          const completions=[],diagnostics=[];
          director.on(event=>{
            if(event.type==='condition-satisfied'){change=director.setRate(2);paused=director.pause();}
            if(event.type==='scene-completed')completions.push(event.sceneId);
            if(event.detail?.diagnostic)diagnostics.push(event.detail.diagnostic.code);
          });
          const loaded=director.load(script),played=director.play();
          advance(1000);await Promise.resolve();
          const waiting=director.inspect();resolve({completed:true});
          await new Promise(r=>setTimeout(r,0));
          const before={state:director.inspect(),pose:{...director.surface.pose}};
          advance(100);
          const frozen={state:director.inspect(),pose:{...director.surface.pose},completions:[...completions]};
          const resumed=director.play();
          const successor={state:director.inspect(),pose:{...director.surface.pose}};
          advance(100);
          const after={state:director.inspect(),pose:{...director.surface.pose}};
          director.destroy();
          return {loaded,played,waiting,change,paused,before,frozen,resumed,successor,after,calls,completions,diagnostics,pending:queue.size};
        }''')
        for command in ['loaded','played','change','paused','resumed']:
            self.assertTrue(result[command]['ok'],result)
        self.assertEqual(result['waiting']['status'],'waiting',result)
        self.assertEqual(result['before']['state']['sceneId'],'intro',result)
        self.assertEqual(result['before']['state']['status'],'paused',result)
        self.assertEqual(result['before']['state']['timeMs'],1000,result)
        self.assertEqual(result['frozen']['state']['timeMs'],1000,result)
        self.assertEqual(result['frozen']['pose'],result['before']['pose'],result)
        self.assertEqual(result['frozen']['completions'],[],result)
        self.assertEqual(result['successor']['state']['sceneId'],'next',result)
        self.assertEqual(result['successor']['state']['timeMs'],0,result)
        self.assertEqual(result['after']['state']['timeMs'],200,result)
        self.assertGreater(result['after']['pose']['scale'],result['successor']['pose']['scale'],result)
        self.assertEqual(result['completions'],['intro'],result)
        self.assertEqual(result['calls'],1,result)
        self.assertEqual(result['diagnostics'],[],result)
        self.assertEqual(result['pending'],0,result)
    def test_rate_change_from_scene_completion_keeps_successor_camera_advancing(self):
        self.page.emulate_media(reduced_motion='no-preference')
        result=self.page.evaluate('''()=>{
          const script=structuredClone(tour);
          script.scenes=[
            {id:'intro',title:'Introduction',summary:'First scene',durationMs:1000,next:'next',cues:[]},
            {id:'next',title:'Close-up',summary:'Focus on the real control',durationMs:1000,cues:[
              {id:'camera',kind:'camera',at:0,durationMs:1000,target:'save',maxScale:2}]}
          ];
          let now=0,serial=0,change;
          const queue=new Map(),scheduler={now:()=>now,request:fn=>{queue.set(++serial,fn);return serial;},cancel:id=>queue.delete(id)};
          function advance(ms){
            now+=ms;const pending=[...queue.values()];queue.clear();pending.forEach(fn=>fn());
          }
          window.director=sdk.createDirector({surface:options(),targets:{'app.save':()=>document.querySelector('#target')},scheduler});
          const completions=[],diagnostics=[];
          director.on(event=>{
            if(event.type==='scene-completed'){
              completions.push(event.sceneId);
              if(completions.length===1)change=director.setRate(2);
            }
            if(event.detail?.diagnostic)diagnostics.push(event.detail.diagnostic.code);
          });
          const loaded=director.load(script),played=director.play();
          advance(1000);
          const before={state:director.inspect(),pose:{...director.surface.pose}};
          advance(100);
          const after={state:director.inspect(),pose:{...director.surface.pose}};
          director.pause();advance(100);const paused=director.inspect();
          director.destroy();return {loaded,played,change,before,after,paused,completions,diagnostics,pending:queue.size};
        }''')
        self.assertTrue(result['loaded']['ok'],result)
        self.assertTrue(result['played']['ok'],result)
        self.assertTrue(result['change']['ok'],result)
        self.assertEqual(result['completions'],['intro'],result)
        self.assertEqual(result['before']['state']['sceneId'],'next',result)
        self.assertEqual(result['before']['state']['timeMs'],0,result)
        self.assertEqual(result['after']['state']['status'],'playing',result)
        self.assertEqual(result['after']['state']['timeMs'],200,result)
        self.assertGreater(result['after']['pose']['scale'],result['before']['pose']['scale'],result)
        self.assertEqual(result['paused']['timeMs'],200,result)
        self.assertEqual(result['diagnostics'],[],result)
        self.assertEqual(result['pending'],0,result)
    def test_rate_change_from_skipped_gate_keeps_successor_camera_advancing(self):
        self.page.emulate_media(reduced_motion='no-preference')
        result=self.page.evaluate('''async()=>{
          const script=structuredClone(tour);
          script.capabilities=['condition:ready'];
          script.scenes=[
            {id:'intro',title:'Introduction',summary:'First scene',durationMs:1000,next:'next',cues:[
              {id:'gate',kind:'gate',at:200,conditionRef:'ready',timeoutMs:1000,instruction:'Ready?',onTimeout:'skip-scene'}]},
            {id:'next',title:'Close-up',summary:'Focus on the real control',durationMs:1000,cues:[
              {id:'camera',kind:'camera',at:0,durationMs:1000,target:'save',maxScale:2}]}
          ];
          let now=0,serial=0,change,resolve,calls=0;
          const queue=new Map(),scheduler={now:()=>now,request:fn=>{queue.set(++serial,fn);return serial;},cancel:id=>queue.delete(id)};
          function advance(ms){
            now+=ms;const pending=[...queue.values()];queue.clear();pending.forEach(fn=>fn());
          }
          window.director=sdk.createDirector({surface:options(),targets:{'app.save':()=>document.querySelector('#target')},scheduler,
            barriers:{enter(){calls++;return new Promise(r=>{resolve=r;});}}});
          const completions=[],diagnostics=[];
          director.on(event=>{
            if(event.type==='condition-skipped'){
              completions.push(event.sceneId);
              if(completions.length===1)change=director.setRate(2);
            }
            if(event.detail?.diagnostic)diagnostics.push(event.detail.diagnostic.code);
          });
          const loaded=director.load(script),played=director.play();
          advance(250);await Promise.resolve();
          const waiting=director.inspect();resolve({skipScene:true});
          await new Promise(r=>setTimeout(r,0));
          const before={state:director.inspect(),pose:{...director.surface.pose}};
          advance(100);
          const after={state:director.inspect(),pose:{...director.surface.pose}};
          director.pause();advance(100);const paused=director.inspect();
          director.destroy();return {loaded,played,change,before,after,paused,completions,diagnostics,waiting,calls,pending:queue.size};
        }''')
        self.assertTrue(result['loaded']['ok'],result)
        self.assertTrue(result['played']['ok'],result)
        self.assertTrue(result['change']['ok'],result)
        self.assertEqual(result['waiting']['status'],'waiting',result)
        self.assertEqual(result['calls'],1,result)
        self.assertEqual(result['completions'],['intro'],result)
        self.assertTrue(result['before']['state']['incomplete'],result)
        self.assertEqual(result['before']['state']['sceneId'],'next',result)
        self.assertEqual(result['before']['state']['timeMs'],0,result)
        self.assertEqual(result['after']['state']['status'],'playing',result)
        self.assertEqual(result['after']['state']['timeMs'],200,result)
        self.assertGreater(result['after']['pose']['scale'],result['before']['pose']['scale'],result)
        self.assertEqual(result['paused']['timeMs'],200,result)
        self.assertEqual(result['diagnostics'],[],result)
        self.assertEqual(result['pending'],0,result)
    def test_annotations_never_interpret_markup(self):
        self.prepare();self.page.evaluate('director.seek({timeMs:800})')
        note=self.page.locator('[data-director-overlay] [data-kind="annotation"]')
        self.assertIn('<img src=x',note.inner_text());self.assertEqual(note.locator('img').count(),0)
        self.assertEqual(self.page.locator('[data-director-overlay] [data-kind="cursor"]').get_attribute('aria-hidden'),'true')
    def test_pointer_and_keyboard_takeover_pause_at_current_position(self):
        self.prepare();self.page.evaluate('director.play()');self.page.wait_for_timeout(600)
        self.page.locator('#target').click();self.assertEqual(self.page.evaluate('director.inspect().status'),'paused')
        self.page.evaluate('director.play()');self.page.wait_for_timeout(80);self.page.keyboard.press('Escape');self.assertEqual(self.page.evaluate('director.inspect().status'),'paused')
    def test_missing_ambiguous_private_and_secret_targets_fail_closed(self):
        for definition in ["()=>null", "()=>[document.querySelector('#target')]", "{label:'Private',sensitivity:'private',resolve:()=>document.querySelector('#target')}", "{label:'Secret',sensitivity:'secret',resolve:()=>document.querySelector('#target')}"]:
            result=self.page.evaluate("(()=>{const d=sdk.createDirector({surface:options(),targets:{'app.save':"+definition+"}});const result=d.load(tour);d.destroy();return result})()")
            self.assertFalse(result['ok'],result)
        self.assertEqual(self.page.evaluate("sdk.createTargetRegistry({'app.save':{label:'Secret',sensitivity:'secret',resolve:()=>document.querySelector('#target')}}).catalog().length"),0)
    def test_hidden_target_is_not_silently_focused(self):
        self.page.locator('#target').evaluate("el=>el.style.visibility='hidden'")
        result=self.page.evaluate('()=>{const d=create();const r=d.load(tour);d.destroy();return r}')
        self.assertFalse(result['ok'])
    def test_target_replacement_and_explicit_invalidation_remeasure(self):
        self.prepare();self.page.evaluate('director.seek({timeMs:900})')
        original=self.page.evaluate('director.surface.pose')
        self.page.evaluate("()=>{const old=document.querySelector('#target'),next=old.cloneNode(true);next.style.left='620px';old.replaceWith(next);director.registry.invalidate();}")
        self.page.wait_for_timeout(60)
        updated=self.page.evaluate('director.surface.pose');self.assertNotEqual(original['x'],updated['x'])
        self.assertEqual(self.page.evaluate('director.inspect().status'),'paused')
    def test_reduced_motion_preserves_explanation_without_cursor_or_zoom(self):
        self.page.emulate_media(reduced_motion='reduce');self.prepare();self.page.evaluate('director.seek({timeMs:1000})')
        self.assertEqual(self.page.evaluate('director.surface.pose'),{'x':0,'y':0,'scale':1})
        self.assertEqual(self.page.locator('[data-kind="cursor"]').count(),0)
        self.assertEqual(self.page.evaluate('director.inspect().caption'),'Find Save.')
        self.assertEqual(self.page.locator('[data-kind="annotation"]').count(),1)
    def test_explicit_reduced_motion_survives_system_preference_changes(self):
        self.page.emulate_media(reduced_motion='no-preference')
        self.prepare()
        self.assertTrue(self.page.evaluate('director.seek({timeMs:1000}).ok'))
        original=self.page.evaluate('director.surface.pose')
        self.assertGreater(original['scale'],1)
        self.page.evaluate("""()=>{
          window.motionQuery=matchMedia('(prefers-reduced-motion: reduce)');
          window.motionChanges=[];
          motionQuery.addEventListener('change',event=>motionChanges.push(event.matches));
        }""")

        def assert_motion(reduced):
            state=self.page.evaluate('director.inspect()')
            self.assertEqual(state['reducedMotion'],reduced,state)
            self.assertEqual(state['status'],'paused',state)
            self.assertEqual(state['timeMs'],1000,state)
            self.assertEqual(state['caption'],'Find Save.')
            self.assertEqual(self.page.locator('[data-kind="annotation"]').count(),1)
            self.assertEqual(self.page.locator('[data-kind="cursor"]').count(),0 if reduced else 1)
            pose=self.page.evaluate('director.surface.pose')
            if reduced:
                self.assertEqual(pose,{'x':0,'y':0,'scale':1})
            else:
                for axis in ['x','y','scale']:
                    self.assertAlmostEqual(pose[axis],original[axis],delta=.02)

        def system_motion(value,events):
            self.page.emulate_media(reduced_motion=value)
            self.page.wait_for_function('expected=>motionChanges.length===expected.length && motionChanges.every((value,i)=>value===expected[i])',arg=events)

        self.assertTrue(self.page.evaluate('director.setReducedMotion(true).ok'))
        assert_motion(True)
        system_motion('reduce',[True])
        assert_motion(True)
        system_motion('no-preference',[True,False])
        assert_motion(True)  # An explicit request is not cancelled by the OS.
        self.assertTrue(self.page.evaluate('director.setReducedMotion(false).ok'))
        assert_motion(False)

        system_motion('reduce',[True,False,True])
        assert_motion(True)
        self.assertTrue(self.page.evaluate('director.setReducedMotion(false).ok'))
        assert_motion(True)  # An explicit opt-out cannot override OS reduction.
        system_motion('no-preference',[True,False,True,False])
        assert_motion(False)
        self.assertEqual(self.page.evaluate('clicks'),0)
        self.page.evaluate('director.destroy()')

    def test_hidden_page_does_not_auto_resume_or_fast_forward(self):
        self.prepare();self.page.evaluate('director.play()');self.page.wait_for_timeout(80)
        self.page.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))")
        self.assertFalse(self.page.evaluate('director.play().ok'));position=self.page.evaluate('director.inspect().timeMs')
        self.page.wait_for_timeout(100);self.page.evaluate("delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))")
        self.assertEqual(self.page.evaluate('director.inspect().timeMs'),position)
        self.assertNotEqual(self.page.evaluate('director.inspect().status'),'playing')
    def test_stop_destroy_and_recreate_remove_owned_overlays(self):
        self.prepare();self.page.evaluate('director.seek({timeMs:1000});director.stop()')
        self.assertEqual(self.page.locator('[data-cue]').count(),0)
        self.page.evaluate('director.destroy();director.destroy()');self.assertEqual(self.page.locator('[data-director-overlay]').count(),0)
        self.assertEqual(self.page.locator('#scene').evaluate('(el)=>el.style.transform'),'')
        self.page.evaluate('()=>{for(let i=0;i<30;i++){const d=create();if(!d.load(tour).ok)throw new Error("prepare failed");d.seek({timeMs:800});d.destroy();}}')
        self.assertEqual(self.page.locator('[data-director-overlay]').count(),0)
    def test_geometry_is_cached_between_steady_frames(self):
        self.prepare();self.page.evaluate('director.play()');self.page.wait_for_timeout(700)
        before=self.page.evaluate('director.inspect().geometryReads');self.page.wait_for_timeout(250)
        after=self.page.evaluate('director.inspect().geometryReads');self.assertLessEqual(after-before,1)
    def test_dynamic_target_keeps_camera_advancing_and_completion_cleans_up(self):
        self.prepare()
        self.page.evaluate("window.diagnostics=[];director.on(event=>{if(event.detail?.diagnostic)window.diagnostics.push(event.detail.diagnostic)})")
        result=self.page.evaluate('director.play()')
        self.assertTrue(result['ok'],result)
        self.page.evaluate("window.mover=setInterval(()=>{document.querySelector('#target').style.left=(480+Math.sin(performance.now()/100)*10)+'px';director.registry.invalidate()},16)")
        # Require sustained progress within a deadline, not a particular first-rAF latency.
        self.page.wait_for_function('director.inspect().timeMs > 150', polling=50, timeout=2000)
        before=self.page.evaluate('director.inspect().timeMs')
        self.page.wait_for_function('(before)=>director.inspect().timeMs > before+150', arg=before, polling=50, timeout=2000)
        state=self.page.evaluate('director.inspect()')
        details={'play':result,'state':state,'diagnostics':self.page.evaluate('window.diagnostics')}
        pose=self.page.evaluate('director.surface.pose')
        self.assertEqual(state['status'],'playing',details)
        self.assertGreater(state['timeMs'],before+150,details)
        self.assertLess(state['timeMs'],4500,details)
        self.assertGreater(pose['scale'],1.01,details)
        self.page.evaluate('clearInterval(mover);director.pause()')
        result=self.page.evaluate("async()=>{const pending=director.waitForCompletion(director.inspect().runId);director.stop();return await pending}")
        self.assertEqual(result['status'],'cancelled')
    def test_native_controls_keyboard_transcript_and_cleanup(self):
        self.prepare();self.page.evaluate("window.controls=sdk.mountControls(director,document.querySelector('#controls'))")
        self.page.locator('[data-command="play"]').press('Space');self.page.wait_for_timeout(120)
        self.assertEqual(self.page.evaluate('director.inspect().status'),'playing')
        self.page.locator('[data-command="play"]').press('Enter');self.assertEqual(self.page.evaluate('director.inspect().status'),'paused')
        self.page.locator('[data-director-controls] summary').click()
        self.assertIn('Find Save.',self.page.locator('[data-director-controls] details').inner_text())
        self.page.locator('#input').focus();self.page.keyboard.type('A space remains input');self.assertEqual(self.page.locator('#input').input_value(),'A space remains input')
        self.page.evaluate('controls.destroy();controls.destroy()');self.assertEqual(self.page.locator('[data-director-controls]').count(),0)
    def test_controls_are_not_allowed_inside_transformed_scene(self):
        self.prepare();self.assertEqual(self.page.evaluate("(()=>{try{sdk.mountControls(director,document.querySelector('#scene'))}catch(e){return e.diagnostic.code}})()"),'CONTROLS_SURFACE')
    def test_transcript_remains_readable_when_initial_target_is_missing(self):
        self.page.evaluate("window.director=create();document.querySelector('#target').remove();director.load(tour);window.controls=sdk.mountControls(director,document.querySelector('#controls'))")
        self.page.locator('[data-director-controls] summary').click();self.assertIn('Find Save.',self.page.locator('[data-director-controls] details').inner_text())
    def test_prior_route_targets_can_unmount_after_scene_completion(self):
        self.page.evaluate("""() => {
          const second=document.createElement('button');second.id='second';second.textContent='New route';
          second.style.cssText='position:absolute;left:240px;top:160px;width:100px;height:60px';
          document.querySelector('#scene').append(second);
          const script=structuredClone(tour);script.targets.second={ref:'app.second'};
          script.scenes[0].durationMs=150;script.scenes[0].next='second';
          script.scenes[0].cues=[{id:'first-focus',kind:'camera',at:0,durationMs:100,target:'save',maxScale:2}];delete script.scenes[0].narration;
          script.scenes.push({id:'second',title:'Second',summary:'New route',durationMs:2000,cues:[{id:'second-focus',kind:'camera',at:0,durationMs:100,target:'second',maxScale:2}]});
          window.director=sdk.createDirector({surface:options(),targets:{'app.save':()=>document.querySelector('#target'),'app.second':()=>document.querySelector('#second')}});
          if(!director.load(script).ok)throw new Error('load failed');
          director.on(event=>{if(event.type==='scene-completed'&&event.sceneId==='intro')document.querySelector('#target').remove()});
          director.play();
        }""")
        self.page.wait_for_timeout(500)
        state=self.page.evaluate('director.inspect()')
        self.assertEqual(state['sceneId'],'second',state)
        self.assertEqual(state['status'],'playing',state)
    def test_unsupported_mode_preserves_current_script(self):
        self.prepare()
        result=self.page.evaluate("()=>{const bad=structuredClone(tour);bad.modes=['guide'];return director.load(bad)}")
        self.assertFalse(result['ok'])
        self.assertTrue(self.page.evaluate('director.play().ok'))
    def test_unregistered_reference_preserves_current_script(self):
        self.prepare();result=self.page.evaluate("()=>{const bad=structuredClone(tour);bad.targets.save.ref='missing';return director.load(bad)}")
        self.assertFalse(result['ok']);self.assertEqual(self.page.evaluate('director.inspect().sceneId'),'intro')

if __name__=='__main__':unittest.main(verbosity=2)
