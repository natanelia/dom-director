import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {compile, sampleVisual} from '../packages/core/src/index.js';
import {BAY_STORIES, BAY_TARGETS, createBaySample} from '../packages/studio/src/bay.js';
import {createBayTour, bayCamera} from '../site/model.mjs';
import {COURSE, LANDMARKS} from '../site/bay/map.mjs';
import {cameraBasis, projectPoint} from '../site/bay/projection.mjs';
import {skyCamera, skyView, fly, createRun, drive, inWater, boatCamera} from '../site/bay/simulation.mjs';
import {sampleShot, shotForScene} from '../site/bay/shots.mjs';
import {raceFaces} from '../site/bay/entities.mjs';
import {packGeometry, surfaceMap} from '../site/bay/gpu.mjs';
import {film} from '../site/bay/grade.mjs';
import {framing} from '../site/bay/graphics.mjs';
import {buildWorld} from '../site/bay/world.mjs';

test('the material tile is repeatable with unbiased slopes, varied roughness and sparse caustics', () => {
  const tile = surfaceMap();
  assert.equal(tile.byteLength, 256 * 256 * 4);
  assert.deepEqual(tile, surfaceMap());
  for (const channel of [0,1]) {
    const slope = tile.filter((_,i) => i%4 === channel);
    const average = slope.reduce((sum,x) => sum+x, 0) / slope.length;
    assert.ok(Math.abs(average - 127.5) < .5, String(average));
    assert.ok(slope.some(x => x < 64) && slope.some(x => x > 192));
  }
  const roughness = tile.filter((_,i) => i%4 === 2);
  assert.ok(roughness.some(x => x < 40) && roughness.some(x => x > 215));
  const bands = tile.filter((v,i) => i%4 === 3 && v > 80);
  assert.ok(bands.length>200 && bands.length<tile.length/32);
});

test('filmic exposure keeps black and separates nominal white from bright emitters', () => {
  assert.equal(film(0), 0);
  let previous = 0;
  for (let i=1; i<=384; i++) {
    const value = film(i/256);
    assert.ok(value > previous && value <= 1, String(value));
    previous = value;
  }
  assert.ok(film(1.4) - film(1) > .05);
  assert.ok(film(.05) > .025);
});

const near = (a,b,eps = 1e-6) => assert.ok(Math.abs(a-b) < eps, a + ' vs ' + b);
const fixture = name => JSON.parse(readFileSync(new URL('../examples/brief/' + name + '.json', import.meta.url)));
for (const kind of ['sky','run']) {
  const steps = BAY_STORIES[kind];
  test(kind + ' offers visual seeks in Watch, and real conditions only during practice', () => {
    const film = createBayTour(kind, steps, BAY_TARGETS[kind]);
    const practice = createBayTour(kind, steps, BAY_TARGETS[kind], true);
    for (const tour of [film, practice]) {
      assert.equal(compile(tour).ok, true);
      assert.ok(tour.scenes.every(s => s.cues.every(c => c.kind !== 'action')));
      assert.ok(tour.scenes.every(s => s.cues.every(c => c.at > 0)));
      assert.deepEqual(tour.scenes.map(s => s.narration.transcript), steps.map(s => s.text));
    }
    assert.ok(!film.scenes.some(s => s.cues.some(c => c.kind === 'gate')));
    assert.deepEqual(practice.scenes.map(s => s.cues.find(c => c.kind === 'gate')?.conditionRef), steps.map(s => s.id));
    assert.deepEqual(fixture(kind+'.host').catalog, BAY_TARGETS[kind]);
    const brief = fixture(kind+'.brief');
    assert.equal(brief.scenes.length, steps.length);
    const project = createBaySample(kind);
    for (const [index, {id, target, durationMs, line}] of brief.scenes.entries()) {
      assert.deepEqual({id,target,durationMs,line}, {id:steps[index].id,target:steps[index].target,
        durationMs:steps[index].durationMs,line:steps[index].text});
      const asset = project.assets[index].sample;
      assert.equal(asset, film.scenes[index].narration.audioAsset);
      const bytes = readFileSync(new URL('../site/' + film.assets[asset].uri, import.meta.url));
      assert.ok(bytes.length > 50000 && bytes.length <= 262144);
    }
  });

  test(kind + ' cinematography is continuous, seekable, retimeable and still under reduced motion', () => {
    let previous;
    for (const step of steps) {
      const at = (ms, reduced = false) => sampleShot(kind, step.id, ms, 7000, reduced);
      const camera = s => kind === 'run' ? boatCamera(s, s.bowAmount) : skyCamera(s);
      assert.deepEqual(at(5432), sampleShot(kind, step.id, 10864, 14000));
      assert.deepEqual(at(0,true), at(6999,true));
      const start = at(0);
      if (previous) {
        const a = camera(previous), b = camera(start);
        a.eye.forEach((v,i) => near(v,b.eye[i]));
        a.center.forEach((v,i) => near(v,b.center[i]));
        near(previous.hour, start.hour);
        near(a.fov, b.fov);
      }
      for (let ms = 0; ms <= 7000; ms += 50) {
        const state = at(ms), lens = camera(state);
        if (kind === 'run') {
          assert.ok(inWater(state.position), 'Route leaves water in ' + step.id);
          assert.ok(state.speed >= 0 && state.speed <= 66);
          assert.ok(state.energy >= 0 && state.energy <= 1);
        }
        for (const aspect of [320/490, 16/9, 21/9]) {
          const basis = cameraBasis(framing(lens, aspect));
          const p = projectPoint(basis, lens.center, 700*aspect, 700);
          near(p.x, 350*aspect);
          near(p.y, 350);
        }
      }
      previous = at(7000);
      assert.deepEqual(start, at(0));
    }
    if (kind === 'run') {
      assert.equal(previous.laps, 1);
      assert.equal(previous.best, null);
    }
  });
}

