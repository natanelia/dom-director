"""Real-DOM camera shots keep their target focal point on the authored path."""
import unittest
from harness import BrowserFixture


class CameraFocalMotionTests(BrowserFixture):
    def sample(self, left, top):
        return self.page.evaluate("""({left,top}) => {
          const target=document.querySelector('#target');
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
            const screen=pose=>({x:pose.x+focus.x*pose.scale,y:pose.y+focus.y*pose.scale});
            const start=screen(director.surface.pose);
            const end=screen(sdk.sampleVisual(plan.scenes.one,1000,bounds,measurement.box).camera);
            if(!director.play().ok)throw new Error('play failed');
            const samples=[];
            for(const timeMs of [250,500,750]){
              now=timeMs;
              const result=director.setRate(1);
              if(!result.ok)throw new Error(JSON.stringify(result));
              const pose=director.surface.pose;
              samples.push({timeMs,point:screen(pose),pose,actualTime:director.inspect().timeMs});
            }
            const seek=director.seek({timeMs:500});
            if(!seek.ok)throw new Error(JSON.stringify(seek));
            return {start,end,samples,seekPoint:screen(director.surface.pose),midPoint:samples[1].point};
          } finally {
            director.destroy();
          }
        }""", {"left":left,"top":top})

    def assert_focal_path(self, result):
        for sample in result['samples']:
            progress=sample['timeMs']/1000
            with self.subTest(time_ms=sample['timeMs']):
                self.assertEqual(sample['actualTime'],sample['timeMs'],result)
                self.assertAlmostEqual(sample['point']['x'],
                    result['start']['x']+(result['end']['x']-result['start']['x'])*progress,delta=.05,msg=str(result))
                self.assertAlmostEqual(sample['point']['y'],
                    result['start']['y']+(result['end']['y']-result['start']['y'])*progress,delta=.05,msg=str(result))
        self.assertAlmostEqual(result['seekPoint']['x'],result['midPoint']['x'],delta=.05,msg=str(result))
        self.assertAlmostEqual(result['seekPoint']['y'],result['midPoint']['y'],delta=.05,msg=str(result))

    def test_pan_and_zoom_moves_target_center_on_a_straight_screen_path(self):
        self.assert_focal_path(self.sample(480,240))

    def test_zoom_keeps_an_already_centered_target_stationary(self):
        result=self.sample(295,165)
        for sample in result['samples']:
            self.assertAlmostEqual(sample['point']['x'],result['start']['x'],delta=.05,msg=str(result))
            self.assertAlmostEqual(sample['point']['y'],result['start']['y'],delta=.05,msg=str(result))


if __name__=='__main__':
    unittest.main(verbosity=2)
