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
test('rejected play and stalled starts have bounded recovery',async()=>{const f=fixture({enabled:true});f.audio.play=()=>Promise.reject(new Error('denied'));f.clock.start();await flush();assert.equal(f.clock.error,'MEDIA_PLAY_REJECTED');assert.equal(f.timers.size,0);const pending=fixture({enabled:true});pending.audio.play=()=>new Promise(()=>{});pending.clock.start();[...pending.timers.values()][0]();assert.equal(pending.clock.error,'MEDIA_START_TIMEOUT');});
test('late play resolution cannot revive a paused or destroyed clock',async()=>{const f=fixture({enabled:true});let resolve;f.audio.play=()=>new Promise(r=>resolve=r);f.clock.start();f.clock.pause();resolve();await flush();assert.equal(f.audio.paused,true);assert.equal(f.clock.running,false);assert.equal(f.timers.size,0);f.clock.destroy();f.clock.destroy();assert.equal(f.audio.src,'');});
test('a destroyed clock cannot pause shared media reclaimed by its replacement',async()=>{
  const audio=new Audio();let calls=0,resolveOld,resolveNew;
  audio.play=()=>{audio.paused=false;return new Promise(resolve=>{if(calls++===0)resolveOld=resolve;else resolveNew=resolve;});};
  const createClock=()=>{const timers=new Map();let timer=0;const clock=new NarrationClock({
    now:()=>0,enabled:true,resolveAsset:()=> 'https://example.test/voice.wav',createAudio:()=>audio,
    setTimer:fn=>{timers.set(++timer,fn);return timer;},clearTimer:id=>timers.delete(id),
  });clock.setScene(scene);return clock;};
  const oldClock=createClock();oldClock.start();oldClock.destroy();
  const replacement=createClock();replacement.start();assert.equal(audio.paused,false);
  resolveOld();await flush();assert.equal(audio.paused,false);
  resolveNew();await flush();replacement.destroy();
});
test('rate and explicit seek reanchor without accumulating time',async()=>{const f=fixture();f.clock.start();f.advance(100);f.clock.setRate(2);f.advance(100);assert.equal(f.clock.read(),300);f.clock.setTime(2000);f.advance(100);assert.equal(f.clock.read(),2200);f.clock.setScene({id:'next'});assert.equal(f.clock.read(),0);assert.equal(f.clock.running,false);});
test('quiet decoder stall does not leave an infinite unresolved wait',async()=>{const f=fixture({enabled:true,stallMs:200});f.clock.start();await flush();f.advance(201);assert.equal(f.clock.read(),0);assert.equal(f.clock.error,'MEDIA_STALLED');});
test('only the host resolver can supply audio and unsafe schemes fail closed',async()=>{const f=fixture({enabled:true,resolveAsset:()=> 'javascript:alert(1)'});f.clock.start();await flush();assert.equal(f.created(),0);assert.equal(f.clock.error,'MEDIA_UNAVAILABLE');});
test('scene transition detaches old media callbacks',async()=>{const f=fixture({enabled:true});f.clock.start();await flush();f.clock.setScene({id:'silent'});f.clock.start();f.audio.ended=true;f.audio.dispatchEvent(new Event('ended'));f.advance(100);assert.equal(f.clock.read(),100);assert.equal(f.clock.error,null);});
test('volume validation and playback sample storage are bounded',async()=>{const f=fixture({enabled:true});assert.throws(()=>f.clock.setVolume(2));f.clock.setVolume(.3);f.clock.start();await flush();assert.equal(f.audio.volume,.3);for(let i=0;i<1000;i++)f.clock.observePresentation(0);assert.equal(f.clock.inspect().samples,512);});
test('WebVTT export escapes markup, arrows, and multiline cue injection',()=>{const vtt=captionsToVTT([{startMs:0,endMs:1234,text:'<b>A</b>\n\n00:00:00.000 --> 09:00:00.000'}]);assert.match(vtt,/00:00:00.000 --> 00:00:01.234/);assert.ok(!vtt.includes('<b>'));assert.equal(vtt.match(/-->/gu).length,1);assert.throws(()=>captionsToVTT([{startMs:1,endMs:0,text:'bad'}]));});

