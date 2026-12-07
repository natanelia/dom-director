import {IDENTITY,fit,interpolate,interpolateAround,project,clamp} from './geometry.js';
import {requireValue} from './errors.js';
// Non-overlapping camera cues are an explicit compiler invariant. A completed
// shot establishes an absolute pose, so shots before it cannot affect this sample.
const FOCAL_POINT_EPSILON = 0.01;
function hasStationaryFocalPoint(from,to,focus){
  const startX=from.x+focus.x*from.scale,startY=from.y+focus.y*from.scale;
  const endX=to.x+focus.x*to.scale,endY=to.y+focus.y*to.scale;
  return Math.hypot(endX-startX,endY-startY)<=FOCAL_POINT_EPSILON;
}
function lastCompletedCamera(scene,time){
  let index=-1;
  for(let i=0;i<scene.cues.length;i++){
    const cue=scene.cues[i];if(cue.atMs>time)break;
    if(cue.kind==='camera'&&cue.endMs<=time)index=i;
  }
  return index;
}
export function neededTargets(scene,time){
  const ids=[],base=lastCompletedCamera(scene,time);
  for(let i=0;i<scene.cues.length;i++){
    const cue=scene.cues[i];if(cue.atMs>time)break;
    if(cue.kind==='camera'?i<base:time>=cue.endMs)continue;
    for(const field of ['target','fromTarget'])if(cue[field])ids.push(cue[field]);
  }
  return ids;
}
/** Pure, exact-time visual reconstruction. Cursor gestures never dispatch input. */
export function sampleVisual(scene,time,bounds,safe,{initial=IDENTITY,reduced=false,defaults={}}={}){
  requireValue(Number.isFinite(time)&&time>=0,'INVALID_TIME','Visual sample time must be finite and nonnegative.');
  let camera=initial;const overlays=[],base=lastCompletedCamera(scene,time);
  for(let i=0;i<scene.cues.length;i++){
    const cue=scene.cues[i];if(cue.atMs>time)break;
    const target=cue.target?bounds[cue.target]:null;
    if(cue.kind==='camera'){
      if(i<base)continue;
      if(cue.target)requireValue(target,'TARGET_MISSING','Camera target geometry is unavailable.');
      const result=cue.reset||target?.space==='client'?{pose:IDENTITY,clipped:false}:fit(target.rect,safe,{paddingPx:cue.paddingPx??(cue.fit==='context'?48:24),minScale:cue.minScale??.5,maxScale:cue.maxScale??defaults.maxScale??3});
      requireValue(!result.clipped,'FRAMING_CLIPPED','Camera bounds prevent the target from fitting.');
      const progress=clamp((time-cue.atMs)/cue.durationMs,0,1),preset=cue.easing||defaults.easing||'gentle';
      if(cue.endMs<=time)camera=result.pose;
      else if(!cue.reset&&target?.space==='scene'){
        const focus={x:target.rect.x+target.rect.width/2,y:target.rect.y+target.rect.height/2};
        camera=hasStationaryFocalPoint(camera,result.pose,focus)?
          interpolateAround(camera,result.pose,focus,progress,preset):
          interpolate(camera,result.pose,progress,preset);
      }else camera=interpolate(camera,result.pose,progress,preset);
    }else if(['annotation','highlight','cursor'].includes(cue.kind)&&time<cue.endMs){requireValue(target,'TARGET_MISSING','Visual target geometry is unavailable.');overlays.push(cue);}
  }
  if(reduced)camera=IDENTITY;
  const caption=(scene.narration?.cues||[]).filter(c=>c.startMs<=time&&time<c.endMs).map(c=>c.text).join('\n');
  return {camera,overlays:reduced?overlays.filter(c=>c.kind!=='cursor'):overlays,caption};
}
export const clientBounds=(bound,camera,origin)=>bound.space==='client'?bound.rect:project(bound.rect,camera,origin);
