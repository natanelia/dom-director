import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSample, createProjectStore, createEvaluator, editProject, duration, sceneTimeline,
  proposeRetime, reorderScene, validateProject, parseSubtitles, exportSubtitles,
  STUDIO_VERSION, LINKED_STUDIO_VERSION, CARD_STUDIO_VERSION, LOGO_LIMITS,
} from '../src/index.js';
import {
  addTitleCard, updateTitleCard, addCaption, deleteScene, duplicateScene,
  distributeCaptionWords, proposeVoiceReplacement, describeVoiceReplacementImpact,
} from '../src/editing.js';
import {describeTimingLinks, linkKeyframeToCaptionWord} from '../src/timing-links.js';
import {createTransport, readProjectBundle, saveProjectBundle} from '../src/media.js';
import {planVoiceMix} from '../src/audio-export.js';

const logo = {width:2, height:1, rgba:'AP///wAAAAA=', alt:'Two panes'};
const intro = {position:'pre', heading:'Atlas', tagline:'See the world.', logo, durationMs:1234};
const outro = {position:'post', heading:'', tagline:'Start exploring.', durationMs:567};
const bounds = {
  'orbit.overview':{x:0,y:0,width:960,height:540},
  'orbit.metrics':{x:70,y:60,width:350,height:130},
  'orbit.map':{x:70,y:240,width:500,height:260},
};
const subtitles = p => parseSubtitles(exportSubtitles(p).text);
const bank = {bytes(){throw Error('Unexpected audio access');}};

test('either edge works alone and applying both leaves app scenes, targets, source timing and takes intact', () => {
  const original = createSample(), end = addTitleCard(original,outro);
  assert.equal(original.studioVersion,STUDIO_VERSION);
  assert.deepEqual(end.value.scenes.slice(0,-1),original.scenes);
  const {value:p,sceneId} = addTitleCard(end.value,intro);
  assert.equal(p.studioVersion,CARD_STUDIO_VERSION);
  assert.deepEqual(p.scenes.slice(1,-1),original.scenes);
  assert.deepEqual(p.tracks,original.tracks);
  assert.deepEqual(p.assets,original.assets);
  assert.equal(duration(p),duration(original)+1801);
  assert.equal(p.scenes[0].id,sceneId);
  assert.equal(p.scenes.at(-1).id,end.sceneId);
  const plan=createEvaluator(p), base=createEvaluator(original);
  assert.deepEqual(plan.targets,base.targets);
  for(const ms of [0,1233.99,1234+duration(original),duration(p),-1,duration(p)+1,0]){
    const frame=plan.sample(ms,{});
    assert.equal(frame.titleCard.tagline,ms<1234?intro.tagline:outro.tagline);
    assert.equal(frame.cursor,null);assert.equal(frame.caption,null);assert.deepEqual(frame.voice,[]);
    assert.ok(Object.isFrozen(frame.titleCard));
  }
  for(const ms of [0,1,1000,6979,6980,duration(original)-1]){
    assert.deepEqual(plan.sample(ms+1234,bounds),{...base.sample(ms,bounds),timeMs:ms+1234});
  }
  assert.deepEqual(subtitles(p),subtitles(original).map(c=>({...c,startMs:c.startMs+1234,endMs:c.endMs+1234})));
  const mix=planVoiceMix(p);
  assert.equal(mix.durationMs,duration(p));
  assert.deepEqual(mix.clips,planVoiceMix(original).clips.map(c=>({...c,atMs:c.atMs+1234})));
});

