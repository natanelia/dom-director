import {parseJSON} from '@dom-director/core/data';
import {requireProject,sceneTimeline} from './project.js';
const MAX_ASSET=8*1024*1024,MAX_TOTAL=24*1024*1024,MAX_BUNDLE=36*1024*1024;
const check=(ok,message)=>{if(!ok)throw new Error(message);};
const abort=signal=>{if(signal?.aborted)throw new DOMException('Operation cancelled.','AbortError');};
export async function digest(bytes){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');}
export function createMediaBank({resolveSample,contextFactory=()=>new AudioContext()}={}){
  const raw=new Map(),decoded=new Map(),peaks=new Map(),signatures=new Map(),versions=new Map(),pending=new Set();let context=null,disposed=false,generation=0,reserved=0;
  const version=id=>generation+':'+(versions.get(id)||0);
  const signature=a=>JSON.stringify([a.source,a.sample||null,a.sha256||null]);
  const ctx=()=>{check(!disposed,'Media bank was closed.');return context||(context=contextFactory());};
  async function decode(id,bytes,signal,expected=version(id)){
    abort(signal);check(bytes.byteLength>0&&bytes.byteLength<=MAX_ASSET,'Audio file must be at most 8 MiB.');
    const audio=await ctx().decodeAudioData(bytes.slice(0));abort(signal);check(!disposed&&expected===version(id),'Media preparation was superseded.');
    check(audio.duration>0&&audio.duration<=180&&audio.numberOfChannels<=2,'Use mono/stereo audio no longer than 180 seconds.');
    const used=[...decoded.entries()].filter(([key])=>key!==id).reduce((n,[,a])=>n+a.length*a.numberOfChannels*4,0);
    check(used+audio.length*audio.numberOfChannels*4<=128*1024*1024,'Decoded audio memory limit reached. Open a smaller project.');
    const samples=audio.getChannelData(0),values=[];for(let i=0;i<160;i++){const start=Math.floor(i*samples.length/160),end=Math.floor((i+1)*samples.length/160);let max=0;for(let j=start;j<end;j++)max=Math.max(max,Math.abs(samples[j]));values.push(max);}
    decoded.set(id,audio);peaks.set(id,values);return audio;
  }
  async function ingest(id,name,mime,bytes,{signal}={}){
    check(!disposed,'Media bank was closed.');check(bytes instanceof ArrayBuffer&&bytes.byteLength>0&&bytes.byteLength<=MAX_ASSET,'Audio file must be at most 8 MiB.');
    check(/^audio\/(mpeg|mp3|wav|x-wav|webm|ogg|mp4)$/u.test(mime),'Use MP3, WAV, Ogg, MP4 audio or WebM audio.');
    check([...raw.values()].reduce((n,b)=>n+b.byteLength,0)+reserved+bytes.byteLength<=MAX_TOTAL,'Local audio budget is 24 MiB.');
    check(!raw.has(id)&&!decoded.has(id)&&!pending.has(id)&&!signatures.has(id),'Asset identity already exists.');
    bytes=bytes.slice(0);pending.add(id);reserved+=bytes.byteLength;const expected=version(id);
    try{const hash=await digest(bytes);abort(signal);const audio=await decode(id,bytes,signal,expected);abort(signal);
      // Project time is whole milliseconds; quantize to nearest ms, never stretch samples.
      const asset={id,name:name.slice(0,200),mime,durationMs:Math.max(1,Math.round(audio.duration*1000)),source:'local',sha256:hash};
      raw.set(id,bytes.slice(0));signatures.set(id,signature(asset));return asset;
    }catch(error){decoded.delete(id);peaks.delete(id);throw error;}finally{pending.delete(id);reserved-=bytes.byteLength;}
  }
  async function load(asset,{signal}={}){
    abort(signal);check(!disposed,'Media bank was closed.');check(!pending.has(asset.id),'Audio is still being imported.');const expected=version(asset.id),sig=signature(asset);
    if(signatures.has(asset.id))check(signatures.get(asset.id)===sig,'Audio identity changed; reopen the project with the correct media.');
    // Reserve source identity before asynchronous fetch/decode, not after it.
    signatures.set(asset.id,sig);
    if(decoded.has(asset.id))return decoded.get(asset.id);
    if(raw.has(asset.id))return decode(asset.id,raw.get(asset.id),signal);
    check(asset.source==='sample'&&typeof resolveSample==='function','Audio is missing. Reopen a bundle that includes its media.');
    const source=resolveSample(asset.sample);check(typeof source==='string','Sample audio was not approved by the host.');
    const response=await fetch(source,{signal,credentials:'omit',redirect:'error'});check(response.ok,'Prepared audio could not be loaded.');
    check(Number(response.headers.get('content-length')||0)<=MAX_ASSET,'Prepared audio is too large.');
    const reader=response.body.getReader(),parts=[];let size=0;
    try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;check(size<=MAX_ASSET,'Prepared audio is too large.');parts.push(value);}}finally{await reader.cancel();}
    const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
    const audio=await decode(asset.id,bytes.buffer,signal,expected);signatures.set(asset.id,sig);return audio;
  }
  return {context:ctx,ingest,load,get:id=>decoded.get(id),waveform:id=>peaks.get(id)||null,bytes:id=>raw.get(id)?.slice(0)||null,
    remove(id){versions.set(id,(versions.get(id)||0)+1);raw.delete(id);decoded.delete(id);peaks.delete(id);signatures.delete(id);},
    clear(){generation++;raw.clear();decoded.clear();peaks.clear();signatures.clear();},
    async destroy(){disposed=true;generation++;raw.clear();decoded.clear();peaks.clear();signatures.clear();if(context&&context.state!=='closed')await context.close();},
  };
}
function b64(bytes){let out='';for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(out);}
export async function saveProjectBundle(input,bank){
  const project=requireProject(input),files=[],records=[];
  for(const asset of project.assets.filter(a=>a.source==='local')){
    const bytes=bank.bytes(asset.id);check(bytes,'Local audio “'+asset.name+'” is missing.');const hash=await digest(bytes);check(hash===asset.sha256,'Audio digest changed.');
    const data=new Uint8Array(bytes),parts=[];for(let start=0;start<data.length;start+=196608)parts.push(b64(data.subarray(start,start+196608)));
    files.push({id:asset.id,sha256:hash,byteLength:data.length,chunks:parts.length});parts.forEach((data,index)=>records.push(JSON.stringify({id:asset.id,index,data})));
  }
  const lines=[JSON.stringify({format:'dom-director-studio/1',project,files}),...records];
  for(const line of lines)parseJSON(line);
  const text=lines.join('\n')+'\n';check(new TextEncoder().encode(text).length<=MAX_BUNDLE,'Project bundle exceeds 36 MiB.');return text;
}
export async function readProjectBundle(text){
  check(typeof text==='string'&&text.length<=MAX_BUNDLE&&new TextEncoder().encode(text).length<=MAX_BUNDLE,'Project file exceeds 36 MiB.');
  const lines=text.trim().split('\n');check(lines.length<=256,'Project bundle contains too many chunks.');
  const h=parseJSON(lines.shift());check(h&&Object.keys(h).sort().join(',')==='files,format,project'&&h.format==='dom-director-studio/1'&&Array.isArray(h.files),'Unsupported project bundle.');
  const project=requireProject(h.project),files=new Map(),used=new Set();let total=0;
  for(const f of h.files){check(f&&Object.keys(f).sort().join(',')==='byteLength,chunks,id,sha256'&&typeof f.id==='string'&&!files.has(f.id),'Invalid asset manifest.');const asset=project.assets.find(a=>a.id===f.id&&a.source==='local');check(asset&&asset.sha256===f.sha256&&Number.isInteger(f.byteLength)&&f.byteLength>0&&f.byteLength<=MAX_ASSET&&Number.isInteger(f.chunks)&&f.chunks===Math.ceil(f.byteLength/196608),'Invalid audio manifest.');total+=f.byteLength;check(total<=MAX_TOTAL,'Local audio budget exceeded.');files.set(f.id,{...f,bytes:new Uint8Array(f.byteLength),asset});}
  check(files.size===project.assets.filter(a=>a.source==='local').length,'Bundle is missing local media.');
  for(const line of lines){const r=parseJSON(line);check(r&&Object.keys(r).sort().join(',')==='data,id,index','Invalid media chunk.');const f=files.get(r.id),key=r.id+':'+r.index;check(f&&Number.isInteger(r.index)&&r.index>=0&&r.index<f.chunks&&!used.has(key)&&typeof r.data==='string'&&r.data.length<=262144&&/^[A-Za-z0-9+/]*={0,2}$/u.test(r.data),'Invalid or duplicate media chunk.');used.add(key);const value=atob(r.data),offset=r.index*196608;check(value.length===Math.min(196608,f.byteLength-offset),'Incomplete media chunk.');for(let i=0;i<value.length;i++)f.bytes[offset+i]=value.charCodeAt(i);}
  check(used.size==[...files.values()].reduce((n,f)=>n+f.chunks,0),'Missing media chunks.');
  for(const f of files.values())check(await digest(f.bytes)===f.sha256,'Audio checksum does not match.');
  return {project,media:[...files.values()].map(f=>({asset:f.asset,bytes:f.bytes.buffer}))};
}
/** One Web Audio master clock when audible, one monotonic clock when silent. */
export function createTransport({bank,onFrame,onState,now=()=>performance.now(),request=fn=>requestAnimationFrame(fn),cancel=id=>cancelAnimationFrame(id)}){
  let project=null,time=0,state='paused',audible=false,epoch=0,frame=null,base=0,anchor=0,audio=false,nodes=[],controller=null,loop=null,disposed=false;
  const current=()=>state==='playing'?Math.max(base,base+(audio?bank.context().currentTime*1000:now())-anchor):time;
  function notify(){onState?.({state,timeMs:time,audible});}
  function stopNodes(){for(const {source,gain} of nodes){try{source.stop();}catch{}source.disconnect();gain.disconnect();}nodes=[];}
  function pause(){time=current();epoch++;controller?.abort();controller=null;if(frame!==null)cancel(frame);frame=null;stopNodes();state='paused';notify();return time;}
  function render(t){time=t;onFrame?.(t);}
  async function play(){
    if(disposed||state==='playing'||state==='preparing'||!project)return;
    const token=++epoch;controller=new AbortController();state='preparing';notify();
    try{
      const signal=controller.signal,timeline=sceneTimeline(project);
      const first=loop?.startMs??0,end=loop?.endMs??timeline.at(-1).endMs;
      const from=time>=end||time<first?first:time;
      const offsets=new Map(timeline.map(s=>[s.id,s.startMs]));
      // A silent card can loop without preparing or starting the next scene's narration.
      const voice=project.tracks.filter(t=>t.kind==='voice'&&t.enabled).flatMap(t=>t.clips.filter(c=>{
        const start=offsets.get(c.sceneId)+c.startMs;
        return c.assetId&&start<end&&start+c.durationMs>from;
      }));
      audio=audible&&voice.length>0;
      if(audio){const ctx=bank.context();await ctx.resume();check(ctx.state==='running','Audio could not start. Enable sound from a user gesture.');for(const id of new Set(voice.map(c=>c.assetId))){await bank.load(project.assets.find(a=>a.id===id),{signal});abort(signal);}}
      if(token!==epoch||disposed)return;
      if(audio)for(const c of voice)check(c.sourceInMs+c.durationMs<=bank.get(c.assetId).duration*1000+2,'A voice clip exceeds the decoded source. Trim it or replace the take.');
      base=time=from;anchor=audio?bank.context().currentTime*1000+30:now();
      if(audio){const ctx=bank.context();
        for(const c of voice){const start=offsets.get(c.sceneId)+c.startMs;
          const skip=Math.max(0,time-start),at=anchor/1000+Math.max(0,start-time)/1000,remaining=(c.durationMs-skip)/1000;
          const source=ctx.createBufferSource(),gain=ctx.createGain();source.buffer=bank.get(c.assetId);source.connect(gain);gain.connect(ctx.destination);
          const level=ms=>c.gain*Math.min(1,c.fadeInMs?ms/c.fadeInMs:1,c.fadeOutMs?(c.durationMs-ms)/c.fadeOutMs:1);
          gain.gain.setValueAtTime(Math.max(0,level(skip)),at);
          if(c.fadeInMs>skip)gain.gain.linearRampToValueAtTime(c.gain,at+(c.fadeInMs-skip)/1000);
          if(c.fadeOutMs){const fade=Math.max(skip,c.durationMs-c.fadeOutMs);gain.gain.setValueAtTime(Math.max(0,level(fade)),at+(fade-skip)/1000);gain.gain.linearRampToValueAtTime(0,at+remaining);}
          const windowSeconds=(end-Math.max(start,time))/1000;
          source.start(at,(c.sourceInMs+skip)/1000,Math.min(remaining,windowSeconds));nodes.push({source,gain});
        }
      }
      state='playing';notify();
      const tick=()=>{
        if(state!=='playing'||token!==epoch)return;
        const t=current();
        if(t>=end){
          // The loop's exclusive end could be the first frame of a different scene.
          pause();render(loop?.startMs??end);
          if(loop&&epoch===token+1)void play();
          return;
        }
        render(t);
        if(state==='playing'&&token===epoch)frame=request(tick);
      };
      frame=request(tick);
    }catch(error){if(token!==epoch||disposed)return;pause();if(error.name!=='AbortError')onState?.({state:'error',timeMs:time,audible,error:error.message});}
  }
  return {play,pause,
    load(input){pause();project=requireProject(input);time=0;loop=null;render(0);},
    seek(ms){check(Number.isFinite(ms),'Playhead must be finite.');pause();const end=project?.scenes.reduce((n,s)=>n+s.durationMs,0)||0;render(Math.max(0,Math.min(end,ms)));},
    setSound(enabled){pause();audible=!!enabled;notify();},
    setLoop(range){const end=project?.scenes.reduce((n,s)=>n+s.durationMs,0)||0;check(range===null||(Number.isFinite(range.startMs)&&Number.isFinite(range.endMs)&&range.startMs>=0&&range.endMs>range.startMs&&range.endMs<=end),'Loop must fit within the project.');pause();loop=range?{startMs:range.startMs,endMs:range.endMs}:null;},
    inspect(){return {state,timeMs:Math.max(0,current()),audible};},
    destroy(){pause();disposed=true;project=null;},
  };
}
/** A host-supplied generator produces an uncommitted take; this never mutates a project. */
export async function generateVoiceTake(provider,request,{signal}={}){
  check(provider&&typeof provider.generate==='function','No voice-generation service is connected. Import or record a take instead.');
  const capabilities=provider.capabilities;check(capabilities&&typeof capabilities.name==='string'&&Array.isArray(capabilities.voices),'Invalid voice provider.');
  const voice=capabilities.voices.find(v=>v.id===request.voiceId);check(voice&&Array.isArray(voice.styles)&&voice.styles.includes(request.style),'The chosen voice does not support this delivery style.');
  check(typeof request.text==='string'&&request.text.trim()&&request.text.length<=8000&&Number.isInteger(request.revision)&&typeof request.clipId==='string','Invalid voice request.');abort(signal);
  const origin={revision:request.revision,clipId:request.clipId,text:request.text,voiceId:request.voiceId,style:request.style,provider:capabilities.name};
  const result=await provider.generate({text:origin.text,voiceId:origin.voiceId,style:origin.style,signal});abort(signal);
  check(result?.bytes instanceof ArrayBuffer&&result.bytes.byteLength<=MAX_ASSET&&typeof result.mime==='string','Invalid generated audio.');
  return {...result,origin};
}

