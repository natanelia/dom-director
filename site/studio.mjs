import {createSample,createEarthSample,createProjectStore,createEvaluator,editProject,findClip,freshId,duration,sceneTimeline,locate,updateClip,moveClip,trimClip,splitClip,deleteClip,duplicateClip,reorderScene,proposeRetime,exportSubtitles,CAPTION_THEME,CURSOR_THEME,LOGO_LIMITS} from './studio-sdk/index.js';
import {showBrief} from './studio-brief.mjs';
import {createBaySample} from './studio-sdk/bay.js';
import {addPreview} from './bay/graphics.mjs';
import {sampleShot, shotForScene} from './bay/shots.mjs';
import {createBayApp} from './bay/game.mjs';
import {createMediaBank,createTransport,saveProjectBundle,readProjectBundle,generateVoiceTake,createTakeAuditioner} from './studio-sdk/media.js';
import {setAppearance,applyCaptionPreset,distributeCaptionWords,addKeyframe,updateKeyframe,deleteKeyframe,addGesture,addScene,addTitleCard,updateTitleCard,deleteScene,addCaption,proposeCaptionImport,proposeVoiceReplacement,describeVoiceReplacementImpact,createTimelineSnapper,moveTimelineKeyframe,captionWordAnchors} from './studio-sdk/editing.js';
import {createCanvas,TARGETS,drawTitleCard,drawWaveform,hostCheck,hostNames,catalogs,prepared,samples} from './studio-view.mjs';
import {createEarthApp} from './earth.mjs';
import {createSelectionTools} from './studio-selection.mjs';
import {planVoiceMix,renderVoiceMix} from './studio-sdk/audio-export.js';
import {linkKeyframeToCaptionWord,detachTimingLink,detachCaptionTimingLinks,describeTimingLinks} from './studio-sdk/timing-links.js';