test('flight carries camera and focus velocity across every internal chapter', () => {
  const steps = BAY_STORIES.sky;
  const at = (step, ms) => skyCamera(sampleShot('sky', step.id, ms, step.durationMs));
  const velocity = (a, b) => b.map((value, i) => (value - a[i]) * 1000);
  for (let i = 1; i < steps.length; i++) {
    const previous = steps[i-1], next = steps[i];
    const before = at(previous, previous.durationMs - 1);
    const joint = at(next, 0), after = at(next, 1);
    for (const key of ['eye', 'center']) {
      const incoming = velocity(before[key], joint[key]);
      const outgoing = velocity(joint[key], after[key]);
      assert.ok(Math.hypot(...incoming) > 1, next.id + ' stops the ' + key);
      incoming.forEach((v, j) => near(v, outgoing[j], .1));
    }
  }
});

test('all eight aerial destinations are stable, bounded and explicitly selected', () => {
  for (const id of Object.keys(LANDMARKS)) {
    const initial = skyView(id);
    const close = fly(initial, {yaw: 1, tilt: 1000, zoom: -1000, forward:-10000});
    const far = fly(initial, {tilt:-100, zoom:1000, strafe:10000});
    assert.ok(close.distance >= 80 && far.distance <= 1700);
    for (const state of [initial, close, far]) {
      const camera = skyCamera(state);
      assert.ok(camera.eye[1] > 0);
      assert.ok(cameraBasis(camera).forward.every(Number.isFinite));
    }
    assert.deepEqual(initial, skyView(id));
  }
  assert.throws(() => skyView('nearest'), /Unknown/);
});

