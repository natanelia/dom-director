import test from 'node:test';
import assert from 'node:assert/strict';
import {compile} from '../src/compiler.js';
import {Session} from '../src/session.js';
import {TimelineClock} from '../src/clock.js';
import {NarrationClock} from '../src/narration.js';
export function script(){return {schemaVersion:'0.1.0-draft.1',id:'test-tour',title:'Test tour',locale:'en',entryScene:'a',modes:['watch','try','guide'],capabilities:[],targets:{},scenes:[{id:'a',title:'A',summary:'First scene',durationMs:1000,cues:[],next:'b'},{id:'b',title:'B',summary:'Second scene',durationMs:1000,cues:[]}]};}
function setup(data=script(),options={}){const result=compile(data);assert.equal(result.ok,true,JSON.stringify(result.diagnostics));let now=0;const events=[],frames=[];const session=new Session(result.plan,{now:()=>now,onEvent:e=>events.push(e),onFrame:f=>frames.push(f),...options});return {session,events,frames,advance:ms=>{now+=ms;session.tick();}};}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('monotonic anchored time, pause/resume, explicit seek, rate and natural completion',()=>{
  const {session:s,advance}=setup();s.play();advance(200);assert.equal(s.time,200);s.pause();advance(500);assert.equal(s.time,200);
  s.setRate(2);s.play();advance(100);assert.equal(s.time,400);s.seek({timeMs:100});assert.equal(s.status,'paused');s.play();advance(450);assert.equal(s.scene.id,'b');assert.equal(s.time,0);
  advance(500);assert.equal(s.status,'completed');s.destroy();assert.equal(s.status,'destroyed');assert.throws(()=>s.play());
});
test('clock rejects backwards and nonfinite readings without poisoning destruction',()=>{
  let now=0;const c=new TimelineClock(()=>now);c.start();now=10;assert.equal(c.read(),10);now=5;assert.throws(()=>c.read());c.destroy();
  assert.throws(()=>new TimelineClock(()=>NaN));
});
test('seek never executes an action and cannot bypass unresolved host state',async()=>{
  const data=script();data.capabilities=['action:save'];data.scenes[0].cues=[{id:'save',kind:'action',at:300,actionRef:'save',args:{},timeoutMs:1000}];let calls=0;
  const {session:s}=setup(data,{barriers:{enter(){calls++;return {completed:true};}}});
  assert.throws(()=>s.seek({sceneId:'b',timeMs:0}));assert.equal(calls,0);assert.throws(()=>s.seek({timeMs:500}));
  s.seek({timeMs:300});assert.equal(calls,0);s.play();await flush();assert.equal(calls,1);
  s.seek({sceneId:'b',timeMs:500});s.seek({sceneId:'a',timeMs:0});s.play();s.stop();s.play();await flush();assert.equal(calls,1);
});
test('late conditions do not remove a user pause; stop rejects stale async completion',async()=>{
  const data=script();data.capabilities=['condition:ready'];data.scenes[0].cues=[{id:'wait',kind:'gate',at:200,conditionRef:'ready',timeoutMs:1000,instruction:'Wait for readiness'}];
  let resolve;const {session:s,advance}=setup(data,{barriers:{enter(){return new Promise(r=>{resolve=r;});}}});
  s.play();advance(250);await flush();assert.equal(s.time,200);assert.equal(s.status,'waiting');s.pause();resolve({completed:true});await flush();assert.equal(s.status,'paused');
  s.stop();s.seek({timeMs:0});s.play();advance(300);assert.equal(s.status,'playing');
  const other=setup(data,{barriers:{enter(){return new Promise(r=>{resolve=r;});}}});other.session.play();other.advance(250);await flush();other.session.stop();resolve({completed:true});await flush();assert.equal(other.session.status,'ready');assert.equal(other.session.time,0);
});
test('immediate stop cancels even a queued host invocation',async()=>{
  const data=script();data.capabilities=['action:save'];data.scenes[0].cues=[{id:'save',kind:'action',at:0,actionRef:'save',args:{},timeoutMs:1000}];let calls=0;
  const {session:s}=setup(data,{barriers:{enter(){calls++;return {completed:true};}}});s.play();s.stop();await flush();assert.equal(calls,0);
});
test('branches require a choice; guide mode stops at boundaries',()=>{
  const data=script();delete data.scenes[0].next;data.scenes[0].choices=[{id:'open-b',label:'Open B',next:'b'}];const {session:s,advance}=setup(data);
  assert.throws(()=>s.seek({sceneId:'b',timeMs:0}));s.play();advance(1000);assert.equal(s.status,'waiting');assert.equal(s.inspect().choices.length,1);s.choose('open-b');assert.equal(s.scene.id,'b');assert.equal(s.status,'playing');
  const guided=setup(script(),{mode:'guide'});guided.session.play();guided.advance(1000);assert.equal(guided.session.status,'waiting');guided.session.next();assert.equal(guided.session.scene.id,'b');
});
test('observer-triggered stop during scene completion prevents advancement',()=>{
  let s;const data=script(),plan=compile(data).plan;let now=0;
  s=new Session(plan,{now:()=>now,onEvent:event=>{if(event.type==='scene-completed')s.stop();}});s.play();now=1000;s.tick();assert.equal(s.scene.id,'a');assert.equal(s.time,0);assert.equal(s.status,'ready');
});
test('bad rate never causes an application effect or changes playback rate',async()=>{
  const {session:s}=setup();s.play();assert.throws(()=>s.setRate(NaN));assert.equal(s.clock.rate,1);
});
test('missing host adapter waits with a diagnostic instead of passing a gate',()=>{
  const data=script();data.capabilities=['condition:ready'];data.scenes[0].cues=[{id:'wait',kind:'gate',at:0,conditionRef:'ready',timeoutMs:1000,instruction:'Ready?'}];
  const {session:s,events}=setup(data);s.play();assert.equal(s.status,'waiting');assert.ok(events.some(e=>e.detail.diagnostic?.code==='CAPABILITY_UNAVAILABLE'));s.destroy();
});

