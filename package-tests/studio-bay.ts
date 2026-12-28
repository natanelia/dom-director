import {BAY_STORIES, BAY_TARGETS, createBaySample, type BayKind, type Project} from '@dom-director/studio';
const kind: BayKind = 'sky';
const sample: Project = createBaySample(kind, {narrated:false});
const label: string = BAY_TARGETS.run[0].label;
void sample; void label;
// @ts-expect-error stock shots and timings are immutable
BAY_STORIES.run[0].captions[0].text = 'changed';
// @ts-expect-error unsupported host
createBaySample('earth');