test('delayed playing delivery preserves decoded time on a cold chapter seek', async () => {
  for (const rate of [0.5, 1, 2]) {
    const f = fixture({enabled:true, onFailure:'text'});
    f.clock.setRate(rate);
    f.clock.setTime(1500);
    f.audio.readyState = 0;
    f.clock.start();
    f.audio.dispatchEvent(new Event('waiting'));
    f.advance(80);
    assert.equal(f.clock.read(), 1500);
    // The decoder keeps running while the main thread paints a frame.
    f.advance(420);
    f.audio.readyState = 4;
    f.audio.currentTime = 1.5 + .4 * rate;
    f.audio.dispatchEvent(new Event('playing'));
    await flush();
    f.advance(20);
    f.audio.currentTime = 1.5 + .42 * rate;
    assert.equal(Math.round(f.clock.read()), 1500 + 420 * rate);
    assert.equal(f.clock.inspect().authority, 'audio');
    assert.equal(f.clock.error, null);
  }
});

test('playing cannot validate a jump or save unused buffering time for a later jump', async () => {
  for (const [atEvent, after] of [[2.3, 2.32], [1.52, 1.9], [1.99, 2.16]]) {
    const f = fixture({enabled:true});
    f.clock.setTime(1500);
    f.clock.start();
    f.advance(400);
    f.audio.currentTime = atEvent;
    f.audio.dispatchEvent(new Event('playing'));
    await flush();
    f.advance(20);
    f.audio.currentTime = after;
    assert.equal(f.clock.read(), 1500);
    assert.equal(f.clock.error, 'MEDIA_CLOCK_INVALID');
  }
});

test('verified audio progress after a seek can end a wait without another playing event', async () => {
  const f = fixture({enabled:true});
  f.clock.setTime(1800);
  f.clock.start();
  await flush();
  f.audio.dispatchEvent(new Event('playing'));
  f.audio.readyState = 2;
  f.audio.seeking = true;
  f.audio.dispatchEvent(new Event('waiting'));
  f.advance(50);
  f.audio.currentTime = 1.85;
  assert.equal(f.clock.read(), 1800);
  f.audio.seeking = false;
  f.audio.currentTime = 1.8;
  f.audio.dispatchEvent(new Event('seeked'));
  f.advance(1000);
  assert.equal(f.clock.read(), 1800);
  assert.equal(f.clock.buffering, true);
  f.advance(100);
  f.audio.currentTime = 1.9;
  assert.equal(f.clock.read(), 1900);
  assert.equal(f.clock.buffering, false);
  assert.equal(f.clock.error, null);
  assert.equal(f.events.at(-1).type, 'narration-playing');
  f.clock.pause();
  f.audio.currentTime = 2;
  assert.equal(f.clock.read(), 1900);
});

test('waiting cannot build up credit for a clock jump or bypass a pending play', async () => {
  const f = fixture({enabled:true});
  let resolvePlay;
  f.audio.play = () => new Promise(resolve => {resolvePlay = resolve;});
  f.clock.start();
  f.audio.paused = false;
  f.audio.readyState = 2;
  f.audio.currentTime = .1;
  f.advance(100);
  assert.equal(f.clock.read(), 0);
  f.audio.currentTime = .2;
  f.advance(100);
  assert.equal(f.clock.read(), 0, 'A new take must complete its first play.');
  resolvePlay();
  await flush();
  f.audio.currentTime = 0;
  f.advance(4000);
  assert.equal(f.clock.read(), 0);
  f.audio.currentTime = 4;
  f.advance(20);
  assert.equal(f.clock.read(), 0);
  assert.equal(f.clock.error, 'MEDIA_CLOCK_INVALID');
});

test('an already playing take can prove a pending resume by consecutive decoded samples', async () => {
  const f = fixture({enabled:true});
  f.clock.start();
  await flush();
  f.advance(2700);
  f.audio.currentTime = 2.7;
  f.clock.pause();

  let resolveResume;
  f.audio.play = () => {
    f.audio.paused = false;
    return new Promise(resolve => {resolveResume = resolve;});
  };
  f.audio.readyState = 2;
  f.clock.start();
  f.audio.dispatchEvent(new Event('waiting'));
  f.advance(100);
  f.audio.currentTime = 2.8;
  assert.equal(f.clock.read(), 2700);
  assert.equal(f.timers.size, 1);
  f.advance(20);
  assert.equal(f.clock.read(), 2700);
  f.advance(80);
  f.audio.currentTime = 2.9;
  assert.equal(f.clock.read(), 2900);
  assert.equal(f.timers.size, 0);
  assert.equal(f.clock.buffering, false);
  resolveResume();
  await flush();
  assert.equal(f.clock.buffering, false);
  f.advance(2600);
  f.audio.currentTime = 5.5;
  assert.equal(f.clock.read(), 5500);
  assert.equal(f.clock.error, null);
});