function completionFixture(kind,clockKind,observe,at=200){
  const data=script(),action=kind==='action';
  data.capabilities=[action?'action:save':'condition:ready'];
  data.scenes[0].cues=[action?
    {id:'save',kind:'action',at,actionRef:'save',args:{},timeoutMs:1000}:
    {id:'wait',kind:'gate',at,conditionRef:'ready',timeoutMs:1000,instruction:'Ready?'}];
  let now=0,resolve,calls=0,s;
  const clock=clockKind==='narration'?new NarrationClock({now:()=>now,resolveAsset:()=>{throw new Error('Unexpected audio');},createAudio:()=>{throw new Error('Unexpected audio');}}):new TimelineClock(()=>now);
  const compiled=compile(data);assert.equal(compiled.ok,true,JSON.stringify(compiled.diagnostics));
  s=new Session(compiled.plan,{clock,barriers:{enter(){calls++;return new Promise(r=>{resolve=r;});}},onEvent:event=>{
    if(event.type===(action?'action-completed':'condition-satisfied'))observe(s);
  }});
  return {s,clock,calls:()=>calls,advance:ms=>{now+=ms;s.tick();},resolve:()=>resolve({completed:true})};
}
for(const kind of ['gate','action'])for(const clockKind of ['text','narration']){
  test(kind+' completion observer can change the '+clockKind+' rate without freezing playback',async()=>{
    const f=completionFixture(kind,clockKind,s=>s.setRate(2));
    f.s.play();f.advance(250);await flush();assert.equal(f.s.status,'waiting');assert.equal(f.s.time,200);
    f.advance(250);assert.equal(f.s.time,200);f.resolve();await flush();
    assert.equal(f.s.status,'playing');assert.equal(f.s.clock.rate,2);assert.equal(f.calls(),1);
    f.advance(100);assert.equal(f.s.time,400);f.s.pause();f.advance(100);assert.equal(f.s.time,400);f.s.destroy();
  });
}
for(const operation of ['pause','stop','seek','destroy']){
  test('completion observer '+operation+' is not overwritten by clock resumption',async()=>{
    const f=completionFixture('gate','text',s=>operation==='seek'?s.seek({timeMs:50}):s[operation]());
    f.s.play();f.advance(250);await flush();f.resolve();await flush();
    const expected={pause:['paused',200],stop:['ready',0],seek:['paused',50],destroy:['destroyed',200]}[operation];
    if(operation!=='destroy')f.advance(100);
    assert.equal(f.s.status,expected[0]);assert.equal(f.s.time,expected[1]);assert.equal(f.clock.running,false);assert.equal(f.calls(),1);
    f.s.destroy();
  });
}
test('clock failure after a resolved barrier is reported as playback error',async()=>{
  const f=completionFixture('gate','text',()=>{});
  f.s.play();f.advance(250);await flush();
  f.clock.start=()=>{throw new Error('private clock failure');};f.resolve();await flush();
  assert.equal(f.s.status,'error');assert.equal(f.s.inspect().waitingFor,null);assert.equal(f.calls(),1);
  f.s.destroy();
});

