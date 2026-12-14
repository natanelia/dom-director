import test from 'node:test';
import assert from 'node:assert/strict';
import {createTargetRegistry,createGeometryCache} from '../src/targets.js';
function fixture(){
  const state={x:20,origin:0,scale:1,visible:true};
  const surface={scene:{ownerDocument:{defaultView:{ResizeObserver:class {observe(){}disconnect(){}}}}},
    get pose(){return {x:0,y:0,scale:state.scale};},revision:0,subscribe:()=>()=>{},
    snapshot:()=>({origin:{x:state.origin,y:0},box:{x:-state.origin,y:0,width:800,height:600},bounds:[],revision:0})};
  const registry=createTargetRegistry({point:{label:'Point',dynamic:true,bounds:()=>({x:state.x,y:10,width:30,height:40,space:'scene',visible:state.visible})}});
  return {state,registry,cache:createGeometryCache(surface,registry)};
}
test('measurement noise cannot change camera geometry or its revision',()=>{
  const {state,cache}=fixture(),first=cache.measure(['point']);
  for(const noise of [-.014,.012,-.025,.021]){
    state.x=20+noise;state.origin=noise/2;
    const next=cache.measure(['point']);
    assert.equal(next.geometryRevision,first.geometryRevision);
    assert.deepEqual(next.bounds.point.rect,first.bounds.point.rect);
    assert.deepEqual(next.box,first.box);assert.deepEqual(next.origin,first.origin);
  }
  cache.destroy();
});
test('small real movements accumulate against the accepted geometry',()=>{
  const {state,cache}=fixture(),first=cache.measure(['point']);
  state.x+=.02;assert.equal(cache.measure(['point']).geometryRevision,first.geometryRevision);
  state.x+=.02;assert.equal(cache.measure(['point']).geometryRevision,first.geometryRevision);
  state.x+=.02;const moved=cache.measure(['point']);assert.equal(moved.geometryRevision,first.geometryRevision+1);assert.equal(moved.bounds.point.rect.x,state.x);
  cache.destroy();
});
test('scene noise tolerance accounts for inverse camera scale',()=>{
  const {state,cache}=fixture();state.scale=.1;const first=cache.measure(['point']);
  state.x+=.2;assert.equal(cache.measure(['point']).geometryRevision,first.geometryRevision);
  state.x+=.4;assert.equal(cache.measure(['point']).geometryRevision,first.geometryRevision+1);
  cache.destroy();
});
test('dynamic target visibility is checked even when numeric geometry is unchanged',()=>{
  const {state,cache}=fixture();cache.measure(['point']);state.visible=false;
  assert.throws(()=>cache.measure(['point']),e=>e.diagnostic.code==='TARGET_HIDDEN');cache.destroy();
});


test('authored target membership changes do not count as geometric movement',()=>{
  const {state,registry,cache}=fixture();
  let otherX=100;
  registry.register('other',{label:'Other',dynamic:true,bounds:()=>({x:otherX,y:10,width:30,height:40,space:'scene'})});
  const first=cache.measure(['point']);state.x+=.03;
  const added=cache.measure(['point','other']);
  assert.equal(added.geometryRevision,first.geometryRevision);
  assert.deepEqual(added.bounds.point.rect,first.bounds.point.rect);
  assert.equal(added.bounds.other.rect.x,100);
  // A real accumulated movement still counts after adding a dependency.
  state.x+=.03;
  const moved=cache.measure(['point','other']);
  assert.equal(moved.geometryRevision,first.geometryRevision+1);
  const retired=cache.measure(['other']);
  assert.equal(retired.geometryRevision,moved.geometryRevision);
  assert.deepEqual(Object.keys(retired.bounds),['other']);
  otherX+=20;
  const changed=cache.measure(['other']);
  assert.equal(changed.geometryRevision,moved.geometryRevision+1);
  // Viewport movement is still significant even when all targets retire.
  state.origin+=10;
  const empty=cache.measure([]);
  assert.equal(empty.geometryRevision,changed.geometryRevision+1);
  assert.deepEqual(Object.keys(empty.bounds),[]);
  cache.destroy();
});

for(const source of ['registry','cache']){
  test(`${source} invalidation during measurement survives the current snapshot`,()=>{
    const {registry,cache}=fixture();
    let x=20,reads=0,changed=false;
    registry.register('a',{label:'A',bounds:()=>{reads++;return {x,y:10,width:30,height:40,space:'scene'};}});
    registry.register('z',{label:'Z',bounds:()=>{
      if(!changed){changed=true;x=40;(source==='registry'?registry:cache).invalidate();}
      return {x:100,y:10,width:30,height:40,space:'scene'};
    }});
    const first=cache.measure(['a','z']);
    assert.equal(first.bounds.a.rect.x,20);
    const next=cache.measure(['a','z']);
    assert.equal(next.bounds.a.rect.x,40);
    assert.equal(next.geometryRevision,first.geometryRevision+1);
    assert.equal(cache.measure(['z','a']),next);
    assert.equal(reads,2);
    cache.destroy();
  });
}

test('a failed refresh cannot make previously cached bounds valid again',()=>{
  const {registry,cache}=fixture();
  let visible=true,reads=0;
  registry.register('static',{label:'Static',bounds:()=>{
    reads++;return {x:20,y:10,width:30,height:40,space:'scene',visible};
  }});
  const first=cache.measure(['static']);
  visible=false;registry.invalidate();
  assert.throws(()=>cache.measure(['static']),e=>e.diagnostic.code==='TARGET_HIDDEN');
  assert.throws(()=>cache.measure(['static']),e=>e.diagnostic.code==='TARGET_HIDDEN');
  visible=true;
  const next=cache.measure(['static']);
  assert.equal(next.geometryRevision,first.geometryRevision);
  assert.equal(cache.measure(['static']),next);
  assert.equal(reads,4);
  cache.destroy();
});
