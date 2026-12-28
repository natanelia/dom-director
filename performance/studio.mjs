/** Measure the pure Studio evaluator separately from DOM rendering and browser pacing. */
import {performance} from 'node:perf_hooks';
import {createEvaluator, createSample, requireProject} from '../packages/studio/src/index.js';

const box = {x: 0, y: 0, width: 960, height: 540};
const bounds = {
  'orbit.overview': box,
  'orbit.metrics': {x: 20, y: 120, width: 920, height: 90},
  'orbit.map': {x: 20, y: 240, width: 610, height: 270},
};

// Synthetic long project exercises the public limits without benchmarking DOM or media.
function extendedSample() {
  const source = createSample();
  const scenes = Array.from({length: 60}, (_, i) => ({
    id: 'scene.' + i, title: 'Dashboard ' + i, durationMs: 30000,
  }));
  const tracks = source.tracks.map(track => {
    const clips = scenes.flatMap(({id, durationMs}, index) => {
      if (track.kind === 'captions') {
        return Array.from({length: 8}, (_, i) => ({
          sceneId: id, id: 'cc.' + id + '.' + i, startMs: i * 3750, durationMs: 3750, text: 'Detail ' + i,
        }));
      }
      const clip = structuredClone(track.clips[index % 3]);
      clip.id = track.kind + '.' + id;
      clip.sceneId = id;
      clip.durationMs = durationMs;
      for (const key of [...(clip.keys || []), ...(clip.gestures || [])]) key.id += '.' + id;
      if (track.kind === 'voice') clip.assetId = null;
      return [clip];
    });
    return {...track, clips};
  });
  return requireProject({...source, assets: [], scenes, tracks});
}

function measure(project) {
  const samples = 1024, warmups = 5, runs = 20;
  const preparation = [], playback = [];
  let checksum;
  for (let run = 0; run < warmups + runs; run++) {
    const start = performance.now();
    const plan = createEvaluator(project);
    const ready = performance.now();
    let result = 0;
    for (let i = 0; i < samples; i++) {
      const frame = plan.sample(i * plan.durationMs / samples, bounds, box);
      result += frame.camera.scale + frame.cursor.client.x + frame.caption.text.length + frame.voice[0].sourceTimeMs;
    }
    const end = performance.now();
    if (!Number.isFinite(result) || (run > 0 && result !== checksum)) throw Error('Unstable evaluator result');
    checksum = result;
    if (run >= warmups) {
      preparation.push(ready - start);
      playback.push((end - ready) * 1000 / samples);
    }
  }
  const p95 = values => values.toSorted((a, b) => a - b)[Math.ceil(.95 * runs) - 1];
  return {scenes: project.scenes.length, clips: project.tracks.reduce((n, t) => n + t.clips.length, 0),
    warmups, runs, samplesPerRun: samples, checksum, setupMsP95: p95(preparation),
    meanSampleUsP95: p95(playback), setupMs: preparation, meanSampleUs: playback};
}

console.log(JSON.stringify({node: process.version, cases: [createSample(), extendedSample()].map(measure)}, null, 2));