async function audioCompletionFixture(kind,observe){
  const data=script(),action=kind==='action';
  data.capabilities=[action?'action:save':'condition:ready'];
  data.scenes[0].cues=[action?
    {id:'save',kind:'action',at:200,actionRef:'save',args:{},timeoutMs:1000}:
    {id:'wait',kind:'gate',at:200,conditionRef:'ready',timeoutMs:1000,instruction:'Ready?'}];
  data.assets={voice:{kind:'audio',uri:'./voice.wav'}};
  data.scenes[0].narration={transcript:'Voice',cues:[{id:'voice-cue',startMs:0,endMs:800,text:'Voice'}],audioAsset:'voice'};
  let now=0,resolve,calls=0,s,timer=0;
  const events=[],timers=new Map();
  const audio={
    currentTime:0,readyState:4,seeking:false,paused:true,playbackRate:1,playCalls:0,failNext:false,listeners:new Map(),
    play(){this.playCalls++;if(this.failNext)throw new Error('Resume denied');this.paused=false;return Promise.resolve();},
    pause(){this.paused=true;},load(){},removeAttribute(){},
    addEventListener(type,listener){this.listeners.set(type,listener);},removeEventListener(type){this.listeners.delete(type);}
  };
  const clock=new NarrationClock({now:()=>now,enabled:true,onFailure:'text',
    resolveAsset:()=> './voice.wav',createAudio:()=>audio,onChange:type=>events.push(type),
    setTimer:fn=>{timers.set(++timer,fn);return timer;},clearTimer:id=>timers.delete(id)});
  const compiled=compile(data);assert.equal(compiled.ok,true,JSON.stringify(compiled.diagnostics));
  s=new Session(compiled.plan,{clock,barriers:{enter(){calls++;return new Promise(r=>{resolve=r;});}},onEvent:event=>{
    events.push(event.type);
    if(event.type===(action?'action-completed':'condition-satisfied'))observe(s);
  }});
  function advance(ms){now+=ms;if(!audio.paused)audio.currentTime+=ms/1000*audio.playbackRate;s.tick();}
  s.play();await flush();advance(250);await flush();
  assert.equal(s.status,'waiting');assert.equal(s.time,200);assert.equal(audio.playCalls,1);
  return {s,clock,audio,events,advance,calls:()=>calls,complete:async()=>{resolve({completed:true});await flush();},
    destroy:()=>{s.destroy();assert.equal(timers.size,0);assert.equal(audio.listeners.size,0);}};
}
for(const kind of ['gate','action']){
  test(kind+' completion rate change restarts narration clock once',async()=>{
    const f=await audioCompletionFixture(kind,s=>s.setRate(2));
    f.advance(250);await f.complete();
    assert.equal(f.s.status,'playing');assert.equal(f.audio.playCalls,2);assert.equal(f.calls(),1);
    f.advance(100);assert.equal(f.s.time,400);f.destroy();
  });
}
for(const operation of ['pause','stop','seek','destroy']){
  test('audio completion observer '+operation+' does not attempt to restart media',async()=>{
    const f=await audioCompletionFixture('gate',s=>operation==='seek'?s.seek({timeMs:50}):s[operation]());
    f.audio.failNext=true;await f.complete();
    const expected={pause:['paused',200],stop:['ready',0],seek:['paused',50],destroy:['destroyed',200]}[operation];
    if(operation!=='destroy')f.advance(100);
    assert.equal(f.s.status,expected[0]);assert.equal(f.s.time,expected[1]);assert.equal(f.clock.running,false);
    assert.equal(f.audio.playCalls,1);assert.equal(f.events.includes('narration-error'),false);assert.equal(f.calls(),1);f.destroy();
  });
}
test('explicit play in completion observer takes ownership of audio resumption',async()=>{
  const f=await audioCompletionFixture('gate',s=>{s.pause();s.play();});
  await f.complete();assert.equal(f.s.status,'playing');assert.equal(f.audio.playCalls,2);assert.equal(f.calls(),1);
  f.advance(50);assert.equal(f.s.time,250);f.destroy();
});
test('a synchronous audio resume failure follows the barrier completion event',async()=>{
  const f=await audioCompletionFixture('gate',()=>{});
  f.audio.failNext=true;await f.complete();
  assert.ok(f.events.indexOf('condition-satisfied')>=0);
  assert.ok(f.events.indexOf('narration-error')>f.events.indexOf('condition-satisfied'));
  assert.equal(f.clock.error,'MEDIA_UNAVAILABLE');assert.equal(f.s.status,'playing');
  f.advance(100);assert.equal(f.s.time,300);assert.equal(f.calls(),1);f.destroy();
});