test('a single seek offset on a stalled resume still times out', async () => {
  const f = fixture({enabled:true});
  f.clock.start();
  await flush();
  f.clock.pause();
  f.audio.play = () => {f.audio.paused = false;return new Promise(()=>{});};
  f.clock.start();
  f.audio.currentTime = .015;
  for (let i=0; i<3; i++) {
    f.advance(100);
    assert.equal(f.clock.read(), 0);
  }
  [...f.timers.values()][0]();
  assert.equal(f.clock.error, 'MEDIA_START_TIMEOUT');
});

test('a cold chapter seek sets the start position without polling ranges before metadata', async () => {
  const f = fixture({enabled:true});
  let reads = 0;
  f.audio.readyState = 0;
  Object.defineProperty(f.audio, 'seekable', {get() {
    reads++;
    return {length:1, start:()=>0, end:()=>5};
  }});
  f.clock.setTime(1500);
  f.clock.start();
  assert.equal(f.audio.paused, false);
  assert.equal(f.audio.currentTime, 1.5);
  assert.equal(reads, 0);
  f.audio.readyState = 4;
  await flush();
  f.advance(100);
  f.audio.currentTime = 1.6;
  assert.equal(f.clock.read(), 1600);
  f.clock.pause();
  f.clock.setTime(2200);
  f.clock.start();
  await flush();
  assert.equal(reads, 1);
  assert.equal(f.audio.currentTime, 2.2);
});

test('a cold take that lost its starting offset can reopen once without moving the clock', async () => {
  const f = fixture({enabled:true,onFailure:'text'});
  let loads = 0, rejectFirst;
  f.audio.load = () => {loads++;f.audio.readyState = 0;};
  f.audio.play = () => {
    f.audio.paused = false;
    return loads ? Promise.resolve() : new Promise((resolve,reject) => {rejectFirst = reject;});
  };
  f.audio.readyState = 0;
  f.clock.setTime(1500);
  f.clock.start();
  f.audio.readyState = 4;
  f.audio.currentTime = 0;
  f.audio.dispatchEvent(new Event('playing'));
  assert.equal(loads,1);
  assert.equal(f.created(),1);
  assert.equal(f.audio.currentTime,1.5);
  assert.equal(f.clock.read(),1500);
  assert.equal(f.timers.size,1);
  f.audio.readyState = 4;
  rejectFirst(new Error('aborted by load'));
  await flush();
  f.audio.dispatchEvent(new Event('playing'));
  f.advance(250);
  f.audio.currentTime = 1.75;
  assert.equal(f.clock.read(),1750);
  assert.equal(f.clock.error,null);
  assert.equal(f.timers.size,0);
});

test('a repeated cold clamp fails closed and a paused take cannot reopen', async () => {
  for (const paused of [false,true]) {
    const f = fixture({enabled:true,onFailure:'text'});
    let loads = 0;
    f.audio.load = () => {loads++;f.audio.readyState = 0;};
    f.audio.readyState = 0;
    f.clock.setTime(1500);
    f.clock.start();
    if (paused) f.clock.pause();
    for (let i=0; i<2; i++) {
      f.audio.readyState = 4;
      f.audio.currentTime = 0;
      f.audio.dispatchEvent(new Event('playing'));
      await flush();
    }
    assert.equal(f.clock.read(),1500);
    assert.equal(loads,paused ? 0 : 1);
    assert.equal(f.clock.error,paused ? null : 'MEDIA_CLOCK_INVALID');
    assert.equal(f.audio.paused,true);
  }
});

test('a cold decoder stuck at the cue reopens once within the original stall deadline', async () => {
  for (const stuck of [false,true]) {
    const f = fixture({enabled:true,timeoutMs:500,stallMs:2000});
    let loads = 0;
    f.audio.load = () => {loads++;f.audio.readyState = 0;f.audio.seeking = false;};
    f.audio.readyState = 0;
    f.clock.setTime(1500);
    f.clock.start();
    f.audio.readyState = 4;
    f.audio.dispatchEvent(new Event('playing'));
    await flush();
    f.audio.seeking = stuck;
    f.advance(500);
    assert.equal(f.clock.read(),1500);
    assert.equal(loads,0);
    f.advance(1);
    assert.equal(f.clock.read(),1500);
    assert.equal(loads,1);
    assert.equal(f.audio.currentTime,1.5);
    f.audio.readyState = 4;
    await flush();
    f.advance(200);
    if (!stuck) f.audio.currentTime=1.7;
    assert.equal(f.clock.read(),stuck ? 1500 : 1700);
    f.advance(1300);
    if (!stuck) f.audio.currentTime=3;
    assert.equal(f.clock.read(),stuck ? 1500 : 3000);
    assert.equal(f.clock.error,stuck ? 'MEDIA_STALLED' : null);
    assert.equal(loads,1);
  }
});

