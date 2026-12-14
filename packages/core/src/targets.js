import {requireValue} from './errors.js';
import {rect} from './geometry.js';
const ID=/^[A-Za-z][A-Za-z0-9._-]{0,79}$/u;
/** Host resolvers are trusted code, never supplied in portable scripts. */
export function createTargetRegistry(entries={}, {privateTargets=[]}={}){
  const targets=new Map(),listeners=new Set(),grants=new Set(privateTargets);let revision=0;
  const invalidate=()=>{revision++;for(const listener of [...listeners]){try{listener(revision);}catch{/* Observer isolation. */}}};
  function register(id,definition){
    requireValue(typeof id==='string'&&ID.test(id)&&!targets.has(id),'TARGET_REGISTRATION','Target IDs must be valid and unique.');
    const value=typeof definition==='function'?{resolve:definition,label:id}:definition;
    requireValue(value&&typeof value.label==='string'&&value.label.length>0&&value.label.length<=200&&
      (value.resolve==null||typeof value.resolve==='function')&&
      (value.bounds==null||typeof value.bounds==='function')&&
      (typeof value.resolve==='function'||typeof value.bounds==='function')&&
      ['public','private','secret'].includes(value.sensitivity||'public'),'TARGET_REGISTRATION','A target needs a label, sensitivity and a host resolver.');
    targets.set(id,Object.freeze({...value,sensitivity:value.sensitivity||'public'}));invalidate();
    let active=true;return()=>{if(active){active=false;targets.delete(id);invalidate();}};
  }
  for(const [id,definition]of Object.entries(entries))register(id,definition);
  return {register,invalidate,get revision(){return revision;},has:id=>targets.has(id),
    descriptor(id){const value=targets.get(id);requireValue(value,'TARGET_UNREGISTERED','Target is not registered.');return value;},
    resolve(id){
      const definition=this.descriptor(id);
      requireValue(definition.sensitivity==='public'||definition.sensitivity==='private'&&grants.has(id),'TARGET_DENIED','Target is outside the host visibility grant.');
      const value=definition.resolve?.();
      requireValue(!value||value.nodeType===1,'TARGET_AMBIGUOUS','Resolver must return exactly one element or null.');
      if(definition.bounds){const bound=definition.bounds();requireValue(bound&&['scene','client'].includes(bound.space),'TARGET_SPACE','Virtual bounds must declare their coordinate space.');requireValue(bound.visible!==false,'TARGET_HIDDEN','Target is not visible.');return {virtual:true,space:bound.space,rect:rect(bound),element:value,approximate:!!bound.approximate};}
      requireValue(value?.isConnected,'TARGET_MISSING','Target is not currently available.');
      const win=value.ownerDocument.defaultView,css=win.getComputedStyle(value);
      requireValue(css.visibility!=='hidden'&&css.visibility!=='collapse'&&value.getClientRects().length>0,'TARGET_HIDDEN','Target is not visible.');
      return {element:value};
    },
    catalog(){return [...targets].filter(([,d])=>d.sensitivity==='public').map(([id,d])=>({id,label:d.label,kind:d.bounds?'virtual':'dom'}));},
    subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);}
  };
}
// DOMRect inversion has subpixel round-trip noise (observed in Firefox as well
// as Chromium). A measurement invalidation is not itself evidence of movement.
// Keep accepted numeric geometry inside a 0.05 client-pixel deadband. Compare
// against the last accepted position so small genuine movements accumulate.
const PIXEL_NOISE=0.05;
const close=(a,b,keys,tolerance=PIXEL_NOISE)=>keys.every(key=>Math.abs(a[key]-b[key])<=tolerance);
function sameGeometry(a,b,ids,scale){
  return a&&close(a.origin,b.origin,['x','y'])&&close(a.box,b.box,['x','y','width','height'])&&
    ids.every(id=>!Object.hasOwn(a.bounds,id)||
      a.bounds[id].space===b.bounds[id].space&&close(a.bounds[id].rect,b.bounds[id].rect,['x','y','width','height'],
        b.bounds[id].space==='scene'?PIXEL_NOISE/Math.min(a.scale,scale):PIXEL_NOISE));
}
function numericGeometry(measurement,ids,scale){
  // Never retain obsolete DOM elements in the accepted comparison snapshot.
  return {origin:{...measurement.origin},box:{...measurement.box},scale,
    bounds:Object.fromEntries(ids.map(id=>[id,{space:measurement.bounds[id].space,rect:{...measurement.bounds[id].rect}}]))};
}
export function createGeometryCache(surface,registry){
  let key='',snapshot=null,accepted=null,reads=0,elements=[],generation=0;
  let invalidation=0,measuredInvalidation=-1;
  const invalidate=()=>{invalidation++;};
  const win=surface.scene.ownerDocument.defaultView,resize=new win.ResizeObserver(invalidate);
  const off=[surface.subscribe(invalidate),registry.subscribe(invalidate)];
  return {get reads(){return reads;},invalidate,
    measure(ids){
      const ordered=[...new Set(ids)].sort(),next=ordered.join('\0'),dynamic=ordered.some(id=>registry.descriptor(id).dynamic===true);
      if(measuredInvalidation===invalidation&&!dynamic&&key===next&&snapshot&&elements.every(el=>el.isConnected))return snapshot;
      // Host callbacks can invalidate while measuring; only acknowledge the
      // invalidation observed at the start of this successful measurement.
      const measuringInvalidation=invalidation;
      const resolved=ordered.map(id=>registry.resolve(id)),dom=resolved.filter(t=>!t.virtual),base=surface.snapshot(dom.map(t=>t.element));reads+=dom.length;
      const nextElements=dom.map(t=>t.element);
      if(nextElements.length!==elements.length||nextElements.some((el,i)=>el!==elements[i])){
        resize.disconnect();nextElements.forEach(el=>resize.observe(el));elements=nextElements;
      }
      const bounds=Object.create(null);let index=0;
      ordered.forEach((id,i)=>{bounds[id]=resolved[i].virtual?{...resolved[i],revision:surface.revision}:base.bounds[index++];});
      const measured={...base,bounds,registryRevision:registry.revision},scale=surface.pose.scale;
      if(!sameGeometry(accepted,measured,ordered,scale)){accepted=numericGeometry(measured,ordered,scale);generation++;}
      else if(key!==next){
        // Authored cue boundaries can add or retire dependencies without any
        // geometric movement. Keep shared accepted coordinates (and their
        // deadband) while dropping retired bounds and accepting new ones.
        // Only actual movement should trigger the renderer's camera correction.
        accepted.bounds=Object.fromEntries(ordered.map(id=>[id,Object.hasOwn(accepted.bounds,id)
          ?accepted.bounds[id]:{space:bounds[id].space,rect:{...bounds[id].rect}}]));
      }
      // Keep fresh element identity/revisions, but do not feed measurement noise
      // back into the camera sampler on a logically unchanged measurement.
      for(const id of ordered)bounds[id]={...bounds[id],rect:{...accepted.bounds[id].rect}};
      snapshot={...measured,origin:{...accepted.origin},box:{...accepted.box},geometryRevision:generation};
      key=next;measuredInvalidation=measuringInvalidation;return snapshot;
    },destroy(){off.forEach(fn=>fn());resize.disconnect();elements=[];snapshot=null;accepted=null;key='';}
  };
}
