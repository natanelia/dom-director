import {BAY_STORIES, BAY_TARGETS, createBaySample, createEvaluator, validateProject} from '@dom-director/studio';
for (const kind of ['sky','run']) {
  const p = createBaySample(kind);
  if (!validateProject(p).ok || BAY_STORIES[kind].length !== 6 || p.assets.length !== 6) throw Error('Invalid Bay sample');
  const catalog = new Set(BAY_TARGETS[kind].map(({id}) => id));
  if (!createEvaluator(p).targets.every(id => catalog.has(id))) throw Error('Unexpected target');
  if (createBaySample(kind, {narrated:false}).assets.length) throw Error('Unexpected audio');
}
console.log('Installed Marina Bay stories and editor targets passed');
