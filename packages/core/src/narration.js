import {TimelineClock} from './clock.js';
import {requireValue} from './errors.js';

// A host may deliberately reuse one Audio across scene and director lifetimes.
// Only the most recent play attempt may clean up its eventual fulfillment.
const playOwners=new WeakMap();

// Some HTTP hosts deliver a complete take without supporting byte ranges.
// Chromium then reports [0,0] and clamps even a same-position seek to zero.
// A barrier can stop between presentation frames. Stay within the existing
// clock tolerance or apply the host's failure policy before playing any audio.
function positionTake(media, timeMs) {
  // Before metadata, currentTime sets the default start position. Querying
  // ranges while WebKit is opening a stream can leave it unseekable.
  const ranges = media.readyState >= 1 ? media.seekable : null;
  const seconds = timeMs / 1000;
  if (ranges) {
    const aligned = Math.abs(media.currentTime * 1000 - timeMs) <= 100;
    // A duration or the end of the last interval says nothing about gaps.
    // A browser can silently clamp a seek outside the advertised intervals.
    let available = false;
    for (let i = 0; i < ranges.length; i++) {
      const start = ranges.start(i), end = ranges.end(i);
      if (seconds < start) break;
      if (seconds > end) continue;
      // A progressive stream may expose only the bytes already played. A
      // redundant seek at that moving edge can stall the decoder.
      if (aligned && end <= media.currentTime + .1) return true;
      available = true;
      break;
    }
    if (!available) return aligned;
  }
  media.currentTime = seconds;
  return true;
}

