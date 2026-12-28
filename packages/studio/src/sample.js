import {STUDIO_VERSION,CAPTION_THEME,CURSOR_THEME,requireProject} from './project.js';

/** One authored story shared by the live Earth tutorial and the Studio sample. */
function earthShots(control){
  const shot=(atMs,durationMs,target)=>Object.freeze({atMs,durationMs,target:'earth.'+target});
  // The zoom pair carries its close framing across the cut, then eases back
  // enough to reveal Zoom out before pulling out to the whole application.
  if(control==='orbit')return Object.freeze([shot(0,1600,'planet'),shot(4000,2200,'overview')]);
  if(control==='zoomIn')return Object.freeze([shot(0,1400,'globeFrame'),shot(2600,2200,'planet')]);
  if(control==='zoomOut')return Object.freeze([shot(0,1400,'globeFrame'),shot(2600,2800,'overview')]);
  if(control==='region')return Object.freeze([shot(0,1500,'detail'),shot(2600,2400,'planet')]);
  return Object.freeze([shot(0,1500,'detail'),shot(2600,1800,'planet'),shot(5000,1800,'overview')]);
}
export const EARTH_CHECKPOINTS = Object.freeze([
  {id:'earth.overview',title:'Take the planet for a spin',target:'earth.globe',control:'orbit',durationMs:7000,
    speech: ['This globe is live.', 2500, 'Drag it at any point to take over the tour.'],
    instruction:'Drag the globe to rotate it, or focus the globe and press an arrow key.'},
  {id:'earth.zoom-in',title:'Zoom in to the details',target:'earth.zoomIn',control:'zoomIn',durationMs:7000,
    speech: ['Zoom in.', 2500, 'Those bright pillars mark individual cities.'],
    instruction:'Choose Zoom in, or focus the globe and press +, to bring Earth closer.'},
  {id:'earth.zoom-out',title:'Zoom out to the whole world',target:'earth.zoomOut',control:'zoomOut',durationMs:7000,
    speech: ['Now pull back.', 2620, 'You can compare cities across the globe.'],
    instruction:'Choose Zoom out, or focus the globe and press −, to see more of the planet.'},
  {id:'earth.metric',title:'See a different world',target:'earth.metric',control:'metric',durationMs:7000,
    speech: ['Switch to Energy.', 2710, 'The pillars change color and height.'],
    instruction:'Choose Energy under Choose a story. Watch the pillars change.'},
  {id:'earth.year',title:'Move through time',target:'earth.year',control:'year',durationMs:7000,
    speech: ['Move the slider to twenty twenty-five.', 3780, 'Watch the numbers change with the year.'],
    instruction:'Move the Travel through time slider to 2020 or later.'},
  {id:'earth.region',title:'Bring a region into focus',target:'earth.region',control:'region',durationMs:7000,
    speech: ['Choose Asia Pacific.', 2820, 'The globe turns to bring the region into view.'],
    instruction:'Choose Asia Pacific under Find your region. The globe turns toward it.'},
  {id:'earth.connections',title:'Connect the dots',target:'earth.connections',control:'connections',durationMs:7000,
    speech: ['Turn on Connections.', 2830, 'Each arc links two cities across the map.'],
    instruction:'Turn on Connections to draw the network across the globe.'},
  {id:'earth.lighting',title:'Discover the world after dark',target:'earth.lighting',control:'night',durationMs:7000,
    speech: ['Switch to Night view.', 2620, 'The lights come on, and the controls are yours.'],
    instruction:'Turn on Night view to change the lighting and reveal the city lights.'},
].map(({speech, ...step}) => {
  // The second phrase begins at the measured speech onset in the prepared take.
  const [first, split, second] = speech;
  const captions = Object.freeze([
    Object.freeze({startMs: 0, endMs: split, text: first}),
    Object.freeze({startMs: split, endMs: step.durationMs, text: second}),
  ]);
  return Object.freeze({...step, text: first + ' ' + second, captions, shots: earthShots(step.control)});
}));