test('a cold seek cannot reopen after pause or confirmed playback', async () => {
  for (const pause of [true,false]) {
    const f = fixture({enabled:true,timeoutMs:500,stallMs:2000});
    let loads = 0;
    f.audio.load = () => {loads++;};
    f.audio.readyState = 0;
    f.clock.setTime(1500);
    f.clock.start();
    f.audio.readyState = 4;
    await flush();
    if (pause) f.clock.pause();
    else {
      f.advance(200);
      f.audio.currentTime=1.7;
      assert.equal(f.clock.read(),1700);
    }
    f.advance(600);
    assert.equal(f.clock.read(),pause ? 1500 : 1700);
    assert.equal(loads,0);
    f.advance(1500);
    f.clock.read();
    assert.equal(f.clock.error,pause ? null : 'MEDIA_STALLED');
  }
});

test('a fully buffered nonseekable take resumes in place at a nearby action barrier', async () => {
  const f = fixture({enabled:true, onFailure:'text'});
  let seconds = 0;
  f.audio.seekable = {length:1, start:()=>0, end:()=>0};
  // Chromium clamps every seek to zero when an HTTP host lacks byte ranges.
  Object.defineProperty(f.audio, 'currentTime', {get:()=>seconds, set:()=>{seconds=0;}});
  f.clock.start(); await flush();
  f.advance(1820); seconds=1.82;
  f.clock.pause();
  f.clock.setTime(1800);
  f.clock.start(); await flush();
  assert.equal(f.clock.read(),1820);
  assert.equal(f.clock.inspect().authority,'audio');
  f.clock.pause(); f.clock.start(); await flush();
  assert.equal(f.clock.read(),1820);
  assert.equal(f.clock.inspect().authority,'audio');
  f.clock.pause(); f.clock.setTime(3500); f.clock.start(); await flush();
  assert.equal(f.clock.read(),3500);
  assert.equal(f.clock.inspect().authority,'text');
  assert.equal(f.audio.paused,true);
  assert.equal(seconds,1.82,'A distant nonseekable request cannot replay the beginning.');
});

test('a seekable take observes precise authored seeks even near the current position', async () => {
  const f = fixture({enabled:true});
  f.audio.seekable = {length:1, start:()=>0, end:()=>5};
  f.clock.start(); await flush();
  f.advance(1820); f.audio.currentTime=1.82;
  f.clock.pause(); f.clock.setTime(1800); f.clock.start(); await flush();
  assert.equal(f.audio.currentTime,1.8);
  assert.equal(f.clock.read(),1800);
});

test('partial and disjoint media ranges cannot start a take at the wrong cue', async () => {
  for (const [intervals, requested] of [
    [[[0, 2]], 3500], [[[0, 2], [3, 5]], 2500], [[[1, 5]], 300], [[[1, 5]], 0], [[], 2100],
  ]) {
    const f = fixture({enabled:true, onFailure:'text'});
    f.audio.currentTime = 1.2;
    f.audio.seekable = {length:intervals.length, start:i=>intervals[i][0], end:i=>intervals[i][1]};
    let plays = 0;
    f.audio.play = () => { plays++; return Promise.resolve(); };
    f.clock.setTime(requested);
    f.clock.start(); await flush();
    assert.equal(plays,0);
    assert.equal(f.audio.currentTime,1.2);
    assert.equal(f.clock.inspect().error,'MEDIA_SEEK_UNAVAILABLE');
    assert.equal(f.clock.inspect().authority,'text');
    assert.equal(f.clock.read(),requested);
  }
});

test('a later seekable interval can start exactly and a gap honors pause-on-failure', async () => {
  const f = fixture({enabled:true});
  f.audio.seekable = {length:2, start:i=>[0,3][i], end:i=>[2,5][i]};
  f.clock.setTime(3550);
  f.clock.start(); await flush();
  assert.equal(f.audio.currentTime,3.55);
  assert.equal(f.clock.inspect().authority,'audio');
  f.clock.setTime(2500); await flush();
  f.advance(500);
  assert.equal(f.clock.read(),2500);
  assert.equal(f.clock.inspect().error,'MEDIA_SEEK_UNAVAILABLE');
  assert.equal(f.audio.paused,true);
});

test('progressive media resumes without seeking back through the live edge of the buffer', async () => {
  const f = fixture({enabled:true});
  f.clock.start(); await flush();
  f.advance(1831);
  f.audio.currentTime = 1.831;
  f.audio.seekable = {length:1, start:()=>0, end:()=>1.831};
  f.clock.pause(); f.clock.setTime(1800); f.clock.start(); await flush();
  assert.equal(f.audio.currentTime,1.831);
  assert.equal(f.clock.read(),1831);
});
