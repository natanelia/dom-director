import test from 'node:test';
import assert from 'node:assert/strict';
import {NarrationClock,captionsToVTT} from '../src/narration.js';
const scene={id:'intro',durationMs:5000,narration:{audioAsset:'voice'}};
class Audio extends EventTarget {
  currentTime=0;readyState=4;seeking=false;ended=false;paused=true;volume=1;playbackRate=1;
  play(){this.paused=false;return Promise.resolve();}pause(){this.paused=true;}load(){}removeAttribute(){this.src='';}
}
function fixture(options={}){
  let now=0,created=0;const audio=new Audio(),events=[],timers=new Map();let timer=0;
  const clock=new NarrationClock({now:()=>now,resolveAsset:()=> 'https://example.test/voice.wav',createAudio:()=>{created++;return audio;},onChange:(type,state)=>events.push({type,state}),setTimer:fn=>{timers.set(++timer,fn);return timer;},clearTimer:id=>timers.delete(id),...options});
  clock.setScene(scene);return {clock,audio,events,timers,advance:ms=>now+=ms,created:()=>created};
}
const flush=()=>Promise.resolve();
test('caption-only is a monotonic clock without constructing media',()=>{const f=fixture();f.clock.start();f.advance(700);assert.equal(f.clock.read(),700);assert.equal(f.created(),0);f.clock.pause();f.advance(500);assert.equal(f.clock.read(),700);f.clock.start();f.advance(50);assert.equal(f.clock.read(),750);});
test('audio is created lazily and controls exact presentation time',async()=>{const f=fixture({enabled:true});assert.equal(f.created(),0);f.clock.start();await flush();f.advance(100);f.audio.currentTime=.08;assert.equal(f.clock.read(),80);f.clock.observePresentation(75);assert.equal(f.clock.inspect().p95SkewMs,5);});
test('invalid jump holds at the last trusted position by default',async()=>{const f=fixture({enabled:true});f.clock.start();await flush();f.advance(100);f.audio.currentTime=.1;assert.equal(f.clock.read(),100);f.audio.currentTime=500;assert.equal(f.clock.read(),100);assert.equal(f.clock.error,'MEDIA_CLOCK_INVALID');f.advance(1000);assert.equal(f.clock.read(),100);assert.equal(f.clock.buffering,true);f.clock.setEnabled(false);f.advance(100);assert.equal(f.clock.read(),200);});
test('host-opted text fallback never starts at an invalid media timestamp',async()=>{const f=fixture({enabled:true,onFailure:'text'});f.clock.start();await flush();f.audio.currentTime=NaN;assert.equal(f.clock.read(),0);f.advance(200);assert.equal(f.clock.read(),200);assert.equal(f.clock.authority,'text');});
test('buffering freezes and reanchors without catch-up',async()=>{const f=fixture({enabled:true});f.clock.start();await flush();f.advance(100);f.audio.currentTime=.1;f.clock.read();f.audio.dispatchEvent(new Event('waiting'));f.advance(5000);assert.equal(f.clock.read(),100);f.audio.dispatchEvent(new Event('playing'));f.advance(100);f.audio.currentTime=.2;assert.equal(f.clock.read(),200);});
test('early ended cannot complete scene; stale ended after pause is ignored',async()=>{const f=fixture({enabled:true});f.clock.start();await flush();f.audio.ended=true;f.audio.dispatchEvent(new Event('ended'));assert.equal(f.clock.read(),0);assert.equal(f.clock.error,'MEDIA_ENDED');f.clock.setEnabled(false);f.clock.pause();f.audio.dispatchEvent(new Event('ended'));assert.equal(f.clock.error,null);});
test('short narration hands off at the latest trusted media time',async()=>{
  const f=fixture({enabled:true});f.clock.start();await flush();
  f.advance(800);f.audio.currentTime=.8;assert.equal(f.clock.read(),800);
  f.advance(200);f.audio.duration=1;f.audio.currentTime=1;f.audio.ended=true;f.audio.dispatchEvent(new Event('ended'));
  assert.equal(f.clock.authority,'text');assert.equal(f.clock.read(),1000);assert.equal(f.clock.error,null);
});
test('ended event cannot hand off after media time moves backwards',async()=>{
  const f=fixture({enabled:true});f.clock.start();await flush();
  f.advance(1000);f.audio.currentTime=1;assert.equal(f.clock.read(),1000);
  f.audio.duration=.9;f.audio.currentTime=.85;f.audio.ended=true;f.audio.dispatchEvent(new Event('ended'));
  assert.equal(f.clock.error,'MEDIA_ENDED');assert.equal(f.clock.authority,'audio');assert.equal(f.clock.read(),1000);
});
test('rejected play and stalled starts have bounded recovery',async()=>{const f=fixture({enabled:true});f.audio.play=()=>Promise.reject(new Error('denied'));f.clock.start();await flush();assert.equal(f.clock.error,'MEDIA_PLAY_REJECTED');assert.equal(f.timers.size,0);const pending=fixture({enabled:true});pending.audio.play=()=>new Promise(()=>{});pending.clock.start();[...pending.timers.values()][0]();assert.equal(pending.clock.error,'MEDIA_START_TIMEOUT');});
test('late play resolution cannot revive a paused or destroyed clock',async()=>{const f=fixture({enabled:true});let resolve;f.audio.play=()=>new Promise(r=>resolve=r);f.clock.start();f.clock.pause();resolve();await flush();assert.equal(f.audio.paused,true);assert.equal(f.clock.running,false);assert.equal(f.timers.size,0);f.clock.destroy();f.clock.destroy();assert.equal(f.audio.src,'');});
test('rate and explicit seek reanchor without accumulating time',async()=>{const f=fixture();f.clock.start();f.advance(100);f.clock.setRate(2);f.advance(100);assert.equal(f.clock.read(),300);f.clock.setTime(2000);f.advance(100);assert.equal(f.clock.read(),2200);f.clock.setScene({id:'next'});assert.equal(f.clock.read(),0);assert.equal(f.clock.running,false);});
test('quiet decoder stall does not leave an infinite unresolved wait',async()=>{const f=fixture({enabled:true,stallMs:200});f.clock.start();await flush();f.advance(201);assert.equal(f.clock.read(),0);assert.equal(f.clock.error,'MEDIA_STALLED');});
test('only the host resolver can supply audio and unsafe schemes fail closed',async()=>{const f=fixture({enabled:true,resolveAsset:()=> 'javascript:alert(1)'});f.clock.start();await flush();assert.equal(f.created(),0);assert.equal(f.clock.error,'MEDIA_UNAVAILABLE');});
test('scene transition detaches old media callbacks',async()=>{const f=fixture({enabled:true});f.clock.start();await flush();f.clock.setScene({id:'silent'});f.clock.start();f.audio.ended=true;f.audio.dispatchEvent(new Event('ended'));f.advance(100);assert.equal(f.clock.read(),100);assert.equal(f.clock.error,null);});
test('volume validation and playback sample storage are bounded',async()=>{const f=fixture({enabled:true});assert.throws(()=>f.clock.setVolume(2));f.clock.setVolume(.3);f.clock.start();await flush();assert.equal(f.audio.volume,.3);for(let i=0;i<1000;i++)f.clock.observePresentation(0);assert.equal(f.clock.inspect().samples,512);});
test('WebVTT export escapes markup, arrows, and multiline cue injection',()=>{const vtt=captionsToVTT([{startMs:0,endMs:1234,text:'<b>A</b>\n\n00:00:00.000 --> 09:00:00.000'}]);assert.match(vtt,/00:00:00.000 --> 00:00:01.234/);assert.ok(!vtt.includes('<b>'));assert.equal(vtt.match(/-->/gu).length,1);assert.throws(()=>captionsToVTT([{startMs:1,endMs:0,text:'bad'}]));});
