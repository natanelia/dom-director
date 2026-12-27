import {createDirector,createGuidance,createCheckpointStore} from './sdk/index.js';
import {ORBIT_TOUR} from './tour.generated.js';
import {bindPlayer, preparedNarration, renderPosition, renderTransport, scrollToDemo} from './player-view.mjs';
import {timeline,withEasing} from './model.mjs';

const $=id=>document.getElementById(id),stage=$('stage'),story=timeline(ORBIT_TOUR);
const models=Object.fromEntries(['watch','try','guide'].map(mode=>[mode,{approved:false,reviewed:true,revision:0}]));
const observers=new Set(),cleanups=[];
$('earth-link').removeAttribute('aria-current');
$('orbit-link').setAttribute('aria-current','page');
$('reset-fixture').hidden=false;
$('easing-label').hidden=false;
$('takeover').textContent='Review route';
let script=ORBIT_TOUR,started=false,busy=false,disposed=false,toastTimer=0,saved=null,lastPosition=null,lastSignature='';
const guidance=createGuidance({
  authorize:req=>req.capability.startsWith('mode:')||req.capability==='condition:orbit.approved'||(req.capability==='fixture:reset'&&req.mode==='try'),
  conditions:{'orbit.approved':{label:'The isolated route is approved',evidence:'domain',trigger:'level',
    hints:['The cursor is only a visual guide. Check the review box and use the actual approval button.'],
    read:context=>context.mode==='watch'||models[context.mode].approved,
    subscribe:callback=>{observers.add(callback);return()=>observers.delete(callback);}}},
  fixture:{isolated:true,reset:async({signal})=>{if(signal.aborted)return {completed:false};models.try={approved:false,reviewed:true,revision:models.try.revision+1};notify();return {completed:true};}},
});
const director=createDirector({surface:{viewport:stage,scene:$('scene'),overlay:$('sdk-overlay')},guidance,
  targets:{'orbit.overview':()=>$('scene'),'orbit.metrics':()=>$('metrics-target'),'orbit.routes':()=>$('map-target'),
    'orbit.review':()=>$('review-target'),'orbit.approve':()=>$('approve-route')},
  narration:preparedNarration(ORBIT_TOUR.assets),
});
const checkpoints=createCheckpointStore(director,{versions:()=>({script:'orbit-v1-'+script.defaults.easing,host:'orbit-host-v1',fixture:String(model().revision)}),
  authorize:()=>true,verify:snapshot=>snapshot.versions.fixture===String(model().revision)});
function on(element,type,listener,options){element.addEventListener(type,listener,options);cleanups.push(()=>element.removeEventListener(type,listener,options));}
function notify(){for(const callback of [...observers])callback();}
function model(){return models[director.inspect().mode||'watch'];}
function toast(message){clearTimeout(toastTimer);$('toast').textContent=message;$('toast').hidden=false;toastTimer=setTimeout(()=>{$('toast').hidden=true;},4200);}
function result(value){if(value?.ok===false){toast(value.diagnostics[0].message);return false;}return true;}
function renderFixture(){
  const m=model();$('review-check').checked=m.reviewed;
  $('approve-route').disabled=!m.reviewed||m.approved;$('approve-route').classList.toggle('approved',m.approved);
  $('approve-route').textContent=m.approved?'Checkpoint approved ✓':'Approve checkpoint ↗';
  $('cleared-stat').replaceChildren(document.createTextNode(m.approved?'25':'24'),Object.assign(document.createElement('small'),{textContent:m.approved?'all clear ✓':'of 25 total'}));
  $('cleared-bar').style.width=m.approved?'100%':'96%';$('flag-count').textContent=m.approved?'00':'01';
}
function isPlaying(state=director.inspect()){return ['playing','buffering'].includes(state.status);}
function render(state=director.inspect()){
  if (disposed) return;
  // A short camera pan can cross a cue between throttled UI refreshes.
  // Present the same time as the cursor. Other controls only change on events.
  const position = Math.round(story.position(state));
  if (position !== lastPosition) {
    renderPosition(position, story.total);
    lastPosition = position;
  }
  const signature = [state.revision, state.sceneId, state.status, state.reducedMotion, started, busy,
    state.narration.authority, state.narration.error, state.caption, state.rate, !!saved].join('|');
  if (signature === lastSignature) return;
  lastSignature = signature;
  const index = script.scenes.findIndex(scene=>scene.id===state.sceneId);
  const scene = script.scenes[index];
  const running = isPlaying(state), waiting = state.waitingFor;
  $('stage-intro').hidden = started;
  renderTransport(state, {running, started, busy, saved, isPrompt:!!waiting,
    caption:waiting?.instruction || state.caption || scene.summary});
  $('reset-fixture').disabled = state.mode!=='try' || busy;
  $('reset-fixture').title = 'Reset is available only in isolated Try mode.';
  $('shot-number').textContent = 'SCENE ' + String(index+1).padStart(2,'0') + ' / 06';
  $('shot-title').textContent = scene.title;
  let status = started ? 'Paused · explore the dashboard' : 'Ready to play';
  if (running) status = state.narration.error ? 'Voice unavailable · continuing silently'
    : state.narration.authority === 'audio' ? 'Playing with narration' : 'Playing';
  if (state.status==='completed') status = 'Tour complete';
  if (state.reasons.includes('step')) status = 'Continue when you are ready';
  if (waiting) status = 'Your turn · approve the checkpoint';
  if (waiting?.error) status = 'Paused · ' + waiting.error;
  $('player-state').textContent = status;
  $('live-code').textContent = JSON.stringify({sceneId:scene.id, camera:scene.cues.find(c=>c.kind==='camera'),
    easing:script.defaults.easing, mode:state.mode, clock:state.narration.authority},null,2);
  const hints = {
    watch:'Watch the route review. The checkpoint stays open until you approve it.',
    try:'Practice in an isolated dashboard. Use the actual approval button to complete the task.',
    guide:'Continue at scene boundaries. Complete the task at your own pace.',
  };
  $('mode-hint').textContent = hints[state.mode];
}
function refresh(){if(disposed)return;renderFixture();render();}
function play(){started=true;result(director.play());render();}
function pause(){result(director.pause());render();}
function seek(ms, resume = false) {
  started = true;
  lastPosition = null; // Restore the thumb even when a checkpoint rejects the seek.
  const ok = result(director.seek(story.locate(ms)));
  render();
  if (ok && resume) play();
  return ok;
}
function begin(){if(!busy){scrollToDemo();if(seek(0))play();}}
async function transaction(work,message){
  if(busy||disposed)return false;
  busy=true;render();
  try{
    const ok=result(await work());
    if(ok&&message)toast(message);
    return ok;
  }catch{toast('This operation could not complete. Exit remains available.');return false;}
  finally{busy=false;refresh();}
}
async function mode(value){
  const ok=await transaction(()=>director.setMode(value));
  if (ok) started=true;
  refresh();return ok;
}
bindPlayer({director, story, on, seek, play, pause, begin, takeControl:pause, isPlaying,
  render, result, toast, getScript:()=>script, filename:'orbit.tour.json'});
