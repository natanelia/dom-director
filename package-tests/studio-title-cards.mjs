import assert from 'node:assert/strict';
import {createEvaluator,createSample,CARD_STUDIO_VERSION} from '@dom-director/studio';
import {addTitleCard,updateTitleCard} from '@dom-director/studio/editing';
import {saveProjectBundle,readProjectBundle} from '@dom-director/studio/media';

const start=addTitleCard(createSample(),{position:'pre',heading:'Atlas'});
const end=addTitleCard(start.value,{position:'post',...start.value.scenes[0].titleCard});
const project=updateTitleCard(end.value,end.sceneId,{tagline:'Your turn.'});
const opened=await readProjectBundle(await saveProjectBundle(project,{bytes(){throw Error('Unexpected media access');}}));
const plan=createEvaluator(opened.project);
assert.equal(plan.project.studioVersion,CARD_STUDIO_VERSION);
assert.equal(plan.sample(0,{}).titleCard.heading,'Atlas');
assert.equal(plan.sample(plan.durationMs,{}).titleCard.tagline,'Your turn.');
console.log('Installed title card consumer passed');
