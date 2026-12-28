import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvaluator, createSample, editProject, locate} from '../src/index.js';

const bounds = {
  'orbit.overview': {x: 0, y: 0, width: 960, height: 540},
  'orbit.metrics': {x: 20, y: 120, width: 920, height: 90},
  'orbit.map': {x: 20, y: 240, width: 610, height: 270},
};

test('unordered lanes agree with a linear scan on cuts, gaps, seeks and the last visible frame', () => {
  const p = editProject(createSample(), draft => {
    for (const track of draft.tracks) {
      track.clips[0].startMs += 200;
      track.clips[0].durationMs -= 350;
      track.clips.reverse();
    }
  });
  const plan = createEvaluator(p);
  const times = [-5, 0, plan.durationMs, plan.durationMs + 100];
  let start = 0;
  for (const scene of p.scenes) {
    for (const clip of p.tracks.flatMap(track => track.clips).filter(c => c.sceneId === scene.id)) {
      for (const boundary of [start + clip.startMs, start + clip.startMs + clip.durationMs]) {
        times.push(boundary - .01, boundary, boundary + .01);
      }
    }
    start += scene.durationMs;
  }
  for (const time of times.reverse()) {
    const {scene, timeMs} = locate(p, time);
    const sample = plan.sample(time, bounds);
    const t = Math.min(timeMs, scene.durationMs - .0001);
    const active = kind => p.tracks.find(track => track.kind === kind).clips
      .find(c => c.sceneId === scene.id && c.startMs <= t && t < c.startMs + c.durationMs);
    assert.equal(sample.sceneId, scene.id);
    assert.equal(sample.sceneTimeMs, timeMs);
    assert.equal(sample.caption?.clipId, active('captions')?.id);
    assert.equal(sample.cursor?.clipId, active('cursor')?.id);
    assert.equal(sample.voice[0]?.clipId, active('voice')?.id);
  }
  assert.deepEqual(plan.sample(6979, bounds).camera, plan.sample(6830, bounds).camera);
  assert.equal(plan.sample(6979, bounds).cursor, null);
});

test('a cached timeline honors live geometry, disabled tracks and the selected language', () => {
  const p = editProject(createSample(), draft => {
    draft.tracks.find(t => t.kind === 'voice').enabled = false;
    draft.tracks.push({id: 'fr', kind: 'captions', name: 'Français', language: 'fr', enabled: true, locked: false,
      clips: [{id: 'fr.open', sceneId: 'overview', startMs: 0, durationMs: 2000, text: 'Bienvenue.'}]});
  });
  const plan = createEvaluator(p);
  const before = plan.sample(1000, bounds, undefined, {captionTrack: 'fr'});
  assert.deepEqual(before.voice, []);
  assert.equal(before.caption.text, 'Bienvenue.');
  const moved = {...bounds, 'orbit.overview': {...bounds['orbit.overview'], x: 50}};
  const after = plan.sample(1000, moved);
  assert.notDeepEqual(after.camera, before.camera);
  assert.notEqual(after.caption.text, before.caption.text);
  assert.throws(() => plan.sample(1000, {}), /unavailable/);
  assert.deepEqual(before, plan.sample(1000, bounds, undefined, {captionTrack: 'fr'}));
});
