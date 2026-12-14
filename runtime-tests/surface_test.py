"""Browser surface integration regressions."""
import unittest
from harness import BrowserFixture

class SurfaceTests(BrowserFixture):
    def test_focus_hit_testing_layout_and_restore(self):
        before=self.page.locator('#scene').evaluate('(el)=>[el.offsetWidth,el.offsetHeight]')
        self.page.evaluate('window.camera=sdk.createCamera(options())')
        self.page.evaluate('camera.focus(document.querySelector("#target"),{durationMs:0})')
        self.page.locator('#target').click();self.assertEqual(self.page.evaluate('clicks'),1)
        self.assertEqual(before,self.page.locator('#scene').evaluate('(el)=>[el.offsetWidth,el.offsetHeight]'))
        self.assertFalse(self.page.locator('#overlay').evaluate('(el)=>getComputedStyle(el).transform!=="none"'))
        self.page.evaluate('camera.destroy();camera.destroy()')
        self.assertEqual(self.page.locator('#scene').evaluate('(el)=>el.style.transform'),'')
    def test_offsets_border_and_round_trip(self):
        value=self.page.evaluate('''() => {
          const c=sdk.createCamera(options());c.surface.apply({x:-90,y:-40,scale:2});
          const m=c.surface.snapshot([document.querySelector('#target')]);
          const b=m.bounds[0].rect, p=sdk.project(b,c.surface.pose,m.origin), actual=document.querySelector('#target').getBoundingClientRect();
          c.destroy();return {b,dx:p.x-actual.x,dy:p.y-actual.y};
        }''')
        self.assertAlmostEqual(value['dx'],0);self.assertAlmostEqual(value['dy'],0)
        self.assertAlmostEqual(value['b']['x'],480);self.assertAlmostEqual(value['b']['y'],240)
    def test_interruption_and_abort_leave_current_pose(self):
        self.page.evaluate('()=>{window.camera=sdk.createCamera(options());window.first=camera.focus(document.querySelector("#target"),{durationMs:700});}')
        self.page.wait_for_timeout(150)
        result=self.page.evaluate('''async()=>{const before=camera.surface.pose;window.abort=new AbortController();const next=camera.reset({durationMs:700,signal:abort.signal});const after=camera.surface.pose;abort.abort();return {before,after,first:await first,next:await next};}''')
        self.assertEqual(result['before'],result['after']);self.assertEqual(result['first']['status'],'interrupted');self.assertEqual(result['next']['status'],'interrupted')
    def test_external_portal_and_top_layer_are_overlay_targets(self):
        self.page.evaluate('window.camera=sdk.createCamera(options())')
        self.page.evaluate('camera.focus(document.querySelector("#portal"),{durationMs:0});document.querySelector("#dialog").showModal()')
        self.assertEqual(self.page.evaluate('camera.surface.snapshot([document.querySelector("#modal-target")]).bounds[0].space'),'client')
        self.page.evaluate('document.querySelector("#dialog").close();document.querySelector("#popover").showPopover()')
        self.assertEqual(self.page.evaluate('camera.surface.snapshot([document.querySelector("#popover")]).bounds[0].space'),'client')
    def test_fixed_sticky_and_transform_preflight(self):
        for css in ('position:fixed','position:sticky','transform:rotate(15deg)'):
            self.page.evaluate('(css)=>{document.querySelector("#target").style.cssText=css}',css)
            if css.startswith('transform'):
                self.page.evaluate('document.querySelector("#viewport").style.transform="rotate(15deg)"')
            self.assertEqual(self.page.evaluate('(()=>{const c=sdk.createCamera(options());const kind=c.surface.kind;c.destroy();return kind})()'),'overlay-only')
    def test_positioned_opt_in_preserves_preflight_and_skips_descendant_style_reads(self):
        cases = [
            (12, False, None, 'managed-dom', None),
            (12, True, None, 'managed-dom', None),
            (12, False, 'fixed', 'overlay-only', 'POSITIONED_DESCENDANT'),
            (12, False, 'sticky', 'overlay-only', 'POSITIONED_DESCENDANT'),
            (12, True, 'fixed', 'managed-dom', None),
            (12, True, 'sticky', 'managed-dom', None),
            (10000, False, None, 'managed-dom', None),
            (10000, True, None, 'managed-dom', None),
            (10001, False, None, 'overlay-only', 'PREFLIGHT_LIMIT'),
            (10001, True, None, 'overlay-only', 'PREFLIGHT_LIMIT'),
        ]
        for count, allow, positioned, kind, warning in cases:
            with self.subTest(count=count, allow=allow, positioned=positioned):
                result=self.page.evaluate('''({count,allow,positioned})=>{
                  const opts=options(), scene=opts.scene, group=document.createElement('div');
                  for(let i=1;i<count;i++){
                    const child=document.createElement('div');
                    if(i===3&&positioned)child.style.position=positioned;
                    group.append(child);
                  }
                  scene.replaceChildren(group);
                  const originalStyle=scene.style.cssText, original=window.getComputedStyle;
                  let reads=0,surface;
                  window.getComputedStyle=function(element,...args){
                    if(element!==scene&&scene.contains(element))reads++;
                    return original.call(this,element,...args);
                  };
                  try{surface=sdk.createSurface({...opts,allowPositioned:allow});}
                  finally{window.getComputedStyle=original;}
                  const result={kind:surface.kind,warning:surface.warnings[0]?.code??null,reads};
                  try{surface.apply({x:10,y:20,scale:2});}
                  finally{surface.destroy();surface.destroy();}
                  result.restored=scene.style.cssText===originalStyle&&scene.firstElementChild===group&&
                    scene.querySelectorAll('*').length===count;
                  return result;
                }''',{'count':count,'allow':allow,'positioned':positioned})
                self.assertEqual(result['kind'],kind,result)
                self.assertEqual(result['warning'],warning,result)
                self.assertTrue(result['restored'],result)
                if allow:self.assertEqual(result['reads'],0,result)
    def test_positioned_opt_in_does_not_bypass_transform_or_overlay_policy(self):
        result=self.page.evaluate('''()=>{
          const opts=options();
          opts.viewport.style.transform='rotate(15deg)';
          const transformed=sdk.createSurface({...opts,allowPositioned:true});
          const fallback={kind:transformed.kind,warning:transformed.warnings[0]?.code};
          transformed.destroy();opts.viewport.style.transform='';
          const overlay=sdk.createSurface({...opts,allowPositioned:true,kind:'overlay-only'});
          try{overlay.apply({x:10,y:20,scale:2});
            return {fallback,kind:overlay.kind,pose:overlay.pose,warnings:overlay.warnings};}
          finally{overlay.destroy();}
        }''')
        self.assertEqual(result['fallback'],{'kind':'overlay-only','warning':'UNSUPPORTED_TRANSFORM'})
        self.assertEqual(result['kind'],'overlay-only')
        self.assertEqual(result['pose'],{'x':0,'y':0,'scale':1})
        self.assertEqual(result['warnings'],[])
    def test_ownership_conflict_preserves_host_change(self):
        code=self.page.evaluate('''() => {const c=sdk.createCamera(options());c.surface.apply({x:1,y:2,scale:1});let error;try{sdk.createCamera(options())}catch(e){error=e.diagnostic.code}document.querySelector('#scene').style.transform='translateX(99px)';c.destroy();return error}''')
        self.assertEqual(code,'SURFACE_BUSY');self.assertEqual(self.page.locator('#scene').evaluate('(el)=>el.style.transform'),'translateX(99px)')
    def test_reduced_motion_updates_during_play(self):
        self.page.evaluate('window.camera=sdk.createCamera(options());void camera.focus(document.querySelector("#target"))')
        self.page.wait_for_timeout(100);self.page.emulate_media(reduced_motion='reduce');self.page.wait_for_timeout(50)
        self.assertEqual(self.page.evaluate('camera.surface.pose'),{'x':0,'y':0,'scale':1})
    def test_scroll_resize_invalidate_and_removed_targets_fail(self):
        self.page.evaluate('window.camera=sdk.createCamera(options());window.revision=camera.surface.revision;document.querySelector("#scroller").scrollTop=50;document.querySelector("#viewport").style.width="600px"')
        self.page.wait_for_timeout(100);self.assertGreater(self.page.evaluate('camera.surface.revision'),self.page.evaluate('revision'))
        self.assertEqual(self.page.evaluate('(()=>{document.querySelector("#target").remove();try{camera.focus(()=>document.querySelector("#target"))}catch(e){return e.diagnostic.code}})()'),'TARGET_MISSING')
    def test_missing_target_also_fails_without_motion(self):
        self.page.emulate_media(reduced_motion='reduce')
        self.assertEqual(self.page.evaluate("(()=>{const c=sdk.createCamera(options());try{c.focus(()=>null)}catch(e){return e.diagnostic.code}finally{c.destroy()}})()"),'TARGET_MISSING')
        self.assertEqual(self.page.evaluate("(()=>{const c=sdk.createCamera({...options(),kind:'overlay-only'});try{c.focus(null)}catch(e){return e.diagnostic.code}finally{c.destroy()}})()"),'TARGET_MISSING')
    def test_continuous_invalidations_do_not_freeze_camera(self):
        self.page.evaluate("()=>{window.camera=sdk.createCamera(options());void camera.focus(document.querySelector('#target'),{durationMs:700});window.mover=setInterval(()=>camera.surface.invalidate(),16)}")
        self.page.wait_for_timeout(400);self.assertGreater(self.page.evaluate('camera.surface.pose.scale'),1.1)
        self.page.evaluate('clearInterval(mover);camera.destroy()')
    def test_clipped_scroll_target_requires_explicit_reveal(self):
        self.page.evaluate("()=>{const target=document.createElement('button');target.id='clipped';target.textContent='Hidden below fold';document.querySelector('#scroller').append(target);window.camera=sdk.createCamera(options())}")
        self.assertEqual(self.page.evaluate("(()=>{try{camera.focus(document.querySelector('#clipped'),{durationMs:0})}catch(e){return e.diagnostic.code}})()"),'TARGET_CLIPPED')
        self.page.evaluate("document.querySelector('#scroller').scrollTop=9999")
        self.assertEqual(self.page.evaluate("camera.focus(document.querySelector('#clipped'),{durationMs:0})")['status'],'completed')
    def test_nonclipping_ancestor_skips_box_reads_but_rechecks_live_overflow(self):
        result=self.page.evaluate('''()=>{
          const opts=options(), wrapper=document.createElement('div'), target=document.createElement('button');
          wrapper.style.cssText='position:relative;width:100px;height:100px;border:2px solid black;overflow:visible';
          target.style.cssText='position:absolute;left:110px;top:10px;width:20px;height:20px;padding:0';
          target.textContent='Target';wrapper.append(target);opts.scene.append(wrapper);
          const surface=sdk.createSurface(opts), original=wrapper.getBoundingClientRect;
          let reads=0;
          wrapper.getBoundingClientRect=function(){reads++;return original.call(this);};
          function snapshot(){
            reads=0;
            try{
              const bound=surface.snapshot([target]).bounds[0];
              return {code:null,reads,space:bound.space};
            }catch(e){return {code:e.diagnostic?.code??String(e),reads};}
          }
          try{
            surface.apply({x:10,y:20,scale:1.5});
            const visible=snapshot();
            wrapper.style.overflowX='clip';
            const horizontal=snapshot();
            wrapper.style.overflowX='visible';wrapper.style.overflowY='clip';
            const verticalOnly=snapshot();
            target.style.top='110px';
            const vertical=snapshot();
            wrapper.style.overflow='visible';
            const restored=snapshot();
            wrapper.style.overflow='hidden';target.style.left='10px';target.style.top='10px';
            const inside=snapshot();
            return {visible,horizontal,verticalOnly,vertical,restored,inside};
          }finally{wrapper.getBoundingClientRect=original;surface.destroy();wrapper.remove();}
        }''')
        for name in ('visible','restored'):
            self.assertEqual(result[name],{'code':None,'reads':0,'space':'scene'},result)
        for name in ('horizontal','vertical'):
            self.assertEqual(result[name]['code'],'TARGET_CLIPPED',result)
            self.assertGreater(result[name]['reads'],0,result)
        for name in ('verticalOnly','inside'):
            self.assertIsNone(result[name]['code'],result)
            self.assertEqual(result[name]['space'],'scene',result)
            self.assertGreater(result[name]['reads'],0,result)
    def test_shared_transform_chains_are_checked_once_per_snapshot(self):
        result=self.page.evaluate('''()=>{
          const opts=options(), wrapper=document.createElement('div'), first=document.createElement('button'),
            second=document.createElement('button'), separate=document.createElement('div');
          wrapper.style.cssText='position:relative;width:120px;height:100px;overflow:visible';
          first.style.cssText='position:absolute;left:10px;top:10px;width:20px;height:20px;padding:0';
          second.style.cssText='position:absolute;left:150px;top:10px;width:20px;height:20px;padding:0';
          separate.style.cssText='position:absolute;left:240px;top:10px;width:20px;height:20px';
          wrapper.append(first,second);opts.scene.append(wrapper,separate);
          const surface=sdk.createSurface(opts), original=window.getComputedStyle;
          let reads=0;
          window.getComputedStyle=function(el,...args){if(el===wrapper)reads++;return original.call(this,el,...args);};
          function sample(targets){
            reads=0;
            try{return {code:null,spaces:surface.snapshot(targets).bounds.map(b=>b.space),reads};}
            catch(e){return {code:e.diagnostic?.code??String(e),reads};}
          }
          try{
            const shared=sample([first,second]), reversed=sample([second,first]), nested=sample([wrapper,first]);
            wrapper.style.transform='scale(2)';
            const scaledTarget=sample([wrapper]),nestedScaled=sample([wrapper,first]),childFirst=sample([first,wrapper]);
            wrapper.style.transform='';
            wrapper.style.transform='rotate(5deg)';const changed=sample([first,second]);wrapper.style.transform='';
            separate.style.transform='skewX(5deg)';const distinct=sample([first,second,separate]);separate.style.transform='';
            wrapper.style.overflow='hidden';const clipped=sample([first,second]);
            second.style.left='60px';const restored=sample([first,second]);
            opts.viewport.style.transform='scale(2)';const outer=sample([first,second]);opts.viewport.style.transform='';
            return {shared,reversed,nested,scaledTarget,nestedScaled,childFirst,changed,distinct,clipped,restored,outer};
          }finally{window.getComputedStyle=original;surface.destroy();wrapper.remove();separate.remove();}
        }''')
        # One transform validation plus two target-specific clipping checks.
        for name in ('shared','reversed','restored'):
            self.assertEqual(result[name],{'code':None,'spaces':['scene','scene'],'reads':3},result)
        self.assertEqual(result['nested'],{'code':None,'spaces':['scene','scene'],'reads':4},result)
        for name in ('changed','distinct','outer'):
            self.assertEqual(result[name]['code'],'UNSUPPORTED_TRANSFORM',result)
        self.assertEqual(result['scaledTarget']['spaces'],['scene'],result)
        for name in ('nestedScaled','childFirst'):
            self.assertEqual(result[name]['code'],'UNSUPPORTED_TRANSFORM',result)
        self.assertEqual(result['clipped']['code'],'TARGET_CLIPPED',result)
    def test_shared_transform_chains_and_outer_validation_cross_shadow_root(self):
        result=self.page.evaluate('''()=>{
          const host=document.createElement('div');
          host.style.cssText='display:block;position:relative;width:800px;height:500px;overflow:visible';
          const root=host.attachShadow({mode:'open'}), viewport=document.createElement('div'),
            scene=document.createElement('div'), wrapper=document.createElement('div'),
            first=document.createElement('button'), second=document.createElement('button');
          viewport.style.cssText='position:relative;width:720px;height:400px;overflow:hidden;border:5px solid black';
          scene.style.cssText='position:relative;width:1000px;height:700px;background:#eee';
          wrapper.style.cssText='position:relative;width:300px;height:100px;overflow:visible';
          first.style.cssText='position:absolute;left:10px;top:10px;width:20px;height:20px;padding:0';
          second.style.cssText='position:absolute;left:80px;top:10px;width:20px;height:20px;padding:0';
          wrapper.append(first,second);scene.append(wrapper);viewport.append(scene);root.append(viewport);document.body.append(host);
          const surface=sdk.createSurface({viewport,scene,overlay:document.querySelector('#overlay')});
          const original=window.getComputedStyle;let reads={wrapper:0,host:0};
          window.getComputedStyle=function(el,...args){
            if(el===wrapper)reads.wrapper++;
            if(el===host)reads.host++;
            return original.call(this,el,...args);
          };
          function sample(targets=[first,second]){
            reads={wrapper:0,host:0};
            try{return {code:null,spaces:surface.snapshot(targets).bounds.map(b=>b.space),reads:{...reads}};}
            catch(e){return {code:e.diagnostic?.code??String(e),reads:{...reads}};}
          }
          try{
            const shared=sample(),reversed=sample([second,first]);
            host.style.transform='rotate(5deg)';const changedHost=sample();host.style.transform='';
            wrapper.style.transform='rotate(5deg)';const changedShared=sample();wrapper.style.transform='';
            const restored=sample(),originalSceneStyle=scene.style.cssText;
            surface.apply({x:10,y:20,scale:1.5});surface.destroy();
            return {kind:surface.kind,shared,reversed,changedHost,changedShared,restored,
              hostConnected:host.isConnected,targetsConnected:first.isConnected&&second.isConnected,
              sceneRestored:scene.style.cssText===originalSceneStyle};
          }finally{window.getComputedStyle=original;surface.destroy();host.remove();}
        }''')
        self.assertEqual(result['kind'],'managed-dom',result)
        for name in ('shared','reversed','restored'):
            self.assertEqual(result[name],{'code':None,'spaces':['scene','scene'],'reads':{'wrapper':3,'host':1}},result)
        self.assertEqual(result['changedHost'],{'code':'UNSUPPORTED_TRANSFORM','reads':{'wrapper':0,'host':1}},result)
        self.assertEqual(result['changedShared'],{'code':'UNSUPPORTED_TRANSFORM','reads':{'wrapper':1,'host':1}},result)
        self.assertTrue(result['hostConnected'] and result['targetsConnected'] and result['sceneRestored'],result)

    def test_overlay_only_multi_target_snapshots_skip_transform_cache(self):
        result=self.page.evaluate('''()=>{
          const opts=options(), first=document.querySelector('#target'), second=document.createElement('button');
          second.style.cssText='position:absolute;left:180px;top:20px;width:20px;height:20px;padding:0';
          opts.scene.append(second);
          const NativeSet=window.Set;let allocations=0,surface;
          const instrument=()=>{window.Set=class CountingSet extends NativeSet{
            constructor(...args){super(...args);allocations++;}
          };};
          try{
            surface=sdk.createSurface({...opts,kind:'overlay-only'});
            instrument();
            const overlaySpaces=surface.snapshot([first,second]).bounds.map(b=>b.space);
            const overlayAllocations=allocations;
            window.Set=NativeSet;surface.destroy();

            surface=sdk.createSurface(opts);
            allocations=0;instrument();
            const managedSpaces=surface.snapshot([first,second]).bounds.map(b=>b.space);
            const managedAllocations=allocations;
            return {overlaySpaces,overlayAllocations,managedSpaces,managedAllocations};
          }finally{window.Set=NativeSet;surface?.destroy();second.remove();}
        }''')
        self.assertEqual(result['overlaySpaces'],['client','client'],result)
        self.assertEqual(result['overlayAllocations'],0,result)
        self.assertEqual(result['managedSpaces'],['scene','scene'],result)
        self.assertEqual(result['managedAllocations'],1,result)

    def test_bad_insets_and_observer_errors_do_not_leak_ownership(self):
        self.assertEqual(self.page.evaluate("(()=>{try{sdk.createCamera({...options(),insets:{left:-1}})}catch(e){return e.diagnostic.code}})()"),'INVALID_SAFE_AREA')
        self.page.evaluate("()=>{const c=sdk.createCamera(options());c.surface.subscribe(()=>{throw new Error('host error')});c.surface.invalidate();c.destroy();}")
    def test_scene_overview_can_fit_a_narrow_viewport(self):
        self.page.evaluate("document.querySelector('#viewport').style.width='320px';window.camera=sdk.createCamera(options())")
        result=self.page.evaluate("camera.focus(document.querySelector('#scene'),{durationMs:0,minScale:.1})")
        self.assertEqual(result['status'],'completed')
        self.assertLess(result['pose']['scale'],1)
        self.page.evaluate('camera.destroy()')
    def test_lifecycle_100_cycles_releases_lease_and_styles(self):
        self.assertTrue(self.page.evaluate('''async()=>{for(let i=0;i<100;i++){const c=sdk.createCamera(options());await c.focus(document.querySelector('#target'),{durationMs:0});c.destroy();}return document.querySelector('#scene').style.transform==='';}'''))
if __name__=='__main__':unittest.main(verbosity=2)