const $=id=>document.getElementById(id),copy=value=>JSON.parse(JSON.stringify(value)),seconds=ms=>(ms/1000).toFixed(2);
const clock=ms=>{const n=Math.max(0,ms);return String(Math.floor(n/60000)).padStart(2,'0')+':'+(n/1000%60).toFixed(2).padStart(5,'0');};
const names={camera:'Camera',cursor:'Cursor',voice:'Voiceover',captions:'Closed captions'};
const orbitMarkup=$('scene').innerHTML,orbitClass=$('scene').className;
const query=new URLSearchParams(location.search);
function sampleProject(){
  const kind=query.get('example'),voice=query.get('voice');
  if(kind==='earth')return createEarthSample({narrated:voice==='on'});
  if(kind==='orbit'){
    const sample=createSample();
    if(voice!=='off')return sample;
    return editProject(sample,draft=>{
      draft.assets=[];
      for(const track of draft.tracks.filter(t=>t.kind==='voice'))for(const clip of track.clips)clip.assetId=null;
    });
  }
  return createBaySample(kind==='run'?'run':'sky',{narrated:voice!=='off'});
}
function exampleUrl(kind,voice){
  const params=new URLSearchParams();
  if(kind!=='sky')params.set('example',kind);
  if(voice)params.set('voice',voice);
  return './studio.html'+(params.size?'?'+params:'');
}
const initialProject=sampleProject();
const cleanups=[],urls=new Map(),dirtyFields=new Set(),inspectorSections=new Map();
let store=createProjectStore(initialProject),selected={sceneId:initialProject.scenes[0].id,kind:'captions',clipId:null,keyId:null};
let targets=TARGETS,hostKind=null,app=null,trying=false;
let time=0,scope='clip',viewZoom=1,reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,cc=true,sound=false,loop=false;
let disposed=false,busy=false,drag=null,recording=null,operation=null,transport,view,ready=false,paintRequest=null,lastExport=-1,dialogCleanup=null,fieldCommit=false;
// Optional host adapter. No service is contacted or configured by this public fixture.
let voiceProvider=null,activeAudition=null,selectionTools=null;
const project=()=>store.snapshot().project;
const revision=()=>store.snapshot().revision;
const scene=()=>project().scenes.find(s=>s.id===selected.sceneId)||project().scenes[0];
const selectedClip=()=>{if(!selected.clipId)return null;try{return findClip(project(),selected.clipId);}catch{return null;}};
function on(node,type,callback,options){node.addEventListener(type,callback,options);cleanups.push(()=>node.removeEventListener(type,callback,options));}
function node(tag,text,parent){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(parent)parent.append(n);return n;}
function button(text,parent,callback,id){const n=node('button',text,parent);n.type='button';if(id)n.id=id;n.addEventListener('click',callback);return n;}
function message(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error);}
function stageLabel(kind){
  const label=kind==='orbit'?'DOM':hostNames[kind].toUpperCase();
  $('stage-label').textContent='LIVE '+label+(trying?' · YOUR CONTROLS':' · EDITABLE');
}
function mountHost(p){
  const kind=hostCheck(p);
  if(trying)setTrying(false,{focus:false});
  if(kind===hostKind&&view)return;
  view?.destroy();app?.destroy();app=null;
  const root=$('scene');
  root.inert=true;
  if(kind==='sky'||kind==='run'){
    root.replaceChildren();root.className='bay-app';
    app=createBayApp({root,kind,interactive:false});
  }else{
    root.className=orbitClass;root.innerHTML=orbitMarkup;
    if(kind==='earth')app=createEarthApp({root,interactive:false,onChange:()=>message('Earth updated. Your timeline and saved project are unchanged.')});
  }
  app?.setReducedMotion(reduced);
  targets=app?catalogs[kind].map(t=>({...t,element:app.targets[t.id]})):TARGETS;
  hostKind=kind;$('studio').dataset.host=kind;$('studio').dataset.hostName=hostNames[kind];
  $('try-controls').hidden=!app;
  const other={sky:'run',run:'sky',earth:'orbit',orbit:'earth'}[kind];
  $('example-switch').textContent=hostNames[other]+' example ↗';
  $('example-switch').href=exampleUrl(other);
  stageLabel(kind);
  view=createCanvas({stage:$('stage'),scene:root,overlay:$('stage-overlays'),caption:$('caption-overlay'),cursor:$('cursor-layer'),handles:$('edit-handles'),targets,onInvalidate:()=>{if(!ready||disposed||paintRequest!==null)return;paintRequest=requestAnimationFrame(()=>{paintRequest=null;draw();});}});
}
function setTrying(value,{focus=true}={}){
  if(value&&!app)return;
  if(value)stop();
  trying=value;
  $('scene').classList.toggle('earth-live',value&&hostKind==='earth');
  $('scene').classList.toggle('bay-live',value&&(hostKind==='sky'||hostKind==='run'));
  $('studio').classList.toggle('trying-controls',value);$('stage-overlays').hidden=value;
  app?.setInteractive(value);
  $('scene').inert=!value;
  $('try-controls').textContent=value?'Back to editing':'Try controls';$('try-controls').setAttribute('aria-pressed',String(value));
  $('canvas-zoom').disabled=value;
  if(value)$('canvas-picker').hidden=true;
  stageLabel(hostKind);
  const help={earth:'Change a layer, drag the globe, or try the year slider.',sky:'Explore the skyline and choose a landmark.',run:'Pilot the boat through the gates.'};
  $('canvas-help').textContent=value?help[hostKind]+' Escape returns to editing.':'Select a clip below to edit captions, voice, cursor, or camera.';
  if(ready)draw();
  if(focus){
    if(value&&app?.focus)app.focus();
    else{
      const back=$('try-controls');
      back.focus({preventScroll:true});
      // A fixed mobile exit can be used even after scrolling below the game.
      if(!value&&(hostKind==='sky'||hostKind==='run')&&matchMedia('(max-width: 800px)').matches){
        const r=back.getBoundingClientRect();
        if(!back.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))back.scrollIntoView({block:'center'});
      }
    }
  }
  if(value)message('Try the '+hostNames[hostKind]+' controls. Preview is paused and your project stays unchanged.');
}
function makeBank(){return createMediaBank({resolveSample:id=>{if(!samples.has(id))throw Error('Unapproved prepared voice.');return new URL('./assets/'+id+'.mp3',location.href).href;}});}
let bank=makeBank();
// Previous timelines retain their decoded local takes for undo, even when this draft has no assets.
function newAudioId(){
  let id=freshId(project(),'audio');
  for(let n=1;bank.get(id);n++)id=freshId(project(),'audio.'+n);
  return id;
}
function makeTransport(){return createTransport({bank,onFrame:at=>{time=at;draw();},onState:s=>{
  if(disposed)return;const previous=$('studio').dataset.playback,running=s.state==='playing'||s.state==='preparing';$('studio').classList.toggle('previewing',running);$('studio').dataset.playback=s.state;
  $('play').textContent=running?'Ⅱ':'▶';$('play').setAttribute('aria-label',running?'Pause preview':'Play preview');$('play').disabled=s.state==='preparing';
  if(s.error)message(s.error,true);
  else if(s.state==='preparing')message(s.audible&&$('studio').dataset.voice!=='none'?'Preparing selected voice takes…':'Preparing preview…');
  else if(s.state==='playing')message(s.audible&&$('studio').dataset.voice!=='none'?'Playing with voiceover.':'Playing silently.');
  else if(s.state==='paused'&&(previous==='playing'||previous==='preparing'))message('Preview paused.');
}});}
function stop(){activeAudition?.stop();if(transport)time=transport.pause();if(ready)draw();}
function flush(){
  const active=document.activeElement;if(dirtyFields.has(active))active.dispatchEvent(new Event('change',{bubbles:true}));
  if(dirtyFields.size){message('Finish or correct the highlighted field before continuing.',true);[...dirtyFields][0]?.focus();return false;}
  return true;
}
function ensure(){if(disposed||busy||recording||!flush())return false;if(trying)setTrying(false,{focus:false});return true;}
function seek(at){if(trying)setTrying(false,{focus:false});stop();time=Math.max(0,Math.min(duration(project()),Math.round(at)));transport.seek(time);draw();}
function chooseScene(item,kind=selected.kind){
  selectionTools?.clear();
  selected={sceneId:item.id,kind:item.titleCard?'titleCard':kind==='titleCard'?'captions':kind,clipId:null,keyId:null};
}
function normalizeSelection(){
  if(selectionTools?.normalize())return;
  if(!project().scenes.some(s=>s.id===selected.sceneId))chooseScene(project().scenes[0]);
  if(!scene().titleCard&&selected.kind==='titleCard')selected.kind='captions';
  if(scene().titleCard&&['camera','cursor','titleCard'].includes(selected.kind)){
    selected.kind='titleCard';selected.clipId=null;selected.keyId=null;return;
  }
  let found=selectedClip();
  if(!found||found.clip.sceneId!==selected.sceneId||found.track.kind!==selected.kind||(found.track.kind==='captions'&&found.track.id!==project().captionTrack)){const tracks=project().tracks.filter(t=>t.kind===selected.kind&&(t.kind!=='captions'||t.id===project().captionTrack));found=tracks.map(track=>({track,clip:track.clips.find(c=>c.sceneId===selected.sceneId)})).find(x=>x.clip);selected.clipId=found?.clip.id||null;}
  if(!found?.clip.keys?.some(k=>k.id===selected.keyId))selected.keyId=found?.clip.keys?.[0]?.id||null;
}
function refresh(){
  const narrated=project().assets.some(asset=>asset.source==='sample'&&prepared[hostKind].includes(asset.sample));
  $('voice-example').textContent=(narrated?'Text-only ':'Narrated ')+hostNames[hostKind]+' ↗';
  $('voice-example').href=exampleUrl(hostKind,narrated?'off':'on');
  const clips=project().tracks.filter(t=>t.kind==='voice'&&t.enabled).flatMap(t=>t.clips.filter(c=>c.gain>0));
  $('studio').dataset.voice=clips.length&&clips.every(c=>c.assetId)?'ready':clips.some(c=>c.assetId)?'partial':'none';
  normalizeSelection();renderScenes();renderTimeline();if(!fieldCommit)renderInspector();else refreshTimingHints();$('project-title').value=project().title;const s=store.snapshot();$('undo').disabled=!s.canUndo;$('redo').disabled=!s.canRedo;$('revision').textContent='Revision '+s.revision+(lastExport===s.revision?' · exported':' · in this tab');$('seek').max=String(duration(project())/1000);draw();
}
function resetWorkspaceScroll(){
  $('timeline-scroll').scrollLeft=$('scene-list').scrollLeft=$('inspector').scrollTop=0;
  document.querySelector('.scene-panel').scrollTop=0;
}
function commit(next,label='Edit project',expected=revision(),{start=false,focusScene}={}){
  hostCheck(next);stop();const result=store.commit(next,label,expected);
  let at=time;
  if(start){
    if(result.revision===expected)throw Error('This draft is already on the timeline.');
    scope='clip';focusScene=next.scenes[0].id;
    resetWorkspaceScroll();
  }
  if(focusScene){
    const item=sceneTimeline(project()).find(s=>s.id===focusScene);
    chooseScene(item,start?'captions':selected.kind);
    at=item.startMs;$('inspector').scrollTop=0;
  }
  loop=false;$('loop').setAttribute('aria-pressed','false');transport.load(project());transport.setSound(sound);transport.seek(Math.min(at,duration(project())));dirtyFields.clear();refresh();message(label+(store.snapshot().canUndo?' · undo available.':' · previous history is unavailable.')+' Save project to keep your work.');
}
function agentDraft(){
  if($('dialog').open||!ensure()||$('dialog').open)return;
  stop();$('agent-draft').focus({preventScroll:true});
  const origin=revision(),host=hostKind;
  dialogCleanup=showBrief({host,name:hostNames[host],catalog:targets.map(({id,label})=>({id,label})),modal,closeDialog,download,
    assertCurrent(){
      if(disposed||busy||recording||dirtyFields.size||revision()!==origin||hostKind!==host)
        throw Error('The project changed. Close this dialog and reopen Agent draft.');
    },
    apply(next){
      if(project().tracks.some(track=>track.locked))throw Error('Unlock the tracks before replacing this timeline.');
      if(hostCheck(next)!==host)throw Error('The draft needs a different example.');
      commit(next,'Applied agent draft',origin,{start:true});
    },
  });
}
// History restores project data, not stale absolute positions from a different scene order.
function restoreHistory(command){
  stop();
  const before=sceneTimeline(project()),priorId=selected.sceneId;
  const prior=before.find(s=>s.id===priorId),at=time;
  store[command]();
  const restored=sceneTimeline(project());
  if(!restored.some(s=>s.id===priorId)){
    const index=before.findIndex(s=>s.id===priorId);
    const neighbors=[...before.slice(0,Math.max(0,index)).reverse(),...before.slice(index+1)];
    chooseScene(neighbors.find(s=>restored.some(r=>r.id===s.id))||restored[0]);
  }
  normalizeSelection();
  const target=restored.find(s=>s.id===selected.sceneId);
  const local=target.id===priorId&&prior&&at>=prior.startMs&&at<prior.endMs?at-prior.startMs:0;
  loop=false;$('loop').setAttribute('aria-pressed','false');
  transport.load(project());transport.setSound(sound);
  // A scene's end belongs to the next scene; keep the restored inspector and canvas together.
  transport.seek(target.startMs+Math.min(Math.round(local),target.durationMs-1));
  refresh();message(command==='undo'?'Edit undone.':'Edit restored.');
}
function act(work){if(!ensure())return;try{work();}catch(error){message(error.message,true);}}
function selectClip(id,{jump=true}={}){if(!ensure())return;selectionTools?.clear();const found=findClip(project(),id);stop();if(found.track.kind==='captions'&&project().captionTrack!==found.track.id)commit(editProject(project(),p=>{p.captionTrack=found.track.id;}),'Choose caption language');selected={sceneId:found.clip.sceneId,kind:found.track.kind,clipId:id,keyId:found.clip.keys?.[0]?.id||null};scope='clip';if(jump)seek(sceneTimeline(project()).find(s=>s.id===selected.sceneId).startMs+found.clip.startMs);refresh();}
function selectScene(id){
  if(!ensure())return;
  const origin=document.activeElement?.closest('#scene-list, .scene-lane');
  const item=sceneTimeline(project()).find(s=>s.id===id);
  chooseScene(item);seek(item.startMs);refresh();
  if(origin){
    const list=origin.id==='scene-list'?'#scene-list':'.scene-lane';
    document.querySelector(list+' [aria-current=step]').focus({preventScroll:true});
  }
  revealPlayhead();
}
function revealPlayhead(){
  const scroller=$('timeline-scroll'),left=parseFloat($('playhead').style.left);
  if(left<scroller.scrollLeft+135||left>scroller.scrollLeft+scroller.clientWidth-120)scroller.scrollLeft=left-165;
}
function timelineKeyButton(clipId,keyId){return [...$('lanes').querySelectorAll('[data-timeline-key]')].find(b=>b.dataset.keyClip===clipId&&b.dataset.timelineKey===keyId);}
function placeTimelineKey(button,clip,key,scale,sceneStart){
  const local=key.atMs-clip.offsetMs,absolute=sceneStart+clip.startMs+local,pixels=absolute/1000*scale;
  button.hidden=local<0||local>clip.durationMs;
  button.style.left=Math.max(0,pixels-12)+'px';button.style.setProperty('--key-center',Math.min(12,pixels)+'px');
  button.dataset.keyTime=String(absolute);
}
// Keep exact x/time coordinates; crowded hit areas use separate rows instead of hiding keys.
// Reflow only between gestures, so pointer capture never moves vertically under the author.
function layoutTimelineKeys(body){
  const ends=[];
  const keys=[...body.querySelectorAll('[data-timeline-key]')].filter(key=>!key.hidden)
    .sort((a,b)=>parseFloat(a.style.left)-parseFloat(b.style.left));
  for(const key of keys){
    const left=parseFloat(key.style.left);
    let row=ends.findIndex(right=>right<=left);
    if(row<0)row=ends.length;
    ends[row]=left+26; // 24px target plus a 2px gap, including coincident split boundaries.
    key.style.top=(35+row*26)+'px';
  }
  body.parentElement.style.height=(36+Math.max(1,ends.length)*26)+'px';
}
function selectTimelineKey(clipId,keyId){
  if(!ensure())return;
  const {track,clip}=findClip(project(),clipId),key=clip.keys.find(k=>k.id===keyId);if(!key)return;
  selectionTools?.clear();selected={sceneId:clip.sceneId,kind:track.kind,clipId,keyId};scope='clip';
  seek(sceneTimeline(project()).find(s=>s.id===clip.sceneId).startMs+clip.startMs+key.atMs-clip.offsetMs);
  refresh();timelineKeyButton(clipId,keyId)?.focus({preventScroll:true});
}
function draw(override=project()){
  if(!ready||disposed)return;
  const at=locate(override,time);
  try{
    if(trying)view.showApplication();
    else{
      // The same playhead drives the 3D shot and the overlaid camera, pointer and captions.
      const playing = transport.inspect().state === 'playing';
      if(!at.scene.titleCard)app?.showShot?.(shotForScene(hostKind, override, at.scene.id) ?? at.scene.id, at.timeMs, at.scene.durationMs, playing);
      if(!view.render(override,time,{reducedMotion:reduced,captions:cc,zoom:viewZoom})){transport.pause();return;}
      let found;
      if(!playing&&selected.clipId&&selectionTools?.size<=1&&!at.scene.titleCard){
        try{found=findClip(override,selected.clipId);}catch{}
      }
      view.showHandles(found?.clip,selected.keyId);
    }
  }
  catch(error){transport.pause();message(error.message,true);}
  $('timecode').textContent=clock(time)+' / '+clock(duration(project()));$('seek').value=String(time/1000);$('playhead').style.left=(135+time/1000*Number($('timeline-zoom').value))+'px';
  const index=override.scenes.findIndex(s=>s.id===at.scene.id);$('scene-name').textContent=String(index+1).padStart(2,'0')+' / '+at.scene.title;
  $('motion').textContent=reduced?'Motion off':'Motion on';$('motion').setAttribute('aria-pressed',String(reduced));$('captions').setAttribute('aria-pressed',String(cc));
}
function renderScenes() {
  const list = $('scene-list');
  list.replaceChildren();
  $('scene-count').textContent = project().scenes.length + ' scenes';
  project().scenes.forEach((s, i) => {
    const li = node('li', undefined, list);
    const card = button('', li, () => selectScene(s.id));
    card.className = 'scene-card';
    card.dataset.scene = s.id;
    card.setAttribute('aria-label', s.title + ', ' + seconds(s.durationMs) + ' seconds');
    if (s.id === selected.sceneId) card.setAttribute('aria-current', 'step');
    const art = node('div', undefined, card);
    art.className = 'scene-art';
    if(s.titleCard){
      const preview=node('div',undefined,art);preview.className='title-card';
      preview.setAttribute('aria-hidden','true');
      drawTitleCard(preview,s.titleCard);
    }
    const shot = !s.titleCard && shotForScene(hostKind, project(), s.id);
    if (shot) {
      const pose = sampleShot(hostKind, shot, s.durationMs * .74, s.durationMs);
      addPreview(art, hostKind, pose, shot);
    }
    const title = node('div', undefined, card);
    title.className = 'scene-title';
    node('b', String(i + 1).padStart(2, '0'), title);
    node('span', s.title, title);
    node('small', seconds(s.durationMs) + 's', card).className = 'scene-duration';
  });
}
function renderTimeline(){
  const scale=Number($('timeline-zoom').value),total=duration(project()),ruler=$('ruler'),lanes=$('lanes'),offsets=new Map(sceneTimeline(project()).map(s=>[s.id,s.startMs]));
  $('timeline-content').style.width=Math.max($('timeline-scroll').clientWidth,135+total/1000*scale+30)+'px';$('timeline-content').style.backgroundSize=scale+'px 100%';ruler.replaceChildren();lanes.replaceChildren();
  const interval=scale<30?5:scale<65?2:1;for(let s=0;s<=total/1000;s+=interval){const tick=node('span',s.toFixed(0)+'s',ruler);tick.style.left=s*scale+'px';}
  function lane(label,kind){const row=node('div',undefined,lanes);row.className='lane';row.dataset.kind=kind;const head=node('div',undefined,row);head.className='lane-label';node('i',undefined,head).className='swatch';node('strong',label,head);const body=node('div',undefined,row);body.className='lane-body';return {row,head,body};}
  const scenes=lane('Scenes','scenes');scenes.row.classList.add('scene-lane');
  for(const s of project().scenes){
    const b=button(s.title,scenes.body,()=>selectScene(s.id));
    b.className=s.titleCard?'clip title-clip':'clip';
    if(s.id===selected.sceneId)b.setAttribute('aria-current','step');
    b.style.left=offsets.get(s.id)/1000*scale+'px';b.style.width=s.durationMs/1000*scale+'px';
  }
  for(const track of project().tracks){
    const l=lane(track.name,track.kind);l.row.classList.toggle('off',!track.enabled);l.row.classList.toggle('motion-lane',['camera','cursor'].includes(track.kind));
    const enabled=button(track.enabled?'●':'○',l.head,()=>act(()=>commit(editProject(project(),p=>{p.tracks.find(t=>t.id===track.id).enabled=!track.enabled;}),'Toggle '+track.name)));enabled.setAttribute('aria-label',(track.enabled?'Hide ':'Show ')+track.name);enabled.setAttribute('aria-pressed',String(track.enabled));
    const lock=button(track.locked?'▣':'□',l.head,()=>act(()=>commit(editProject(project(),p=>{p.tracks.find(t=>t.id===track.id).locked=!track.locked;}),'Toggle track lock')));lock.setAttribute('aria-label',(track.locked?'Unlock ':'Lock ')+track.name);lock.setAttribute('aria-pressed',String(track.locked));
    for(const clip of track.clips){
      const b=button('',l.body,()=>{if(drag?.moved)return;selectClip(clip.id);});b.className='clip';b.dataset.clip=clip.id;b.dataset.track=track.id;b.setAttribute('aria-pressed',String(selectionTools?.contains(clip.id)??clip.id===selected.clipId));b.classList.toggle('selected',selectionTools?.contains(clip.id)??clip.id===selected.clipId);b.setAttribute('aria-label',names[track.kind]+': '+(clip.text||clip.script||project().scenes.find(s=>s.id===clip.sceneId).title)+', '+seconds(clip.durationMs)+' seconds');b.style.left=(offsets.get(clip.sceneId)+clip.startMs)/1000*scale+'px';b.style.width=Math.max(4,clip.durationMs/1000*scale)+'px';
      if(track.kind==='voice'&&bank.waveform(clip.assetId)){const wave=document.createElementNS('http://www.w3.org/2000/svg','svg');wave.classList.add('wave-line');b.append(wave);drawWaveform(wave,bank.waveform(clip.assetId));}
      node('span',clip.text||clip.script||names[track.kind],b).className='clip-label';
      for(const [index,key] of (clip.keys||[]).entries()){
        // Siblings, not nested buttons: key timing has its own pointer/keyboard target.
        const d=button('',l.body,()=>{if(!drag?.moved)selectTimelineKey(clip.id,key.id);});d.className='timeline-key';
        d.dataset.timelineKey=key.id;d.dataset.keyClip=clip.id;d.dataset.keyTrack=track.id;d.dataset.wordLinked=String(!!key.timing);
        d.setAttribute('aria-label',names[track.kind]+' keyframe '+(index+1)+' · '+project().scenes.find(s=>s.id===clip.sceneId).title+' · '+((key.atMs-clip.offsetMs)/1000).toFixed(3)+' seconds in clip'+(key.timing?' · linked to a caption word':''));
        d.setAttribute('aria-pressed',String(!(selectionTools?.size>1)&&clip.id===selected.clipId&&key.id===selected.keyId));d.setAttribute('aria-disabled',String(track.locked));
        d.title=(key.timing?'Linked: moving changes its delay. ':'')+'Drag to retime; ← / → nudge 10 ms; Shift 100 ms. Alt-drag bypasses snapping.';
        placeTimelineKey(d,clip,key,scale,offsets.get(clip.sceneId));
      }
      for(const side of ['start','end']){const h=node('span',undefined,b);h.className='trim '+side;h.dataset.trim=side;h.setAttribute('aria-hidden','true');}
    }
    if(['camera','cursor'].includes(track.kind))layoutTimelineKeys(l.body);
  }
}
function group(title,{collapsed=false}={}){
  const p=$('inspector'),g=node(collapsed?'details':'section',undefined,p);g.className='inspector-group';
  if(collapsed){g.dataset.section=title;g.open=inspectorSections.get(title)??false;}
  node(collapsed?'summary':'h3',title,g);return g;
}
function field(parent,id,label,value,change,{type='text',min,max,step,options,maxLength,preview}={}){
  const wrap=node('label',label,parent);wrap.className='field'+(type==='checkbox'?' checkbox':'');const input=node(options?'select':type==='textarea'?'textarea':'input',undefined,wrap);input.id=id;
  if(options){for(const option of options){const [v,text]=Array.isArray(option)?option:[option,option];const n=node('option',text,input);n.value=v;}}
  else if(type!=='textarea')input.type=type;
  if(min!==undefined)input.min=min;if(max!==undefined)input.max=max;if(step!==undefined)input.step=step;if(maxLength)input.maxLength=maxLength;
  if(type==='checkbox')input.checked=!!value;else input.value=value??'';
  let savedValue=type==='checkbox'?input.checked:input.value;
  const error=node('span','',wrap);error.id=id+'-error';error.className='error';input.setAttribute('aria-describedby',error.id);
  input.addEventListener('input',()=>{
    stop();
    // Restoring the original value may fire input without a later native change event.
    if((type==='checkbox'?input.checked:input.value)===savedValue&&!input.validity.badInput){
      dirtyFields.delete(input);input.removeAttribute('aria-invalid');error.textContent='';return;
    }
    dirtyFields.add(input);if(preview)try{preview(input.value);}catch{}
  });
  input.addEventListener('change',()=>{
    if(disposed)return;stop();
    try{
      if([...dirtyFields].some(n=>n!==input))throw Error('Correct or discard the other highlighted field first.');
      if(!input.checkValidity())throw Error(input.validationMessage||'Check this value.');
      const v=type==='checkbox'?input.checked:type==='number'?input.valueAsNumber:input.value;
      if(type==='number'&&!Number.isFinite(v))throw Error('Enter a number.');
      dirtyFields.delete(input);fieldCommit=true;try{change(v);}finally{fieldCommit=false;}savedValue=type==='checkbox'?input.checked:input.value;input.removeAttribute('aria-invalid');error.textContent='';
    }catch(e){dirtyFields.add(input);input.setAttribute('aria-invalid','true');error.textContent=e.message;message(e.message,true);}
  });
  input.addEventListener('keydown',event=>{if(event.key!=='Escape'||!dirtyFields.has(input))return;event.stopPropagation();if(type==='checkbox')input.checked=savedValue;else input.value=savedValue;dirtyFields.delete(input);input.removeAttribute('aria-invalid');error.textContent='';draw();message('Uncommitted field edit discarded.');});
  return input;
}
function timing(parent,clip){
  const row=node('div',undefined,parent);row.className='row';
  field(row,'clip-start','Start in scene (s)',seconds(clip.startMs),v=>commit(moveClip(project(),clip.id,Math.round(v*1000),{ripple:$('ripple').checked}),'Move clip'),{type:'number',min:0,step:.01});
  field(row,'clip-end','End in scene (s)',seconds(clip.startMs+clip.durationMs),v=>commit(trimClip(project(),clip.id,findClip(project(),clip.id).clip.startMs,Math.round(v*1000)),'Trim clip'),{type:'number',min:0,step:.01});
}
function renderInspector(){
  const p=$('inspector'),scroll=p.scrollTop;
  // Capture native disclosure state synchronously, before replacing any DOM.
  // Queued toggle events from detached nodes must not overwrite the new controls.
  for(const detail of p.querySelectorAll(':scope > details[data-section]'))inspectorSections.set(detail.dataset.section,detail.open);
  p.replaceChildren();normalizeSelection();
  const card=scene().titleCard;
  for(const b of document.querySelectorAll('.inspector-tabs [data-kind]')){
    const kind=b.dataset.kind;
    b.hidden=card?kind==='camera'||kind==='cursor':kind==='titleCard';
    b.setAttribute('aria-pressed',String(kind===selected.kind));
  }
  for(const id of ['split','duplicate','delete-clip'])$(id).disabled=selected.kind==='titleCard';
  if(selectionTools?.renderInspector(p)){p.scrollTop=Math.min(scroll,p.scrollHeight);return;}
  if(selected.kind==='titleCard'){titleCardInspector(p,scene());p.scrollTop=Math.min(scroll,p.scrollHeight);return;}
  const found=selectedClip();
  node('h2', {captions:'Captions', voice:'Voiceover', cursor:'Cursor path', camera:'Camera framing'}[selected.kind], p);
  node('div',scene().title,p).className='context';
  if(!found){node('p','No '+names[selected.kind].toLowerCase()+' clip in this scene.',p).className='empty';if(selected.kind==='captions')button('Add caption',p,()=>act(()=>{const r=addCaption(project(),selected.sceneId);selected.clipId=r.clipId;commit(r.value,'Add caption');}),'add-caption');if(selected.kind==='voice')button('Add voiceover',p,()=>act(()=>{const id=freshId(project(),'voice');const q=editProject(project(),d=>{const t=d.tracks.find(t=>t.kind==='voice');t.clips.push({id,sceneId:selected.sceneId,startMs:0,durationMs:scene().durationMs,assetId:null,sourceInMs:0,script:'',gain:1,fadeInMs:0,fadeOutMs:0});});selected.clipId=id;commit(q,'Add voiceover');}),'add-voice');return;}
  const {track,clip}=found;if(track.locked)node('p','This track is locked. Unlock it on the timeline to edit.',p).className='warning';
  if(track.kind==='captions')captionInspector(p,track,clip);else if(track.kind==='voice')voiceInspector(p,track,clip);else motionInspector(p,track,clip);
  const details=group('Scene and clip timing',{collapsed:true});timing(details,clip);
  sceneFields(details);
  p.scrollTop=Math.min(scroll,p.scrollHeight);
}
function sceneFields(details){
  field(details,'scene-title','Scene title',scene().title,v=>commit(editProject(project(),d=>{d.scenes.find(s=>s.id===selected.sceneId).title=v;}),'Rename scene'),{maxLength:160});
  field(details,'scene-duration','Scene duration (s)',scene().durationMs/1000,v=>{
    const nextMs=Math.round(v*1000);if(nextMs===scene().durationMs)return;
    const origin=revision(),proposal=proposeRetime(project(),scene().id,nextMs);
    if(scene().titleCard&&!proposal.changes.length){
      commit(proposal.value,'Resize title card',origin,{focusScene:selected.sceneId});return;
    }
    modal('Resize this scene?',body=>node('p',proposal.changes.length+' clip timings change. Later scenes move by '+seconds(proposal.deltaMs)+' seconds. Voice is never stretched. Locked tracks block retiming.',body),[['Cancel',()=>{closeDialog();renderInspector();}],['Apply timing',()=>{try{commit(proposal.value,'Resize scene',origin);closeDialog();}catch(e){message(e.message,true);}},true]]);
    dialogCleanup=()=>renderInspector();
  },{type:'number',min:.25,max:180,step:.001});
}
function titleCardInspector(p,item){
  const card=item.titleCard;
  const update=patch=>updateTitleCard(project(),item.id,patch);
  function checkContrast(){
    const {color,background,heading,tagline}=scene().titleCard;
    function luminance(hex){
      const [r,g,b]=hex.slice(1).match(/../gu).map(pair=>{
        const value=parseInt(pair,16)/255;
        return value<=.04045?value/12.92:((value+.055)/1.055)**2.4;
      });
      return .2126*r+.7152*g+.0722*b;
    }
    const a=luminance(color),b=luminance(background);
    const low=(Math.max(a,b)+.05)/(Math.min(a,b)+.05)<4.5;
    warning.hidden=!low||!(heading.trim()||tagline.trim());
  }
  function appearance(parent,key,label,type,maxLength){
    return field(parent,'card-'+key,label,card[key],
      value=>{commit(update({[key]:value}),'Edit title card');checkContrast();},
      {type,maxLength,preview:value=>draw(update({[key]:value}))});
  }
  node('h2','Title card',p);
  node('div','Shown even when captions are off.',p).className='context';
  appearance(p,'heading','Product name','text',80);
  appearance(p,'tagline','Tagline','text',160).placeholder='Add a short line';
  const file=node('input',undefined,p);
  file.type='file';file.id='logo-file';file.accept='image/png,image/jpeg,image/webp';file.hidden=true;
  const actions=node('div',undefined,p);actions.className='actions';
  const choose=button(card.logo?'Replace logo':'Choose logo',actions,()=>{if(ensure())file.click();},'choose-logo');
  choose.setAttribute('aria-describedby','logo-help');
  file.addEventListener('change',()=>{
    const image=file.files[0];file.value='';
    if(image)void importLogo(image,item.id);
  });
  if(card.logo){
    button('Remove logo',actions,()=>act(()=>{
      commit(update({logo:null}),'Remove logo');$('choose-logo').focus();
    }),'remove-logo');
    field(p,'logo-alt','Logo description',card.logo.alt,value=>{
      commit(update({logo:{...scene().titleCard.logo,alt:value}}),'Describe logo');
    },{maxLength:160}).placeholder='Optional if the name is shown';
  }
  const help=node('p','PNG, JPEG or WebP up to 4 MiB. The project keeps a resized copy.',p);
  help.className='note';help.id='logo-help';
  const colors=node('div',undefined,p);colors.className='row';
  appearance(colors,'color','Text color','color');
  appearance(colors,'background','Background','color');
  const warning=node('p','Low text contrast. Choose a lighter or darker color to make the words easier to read.',p);
  warning.className='warning';warning.id='card-contrast';warning.setAttribute('role','status');
  checkContrast();
  const row=node('div',undefined,p);row.className='row';
  sceneFields(row);
}
async function importLogo(file,sceneId){
  const origin=revision();
  await runAsync(async signal=>{
    if(!file.size||file.size>4*1024*1024)throw Error('Choose a logo up to 4 MiB.');
    const header=String.fromCharCode(...new Uint8Array(await file.slice(0,12).arrayBuffer()));
    const supported=header.startsWith('\x89PNG\r\n\x1a\n')||header.startsWith('\xff\xd8\xff')||
      (header.startsWith('RIFF')&&header.slice(8)==='WEBP');
    if(!supported)throw Error('Choose a PNG, JPEG or WebP logo.');
    signal.throwIfAborted();
    let image;
    try{image=await createImageBitmap(file);}catch{throw Error('This logo could not be decoded. Choose a different image.');}
    try{
      signal.throwIfAborted();
      if(revision()!==origin||selected.sceneId!==sceneId||dirtyFields.size)
        throw Error('The draft changed while loading the logo. Choose it again.');
      const scale=Math.min(1,LOGO_LIMITS.width/image.width,LOGO_LIMITS.height/image.height,
        Math.sqrt(LOGO_LIMITS.pixels/(image.width*image.height)));
      const canvas=document.createElement('canvas');
      const width=canvas.width=Math.max(1,Math.floor(image.width*scale));
      const height=canvas.height=Math.max(1,Math.floor(image.height*scale));
      const ctx=canvas.getContext('2d');
      ctx.imageSmoothingQuality='high';ctx.drawImage(image,0,0,width,height);
      const data=ctx.getImageData(0,0,width,height).data;
      let bytes='';
      for(let i=0;i<data.length;i+=8192)bytes+=String.fromCharCode(...data.subarray(i,i+8192));
      const logo={width,height,rgba:btoa(bytes),alt:''};
      commit(updateTitleCard(project(),sceneId,{logo}),'Set title card logo',origin);
      $('choose-logo').focus({preventScroll:true});
    }finally{image.close();}
  });
}
function captionInspector(p,track,clip){
  captionDependencies(p,clip);
  field(p,'caption-text','Caption text',clip.text,v=>changeCaptionText(clip.id,v),{type:'textarea',maxLength:4000,preview:v=>{if(v.trim()&&!clip.words)draw(updateClip(project(),clip.id,{text:v}));}});
  if(clip.words)node('p','This caption has word timing. Editing its text requires replacing or clearing the word timings.',p).className='note';
  const row=node('div',undefined,p);row.className='row';
  field(row,'caption-language','Caption track',project().captionTrack,v=>{selected.clipId=null;commit(editProject(project(),d=>{d.captionTrack=v;}),'Choose caption language');renderInspector();},{options:project().tracks.filter(t=>t.kind==='captions').map(t=>[t.id,t.name])});
  field(row,'appearance-scope','Apply style to',scope,v=>{scope=v;renderInspector();},{options:[['clip','This caption'],['track','This language'],['project','Project default']]});
  const a=node('div',undefined,p);a.className='actions';for(const name of ['clean','contrast','minimal'])button(name[0].toUpperCase()+name.slice(1),a,()=>act(()=>commit(applyCaptionPreset(project(),clip.id,name,scope),'Apply '+name+' captions')),'preset-'+name);
  const s={...CAPTION_THEME,...project().captionTheme,...track.style,...clip.style},style=(key,v)=>commit(setAppearance(project(),clip.id,{[key]:v},{scope}),'Change caption '+key);
  field(p,'caption-font','Font',s.font,v=>style('font',v),{options:[['sans','Modern sans'],['serif','Editorial serif'],['mono','Monospace']]});
  const r=node('div',undefined,p);r.className='row';field(r,'caption-size','Text size',s.size,v=>style('size',v),{type:'number',min:12,max:96,step:1});field(r,'caption-weight','Weight',s.weight,v=>style('weight',Number(v)),{options:[400,500,600,700,800].map(v=>[String(v),String(v)])});
  const colors=node('div',undefined,p);colors.className='row';field(colors,'caption-color','Text color',s.color,v=>style('color',v),{type:'color'});field(colors,'caption-background','Background',s.background,v=>style('background',v),{type:'color'});
  const advanced=group('Position and appearance',{collapsed:true});for(const [key,label,min,max,step] of [['x','Horizontal position (%)',0,100,1],['y','Vertical position (%)',0,100,1],['width','Caption width (%)',20,100,1],['opacity','Background opacity',0,1,.05],['outline','Text outline',0,8,.5],['padding','Padding',0,40,1],['radius','Corner radius',0,40,1]])field(advanced,'caption-'+key,label,s[key],v=>style(key,v),{type:'number',min,max,step});
  field(advanced,'caption-align','Alignment',s.align,v=>style('align',v),{options:['left','center','right']});button('Reset this style scope',advanced,()=>act(()=>commit(setAppearance(project(),clip.id,{}, {scope,reset:true}),'Reset caption style')));
  const words=group('Word highlighting',{collapsed:true});
  node('p','Word timing is optional. Even spacing is an editing starting point, not automatic speech alignment.',words).className='note';
  if(!clip.words)button('Distribute words evenly',words,()=>act(()=>commit(distributeCaptionWords(project(),clip.id),'Add approximate word timing')),'add-word-timing');
  else {button('Use plain caption',words,()=>act(()=>usePlainCaption(clip.id)),'use-plain-caption');for(const [i,w] of clip.words.entries()){const r=node('div',undefined,words);r.className='row';for(const [prop,label] of [['startMs','Start'],['endMs','End']])field(r,'word-'+i+'-'+prop,w.text+' · '+label+' (s)',(w[prop]/1000).toFixed(3),v=>commit(editProject(project(),d=>{findClip(d,clip.id).clip.words[i][prop]=Math.round(v*1000);}),'Edit word timing'),{type:'number',min:0,step:.001});}}
  const actions=node('div',undefined,p);actions.className='actions';button('Add caption',actions,()=>act(()=>{const r=addCaption(project(),selected.sceneId,locate(project(),time).timeMs);selected.clipId=r.clipId;commit(r.value,'Add caption');}),'add-caption');button('Import VTT / SRT',actions,()=>{if(ensure())$('subtitle-file').click();},'import-subtitles');
}
function motionInspector(p,track,clip){
  const camera=track.kind==='camera';
  if(!camera){const s={...CURSOR_THEME,...project().cursorTheme,...track.style,...clip.style};const style=(key,v)=>commit(setAppearance(project(),clip.id,{[key]:v}),'Change cursor '+key);
    field(p,'cursor-shape','Cursor shape',s.shape,v=>style('shape',v),{options:[['arrow','Arrow'],['hand','Hand'],['dot','Dot']]});
    const r=node('div',undefined,p);r.className='row';field(r,'cursor-size','Size',s.size,v=>style('size',v),{type:'number',min:12,max:96,step:1});field(r,'cursor-halo','Halo radius',s.halo,v=>style('halo',v),{type:'number',min:0,max:40,step:1});
    const c=node('div',undefined,p);c.className='row';field(c,'cursor-color','Fill',s.color,v=>style('color',v),{type:'color'});field(c,'cursor-stroke','Outline',s.stroke,v=>style('stroke',v),{type:'color'});field(p,'cursor-trail','Motion trail',s.trail,v=>style('trail',v),{type:'checkbox'});
  }
  node('h3',camera?'Camera keyframes':'Cursor path',p);const list=node('div',undefined,p);list.className='key-list';
  for(const [i,key] of clip.keys.entries()){const b=button((key.timing?'↔ ':'◆ ')+((key.atMs-clip.offsetMs)/1000).toFixed(3)+'s',list,()=>act(()=>{selected.keyId=key.id;seek(sceneTimeline(project()).find(s=>s.id===clip.sceneId).startMs+clip.startMs+Math.max(0,Math.min(clip.durationMs,key.atMs-clip.offsetMs)));renderInspector();draw();}));b.dataset.key=key.id;b.setAttribute('aria-pressed',String(selected.keyId===key.id));b.setAttribute('aria-label','Keyframe '+(i+1)+' at '+((key.atMs-clip.offsetMs)/1000).toFixed(3)+' seconds'+(key.timing?' · linked to caption word':''));}
  const key=clip.keys.find(k=>k.id===selected.keyId)||clip.keys[0];selected.keyId=key.id;
  const change=(patch)=>commit(updateKeyframe(project(),clip.id,key.id,patch),'Edit '+track.kind+' keyframe');
  field(p,'key-time','Keyframe in clip (s)',((key.atMs-clip.offsetMs)/1000).toFixed(3),v=>change({atMs:Math.round(v*1000)+clip.offsetMs}),{type:'number',step:.001});
  motionSync(p,track,clip,key);
  field(p,'key-target','Focus target',key.target,v=>change({target:v}),{options:targets.map(t=>[t.id,t.label])});
  if(camera)field(p,'camera-zoom','Camera zoom',key.zoom,v=>change({zoom:v}),{type:'number',min:.1,max:8,step:.05});
  const xy=node('div',undefined,p);xy.className='row';for(const prop of ['x','y'])field(xy,'key-'+prop,prop.toUpperCase()+' offset (scene px)',key[prop],v=>change({[prop]:v}),{type:'number',min:prop==='x'?-3840:-2160,max:prop==='x'?3840:2160,step:1});
  if(!camera)field(p,'cursor-curve','Path curve',key.curve,v=>change({curve:v}),{type:'number',min:-1000,max:1000,step:5});
  field(p,'key-easing','Ease into keyframe',key.easing,v=>change({easing:v}),{options:[['gentle','Smooth'],['direct','Direct'],['overview','Soft landing'],['instant','Cut']]});
  const actions=node('div',undefined,p);actions.className='actions';
  button('＋ Key at playhead',actions,()=>act(()=>{const key=findClip(project(),clip.id).clip.keys.find(k=>k.id===selected.keyId);if(!key)throw Error('Select a current keyframe.');const at=locate(project(),time);if(at.scene.id!==clip.sceneId)throw Error('Move the playhead into this clip.');const pos=Math.round(at.timeMs-clip.startMs),{bounds,box}=view.geometry(),f=createEvaluator(project()).sample(time,bounds,box),r=bounds[key.target];let patch={target:key.target};
    if(camera){const center={x:(box.width/2-f.camera.x)/f.camera.scale,y:(box.height/2-f.camera.y)/f.camera.scale};const base=createEvaluator(editProject(project(),d=>{const c=findClip(d,clip.id).clip;const {timing:link,...absolute}=key;c.keys=[{...absolute,atMs:0,x:0,y:0,zoom:1}];})).sample(time,bounds,box).camera.scale;patch={...patch,x:center.x-r.x-r.width/2,y:center.y-r.y-r.height/2,zoom:f.camera.scale/base};}
    else if(f.cursor)patch={...patch,x:f.cursor.x-r.x-r.width/2,y:f.cursor.y-r.y-r.height/2,curve:0};
    const next=addKeyframe(project(),clip.id,pos,patch);selected.keyId=findClip(next,clip.id).clip.keys.find(k=>k.atMs===pos+clip.offsetMs).id;commit(next,'Add keyframe');}),'add-key');
  button('Delete key',actions,()=>act(()=>commit(deleteKeyframe(project(),clip.id,key.id),'Delete keyframe')),'delete-key');
  button('Key to playhead',actions,()=>act(()=>{
    const current=findClip(project(),clip.id).clip,offset=sceneTimeline(project()).find(s=>s.id===current.sceneId).startMs;
    commit(moveTimelineKeyframe(project(),current.id,selected.keyId,Math.round(time-offset-current.startMs)),'Align keyframe to playhead');
  }),'key-to-playhead');
  node('p','Drag diamonds on the timeline to change timing, or handles on the canvas to change the path. Arrow keys nudge a focused timeline key. Camera zoom changes the shot; Canvas view only magnifies the editor.',p).className='note';
  if(!camera){const g=group('Visual gestures');for(const gesture of clip.gestures){const line=node('div',undefined,g);line.className='actions';node('span',gesture.kind+' · '+seconds(gesture.atMs-clip.offsetMs)+'s',line);button('Remove',line,()=>act(()=>commit(editProject(project(),d=>{findClip(d,clip.id).clip.gestures=findClip(d,clip.id).clip.gestures.filter(x=>x.id!==gesture.id);}),'Remove visual gesture')));}
    const a=node('div',undefined,g);a.className='actions';for(const kind of ['click','double-click','hold'])button('＋ '+kind,a,()=>act(()=>commit(addGesture(project(),clip.id,Math.round(locate(project(),time).timeMs-clip.startMs),kind),'Add visual '+kind)));node('p','These effects never click the real application.',g).className='note';
  }
}
function voiceInspector(p,track,clip){
  field(p,'voice-script','Narration script',clip.script,v=>commit(updateClip(project(),clip.id,{script:v}),'Edit narration script'),{type:'textarea',maxLength:8000});
  node('p','Text changes do not alter an existing recording. Import, record, or generate a replacement take to change the spoken words.',p).className='note';
  const current=project().assets.find(a=>a.id===clip.assetId);node('p',current?.name||'No voice take selected',p).className='voice-badge';
  const wave=document.createElementNS('http://www.w3.org/2000/svg','svg');wave.classList.add('waveform');wave.setAttribute('aria-label','Measured waveform of selected voice');p.append(wave);drawWaveform(wave,bank.waveform(clip.assetId));
  const actions=node('div',undefined,p);actions.className='actions';button('Import take',actions,()=>{if(ensure())$('audio-file').click();},'import-audio');button('Record take',actions,()=>void startRecording(clip.id),'record-audio');
  if(current)button('Load waveform',actions,()=>void runAsync(async signal=>{await bank.load(current,{signal});renderTimeline();renderInspector();message('Waveform measured from decoded audio.');}),'load-waveform');
  const mix=group('Mix and source');field(mix,'voice-gain','Volume',clip.gain,v=>commit(updateClip(project(),clip.id,{gain:v}),'Change voice volume'),{type:'number',min:0,max:2,step:.05});
  const r=node('div',undefined,mix);r.className='row';for(const [k,label] of [['fadeInMs','Fade in (s)'],['fadeOutMs','Fade out (s)']])field(r,'voice-'+k,label,seconds(clip[k]),v=>commit(updateClip(project(),clip.id,{[k]:Math.round(v*1000)}),'Change voice fade'),{type:'number',min:0,step:.01});
  field(mix,'voice-source','Source in (s)',seconds(clip.sourceInMs),v=>commit(updateClip(project(),clip.id,{sourceInMs:Math.round(v*1000)}),'Change source trim'),{type:'number',min:0,step:.01});
  if(project().assets.length>1){const takes=group('Available takes',{collapsed:true});for(const a of project().assets)button(a.name,takes,()=>act(()=>offerTake(clip.id,a,revision()))).className='clip-list-item';}
  const generate=group('Voice and delivery style');
  if(!voiceProvider){node('p','No voice-generation service is connected. Import or record a take above. Voice identity and delivery styles become available when the host connects a compatible service.',generate).className='note';}
  else {const voice=voiceProvider.capabilities.voices[0],draft={voiceId:voice.id,style:voice.styles[0]};
    const styleSelect=field(generate,'voice-style','Delivery style',draft.style,v=>{draft.style=v;},{options:voice.styles});
    field(generate,'voice-identity','Voice',draft.voiceId,v=>{draft.voiceId=v;const styles=voiceProvider.capabilities.voices.find(x=>x.id===v).styles;styleSelect.replaceChildren();for(const s of styles){const o=node('option',s,styleSelect);o.value=s;}draft.style=styles[0];styleSelect.value=styles[0];},{options:voiceProvider.capabilities.voices.map(v=>[v.id,v.label||v.id])});
    button('Generate a new take',generate,()=>{
      if(!ensure())return;
      const origin=revision(),provider=voiceProvider;
      const request={...draft,text:findClip(project(),clip.id).clip.script,clipId:clip.id,revision:origin};
      modal('Generate voiceover?',body=>node('p','Send only this authored narration to '+provider.capabilities.name+'? Your host service may charge for generation. Nothing else from the application is included.',body),[
        ['Cancel',closeDialog],['Generate',()=>{closeDialog();void runAsync(async signal=>{
          if(revision()!==origin||voiceProvider!==provider)throw Error('The project or voice service changed. Review generation again.');
          const take=await generateVoiceTake(provider,request,{signal});
          const asset=await bank.ingest(newAudioId(),request.voiceId+' · '+request.style,take.mime.split(';')[0],take.bytes,{signal});
          if(revision()!==origin||voiceProvider!==provider){bank.remove(asset.id);throw Error('The project or voice service changed during generation. The late take was not applied.');}
          offerTake(clip.id,asset,origin);
        });}]
      ]);
    },'generate-voice');
  }
}
function closeDialog(){if(dialogCleanup){const fn=dialogCleanup;dialogCleanup=null;fn();}if($('dialog').open)$('dialog').close();}
function modal(title,render,actions){closeDialog();$('dialog-title').textContent=title;$('dialog-body').replaceChildren();$('dialog-actions').replaceChildren();render($('dialog-body'));for(const [label,action,primary] of actions){const b=button(label,$('dialog-actions'),action);if(primary)b.className='primary';}$('dialog').showModal();}
function renderVoiceImpact(body,before,after,clipId,impact){
  const precise=ms=>(ms/1000).toFixed(3)+' s';
  const delta=ms=>(ms>0?'+':'')+precise(ms);
  const range=(start,end)=>start===end?precise(start):precise(start)+' – '+precise(end);
  const changed=(oldMs,newMs)=>oldMs===newMs?'unchanged':delta(newMs-oldMs);
  const summary=node('section',undefined,body);summary.id='voice-impact-summary';
  summary.setAttribute('aria-label','Timing change summary');
  const {scene,shiftedSceneCount}=impact;
  node('h3',scene.title,summary);
  node('p','Scene duration: '+precise(scene.before.durationMs)+' → '+precise(scene.after.durationMs)+' ('+changed(scene.before.durationMs,scene.after.durationMs)+').',summary).className='voice-impact-duration';
  node('p',shiftedSceneCount+' later '+(shiftedSceneCount===1?'scene shifts':'scenes shift')+' by '+delta(scene.deltaMs)+'. Voice audio is not stretched; caption text stays intact.',summary);
  node('p','Timeline positions are measured from the start of the project. Source positions refer to the original audio or motion. Linked keys follow authored caption-word timing, not automatic speech alignment.',body).className='note';
  const labels={captions:'CC',camera:'Camera',cursor:'Cursor',voice:'Voice'};
  for(const initial of impact.groups){
    const detail=node('details',undefined,body);detail.dataset.impactKind=initial.kind;detail.className='voice-impact-group';
    node('summary',labels[initial.kind]+' · '+initial.total+' '+(initial.total===1?'item':'items')+' to review',detail);
    if(initial.total===0){node('p','No timing changes.',detail).className='note';continue;}
    const list=node('ol',undefined,detail);list.dataset.impactItems='';
    const paging=node('div',undefined,detail);paging.className='voice-impact-paging';
    const status=node('p','',paging);status.dataset.impactPageStatus='';status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.tabIndex=-1;
    let offset=initial.offset;
    const previous=button('Previous',paging,()=>renderPage(Math.max(0,offset-initial.limit),true));previous.dataset.impactPrev='';previous.setAttribute('aria-label','Previous '+labels[initial.kind]+' changes');
    const next=button('Next',paging,()=>renderPage(offset+initial.limit,true));next.dataset.impactNext='';next.setAttribute('aria-label','Next '+labels[initial.kind]+' changes');
    function renderPage(requested,focus=false){
      // Reuse the same immutable snapshots. Paging cannot apply edits or change the playhead.
      const group=requested===initial.offset?initial:describeVoiceReplacementImpact(before,after,clipId,{offsets:{[initial.kind]:requested},limit:initial.limit}).groups.find(g=>g.kind===initial.kind);
      offset=group.offset;list.replaceChildren();list.start=offset+1;
      for(const row of group.items){
        const item=node('li',undefined,list);item.dataset.impactId=row.id;item.dataset.impactType=row.type;item.dataset.impactEntityId=row.entityId??'';item.dataset.impactClipId=row.clipId;
        node('strong',row.label,item);
        const context=[row.sceneTitle,row.trackName];
        if(row.language)context.push(row.language+(!row.active||!row.enabled?' · hidden language':''));
        else if(initial.kind==='captions'&&(!row.active||!row.enabled))context.push('hidden caption track');
        else if(!row.enabled)context.push('hidden track');
        node('p',context.join(' · '),item).className='note';
        const a=row.before,b=row.after,point=a.startMs===a.endMs&&b.startMs===b.endMs;
        const shift=point?changed(a.startMs,b.startMs):'start '+changed(a.startMs,b.startMs)+'; end '+changed(a.endMs,b.endMs);
        node('p','Timeline: '+range(a.startMs,a.endMs)+' → '+range(b.startMs,b.endMs)+' ('+shift+').',item);
        if(a.sourceStartMs!==undefined&&b.sourceStartMs!==undefined)
          node('p','Source window: '+range(a.sourceStartMs,a.sourceEndMs)+' → '+range(b.sourceStartMs,b.sourceEndMs)+'.',item);
        if(a.assetId!==undefined||b.assetId!==undefined){
          node('p','Audio take: '+(a.assetName||'No take')+' → '+(b.assetName||'No take')+'.',item);
          for(const [key,label] of [['fadeInMs','Fade in'],['fadeOutMs','Fade out']])
            if(a[key]!==b[key])node('p',label+': '+precise(a[key])+' → '+precise(b[key])+'.',item);
        }
        if(a.visible===false||b.visible===false)
          node('p','Visibility: '+(a.visible===false?'outside the visible clip':'inside the visible clip')+' → '+(b.visible===false?'outside the visible clip':'inside the visible clip')+'. '+(row.type==='gesture'?'Gestures outside the visible clip are not played.':'Source keys remain available for motion between visible positions.'),item).className='note';
        if(row.link){const link=row.link;
          node('p','Linked to “'+link.wordText+'” ('+(link.language||'caption')+(link.hidden?', hidden language':'')+'), '+link.boundary+' '+delta(link.offsetMs)+'. The link and its delay are preserved.',item).className='note';
        }
      }
      status.textContent='Showing '+(offset+1)+'–'+(offset+group.items.length)+' of '+group.total+' items.';
      previous.disabled=offset===0;next.disabled=!group.hasMore;
      if(focus)status.focus({preventScroll:true});
    }
    renderPage(offset);
  }
  node('p','Cancel keeps your current take and timings. Accepting replaces the take and applies these changes together; one Undo restores them.',body).className='note';
  const error=node('p','',body);error.id='voice-impact-error';error.className='error';error.setAttribute('role','alert');
  return error;
}
function offerTake(clipId,asset,origin,trigger=document.activeElement){
  let audition=null,opened=false;
  const triggerId=trigger?.id;
  const endAudition=()=>{if(activeAudition===audition)activeAudition=null;audition?.destroy();audition=null;};
  const release=()=>{
    endAudition();if(!project().assets.some(a=>a.id===asset.id))bank.remove(asset.id);
    if(!opened)return;
    const dialog=$('dialog'),contents=$('dialog-body').firstChild;
    const restore=()=>{
      if(disposed||dialog.open||$('dialog-body').firstChild!==contents)return;
      const target=trigger?.isConnected?trigger:(triggerId&&$(triggerId))||$('import-audio')||document.querySelector('.inspector-tabs [aria-selected="true"]');
      target?.focus({preventScroll:true});
    };
    // Native Escape restores focus after its cancel event, and the review reuses this dialog.
    if(dialog.open)dialog.addEventListener('close',restore,{once:true});else restore();
  };
  if(revision()!==origin){release();message('The project changed. This take has not replaced anything.',true);return;}
  stop();
  const currentClip=copy(findClip(project(),clipId).clip),currentAsset=project().assets.find(a=>a.id===currentClip.assetId);
  modal('Use this voice take?',body=>{
    node('p',asset.name+' · '+seconds(asset.durationMs)+' seconds',body);
    const panel=node('section',undefined,body);panel.id='take-comparison';panel.setAttribute('aria-label','Compare voice takes');
    node('h3','Listen before replacing',panel);
    node('p','Listen plays sound even when tour preview is muted. Current uses its source trim, volume and fades; new plays the full source at original volume without fades. Nothing is replaced by listening.',panel).className='note';
    const controls=node('div',undefined,panel);controls.className='actions';
    const status=node('p','Choose a take to listen. The tour stays paused.',panel);status.id='audition-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    let choice=null;
    const currentButton=button('Listen to current clip',controls,()=>listen('current'),'audition-current');currentButton.disabled=!currentAsset;
    const nextButton=button('Listen to new take',controls,()=>listen('new'),'audition-new');
    const stopButton=button('Stop listening',controls,()=>audition?.stop(),'audition-stop');stopButton.disabled=true;
    if(!currentAsset)node('p','There is no current take to compare.',panel).className='note';
    function update(state){
      if(disposed||!panel.isConnected)return;
      panel.dataset.state=state.state;panel.dataset.choice=choice||'';
      const running=['loading','playing'].includes(state.state);stopButton.disabled=!running;
      for(const [kind,b] of [['current',currentButton],['new',nextButton]])b.setAttribute('aria-pressed',String(running&&kind===choice));
      status.classList.toggle('error',state.state==='error');
      status.textContent=state.state==='loading'?'Preparing '+(choice==='current'?'current clip':'new take')+'…':state.state==='playing'?'Listening to '+(choice==='current'?'current clip':'new take')+'. The project is unchanged.':state.state==='ended'?'Finished listening. Choose either take to compare again.':state.error||'Listening stopped. The project is unchanged.';
    }
    audition=createTakeAuditioner({bank,onState:update});activeAudition=audition;
    panel.dataset.state='idle';for(const b of [currentButton,nextButton])b.setAttribute('aria-pressed','false');
    function listen(kind){
      if(disposed||revision()!==origin){endAudition();status.textContent='The project changed. Close and reopen the take comparison.';return;}
      stop();choice=kind;
      const options=kind==='current'?{sourceInMs:currentClip.sourceInMs,durationMs:currentClip.durationMs,gain:currentClip.gain,fadeInMs:currentClip.fadeInMs,fadeOutMs:currentClip.fadeOutMs}:{};
      void audition.play(kind==='current'?currentAsset:asset,options);
    }
    node('p','Keep scene timing uses the entire take only if it fits. Fit scene to voice proposes new visual timing without changing caption text or stretching the audio.',body);
  },[['Cancel',closeDialog],['Keep scene timing',()=>replace(false)],['Fit scene to voice',()=>replace(true),true]]);opened=true;dialogCleanup=release;
  function replace(fit){try{
    audition?.stop();if(revision()!==origin)throw Error('This proposal is stale. Select the take again.');
    const before=project(),proposal=proposeVoiceReplacement(before,clipId,asset,{fitScene:fit});
    if(fit){
      const impact=describeVoiceReplacementImpact(before,proposal.value,clipId);let error;
      endAudition();dialogCleanup=null;
      modal('Review timing changes',body=>{error=renderVoiceImpact(body,before,proposal.value,clipId,impact);},[['Cancel',closeDialog],['Use take and retime',()=>{
        try{commit(proposal.value,'Replace voice and retime scene',origin);closeDialog();}catch(e){error.textContent=e.message;}
      },true]]);
      dialogCleanup=release;$('dialog-actions').firstElementChild.focus();
    }
    else {commit(proposal.value,'Replace voice take',origin);closeDialog();}
  }catch(e){node('p',e.message,$('dialog-body')).className='error';}}
}
async function runAsync(work){if(!ensure())return;busy=true;stop();const controller=new AbortController();operation=controller;try{await work(controller.signal);}catch(error){if(!disposed)message(error.name==='AbortError'?'Operation cancelled.':error.message,true);}finally{if(operation===controller)operation=null;busy=false;}}
function download(content,name,type){const blob=content instanceof Blob?content:new Blob([content],{type}),url=URL.createObjectURL(blob),link=node('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove();const timer=setTimeout(()=>{URL.revokeObjectURL(url);urls.delete(url);},3000);urls.set(url,timer);}
async function importAudio(file){const item=selectedClip();if(!item||item.track.kind!=='voice'){message('Select a voiceover clip first.',true);return;}
  const origin=revision(),clipId=item.clip.id;
  await runAsync(async signal=>{if(file.size>8*1024*1024)throw Error('Choose an audio file smaller than 8 MiB.');const mime=(file.type||(/\.wav$/i.test(file.name)?'audio/wav':/\.mp3$/i.test(file.name)?'audio/mpeg':'')).split(';')[0];const asset=await bank.ingest(newAudioId(),file.name,mime,await file.arrayBuffer(),{signal});if(revision()!==origin){bank.remove(asset.id);throw Error('The project changed while the take was loading. Nothing was replaced.');}offerTake(clipId,asset,origin,$('import-audio'));});
}
async function startRecording(clipId){
  if(!ensure())return;if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){message('Recording is unavailable here. Import an audio file instead.',true);return;}
  const origin=revision(),token={cancelled:false,stream:null,recorder:null,timer:null,chunks:[],size:0};recording=token;stop();
  function release(){token.cancelled=true;clearTimeout(token.timer);if(token.recorder?.state==='recording')token.recorder.stop();token.stream?.getTracks().forEach(t=>t.stop());if(recording===token)recording=null;}
  modal('Record a voice take',body=>node('p','Microphone permission is requested only for this recording. Nothing is uploaded. Cancel closes any stream even if permission arrives late.',body),[['Cancel',()=>{release();closeDialog();}]]);dialogCleanup=release;
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:true});token.stream=stream;if(token.cancelled||disposed){stream.getTracks().forEach(t=>t.stop());return;}
    const type=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(t=>MediaRecorder.isTypeSupported(t));const recorder=new MediaRecorder(stream,type?{mimeType:type}:undefined);token.recorder=recorder;
    recorder.addEventListener('dataavailable',event=>{if(token.cancelled||disposed)return;if(event.data.size){token.size+=event.data.size;if(token.size>8*1024*1024){release();message('Recording reached the 8 MiB limit. No take was applied.',true);closeDialog();return;}token.chunks.push(event.data);}});
    recorder.addEventListener('error',()=>{if(token.cancelled||disposed)return;release();closeDialog();message('Recording failed. Import an audio file instead.',true);});
    recorder.addEventListener('stop',()=>{clearTimeout(token.timer);stream.getTracks().forEach(t=>t.stop());if(recording===token)recording=null;if(token.cancelled||disposed)return;dialogCleanup=null;closeDialog();const blob=new Blob(token.chunks,{type:recorder.mimeType});if(revision()!==origin){message('The project changed. Recording was not applied.',true);return;}void importAudio(new File([blob],'Recorded take',{type:recorder.mimeType.split(';')[0]}));});
    $('dialog-body').replaceChildren();node('p','● Recording locally… Maximum 3 minutes.', $('dialog-body')).className='recording';$('dialog-actions').replaceChildren();button('Discard',$('dialog-actions'),()=>{release();closeDialog();});button('Stop and review',$('dialog-actions'),()=>{if(recorder.state==='recording')recorder.stop();});recorder.start(500);token.timer=setTimeout(()=>{if(recorder.state==='recording')recorder.stop();},180000);
  }catch(error){if(token.cancelled||disposed||recording!==token){release();return;}release();closeDialog();message(error.name==='NotAllowedError'?'Microphone permission was not granted. You can import a take instead.':'Recording could not start. Import a take instead.',true);}
}
async function openProject(file){await runAsync(async signal=>{
  if(file.size>36*1024*1024)throw Error('Project files must be smaller than 36 MiB.');
  const origin=revision(),bundle=await readProjectBundle(await file.text());
  hostCheck(bundle.project);signal.throwIfAborted();
  modal('Open this project?',body=>{
    node('p',bundle.project.title+' · '+bundle.project.scenes.length+' scenes',body);
    node('p','This replaces the current draft and its undo history. Save your current project first. Local audio is validated before replacement.',body);
  },[['Cancel',closeDialog],['Open project',()=>{
    closeDialog();
    void runAsync(async signal=>{
      const staging=makeBank();
      try{
        for(const m of bundle.media){
          const actual=await staging.ingest(m.asset.id,m.asset.name,m.asset.mime,m.bytes,{signal});
          if(Math.abs(actual.durationMs-m.asset.durationMs)>20)throw Error('Audio duration differs from the saved take.');
        }
        signal.throwIfAborted();
        if(revision()!==origin)throw Error('Your draft changed while opening the project. It was not replaced.');
        stop();selectionTools?.clear();transport.destroy();
        const old=bank;bank=staging;store.replace(bundle.project);mountHost(project());
        chooseScene(project().scenes[0],'captions');resetWorkspaceScroll();
        sound=false;loop=false;time=0;lastExport=revision();
        transport=makeTransport();transport.load(project());dirtyFields.clear();refresh();
        $('loop').setAttribute('aria-pressed','false');
        $('sound').textContent='Sound off';$('sound').setAttribute('aria-pressed','false');
        await old.destroy();message('Project reopened. Audio and all style tracks retained.');
      }catch(e){await staging.destroy();throw e;}
    });
  },true]]);
});}
function exportDialog(){if(!ensure())return;modal('Keep or share your work',body=>{node('p','Save project keeps title cards, logos, tracks, styles and local audio in a .director file. Subtitle files keep text and timing, not the visual theme.',body);node('p','Rendered video and interactive publishing are not available in this Studio build.',body).className='note';},[['Close',closeDialog],['VTT',()=>exportCC('vtt')],['SRT',()=>exportCC('srt')],['Voice WAV…',voiceMixDialog],['Save project',()=>{closeDialog();void save();},true]]);}
function voiceMixDialog(){
  if(!ensure())return;
  const snapshot=store.snapshot(),current=sceneTimeline(snapshot.project).find(s=>s.id===selected.sceneId);
  let range,channels,summary,renderButton;
  const options=()=>({range:range.value==='scene'?{startMs:current.startMs,endMs:current.endMs}:null,channels:Number(channels.value)});
  const update=()=>{try{const plan=planVoiceMix(snapshot.project,options());summary.textContent=plan.clips.length+' voice clips · '+seconds(plan.durationMs)+' seconds · '+(plan.bytes/1048576).toFixed(1)+' MiB. Muted tracks are excluded.';renderButton.disabled=false;}catch(e){summary.textContent=e.message;renderButton.disabled=true;}};
  modal('Export voice mix',body=>{
    node('p','Download narration with its timeline position, source trims, volume and fades. This is audio only: no camera, cursor or captions. Preview Sound off does not mute the export.',body);
    const rangeLabel=node('label','Export range',body);rangeLabel.className='field';range=node('select',undefined,rangeLabel);range.id='mix-range';
    for(const [value,label] of [['tour','Entire tour'],['scene','Selected scene · '+current.title]]){const option=node('option',label,range);option.value=value;}
    const channelsLabel=node('label','Channels',body);channelsLabel.className='field';channels=node('select',undefined,channelsLabel);channels.id='mix-channels';
    for(const [value,label] of [['2','Stereo'],['1','Mono']]){const option=node('option',label,channels);option.value=value;}
    node('p','48 kHz · 16-bit WAV · up to five minutes. Audio is rendered locally; no microphone or voice service is used. Prepared sample audio may be loaded from this site.',body).className='note';
    summary=node('p',undefined,body);summary.id='mix-summary';summary.setAttribute('role','status');
    range.addEventListener('change',update);channels.addEventListener('change',update);
  },[['Cancel',closeDialog],['Render WAV',()=>{
    if(revision()!==snapshot.revision||dirtyFields.size){message('The project changed. Reopen export for the current draft.',true);closeDialog();return;}
    const config=options();closeDialog();void exportVoiceMix(snapshot,config);
  },true]]);
  renderButton=$('dialog-actions').lastElementChild;renderButton.id='mix-render';update();
}
async function exportVoiceMix(snapshot,config){
  await runAsync(async signal=>{
    if(revision()!==snapshot.revision)throw Error('The project changed. Reopen export for the current draft.');
    let progress;
    modal('Rendering voice mix',body=>{progress=node('p','Preparing audio…',body);progress.id='mix-progress';progress.setAttribute('role','status');node('p','You can cancel without changing the project.',body);},[['Cancel',closeDialog]]);
    const controller=operation;
    const cancelExport=()=>controller.abort();
    dialogCleanup=cancelExport;
    let result;
    try{
      result=await renderVoiceMix(snapshot.project,bank,{...config,signal,onProgress:p=>{
        progress.textContent=p.stage==='loading'?'Preparing audio '+p.completed+' of '+p.total+'…':p.stage==='rendering'?'Rendering tracks locally…':'Encoding WAV · '+Math.floor(p.completed/p.total*100)+'%';
      }});
      signal.throwIfAborted();
      if(disposed||revision()!==snapshot.revision||dirtyFields.size)throw Error('The project changed during export. No file was downloaded.');
      dialogCleanup=null;
      modal('Voice mix ready',body=>{
        node('p',seconds(result.durationMs)+' seconds · '+(result.channels===2?'Stereo':'Mono')+' · 48 kHz · 16-bit WAV',body);
        node('p',result.clipCount+' voice clips rendered. Your editable project is unchanged.',body);
        if(result.clippedSamples)node('p','Warning: '+result.clippedSamples+' channel samples exceeded full scale and were clipped. Lower the voice volume and export again for an undistorted mix.',body).className='error';
        else node('p','No samples exceeded full scale. No loudness normalization was applied.',body).className='note';
      },[['Close',closeDialog],['Download WAV',()=>{
        if(!result||disposed||revision()!==snapshot.revision||dirtyFields.size){message('The project changed. Render the current draft before downloading.',true);closeDialog();return;}
        download(result.wav,'walkthrough-voice.wav','audio/wav');closeDialog();message('Voice WAV download started. Check your downloads. Save project separately to keep editable tracks.');
      },true]]);
      $('dialog-actions').lastElementChild.id='mix-download';
      dialogCleanup=()=>{result=null;};
    }catch(error){
      if(dialogCleanup===cancelExport){dialogCleanup=null;closeDialog();}
      throw error;
    }
  });
}
function exportCC(format){try{const result=exportSubtitles(project(),{format});download(result.text,'walkthrough.'+format,'text/plain');message('Subtitle download started. Caption appearance is not included.');closeDialog();}catch(e){message(e.message,true);}}
async function save(){await runAsync(async()=>{const snapshot=store.snapshot(),text=await saveProjectBundle(snapshot.project,bank);download(text,'walkthrough.director','application/x-dom-director');lastExport=snapshot.revision;$('revision').textContent='Revision '+revision()+(revision()===lastExport?' · exported':' · changes since export');message('Project download started. Check your downloads; this tab does not autosave.');});}
function resetLoop(){
  if(!loop)return;
  loop=false;transport.setLoop(null);$('loop').setAttribute('aria-pressed','false');
}
function play(fromStart=false){
  if(!ensure())return;
  activeAudition?.stop();
  if(fromStart){resetLoop();seek(0);}
  if(transport.inspect().state==='playing')stop();else void transport.play();
}
function selectKind(kind){
  if(!ensure())return;
  selectionTools?.clear();stop();selected.kind=kind;selected.clipId=null;selected.keyId=null;normalizeSelection();
  const clip=selectedClip()?.clip;
  if(clip||kind==='titleCard')seek(sceneTimeline(project()).find(s=>s.id===selected.sceneId).startMs+(clip?.startMs??0));
  refresh();
}
function addSceneDialog(){
  stop();
  const snapshot=store.snapshot(),draft=snapshot.project;
  modal('Add scene',body=>{
    node('p','Show a logo, product name or tagline on a title card.',body);
    const choices=node('div',undefined,body);choices.className='card-choices';
    const error=node('p','',body);error.className='error';error.setAttribute('role','alert');
    function insert(make,label){
      try{
        const {value,sceneId}=make();
        commit(value,label,snapshot.revision,{focusScene:sceneId});
        closeDialog();
        const current=$('scene-list').querySelector('[aria-current=step]');
        current.scrollIntoView({block:'nearest',inline:'nearest'});
        revealPlayhead();
        if(scene().titleCard){
          $('card-heading').focus();$('card-heading').select();
        }else current.focus({preventScroll:true});
      }catch(e){error.textContent=e.message;error.scrollIntoView({block:'nearest'});}
    }
    for(const [position,label] of [['pre','Intro'],['post','Outro']]){
      const pre=position==='pre',other=draft.scenes.at(pre?-1:0).titleCard;
      const choice=button('',choices,()=>insert(()=>addTitleCard(draft,{position,...other}),'Add '+label.toLowerCase()),'add-'+position+'scene');
      const icon=node('i','Aa',choice);icon.className='card-icon';icon.setAttribute('aria-hidden','true');
      node('strong',label,choice);
      node('span',pre?'Before the first scene':'After the last scene',choice);
      if(other)node('span',pre?'Starts with a copy of the last card.':'Starts with a copy of the first card.',choice);
    }
    node('h3','App scene',body);
    node('p','Choose a focus to insert after “'+scene().title+'”.',body);
    for(const target of targets){
      button(target.label,body,()=>insert(()=>addScene(draft,{afterId:selected.sceneId,target:target.id,title:target.label}),'Add scene')).className='clip-list-item';
    }
  },[['Cancel',closeDialog]]);
}
function changeSelection(work){act(()=>{work();refresh();});}
function setup(){
  mountHost(project());
  transport=makeTransport();transport.load(project());
  selectionTools=createSelectionTools({document,snapshot:()=>store.snapshot(),active:()=>selected,
    setActive:value=>{selected=value;scope='clip';},ensure,stop,commit,refresh,message,modal,closeDialog,
    selectSingle:selectClip,time:()=>time,resetLoop});
  ready=true;refresh();$('studio').dataset.ready='true';
  on($('try-controls'),'click',()=>{if(trying)setTrying(false);else if(ensure())setTrying(true);});
  on($('agent-draft'),'click',agentDraft);
  for(const link of [$('example-switch'),$('voice-example')])on(link,'click',event=>{
    if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();if($('dialog').open||!ensure()||$('dialog').open)return;
    stop();
    const destination=link.href,label=link.textContent.replace(/( example)? ↗$/u,'');
    modal('Open the '+label+' example?',body=>node('p','This opens a fresh example and leaves your current draft. Save your project before switching.',body),[['Cancel',closeDialog],['Open '+label+' example',()=>location.assign(destination),true]]);
  });
  for(const b of document.querySelectorAll('.inspector-tabs button'))on(b,'click',()=>selectKind(b.dataset.kind));
  on($('project-title'),'input',()=>{stop();dirtyFields.add($('project-title'));});on($('project-title'),'change',()=>{try{dirtyFields.delete($('project-title'));commit(editProject(project(),p=>{p.title=$('project-title').value;}),'Rename project');}catch(e){dirtyFields.add($('project-title'));message(e.message,true);}});
  on($('play'),'click',()=>play());on($('preview-tour'),'click',()=>play(true));on($('stop'),'click',()=>{stop();message('Preview stopped. Your application and draft were not reset.');});on($('restart'),'click',()=>act(()=>seek(0)));
  on($('seek'),'input',()=>{if(flush())seek(Number($('seek').value)*1000);});
  on($('sound'),'click',()=>act(()=>{sound=!sound;transport.setSound(sound);$('sound').textContent=sound?'Sound on':'Sound off';$('sound').setAttribute('aria-pressed',String(sound));message(!sound?'Silent preview.':$('studio').dataset.voice==='none'?'No audible takes on this timeline. Add a take in Voice.':'Sound enabled. Play prepares the selected takes.');}));
  on($('captions'),'click',()=>{cc=!cc;draw();});on($('motion'),'click',()=>{reduced=!reduced;app?.setReducedMotion(reduced);draw();});on($('canvas-zoom'),'change',()=>{viewZoom=Number($('canvas-zoom').value);draw();});
  on($('loop'),'click',()=>act(()=>{
    if(loop){resetLoop();return;}
    const range=selected.kind==='titleCard'?sceneTimeline(project()).find(s=>s.id===selected.sceneId):selectionTools.bounds();
    transport.setLoop({startMs:range.startMs,endMs:range.endMs});
    loop=true;$('loop').setAttribute('aria-pressed','true');
  }));
  for(const command of ['undo','redo'])on($(command),'click',()=>act(()=>restoreHistory(command)));
  on($('add-scene'),'click',()=>act(addSceneDialog));
  for(const [id,delta] of [['scene-up',-1],['scene-down',1]])on($(id),'click',()=>act(()=>commit(reorderScene(project(),selected.sceneId,delta),'Reorder scene',revision(),{focusScene:selected.sceneId})));
  on($('scene-delete'),'click',()=>act(()=>{
    const index=project().scenes.findIndex(s=>s.id===selected.sceneId);
    const next=deleteScene(project(),selected.sceneId);
    commit(next,'Delete scene',revision(),{focusScene:next.scenes[Math.max(0,index-1)].id});
  }));
  on($('split'),'click',()=>act(()=>{if(selectionTools.size>1)throw Error('Select one clip before splitting.');const c=selectedClip()?.clip;if(!c)throw Error('Select a clip first.');const at=locate(project(),time);if(at.scene.id!==c.sceneId)throw Error('Place the playhead inside the clip.');commit(splitClip(project(),c.id,Math.round(at.timeMs)),'Split clip');}));
  on($('duplicate'),'click',()=>act(()=>selectionTools.size>1?selectionTools.duplicate():commit(duplicateClip(project(),selected.clipId),'Duplicate clip')));on($('delete-clip'),'click',()=>act(removeSelectedClip));
  on($('timeline-zoom'),'input',()=>{renderTimeline();draw();});on($('fit-timeline'),'click',()=>{$('timeline-zoom').value=String(Math.max(20,Math.min(180,Math.floor(($('timeline-scroll').clientWidth-165)/(duration(project())/1000)))));renderTimeline();draw();});
  on($('ruler'),'pointerdown',e=>{if(ensure())seek((e.clientX-$('ruler').getBoundingClientRect().left)/Number($('timeline-zoom').value)*1000);});
  on($('clip-list'),'click',()=>selectionTools.openList());
  on($('open-project'),'click',()=>{if(ensure())$('project-file').click();});on($('project-file'),'change',()=>{const f=$('project-file').files[0];$('project-file').value='';if(f)void openProject(f);});on($('save-project'),'click',()=>void save());on($('export-open'),'click',exportDialog);
  on($('audio-file'),'change',()=>{const f=$('audio-file').files[0];$('audio-file').value='';if(f)void importAudio(f);});
  on($('subtitle-file'),'change',()=>{const file=$('subtitle-file').files[0];$('subtitle-file').value='';if(!file)return;void runAsync(async()=>{if(file.size>1024*1024)throw Error('Subtitle files must be smaller than 1 MiB.');const origin=revision(),proposal=proposeCaptionImport(project(),await file.text(),{language:'und',name:file.name.slice(0,150)});modal('Import caption track?',body=>node('p',proposal.cueCount+' captions will be added as a new language track. '+proposal.warnings.join(' '),body),[['Cancel',closeDialog],['Import track',()=>{try{selected.clipId=null;commit(proposal.value,'Import captions',origin);closeDialog();}catch(e){message(e.message,true);}},true]]);});});
  on($('dialog'),'cancel',()=>{dialogCleanup?.();dialogCleanup=null;});
  on($('dialog'),'close',()=>{if(!$('dialog').open){dialogCleanup?.();dialogCleanup=null;}});
  on($('shortcuts'),'click',()=>modal('Editing shortcuts',body=>node('p','Shift/Ctrl/Cmd-click timeline clips to select several, or use the checkbox Clip list. Left/Right on a selected group nudges 10 ms (Shift: 100 ms). Group moves have no ripple. Space: play or pause. S: split one selected clip. Delete: remove selected clip. Ctrl/Cmd+Z: undo. Ctrl/Cmd+Shift+Z: redo. Escape: cancel a drag, stop playback or close a dialog. On a timeline keyframe, Left/Right nudges 10 ms (Shift: 100 ms) and Delete removes only that key. Alt-drag bypasses magnetic and grid snapping. Shortcuts do not override text editing. Every operation also has a labeled button.',body),[['Close',closeDialog]]));
  on(document,'keydown',e=>{
    if(e.defaultPrevented||e.isComposing)return;
    if(e.key==='Escape'){
      if(trying&&$('scene').querySelector('dialog[open]'))return;
      if(trying)setTrying(false);
      stop();if(recording)closeDialog();return;
    }
    const target=e.target instanceof Element?e.target:null;
    if(trying&&target?.closest('#scene'))return;
    if(target?.closest('input,textarea,select,[contenteditable]:not([contenteditable=false])')||$('dialog').open)return;
    if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='z'){e.preventDefault();$(e.shiftKey?'redo':'undo').click();return;}
    if(e.ctrlKey||e.metaKey||e.altKey||e.repeat)return;
    if(e.code==='Space'){if(target?.closest('button,a,summary,[role=button]'))return;e.preventDefault();play();}
    else if(e.key.toLowerCase()==='s')$('split').click();else if(e.key==='Delete')$('delete-clip').click();
  });
  installDrags();
  if(query.get('draft')==='agent')agentDraft();
  const preference=matchMedia('(prefers-reduced-motion: reduce)');on(preference,'change',event=>{reduced=event.matches;app?.setReducedMotion(reduced);draw();});
  on(document,'visibilitychange',()=>{if(document.hidden){stop();if(recording)closeDialog();}});
  on(window,'pagehide',e=>{stop();operation?.abort();if(recording)closeDialog();if(e.persisted)return;selectionTools.destroy();closeDialog();disposed=true;cleanups.splice(0).forEach(off=>off());if(paintRequest!==null)cancelAnimationFrame(paintRequest);for(const [url,timer] of urls){clearTimeout(timer);URL.revokeObjectURL(url);}urls.clear();transport.destroy();view.destroy();app?.destroy();void bank.destroy();});
}
function installDrags(){
  let cancelGesture=null,clickTimer=null;
  const guide=node('div',undefined,$('timeline-content'));guide.id='snap-guide';guide.hidden=true;guide.setAttribute('aria-hidden','true');
  const guideLabel=node('span','',guide);let announcedGuide='';
  function showGuide(value,scale){
    guide.hidden=!value;
    if(!value){announcedGuide='';return;}
    guide.style.left=(135+value.timeMs/1000*scale)+'px';guide.dataset.time=String(value.timeMs);
    const text=value.label+' · '+(value.timeMs/1000).toFixed(3)+'s';guideLabel.textContent=text;
    if(text!==announcedGuide){message('Snap: '+text+'. Alt bypasses; Escape cancels.');announcedGuide=text;}
  }
  const clearGuide=()=>showGuide(null,1);
  on(window,'resize',()=>cancelGesture?.());
  on($('timeline-zoom'),'input',()=>cancelGesture?.());
  on($('fit-timeline'),'click',()=>cancelGesture?.());
  on($('lanes'),'keydown',event=>{
    const target=event.target.closest('[data-timeline-key]');
    if(!target||event.isComposing||event.ctrlKey||event.metaKey||event.altKey||!['ArrowLeft','ArrowRight','Delete'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();cancelGesture?.();
    const clipId=target.dataset.keyClip,keyId=target.dataset.timelineKey;
    act(()=>{
      const {track,clip}=findClip(project(),clipId),key=clip.keys.find(k=>k.id===keyId);if(!key)return;
      selectionTools?.clear();selected={sceneId:clip.sceneId,kind:track.kind,clipId,keyId};
      if(event.key==='Delete'){
        commit(deleteKeyframe(project(),clipId,keyId),'Delete keyframe');
        timelineKeyButton(clipId,selected.keyId)?.focus({preventScroll:true});return;
      }
      const delta=(event.key==='ArrowLeft'?-1:1)*(event.shiftKey?100:10);
      commit(moveTimelineKeyframe(project(),clipId,keyId,key.atMs-clip.offsetMs+delta),'Nudge keyframe');
      selectTimelineKey(clipId,keyId);
    });
  });
  const finishClick=token=>{
    clearTimeout(clickTimer);
    clickTimer=setTimeout(()=>{if(drag===token)drag=null;clickTimer=null;},0);
  };
  on(document,'keydown',event=>{
    if(event.key==='Escape'&&cancelGesture){event.preventDefault();event.stopImmediatePropagation();cancelGesture();}
  },{capture:true});
  on(window,'blur',()=>cancelGesture?.());
  on(document,'visibilitychange',()=>{if(document.hidden)cancelGesture?.();});
  on(window,'pagehide',()=>{cancelGesture?.();clearTimeout(clickTimer);clickTimer=null;drag=null;});
  on($('lanes'),'pointerdown',event=>{
    const clickedKey=event.target.closest('[data-timeline-key]');
    if(!clickedKey||event.button!==0||event.isPrimary===false)return;
    const clipId=clickedKey.dataset.keyClip,keyId=clickedKey.dataset.timelineKey;
    cancelGesture?.();if(!ensure())return;
    const b=timelineKeyButton(clipId,keyId),{track,clip}=findClip(project(),clipId),key=clip.keys.find(k=>k.id===keyId);
    if(!b||!key)return;
    if(track.locked){message('Unlock this track before moving its keyframes.',true);return;}
    event.preventDefault();stop();
    selectionTools?.clear();selected={sceneId:clip.sceneId,kind:track.kind,clipId,keyId};scope='clip';renderInspector();draw();
    for(const n of $('lanes').querySelectorAll('[data-timeline-key]'))n.setAttribute('aria-pressed',String(n===b));
    for(const n of $('lanes').querySelectorAll('[data-clip]'))n.setAttribute('aria-pressed',String(n.dataset.clip===clipId));
    b.focus({preventScroll:true});
    const origin=revision(),original=project(),scale=Number($('timeline-zoom').value),start=event.clientX,scrollStart=$('timeline-scroll').scrollLeft;
    const pointer=event.pointerId,controller=new AbortController(),token={moved:false},local=key.atMs-clip.offsetMs;
    const sceneStart=sceneTimeline(original).find(s=>s.id===clip.sceneId).startMs;
    const snapper=createTimelineSnapper(original,{clipId,keyId,operation:'keyframe',pixelsPerSecond:scale,playheadMs:time});
    const originalStyle=b.getAttribute('style');let candidate=null,finished=false,frame=null,lastX=start,lastAlt=event.altKey,delta=0,invalid=false;
    drag=token;
    const restore=()=>{b.setAttribute('style',originalStyle);b.dataset.keyTime=String(sceneStart+clip.startMs+local);delete b.dataset.dragState;};
    const cleanup=()=>{
      finished=true;controller.abort();if(frame!==null)cancelAnimationFrame(frame);frame=null;
      if(cancelGesture===cancel)cancelGesture=null;
      if(b.hasPointerCapture(pointer))b.releasePointerCapture(pointer);
      clearGuide();restore();finishClick(token);
    };
    const cancel=()=>{if(finished)return;cleanup();draw();message('Keyframe timing cancelled. No project change.');};
    const sample=(x,alt)=>{
      if(finished)return;
      if(revision()!==origin||!b.isConnected){cancel();return;}
      const pixels=x-start+$('timeline-scroll').scrollLeft-scrollStart;
      if(Math.abs(pixels)<4&&!token.moved)return;token.moved=true;
      const snapped=snapper.snap(pixels/scale*1000,{bypass:alt||!$('snap').checked});delta=snapped.deltaMs;
      try{
        candidate=moveTimelineKeyframe(original,clipId,keyId,local+delta);
        placeTimelineKey(b,clip,{...key,atMs:key.atMs+delta},scale,sceneStart);b.dataset.dragState='valid';
        draw(candidate);showGuide(snapped.guide,scale);
        if(invalid&&!snapped.guide)message('Key timing is valid. Release to apply; Escape cancels.');invalid=false;
      }catch(error){candidate=null;restore();b.dataset.dragState='invalid';clearGuide();draw();if(!invalid)message(error.message+' Release leaves the key unchanged.',true);invalid=true;}
    };
    const schedule=()=>{if(frame===null)frame=requestAnimationFrame(()=>{frame=null;sample(lastX,lastAlt);});};
    const move=e=>{if(e.pointerId!==pointer)return;lastX=e.clientX;lastAlt=e.altKey;schedule();};
    const end=e=>{
      if(e.pointerId!==pointer||finished)return;
      if(frame!==null)cancelAnimationFrame(frame);frame=null;sample(e.clientX,e.altKey);if(finished)return;
      const next=candidate,moved=token.moved;cleanup();
      if(!moved){selectTimelineKey(clipId,keyId);return;}
      if(!next){draw();message('Invalid key timing. The project was not changed.',true);return;}
      if(delta===0){draw();message('No key timing change.');return;}
      try{commit(next,'Move keyframe timing',origin);selectTimelineKey(clipId,keyId);}catch(error){draw();message(error.message,true);}
    };
    cancelGesture=cancel;
    b.addEventListener('pointermove',move,{signal:controller.signal});b.addEventListener('pointerup',end,{signal:controller.signal});
    b.addEventListener('pointercancel',e=>{if(e.pointerId===pointer)cancel();},{signal:controller.signal});
    b.addEventListener('lostpointercapture',e=>{if(e.pointerId===pointer)cancel();},{signal:controller.signal});
    $('timeline-scroll').addEventListener('scroll',schedule,{signal:controller.signal});
    b.setPointerCapture(pointer);message('Move keyframe timing · release to apply, Escape cancels.');
  });
  on($('lanes'),'pointerdown',event=>{
    const clicked=event.target.closest('button[data-clip]');
    if(!clicked||event.button!==0||event.isPrimary===false||event.shiftKey||event.ctrlKey||event.metaKey)return;
    const id=clicked.dataset.clip,edge=event.target.closest('[data-trim]')?.dataset.trim;
    cancelGesture?.();
    if(!ensure())return;
    // Flushing a focused field can rebuild the timeline. Capture the current node.
    const b=[...$('lanes').querySelectorAll('button[data-clip]')].find(n=>n.dataset.clip===id);
    if(!b)return;
    const {track,clip}=findClip(project(),id);
    if(track.locked){message('Unlock this track before dragging.',true);return;}
    stop();
    const origin=revision(),original=project(),scale=Number($('timeline-zoom').value),start=event.clientX,scrollStart=$('timeline-scroll').scrollLeft;
    const pointer=event.pointerId,ripple=$('ripple').checked,controller=new AbortController();
    const snapper=createTimelineSnapper(original,{clipId:id,operation:edge?'trim-'+edge:'move',pixelsPerSecond:scale,playheadMs:time,ripple});
    const token={moved:false},offsets=new Map(sceneTimeline(original).map(s=>[s.id,s.startMs]));
    const nodes=[...$('lanes').querySelectorAll('button[data-clip]')].filter(n=>n.dataset.track===track.id);
    const keyNodes=[...$('lanes').querySelectorAll('[data-timeline-key]')].filter(n=>n.dataset.keyTrack===track.id);
    const prior=[...nodes,...keyNodes].map(n=>({node:n,style:n.getAttribute('style'),label:n.querySelector('.clip-label')?.textContent,hidden:n.hidden,keyTime:n.dataset.keyTime}));
    let candidate=null,delta=0,frame=null,lastX=start,lastAlt=event.altKey,finished=false,invalid=false;
    drag=token;
    const restore=()=>{for(const item of prior){if(item.style===null)item.node.removeAttribute('style');else item.node.setAttribute('style',item.style);item.node.hidden=item.hidden;if(item.keyTime!==undefined)item.node.dataset.keyTime=item.keyTime;delete item.node.dataset.dragState;const label=item.node.querySelector('.clip-label');if(label)label.textContent=item.label;}};
    const cleanup=()=>{
      finished=true;controller.abort();if(frame!==null)cancelAnimationFrame(frame);frame=null;
      if(cancelGesture===cancel)cancelGesture=null;
      if(b.hasPointerCapture(pointer))b.releasePointerCapture(pointer);
      clearGuide();restore();finishClick(token);
    };
    const cancel=(reason='Drag cancelled. No timing was changed.')=>{if(finished)return;cleanup();message(reason);};
    const sample=(x,alt)=>{
      if(finished)return;
      if(revision()!==origin||!b.isConnected){cancel('The timeline changed. Drag cancelled.');return;}
      const pixels=x-start+$('timeline-scroll').scrollLeft-scrollStart;
      if(Math.abs(pixels)<4&&!token.moved)return;
      token.moved=true;
      const snapped=snapper.snap(pixels/scale*1000,{bypass:alt||!$('snap').checked});delta=snapped.deltaMs;
      try{
        candidate=edge?trimClip(original,id,clip.startMs+(edge==='start'?delta:0),clip.startMs+clip.durationMs+(edge==='end'?delta:0)):
          moveClip(original,id,clip.startMs+delta,{ripple});
        restore();
        const proposed=candidate.tracks.find(t=>t.id===track.id);
        for(const n of nodes){const c=proposed.clips.find(c=>c.id===n.dataset.clip);if(!c)continue;n.style.left=(offsets.get(c.sceneId)+c.startMs)/1000*scale+'px';n.style.width=Math.max(4,c.durationMs/1000*scale)+'px';}
        for(const n of keyNodes){const c=proposed.clips.find(c=>c.id===n.dataset.keyClip),key=c?.keys.find(k=>k.id===n.dataset.timelineKey);if(key)placeTimelineKey(n,c,key,scale,offsets.get(c.sceneId));}
        const c=findClip(candidate,id).clip,label=b.querySelector('.clip-label');
        if(label)label.textContent=seconds(c.startMs)+'–'+seconds(c.startMs+c.durationMs)+'s';
        b.dataset.dragState='valid';showGuide(snapped.guide,scale);
        if(invalid&&!snapped.guide)message('Timing is valid. Release to apply; Escape cancels.');
        invalid=false;
      }catch(error){
        candidate=null;clearGuide();restore();b.dataset.dragState='invalid';b.style.outline='2px solid #92361e';
        if(!invalid)message(error.message+' Release leaves the timing unchanged.',true);
        invalid=true;
      }
    };
    const schedule=()=>{if(frame===null)frame=requestAnimationFrame(()=>{frame=null;sample(lastX,lastAlt);});};
    const move=e=>{if(e.pointerId!==pointer)return;lastX=e.clientX;lastAlt=e.altKey;schedule();};
    const end=e=>{
      if(e.pointerId!==pointer||finished)return;
      if(frame!==null)cancelAnimationFrame(frame);frame=null;sample(e.clientX,e.altKey);if(finished)return;
      const next=candidate,moved=token.moved;cleanup();
      if(!moved)return;
      if(!next){message('Invalid timing. The clip was not changed.',true);return;}
      if(delta===0){message('No timing change.');return;}
      try{selected={sceneId:clip.sceneId,kind:track.kind,clipId:id,keyId:null};commit(next,edge?'Trim clip':'Move clip',origin);}catch(error){message(error.message,true);}
    };
    cancelGesture=cancel;
    b.addEventListener('pointermove',move,{signal:controller.signal});
    b.addEventListener('pointerup',end,{signal:controller.signal});
    b.addEventListener('pointercancel',e=>{if(e.pointerId===pointer)cancel();},{signal:controller.signal});
    b.addEventListener('lostpointercapture',e=>{if(e.pointerId===pointer)cancel();},{signal:controller.signal});
    $('timeline-scroll').addEventListener('scroll',schedule,{signal:controller.signal});
    b.setPointerCapture(pointer);
    message((edge?'Trim '+edge:'Move clip')+' · release to apply, Escape to cancel.');
  });
  on($('edit-handles'),'pointerdown',e=>{
    const target=e.target.closest('[data-key]');
    if(!target||e.button!==0||e.isPrimary===false)return;
    cancelGesture?.();if(!ensure())return;
    const found=selectedClip(),key=found?.clip.keys.find(k=>k.id===target.dataset.key);if(!key)return;
    e.preventDefault();stop();selected.keyId=key.id;
    const origin=revision(),original=project(),start={x:e.clientX,y:e.clientY},scale=view.pose.scale,pointer=e.pointerId,controller=new AbortController();
    let patch=null,finished=false,moved=false;
    const cleanup=()=>{finished=true;controller.abort();if(cancelGesture===cancel)cancelGesture=null;};
    const cancel=()=>{if(finished)return;cleanup();draw();message('Keyframe drag cancelled. No path was changed.');};
    cancelGesture=cancel;
    const move=event=>{
      if(event.pointerId!==pointer||finished)return;
      if(revision()!==origin){cancel();return;}
      const dx=event.clientX-start.x,dy=event.clientY-start.y;
      if(!moved&&Math.hypot(dx,dy)<4)return;
      moved=true;
      const next={x:key.x+Math.round(dx/scale),y:key.y+Math.round(dy/scale)};
      try{draw(updateKeyframe(original,found.clip.id,key.id,next));patch=next;}catch{patch=null;draw();}
    };
    window.addEventListener('pointermove',move,{signal:controller.signal});
    window.addEventListener('pointerup',event=>{
      if(event.pointerId!==pointer||finished)return;
      // Sample the release point too, rather than committing the last move event.
      move(event);if(finished)return;cleanup();
      if(patch&&moved&&(patch.x!==key.x||patch.y!==key.y))try{commit(updateKeyframe(original,found.clip.id,key.id,patch),'Move keyframe',origin);}catch(err){message(err.message,true);draw();}
      else{renderInspector();draw();}
    },{signal:controller.signal});
    window.addEventListener('pointercancel',event=>{if(event.pointerId!==pointer) return;cancel();},{signal:controller.signal});
  });
}
try{setup();}catch(error){message('Studio could not start: '+error.message,true);$('studio').dataset.ready='error';}

/** Host-owned, opt-in provider adapter. Importing this page never connects a service. */
export function connectVoiceProvider(provider){
  if(provider!==null&&(!provider||typeof provider.generate!=='function'||typeof provider.capabilities?.name!=='string'||!Array.isArray(provider.capabilities.voices)||!provider.capabilities.voices.length||provider.capabilities.voices.length>100||provider.capabilities.voices.some(v=>typeof v.id!=='string'||!Array.isArray(v.styles)||!v.styles.length||v.styles.some(s=>typeof s!=='string'))))throw Error('Provide a voice adapter with explicit voices and delivery styles.');
  if(recording)throw Error('Finish recording before changing the voice service.');
  operation?.abort();voiceProvider=provider;if(ready&&!disposed&&selected.kind==='voice')renderInspector();
}

function timingLinkText(link) {
  const track=project().tracks.find(t=>t.id===link.captionTrackId);
  const delay=link.offsetMs===0?'no delay':(link.offsetMs>0?'+':'')+link.offsetMs+' ms';
  return names[link.kind]+' follows “'+link.text+'” '+link.boundary+' · '+delay+' · '+
    (link.clipTimeMs/1000).toFixed(3)+'s in clip · '+track.name+
    (link.visible?'':' · outside trimmed clip')+
    (track.id!==project().captionTrack||!track.enabled?' · source language hidden':'');
}
function refreshTimingHints() {
  const links=describeTimingLinks(project());
  for(const hint of $('inspector').querySelectorAll('[data-link-summary]')) {
    const link=links.find(row=>row.clipId===hint.dataset.linkClip&&row.keyId===hint.dataset.linkKey);
    hint.textContent=link?timingLinkText(link):'No caption-word link.';
  }
  const current=selectedClip()?.clip;
  for(const b of $('inspector').querySelectorAll('.key-list [data-key]')) {
    const key=current?.keys?.find(k=>k.id===b.dataset.key);if(!key)continue;
    b.textContent=(key.timing?'↔ ':'◆ ')+((key.atMs-current.offsetMs)/1000).toFixed(3)+'s';
    b.setAttribute('aria-label','Keyframe '+(current.keys.indexOf(key)+1)+' at '+((key.atMs-current.offsetMs)/1000).toFixed(3)+' seconds'+(key.timing?' · linked to caption word':''));
  }
}
function timingSummary(parent,link) {
  const hint=node('p',timingLinkText(link),parent);hint.className='note timing-summary';
  hint.dataset.linkSummary='';hint.dataset.linkClip=link.clipId;hint.dataset.linkKey=link.keyId;
  return hint;
}
function inspectLinkedKey(link) {
  if(!ensure())return;
  const {track,clip}=findClip(project(),link.clipId),key=clip.keys.find(k=>k.id===link.keyId);
  if(!key)return;
  selected={sceneId:clip.sceneId,kind:track.kind,clipId:clip.id,keyId:key.id};scope='clip';
  const at=sceneTimeline(project()).find(s=>s.id===clip.sceneId).startMs+clip.startMs+
    Math.max(0,Math.min(clip.durationMs,key.atMs-clip.offsetMs));
  seek(at);refresh();$('key-time')?.focus({preventScroll:true});
}
function captionDependencies(parent,clip) {
  const links=describeTimingLinks(project()).filter(link=>link.captionId===clip.id);
  if(!links.length)return;
  const panel=node('section',undefined,parent);panel.className='timing-link-panel';panel.id='caption-links';
  node('h3',links.length+' linked motion '+(links.length===1?'key':'keys'),panel);
  node('p','Word-timing edits move these keys together. Removing timed text needs a separate review.',panel).className='note';
  for(const link of links) {
    const row=node('div',undefined,panel);timingSummary(row,link);
    const b=button('Inspect '+names[link.kind].toLowerCase()+' key',row,()=>inspectLinkedKey(link));
    b.dataset.inspectLink=link.keyId;b.className='link-navigation';
    b.setAttribute('aria-label','Inspect '+names[link.kind].toLowerCase()+' key linked to “'+link.text+'” '+link.boundary);
  }
}
function motionSync(parent,track,clip,key) {
  const panel=node('section',undefined,parent);panel.id='motion-sync';panel.className='timing-link-panel';
  node('h3','Caption sync',panel);
  const link=describeTimingLinks(project()).find(row=>row.clipId===clip.id&&row.keyId===key.id);
  const available=captionWordAnchors(project(),clip.sceneId).length>0;
  if(link) {
    timingSummary(panel,link).id='timing-link-info';
    node('p','This is a persistent link, not a one-time alignment. Moving this key changes its delay; editing the word timing moves the key.',panel).className='note';
  } else node('p',available?'Keep this key aligned with a caption-word start or end, plus an optional delay.':'No timed words in this scene’s visible caption language. Add word timing in CC first.',panel).className='note';
  const actions=node('div',undefined,panel);actions.className='actions';
  const edit=button(link?'Edit timing link…':'Link to caption word…',actions,()=>linkWordDialog(clip.id,key.id),'link-word-open');
  edit.disabled=track.locked||(!link&&(!available||key.atMs<clip.offsetMs||key.atMs>clip.offsetMs+clip.durationMs));
  if(link) {
    const detach=button('Detach link',actions,()=>act(()=>{
      commit(detachTimingLink(project(),clip.id,key.id),'Detach word link; keep key time');
      ($('link-word-open')?.disabled?$('key-time'):$('link-word-open'))?.focus({preventScroll:true});
    }),'detach-timing-link');detach.disabled=track.locked;
    button('Go to source caption',actions,()=>{
      selectClip(link.captionId);$('caption-text')?.focus({preventScroll:true});
    },'go-to-linked-caption');
  } else if(!available) button('Go to CC',actions,()=>act(()=>{
    selected.kind='captions';selected.clipId=null;refresh();$('caption-text')?.focus({preventScroll:true});
  }),'go-to-caption-timing');
  if(track.locked)node('p','Unlock this motion track to link, edit or detach its keyframes.',panel).className='note';
  else if(!link&&!edit.disabled)node('p','Caption word timings are authored; linking does not align or change recorded speech.',panel).className='note';
  else if(!link&&available)node('p','Choose a key inside the visible clip before creating a link.',panel).className='note';
}
function linkWordDialog(clipId,keyId) {
  if(!ensure())return;
  const snapshot=store.snapshot(),{track,clip}=findClip(snapshot.project,clipId),key=clip.keys.find(k=>k.id===keyId);
  if(!key||track.locked){message('Select an unlocked motion keyframe.',true);return;}
  const anchors=captionWordAnchors(snapshot.project,clip.sceneId).filter(a=>a.boundary==='start');
  const existing=describeTimingLinks(snapshot.project).find(row=>row.clipId===clipId&&row.keyId===keyId);
  let word,boundary,offset,summary,apply,proposal=null;
  function update() {
    proposal=null;
    try {
      if(revision()!==snapshot.revision||dirtyFields.size)throw Error('The project changed. Close and reopen this link review.');
      if(!offset.checkValidity()||!Number.isInteger(offset.valueAsNumber))throw Error('Enter a delay in whole milliseconds between −180000 and 180000.');
      if(word.value==='current'&&existing) {
        // Retain the exact source identity, even if its caption language is hidden.
        proposal=updateKeyframe(snapshot.project,clipId,keyId,{timing:{...key.timing,boundary:boundary.value,offsetMs:offset.valueAsNumber}});
      } else {
        if(word.value==='')throw Error('Choose a timed caption word.');
        const a=anchors[Number(word.value)];if(!a)throw Error('Choose a timed caption word.');
        proposal=linkKeyframeToCaptionWord(snapshot.project,clipId,keyId,{captionId:a.captionId,wordIndex:a.wordIndex,boundary:boundary.value,offsetMs:offset.valueAsNumber});
      }
      const next=findClip(proposal,clipId).clip.keys.find(k=>k.id===keyId);
      summary.textContent='Key time: '+((key.atMs-clip.offsetMs)/1000).toFixed(3)+'s → '+((next.atMs-clip.offsetMs)/1000).toFixed(3)+'s in clip. Future edits to this word will move this key. Other keys and voice audio are unchanged.';
      summary.className='note';summary.dataset.state='ready';apply.disabled=false;
    } catch(error) {
      summary.textContent=error.message;summary.className='error';summary.dataset.state='invalid';apply.disabled=true;
    }
  }
  modal(existing?'Edit caption timing link':'Link '+names[track.kind].toLowerCase()+' to a word',body=>{
    node('p','Choose an authored caption word, its start or end, and a delay. This follows caption timing, not automatic speech recognition.',body);
    const label=node('label','Caption word',body);label.className='field';word=node('select',undefined,label);word.id='link-word';
    const empty=node('option','Choose a timed word…',word);empty.value='';
    if(existing){const current=node('option','Current source: “'+existing.text+'” · '+snapshot.project.tracks.find(t=>t.id===existing.captionTrackId).name,word);current.value='current';}
    anchors.forEach((a,i)=>{const option=node('option','“'+a.text+'” · word '+(a.wordIndex+1)+' · '+(a.sceneTimeMs/1000).toFixed(3)+'s in scene',word);option.value=String(i);});
    word.value=existing?'current':'';
    const row=node('div',undefined,body);row.className='row';
    const bLabel=node('label','Follow word',row);bLabel.className='field';boundary=node('select',undefined,bLabel);boundary.id='link-boundary';
    for(const [value,text] of [['start','Start'],['end','End']]){const o=node('option',text,boundary);o.value=value;}boundary.value=existing?.boundary||'start';
    const oLabel=node('label','Delay (milliseconds)',row);oLabel.className='field';offset=node('input',undefined,oLabel);offset.id='link-offset';offset.type='number';offset.min='-180000';offset.max='180000';offset.step='1';offset.required=true;offset.value=String(existing?.offsetMs||0);
    node('p','Negative delay leads the word. Positive delay follows it. A saved linked project uses Studio draft.2; older readers must not silently discard the link.',body).className='note';
    summary=node('p','',body);summary.id='link-result';summary.setAttribute('role','status');
    for(const input of [word,boundary,offset]){input.setAttribute('aria-describedby','link-result');input.addEventListener('input',update);input.addEventListener('change',update);}
  },[['Cancel',closeDialog],[existing?'Update link':'Keep linked',()=>{
    update();if(!proposal||disposed)return;
    try {commit(proposal,existing?'Update caption-word link':'Link keyframe to caption word',snapshot.revision);closeDialog();$('link-word-open')?.focus({preventScroll:true});}
    catch(error){summary.textContent=error.message;summary.className='error';apply.disabled=true;}
  },true]]);
  apply=$('dialog-actions').lastElementChild;apply.id='link-apply';update();word.focus();
}
/** Detach and the destructive caption edit are ONE revision-checked undo step. */
function reviewCaptionChange(captionId,mutate,{title,description,label,confirm,linkedConfirm}) {
  const snapshot=store.snapshot(),links=describeTimingLinks(snapshot.project).filter(row=>row.captionId===captionId);
  const detached=links.length?detachCaptionTimingLinks(snapshot.project,captionId):snapshot.project;
  const next=editProject(detached,mutate);let error;
  modal(title,body=>{
    node('p',description,body);
    if(links.length){node('p',links.length+' motion '+(links.length===1?'key will':'keys will')+' be detached at their current resolved times before this change. This does not delete or move those keys.',body).className='warning';
      const list=node('ul',undefined,body);list.id='caption-link-review';for(const link of links)node('li',timingLinkText(link),list);}
    node('p','Voice audio is unchanged. Undo restores the caption and all links together.',body).className='note';
    error=node('p','',body);error.className='error';error.setAttribute('role','alert');
  },[['Cancel',closeDialog],[links.length?linkedConfirm:confirm,()=>{
    try{commit(next,label,snapshot.revision);closeDialog();$('caption-text')?.focus({preventScroll:true});}
    catch(e){error.textContent=e.message;}
  },true]]);
  $('dialog-actions').lastElementChild.id='confirm-caption-edit';
  dialogCleanup=()=>{
    renderInspector();
    const dialog=$('dialog'),contents=$('dialog-body').firstChild;
    // Native Escape closes after `cancel`; restore only after its focus-restoration step.
    // A newly opened dialog or a changed inspector must keep its own focus.
    dialog.addEventListener('close',()=>{
      if(!disposed&&!dialog.open&&$('dialog-body').firstChild===contents&&selected.kind==='captions')
        $('caption-text')?.focus({preventScroll:true});
    },{once:true});
  };
}
function changeCaptionText(id,text) {
  const current=findClip(project(),id).clip;
  if(!current.words){commit(updateClip(project(),id,{text}),'Edit caption');return;}
  reviewCaptionChange(id,next=>{const c=findClip(next,id).clip;c.text=text;delete c.words;},{
    title:'Update caption text?',description:'Changing this text clears its existing word timings.',
    label:'Edit caption and clear word timing',confirm:'Update caption',linkedConfirm:'Detach links and update caption'});
}
function usePlainCaption(id) {
  const mutate=next=>{delete findClip(next,id).clip.words;};
  if(!describeTimingLinks(project()).some(row=>row.captionId===id)){commit(editProject(project(),mutate),'Remove word highlighting');return;}
  reviewCaptionChange(id,mutate,{title:'Remove linked word timing?',description:'A plain caption has no word boundaries for motion keys to follow.',
    label:'Detach links and remove word timing',confirm:'Use plain caption',linkedConfirm:'Detach links and use plain caption'});
}
function removeSelectedClip() {
  if(selectionTools?.size>1){selectionTools.remove();return;}
  const {track,clip}=findClip(project(),selected.clipId);
  if(track.kind!=='captions'||!describeTimingLinks(project()).some(row=>row.captionId===clip.id)){commit(deleteClip(project(),selected.clipId),'Delete clip');return;}
  reviewCaptionChange(clip.id,next=>{const t=findClip(next,clip.id).track;t.clips=t.clips.filter(c=>c.id!==clip.id);},{
    title:'Delete linked caption?',description:'This caption supplies timing to camera or cursor keys.',label:'Detach links and delete caption',
    confirm:'Delete caption',linkedConfirm:'Detach links and delete caption'});
}
