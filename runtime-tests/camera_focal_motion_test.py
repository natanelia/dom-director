"""Real-DOM camera shots keep their target focal point on the authored path."""
import math
import unittest
from harness import BrowserFixture


class CameraFocalMotionTests(BrowserFixture):
    def sample(self, left, top):
        return self.page.evaluate("""({left,top}) => {
          const target=document.querySelector('#target');
          const scene=document.querySelector('#scene');
          target.style.left=left+'px';target.style.top=top+'px';
          let now=0;
          const script={schemaVersion:'0.1.0-draft.1',id:'focal-motion',title:'Focal motion',locale:'en',
            entryScene:'one',modes:['watch'],capabilities:[],targets:{target:{ref:'app.target'}},
            scenes:[{id:'one',title:'One',summary:'Keep the target on its camera path.',durationMs:1000,cues:[
              {id:'shot',kind:'camera',at:0,durationMs:1000,target:'target',maxScale:2,easing:'direct'}
            ]}]};
          const director=sdk.createDirector({surface:options(),targets:{'app.target':()=>target},
            scheduler:{now:()=>now,request:()=>1,cancel:()=>{}}});
          try {
            const loaded=director.load(script);
            if(!loaded.ok)throw new Error(JSON.stringify(loaded));
            const measurement=director.surface.snapshot([target]);
            const bounds={target:measurement.bounds[0]};
            const plan=sdk.compile(script).plan;
            const rect=measurement.bounds[0].rect;
            const focus={x:rect.x+rect.width/2,y:rect.y+rect.height/2};
            const center=box=>({x:box.x+box.width/2,y:box.y+box.height/2});
            const sceneRect=scene.getBoundingClientRect();
            const sceneOrigin={x:sceneRect.left,y:sceneRect.top};
            const initialRect=target.getBoundingClientRect();
            const initialCenter=center(initialRect);
            const targetSize={width:target.offsetWidth,height:target.offsetHeight};
            const screen=pose=>({x:pose.x+focus.x*pose.scale,y:pose.y+focus.y*pose.scale});
            const startPose={...director.surface.pose};
            const endPose={...sdk.sampleVisual(plan.scenes.one,1000,bounds,measurement.box).camera};
            const start=screen(startPose),end=screen(endPose);
            if(!director.play().ok)throw new Error('play failed');
            const samples=[];
            for(const timeMs of [250,500,750]){
              now=timeMs;
              const result=director.setRate(1);
              if(!result.ok)throw new Error(JSON.stringify(result));
              const pose=director.surface.pose;
              const actualRect=target.getBoundingClientRect();
              samples.push({timeMs,point:screen(pose),pose,actualCenter:center(actualRect),
                actualRect:{x:actualRect.x,y:actualRect.y,width:actualRect.width,height:actualRect.height},
                actualTime:director.inspect().timeMs});
            }
            const seek=director.seek({timeMs:500});
            if(!seek.ok)throw new Error(JSON.stringify(seek));
            return {start,end,startPose,endPose,focus,sceneOrigin,initialCenter,targetSize,samples,
              seekPoint:screen(director.surface.pose),seekActualCenter:center(target.getBoundingClientRect()),
              midPoint:samples[1].point,midActualCenter:samples[1].actualCenter};
          } finally {
            director.destroy();
          }
        }""", {"left":left,"top":top})

    def assert_seek_reconstruction(self, result):
        for sample in result['samples']:
            with self.subTest(time_ms=sample['timeMs']):
                self.assertEqual(sample['actualTime'],sample['timeMs'],result)
                self.assertAlmostEqual(sample['actualCenter']['x'],
                    result['sceneOrigin']['x']+sample['pose']['x']+result['focus']['x']*sample['pose']['scale'],
                    delta=.05,msg=str(result))
                self.assertAlmostEqual(sample['actualCenter']['y'],
                    result['sceneOrigin']['y']+sample['pose']['y']+result['focus']['y']*sample['pose']['scale'],
                    delta=.05,msg=str(result))
                self.assertAlmostEqual(sample['actualRect']['width'],
                    result['targetSize']['width']*sample['pose']['scale'],delta=.05,msg=str(result))
                self.assertAlmostEqual(sample['actualRect']['height'],
                    result['targetSize']['height']*sample['pose']['scale'],delta=.05,msg=str(result))
        self.assertAlmostEqual(result['seekPoint']['x'],result['midPoint']['x'],delta=.05,msg=str(result))
        self.assertAlmostEqual(result['seekPoint']['y'],result['midPoint']['y'],delta=.05,msg=str(result))
        self.assertAlmostEqual(result['seekActualCenter']['x'],result['midActualCenter']['x'],delta=.05,msg=str(result))
        self.assertAlmostEqual(result['seekActualCenter']['y'],result['midActualCenter']['y'],delta=.05,msg=str(result))

    def test_pan_and_zoom_retains_established_camera_interpolation(self):
        result=self.sample(480,240)
        self.assert_seek_reconstruction(result)
        start,end=result['startPose'],result['endPose']
        for sample in result['samples']:
            progress=sample['timeMs']/1000
            expected_scale=math.exp(math.log(start['scale'])+(math.log(end['scale'])-math.log(start['scale']))*progress)
            with self.subTest(time_ms=sample['timeMs']):
                self.assertAlmostEqual(sample['pose']['x'],start['x']+(end['x']-start['x'])*progress,delta=1e-9,msg=str(result))
                self.assertAlmostEqual(sample['pose']['y'],start['y']+(end['y']-start['y'])*progress,delta=1e-9,msg=str(result))
                self.assertAlmostEqual(sample['pose']['scale'],expected_scale,delta=1e-9,msg=str(result))

    def test_zoom_keeps_an_already_centered_target_stationary(self):
        result=self.sample(295,165)
        self.assert_seek_reconstruction(result)
        self.assertGreater(result['endPose']['scale'],result['startPose']['scale'])
        for sample in result['samples']:
            self.assertAlmostEqual(sample['point']['x'],result['start']['x'],delta=.05,msg=str(result))
            self.assertAlmostEqual(sample['point']['y'],result['start']['y'],delta=.05,msg=str(result))
            self.assertAlmostEqual(sample['actualCenter']['x'],result['initialCenter']['x'],delta=.05,msg=str(result))
            self.assertAlmostEqual(sample['actualCenter']['y'],result['initialCenter']['y'],delta=.05,msg=str(result))
        self.assertAlmostEqual(result['seekActualCenter']['x'],result['initialCenter']['x'],delta=.05,msg=str(result))
        self.assertAlmostEqual(result['seekActualCenter']['y'],result['initialCenter']['y'],delta=.05,msg=str(result))


if __name__=='__main__':
    unittest.main(verbosity=2)
