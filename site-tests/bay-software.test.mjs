import assert from 'node:assert/strict';
import test from 'node:test';
import {boatWake, raceFaces} from '../site/bay/entities.mjs';
import {sampleShot} from '../site/bay/shots.mjs';
import {boatCamera} from '../site/bay/simulation.mjs';
import {createGrade} from '../site/bay/grade.mjs';
import {createSoftware} from '../site/bay/software.mjs';
import {buildWorld} from '../site/bay/world.mjs';
import {cameraBasis, projectPoint, sunlight} from '../site/bay/projection.mjs';

const pose = {eye: [0, 4, 0], center: [12, 4, 0], fov: 54, hour: 18.55, time: 0};
const wall = (x, color) => ({
  kind: 'lit', color,
  points: [[x, 1, -3], [x, 7, -3], [x, 7, 3], [x, 1, 3]],
});
function fixture(faces) {
  const canvas = {width: 101, height: 65, copies: 0, allocations: 0};
  const context = {
    createImageData(width, height) {
      canvas.allocations++;
      return {data: new Uint8ClampedArray(4 * width * height)};
    },
    putImageData(image) {
      canvas.copies++;
      canvas.pixels = image.data.slice();
    },
  };
  canvas.getContext = type => type === '2d' ? context : null;
  const renderer = createSoftware(canvas, {faces});
  function sample(x, y) {
    const i = (y * canvas.width + x) * 4;
    return canvas.pixels.slice(i, i + 4);
  }
  return {canvas, sample, ...renderer};
}

test('reciprocal depth resolves static and moving surfaces regardless of winding and draw order', () => {
  const red = wall(10, '#ff0000'), blue = wall(18, '#0000ff');
  blue.points.reverse();
  const stage = fixture([red, blue]);
  stage.draw(pose);
  const before = stage.canvas.pixels;
  assert.ok(stage.sample(50, 32)[0] > 230);
  stage.draw({...pose, moving: [wall(7, '#00ff00'), wall(-3, '#ffffff')]});
  assert.ok(stage.sample(50, 32)[1] > 230);
  stage.draw(pose);
  assert.deepEqual(stage.canvas.pixels, before);
  assert.equal(stage.canvas.allocations, 1);
});

test('the label projection lands on the rendered surface during an oblique orbit', () => {
  const frame = {...pose, eye: [-17, 14, -18], center: [15, 3, -4]};
  const stage = fixture([wall(10, '#ff0000')]);
  stage.draw(frame);
  const {x, y} = projectPoint(cameraBasis(frame), [10, 4, 0], stage.canvas.width, stage.canvas.height);
  const projected = stage.sample(Math.floor(x), Math.floor(y));
  assert.ok(projected[0] > 230 && projected[1] < 25 && projected[2] < 25);
  assert.notDeepEqual(stage.sample(50, 32), projected);
});

test('a face crossing the camera is clipped and water hides submerged geometry', () => {
  const deck = y => ({kind: 'lit', color: '#ff0000',
    points: [[-5, y, -3], [30, y, -3], [30, y, 3], [-5, y, 3]]});
  const stage = fixture([]);
  stage.draw(pose);
  const water = stage.sample(50, 56);
  stage.draw({...pose, moving: [deck(-2)]});
  assert.deepEqual(stage.sample(50, 56), water);
  stage.draw({...pose, moving: [deck(3)]});
  assert.ok(stage.sample(50, 56)[0] > 230);
  assert.notDeepEqual(stage.sample(50, 6), stage.sample(50, 56));
});

test('water reflects more of a bright facade at a grazing angle', () => {
  // The reflected facade fills both strips. Compare bright and dark versions
  // at the same time to subtract the underlying water gradient.
  const facade = color => fixture([{kind:'lit', color,
    points:[[75,1,-100], [75,100,-100], [75,100,100], [75,1,100]]}]);
  const bright = facade('#eac19e'), dark = facade('#25150f');
  for (const stage of [bright, dark]) stage.draw({...pose, hour:12});
  function gain(y) {
    let total = 0;
    for (let x=10; x<90; x++) total += bright.sample(x,y)[0] - dark.sample(x,y)[0];
    return total / 80;
  }
  assert.ok(gain(41) > gain(60) + 10);
  bright.destroy();
  dark.destroy();
});

test('the sun can glitter on water when the sun itself is out of frame', () => {
  const stage = fixture([]);
  const [x,y,z] = sunlight(11).sun;
  const frame = {...pose, center:[10*x,4-10*y,10*z], hour:11};
  const sun = projectPoint(cameraBasis(frame),[10*x,4+10*y,10*z],101,65);
  assert.ok(!sun || sun.y < 0);
  function centerRed(camera) {
    stage.draw(camera);
    let total = 0;
    for (let i=44; i<=56; i++) total += stage.sample(i,32)[0];
    return total / 13;
  }
  // Turn away at exactly the same elevation to isolate the solar highlight.
  const away = {...frame,center:[-10*x,4-10*y,-10*z]};
  assert.ok(centerRed(frame) > centerRed(away) + 10);
  stage.destroy();
});

