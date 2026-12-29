import test from 'node:test';
import assert from 'node:assert/strict';
import {createSample,editProject} from '../src/index.js';
import {createMediaBank,createTransport,saveProjectBundle,readProjectBundle,generateVoiceTake} from '../src/media.js';
function context({duration=1,decode}={}){
 const calls=[];const audio={duration,length:8000*duration,numberOfChannels:1,getChannelData:()=>new Float32Array(8000*duration).fill(.25)};
 return {currentTime:0,state:'running',destination:{},calls,decodeAudioData:decode|| (async()=>audio),resume:async()=>{},close:async()=>{},createBufferSource(){const s={connect(){},disconnect(){calls.push('disconnect');},start(...args){calls.push(['start',...args]);},stop(){calls.push('stop');}};return s;},createGain(){return {connect(){},disconnect(){},gain:{setValueAtTime(...args){calls.push(['gain',...args]);},linearRampToValueAtTime(...args){calls.push(['ramp',...args]);}}};}};
}
const data=()=>new Uint8Array([82,73,70,70,1,2,3,4]).buffer;
async function localProject(){const bank=createMediaBank({contextFactory:()=>context()});const asset=await bank.ingest('local-audio','New voice','audio/wav',data());const project=editProject(createSample(),p=>p.assets.push(asset));return {bank,project,asset};}
test('local bundle round-trips metadata and exact original audio bytes',async()=>{const {bank,project}=await localProject();const text=await saveProjectBundle(project,bank),read=await readProjectBundle(text);assert.deepEqual(read.project,project);assert.deepEqual(read.media[0].bytes,data());assert.equal(bank.waveform('local-audio').length,160);await bank.destroy();});
test('bundle rejects corrupt, duplicate, missing and unknown records',async()=>{const {bank,project}=await localProject(),text=await saveProjectBundle(project,bank),lines=text.trim().split('\n');const changed=JSON.parse(lines[1]);changed.data=btoa('00000000');for(const bad of [lines[0],text+lines[1],lines[0]+'\n'+JSON.stringify(changed),'{"format":"unknown"}'])await assert.rejects(readProjectBundle(bad));await bank.destroy();});
test('plain sample bundle names host media without embedding or fetching it',async()=>{const bank={bytes(){throw Error('unexpected')}};const read=await readProjectBundle(await saveProjectBundle(createSample(),bank));assert.equal(read.media.length,0);assert.equal(read.project.assets[0].source,'sample');});
test('media identity cannot be rebound to different source metadata',async()=>{const {bank,asset}=await localProject();await assert.rejects(bank.load({...asset,sha256:'0'.repeat(64)}),/identity changed/);await assert.rejects(bank.ingest(asset.id,'again','audio/wav',data()),/already exists/);await bank.destroy();});
test('clearing during decode prevents a late buffer from returning to the bank',async()=>{let resolve;const ctx=context({decode:()=>new Promise(r=>resolve=r)}),bank=createMediaBank({contextFactory:()=>ctx});const promise=bank.ingest('late','Late','audio/wav',data());await new Promise(r=>setTimeout(r,10));bank.clear();resolve({duration:1,length:8,numberOfChannels:1,getChannelData:()=>new Float32Array(8)});await assert.rejects(promise,/superseded/);assert.equal(bank.get('late'),undefined);await bank.destroy();});
test('media files are bounded and reject unsupported type',async()=>{const bank=createMediaBank({contextFactory:()=>context()});await assert.rejects(bank.ingest('a','A','text/html',data()));await assert.rejects(bank.ingest('a','A','audio/wav',new ArrayBuffer(8*1024*1024+1)));await bank.destroy();});
function harness({audible=false,load=async()=>{},audioDuration=20}={}){let now=0,callback=null;const frames=[],states=[],ctx=context({duration:audioDuration}),bank={context:()=>ctx,load,get:()=>({duration:audioDuration})};const transport=createTransport({bank,onFrame:t=>frames.push(t),onState:s=>states.push(s),now:()=>now,request:fn=>{callback=fn;return 1;},cancel:()=>{callback=null;}});transport.load(createSample());transport.setSound(audible);return {transport,ctx,frames,states,tick(ms){now+=ms;ctx.currentTime+=ms/1000;const fn=callback;callback=null;fn?.();},hasFrame:()=>!!callback};}
test('silent transport uses elapsed time, never touches audio, and pause is stable',async()=>{let loads=0;const h=harness({load:async()=>{loads++;}});await h.transport.play();h.tick(400);assert.equal(h.transport.inspect().timeMs,400);h.transport.pause();h.tick(1000);assert.equal(h.transport.inspect().timeMs,400);assert.equal(loads,0);assert.equal(h.hasFrame(),false);});
test('audible transport shares Web Audio time and preserves source offsets',async()=>{const h=harness({audible:true});h.transport.seek(500);await h.transport.play();h.tick(430);assert.equal(Math.round(h.transport.inspect().timeMs),900);const calls=h.ctx.calls.filter(c=>Array.isArray(c)&&c[0]==='start');assert.equal(calls.length,3);assert.equal(calls[0][2],.5);h.transport.pause();assert.equal(h.ctx.calls.filter(c=>c==='stop').length,3);});
test('loop playback schedules only the overlapping portion of each take',async()=>{
  const h=harness({audible:true});
  h.transport.setLoop({startMs:250,endMs:750});
  await h.transport.play();
  const starts=h.ctx.calls.filter(c=>Array.isArray(c)&&c[0]==='start');
  assert.deepEqual(starts,[['start',.03,.25,.5]]);
  h.transport.destroy();
});
test('cancelling preparation cannot start stale media playback',async()=>{let resolve;const h=harness({audible:true,load:()=>new Promise(r=>resolve=r)});const p=h.transport.play();await Promise.resolve();await Promise.resolve();h.transport.pause();resolve();await p;assert.equal(h.transport.inspect().state,'paused');assert.equal(h.ctx.calls.some(c=>Array.isArray(c)&&c[0]==='start'),false);});
test('actual decoded audio bounds are checked instead of trusting metadata',async()=>{const h=harness({audible:true,audioDuration:.5});await h.transport.play();assert.equal(h.transport.inspect().state,'paused');assert.match(h.states.at(-1).error,/decoded source/);assert.equal(h.ctx.calls.some(c=>Array.isArray(c)&&c[0]==='start'),false);});
test('invalid playhead/loop are rejected; project replacement clears loop',async()=>{const h=harness();assert.throws(()=>h.transport.seek(NaN));assert.throws(()=>h.transport.setLoop({startMs:1000,endMs:500}));h.transport.setLoop({startMs:0,endMs:500});h.transport.load(createSample());await h.transport.play();h.tick(800);assert.equal(h.transport.inspect().timeMs,800);});
test('provider styles are capability checked before a request is sent',async()=>{let calls=0;const provider={capabilities:{name:'Test voice',voices:[{id:'voice',styles:['calm']}]},generate:async()=>{calls++;return {bytes:data(),mime:'audio/wav'};}};const req={text:'Read this.',clipId:'voice.one',revision:4,voiceId:'voice',style:'calm'};await assert.rejects(generateVoiceTake(provider,{...req,style:'unsupported'}));assert.equal(calls,0);const result=await generateVoiceTake(provider,req);assert.equal(result.origin.revision,4);assert.equal(result.origin.style,'calm');assert.equal(calls,1);});
test('late generation retains origin and aborted results never become takes',async()=>{let resolve;const provider={capabilities:{name:'Test',voices:[{id:'v',styles:['neutral']}]},generate:()=>new Promise(r=>resolve=r)};const ctrl=new AbortController(),req={text:'Origin script',revision:3,clipId:'clip',voiceId:'v',style:'neutral'};const promise=generateVoiceTake(provider,req,{signal:ctrl.signal});ctrl.abort();resolve({bytes:data(),mime:'audio/wav'});await assert.rejects(promise,/cancelled/);});
test('generation provenance cannot be rewritten by mutating the request while pending',async()=>{let resolve;const provider={capabilities:{name:'Test',voices:[{id:'v',styles:['neutral']}]},generate:()=>new Promise(r=>resolve=r)};const request={text:'Original',revision:2,clipId:'clip',voiceId:'v',style:'neutral'},pending=generateVoiceTake(provider,request);request.text='Newer';request.revision=9;resolve({bytes:data(),mime:'audio/wav'});const result=await pending;assert.equal(result.origin.text,'Original');assert.equal(result.origin.revision,2);});

test('decoded durations quantize to the nearest project millisecond, not a biased floor',async()=>{
  for(const [duration,expected] of [[8.999979166666667,9000],[2.3454,2345],[2.3456,2346],[.000125,1]]){
    const bank=createMediaBank({contextFactory:()=>context({duration})});
    const asset=await bank.ingest('quantized','Quantized','audio/wav',data());
    assert.equal(asset.durationMs,expected);assert.equal(bank.get(asset.id).duration,duration);
    assert.ok(Math.abs(asset.durationMs-duration*1000)<1);
    await bank.destroy();
  }
});
