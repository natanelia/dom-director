// Browser-only probe. Run by bay_browser_test.py against the staged modules.
// A real GL context is instrumented at its resource boundary. No test hooks
// are present in the production renderer.
async () => {
  const cv = document.createElement('canvas');
  cv.width = 320;
  cv.height = 180;

  const {createGPU}=await import('./bay/gpu.mjs'), {buildWorld}=await import('./bay/world.mjs');
  const {skyCamera,skyView,boatCamera}=await import('./bay/simulation.mjs');
  const {boatWake,raceFaces}=await import('./bay/entities.mjs');
  const {sampleShot}=await import('./bay/shots.mjs');
  const context = cv.getContext('webgl2',{alpha:false,antialias:true,preserveDrawingBuffer:true});
  if (!context) return {available: false};
  const assert=(cond,msg)=>{if(!cond)throw Error(msg)};
  const check=stage=>{const error=context.getError();assert(!error,stage+' error '+error);};
  function instrument(fault='',hit=1) {
    const active = new Map(), counts={}, binds=[], shadowScales=[];
    let current,primary;
    const gl = new Proxy(context,{get(target,name){
      const value=target[name];
      if(typeof value!=='function')return value;
      return (...args)=>{
        counts[name]=(counts[name]||0)+1;
        if(fault===name&&hit===counts[name]) {
          if(name==='checkFramebufferStatus') return target.FRAMEBUFFER_INCOMPLETE_ATTACHMENT;
          if(name==='getError') return target.OUT_OF_MEMORY;
          return null;
        }
        const result=value.apply(target,args);
        if(name.startsWith('create')&&result)active.set(result,name.slice(6));
        if(name.startsWith('delete')&&args[0])active.delete(args[0]);
        if(name==='createFramebuffer'&&!primary)primary=result;
        if(name==='bindFramebuffer')current=args[1];
        if(name==='drawElements'){
          assert(args[0]===target.TRIANGLES && args[1]%3===0,'Bad indexed mesh');
          if(current===primary)binds.push(args[1]);
        }
        if(name==='texStorage2D')shadowScales.push([args[3],args[4]]);
        if(!fault && name==='texImage2D' && args[2]===target.R8) {
          counts.quay=(counts.quay||0)+1;
          assert(args[8] instanceof Uint8Array && args[8].length===args[3]*args[4], 'Invalid light field');
          assert(args[8].some(x=>x>185), 'Missing waterfront lighting');
        }
        if(!fault && name==='texImage2D' && args[2]===target.RG8) {
          counts.relief=(counts.relief||0)+1;
          assert(args[3]===768 && args[4]===768, 'Unexpected city relief extent');
        }
        if(!fault && name==='texImage2D' && args[8] instanceof Uint8Array && args[2]===target.RGBA8) {
          counts.surface=(counts.surface||0)+1;
          assert(args[3]===256 && args[4]===256, 'Unexpected material map size');
        }
        if(name==='readPixels')throw Error('Renderer unexpectedly read back pixels');
        return result;
      };
    }});
    return {active,counts,gl,binds,shadowScales};
  }
  let faults=0;
  for(const [fault,hit] of [
    ['createProgram',2],['createShader',4],['createVertexArray',2],['createTexture',1],
    ['createBuffer',2],['createBuffer',4],
    ['createTexture',2],['createTexture',3],['getError',1],['checkFramebufferStatus',1],
    ['createRenderbuffer',1],['createProgram',4],['createTexture',4],['createTexture',5],
    ['checkFramebufferStatus',2],['createProgram',5],
  ]) {
    const {gl,active,counts}=instrument(fault,hit);
    let failed=false;
    try{ createGPU(cv,gl,{faces:[]}); }catch {failed=true;}
    assert(failed && counts[fault]===hit,fault+' #'+hit+' was not reached');
    assert(active.size===0,fault+' leak '+[...active.values()]);
    check('injected '+fault);faults++;
  }
  const {gl,active,counts,binds,shadowScales}=instrument();
  const renderer=createGPU(cv,gl,buildWorld());check('init');
  const start=active.size;
  const render=hour=>{renderer.draw({...skyCamera(skyView()),hour,time:7,moving:[]});check('render '+hour);};
  render(18.6);const initial=cv.toDataURL();
  render(17.3);render(19.7);render(21);
  assert(binds.length===1,'sunset drawing repeated '+binds.length+' shadow passes');
  render(13);render(13);render(7);
  assert(binds.length===3,'daylight cache did not change '+binds.length);
  cv.width=129;cv.height=257;render(7);
  cv.width=320;cv.height=180;render(18.6);
  const deterministic=initial===cv.toDataURL();
  assert(deterministic,'same-time draw changed after seek and resize');
  const run=sampleShot('run','bay.run.boost',3000,7000);
  const shot={...boatCamera(run),moving:raceFaces(run),hour:run.hour,time:run.time};
  renderer.draw({...shot,wake:boatWake(run)});check('boost');
  const wake=cv.toDataURL();
  renderer.draw(shot);check('no wake');
  assert(cv.toDataURL()!==wake,'missing wake or stale boat uniforms');
  renderer.draw({...shot,wake:boatWake(run)});check('boost replay');
  assert(cv.toDataURL()===wake,'foam must depend on the shot alone');
  // No sky, moving meshes or wake in this crop. A time change must move
  // the reflected waterfront and a seek back must recover the same water.
  function surface(time) {
    renderer.draw({eye:[85,3.6,200],center:[295,7,110],fov:62,hour:run.hour,time,moving:[]});
    const bytes=new Uint8Array(160*40*4);
    context.readPixels(80,10,160,40,context.RGBA,context.UNSIGNED_BYTE,bytes);
    check('water');
    return bytes;
  }
  const first=surface(4), later=surface(5.7), restoredWater=surface(4);
  assert(first.every((v,i)=>v===restoredWater[i]),'wave replay changed after seeking');
  assert(first.some((v,i)=>Math.abs(v-later[i])>12),'water has no visible variation');
  assert(active.size===start,'resized frame leaked resources');
  assert(counts.quay===1,'Light field must survive time changes and resizes');
  assert(counts.surface===1 && counts.relief===1 && counts.generateMipmap===2,
    'Material and relief mipmaps must be built once per context');
  assert(binds.length===4,'camera resize invalidated shadows');
  renderer.destroy();renderer.destroy();check('teardown');
  assert(active.size===0,'normal cleanup leak '+[...active.values()]);
  const {createGraphics} = await import('./bay/graphics.mjs');
  const holder = document.createElement('div');
  Object.assign(holder.style, {width:'320px', height:'180px'});
  document.body.append(holder);
  const app = createGraphics(holder, 'sky', {quality:'gpu'});
  const view = app.draw(skyView(), true);
  assert(holder.dataset.renderer === 'webgl2', 'The forced GPU path did not start.');
  holder.firstChild.dispatchEvent(new Event('webglcontextlost', {cancelable:true}));
  const fallback = holder.dataset.renderer === 'software';
  assert(fallback && holder.childElementCount === 1, 'Context loss must switch to one software canvas.');
  const restored = app.draw(skyView(), true);
  assert(JSON.stringify(view.frame.eye) === JSON.stringify(restored.frame.eye), 'Cover composition changed after loss.');
  app.destroy();
  assert(!holder.childElementCount, 'Canvas retained after destroy.');
  holder.remove();
  return {available:true, fallback, faults,start,shadowScales,shadowPasses:binds.length,
    deviceDraws:counts.drawArrays+counts.drawElements,deterministic,remaining:active.size};

}