function skipFixture({terminal=false,onFrame,at=200}={}){
  const data=script();data.capabilities=['condition:ready'];
  data.scenes[0].cues=[{id:'wait',kind:'gate',at,conditionRef:'ready',timeoutMs:1000,instruction:'Ready?',onTimeout:'skip-scene'}];
  if(terminal){delete data.scenes[0].next;data.scenes.pop();}
  let resolve,calls=0;
  const f=setup(data,{barriers:{enter(){calls++;return new Promise(r=>{resolve=r;});}}});
  if(onFrame)f.session.onFrame=frame=>{f.frames.push(frame);onFrame(frame,f.session);};
  return {...f,calls:()=>calls,skip:()=>resolve({skipScene:true})};
}
for(const method of ['setScene','setTime','start']){
  test('skipped barrier successor '+method+' failure becomes a playback diagnostic',async()=>{
    const f=skipFixture(),s=f.session,clock=s.clock;
    s.play();f.advance(250);await flush();assert.equal(s.status,'waiting');
    const original=clock[method];
    let armed=true;
    clock[method]=function(...args){
      // For setTime, fault the explicit restart, not the earlier setScene reset.
      if(armed&&(method!=='setTime'||f.events.some(e=>e.type==='scene-entered'&&e.sceneId==='b'))){
        armed=false;throw new Error('private clock failure');
      }
      return original.apply(this,args);
    };
    f.skip();await flush();
    assert.equal(armed,false);assert.equal(s.status,'error');assert.equal(s.scene.id,'b');assert.equal(s.inspect().waitingFor,null);
    assert.equal(f.calls(),1);assert.equal(clock.running,false);
    assert.equal(f.events.filter(e=>e.detail.diagnostic?.code==='HOST_FAILURE').length,1);
    s.destroy();
  });
}
test('skipped barrier advances the successor clock normally',async()=>{
  const f=skipFixture(),s=f.session;s.play();f.advance(250);await flush();f.skip();await flush();
  assert.equal(s.scene.id,'b');assert.equal(s.status,'playing');assert.equal(s.inspect().incomplete,true);
  f.advance(100);assert.equal(s.time,100);assert.equal(f.calls(),1);s.destroy();
});
test('skipped terminal barrier completes without restarting the clock',async()=>{
  const f=skipFixture({terminal:true}),s=f.session;s.play();f.advance(250);await flush();f.skip();await flush();
  assert.equal(s.status,'completed');assert.equal(s.inspect().incomplete,true);assert.equal(s.clock.running,false);assert.equal(f.calls(),1);s.destroy();
});
test('stale successor frame failure cannot poison an observer-stopped session',async()=>{
  let armed=true;
  const f=skipFixture({onFrame(frame,s){
    if(armed&&frame.sceneId==='b'){armed=false;s.stop();throw new Error('stale successor frame');}
  }}),s=f.session;
  s.play();f.advance(250);await flush();f.skip();await flush();
  assert.equal(s.status,'ready');assert.equal(s.scene.id,'a');assert.equal(s.clock.running,false);
  assert.equal(f.events.filter(e=>e.type==='diagnostic').length,0);s.destroy();
});
test('current successor frame failure becomes a playback diagnostic',async()=>{
  const f=skipFixture({onFrame(frame){if(frame.sceneId==='b')throw new Error('private frame failure');}}),s=f.session;
  s.play();f.advance(250);await flush();f.skip();await flush();
  assert.equal(s.status,'error');assert.equal(s.clock.running,false);assert.equal(s.inspect().waitingFor,null);
  assert.equal(f.events.filter(e=>e.detail.diagnostic?.code==='HOST_FAILURE').length,1);s.destroy();
});

