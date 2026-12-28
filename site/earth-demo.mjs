import {createDirector,createGuidance,createCheckpointStore} from './sdk/index.js';
import {EARTH_CHECKPOINTS} from './studio-sdk/sample.js';
import {createEarthApp} from './earth.mjs';
import {bindPlayer, preparedNarration, renderPosition, renderTransport, scrollToDemo} from './player-view.mjs';
import {timeline,createEarthTour,earthLabelOpacity} from './model.mjs';

const $=id=>document.getElementById(id);
const steps=EARTH_CHECKPOINTS;
const demonstrations={orbit:{rotation:-65,tilt:16},zoomIn:{zoom:1.65},zoomOut:{zoom:.8},metric:{metric:'energy'},year:{year:2025},region:{region:'asia'},connections:{connections:true},night:{night:true}};
const clickDurationMs=700;
const globeTransitionMs=2200;
export const EARTH_TOUR=createEarthTour(steps);

document.body.classList.add('earth-demo');
$('scene').classList.add('earth-live');
$('stage').setAttribute('aria-label','Interactive Earth statistics application');
$('earth-coach').hidden=false;
const narration=preparedNarration(EARTH_TOUR.assets);
let lastControls = '', lastOpacity = null;
const stepById=new Map(steps.map((step,index)=>[step.id,{
  step, index, action:EARTH_TOUR.scenes[index].cues.find(cue=>cue.kind==='action'),
}]));
let director,script=EARTH_TOUR,story=timeline(script),started=false,disposed=false,busy=false,saved=null,toastTimer=0,lastUi=-Infinity,globeTransition=null;
const cleanups=[],observers=new Set();
let models;
function on(element,type,listener,options){element.addEventListener(type,listener,options);cleanups.push(()=>element.removeEventListener(type,listener,options));}
function notify(){for(const callback of [...observers])callback();}
function toast(text){clearTimeout(toastTimer);$('toast').textContent=text;$('toast').hidden=false;toastTimer=setTimeout(()=>{$('toast').hidden=true;},4200);}
function result(response){if(response?.ok===false){const issue=response.diagnostics[0];toast(issue?.code==='SEEK_BARRIER'?'Play this checkpoint before skipping ahead, or choose Explore freely.':issue?.message||'The walkthrough needs attention.');return false;}return true;}
function modeName(){return director?.inspect().mode||'watch';}
function model(){return models[modeName()];}
const earth=createEarthApp({root:$('scene'),interactive:true,onChange:(state,event)=>{
  if(!models||disposed)return;
  // Actual input takes over from Watch; Try's real-input gate can still resume.
  globeTransition=null;
  if(director&&modeName()==='watch')result(director.pause());
  const current=model(),previous=current.state;current.state={...state};current.revision++;
  const control=event.control==='globe'?'orbit':event.control==='lighting'?'night':event.control;
  const satisfied={
    orbit:control==='orbit'&&(state.rotation!==previous.rotation||state.tilt!==previous.tilt),
    zoomIn:state.zoom>previous.zoom,
    zoomOut:state.zoom<previous.zoom,
    metric:state.metric==='energy',
    year:state.year>=2020,
    region:state.region==='asia',
    connections:state.connections,
    night:state.night,
  };
  for(const step of steps)if(step.control===control&&satisfied[control])current.completed.add(step.id);
  notify();render(true);
}});
const initial=earth.getState();
// Taking hold of a control pauses Watch before a value changes. A native menu
// or an already-selected button must not keep moving underneath the visitor.
function beginManualInput(event){
  if(!director||modeName()!=='watch'||!event.isTrusted)return;
  if(event.type==='pointerdown'&&event.button!==0)return;
  if(event.type==='keydown'&&!['Enter',' ','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','+','=','-'].includes(event.key))return;
  if(!event.target.closest?.('button,input,select,canvas'))return;
  clearGlobeTransition();pause();
}
on($('scene'),'pointerdown',beginManualInput,true);
on($('scene'),'keydown',beginManualInput,true);
const fresh=revision=>({state:{...initial},completed:new Set(),revision});
models=Object.fromEntries(['watch','try','guide'].map(mode=>[mode,fresh(0)]));
const conditions=Object.fromEntries(steps.map(step=>[step.id,{
  label:step.title,evidence:'domain',trigger:'level',hints:[step.instruction],
  read:context=>context.mode==='watch'||models[context.mode].completed.has(step.id),
  subscribe:callback=>{observers.add(callback);return()=>observers.delete(callback);},
}]));
const actions=Object.fromEntries(steps.map(step=>[step.id,{
  label:'Demonstrate '+step.title,impact:'ephemeral',modes:['watch','try','guide'],
  validate:args=>!!args&&typeof args==='object'&&!Array.isArray(args)&&Object.keys(args).length===0,
  execute:(_args,context)=>{
    if(context.signal.aborted)return {completed:false};
    // Only Watch applies its approved local demonstration; practice remains real input.
    if(context.mode==='watch'){
      const current=models.watch,from=earth.getState();
      earth.setState(demonstrations[step.control],{animate:false});
      current.state=earth.getState();current.revision++;current.completed.add(step.id);
      // The host commits once. Only its rendered transition follows the Director's
      // clock, so pause and playback speed also govern the planet's movement.
      globeTransition={sceneId:step.id,from,to:current.state};
      notify();
    }
    return {completed:true};
  },
}]));
const guidance=createGuidance({
  authorize:request=>['mode:watch','mode:try','mode:guide'].includes(request.capability)||
    (request.capability.startsWith('condition:')&&Object.hasOwn(conditions,request.capability.slice(10)))||
    (request.capability.startsWith('action:')&&Object.hasOwn(actions,request.capability.slice(7)))||
    (request.capability==='fixture:reset'&&request.mode==='try'),
  actions,conditions,
  fixture:{isolated:true,reset:async({signal})=>{
    if(signal.aborted)return {completed:false};
    models.try=fresh(models.try.revision+1);
    if(modeName()==='try')earth.setState(models.try.state,{animate:false});
    notify();return {completed:true};
  }},
});
director=createDirector({
  narration, surface:{viewport:$('stage'),scene:$('scene'),overlay:$('sdk-overlay')},guidance,
  targets:Object.fromEntries(Object.entries(earth.targets).map(([key,element])=>[key,()=>element])),
});
const checkpoints=createCheckpointStore(director,{
  versions:()=>({script:'earth-v3-'+script.defaults.easing,host:'earth-v3',fixture:modeName()+':'+model().revision}),
  authorize:()=>true,verify:snapshot=>snapshot.versions.fixture===modeName()+':'+model().revision,
});

