// Browser-only fixture, outside the public build. The documented software
// path remains comparable on machines with and without accelerated WebGL.
import {createBayApp} from '../site/bay/game.mjs';
import {createGrade} from '../site/bay/grade.mjs';
import {sunlight} from '../site/bay/projection.mjs';

const nextFrame = () => new Promise(requestAnimationFrame);
const milliseconds = n => Math.round(n * 100) / 100;
function distribution(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const quantile = p => sorted[Math.ceil(samples.length * p) - 1];
  return {median: quantile(.5), p95: quantile(.95), samples};
}

// Exercise the actual grade on a same-sized still from the same shot. Input
// copies and readback happen outside the timed portion. This is a second,
// isolated application of the grade, not an estimate obtained by subtraction.
async function profileGrade(canvas, hour, warmups, frames) {
  const {width, height} = canvas;
  const input = new Uint32Array(canvas.getContext('2d').getImageData(0, 0, width, height).data.buffer);
  const scratch = new Uint32Array(input.length);
  const grade = createGrade(width, height);
  const light = sunlight(hour), times = [];
  for (let i = -warmups; i < frames; i++) {
    if (!(i % 8)) await nextFrame();
    scratch.set(input);
    const start = performance.now();
    grade(scratch, light);
    const elapsed = performance.now() - start;
    if (i >= 0) times.push(milliseconds(elapsed));
  }
  if (scratch.every((value, index) => value === input[index])) throw Error('Grade had no effect');
  return distribution(times);
}

export async function measureBay({scene, width, height, warmups, frames}) {
  const root = document.createElement('div');
  Object.assign(root.style, {width: width + 'px', height: height + 'px'});
  document.body.replaceChildren(root);
  const start = performance.now();
  const app = createBayApp({root, kind: scene.split('.')[1], interactive: false, quality: 'software'});
  const setupMs = milliseconds(performance.now() - start);
  try {
    const canvas = root.querySelector('.bay-viewport canvas');
    if (canvas?.width !== width || canvas.height !== height || canvas.parentNode.dataset.renderer !== 'software') {
      throw Error('Unexpected renderer or pixel budget');
    }
    const cpu = [], intervals = [];
    await nextFrame(); // Allow the initial resize delivery to settle.
    let stamp = await nextFrame();
    for (let i = -warmups; i < frames; i++) {
      const fraction = i < 0 ? (i + warmups) / warmups : i / (frames - 1);
      const before = performance.now();
      app.showShot(scene, 7000 * fraction, 7000, true);
      const elapsed = performance.now() - before;
      const next = await nextFrame();
      if (i >= 0) {
        cpu.push(milliseconds(elapsed));
        intervals.push(milliseconds(next - stamp));
      }
      stamp = next;
    }
    const {hour, time} = app.getState();
    if (root.dataset.shot !== scene || !(time > 0)) throw Error('Shot did not run');
    const gradeMs = await profileGrade(canvas, hour, warmups, frames);
    return {scene, width, height, setupMs, cpuMs: distribution(cpu), intervalMs: distribution(intervals), gradeMs};
  } finally {
    app.destroy();
    if (root.children.length) throw Error('Game retained DOM on teardown');
    root.remove();
  }
}