/**
 * Explicit, single-take listening without a project/playhead or ownership of the
 * host's AudioContext. Each play replaces the previous audition, never the take.
 */
export function createTakeAuditioner({bank,onState,timeoutMs=15000}={}){
  check(bank&&typeof bank.context==='function'&&typeof bank.load==='function','Provide a host-owned media bank.');
  check(Number.isInteger(timeoutMs)&&timeoutMs>=1&&timeoutMs<=60000,'Audition startup timeout must be 1–60000 milliseconds.');
  let current=null,disposed=false,state={state:'idle',assetId:null};
  const inspect=()=>Object.freeze({...state});
  const notify=()=>{onState?.(inspect());};
  function release(token){
    if(!token)return;
    clearTimeout(token.timer);token.timer=null;token.off?.();token.off=null;
    // Clear onended before stopping; even a queued completion cannot affect a newer take.
    if(token.source){token.source.onended=null;try{token.source.stop();}catch{}try{token.source.disconnect();}catch{}token.source=null;}
    if(token.gain){try{token.gain.disconnect();}catch{}token.gain=null;}
    token.controller.abort();
  }
  function stop(){
    if(disposed)return;
    const token=current;current=null;release(token);
    state={state:'idle',assetId:null};notify();
  }
  function wait(promise,signal){
    if(signal.aborted)return Promise.reject(signal.reason);
    return new Promise((resolve,reject)=>{
      const cancel=()=>{signal.removeEventListener('abort',cancel);reject(signal.reason);};
      signal.addEventListener('abort',cancel,{once:true});
      Promise.resolve(promise).then(value=>{signal.removeEventListener('abort',cancel);resolve(value);},error=>{signal.removeEventListener('abort',cancel);reject(error);});
    });
  }
  async function play(asset,options={}){
    if(disposed)return {status:'cancelled'};
    stop();
    // A host state callback may dispose this listener while handling stop().
    if(disposed)return {status:'cancelled'};
    const token={controller:new AbortController(),source:null,gain:null,timer:null,off:null};
    current=token;
    try{
      const {sourceInMs=0,durationMs,gain=1,fadeInMs=0,fadeOutMs=0,signal}=options;
      check(asset&&typeof asset.id==='string'&&asset.id.length>0&&Number.isFinite(asset.durationMs)&&asset.durationMs>0&&asset.durationMs<=180000,'Choose a valid bounded voice take.');
      check(Number.isInteger(sourceInMs)&&sourceInMs>=0&&sourceInMs<180000,'Source start must be a nonnegative whole millisecond.');
      check(durationMs===undefined||(Number.isInteger(durationMs)&&durationMs>0&&durationMs<=180000),'Audition length must be 1–180000 milliseconds.');
      check(Number.isFinite(gain)&&gain>=0&&gain<=2,'Audition volume must be 0–2.');
      check(Number.isInteger(fadeInMs)&&Number.isInteger(fadeOutMs)&&fadeInMs>=0&&fadeOutMs>=0,'Fades must use nonnegative whole milliseconds.');
      check(signal===undefined||(typeof signal?.aborted==='boolean'&&typeof signal.addEventListener==='function'&&typeof signal.removeEventListener==='function'),'Provide an AbortSignal.');
      if(signal?.aborted){stop();return {status:'cancelled'};}
      const input={...asset},internal=token.controller.signal;
      if(signal){const cancel=()=>{if(current===token)stop();};signal.addEventListener('abort',cancel,{once:true});token.off=()=>signal.removeEventListener('abort',cancel);}
      token.timer=setTimeout(()=>token.controller.abort(Error('Voice audition could not start in time. Try listening again.')),timeoutMs);
      state={state:'loading',assetId:input.id};notify();
      if(current!==token||disposed)return {status:'cancelled'};
      // Resume immediately from the explicit click, before awaiting media preparation.
      const context=bank.context();
      await wait(context.resume(),internal);abort(internal);
      check(context.state==='running','Audio could not start. Choose Listen again to allow sound.');
      const buffer=await wait(bank.load(input,{signal:internal}),internal);abort(internal);
      if(current!==token||disposed)return {status:'cancelled'};
      check(context.state==='running','Audio was interrupted. Choose Listen again.');
      check(buffer&&Number.isFinite(buffer.duration)&&buffer.duration>0&&buffer.duration<=180.002,'The decoded take has an invalid duration.');
      const available=buffer.duration*1000-sourceInMs,length=durationMs??available;
      check(available>0&&length>0&&length<=available+2,'The audition exceeds the decoded take. Adjust the source trim.');
      check(fadeInMs+fadeOutMs<=length,'Fades must fit inside the audition.');
      const actual=Math.min(length,available)/1000,at=context.currentTime;
      const source=context.createBufferSource();token.source=source;source.buffer=buffer;
      const volume=context.createGain();token.gain=volume;source.connect(volume);volume.connect(context.destination);
      volume.gain.setValueAtTime(fadeInMs?0:gain,at);
      const fadeIn=Math.min(fadeInMs/1000,actual),fadeOut=Math.min(fadeOutMs/1000,actual-fadeIn);
      if(fadeIn)volume.gain.linearRampToValueAtTime(gain,at+fadeIn);
      if(fadeOut){volume.gain.setValueAtTime(gain,at+actual-fadeOut);volume.gain.linearRampToValueAtTime(0,at+actual);}
      source.onended=()=>{if(current!==token||disposed)return;current=null;release(token);state={state:'ended',assetId:input.id};notify();};
      source.start(at,sourceInMs/1000,actual);
      clearTimeout(token.timer);token.timer=null;
      state={state:'playing',assetId:input.id};notify();
      return current===token&&!disposed?{status:'playing'}:{status:'cancelled'};
    }catch(error){
      if(current!==token||disposed)return {status:'cancelled'};
      current=null;release(token);const message=error instanceof Error?error.message:'Voice audition failed. Try a different take.';
      state={state:'error',assetId:typeof asset?.id==='string'?asset.id:null,error:message};notify();
      return {status:'error',error:message};
    }
  }
  return {play,stop,inspect,destroy(){if(disposed)return;const token=current;current=null;disposed=true;release(token);state={state:'destroyed',assetId:null};notify();}};
}