/** A scene-local clock. Assets are resolved only by an explicit host grant. */
export class NarrationClock {
  constructor({now,resolveAsset,createAudio,onChange=()=>{},enabled=false,onFailure='pause',
    timeoutMs=2500,stallMs=10000,setTimer=(fn,ms)=>setTimeout(fn,ms),clearTimer=id=>clearTimeout(id)}={}) {
    requireValue(typeof resolveAsset==='function'&&typeof createAudio==='function','MEDIA_OPTIONS','Narration needs a host resolver and media factory.');
    requireValue(['pause','text'].includes(onFailure)&&typeof enabled==='boolean'&&Number.isFinite(timeoutMs)&&timeoutMs>0&&Number.isFinite(stallMs)&&stallMs>0,'MEDIA_OPTIONS','Invalid narration recovery options.');
    Object.assign(this,{resolveAsset,createAudio,onChange,enabled,onFailure,timeoutMs,stallMs,setTimer,clearTimer});
    this.text=new TimelineClock(now);this.now=()=>this.text.readWall();this.rate=1;this.running=false;
    this.media=null;this.scene=null;this.cleanups=[];this.epoch=0;this.timer=null;this.dead=false;
    this.authority='text';this.buffering=false;this.error=null;this.last=0;this.volume=1;
    this.samples=[];this.maxSkewMs=0;this.anchor(0);
  }
  notify(type){try{this.onChange(type,this.inspect());}catch{/* Observers do not own the clock. */}}
  anchor(time){this.last=time;this.origin=time;this.wall=this.now();this.progressWall=this.wall;}
  clearTimeout(){if(this.timer!==null)this.clearTimer(this.timer);this.timer=null;}
  detach(){
    this.epoch++;this.clearTimeout();this.cleanups.splice(0).forEach(off=>off());
    const media=this.media;this.media=null;
    if(media){try{media.pause();media.removeAttribute('src');media.load();}catch{/* Release is best effort. */}}
  }
  setScene(scene){
    this.pause();this.detach();this.scene=scene;this.error=null;this.authority='text';this.buffering=false;
    this.text.setScene(scene);this.anchor(0);this.samples=[];this.maxSkewMs=0;
  }
  ensureMedia(){
    if(this.media)return;
    const source=this.resolveAsset(this.scene.narration.audioAsset);
    requireValue(typeof source==='string'&&source.length>0&&!/[\u0000-\u001f\\]/u.test(source)&&
      (/^(https?:|blob:)/u.test(source)||/^data:audio\/[a-zA-Z0-9.+-]+;base64,/u.test(source)||source.startsWith('./')),
      'MEDIA_DENIED','The host did not authorize an audio source.');
    const media=this.createAudio();
    requireValue(media&&typeof media.play==='function'&&typeof media.pause==='function'&&typeof media.addEventListener==='function','MEDIA_OPTIONS','The media factory must return an audio element.');
    this.media=media;
    this.hasPlayed=false;
    const listen=(type,fn)=>{media.addEventListener(type,fn);this.cleanups.push(()=>media.removeEventListener(type,fn));};
    const active=()=>!this.dead&&this.running&&this.authority==='audio'&&this.media===media&&!this.error;
    listen('waiting',()=>{if(active()&&!this.buffering){this.buffering=true;this.progressWall=this.now();this.notify('narration-buffering');}});
    listen('playing',()=>{
      if(!active())return;
      // A cold WebKit stream can discard its default start position as
      // metadata arrives. A successful play at zero is the wrong chapter
      // audio. Reopen that same authorized take once, before advancing.
      if(this.coldSeek!==null&&!media.seeking&&!media.paused&&!media.ended&&media.readyState>=2){
        const requested=this.coldSeek;
        if(this.last===requested&&media.currentTime>=0&&media.currentTime*1000<requested-100){
          this.#reopen();
          return;
        }
      }
      // Audio can advance while a frame delays delivery of playing. Preserve
      // only the overlap between decoded time and the previous rate bound.
      // Leave last and the clock tolerance untouched until read validates it.
      const now=this.now();
      const limit=this.origin+(now-this.wall)*this.rate;
      const decoded=media.currentTime*1000;
      const advancing=media.readyState>=2&&!media.seeking&&!media.paused&&!media.ended&&
        now-this.progressWall<=this.timeoutMs&&Number.isFinite(decoded)&&decoded>this.last;
      this.origin=advancing?Math.max(this.last,Math.min(decoded,limit)):this.last;
      this.wall=this.progressWall=now;
      this.buffering=false;
      this.notify('narration-playing');
    });
    listen('ended',()=>{
      if(!active()||!media.ended)return;
      const end=media.duration*1000,value=media.currentTime*1000;
      // A legitimate shorter narration can hand back to visual time, but an
      // end event alone is not proof that any unrendered scene has completed.
      if(Number.isFinite(end)&&end>0&&Number.isFinite(value)&&value>=0&&Math.abs(value-end)<=100&&
         Math.abs(end-this.last)<=250&&value>=this.last-100&&
         value<=this.origin+(this.now()-this.wall)*this.rate+200){
        this.epoch++;this.clearTimeout();this.authority='text';this.buffering=false;
        this.text.setTime(this.last);this.text.start();this.notify('narration-completed');
      }else this.fault('MEDIA_ENDED');
    });
    listen('error',()=>{if(active())this.fault('MEDIA_ERROR');});
    media.preload='metadata';media.volume=this.volume;media.src=source;
  }
  start(){
    requireValue(!this.dead,'DESTROYED','The narration clock has been destroyed.');
    if(this.running)return;
    this.running=true;this.anchor(this.last);
    if(!this.enabled||!this.scene?.narration?.audioAsset||this.error){
      if(this.error&&this.onFailure==='pause'&&this.enabled){this.buffering=true;return;}
      this.authority='text';this.text.setTime(this.last);this.text.start();return;
    }
    this.authority='audio';this.text.pause();
    this.recoveryDeadline=null;
    this.#playTake(false);
  }
  #reopen(){
    this.recoveryDeadline=this.progressWall+this.stallMs;
    this.clearTimeout();
    this.anchor(this.last);
    this.#playTake(true);
  }
  #playTake(reopen){
    this.buffering=true;
    this.resumeSample=null;
    this.coldSeek=null;
    const epoch=++this.epoch;
    try{
      this.ensureMedia();const media=this.media;
      if(reopen){
        media.pause();
        media.load();
        this.hasPlayed=false;
      }else if(media.readyState===0&&this.last>100){
        this.coldSeek=this.last;
      }
      if (!positionTake(media, this.last)) { this.fault('MEDIA_SEEK_UNAVAILABLE'); return; }
      media.playbackRate=this.rate;media.volume=this.volume;
      this.timer=this.setTimer(()=>{if(this.running&&epoch===this.epoch)this.fault('MEDIA_START_TIMEOUT');},this.timeoutMs);
      // The first play stays synchronous in the caller's input handler.
      const owner=Symbol('media play');playOwners.set(media,owner);
      Promise.resolve(media.play()).then(()=>{
        if(this.dead||epoch!==this.epoch){if(playOwners.get(media)===owner)media.pause();return;}
        if(this.timer===null)return; // Already confirmed by decoded progress.
        this.hasPlayed=true;
        this.clearTimeout();this.buffering=media.readyState<3;this.progressWall=this.now();this.notify('narration-playing');
      },()=>{if(!this.dead&&epoch===this.epoch)this.fault('MEDIA_PLAY_REJECTED');});
    }catch{if(epoch===this.epoch)this.fault('MEDIA_UNAVAILABLE');}
  }
  fault(code){
    this.epoch++;this.clearTimeout();this.error=code;
    try{this.media?.pause();}catch{/* Keep presentation position even on decoder failure. */}
    this.buffering=this.onFailure==='pause';
    if(this.onFailure==='text'){
      this.authority='text';this.text.setTime(this.last);if(this.running)this.text.start();
    }
    this.notify('narration-error');
  }
  read(){
    if(!this.running)return this.last;
    if(this.authority==='text'){this.last=this.text.read();return this.last;}
    const now=this.now();
    if(this.error)return this.last;
    const media=this.media;
    const value=media.currentTime*1000;
    // Some decoders acknowledge a cold seek and resolve play(), but stay
    // parked at the cue. Give the same take one chance to start decoding.
    // Never reopen on a rejected play, mid-sentence stall or expired wait.
    const waiting=media.seeking||value<=this.last;
    if(waiting&&this.recoveryDeadline!==null&&now>this.recoveryDeadline){
      this.fault('MEDIA_STALLED');
      return this.last;
    }
    if(waiting&&(media.seeking||value>=this.last-100)&&this.coldSeek!==null&&this.timer===null&&!media.ended&&
       now-this.progressWall>this.timeoutMs&&now-this.progressWall<this.stallMs){
      this.#reopen();
      return this.last;
    }
    if(this.buffering||media.seeking){
      if(now-this.progressWall>this.stallMs){this.fault('MEDIA_STALLED');return this.last;}
      // After a seek WebKit can emit waiting, then decode continuously at
      // HAVE_CURRENT_DATA without another playing event.
      if(media.seeking||media.paused||media.ended||
         media.readyState<2||value<=this.last){
        // A wait must not increase the allowance for a later clock jump.
        this.resumeSample=null;
        this.origin=this.last;
        this.wall=now;
        return this.last;
      }
      if(this.timer!==null&&!this.hasPlayed)return this.last;
    }
    if(!Number.isFinite(value)||value<0||value<this.last-100||value>this.origin+(now-this.wall)*this.rate+200){this.fault('MEDIA_CLOCK_INVALID');return this.last;}
    if(this.buffering&&this.timer!==null){
      // WebKit can also leave play() pending on resume. Require a prior
      // successful play of this source and two advancing, validated samples.
      // A seek alone can change currentTime once, even on a stalled decoder.
      if(this.resumeSample===null){
        this.resumeSample=value;
        return this.last;
      }
      if(value<=this.resumeSample)return this.last;
      this.clearTimeout();
    }
    if(value>this.last){
      this.last=value;
      this.progressWall=now;
      this.recoveryDeadline=null;
      if(this.coldSeek!==null&&value-this.coldSeek>100)this.coldSeek=null;
    }
    else if(now-this.progressWall>this.stallMs)this.fault('MEDIA_STALLED');
    if(this.buffering&&!this.error){
      this.buffering=false;
      this.notify('narration-playing');
    }
    return this.last;
  }
  pause(){
    this.coldSeek=null;
    if(this.running)this.read();this.running=false;this.epoch++;this.clearTimeout();
    this.text.pause();this.text.setTime(this.last);try{this.media?.pause();}catch{}this.buffering=false;
  }
  setTime(time){
    requireValue(Number.isFinite(time)&&time>=0,'INVALID_TIME','Time must be finite and nonnegative.');
    const resume=this.running;this.pause();this.anchor(time);this.text.setTime(time);
    if(resume)this.start();
  }
  setRate(rate){
    requireValue(Number.isFinite(rate)&&rate>=.25&&rate<=4,'INVALID_RATE','Playback rate must be between 0.25 and 4.');
    const resume=this.running;this.pause();this.rate=rate;this.text.setRate(rate);if(resume)this.start();
  }
  setEnabled(value){
    requireValue(typeof value==='boolean','MEDIA_OPTIONS','Narration preference must be boolean.');
    const resume=this.running;this.pause();this.enabled=value;this.error=null;
    this.authority='text';if(resume)this.start();this.notify('narration-preference-changed');
  }
  setVolume(value){requireValue(Number.isFinite(value)&&value>=0&&value<=1,'MEDIA_OPTIONS','Volume must be between 0 and 1.');this.volume=value;if(this.media)this.media.volume=value;this.notify('narration-volume-changed');}
  observePresentation(time){
    if(this.authority!=='audio'||!this.running||this.buffering||this.error)return;
    const skew=Math.abs(this.media.currentTime*1000-time);
    if(Number.isFinite(skew)){this.samples.push(skew);if(this.samples.length>512)this.samples.shift();this.maxSkewMs=Math.max(this.maxSkewMs,skew);}
  }
  inspect(){const sorted=[...this.samples].sort((a,b)=>a-b);return {enabled:this.enabled,available:!!this.scene?.narration?.audioAsset,authority:this.authority,buffering:this.buffering,error:this.error,volume:this.volume,samples:sorted.length,p95SkewMs:sorted.length?sorted[Math.ceil(sorted.length*.95)-1]:null,maxSkewMs:this.maxSkewMs};}
  destroy(){if(this.dead)return;this.pause();this.dead=true;this.detach();this.text.destroy();}
}

/** Plain-text WebVTT output; no HTML or arbitrary cue markup is interpreted. */
export function captionsToVTT(cues){
  const stamp=value=>{requireValue(Number.isFinite(value)&&value>=0,'CAPTION_TIME','Caption time must be finite and nonnegative.');const n=Math.round(value);return `${String(Math.floor(n/3600000)).padStart(2,'0')}:${String(Math.floor(n/60000)%60).padStart(2,'0')}:${String(Math.floor(n/1000)%60).padStart(2,'0')}.${String(n%1000).padStart(3,'0')}`;};
  const text=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/\r\n?|\n/gu,' ');
  return 'WEBVTT\n\n'+cues.map((cue,index)=>{requireValue(typeof cue.text==='string'&&cue.endMs>cue.startMs,'CAPTION_INVALID','Invalid caption cue.');return `${index+1}\n${stamp(cue.startMs)} --> ${stamp(cue.endMs)}\n${text(cue.text)}\n`;}).join('\n');
}
