import test from 'node:test';
import assert from 'node:assert/strict';
import {BAY_STORIES, BAY_TARGETS, createBaySample, createEvaluator, duration,
  exportSubtitles, parseSubtitles, validateProject} from '../src/index.js';
import {readProjectBundle, saveProjectBundle} from '../src/media.js';

for (const kind of ['sky', 'run']) {
  test(kind + ' sample has a closed target catalog and matching narration and CC cuts', async () => {
    const steps = BAY_STORIES[kind];
    const narrated = createBaySample(kind), silent = createBaySample(kind, {narrated:false});
    assert.ok(Object.isFrozen(steps[0].captions[0]));
    assert.ok(Object.isFrozen(BAY_TARGETS[kind][0]));
    assert.equal(steps.length, 6);
    assert.equal(duration(narrated), 42000);
    assert.equal(narrated.assets.length, 6);
    assert.deepEqual(narrated.assets.map(a => a.sample), steps.map(step => 'voice.' + step.id));
    assert.deepEqual(narrated.scenes, silent.scenes);
    assert.deepEqual(narrated.tracks.filter(t => t.kind !== 'voice'), silent.tracks.filter(t => t.kind !== 'voice'));
    assert.deepEqual(silent.assets, []);
    assert.ok(silent.tracks.find(t => t.kind === 'voice').clips.every(c => !c.assetId));
    const evaluator = createEvaluator(narrated);
    assert.deepEqual(evaluator.targets.sort(), BAY_TARGETS[kind].map(t => t.id).sort());
    const bounds = Object.fromEntries(evaluator.targets.map(id => [id, {x:0,y:0,width:960,height:540}]));
    const captions = parseSubtitles(exportSubtitles(narrated).text);
    assert.equal(captions.length, 12);
    for (const [i, step] of steps.entries()) {
      const start = i * 7000;
      const voice = narrated.tracks.find(t => t.kind === 'voice').clips[i];
      assert.equal(voice.script, step.text);
      assert.equal(voice.assetId, narrated.assets[i].id);
      assert.equal(step.captions.map(c => c.text).join(' '), voice.script);
      const split = start + step.captions[1].startMs;
      assert.equal(captions[2*i].endMs, split);
      assert.equal(captions[2*i+1].startMs, split);
      assert.equal(evaluator.sample(split - 1, bounds).caption.text, step.captions[0].text);
      assert.equal(evaluator.sample(split, bounds).caption.text, step.captions[1].text);
      const wide = evaluator.sample(start, bounds).camera;
      const focus = evaluator.sample(start + step.camera.focusMs, bounds).camera;
      assert.ok(focus.scale >= wide.scale * 1.39);
      assert.deepEqual(evaluator.sample(start + step.camera.focusMs, bounds, undefined, {reducedMotion:true}).camera, wide);
      assert.deepEqual(evaluator.sample(split, bounds).camera, wide);
      assert.equal(evaluator.sample(start + 2600, bounds).cursor, null);
      assert.equal(evaluator.sample(start + 1500, bounds, undefined, {reducedMotion:true}).cursor, null);
      assert.equal(evaluator.sample(start + 1500, bounds).cursor.gestures[0].kind, 'click');
    }
    for (const project of [silent, narrated]) {
      const saved = await saveProjectBundle(project, {bytes() { assert.fail('Sample references need no media reads.'); }});
      const restored = await readProjectBundle(saved);
      assert.deepEqual(restored.project, project);
      assert.deepEqual(restored.media, []);
      assert.ok(validateProject(JSON.stringify(project)).ok);
    }
  });
}
test('Bay example selection rejects unsupported hosts and ambiguous narration options', () => {
  assert.throws(() => createBaySample('other'), TypeError);
  assert.throws(() => createBaySample('sky', {narrated:1}), TypeError);
  assert.equal(createBaySample().id, 'bay-sky-studio');
});