on($('stage-play'),'click',play);on($('restart'),'click',()=>seek(0));
on($('exit-tour'),'click',()=>{clearTimeout(toastTimer);$('toast').hidden=true;result(director.stop());started=false;refresh();});
on($('takeover'),'click',()=>{seek(story.scenes[3].startMs+1600);toast('Your turn. The actual checkpoint remains interactive.');});
for(const id of ['try-action','practice-start','guide-start']){
  on($(id),'click',async()=>{
    const guide=id==='guide-start';
    if (!await mode(guide?'guide':'try')) return;
    scrollToDemo();
    seek(guide?0:story.scenes[3].startMs+1600,true);
  });
}
on($('approve-route'),'click',()=>{const m=model();if(!m.reviewed||m.approved)return;m.approved=true;m.revision++;notify();refresh();toast('A real button. Checkpoint approved in this mode’s isolated workspace.');});
on($('review-check'),'change',()=>{model().reviewed=$('review-check').checked;model().revision++;notify();renderFixture();});
on($('reset-fixture'),'click',()=>transaction(()=>director.resetFixture(),'Practice reset. Other modes and real data are untouched.'));
on($('route-toggle'),'click',()=>{const active=$('route-toggle').getAttribute('aria-pressed')==='true';$('route-toggle').setAttribute('aria-pressed',String(!active));$('alternate-route').setAttribute('opacity',active?'0':'1');});
on($('easing'),'change',event=>{
  const old=director.inspect();director.pause();script=withEasing(ORBIT_TOUR,event.target.value);
  if(result(director.load(script))){director.setRate(old.rate);director.setCaptions(old.captionsEnabled);director.setNarrationEnabled(old.narration.enabled);
    if(result(director.seek({sceneId:old.sceneId,timeMs:old.timeMs}))&&old.status==='playing')play();}
  saved=null;checkpoints.clear();$('script-json').textContent=JSON.stringify(script,null,2);refresh();
});
document.querySelectorAll('button[data-mode]').forEach(button=>on(button,'click',()=>mode(button.dataset.mode)));
on($('next-step'),'click',()=>{result(director.next());render();});
on($('retry-step'),'click',()=>{result(director.retryBarrier());render();});
on($('extend-step'),'click',()=>{result(director.extendWait());toast('More reading time requested.');render();});
on($('hint-step'),'click',()=>toast(director.inspect().waitingFor?.hints?.[0]||'Use the real approval button after reviewing the route.'));
on($('save-position'),'click',()=>transaction(async()=>{checkpoints.clear();saved=null;const response=await checkpoints.capture();if(response.ok)saved=response.value;return response;},'Position saved. Playback stays paused.'));
on($('restore-position'),'click',()=>transaction(()=>checkpoints.restore(saved.id),'Position restored without replaying actions. Press Play to continue.'));
document.querySelectorAll('[data-focus]').forEach(button=>on(button,'click',()=>{const scene=story.scenes.find(s=>s.cues.some(c=>c.kind==='camera'&&c.target===button.dataset.focus));if(scene)seek(scene.startMs+Math.min(1500,scene.durationMs));}));
document.querySelectorAll('[data-notice]').forEach(button=>on(button,'click',()=>toast(button.dataset.notice)));
cleanups.push(director.on(event=>{if(event.type==='diagnostic')toast(event.detail?.diagnostic?.message||'Playback needs attention.');if(event.type==='gate-entered'||event.type==='step-required')$('announcements').textContent=event.waitingFor?.instruction||'Scene complete. Continue when ready.';queueMicrotask(refresh);}),director.onFrame(()=>render()));
$('script-json').textContent=JSON.stringify(script,null,2);
const loaded=director.load(script);if(!result(loaded))$('announcements').textContent='The walkthrough could not load. The application remains available.';
refresh();
on(window,'pageshow',event=>{if(event.persisted&&!disposed)refresh();});
on(window,'pagehide',event=>{
  if(disposed)return;
  if(event.persisted){pause();clearTimeout(toastTimer);$('toast').hidden=true;return;}
  disposed=true;clearTimeout(toastTimer);cleanups.splice(0).forEach(off=>off());checkpoints.destroy();director.destroy();guidance.destroy();observers.clear();
});
