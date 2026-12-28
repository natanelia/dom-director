"""End-to-end checks against the staged public SDK site, not the old prototype."""
import os,json,threading,unittest,time,math,sys
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from dom_director_browser_trace import trace_transport

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
class PublicSDKTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(ROOT/'site-dist')))
        cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True);cls.thread.start()
        cls.p=sync_playwright().start();cls.browser=getattr(cls.p,os.environ.get('BROWSER_ENGINE','chromium')).launch()
        cls.url=f'http://127.0.0.1:{cls.server.server_port}/'
    @classmethod
    def tearDownClass(cls):
        cls.browser.close();cls.p.stop();cls.server.shutdown();cls.server.server_close();cls.thread.join()
    def setUp(self):
        self.page=self.browser.new_page(viewport={'width':1440,'height':1100});self.errors=[];self.requests=[]
        self.page.on('pageerror',lambda e:self.errors.append(str(e)));self.page.on('request',lambda r:self.requests.append(r.url))
        self.page.add_init_script("""(()=>{const Original=window.Audio;window.testAudio=[];window.Audio=function(...args){const a=new Original(...args);testAudio.push(a);return a;};})();""")
        self.page.goto(self.url+'?example=orbit');self.page.wait_for_function("document.querySelector('#stage').dataset.runtime==='sdk'")
    def tearDown(self):
        self.page.close();self.assertEqual(self.errors,[])
    def position(self):return float(self.page.locator('#seek').input_value())
    def progress(self,entry):
        self.page.locator(entry).click();start=time.monotonic();previous=0;first=None
        while time.monotonic()-start<2.5:
            self.page.wait_for_timeout(50);position=self.position();elapsed=time.monotonic()-start
            state=self.page.locator('#stage').get_attribute('data-status')
            self.assertTrue(math.isfinite(position));self.assertGreaterEqual(position,previous-.02)
            self.assertLessEqual(position,elapsed+.35,'Playback outran elapsed time')
            self.assertLess(position,3);self.assertIn(state,('playing','buffering'))
            self.assertEqual(self.page.locator('#stage').get_attribute('data-scene'),'overview')
            if first is None and position>.1:first=position
            elif first is not None and position>first+.2:return position
            previous=position
        self.fail(f'Playback did not sustain progress within 2.5s: {position}, {state}')
    def mode(self,value):
        self.page.locator('[data-mode="'+value+'"]').click()
        self.page.wait_for_function("mode=>document.querySelector('#stage').dataset.mode===mode",arg=value)
        self.page.wait_for_function("!document.querySelector('[data-mode]').disabled")
    def handoff(self):
        self.page.locator('[data-scene="handoff"]').click()
        self.page.wait_for_function("document.querySelector('#stage').dataset.state==='waiting'",timeout=6000)
    def test_default_is_network_silent_except_same_origin_modules(self):
        self.assertFalse([r for r in self.requests if not r.startswith(self.url)])
        self.assertFalse([r for r in self.requests if '.mp3' in r])
        self.assertEqual(self.page.locator('.chapter-button').count(),6)
        self.assertEqual(self.page.locator('#stage').get_attribute('data-status'),'ready')
    def test_every_play_entry_advances_without_jumping(self):
        for entry in ['#hero-play','#stage-play','#play','#footer-play']:
            self.page.goto(self.url+'?example=orbit');self.page.wait_for_function("document.querySelector('#stage').dataset.runtime==='sdk'")
            self.progress(entry)
            with trace_transport(self.page):
                self.page.locator('#play').click()
                before=self.position()
                self.page.wait_for_timeout(200)
                self.assertAlmostEqual(self.position(),before,delta=.03)
    def test_complete_watch_traverses_all_scenes_without_approving(self):
        self.page.locator('#stage-play').click()
        self.page.wait_for_function("document.querySelector('#stage').dataset.status==='completed'",timeout=70000)
        self.assertEqual(self.page.locator('#stage').get_attribute('data-scene'),'outro')
        self.assertGreater(self.position(),45);self.assertLess(self.position(),46)
        self.assertEqual(self.page.locator('#flag-count').inner_text(),'01')
    def test_opted_in_audio_continues_across_scene_boundary(self):
        self.page.locator('#sound').click();self.page.locator('#stage-play').click()
        self.page.wait_for_function("document.querySelector('#stage').dataset.scene==='signal'",timeout=15000)
        self.page.wait_for_timeout(600)
        self.assertEqual(self.page.locator('#stage').get_attribute('data-clock'),'audio')
        self.assertEqual(self.page.evaluate('testAudio.length'),1)
        self.assertLess(self.position(),11)
    def test_camera_animates_without_changing_scene_layout(self):
        chapter=self.page.locator('.chapter-button[data-scene="signal"]')
        chapter.scroll_into_view_if_needed()
        before=self.page.locator('#scene').evaluate('el=>[el.offsetWidth,el.offsetHeight]')
        # The chapter handler sets the initial transform synchronously. Capture
        # it on the same click, then let the frame observer record the endpoint
        # before returning, even when WebKit is slow to paint the first frame.
        chapter.evaluate("""chapter => {
          const scene = document.querySelector('#scene'), stage = document.querySelector('#stage');
          const seek = document.querySelector('#seek');
          const pan = window.cameraPan = {frames: [], done: false};
          function sample() {
            if (stage.dataset.scene === 'signal') {
              pan.frames.push([+seek.value, scene.style.transform, [scene.offsetWidth, scene.offsetHeight]]);
              if (+seek.value >= 8.2) {
                pan.done = true;
                return;
              }
            }
            requestAnimationFrame(sample);
          }
          chapter.addEventListener('click', sample, {once: true});
        }""")
        chapter.click()
        self.page.wait_for_function("cameraPan.done")
        frames = self.page.evaluate('cameraPan.frames')
        self.assertGreaterEqual(len({transform for _, transform, _ in frames}), 3, frames)
        for _, _, size in frames:
            self.assertEqual(size, before)
        self.assertEqual(before, self.page.locator('#scene').evaluate('el=>[el.offsetWidth,el.offsetHeight]'))
        self.assertEqual(self.page.locator('#flag-count').inner_text(),'01')
    def test_cursor_remains_visible_through_actual_orbit_camera_pans(self):
        script=json.loads(self.page.locator('#script-json').text_content())
        scenes={};start=0
        for scene in script['scenes']:
            scenes[scene['id']]={**scene,'startMs':start};start+=scene['durationMs']
        target_selectors={'overview':'#scene','metrics':'#metrics-target','routes':'#map-target',
                          'review':'#review-target','approve':'#approve-route'}
        self.page.locator('#stage').scroll_into_view_if_needed()

        def sample(scene_id,local_ms):
            # Sample on 10 ms boundaries. Round up so the first sample
            # cannot accidentally land in the preceding scene.
            at=math.ceil((scenes[scene_id]['startMs']+local_ms)/10)*10
            cue=[cue for cue in scenes[scene_id]['cues'] if cue['kind']=='cursor' and cue['at']<=local_ms][-1]
            frame=self.page.locator('#seek').evaluate('''(field, {at,target}) => {
              field.value=String(at/1000);field.dispatchEvent(new Event('input',{bubbles:true}));
              const stage=document.querySelector('#stage'),box=stage.getBoundingClientRect();
              const destination=document.querySelector(target).getBoundingClientRect();
              const nodes=document.querySelectorAll('[data-director-overlay] [data-kind="cursor"]');
              const node=nodes[0],rect=node?.getBoundingClientRect(),style=node?getComputedStyle(node):null;
              const matrix=style?new DOMMatrix(style.transform):null;
              return {sceneId:stage.dataset.scene,status:stage.dataset.status,timeMs:Number(field.value)*1000,
                count:nodes.length,visible:!!rect&&rect.width>0&&rect.height>0&&style.display!=='none'&&
                  style.visibility==='visible'&&Number(style.opacity)>0,
                inside:!!rect&&rect.left>=box.left-2&&rect.right<=box.right+2&&
                  rect.top>=box.top-2&&rect.bottom<=box.bottom+2,
                point:matrix?{x:matrix.e-box.left,y:matrix.f-box.top}:null,
                target:{x:destination.x+destination.width/2-box.left,y:destination.y+destination.height/2-box.top},
                camera:document.querySelector('#scene').style.transform,
                toast:document.querySelector('#toast').textContent};
            }''',{'at':at,'target':target_selectors[cue['target']]})
            self.assertEqual(frame['sceneId'],scene_id,frame)
            self.assertEqual(frame['status'],'paused',frame)
            self.assertAlmostEqual(frame['timeMs'],at,delta=.01,msg=str(frame))
            self.assertEqual(frame['count'],1,frame)
            self.assertTrue(frame['visible'],frame)
            self.assertTrue(frame['inside'],'The cursor left the visible stage during a pan: '+str(frame))
            self.assertTrue(all(math.isfinite(value) for value in frame['point'].values()),frame)
            return frame

        def distance(a,b):
            return math.hypot(a['point']['x']-b['point']['x'],a['point']['y']-b['point']['y'])

        def transition(previous,current):
            before=sample(previous,scenes[previous]['durationMs']-20)
            frames=[sample(current,at) for at in [0,150,450,750,880,900,1050,1200]]
            self.assertLess(distance(before,frames[0]),1,'The cursor jumped at the scene boundary.')
            self.assertNotEqual(frames[0]['camera'],frames[-1]['camera'])
            self.assertNotEqual(frames[0]['camera'],frames[2]['camera'])
            self.assertGreater(distance(frames[0],frames[2]),1,
                               'The cursor waited while the camera panned during the first 900 ms.')
            self.assertGreater(distance(frames[1],frames[3]),1,
                               'The cursor must keep travelling before the original arrival cue.')
            self.assertLess(distance(frames[4],frames[5]),40,'The cursor jumped when its next cue became active.')
            travel=next(cue for cue in scenes[current]['cues'] if cue['id']=='cursor.travel.'+current)
            arrival=sample(current,travel['at']+travel['durationMs'])
            self.assertLess(distance(arrival,{'point':arrival['target']}),1,
                            'The cursor did not reach its actual target at the end of the travel cue.')
            return frames[2]

        remembered=transition('signal','story')
        # Observe the actual playing transport on animation frames as well as
        # exact seeks. A transient missing pointer must not escape between seeks.
        story=scenes['story']
        camera=next(cue for cue in story['cues'] if cue['kind']=='camera')
        cursor_at=next(cue['at'] for cue in story['cues'] if cue['id']=='cursor.story')
        camera_end=camera['at']+camera['durationMs']
        completed_at=camera_end+50
        sample('signal',scenes['signal']['durationMs']-20)
        chapter=self.page.locator('.chapter-button[data-scene="story"]')
        chapter.scroll_into_view_if_needed()
        self.page.evaluate('''endMs => {
          const run=window.cursorPanRun={done:false,error:null,frames:[]};
          const deadline=performance.now()+6000;
          function observe(){
            const stage=document.querySelector('#stage');
            if(performance.now()>deadline){run.error='Playback did not finish its camera pan';run.done=true;return;}
            if(stage.dataset.status==='error'){run.error=document.querySelector('#toast').textContent;run.done=true;return;}
            if(stage.dataset.scene==='story'&&stage.dataset.status==='playing'){
              const box=stage.getBoundingClientRect();
              const nodes=document.querySelectorAll('[data-director-overlay] [data-kind="cursor"]');
              const node=nodes[0],rect=node?.getBoundingClientRect(),style=node?getComputedStyle(node):null;
              const matrix=style?new DOMMatrix(style.transform):null;
              const timeMs=Number(document.querySelector('#seek').value)*1000;
              run.frames.push({timeMs,cue:node?.dataset.cue||null,count:nodes.length,
                visible:!!rect&&rect.width>0&&rect.height>0&&style.display!=='none'&&
                  style.visibility==='visible'&&Number(style.opacity)>0,
                inside:!!rect&&rect.left>=box.left-2&&rect.right<=box.right+2&&
                  rect.top>=box.top-2&&rect.bottom<=box.bottom+2,
                point:matrix?{x:matrix.e-box.left,y:matrix.f-box.top}:null,
                camera:document.querySelector('#scene').style.transform});
              if(timeMs>=endMs){run.done=true;return;}
            }
            requestAnimationFrame(observe);
          }
          requestAnimationFrame(observe);
        }''',story['startMs']+completed_at)
        chapter.click()
        self.page.wait_for_function('window.cursorPanRun.done',timeout=8000)
        playback=self.page.evaluate('window.cursorPanRun')
        self.assertIsNone(playback['error'],playback)
        local_times=[frame['timeMs']-story['startMs'] for frame in playback['frames']]
        # Cover pointer travel, arrival during the pan, and the settled view.
        self.assertTrue(any(0<=at<cursor_at for at in local_times),playback)
        self.assertTrue(any(cursor_at<=at<camera_end for at in local_times),playback)
        self.assertGreaterEqual(local_times[-1],completed_at,playback)
        self.assertGreaterEqual(len({frame['camera'] for frame in playback['frames']}),3,playback)
        early=[frame for frame in playback['frames'] if frame['cue']=='cursor.travel.story']
        self.assertGreater(len(early),2,playback)
        arrivals=[frame for frame in playback['frames'] if frame['cue']=='cursor.story']
        self.assertTrue(arrivals,playback)
        self.assertGreaterEqual(arrivals[0]['timeMs']-story['startMs'],cursor_at-.5,
                                'The range input still showed travel after the pointer arrived.')
        self.assertTrue(any(frame['camera']!=early[0]['camera'] and distance(early[0],frame)>1
                            for frame in early[1:]),
                        'Live playback kept the cursor still while the camera was panning: '+str(early))
        for frame in playback['frames']:
            self.assertEqual(frame['count'],1,frame)
            self.assertTrue(frame['visible'],frame)
            self.assertTrue(frame['inside'],frame)
            self.assertTrue(all(math.isfinite(value) for value in frame['point'].values()),frame)
        self.page.locator('#play').click()
        transition('story','handoff')
        # Watch resolves its real condition gate through playback. Do not remove
        # the gate, approve the fixture, or silently bypass a failed seek.
        self.page.locator('.chapter-button[data-scene="handoff"]').click()
        self.page.wait_for_function('''start => document.querySelector('#stage').dataset.status==='playing'&&
            Number(document.querySelector('#seek').value)*1000>start+1800''',
            arg=scenes['handoff']['startMs'],timeout=6000)
        self.page.locator('#play').click()
        transition('handoff','possibility')
        transition('possibility','outro')
        sample('outro',2000)  # The pointer persists after the explicit outro travel cue ends.
        self.assertLess(distance(remembered,sample('story',450)),.2)
        self.assertEqual(self.page.locator('#flag-count').inner_text(),'01')
        self.page.locator('#motion-toggle').click()
        self.assertEqual(self.page.locator('#stage').get_attribute('data-status'),'paused')
        self.assertEqual(self.page.locator('[data-director-overlay] [data-kind="cursor"]').count(),0)
        self.assertTrue(self.page.locator('#caption').is_visible())
        self.page.locator('#motion-toggle').click()
        sample('outro',600)
        self.page.locator('#exit-tour').click()
        self.assertEqual(self.page.locator('[data-director-overlay] [data-kind="cursor"]').count(),0)
    def test_try_waits_for_actual_user_and_does_not_undo_approval(self):
        self.mode('try');self.handoff();self.assertEqual(self.page.locator('#flag-count').inner_text(),'01')
        self.page.locator('#approve-route').click();self.page.wait_for_function("document.querySelector('#stage').dataset.state==='playing'")
        self.assertEqual(self.page.locator('#flag-count').inner_text(),'00')
        self.page.locator('#restart').click();self.assertEqual(self.page.locator('#flag-count').inner_text(),'00')
        self.page.locator('#reset-fixture').click();self.page.wait_for_function("document.querySelector('#flag-count').textContent==='01'")
    def test_guide_requires_explicit_continuation(self):
        self.mode('guide')
        self.page.locator('#seek').evaluate('(el)=>{el.value="6.8";el.dispatchEvent(new Event("input",{bubbles:true}));}')
        self.page.locator('#play').click();self.page.locator('#next-step').wait_for(state='visible')
        self.assertEqual(self.page.locator('#stage').get_attribute('data-scene'),'overview')
        self.page.locator('#next-step').click();self.page.wait_for_function("document.querySelector('#stage').dataset.scene==='signal'")
    def test_scrubbing_cannot_skip_an_unresolved_checkpoint(self):
        self.mode('try');self.page.locator('#seek').evaluate('(el)=>{el.value="44";el.dispatchEvent(new Event("input",{bubbles:true}));}')
        self.assertNotEqual(self.page.locator('#stage').get_attribute('data-scene'),'outro')
        self.assertEqual(self.page.locator('#flag-count').inner_text(),'01')
    def test_media_is_opt_in_and_bad_end_does_not_finish_tour(self):
        self.page.locator('#sound').click();before=self.progress('#stage-play')
        self.assertEqual(self.page.locator('#stage').get_attribute('data-clock'),'audio')
        self.assertTrue(any('.mp3' in r for r in self.requests))
        self.page.evaluate("""()=>{const a=testAudio.at(-1);Object.defineProperty(a,'ended',{get:()=>true});Object.defineProperty(a,'duration',{get:()=>0});a.dispatchEvent(new Event('ended'));}""")
        self.page.wait_for_timeout(250);self.assertLess(self.position(),before+.8)
        self.assertEqual(self.page.locator('#stage').get_attribute('data-clock'),'text')
    def test_mobile_reduced_motion_keeps_real_task_reachable(self):
        self.page.set_viewport_size({'width':390,'height':844});self.page.emulate_media(reduced_motion='reduce');self.mode('try');self.handoff()
        self.assertFalse(self.page.evaluate('document.documentElement.scrollWidth>innerWidth'))
        self.page.locator('#approve-route').click();self.assertEqual(self.page.locator('#flag-count').inner_text(),'00')
        self.assertEqual(self.page.locator('#stage').get_attribute('data-reduced-motion'),'true')
        self.page.keyboard.press('Escape');self.assertEqual(self.page.locator('#stage').get_attribute('data-state'),'paused')
    def test_canonical_export_and_transcript_remain_accessible(self):
        self.page.locator('#script-open').press('Enter')
        panel = self.page.get_by_role('region', name='Tour JSON', exact=True)
        self.page.locator('#download-script').press('Tab')
        self.assertTrue(panel.evaluate('el => el === document.activeElement'))
        self.page.keyboard.press('PageDown')
        self.page.wait_for_function("document.querySelector('#script-json').scrollTop > 0")
        script = json.loads(panel.inner_text())
        self.assertEqual(script['schemaVersion'], '0.1.0-draft.1')
        self.assertEqual(len(script['scenes']), 6)
        self.page.keyboard.press('Escape');self.assertTrue(self.page.locator('#script-open').evaluate('el=>el===document.activeElement'))
        self.page.locator('#transcript-toggle').click();self.assertEqual(self.page.locator('#transcript button').count(),6)
    def test_persisted_navigation_keeps_orbit_paused_and_usable(self):
        self.progress('#stage-play')
        self.page.evaluate("dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))")
        self.page.wait_for_function("document.querySelector('#stage').dataset.status==='paused'")
        before=self.position()
        self.page.evaluate("dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))")
        self.page.wait_for_timeout(200)
        self.assertAlmostEqual(self.position(),before,delta=.03)
        self.page.locator('#play').click()
        self.page.wait_for_function("p=>Number(document.querySelector('#seek').value)>p+.15",arg=before)
    def test_browser_back_returns_a_working_demo(self):
        self.page.locator('a[href="./agent.html"]').click()
        self.page.wait_for_function("document.querySelector('#catalog')?.textContent.includes('app.reports')")
        self.page.go_back()
        self.page.wait_for_function("document.querySelector('#stage')?.dataset.runtime==='sdk'")
        self.progress('#hero-play')
    def agent(self):
        self.page.goto(self.url+'agent.html');self.page.wait_for_function("document.querySelector('#catalog').textContent.includes('app.reports')")
    def validate_review_load(self):
        self.page.locator('#validate').click();self.page.wait_for_function("document.querySelector('#agent-message').textContent.startsWith('Valid static plan')")
        self.page.locator('#reviewed-script').check();self.page.locator('#load-script').click()
        self.page.wait_for_function("document.querySelector('#agent-message').textContent.startsWith('Reviewed script loaded')")
    def wait_for_agent_play(self):
        self.page.wait_for_function("JSON.parse(document.querySelector('#command-log').textContent).at(-1)?.command==='play'")
        last=json.loads(self.page.locator('#command-log').inner_text())[-1]
        self.assertTrue(last['ok'],last)
    def test_agent_drafts_from_catalog_and_requires_review(self):
        self.agent();self.page.locator('#private-title').fill('SYNTHETIC_PRIVATE_VALUE');self.page.locator('#secret').fill('SYNTHETIC_SECRET')
        self.page.locator('#discover').click()
        self.page.wait_for_function("JSON.parse(document.querySelector('#command-log').textContent).at(-1)?.command==='discoverTargets'")
        catalog=self.page.locator('#catalog').inner_text();self.assertNotIn('app.secret',catalog);self.assertNotIn('SYNTHETIC_',catalog)
        self.page.locator('#draft').click();self.page.wait_for_function("document.querySelector('#agent-script').value.includes('catalog-authored-tour')")
        self.page.locator('#load-script').click();self.page.wait_for_function("document.querySelector('#agent-message').textContent.startsWith('CAPABILITY_DENIED')")
        self.validate_review_load();self.page.locator('#agent-play').click();self.wait_for_agent_play()
        self.assertEqual(self.page.locator('#action-count').inner_text(),'0 clicks')
    def test_agent_review_never_grants_application_actions(self):
        self.agent();self.page.locator('#denied-action').click();self.validate_review_load();self.page.locator('#agent-play').click()
        self.page.wait_for_function("document.querySelector('#agent-message').textContent.includes('CAPABILITY_DENIED')")
        self.assertEqual(self.page.locator('#action-count').inner_text(),'0 clicks')
    def test_agent_missing_target_is_not_replaced_automatically(self):
        self.agent();self.page.locator('#draft').click();self.page.wait_for_function("document.querySelector('#agent-script').value.includes('catalog-authored-tour')")
        self.page.locator('#validate').click();self.page.wait_for_function("document.querySelector('#agent-message').textContent.startsWith('Valid static plan')")
        self.page.locator('#reviewed-script').check();self.page.locator('#remove-target').click();self.page.locator('#load-script').click()
        self.page.wait_for_function("document.querySelector('#agent-message').textContent.includes('PREPARE_FAILED')")
        self.assertEqual(self.page.locator('#reports').count(),0);self.assertEqual(self.page.locator('#action-count').inner_text(),'0 clicks')
    def test_persisted_agent_navigation_requires_fresh_review(self):
        self.agent();self.page.locator('#draft').click()
        self.page.wait_for_function("document.querySelector('#agent-script').value.includes('catalog-authored-tour')")
        self.validate_review_load();self.page.locator('#agent-play').click();self.wait_for_agent_play()
        self.page.evaluate("dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))")
        self.assertFalse(self.page.locator('#reviewed-script').is_checked())
        self.page.locator('#agent-play').click()
        self.page.wait_for_function("document.querySelector('#agent-message').textContent.startsWith('CAPABILITY_DENIED')")
        self.validate_review_load();self.page.locator('#agent-play').click();self.wait_for_agent_play()
        self.page.locator('#agent-stop').click()
        self.page.wait_for_function("document.querySelector('#agent-message').textContent.startsWith('Agent stopped')")
if __name__=='__main__':unittest.main(verbosity=2)
