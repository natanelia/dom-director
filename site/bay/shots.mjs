import {COURSE} from './map.mjs';
import {clamp, mix, smooth} from './projection.mjs';
import {bearing, createRun, distanceTo, GATE_RADIUS, skyCamera, skyView, viewFrom} from './simulation.mjs';

// The public player, editable Studio preview and renderer all sample this same
// path. Seeking is a pure projection, with no lap records, input or host work.
const opening = skyCamera(skyView());
const sky = [
  [opening.eye, opening.center, 18.6, 'sands'],
  [[-30, 195, -223], [612, 97, 82], 18.2, 'sands'],
  [[324, 344, -45], [634, 177, 117], 17.3, 'sands'],
  [[145, 103, -268], [476, 29, -208], 17.4, 'museum'],
  [[-98, 200, -112], [490, 65, -162], 18.2, 'museum'],
  [[-54, 140, -126], [570, 74, -40], 21, 'sands'],
  [opening.eye, opening.center, 18.6, 'sands'],
];

const skyControls = ['orbit', 'zoom', 'museum', 'labels', 'night', 'home'];
const runControls = ['throttle', 'steer', 'boost', 'view', 'assist', 'finish'];

// Explicit stock scenes keep their direction when an editor moves the cursor.
// A newly named or duplicated scene can also reuse a shot when all its visible
// cursor clips land on exactly one registered control. Ambiguity stays neutral.
const stock = {
  sky: new Set(skyControls.map(name => 'bay.sky.' + name)),
  run: new Set(runControls.map(name => 'bay.run.' + name)),
};
const destinations = new WeakMap();
export function shotForScene(kind, project, sceneId) {
  if (!Object.hasOwn(stock, kind)) return null;
  if (stock[kind].has(sceneId)) return sceneId;
  let byScene = destinations.get(project);
  if (!byScene) {
    byScene = new Map();
    for (const track of project.tracks) {
      if (!track.enabled || track.kind !== 'cursor') continue;
      for (const clip of track.clips) {
        const target = clip.keys.at(-1)?.target;
        const conflict = byScene.has(clip.sceneId) && byScene.get(clip.sceneId) !== target;
        byScene.set(clip.sceneId, conflict ? null : target);
      }
    }
    if (Object.isFrozen(project)) destinations.set(project, byScene);
  }
  const target = byScene.get(sceneId);
  return stock[kind].has(target) ? target : null;
}

// Share a velocity at each interior waypoint. Limit it by the shorter leg
// so the long approach cannot pull a close-up past its subject. Only the
// opening and closing frames ease to rest.
function flightPath(points) {
  const tangents = points.map((point, i) => {
    if (!i || i === points.length - 1) return [0, 0, 0];
    const incoming = point.map((v, j) => v - points[i-1][j]);
    const outgoing = point.map((v, j) => points[i+1][j] - v);
    const a = Math.hypot(...incoming), b = Math.hypot(...outgoing);
    if (!a || !b) return [0, 0, 0];
    const direction = incoming.map((v, j) => v/a + outgoing[j]/b);
    const scale = Math.min(a, b) / Math.max(1, Math.hypot(...direction));
    return direction.map(v => v * scale);
  });
  return (i, t) => points[i].map((v, j) =>
    mix(v, points[i+1][j], smooth(t)) +
    t * (1-t) * ((1-t) * tangents[i][j] - t * tangents[i+1][j]));
}
const flightEye = flightPath(sky.map(key => key[0]));
const flightFocus = flightPath(sky.map(key => key[1]));

function flightShot(index, fraction) {
  const [, , hour, place] = sky[index];
  const [, , nextHour, nextPlace] = sky[index + 1];
  const t = smooth(fraction);
  const blend = index >= 4 ? smooth((fraction - .16) / .68) : t;
  const labels = index === 3 ? fraction >= .25 : index === 4 || (index === 5 && fraction < .24);
  const focus = flightFocus(index, fraction);
  const eye = flightEye(index, fraction);
  // Clear the promenade while flying back from the SkyPark.
  if (index === 2) eye[1] += Math.sin(Math.PI * t) * 66;
  return {...viewFrom(eye, focus, t > .3 ? nextPlace : place, mix(hour, nextHour, blend), labels),
    time: (index + fraction) * 7};
}

