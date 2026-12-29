import {createEvaluator,createSample,type Project,type TitleLogo} from '@dom-director/studio';
import {addTitleCard,updateTitleCard} from '@dom-director/studio/editing';

const logo:TitleLogo={width:1,height:1,rgba:'AP///w==',alt:'Atlas'};
const intro=addTitleCard(createSample(),{position:'pre',heading:'Atlas',logo,durationMs:1800});
const end=addTitleCard(intro.value,{position:'post',tagline:'Your turn.'});
const project:Project=updateTitleCard(end.value,end.sceneId,{logo:null,background:'#ffffff',color:'#102838'});
const frame=createEvaluator(project).sample(0,{});
const pixels:string|undefined=frame.titleCard?.logo?.rgba;
void pixels;
// @ts-expect-error insertion requires a supported edge
addTitleCard(project,{position:'middle'});
// @ts-expect-error no URL sources
updateTitleCard(project,end.sceneId,{logo:'https://example.invalid/mark.png'});
// @ts-expect-error sampled artwork is immutable
if(frame.titleCard)frame.titleCard.heading='Changed';
