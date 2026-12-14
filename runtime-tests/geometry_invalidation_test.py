"""Non-geometric host changes must not restart the camera trajectory."""
import unittest
from harness import BrowserFixture

class GeometryInvalidationTests(BrowserFixture):
    def test_text_and_explicit_invalidations_preserve_authored_camera(self):
        result=self.page.evaluate("""async()=>{
          const target=document.querySelector('#target');let now=0;
          const script={schemaVersion:'0.1.0-draft.1',id:'geometry',title:'Geometry',locale:'en',entryScene:'one',modes:['watch'],capabilities:[],targets:{target:{ref:'app.target'}},scenes:[{id:'one',title:'One',summary:'Camera trajectory.',durationMs:3000,cues:[{id:'camera',kind:'camera',at:0,durationMs:1000,target:'target',maxScale:2}]}]};
          const d=sdk.createDirector({surface:options(),targets:{'app.target':()=>target},scheduler:{now:()=>now,request:()=>1,cancel:()=>{}}});
          if(!d.load(script).ok)throw Error('load failed');
          await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
          const measurement=d.surface.snapshot([target]),plan=sdk.compile(script).plan;
          const summarize=m=>({origin:m.origin,box:m.box,rect:m.bounds[0].rect});
          const errors=[],samples=[];d.play();
          for(let i=1;i<=30;i++){
            if(i%4===0){document.querySelector('#scroller').firstElementChild.textContent='Update '+i;d.registry.invalidate();}
            await new Promise(requestAnimationFrame);now=i*16;
            // Rate setting ticks the injected clock while preserving playback.
            d.setRate(1);
            const expected=sdk.sampleVisual(plan.scenes.one,now,{target:measurement.bounds[0]},measurement.box).camera;
            const actual=d.surface.pose,error=Math.max(...['x','y','scale'].map(k=>Math.abs(actual[k]-expected[k])));
            errors.push(error);if(i%4===0||i===30)samples.push({frame:i,error,actual,expected,geometry:summarize(d.surface.snapshot([target]))});
          }
          const state=d.inspect();d.destroy();return {maxError:Math.max(...errors),status:state.status,timeMs:state.timeMs,initial:summarize(measurement),samples};
        }""")
        self.assertEqual(result['status'],'playing',result)
        self.assertEqual(result['timeMs'],480,result)
        self.assertLess(result['maxError'],0.01,result)

    def test_camera_target_membership_changes_preserve_playback_and_real_motion_correction(self):
        result=self.page.evaluate("""async()=>{
          const first=document.querySelector('#target'),second=document.createElement('button');second.textContent='Second';
          second.style.cssText='position:absolute;left:760px;top:400px;width:100px;height:80px';
          document.querySelector('#scene').append(second);let now=0;
          const script={schemaVersion:'0.1.0-draft.1',id:'shot-boundaries',title:'Shots',locale:'en',entryScene:'one',modes:['watch'],capabilities:[],
            targets:{first:{ref:'app.first'},second:{ref:'app.second'}},
            scenes:[{id:'one',title:'One',summary:'Camera dependencies.',durationMs:3000,cues:[
              {id:'first-shot',kind:'camera',at:0,durationMs:500,target:'first',easing:'direct'},
              {id:'second-shot',kind:'camera',at:500,durationMs:500,target:'second',easing:'direct'},
              {id:'overview',kind:'camera',at:1500,durationMs:500,reset:true,easing:'direct'}
            ]}]};
          const d=sdk.createDirector({surface:options(),targets:{'app.first':()=>first,'app.second':()=>second},scheduler:{now:()=>now,request:()=>1,cancel:()=>{}}});
          try{
            if(!d.load(script).ok)throw Error('load failed');
            await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
            const measurement=d.surface.snapshot([first,second]),plan=sdk.compile(script).plan;
            const bounds={first:measurement.bounds[0],second:measurement.bounds[1]};
            const distance=(a,b)=>Math.max(...['x','y','scale'].map(k=>Math.abs(a[k]-b[k])));
            const tick=time=>{now=time;d.setRate(1);return d.surface.pose;};
            const expected=time=>sdk.sampleVisual(plan.scenes.one,time,bounds,measurement.box).camera;
            if(!d.play().ok)throw Error('play failed');
            const samples=[];
            for(const time of [250,499,500,750,999,1000]){
              const actual=tick(time),wanted=expected(time);samples.push({time,error:distance(actual,wanted),actual,wanted});
            }
            // The first target is no longer required, even during real playback.
            first.remove();d.registry.invalidate();
            const held=tick(1050);
            samples.push({time:1050,error:distance(held,expected(1050))});
            // Real movement of the remaining target must still start a correction.
            second.style.left='660px';d.registry.invalidate();
            bounds.second=d.surface.snapshot([second]).bounds[0];
            const moved=tick(1100),settled=tick(1300);
            const movement={size:distance(held,expected(1300)),startError:distance(moved,held),endError:distance(settled,expected(1300))};
            for(const time of [1500,1750,1999,2000,2100]){
              const actual=tick(time),wanted=expected(time);samples.push({time,error:distance(actual,wanted),actual,wanted});
            }
            return {status:d.inspect().status,samples,movement};
          }finally{d.destroy();}
        }""")
        self.assertEqual(result['status'],'playing',result)
        self.assertLess(max(s['error'] for s in result['samples']),.2,result)
        self.assertGreater(result['movement']['size'],100,result)
        self.assertLess(result['movement']['startError'],.2,result)
        self.assertLess(result['movement']['endError'],.2,result)

    def test_late_layout_correction_settles_before_the_next_scene_inherits_the_pose(self):
        result=self.page.evaluate("""async()=>{
          const target=document.querySelector('#target'),samples=[];
          for(const moveAt of [900,1000]){
            target.style.left='350px';let now=0;
            const script={schemaVersion:'0.1.0-draft.1',id:'late-correction',title:'Late correction',locale:'en',entryScene:'one',modes:['watch'],capabilities:[],
              targets:{target:{ref:'app.target'}},scenes:[
                {id:'one',title:'One',summary:'Frame the moving target.',durationMs:1000,next:'two',cues:[
                  {id:'shot',kind:'camera',at:0,durationMs:400,target:'target',maxScale:2}]},
                {id:'two',title:'Two',summary:'Inherit the completed shot.',durationMs:1000,cues:[]}
              ]};
            const d=sdk.createDirector({surface:options(),targets:{'app.target':()=>target},scheduler:{now:()=>now,request:()=>1,cancel:()=>{}}});
            try{
              if(!d.load(script).ok)throw Error('load failed');
              await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
              if(!d.play().ok)throw Error('play failed');
              const tick=time=>{now=time;if(!d.setRate(1).ok)throw Error('tick failed');return d.surface.pose;};
              const distance=(a,b)=>Math.max(...['x','y','scale'].map(k=>Math.abs(a[k]-b[k])));
              const held=tick(800);
              target.style.left='600px';d.registry.invalidate();
              const measurement=d.surface.snapshot([target]),plan=sdk.compile(script).plan;
              const expected=sdk.sampleVisual(plan.scenes.one,1000,{target:measurement.bounds[0]},measurement.box).camera;
              const moved=tick(moveAt);
              const middleError=moveAt===900?distance(tick(950),sdk.interpolate(held,expected,.5)):null;
              const inherited=moveAt===900?tick(1000):moved;
              const scene=d.inspect().sceneId,time=d.inspect().timeMs;
              // A completed visit no longer needs its target after entering the next scene.
              if(moveAt===1000){target.remove();d.registry.invalidate();}
              const later=tick(1100);
              samples.push({moveAt,scene,time,status:d.inspect().status,moveSize:distance(held,expected),
                startError:distance(moved,moveAt===900?held:expected),middleError,
                inheritedError:distance(inherited,expected),laterError:distance(later,expected)});
            }finally{d.destroy();}
          }
          return samples;
        }""")
        self.assertEqual(len(result),2,result)
        for sample in result:
            with self.subTest(move_at=sample['moveAt']):
                self.assertEqual(sample['scene'],'two',sample)
                self.assertEqual(sample['time'],0,sample)
                self.assertEqual(sample['status'],'playing',sample)
                self.assertGreater(sample['moveSize'],100,sample)
                self.assertLess(sample['startError'],.2,sample)
                if sample['middleError'] is not None:
                    self.assertLess(sample['middleError'],.2,sample)
                self.assertLess(sample['inheritedError'],.2,sample)
                self.assertLess(sample['laterError'],.2,sample)

    def test_real_position_changes_still_invalidate_geometry(self):
        result=self.page.evaluate("""async()=>{
          const target=document.querySelector('#target');
          const script={schemaVersion:'0.1.0-draft.1',id:'move',title:'Move',locale:'en',entryScene:'one',modes:['watch'],capabilities:[],targets:{target:{ref:'app.target'}},scenes:[{id:'one',title:'One',summary:'Actual movement.',durationMs:3000,cues:[{id:'camera',kind:'camera',at:0,durationMs:1000,target:'target',maxScale:2}]}]};
          const d=sdk.createDirector({surface:options(),targets:{'app.target':()=>target}});d.load(script);d.seek({timeMs:1500});
          const before=d.surface.pose;target.style.left='600px';d.registry.invalidate();
          const after=d.surface.pose;d.destroy();return {before,after};
        }""")
        self.assertGreater(abs(result['after']['x']-result['before']['x']),100,result)

    def test_dynamic_target_tracks_css_transform_without_host_invalidation(self):
        result=self.page.evaluate("""async()=>{
          const target=document.querySelector('#target');let now=0;const frames=[];
          const frame=time=>{now=time;const callback=frames.shift();if(!callback)throw Error('no scheduled frame');callback(time);};
          const script={schemaVersion:'0.1.0-draft.1',id:'dynamic-transform',title:'Dynamic transform',locale:'en',entryScene:'one',modes:['watch'],capabilities:[],
            targets:{target:{ref:'app.target'}},
            scenes:[{id:'one',title:'One',summary:'Follow a moving target.',durationMs:3000,cues:[
              {id:'camera',kind:'camera',at:0,durationMs:1500,target:'target',easing:'direct',maxScale:2}
            ]}]};
          const d=sdk.createDirector({surface:options(),targets:{'app.target':{label:'Moving target',dynamic:true,resolve:()=>target}},
            scheduler:{now:()=>now,request:callback=>{frames.push(callback);return frames.length;},cancel:()=>{}}});
          try{
            if(!d.load(script).ok)throw Error('load failed');
            await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
            const before=d.surface.pose;
            if(!d.play().ok)throw Error('play failed');
            frame(600);
            const settled=d.surface.pose;
            const beforeMeasurement=d.surface.snapshot([target]);
            target.style.transform='translateX(240px)';
            // Measure independently before another frame; mutation observers
            // run after this synchronous turn.
            const measurement=d.surface.snapshot([target]);
            const movedBy=measurement.bounds[0].rect.x-beforeMeasurement.bounds[0].rect.x;
            // No registry.invalidate() or surface.invalidate(): dynamic:true
            // promises a fresh host measurement on each presentation frame.
            frame(616);
            const correctionStart=d.surface.pose;
            frame(816);
            const followed=d.surface.pose,plan=sdk.compile(script).plan;
            const expected=sdk.sampleVisual(plan.scenes.one,816,{target:measurement.bounds[0]},measurement.box).camera;
            return {status:d.inspect().status,before,settled,correctionStart,followed,expected,movedBy,
              geometryReads:d.inspect().geometryReads};
          }finally{d.destroy();}
        }""")
        self.assertEqual(result['status'],'playing',result)
        self.assertLess(abs(result['correctionStart']['x']-result['settled']['x']),0.2,result)
        self.assertLess(max(abs(result['followed'][k]-result['expected'][k]) for k in ('x','y','scale')),.2,result)
        self.assertAlmostEqual(result['movedBy'],240,delta=0.5,msg=str(result))
        self.assertGreater(result['geometryReads'],0,result)

if __name__=='__main__':unittest.main(verbosity=2)