test('moving caustics stay on sunlit pool surfaces and the wet edge of the seawall', () => {
  const quay = fixture([{kind:'solid', color:'#746e69',
    points:[[10,-1,-20], [10,9,-20], [10,9,20], [10,-1,20]]}]);
  const pool = fixture([{kind:'pool', color:'#258d9d',
    points:[[-5,1,-50], [-5,1,50], [100,1,50], [100,1,-50]]}]);
  for (const stage of [quay,pool]) {
    const frame = {...pose, hour:15.5, eye:[0,2,0], center:[10,2,0]};
    const strip = y => stage.canvas.pixels.slice(4*y*101, 4*(y+3)*101);
    stage.draw(frame);
    const dry = strip(8), water = strip(39);
    stage.draw({...frame, time:1.5});
    assert.notDeepEqual(strip(39), water);
    if (stage === quay) assert.deepEqual(strip(8), dry);
    stage.draw({...frame, hour:22});
    const night = strip(39);
    stage.draw({...frame, hour:22, time:1.5});
    assert.deepEqual(strip(39), night);
    stage.draw(frame);
    assert.deepEqual(strip(39), water);
    stage.destroy();
  }
});

test('backlit foliage transmits sunlight while opaque surfaces stay in shade', () => {
  const face = {...wall(10, '#407a55'), points:[[10,3,-3],[10,9,-3],[10,9,3],[10,3,3]]};
  const leaf = fixture([{...face,kind:'park'}]), solid = fixture([{...face,kind:'solid'}]);
  for (const stage of [leaf,solid]) stage.draw({...pose, hour:8});
  assert.ok(leaf.sample(50,32)[0] > solid.sample(50,32)[0] + 20);
  for (const stage of [leaf,solid]) stage.draw({...pose, hour:22});
  assert.deepEqual(leaf.sample(50,32),solid.sample(50,32));
  leaf.destroy();
  solid.destroy();
});

test('the host owns time, size and teardown', () => {
  const stage = fixture([{...wall(14, '#678b9f'), kind: 'glass'}]);
  stage.draw(pose);
  const sunset = stage.canvas.pixels;
  stage.draw({...pose, time: 4});
  assert.notDeepEqual(stage.canvas.pixels, sunset);
  stage.draw({...pose, hour: 22});
  assert.notDeepEqual(stage.canvas.pixels, sunset);
  stage.draw(pose);
  assert.deepEqual(stage.canvas.pixels, sunset);
  stage.canvas.width = 0;
  stage.draw(pose);
  assert.equal(stage.canvas.copies, 4);
  stage.canvas.width = 129;
  stage.draw(pose);
  assert.equal(stage.canvas.pixels.length, 129 * 65 * 4);
  assert.equal(stage.canvas.allocations, 2);
  stage.destroy();
  stage.destroy();
  stage.draw(pose);
  assert.equal(stage.canvas.copies, 5);
});

test('a scripted race seek reconstructs the boat, gates and reflections from the supplied frame', () => {
  const stage = fixture(buildWorld({detail: 'low'}).faces);
  const shot = (name, time) => {
    const run = sampleShot('run', 'bay.run.' + name, time, 7000);
    return {...boatCamera(run, run.bowAmount), hour: run.hour, time: run.time,
      moving: raceFaces(run), wake: boatWake(run)};
  };
  const boost = shot('boost', 2500);
  stage.draw(boost);
  const first = stage.canvas.pixels;
  assert.equal(shot('throttle', 0).wake, null);
  stage.draw({...boost, wake: null});
  assert.notDeepEqual(stage.canvas.pixels, first);
  stage.draw({...boost, moving: []});
  assert.notDeepEqual(stage.canvas.pixels, first);
  stage.draw(shot('view', 4000));
  assert.notDeepEqual(stage.canvas.pixels, first);
  stage.draw(shot('boost', 2500));
  assert.deepEqual(stage.canvas.pixels, first);
  stage.destroy();
});

test('color and glow after a nearby seek depend only on the requested time', () => {
  const sky = fixture([wall(18, '#ffc381')]);
  const other = fixture([wall(18, '#ffc381')]);
  for (const hour of [18.741, 19.403, 20, 19.209, 12]) {
    sky.draw({...pose, hour:hour-.0005});
    sky.draw({...pose, hour});
    other.draw({...pose, hour});
    assert.deepEqual(sky.canvas.pixels, other.canvas.pixels);
  }
  sky.destroy();
  other.destroy();
});

test('the detailed grade softens subpixel edges without blurring a flat or reusing old pixels', () => {
  const width = 11, height = 9, center = 4*width+5;
  const interactive = createGrade(width,height), detailed = createGrade(width,height,true);
  const light = {dusk:.3,night:.7};
  const flat = new Uint32Array(width*height).fill(0xff312f2a);
  const render = (pass, input) => {
    const result = input.slice();
    pass(result, light);
    return result;
  };
  assert.deepEqual(render(detailed,flat),render(interactive,flat));
  const impulse = flat.slice();
  impulse[center] = 0xffa6e7ff;
  const raw = render(interactive,impulse);
  const soft = render(detailed,impulse);
  assert.ok((soft[center]&255) < (raw[center]&255));
  for (const d of [-1,1,-width,width]) {
    assert.ok((soft[center+d]&255) > (raw[center+d]&255));
    assert.equal(soft[center+d] >>> 24,255);
  }
  assert.equal(soft[center+2],raw[center+2]);
  assert.deepEqual(render(detailed,flat),render(interactive,flat));
  assert.deepEqual(render(detailed,impulse),soft);
  for (const n of [1,2,3]) {
    const pixels = new Uint32Array(n*n).fill(0xff998877);
    createGrade(n,n,true)(pixels,light);
    assert.ok(pixels.every(p => p>>>24 === 255));
  }
});
