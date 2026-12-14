import test from 'node:test';
import assert from 'node:assert/strict';
import {createTargetRegistry} from '../src/targets.js';

const bounds=()=>({space:'scene',x:10,y:20,width:30,height:40});
const registrationError=error=>error.diagnostic?.code==='TARGET_REGISTRATION';

test('target IDs are strings, not values coerced to strings',()=>{
  const registry=createTargetRegistry();
  let coerced=false;
  const objectId={toString(){coerced=true;return 'point';}};
  for(const id of [true,null,undefined,Symbol('point'),objectId]){
    assert.throws(()=>registry.register(id,{label:'Point',bounds}),registrationError);
  }
  assert.equal(coerced,false);
  assert.deepEqual(registry.catalog(),[]);
  assert.equal(registry.revision,0);
});

test('registration rejects malformed optional callbacks before storing a target',()=>{
  const registry=createTargetRegistry();
  let invalidations=0;
  registry.subscribe(()=>invalidations++);
  for(const definition of [
    {label:'Point',bounds,resolve:'not a function'},
    {label:'Point',resolve:()=>null,bounds:{}},
    {label:'Point',resolve:()=>null,bounds:false},
    {label:'Point'},
  ]){
    assert.throws(()=>registry.register('point',definition),registrationError);
    assert.equal(registry.has('point'),false);
    assert.equal(registry.revision,0);
  }
  assert.equal(invalidations,0);
  registry.register('point',{label:'Point',bounds});
  assert.equal(invalidations,1);
  assert.deepEqual(registry.resolve('point').rect,{x:10,y:20,width:30,height:40});
});

test('valid shorthand, virtual and combined targets retain their contracts',()=>{
  const registry=createTargetRegistry();
  const element={nodeType:1,isConnected:true,ownerDocument:{defaultView:{getComputedStyle:()=>({visibility:'visible'})}},getClientRects:()=>[{}]};
  const remove=registry.register('dom',()=>element);
  registry.register('virtual',{label:'Virtual',bounds,resolve:null});
  registry.register('combined',{label:'Combined',resolve:()=>element,bounds});
  registry.register('optional',{label:'Optional',resolve:()=>element,bounds:null});
  assert.deepEqual(registry.catalog().map(({id,kind})=>[id,kind]),[
    ['dom','dom'],['virtual','virtual'],['combined','virtual'],['optional','dom'],
  ]);
  assert.equal(registry.resolve('dom').element,element);
  assert.equal(registry.resolve('optional').element,element);
  assert.equal(registry.resolve('virtual').element,undefined);
  assert.equal(registry.resolve('combined').element,element);
  assert.deepEqual(registry.resolve('combined').rect,{x:10,y:20,width:30,height:40});
  assert.throws(()=>registry.register('dom',()=>element),registrationError);
  remove();remove();
  assert.equal(registry.has('dom'),false);
  assert.equal(registry.revision,5);
});
