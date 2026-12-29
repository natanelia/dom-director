/** Presentation helpers only; timing, camera and effects belong to the SDK. */
export function timecode(ms, precise=false) {
  const n=Math.max(0,Math.floor(ms));
  return String(Math.floor(n/60000)).padStart(2,'0')+':'+String(Math.floor(n/1000)%60).padStart(2,'0')+(precise?'.'+String(n%1000).padStart(3,'0'):'');
}
export function timeline(script) {
  let start=0;
  const scenes=script.scenes.map(scene=>{const value={...scene,startMs:start};start+=scene.durationMs;return value;});
  return {scenes,total:start,position(state){return (scenes.find(s=>s.id===state.sceneId)?.startMs||0)+(state.timeMs||0);},
    locate(ms){const value=Math.max(0,Math.min(start,ms));const scene=[...scenes].reverse().find(s=>s.startMs<=value)||scenes[0];return {sceneId:scene.id,timeMs:Math.min(scene.durationMs,value-scene.startMs)};}};
}
export function withEasing(script,value) {
  if(!['gentle','direct','overview','instant'].includes(value))throw new Error('Unknown camera easing.');
  return {...script,defaults:{...script.defaults,easing:value}};
}

/** Declaring a take grants no fetch. Only the host can opt into resolving it. */
export function createEarthTour(steps){
const targets=Object.fromEntries(['overview','globe','globeFrame','planet','detail','zoomIn','zoomOut','metric','year','region','connections','lighting'].map(key=>[key,{ref:'earth.'+key}]));
return {
  schemaVersion:'0.1.0-draft.1',id:'earth-statistics',title:'Earth · a world you can change',locale:'en',
  entryScene:steps[0].id,modes:['watch','try','guide'],
  capabilities:steps.flatMap(step=>['action:'+step.id,'condition:'+step.id]).concat('fixture:reset'),
  defaults:{easing:'gentle',motion:'respect-user',captions:'on'},targets,
  assets:Object.fromEntries(steps.map(({id})=>['voice.'+id,{
    kind:'audio',uri:'./assets/voice.'+id+'.mp3',locale:'en',
  }])),
  scenes:steps.map((step,index)=>({
    id:step.id,title:step.title,summary:step.text,durationMs:step.durationMs,
    narration:{
      transcript:step.text,audioAsset:'voice.'+step.id,
      cues:step.captions.map((cue,i)=>({id:'speech.'+step.id+'.'+i,...cue})),
    },
    cues:[
      ...step.shots.map((shot,shotIndex)=>({id:'camera.'+step.id+(shotIndex?'.'+shotIndex:''),kind:'camera',at:shot.atMs,durationMs:shot.durationMs,target:shot.target.split('.')[1],minScale:0.1,maxScale:2.2,paddingPx:shot.target==='earth.overview'?0:24})),
      {id:'cursor.travel.'+step.id,kind:'cursor',at:0,durationMs:700,target:step.target.split('.')[1],gesture:'point'},
      {id:'focus.'+step.id,kind:'highlight',at:700,durationMs:1900,target:step.target.split('.')[1],style:'outline'},
      {id:'cursor.'+step.id,kind:'cursor',at:700,durationMs:1900,target:step.target.split('.')[1],gesture:'point'},
      {id:'demo.'+step.id,kind:'action',at:1800,actionRef:step.id,args:{},timeoutMs:5000},
      {id:'try.'+step.id,kind:'gate',at:1800,conditionRef:step.id,timeoutMs:60000,onTimeout:'pause',instruction:step.instruction},
      {id:'cursor.result.'+step.id,kind:'cursor',at:2600,durationMs:step.durationMs-2600,target:'planet',gesture:'point'},
    ],...(index<steps.length-1?{next:steps[index+1].id}:{}),
  })),
};

}

