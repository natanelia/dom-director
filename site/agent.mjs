import {createDirector,createTargetRegistry,createGuidance,mountControls,createAgentBridge,AGENT_PROTOCOL_VERSION,compile} from './sdk/index.js';
import {compileStoryboard} from './sdk/storyboard.js';
import {mountStoryboard} from './sdk/storyboard-editor.js';
import {briefContext, compileBrief} from './studio-sdk/brief.js';
const $=id=>document.getElementById(id),editor=$('agent-script'),review=$('reviewed-script');
const reportNode=$('reports'),reportParent=reportNode.parentElement;
const registry=createTargetRegistry({
  'app.reports':{label:'Reports overview',resolve:()=>$('reports')},
  'app.filters':{label:'Filter reports by title',resolve:()=>$('filters')},
  'app.publish':{label:'Review the report',resolve:()=>$('publish')},
  'app.secret':{label:'Private input',sensitivity:'secret',resolve:()=>$('secret')},
});
const guidance=createGuidance({authorize:()=>false,actions:{'demo.submit':{impact:'ephemeral',label:'Submit synthetic report',validate:()=>true,execute:async()=>({completed:true})}}});
const director=createDirector({surface:{viewport:$('agent-viewport'),scene:$('agent-scene'),overlay:$('agent-overlay')},registry,guidance});
const controls=mountControls(director,$('agent-controls'));
let bridge,client=0,serial=0,validatedText=null,reviewedCanonical=null,loadedCanonical=null,busy=false,disposed=false,clicks=0;
const log=[],cleanup=[];
let approvedTargets=[],storyboard;
function on(el,type,fn){el.addEventListener(type,fn);cleanup.push(()=>el.removeEventListener(type,fn));}
function policy(req){
  if(['getCapabilities','discoverTargets','validate','preview','inspect','pause','stop'].includes(req.command))return true;
  if(storyboard?.pending||!review.checked||validatedText!==editor.value)return false;
  if(req.command==='load')return JSON.stringify(req.params.script)===reviewedCanonical;
  return req.command==='play'&&loadedCanonical===reviewedCanonical;
}
function renew(){brief.invalidate();bridge?.destroy();bridge=createAgentBridge(director,{clientId:'playground.'+(++client),targetIds:['app.reports','app.filters','app.publish'],capabilities:guidance.catalog(),authorize:policy});serial=0;validatedText=null;reviewedCanonical=null;loadedCanonical=null;review.checked=false;}
function message(text){if(!disposed)$('agent-message').textContent=text;}
async function send(command,params={}){
  let revision;
  if(['load','play','seek'].includes(command)){const inspected=await send('inspect');if(!inspected.ok)return inspected;revision=inspected.revision;}
  const request={protocolVersion:AGENT_PROTOCOL_VERSION,requestId:'request.'+(++serial),sessionId:director.sessionId,command,params,...(revision===undefined?{}:{expectedRevision:revision})};
  const response=await bridge.handle(JSON.stringify(request));
  log.push({command,requestId:request.requestId,ok:response.ok,revision:response.revision,diagnostics:response.diagnostics||[]});if(log.length>12)log.shift();
  if(!disposed)$('command-log').textContent=JSON.stringify(log,null,2);
  if(!response.ok)message(response.diagnostics[0].code+': '+response.diagnostics[0].message);
  return response;
}
function parsed(){const value=compile(editor.value);if(!value.ok){message(value.diagnostics[0].code+': '+value.diagnostics[0].message);return null;}return value.plan.script;}
async function run(work){if(busy||disposed)return;busy=true;try{await work();}catch{message('Operation failed without executing an unreviewed script.');}finally{busy=false;}}
async function discover(){
  const response=await send('discoverTargets');
  if(response.ok&&!disposed){
    approvedTargets=response.value.targets.map(({id,label})=>({id,label}));
    brief.updateContext();
    $('catalog').textContent=JSON.stringify(response.value,null,2);
  }
  return response;
}
function draftFromCatalog(targets){
  const result=compileStoryboard({version:1,id:'catalog-authored-tour',title:'A tour from approved targets',locale:'en',
    scenes:targets.slice(0,3).map((target,index)=>({id:'scene'+index,title:target.label,target:target.id,
      description:'Focus on '+target.label+'. The application remains interactive.',durationMs:3500,transitionMs:900,maxScale:2,cursor:true}))});
  if(!result.ok)throw new Error('Unable to draft from this catalog.');
  return result.value;
}
function invalidateReview(){
  brief.invalidate();
  director.pause();validatedText=null;reviewedCanonical=null;loadedCanonical=null;review.checked=false;
  $('preview').textContent='';$('plan-panel').open=false;
}
function writeScript(value,fromStoryboard=false){
  invalidateReview();editor.value=JSON.stringify(value,null,2);
  if(!fromStoryboard){storyboard?.invalidate();storyboard?.importCurrent();}
}
on(editor,'input',()=>{invalidateReview();storyboard?.invalidate();message('Script changed. Validate and review the new version before loading.');});
on($('discover'),'click',()=>run(async()=>{
  const response=await discover();
  if(!response.ok||disposed)return;
  $('brief-inspect').open=true;
  $('brief-copy-status').textContent=approvedTargets.length+' approved targets. Check the context before sharing.';
}));
on($('draft'),'click',()=>run(async()=>{
  const previous=editor.value;
  const r=await discover();
  if(!r.ok||!r.value.targets.length||disposed)return;
  if(storyboard.pending||previous!==editor.value){message('Finish the current edits before starting a new storyboard.');return;}
  writeScript(draftFromCatalog(r.value.targets));
  $('storyboard-panel').open=true;
  message('Local storyboard created from approved metadata. Validate it, then review.');
}));
on($('validate'),'click',()=>run(async()=>{
  if(storyboard.pending){message('Apply or discard scene edits before validation.');return;}
  const text=editor.value,script=parsed();if(!script)return;
  const valid=await send('validate',{script});if(!valid.ok)return;const preview=await send('preview',{script});if(!preview.ok)return;
  if(editor.value!==text||storyboard.pending){message('The script changed during validation. Validate again.');return;}
  validatedText=text;reviewedCanonical=JSON.stringify(script);review.checked=false;$('preview').textContent=JSON.stringify(preview.value,null,2);$('plan-panel').open=true;message('Valid static plan. Live targets and host permissions are checked separately.');
}));
on($('load-script'),'click',()=>run(async()=>{
  const script=parsed();if(!script)return;const response=await send('load',{script});if(response.ok){loadedCanonical=JSON.stringify(script);message('Reviewed script loaded and paused. Playback is a separate command.');}
}));
on($('agent-play'),'click',()=>run(async()=>{const r=await send('play');if(r.ok){const denied=director.inspect().waitingFor?.error;message(denied?denied+': The host denied this operation.':'Playback requested. No application-action permission was granted.');}}));
on($('agent-stop'),'click',()=>run(async()=>{const r=await send('stop');if(r.ok)message('Agent stopped. The host application is unchanged.');}));
on($('new-agent'),'click',()=>{director.stop();renew();message('New bounded agent session. Validate and review again.');});
on($('real-action'),'click',()=>{$('action-count').textContent=(++clicks)+' clicks';});
on($('remove-target'),'click',()=>{reportNode.remove();registry.invalidate();message('Report target removed. The agent must not guess a replacement.');});
on($('restore-target'),'click',()=>{reportParent.prepend(reportNode);registry.invalidate();message('The host explicitly restored the target. Review/load or resume again.');});
on($('denied-action'),'click',()=>{
  if(storyboard.pending){message('Apply or discard scene edits before changing the Tour.');return;}
  writeScript({schemaVersion:'0.1.0-draft.1',id:'denied-host-action',title:'Host permissions win',locale:'en',entryScene:'one',modes:['watch'],capabilities:['action:demo.submit'],targets:{},scenes:[
    {id:'one',title:'A denied operation',summary:'A script declaration is not permission to submit.',durationMs:1500,cues:[{id:'submit',kind:'action',at:0,actionRef:'demo.submit',args:{},timeoutMs:1000}]}]});
  message('Validate and review this script. Playback must stop at the denied action.');
});