test('looping an intro or outro never shows an adjacent frame or requests the app narration', async () => {
  const project=addTitleCard(addTitleCard(createSample(),intro).value,outro).value;
  const [first,last]=sceneTimeline(project).filter(scene=>scene.titleCard);
  for(const card of [first,last]){
    let now=0, tick, requests=0;
    const frames=[];
    const transport=createTransport({
      bank:{context(){requests++;throw Error('Unexpected audio access');}},
      onFrame:ms=>frames.push(ms),now:()=>now,request:fn=>{tick=fn;return 1;},cancel:()=>{},
    });
    transport.load(project);
    transport.setLoop(card);
    transport.setSound(true);
    transport.seek(card.startMs);
    frames.length=0;
    await transport.play();
    assert.equal(requests,0);
    now+=card.durationMs-1;tick();
    now+=2;tick();
    assert.deepEqual(frames,[card.endMs-1,card.startMs]);
    assert.equal(transport.inspect().state,'playing');
    assert.equal(requests,0);
    transport.destroy();
  }
});

test('both directions of the draft upgrade preserve persistent word links and logo pixels in bundles', async () => {
  const timed=distributeCaptionWords(createSample(),'cc.overview.0');
  const link=p=>linkKeyframeToCaptionWord(p,'camera.overview','camera.to.overview',{captionId:'cc.overview.0',wordIndex:1});
  const legacy=link(timed);
  assert.equal(legacy.studioVersion,LINKED_STUDIO_VERSION);
  for(const project of [addTitleCard(legacy,intro).value,link(addTitleCard(timed,intro).value)]){
    assert.equal(project.studioVersion,CARD_STUDIO_VERSION);
    assert.equal(describeTimingLinks(project)[0].projectTimeMs,describeTimingLinks(legacy)[0].projectTimeMs+1234);
    const opened=await readProjectBundle(await saveProjectBundle(project,bank));
    assert.deepEqual(opened.project,project);assert.deepEqual(opened.media,[]);
    assert.ok(Object.isFrozen(opened.project.scenes[0].titleCard.logo));
    assert.equal(opened.project.scenes[0].titleCard.logo.rgba,logo.rgba);
    for(const studioVersion of [STUDIO_VERSION,LINKED_STUDIO_VERSION])
      assert.equal(validateProject({...project,studioVersion}).ok,false);
  }
});

test('cards can be edited, moved, copied, resized, removed and restored as normal scenes', () => {
  const original=createSample(), store=createProjectStore(original);
  const added=addTitleCard(original,intro);
  store.commit(added.value);
  assert.deepEqual(store.undo().project,original);assert.deepEqual(store.redo().project,added.value);
  const copy=duplicateScene(added.value,added.sceneId);
  const changed=updateTitleCard(copy.value,copy.sceneId,{heading:'',logo:null,tagline:'Independent',background:'#cceeff'});
  assert.deepEqual(changed.scenes[0],added.value.scenes[0]);
  assert.equal(changed.scenes[1].titleCard.logo,null);
  assert.equal(changed.scenes[1].titleCard.tagline,'Independent');
  const moved=reorderScene(changed,copy.sceneId,1);
  const sized=proposeRetime(moved,copy.sceneId,250).value;
  const cut=sceneTimeline(sized)[2];
  assert.equal(cut.durationMs,250);
  assert.equal(createEvaluator(sized).sample(cut.startMs,{},undefined,{reducedMotion:true}).titleCard.tagline,'Independent');
  assert.deepEqual(deleteScene(sized,copy.sceneId),added.value);
  assert.throws(()=>updateTitleCard(original,'overview',{heading:'No'}),/title card/);
});

test('locked content cannot be shifted indirectly and no camera or cursor can own a card', () => {
  const locked=editProject(createSample(),p=>p.tracks[2].locked=true);
  assert.throws(()=>addTitleCard(locked,intro),/locked/);
  assert.deepEqual(addTitleCard(locked,outro).value.tracks,locked.tracks);
  const {value,sceneId}=addTitleCard(createSample(),intro);
  const protectedCard=editProject(value,p=>p.tracks[0].locked=true);
  assert.throws(()=>proposeRetime(protectedCard,sceneId,1024),/locked/);
  assert.throws(()=>deleteScene(protectedCard,sceneId),/locked/);
  for(const kind of ['camera','cursor']){
    assert.throws(()=>editProject(value,p=>{
      const track=p.tracks.find(t=>t.kind===kind);track.enabled=false;
      Object.assign(track.clips[0],{sceneId,durationMs:100});
    }),/camera or cursor/);
  }
  const captioned=addCaption(value,sceneId).value;
  assert.ok(createEvaluator(captioned).sample(0,{}).caption);
  const asset={id:'replacement',name:'Take',source:'sample',sample:'take',durationMs:3000,mime:'audio/wav'};
  const after=proposeVoiceReplacement(captioned,'voice.overview',asset).value;
  assert.throws(()=>describeVoiceReplacementImpact(captioned,updateTitleCard(after,sceneId,{heading:'Changed'}),'voice.overview'),/same project/);
});

