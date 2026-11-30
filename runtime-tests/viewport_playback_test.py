"""Viewport checks on real browser frames and explicit commands."""
import unittest
from harness import BrowserFixture

SCRIPT = """const script={schemaVersion:'0.1.0-draft.1',id:'viewport',title:'Viewport',locale:'en',entryScene:'one',modes:['watch'],capabilities:[],targets:{target:{ref:'app.target'}},scenes:[{id:'one',title:'One',summary:'Viewport checks.',durationMs:3000,cues:[{id:'camera',kind:'camera',at:0,durationMs:1000,target:'target',maxScale:2}]}]};"""
MANUAL = """let now=0,pending;
const scheduler={now:()=>now,request:fn=>{pending=fn;return 1;},cancel:()=>{pending=null;}};
const step=value=>{now=value;const tick=pending;pending=null;tick(now);};"""
SETUP = """const opts=options(),target=document.querySelector('#target');
const frame=()=>new Promise(requestAnimationFrame);"""
PREPARE = """if(!d.load(script).ok)throw Error('load');
await frame();await frame();if(!d.play().ok)throw Error('play');"""


class ViewportPlaybackTests(BrowserFixture):
    def test_clean_scheduled_frames_do_not_read_viewport_dimensions(self):
        result=self.page.evaluate("async()=>{"+SETUP+SCRIPT+MANUAL+"""
          const d=sdk.createDirector({surface:opts,targets:{'app.target':()=>target},scheduler});
          try{"""+PREPARE+"""
            const readsBefore=d.inspect().geometryReads;
            let reads=0;
            for(const key of ['clientWidth','clientHeight']){
              const getter=Object.getOwnPropertyDescriptor(Element.prototype,key).get;
              Object.defineProperty(opts.viewport,key,{configurable:true,get(){reads++;return getter.call(this);}});
            }
            try{
              step(16);
              const clean={reads,geometryReads:d.inspect().geometryReads-readsBefore,status:d.inspect().status};
              // Explicit commands still see collapse before observer delivery.
              opts.viewport.style.width='0px';d.setRate(1);
              return {clean,paused:d.inspect().status,commandReads:reads};
            }finally{delete opts.viewport.clientWidth;delete opts.viewport.clientHeight;}
          }finally{d.destroy();}
        }""")
        self.assertEqual(result['clean'],{'reads':0,'geometryReads':0,'status':'playing'},result)
        self.assertEqual(result['paused'],'paused',result)
        self.assertGreater(result['commandReads'],0,result)

    def test_resize_observer_pauses_and_restore_requires_explicit_play(self):
        result=self.page.evaluate("async()=>{"+SETUP+SCRIPT+"""
          const d=sdk.createDirector({surface:opts,targets:{'app.target':()=>target}});
          try{"""+PREPARE+"""
            opts.viewport.style.display='none';
            for(let i=0;i<4;i++)await frame();
            const collapsed=d.inspect();
            opts.viewport.style.display='';
            for(let i=0;i<4;i++)await frame();
            const restored=d.inspect();
            const played=d.play(),playing=d.inspect().status;
            return {collapsed:collapsed.status,restored:restored.status,
              sameTime:collapsed.timeMs===restored.timeMs,played:played.ok,playing};
          }finally{d.destroy();}
        }""")
        self.assertEqual(result,{'collapsed':'paused','restored':'paused','sameTime':True,'played':True,'playing':'playing'},result)

    def test_disconnected_overlay_fails_on_cached_scheduled_frame(self):
        result=self.page.evaluate("async()=>{"+SETUP+SCRIPT+MANUAL+"""
          const d=sdk.createDirector({surface:opts,targets:{'app.target':()=>target},scheduler});
          let code;d.on(event=>{if(event.detail?.diagnostic)code=event.detail.diagnostic.code;});
          try{"""+PREPARE+"""
            opts.overlay.remove();step(16);
            return {status:d.inspect().status,code};
          }finally{d.destroy();}
        }""")
        self.assertEqual(result,{'status':'error','code':'SURFACE_REMOVED'},result)

    def test_dynamic_target_still_checks_visibility_on_scheduled_frames(self):
        result=self.page.evaluate("async()=>{"+SETUP+SCRIPT+MANUAL+"""
          const d=sdk.createDirector({surface:opts,targets:{'app.target':{
            label:'Target',dynamic:true,resolve:()=>target}},scheduler});
          let code;d.on(event=>{if(event.detail?.diagnostic)code=event.detail.diagnostic.code;});
          try{"""+PREPARE+"""
            target.style.visibility='hidden';step(16);
            return {status:d.inspect().status,code};
          }finally{d.destroy();}
        }""")
        self.assertEqual(result,{'status':'error','code':'TARGET_HIDDEN'},result)


if __name__=='__main__':
    unittest.main(verbosity=2)