/** Keep decorative copy out of close-ups. Seek, pause and rate all sample the same time. */
export function earthLabelOpacity(steps, index, timeMs) {
  const visible = shot => shot?.target === 'earth.planet' ? 0 : 1;
  let opacity = visible(steps[index - 1]?.shots.at(-1));
  for (const shot of steps[index].shots) {
    if (shot.atMs > timeMs) break;
    const next = visible(shot);
    const progress = Math.min(1, (timeMs - shot.atMs) / shot.durationMs);
    // Fade before the camera crops labels and bring them back as it settles.
    const fade = next < opacity ? Math.min(1, progress * 2.5) : Math.max(0, (progress - .6) * 2.5);
    opacity += (next - opacity) * fade;
  }
  return opacity;
}

// Keep the camera inside a full-bleed scene. Reduce both zoom and travel
// together on narrow or short stages, including landscape phones.
export function bayCamera({x, y, scale}, {width, height}) {
  const room = Math.min((width - 400) / 560, (height - 410) / 130);
  const strength = .4 + .6 * Math.max(0, Math.min(1, room));
  const extra = (scale - 1) * strength;
  const pan = (offset, size) => Math.max(-size * extra, Math.min(0, offset * strength));
  return {x:pan(x, width), y:pan(y, height), scale:1 + extra};
}

function watchCamera({id, target, camera, captions}) {
  const {startMs, focusMs, releaseMs, zoom} = camera;
  return [
    {id:'close.' + id, kind:'camera', at:startMs, durationMs:focusMs - startMs,
      target, paddingPx:0, maxScale:zoom, easing:'overview'},
    {id:'reveal.' + id, kind:'camera', at:releaseMs, durationMs:captions[1].startMs - releaseMs,
      reset:true, easing:'overview'},
  ];
}

/** A Watch film is random-access. Practice adds real, host-owned conditions.
 * Both modes retain a declaration for entering the isolated Try fixture. */
export function createBayTour(kind, steps, catalog, practice = false) {
  const title = kind === 'sky' ? 'Skyline flight' : 'Bay Run';
  return {
    schemaVersion: '0.1.0-draft.1', id: 'marina-' + kind + (practice ? '-practice' : '-film'),
    title: 'Marina Bay · ' + title, locale: 'en', entryScene: steps[0].id,
    modes: ['watch','try','guide'],
    capabilities: ['fixture:reset', ...(practice ? steps.map(step => 'condition:' + step.id) : [])],
    defaults: {easing: 'gentle', motion: 'respect-user', captions: 'on'},
    targets: Object.fromEntries(catalog.map(({id}) => [id, {ref:id}])),
    assets: Object.fromEntries(steps.map(({id}) => ['voice.' + id, {
      kind: 'audio', uri: './assets/voice.' + id + '.mp3', locale: 'en',
    }])),
    scenes: steps.map((step, index) => ({
      id: step.id, title: step.title, summary: step.text, durationMs: step.durationMs,
      narration: {
        transcript: step.text, audioAsset: 'voice.' + step.id,
        cues: step.captions.map((cue, i) => ({id:'speech.' + step.id + '.' + i, ...cue})),
      },
      cues: [
        // Keep the whole interface available during hands-on lessons.
        ...(practice ? [] : watchCamera(step)),
        {id: 'cursor.' + step.id, kind: 'cursor', at:step.camera.startMs,
          durationMs:step.camera.focusMs - step.camera.startMs, target:step.target, gesture:'point'},
        {id: 'focus.' + step.id, kind: 'highlight', at:step.camera.focusMs,
          durationMs:2600 - step.camera.focusMs, target:step.target, style:'outline'},
        ...(practice ? [{
          id: 'try.' + step.id, kind: 'gate', at: 1800, conditionRef: step.id,
          timeoutMs: 180000, onTimeout: 'pause', instruction: step.instruction,
        }] : []),
      ],
      ...(index < steps.length - 1 ? {next: steps[index + 1].id} : {}),
    })),
  };
}