for(const mode of ['watch','try','guide']){
  test('scene completion rate observer emits once and preserves '+mode+' progression',()=>{
    const f=setup(script(),{mode}),s=f.session;
    const completed=[];
    s.onEvent=event=>{f.events.push(event);if(event.type==='scene-completed'){completed.push(event.sceneId);s.setRate(2);}};
    s.play();f.advance(1000);
    assert.equal(completed.length,1);assert.equal(completed[0],'a');assert.equal(s.clock.rate,2);
    if(mode==='guide'){assert.equal(s.status,'waiting');assert.equal(s.clock.running,false);s.next();}
    assert.equal(s.scene.id,'b');assert.equal(s.status,'playing');
    f.advance(100);assert.equal(s.time,200);
    f.advance(400);assert.equal(s.status,'completed');assert.equal(completed.length,2);assert.equal(completed[1],'b');
    assert.equal(s.clock.running,false);s.destroy();
  });
}
test('scene completion rate observer preserves the branch choice',()=>{
  const data=script();delete data.scenes[0].next;data.scenes[0].choices=[{id:'open-b',label:'Open B',next:'b'}];
  const f=setup(data),s=f.session;let completions=0;
  s.onEvent=event=>{if(event.type==='scene-completed'){completions++;s.setRate(2);}};
  s.play();f.advance(1000);assert.equal(completions,1);assert.equal(s.status,'waiting');
  assert.equal(s.inspect().choices.length,1);assert.equal(s.clock.running,false);
  s.choose('open-b');f.advance(100);assert.equal(s.scene.id,'b');assert.equal(s.time,200);s.destroy();
});
for(const operation of ['pause','stop','seek','destroy']){
  test('scene completion rate observer respects subsequent '+operation,()=>{
    const f=setup(),s=f.session;let completions=0;
    s.onEvent=event=>{
      if(event.type==='scene-completed'){completions++;s.setRate(2);}
      if(event.type==='rate-changed'){if(operation==='seek')s.seek({timeMs:50});else s[operation]();}
    };
    s.play();f.advance(1000);
    assert.equal(completions,1);assert.equal(s.scene.id,'a');
    const expected={pause:['paused',1000],stop:['ready',0],seek:['paused',50],destroy:['destroyed',1000]}[operation];
    assert.equal(s.status,expected[0]);assert.equal(s.time,expected[1]);assert.equal(s.clock.running,false);
    if(operation!=='destroy')f.advance(100);
    assert.equal(s.time,expected[1]);s.destroy();
  });
}