function render(force=false){
  if(disposed)return;
  const state=director.inspect();
  const {step,index,action}=stepById.get(state.sceneId);
  // Visual click feedback follows presentation time, before the text UI throttle.
  const clickProgress=(state.timeMs-action.at)/clickDurationMs;
  earth.setReducedMotion(state.reducedMotion);
  const opacity = !started || state.reducedMotion ? 1 : earthLabelOpacity(steps, index, state.timeMs);
  if (opacity !== lastOpacity) {
    $('stage').style.setProperty('--earth-label-opacity', String(opacity));
    lastOpacity = opacity;
  }
  if(globeTransition){
    const progress=Math.max(0,Math.min(1,(state.timeMs-action.at)/globeTransitionMs));
    if(!started||state.mode!=='watch'||state.sceneId!==globeTransition.sceneId||state.reducedMotion||progress===1){clearGlobeTransition();}
    else earth.setPresentationFrame({...globeTransition,progress:progress*progress*(3-2*progress)});
  }
  earth.setClickFeedback(started&&state.mode==='watch'&&!state.reducedMotion&&clickProgress>=0&&clickProgress<1?{target:step.target,progress:clickProgress}:null);
  // System motion changes can arrive on the only frame of a paused player.
  // Refresh that preference immediately instead of waiting for another tick.
  const now=performance.now();if(!force&&now-lastUi<80&&$('stage').dataset.reducedMotion===String(state.reducedMotion))return;lastUi=now;
  renderPosition(story.position(state), story.total);
  const current = models[state.mode];
  const controls = [state.revision, state.sceneId, state.status, state.reducedMotion, state.narration.authority,
    state.narration.error, state.caption, state.rate, started, busy, !!saved, current.revision].join('|');
  if (lastControls === controls) return;
  lastControls = controls;
  const waiting = state.waitingFor?.kind === 'gate' ? state.waitingFor : null;
  const running = isPlaying(state);
  const watch = state.mode === 'watch';
  const complete = state.status === 'completed';
  const help = (!!waiting && !state.captionsEnabled) || complete;
  renderTransport(state, {running, started, busy, saved,
    caption:waiting?.instruction || state.caption, isPrompt:!!waiting});
  $('shot-number').textContent = 'SCENE ' + String(index+1).padStart(2,'0') + ' / 08';
  $('shot-title').textContent = step.title;
  $('practice-help').hidden = !help;
  $('mode-hint').textContent = {
    watch:'Watch the controls change, or use one yourself to pause the walkthrough.',
    try:'Each scene waits for your input. Reset practice to start over with a fresh globe.',
    guide:'Try the highlighted control. Choose Next scene when you’re ready to move on.',
  }[state.mode];
  $('earth-step-title').textContent = complete ? 'Tour complete.' : 'Your turn';
  $('earth-instruction').textContent = complete
    ? watch ? 'Choose Try it to practice with a fresh globe.' : 'Keep experimenting with the live globe.'
    : step.instruction;
  $('earth-progress').textContent = current.completed.size + ' / ' + steps.length + ' controls ' +
    (watch ? 'demonstrated' : 'explored');
  $('earth-reset').textContent = watch ? 'Replay demo' : 'Reset practice';
  $('earth-reset').disabled = state.mode === 'guide' || busy;
  $('earth-reset').title = watch ? 'Start a fresh automatic Earth demonstration.'
    : state.mode === 'try' ? 'Reset this practice globe and its completed checkpoints.'
    : 'Switch to Try it to reset the isolated practice.';
  let status = started ? 'Paused · explore the globe' : 'Ready to play';
  if (running) status = state.narration.error ? 'Voice unavailable · continuing silently'
    : state.narration.authority === 'audio' ? 'Playing with narration' : 'Playing';
  if (complete) status = 'Tour complete';
  if (state.reasons.includes('step')) status = 'Continue when you are ready';
  if (waiting) status = 'Your turn · try the highlighted control';
  if (state.waitingFor?.error) status = 'Paused · ' + state.waitingFor.error;
  $('player-state').textContent = status;
  for (const button of $('chapter-strip').children) {
    button.dataset.complete = String(current.completed.has(button.dataset.scene));
  }
  $('live-code').textContent = JSON.stringify({
    sceneId:step.id, target:step.target, condition:step.id, mode:state.mode,
    completed:current.completed.has(step.id),
  },null,2);
}
function isPlaying(state=director.inspect()){return ['playing','buffering'].includes(state.status)||(state.waitingFor?.kind==='action'&&!state.waitingFor.error);}
function clearGlobeTransition(){globeTransition=null;earth.setPresentationFrame(null);}
function play(){if(busy||disposed)return;if(modeName()==='watch'&&director.inspect().status==='completed'){replayWatch(true);return;}started=true;result(director.play());render(true);}
function pause(){result(director.pause());render(true);}
function seek(ms,resume=false){clearGlobeTransition();started=true;const ok=result(director.seek(story.locate(ms)));render(true);if(ok&&resume)play();return ok;}
function reloadScript() {
  // Preserve the visitor's explicit preferences across a new run.
  const {rate, narration:voice}=director.inspect();
  const loaded=director.load(script);
  if (!loaded.ok) return loaded;
  const speed=director.setRate(rate);
  return speed.ok && voice.enabled ? director.setNarrationEnabled(true) : speed;
}
function replayWatch(resume=false){
  if(busy||disposed)return false;
  clearGlobeTransition();result(director.pause());
  models.watch=fresh(models.watch.revision+1);earth.setState(models.watch.state,{animate:false});earth.setClickFeedback(null);
  saved=null;checkpoints.clear();
  if(!result(reloadScript()))return false;
  started=true;render(true);if(resume)play();return true;
}
async function transaction(work,notice){
  if(busy||disposed)return false;
  busy=true;render(true);
  try{const ok=result(await work());if(ok&&notice)toast(notice);return ok;}
  catch(error){toast(error.message||'The operation could not complete. Exit remains available.');}
  finally{busy=false;render(true);}
}
async function chooseMode(mode){
  if(modeName()===mode)return !busy;
  const ok=await transaction(async()=>{
    const response=await director.setMode(mode);
    if(!response.ok)return response;
    clearGlobeTransition();earth.setState(model().state,{animate:false});earth.setClickFeedback(null);saved=null;checkpoints.clear();
    // A fresh run prevents a Try no-op action from suppressing Watch's demonstration.
    return reloadScript();
  });
  if (ok) started=true;
  render(true);return ok;
}
function begin(){
  if(busy||disposed)return;
  scrollToDemo();
  if(modeName()==='watch'?!replayWatch():!seek(0))return;
  play();
}
function takeControl(){
  clearGlobeTransition();
  pause();
  $('scene').querySelector('canvas').focus({preventScroll:true});
}
bindPlayer({director, story, on, seek, play, pause, begin, takeControl, isPlaying,
  render:()=>render(true), result, toast, getScript:()=>script, filename:'earth.tour.json'});
