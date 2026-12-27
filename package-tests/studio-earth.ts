import {createEarthSample,EARTH_CHECKPOINTS,type EarthCheckpoint,type Project} from '@dom-director/studio';
const project:Project=createEarthSample();
const step:Readonly<EarthCheckpoint>=EARTH_CHECKPOINTS[0];
const target:string=step.target;
void project;void target;
// @ts-expect-error the published checkpoint list is immutable
EARTH_CHECKPOINTS.push(step);
// @ts-expect-error the shared authored checkpoint is immutable
EARTH_CHECKPOINTS[0].title='changed';
const voiced = createEarthSample({narrated: true});
const split: number = EARTH_CHECKPOINTS[0].captions[0].endMs;
void voiced; void split;
// @ts-expect-error narration is explicitly enabled with a boolean
createEarthSample({narrated: 'yes'});