for(const at of [200,1000])for(const terminal of [false,true]){
  test('rate-only skip observer preserves '+(terminal?'terminal completion':'successor advancement')+' at '+at+' ms',async()=>{
    const f=skipFixture({terminal,at}),s=f.session;
    s.onEvent=event=>{
      f.events.push(event);
      if(event.type==='condition-skipped'){s.setRate(2);s.setRate(3);}
    };
    s.play();f.advance(at);await flush();assert.equal(s.status,'waiting');
    f.skip();await flush();
    assert.equal(s.clock.rate,3);assert.equal(s.inspect().incomplete,true);assert.equal(f.calls(),1);
    assert.equal(f.events.filter(e=>e.type==='condition-skipped').length,1);
    assert.equal(f.events.filter(e=>e.type==='scene-completed').length,0);
    if(terminal){
      assert.equal(s.status,'completed');assert.equal(s.clock.running,false);
      assert.equal(f.events.filter(e=>e.type==='completed').length,1);
    }else{
      assert.equal(s.scene.id,'b');assert.equal(s.status,'playing');assert.equal(s.time,0);
      assert.equal(f.events.filter(e=>e.type==='scene-entered').length,1);
      f.advance(100);assert.equal(s.time,300);
    }
    assert.equal(f.events.filter(e=>e.type==='diagnostic').length,0);s.destroy();
  });
}
for(const operation of ['pause','stop','seek','destroy']){
  test('rate-only skip observer respects subsequent '+operation,async()=>{
    const f=skipFixture(),s=f.session;
    s.onEvent=event=>{
      f.events.push(event);
      if(event.type==='condition-skipped')s.setRate(2);
      if(event.type==='rate-changed'){if(operation==='seek')s.seek({timeMs:50});else s[operation]();}
    };
    s.play();f.advance(250);await flush();f.skip();await flush();
    const expected={pause:['paused',200],stop:['ready',0],seek:['paused',50],destroy:['destroyed',200]}[operation];
    assert.equal(s.scene.id,'a');assert.equal(s.status,expected[0]);assert.equal(s.time,expected[1]);
    assert.equal(s.clock.running,false);assert.equal(f.calls(),1);
    assert.equal(f.events.filter(e=>e.type==='scene-entered').length,0);
    if(operation!=='destroy')f.advance(100);
    assert.equal(s.time,expected[1]);s.destroy();
  });
}

for(const kind of ['gate','action'])for(const interrupt of [false,true]){
  test(kind+' completion at scene end changes rate before '+(interrupt?'pause':'advancement'),async()=>{
    const f=completionFixture(kind,'text',s=>{s.setRate(2);if(interrupt)s.pause();},1000);
    const events=[],observe=f.s.onEvent;
    f.s.onEvent=event=>{events.push(event);observe(event);};
    f.s.play();f.advance(1000);await flush();
    assert.equal(f.s.status,'waiting');f.resolve();await flush();
    assert.equal(f.s.scene.id,'a');assert.equal(f.s.time,1000);
    assert.equal(f.clock.rate,2);assert.equal(f.calls(),1);
    assert.equal(events.filter(e=>e.type==='scene-completed').length,0);
    assert.equal(events.find(e=>e.type==='rate-changed').sceneId,'a');
    if(interrupt){
      assert.equal(f.s.status,'paused');assert.equal(f.clock.running,false);
      f.advance(100);assert.equal(f.s.time,1000);f.s.play();
    }else{
      assert.equal(f.s.status,'playing');f.advance(0);
    }
    assert.equal(f.s.scene.id,'b');assert.equal(f.s.time,0);
    assert.equal(events.filter(e=>e.type==='scene-completed').length,1);
    f.advance(100);assert.equal(f.s.time,200);assert.equal(f.calls(),1);f.s.destroy();
  });
}