on($('stage-play'),'click',begin);
on($('restart'),'click',()=>modeName()==='watch'?replayWatch():seek(0));
on($('exit-tour'),'click',()=>{clearTimeout(toastTimer);$('toast').hidden=true;clearGlobeTransition();result(director.stop());started=false;render(true);});
on($('takeover'),'click',()=>{takeControl();toast('Explore freely. Play continues from this checkpoint.');});
document.querySelectorAll('button[data-mode]').forEach(button=>on(button,'click',()=>chooseMode(button.dataset.mode)));
for (const id of ['try-action','practice-start','guide-start']) {
  on($(id),'click',async()=>{
    if (await chooseMode(id === 'guide-start' ? 'guide' : 'try')) begin();
  });
}
on($('earth-reset'),'click',()=>{if(modeName()==='watch'){replayWatch(true);return;}void transaction(async()=>{
  const response=await director.resetFixture();
  if(response.ok){saved=null;checkpoints.clear();result(director.seek({sceneId:steps[0].id,timeMs:0}));}
  return response;
},'Practice reset. Start again whenever you are ready.');});
on($('next-step'),'click',()=>{result(director.next());render(true);});
on($('retry-step'),'click',()=>{result(director.retryBarrier());render(true);});
on($('extend-step'),'click',()=>{result(director.extendWait());render(true);});
on($('hint-step'),'click',()=>toast(director.inspect().waitingFor?.instruction||steps.find(step=>step.id===director.inspect().sceneId)?.instruction));
on($('save-position'),'click',()=>transaction(async()=>{saved=null;checkpoints.clear();const response=await checkpoints.capture();if(response.ok)saved=response.value;return response;},'Position saved. Globe controls remain independent of the playhead.'));
on($('restore-position'),'click',()=>transaction(()=>{clearGlobeTransition();return checkpoints.restore(saved.id);},'Position restored. No globe interaction was replayed.'));
cleanups.push(director.on(event=>{
  if (event.type==='diagnostic') toast(event.detail?.diagnostic?.message||'Playback needs attention.');
  if (event.type==='gate-entered'||event.type==='step-required') {
    $('announcements').textContent=event.waitingFor?.instruction||'Scene complete. Continue when ready.';
  }
  queueMicrotask(()=>render(true));
}),director.onFrame(()=>render()));
$('script-json').textContent=JSON.stringify(script,null,2);
if(!result(director.load(script)))throw new Error('The Earth walkthrough could not load.');
render(true);
on(window,'pageshow',event=>{if(event.persisted&&!disposed)render(true);});
on(window,'pagehide',event=>{
  if(disposed)return;pause();clearTimeout(toastTimer);
  if(event.persisted)return;
  disposed=true;cleanups.splice(0).forEach(off=>off());checkpoints.destroy();director.destroy();guidance.destroy();earth.destroy();observers.clear();
});