function advance(run, input, seconds, fps = 60) {
  let s = run;
  for (let t=0; t<fps*seconds; t++) s = drive(s, input, 1/fps);
  return s;
}
test('fixed substeps give the same lap order at 12, 30, 60 and 120 draws per second', () => {
  const run = {...createRun(), assist:true};
  for (const boost of [true,false]) {
    const input = {throttle:1, boost};
    const benchmark = advance(run, input, 90, 120);
    assert.equal(benchmark.laps, 2);
    assert.ok(benchmark.best > 0 && benchmark.best <= benchmark.last);
    for (const frequency of [12,30,60]) {
      const next = advance(run, input, 90, frequency);
      near(next.position[0], benchmark.position[0]);
      near(next.position[1], benchmark.position[1]);
      near(next.elapsed, benchmark.elapsed);
      assert.equal(next.next, benchmark.next);
      assert.equal(next.laps, benchmark.laps);
    }
  }
  assert.deepEqual(run, {...createRun(), assist:true}, 'caller state remains unchanged');
});
test('a partial film can be completed but cannot set a personal record', () => {
  const midway = sampleShot('run', 'bay.run.finish', 2000, 7000);
  assert.equal(midway.validLap, false);
  const finished = advance({...midway, assist:true}, {throttle:1}, 15);
  assert.equal(finished.laps, 1);
  assert.equal(finished.best, null);
  assert.ok(advance(finished, {throttle:1}, 40).best > 0);
});

test('braking reverses, boost refills, walls contain the hull and background gaps are capped', () => {
  const run = createRun();
  const sprint = advance(run, {boost:true, throttle:1}, 3);
  assert.ok(sprint.speed > 42 && sprint.energy < .25);
  assert.ok(advance(sprint, {throttle:-1}, 2).speed < 0);
  assert.equal(advance(sprint, {}, 9).energy, 1);
  let state = run, contacts = 0;
  for (let i=0; i<200; i++) {
    state = drive(state, {throttle:1}, .1);
    assert.ok(inWater(state.position));
    if (state.shore) contacts++;
  }
  assert.ok(contacts > 0);
  assert.deepEqual(drive(run, {throttle:1}, 50), drive(run, {throttle:1}, .2));
  assert.ok(!inWater([860,260]));
  assert.ok(COURSE.every(point => inWater(point)));
});
// Independently decode the interleaved WebGL attributes. Check each corner
// and the full triangle order, including shared vertices on the fan diagonals.
function checkPacked(faces, mesh) {
  const kinds = ['solid','glass','lit','park','road','light','roof','facade','steel','pool'];
  const f32 = new Float32Array(mesh.data.buffer), u16 = new Uint16Array(mesh.data.buffer);
  let vertex = 0, cursor = 0;
  for (const {points, color, kind, pitch} of faces) {
    const [dx,dy] = pitch || [kind === 'facade' ? 4 : 3.2, 3.5];
    for (let i = 1; i < points.length-1; i++) {
      assert.equal(mesh.indices[cursor++],vertex);
      assert.equal(mesh.indices[cursor++],vertex+i);
      assert.equal(mesh.indices[cursor++],vertex+i+1);
    }
    const rgb = parseInt(color.slice(1),16);
    for (const point of points) {
      const f = vertex * 8, b = vertex * 32;
      for (let j = 0; j < 3; j++) assert.equal(f32[f+j],Math.fround(point[j]));
      near(Math.hypot(f32[f+3],f32[f+4],f32[f+5]),1);
      assert.equal((mesh.data[b+24]<<16) | (mesh.data[b+25]<<8) | mesh.data[b+26],rgb);
      assert.equal(kinds[mesh.data[b+27]],kind);
      near(u16[b/2+14]/100,dx);
      near(u16[b/2+15]/100,dy);
      vertex++;
    }
  }
  assert.equal(mesh.count,cursor);
  assert.equal(mesh.vertices,vertex);
  assert.ok(mesh.data.byteLength+mesh.indices.byteLength < cursor*48*.6);
}

test('city geometry round-trips at both detail levels and retains full index range', () => {
  for (const detail of ['low', 'high']) {
    const {faces} = buildWorld({detail});
    const mesh = packGeometry(faces);
    assert.equal(mesh.indices.BYTES_PER_ELEMENT,detail === 'high' ? 4 : 2);
    checkPacked(faces,mesh);
    assert.throws(() => packGeometry([{...faces[0],pitch:[.005,3.5]}]), RangeError);
  }
});

test('boat and gate meshes reuse storage and retain finite geometry at all shot boundaries', () => {
  let storage;
  for (const step of BAY_STORIES.run) {
    const s = sampleShot('run', step.id, 3500, 7000);
    const faces = raceFaces(s);
    const mesh = packGeometry(faces,storage);
    assert.ok(mesh.vertices > 0);
    assert.ok(mesh.indices instanceof Uint16Array);
    checkPacked(faces,mesh);
    if (storage) {
      assert.equal(mesh.data,storage.data);
      assert.equal(mesh.indices,storage.indices);
    }
    storage = mesh;
  }
});