/** The default project is caption-first. A narrated cut references only the eight Earth takes. */
export function createEarthSample({narrated = false} = {}){
  if (typeof narrated !== 'boolean') throw new TypeError('Choose whether to include Earth narration.');
  const scenes=EARTH_CHECKPOINTS.map(({id,title,durationMs})=>({id,title,durationMs}));
  const common=(s,kind)=>({id:kind+'.'+s.id,sceneId:s.id,startMs:0,durationMs:s.durationMs});
  const cameraPoint=target=>({target,zoom:1,x:0,y:0,easing:'gentle'});
  const point=target=>({target,x:0,y:0,curve:0,easing:'gentle'});
  const resultArrival=step=>2600+(step.shots.find(shot=>shot.atMs===2600)?.durationMs??600);
  // Every scene inherits the preceding final framing. Hold keys preserve the
  // intended pause between a control close-up and its result, without hard cuts.
  const cameraKeys=(step,index)=>{
    let target=index?EARTH_CHECKPOINTS[index-1].shots.at(-1).target:'earth.overview';
    const keys=[{id:'camera.from.'+step.id,atMs:0,...cameraPoint(target)}];
    for(const [i,shot] of step.shots.entries()){
      if(shot.atMs>keys.at(-1).atMs)keys.push({id:'camera.hold.'+step.id+'.'+i,atMs:shot.atMs,...cameraPoint(target)});
      target=shot.target;keys.push({id:'camera.to.'+step.id+'.'+i,atMs:shot.atMs+shot.durationMs,...cameraPoint(target)});
    }
    return keys;
  };
  const assets = narrated ? scenes.map(scene => ({
    id: 'audio.' + scene.id, name: 'Earth · ' + scene.title + ' (synthetic voice)',
    mime: 'audio/mpeg', durationMs: scene.durationMs, source: 'sample', sample: 'voice.' + scene.id,
  })) : [];
  const captions = scenes.flatMap((scene, index) => {
    const step = EARTH_CHECKPOINTS[index];
    if (!narrated) return [{...common(scene, 'cc'), text: step.text}];
    return step.captions.map(({startMs, endMs, text}, i) => ({
      id: 'cc.' + scene.id + '.' + i, sceneId: scene.id, startMs, durationMs: endMs - startMs, text,
    }));
  });
  return requireProject({studioVersion:STUDIO_VERSION,id:'earth-studio',title:'Earth · a world you can change',canvas:{width:960,height:540},scenes,
    captionTheme:{...CAPTION_THEME,background:'#071b29',color:'#f0fafb',size:24,y:88,width:84},
    cursorTheme:{...CURSOR_THEME,color:'#8df2dd',stroke:'#071b29'},captionTrack:'cc.en',assets,
    tracks:[
      {id:'camera',kind:'camera',name:'Camera',enabled:true,locked:false,clips:scenes.map((s,i)=>({...common(s,'camera'),offsetMs:0,keys:cameraKeys(EARTH_CHECKPOINTS[i],i)}))},
      {id:'cursor',kind:'cursor',name:'Cursor',enabled:true,locked:false,clips:scenes.map((s,i)=>({...common(s,'cursor'),offsetMs:0,keys:[
        {id:'cursor.from.'+s.id,atMs:0,...point(i?'earth.planet':'earth.globe')},
        {id:'cursor.to.'+s.id,atMs:700,...point(EARTH_CHECKPOINTS[i].target),curve:i?20:0},
        {id:'cursor.hold.'+s.id,atMs:2600,...point(EARTH_CHECKPOINTS[i].target)},
        {id:'cursor.result.'+s.id,atMs:resultArrival(EARTH_CHECKPOINTS[i]),...point('earth.planet'),curve:-20},
      ],gestures:[{id:'click.'+s.id,atMs:1800,kind:'click'}]}))},
      {id:'voice',kind:'voice',name:'Voiceover',enabled:true,locked:false,clips:scenes.map((s,i)=>({...common(s,'voice'),assetId:assets[i]?.id ?? null,script:EARTH_CHECKPOINTS[i].text,sourceInMs:0,gain:1,fadeInMs:0,fadeOutMs:0}))},
      {id:'cc.en',kind:'captions',name:'CC · English',language:'en',enabled:true,locked:false,clips:captions},
    ]});
}

export function createSample(){
  const scenes=[{id:'overview',title:'The living workspace',durationMs:6980},{id:'signal',title:'Find the important detail',durationMs:8208},{id:'story',title:'Follow the route',durationMs:7409}];
  const text=['This looks like a product video. But every pixel you see belongs to a real, working interface.','Instead of pointing at everything, bring the important detail into focus. Your layout stays exactly where it was.','Now follow the route. The camera, captions, and simulated cursor all move together on one timeline.'];
  const targets=['orbit.overview','orbit.metrics','orbit.map'];
  // Each scene starts at the previous scene's landing point, including its camera framing.
  const fromTarget=i=>i?targets[i-1]:'orbit.overview';
  const common=(s,id)=>({id:id+'.'+s.id,sceneId:s.id,startMs:0,durationMs:s.durationMs});
  return requireProject({studioVersion:STUDIO_VERSION,id:'orbit-studio',title:'A living product story',canvas:{width:960,height:540},scenes,
    captionTheme:{...CAPTION_THEME},cursorTheme:{...CURSOR_THEME},captionTrack:'cc.en',
    assets:scenes.map(s=>({id:'audio.'+s.id,name:'Orbit · '+s.title+' (prepared synthetic voice)',mime:'audio/mpeg',durationMs:s.durationMs+150,source:'sample',sample:'voice.'+s.id})),
    tracks:[
      {id:'camera',kind:'camera',name:'Camera',enabled:true,locked:false,clips:scenes.map((s,i)=>({...common(s,'camera'),offsetMs:0,keys:[{id:'camera.from.'+s.id,atMs:0,target:fromTarget(i),zoom:1,x:0,y:0,easing:'gentle'},{id:'camera.to.'+s.id,atMs:i?1600:1000,target:targets[i],zoom:1,x:0,y:0,easing:'gentle'}]}))},
      {id:'cursor',kind:'cursor',name:'Cursor',enabled:true,locked:false,clips:scenes.map((s,i)=>({...common(s,'cursor'),offsetMs:0,keys:[{id:'cursor.from.'+s.id,atMs:0,target:fromTarget(i),x:i?0:-220,y:i?0:90,curve:0,easing:'gentle'},{id:'cursor.to.'+s.id,atMs:2500,target:targets[i],x:0,y:0,curve:55,easing:'gentle'}],gestures:[{id:'click.'+s.id,atMs:3300,kind:'click'}]}))},
      {id:'voice',kind:'voice',name:'Voiceover',enabled:true,locked:false,clips:scenes.map((s,i)=>({...common(s,'voice'),assetId:'audio.'+s.id,script:text[i],sourceInMs:0,gain:1,fadeInMs:60,fadeOutMs:100}))},
      {id:'cc.en',kind:'captions',name:'CC · English',language:'en',enabled:true,locked:false,clips:scenes.flatMap((s,i)=>{const parts=text[i].match(/[^.!?]+[.!?]?/gu).map(t=>t.trim()),boundary=Math.round(s.durationMs/parts.length);return parts.map((t,j)=>({id:'cc.'+s.id+'.'+j,sceneId:s.id,startMs:j*boundary,durationMs:j===parts.length-1?s.durationMs-j*boundary:boundary,text:t}));})},
    ]});
}