// A brief is an untrusted proposal. Only "Use this Tour" writes to the
// canonical editor. The bridge still requires its own validation and approval.
function mountBrief(){
  const goal=$('brief-goal'),reply=$('brief-reply'),context=$('brief-context');
  const copy=$('copy-context'),copyStatus=$('brief-copy-status'),status=$('brief-status');
  const replace=$('brief-replace'),apply=$('brief-apply'),list=$('brief-scenes');
  let candidate=null,epoch=0,contextGoal=null;

  function invalidate(){
    candidate=null;
    epoch++;
    copyStatus.textContent=status.textContent='';
    status.removeAttribute('data-error');
    reply.removeAttribute('aria-invalid');
    replace.checked=false;
    $('brief-result').hidden=true;
    list.replaceChildren();
    $('brief-example').disabled=Boolean(reply.value.trim());
  }
  function updateContext(){
    invalidate();
    try{
      context.value=briefContext(goal.value,approvedTargets);
      contextGoal=goal.value;
      $('brief-goal-error').textContent='';
      goal.removeAttribute('aria-invalid');
      copy.disabled=false;
    }catch(error){
      context.value='';
      $('brief-goal-error').textContent=error.message;
      goal.setAttribute('aria-invalid','true');
      copy.disabled=true;
    }
  }
  function fail(text,invalidReply=false){
    invalidate();
    status.textContent=text;
    status.setAttribute('data-error','');
    if(invalidReply)reply.setAttribute('aria-invalid','true');
    reply.focus();
  }
  function showScene(scene){
    const row=document.createElement('li'),title=document.createElement('strong');
    const line=document.createElement('p'),direction=document.createElement('small');
    const camera=scene.cues.find(cue=>cue.kind==='camera');
    const cursor=scene.cues.find(cue=>cue.kind==='cursor');
    const click=scene.cues.some(cue=>cue.kind==='cursor'&&cue.gesture==='click');
    title.textContent=scene.title+' · '+scene.durationMs/1000+'s';
    line.textContent=scene.narration.transcript;
    direction.textContent=scene.id+' · Camera → '+camera.target+(click?' · Click ring → ':' · Point → ')+cursor.target;
    row.append(title,line,direction);
    list.append(row);
  }
  on(goal,'input',updateContext);
  on(reply,'input',invalidate);
  on(copy,'click',async()=>{
    if(goal.value!==contextGoal)updateContext();
    if(copy.disabled)return goal.focus();
    const text=briefContext(goal.value,approvedTargets),token=++epoch;
    const current=()=>!disposed&&epoch===token&&context.value===text;
    copyStatus.textContent='';
    try{
      await navigator.clipboard.writeText(text);
      if(current())copyStatus.textContent='Copied. Paste the context into your writing agent.';
    }catch{
      if(!current())return;
      $('brief-inspect').open=true;
      context.focus();
      context.select();
      copyStatus.textContent='Clipboard unavailable. Copy the selected text manually.';
    }
  });
  on($('brief-example'),'click',()=>{
    reply.value=JSON.stringify({version:1,title:'Find a report before you share it',scenes:[
      {id:'ready',target:'app.reports',line:'Start in Reports to see how many reports are ready.'},
      {id:'narrow',target:'app.filters',line:'Use the title field in Filters to name the report you want to check.'},
      {id:'check',target:'app.publish',click:true,line:'Check the report in Review before deciding whether to share it.'},
    ]},null,2);
    invalidate();
    reply.setSelectionRange(0,0);
    reply.focus();
  });
  on($('brief-review'),'click',()=>{
    updateContext();
    if(!context.value)return goal.focus();
    if(storyboard.pending)return fail('Apply or discard the current storyboard edits first.');
    const result=compileBrief(reply.value,approvedTargets);
    if(!result.ok){
      const {path,message}=result.diagnostics[0];
      return fail((path||'JSON reply')+' — '+message,true);
    }
    const {tour}=result.value;
    candidate={goal:goal.value,reply:reply.value,previous:editor.value,tour};
    const duration=tour.scenes.reduce((total,scene)=>total+scene.durationMs,0);
    $('brief-title').textContent=tour.title;
    $('brief-summary').textContent=tour.scenes.length+(tour.scenes.length===1?' scene':' scenes')+
      ' · '+duration/1000+'s · Watch with captions · No audio or app actions';
    tour.scenes.forEach(showScene);
    $('brief-replace-label').hidden=!candidate.previous;
    apply.disabled=Boolean(candidate.previous);
    $('brief-result').hidden=false;
    $('brief-title').focus();
    $('brief-title').scrollIntoView({block:'start'});
  });
  on(replace,'change',()=>{apply.disabled=!replace.checked;});
  on($('brief-cancel'),'click',()=>{invalidate();reply.focus();});
  on(apply,'click',()=>{
    if(!candidate)return;
    if(storyboard.pending||candidate.previous!==editor.value||candidate.reply!==reply.value||candidate.goal!==goal.value){
      return fail('The inputs changed. Review the scenes again.');
    }
    if(candidate.previous&&!replace.checked)return;
    if(busy)return fail('A command is still running. Review the scenes again when it finishes.');
    writeScript(candidate.tour);
    $('storyboard-panel').open=false;
    message('Tour added to the editor. Validate and review it before loading.');
    $('validate').focus();
  });
  return {invalidate,updateContext};
}
const brief=mountBrief();
cleanup.push(director.on(event=>{if(event.type==='diagnostic')message(event.detail?.diagnostic?.code+': '+event.detail?.diagnostic?.message);}));
storyboard=mountStoryboard({root:$('storyboard-root'),editor,getTargets:()=>approvedTargets,write:value=>writeScript(value,true),onDirty:()=>{invalidateReview();message('Scene edits paused playback and invalidated review. Apply or discard them before validation.');}});
renew();await discover();
on(window,'pageshow',event=>{
  if(event.persisted&&!disposed){renew();message('Restored paused. Validate and review again before agent playback.');}
});
on(window,'pagehide',event=>{
  if(disposed)return;
  brief.invalidate();
  if(event.persisted){director.pause();bridge.revoke();review.checked=false;return;}
  disposed=true;cleanup.splice(0).forEach(off=>off());storyboard.destroy();bridge.destroy();controls.destroy();director.destroy();guidance.destroy();
});