test('coincident action and practice gate never restart media between barriers', async () => {
  const data = script();
  data.capabilities = ['action:turn', 'condition:turned'];
  data.scenes[0].cues = [
    {id:'turn',kind:'action',at:300,actionRef:'turn',args:{},timeoutMs:1000},
    {id:'turned',kind:'gate',at:300,conditionRef:'turned',instruction:'Turn it.',timeoutMs:1000,onTimeout:'pause'},
  ];
  let now = 0;
  const clock = new TimelineClock(() => now);
  const starts = [], entered = [];
  const start = clock.start.bind(clock);
  clock.start = () => { starts.push(clock.read()); start(); };
  const {session} = setup(data, {
    clock, barriers:{enter(cue) { entered.push(cue.kind); return {completed:true}; }},
  });
  session.play();
  now = 321;
  session.tick(); await flush();
  assert.deepEqual(entered, ['action']);
  assert.deepEqual(starts, [0]);
  now = 720;
  session.tick(); await flush();
  assert.deepEqual(entered, ['action','gate']);
  assert.deepEqual(starts, [0,300]);
  now = 820;
  session.tick();
  assert.equal(session.time,400);
  session.destroy();
});

test('Play after a seek and from a completion callback cannot start audio between coincident cues', async () => {
  const data = script();
  data.capabilities = ['action:turn', 'condition:turned'];
  data.scenes[0].cues = [
    {id:'turn',kind:'action',at:300,actionRef:'turn',args:{},timeoutMs:1000},
    {id:'turned',kind:'gate',at:300,conditionRef:'turned',instruction:'Turn it.',timeoutMs:1000,onTimeout:'pause'},
  ];
  const order = [];
  const clock = new TimelineClock(() => 0);
  const start = clock.start.bind(clock);
  clock.start = () => { order.push('play ' + clock.read()); start(); };
  const {session} = setup(data, {
    clock,
    onEvent(event) { if (event.type === 'action-completed') session.play(); },
    barriers:{enter(cue) { order.push(cue.kind); return {completed:true}; }},
  });
  session.seek({timeMs:300});
  assert.deepEqual(order, []);
  session.play(); await flush();
  assert.deepEqual(order, ['action', 'gate', 'play 300']);
  session.destroy();
});

for (const route of ['automatic', 'choice', 'guide']) {
  test(route + ' scene entry keeps the clock paused at an unresolved opening gate', async () => {
    const data = script();
    if (route === 'choice') {
      delete data.scenes[0].next;
      data.scenes[0].choices = [{id:'open-b',label:'Open B',next:'b'}];
    }
    data.capabilities = ['condition:ready'];
    data.scenes[1].cues = [{id:'ready',kind:'gate',at:0,conditionRef:'ready',instruction:'Ready?',timeoutMs:1000}];
    const {session, advance} = setup(data, {
      mode:route === 'guide' ? 'guide' : 'watch', barriers:{enter:()=>({completed:true})},
    });
    session.play();
    advance(1000);
    if (route === 'choice') session.choose('open-b');
    if (route === 'guide') session.next();
    assert.equal(session.scene.id, 'b');
    assert.equal(session.clock.running, false);
    advance(500);
    assert.equal(session.time, 0);
    assert.equal(session.status, 'waiting');
    await flush();
    assert.equal(session.clock.running, true);
    advance(20);
    assert.equal(session.time, 20);
    session.destroy();
  });
}