// Closed Catmull–Rom curve through the gate centres, including the finish.
function coursePoint(progress) {
  const base = Math.floor(progress), t = progress - base;
  const at = i => COURSE[(base + i + COURSE.length) % COURSE.length];
  const a = at(-1), b = at(0), c = at(1), d = at(2);
  // Aim straight at the first gate on both sides of the start line.
  const tangent = COURSE[1].map((value, axis) => value - COURSE[0][axis]);
  const start = base % COURSE.length === 0;
  const end = (base + 1) % COURSE.length === 0;
  return b.map((v, i) => {
    const m0 = start ? tangent[i] : .5 * (c[i] - a[i]);
    const m1 = end ? tangent[i] : .5 * (d[i] - b[i]);
    return mix(v, c[i], smooth(t)) + t * (1-t) * ((1-t) * m0 - t * m1);
  });
}

// Invert distance along the spline, rather than advancing a fixed proportion
// of each bend per second. The speedometer and the wake now match the journey.
const samples = 64;
const distance = [0];
for (let i = 1; i <= COURSE.length * samples; i++) {
  distance.push(distance.at(-1) + distanceTo(coursePoint((i-1)/samples), coursePoint(i/samples)));
}

const speedKeys = [[0,0],[.9,0],[5.6,25],[12,38],[14.7,38],[16.5,56],
  [19.5,56],[21,38],[39.4,38],[41.8,0],[42,0]];
function speedAt(time) {
  let travel = 0;
  for (let i = 1; i < speedKeys.length; i++) {
    const [from, speed] = speedKeys[i-1], [end, target] = speedKeys[i];
    const t = clamp((time - from)/(end - from), 0, 1);
    const v = mix(speed, target, t);
    travel += (speed + v) * .5 * (end - from) * t;
    if (time <= end) return {travel, speed:v};
  }
  return {travel, speed:0};
}
const ratio = (distance.at(-1) + 7) / speedAt(42).travel;
function racePosition(time) {
  const {travel, speed} = speedAt(time);
  const metres = travel * ratio, total = distance.at(-1);
  const at = metres % total;
  let a = 0, b = distance.length - 1;
  while (b - a > 1) {
    const mid = (a + b) >> 1;
    if (distance[mid] <= at) a = mid;
    else b = mid;
  }
  const progress = (a + (at - distance[a]) / (distance[b] - distance[a])) / samples;
  return {p: progress + (metres >= total ? COURSE.length : 0), speed: speed * ratio};
}

function raceShot(index, fraction) {
  const time = (index + fraction) * 7;
  const {p, speed} = racePosition(time);
  const position = coursePoint(p);
  const before = coursePoint(p - .002), after = coursePoint(p + .002);
  const boost = smooth((time - 14.6) / .8) * (1 - smooth((time - 19) / 1.1));
  const bowAmount = smooth((time - 22) / 1.25) * (1 - smooth((time - 35.5) / 1.5));
  let gate = Math.floor(p) + 1;
  if (distanceTo(position, COURSE[gate % COURSE.length]) <= GATE_RADIUS) gate++;
  const done = gate > COURSE.length;
  return {
    ...createRun(), position, heading: bearing(before, after), speed, time,
    next: gate % COURSE.length, elapsed: done ? 0 : time,
    laps: done ? 1 : 0, validLap: time === 0,
    boosting: boost > .5, boostAmount: boost, energy: clamp(1 - (time - 14.6) * .135, .28, 1) +
      .72 * smooth((time - 20) / 7),
    bow: bowAmount > .5, bowAmount, assist: time >= 29.4, hour: 18.35 + smooth(time / 42) * .63,
  };
}

export function sampleShot(kind, sceneId, timeMs, durationMs, reduced = false) {
  const controls = kind === 'sky' ? skyControls : runControls;
  const index = controls.findIndex(name => sceneId === 'bay.' + kind + '.' + name);
  if (index < 0 || !(durationMs > 0)) return kind === 'sky' ? skyView() : createRun();
  const fraction = reduced ? (index === 0 ? 0 : .82) : clamp(timeMs / durationMs, 0, 1);
  return kind === 'sky' ? flightShot(index, fraction) : raceShot(index, fraction);
}