test('reject malformed or excessive data, unknown fields, remote references and executable edits', async () => {
  const {value:p,sceneId}=addTitleCard(createSample(),intro);
  for(const patch of [
    null,[],{heading:'',tagline:' ',logo:null},{heading:'A'.repeat(81)},{tagline:'B'.repeat(161)},
    {tagline:'A\nB'},{heading:42},{color:'blue'},{background:'url(https://example.invalid)'},
    {src:'https://example.invalid'},{logo:'data:image/svg+xml,...'},{logo:{...logo,url:'remote'}},
    {logo:{...logo,rgba:'file:///tmp/'}},{logo:{...logo,rgba:'AQIDBA=='}},{logo:{...logo,rgba:'AP///wAAAAAA'}},
    {logo:{...logo,width:-2}},{logo:{...logo,alt:[]}}, {logo:{...logo,height:1.5}},
    {logo:{width:640,height:80,alt:'',rgba:Buffer.alloc(640*80*4).toString('base64')}},
  ])assert.throws(()=>updateTitleCard(p,sceneId,patch));
  for(const options of [null, [], {position:'middle'},{...intro,durationMs:249},{...intro,durationMs:180001},{...intro,durationMs:999.5}])
    assert.throws(()=>addTitleCard(p,options));
  let called=false;
  assert.throws(()=>updateTitleCard(p,sceneId,{get heading(){called=true;return 'unsafe';}}));
  assert.equal(called,false);
  const text=await saveProjectBundle(p,bank);
  await assert.rejects(readProjectBundle(text.replace(logo.rgba,'https://example.invalid')));
  const full=editProject(createSample(),n=>{
    n.scenes=Array.from({length:60},(_,i)=>({id:'item-'+i,title:'Test',durationMs:250}));
    for(const t of n.tracks)t.clips=[];
  });
  assert.throws(()=>addTitleCard(full,intro),/1–60/);
});

test('new cards have useful defaults, keep valid Unicode, and can contain only a logo', async () => {
  const named=editProject(createSample(),p=>{p.title='Atlas · See\nthe world';});
  const generated=addTitleCard(named,{position:'post'}).value.scenes.at(-1).titleCard;
  assert.equal(generated.heading,'Atlas');assert.equal(generated.tagline,'See the world');
  const custom=addTitleCard(named,{position:'pre',heading:'Camp'}).value.scenes[0].titleCard;
  assert.equal(custom.heading,'Camp');assert.equal(custom.tagline,'');
  const sample=editProject(createSample(),p=>{p.title='x'.repeat(79)+'🎥';p.scenes.push({id:'intro-1',durationMs:500,title:'Existing'});});
  const {value:p,sceneId}=addTitleCard(sample,{position:'pre'});
  assert.notEqual(sceneId,'intro-1');assert.equal(p.scenes[0].durationMs,3000);
  assert.equal(p.scenes[0].titleCard.heading,'x'.repeat(79));
  const max={width:384,height:128,rgba:Buffer.alloc(LOGO_LIMITS.pixels*4,255).toString('base64'),alt:'Flag'};
  const start=updateTitleCard(p,sceneId,{logo:max,heading:''});
  const both=addTitleCard(start,{position:'post',logo:max,heading:''}).value;
  const opened=await readProjectBundle(await saveProjectBundle(both,bank));
  assert.deepEqual(opened.project,both);
});