test('the pilot can rejoin the ordered course from each recessed waterfront', () => {
  for (const a of COURSE) for (const b of COURSE) {
    for (let i = 0; i <= 100; i++) {
      const t = i / 100;
      assert.ok(inWater([a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t], 22));
    }
  }
  for (const [position, next] of [
    [[-125,-356], 7], [[-130,-380], 0], [[509,-337], 1],
    [[-79,-188], 5], [[-164,-409], 7], [[531,-353], 8],
  ]) {
    assert.ok(inWater(position));
    for (const boost of [false,true]) {
      let state = {...createRun(), assist:true, position, next};
      for (let i=0; i<225 && state.next === next; i++) {
        state = drive(state, {throttle:1, boost}, .2);
        assert.ok(inWater(state.position));
      }
      assert.equal(state.next, (next+1)%COURSE.length);
      assert.equal(state.laps, Number(next === 0));
      assert.equal(state.via, null);
    }
  }
});

test('a custom scene inherits one explicit control destination and never guesses between two', () => {
  const sample = structuredClone(createBaySample('sky'));
  const track = sample.tracks.find(t => t.kind === 'cursor');
  const clip = track.clips[2];
  clip.sceneId = 'tour-stop';
  assert.equal(shotForScene('sky', sample, 'tour-stop'), 'bay.sky.museum');
  assert.equal(shotForScene('run', sample, 'tour-stop'), null);
  track.enabled = false;
  assert.equal(shotForScene('sky', sample, 'tour-stop'), null);
  assert.equal(shotForScene('sky', sample, 'bay.sky.labels'), 'bay.sky.labels');
  track.enabled = true;
  track.clips[1].sceneId = 'tour-stop';
  assert.equal(shotForScene('sky', sample, 'tour-stop'), null);
});

for (const kind of ['sky', 'run']) {
  test(kind + ' frames each instruction, eases back by its second phrase and stays wide during practice', () => {
    const steps = BAY_STORIES[kind];
    const {plan} = compile(createBayTour(kind, steps, BAY_TARGETS[kind]));
    const practice = createBayTour(kind, steps, BAY_TARGETS[kind], true);
    assert.ok(practice.scenes.every(scene => !scene.cues.some(c => c.kind === 'camera')));
    for (const step of steps) {
      const scene = plan.scenes[step.id];
      const [close, reveal] = scene.cues.filter(c => c.kind === 'camera');
      const cursor = scene.cues.find(c => c.kind === 'cursor');
      assert.equal(close.target, step.target);
      assert.equal(close.endMs, cursor.endMs);
      assert.ok(reveal.atMs - close.endMs >= 350);
      assert.equal(reveal.endMs, step.captions[1].startMs);
      for (const [width,height] of [[1280,600],[320,335],[575,320]]) {
        const box = {x:0, y:0, width, height};
        const bounds = {[step.target]:{space:'scene', rect:{x:width-92,y:height-54,width:82,height:44}}};
        const sample = (t, reduced = false) => bayCamera(sampleVisual(scene, t, bounds, box, {reduced}).camera, box);
        const peak = sample(close.endMs).scale;
        assert.ok(width > 600 ? peak >= 1.4 : peak > 1.1 && peak < 1.25);
        near(sample(close.endMs, true).scale, 1);
        near(sample(reveal.endMs).scale, 1);
        near(sample(scene.durationMs).scale, 1);
        let prev = 1;
        for (let t=0; t<=reveal.endMs; t+=10) {
          const {x,y,scale} = sample(t);
          assert.ok(x<=0 && y<=0 && x+width*scale>=width-.001 && y+height*scale>=height-.001);
          assert.ok(Math.abs(scale-prev)<.012);
          assert.ok(t<=reveal.atMs ? scale>=prev : scale<=prev);
          prev = scale;
        }
      }
    }
  });
}
