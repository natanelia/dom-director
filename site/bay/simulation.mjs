import {BASIN, COURSE, LANDMARKS} from './map.mjs';
import {clamp, mixPoint, radians} from './projection.mjs';

const VIEWS = {
  // Camera, focus. The same view is used by Home and the opening shot.
  sands: [[-60, 145, 55], [587, 78, 68]],
  museum: [[167, 98, -228], LANDMARKS.museum.point],
  helix: [[319, 115, -168], LANDMARKS.helix.point],
  flyer: [[365, 115, -390], LANDMARKS.flyer.point],
  gardens: [[1260, 143, -20], LANDMARKS.gardens.point],
  merlion: [[8, 26, -307], LANDMARKS.merlion.point],
  esplanade: [[27, 88, -284], LANDMARKS.esplanade.point],
  city: [[285, 160, 25], LANDMARKS.city.point],
};

export function viewFrom(eye, center, place, hour = 18.6, labels = false) {
  const [x, y, z] = eye.map((v, i) => v - center[i]);
  const distance = Math.hypot(x, y, z);
  return {place, hour, labels, yaw: Math.atan2(x, z), angle: Math.asin(y / distance),
    distance, center: [...center]};
}

export function skyView(place = 'sands', current = {}) {
  if (!Object.hasOwn(VIEWS, place)) throw Error('Unknown Marina Bay landmark.');
  return viewFrom(...VIEWS[place], place, current.hour, current.labels);
}

export function skyCamera({yaw, angle, distance, center}) {
  const radius = Math.cos(angle) * distance;
  return {
    eye: [center[0] + Math.sin(yaw) * radius, center[1] + Math.sin(angle) * distance,
      center[2] + Math.cos(yaw) * radius],
    center, fov: 41,
  };
}

/** All angles in radians, all distances in illustrated metres. */
export function fly(state, {yaw = 0, tilt = 0, zoom = 0, strafe = 0, forward = 0}) {
  const c = Math.cos(state.yaw), s = Math.sin(state.yaw);
  const [x, y, z] = state.center;
  return {
    ...state,
    yaw: (state.yaw + yaw) % (2 * Math.PI),
    angle: clamp(state.angle + tilt, radians(2), radians(82)),
    distance: clamp(state.distance * Math.exp(zoom), 80, 1700),
    center: [clamp(x + c * strafe - s * forward, -600, 1220), y,
      clamp(z - s * strafe - c * forward, -780, 590)],
  };
}

export const bearing = ([x, z], [tx, tz]) => Math.atan2(tx - x, z - tz);
export const angleDelta = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
export const distanceTo = ([x, z], [tx, tz]) => Math.hypot(tx - x, tz - z);

export function createRun(best = null) {
  return {
    position: [...COURSE[0]], heading: bearing(COURSE[0], COURSE[1]),
    speed: 0, energy: 1, boosting: false, charging: false, bow: false, assist: false,
    shore: 0, via: null, next: 1, elapsed: 0, laps: 0, last: null, best, validLap: true,
    remainder: 0, hour: 18.35, time: 0,
  };
}

// A seven-metre margin keeps the hull above the water even on a tight turn.
export function inWater([x, z], margin = 7) {
  let inside = false;
  let [ax, az] = BASIN.at(-1);
  for (const [bx, bz] of BASIN) {
    const dx = bx - ax, dz = bz - az;
    if ((az > z) !== (bz > z) && x < ax + (z - az) * dx / dz) inside = !inside;
    const u = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    if ((x - ax - u * dx) ** 2 + (z - az - u * dz) ** 2 < margin ** 2) return false;
    ax = bx;
    az = bz;
  }
  return inside;
}

export const GATE_RADIUS = 21;
const STEP = 1 / 120;
const GATES = COURSE.length;

function updateGate(s) {
  if (distanceTo(s.position, COURSE[s.next]) > GATE_RADIUS) return;
  if (s.next === 0) {
    s.laps++;
    // Continuing partway through a demonstration is a practice lap.
    if (s.validLap) {
      s.last = s.elapsed;
      s.best = Math.min(s.best ?? Infinity, s.last);
    }
    s.validLap = true;
    s.elapsed = 0;
  }
  s.via = null;
  s.next = (s.next + 1) % GATES;
}

// A pier can separate a boat from its next gate. On contact, rejoin the
// clear-water circuit via a visible gate. Every pair of circuit gates has
// a clear connecting lane. The detour never changes the scoring order.
function recoveryLane(position, next) {
  const [x,z] = position;
  let best = Infinity, via = null;
  for (let i = 0; i < GATES; i++) {
    const p = COURSE[i], length = distanceTo(position, p);
    const cost = length + distanceTo(p, COURSE[next]);
    if (length <= GATE_RADIUS || cost >= best) continue;
    const count = Math.ceil(length / 4);
    let clear = true;
    for (let j = 1; j < count; j++) {
      const t = j / count;
      if (!inWater([x+(p[0]-x)*t, z+(p[1]-z)*t], 7 + Math.min(9, j*.8))) {
        clear = false;
        break;
      }
    }
    if (clear) { best = cost; via = i; }
  }
  return via;
}

function integrate(s, {throttle = 0, turn = 0, boost = false}) {
  const guide = s.assist && !turn && throttle >= 0;
  if (!guide || (s.via !== null && distanceTo(s.position, COURSE[s.via]) <= GATE_RADIUS)) s.via = null;
  const target = COURSE[s.via ?? s.next];
  const delta = angleDelta(s.heading, bearing(s.position, target));
  const steering = guide ? clamp(delta * 3.5, -1, 1) : turn;
  const rate = (guide ? 2.5 : 1.78) - .008 * Math.abs(s.speed);
  s.heading = (s.heading + steering * STEP * rate) % (2 * Math.PI);
  s.boosting = boost && !s.charging && throttle >= 0;
  s.energy = clamp(s.energy + (s.boosting ? -.28 : .13) * STEP, 0, 1);
  if (s.energy === 0) s.charging = true;
  if (s.energy >= .32 || !boost) s.charging = false;
  const power = s.boosting ? 1 : throttle;
  // Slow for a sharp turn and allow a pivot before moving off the waterfront.
  const pivot = s.via !== null && Math.abs(delta) > .04;
  const limited = guide && power > 0 && (pivot || Math.abs(delta) > .5);
  const speed = limited ? (pivot || Math.abs(delta) > 1.1 ? 0 : 17) : power * (power < 0 ? 11 : s.boosting ? 62 : 42);
  const accel = power < 0 && s.speed > 0 ? 45 : limited ? 65 : power ? 20 : 10;
  s.speed += clamp(speed - s.speed, -accel * STEP, accel * STEP);
  s.time += STEP;
  s.shore = Math.max(0, s.shore - STEP);
  if (s.elapsed || s.speed) s.elapsed += STEP;
  if (s.speed === 0) return;
  const distance = s.speed * STEP;
  const position = [s.position[0] + Math.sin(s.heading) * distance,
    s.position[1] - Math.cos(s.heading) * distance];
  if (inWater(position)) {
    s.position = position;
    updateGate(s);
  } else {
    s.shore = 1;
    if (guide && power > 0) {
      s.via = recoveryLane(s.position, s.next);
      s.speed = 0;
    } else s.speed *= -.18;
  }
}

/** Fixed substeps make gate collection, acceleration and shore contact independent
 * of draw cadence. Discard long gaps so a suspended tab never jumps forward. */
export function drive(run, input, seconds) {
  const state = {...run};
  state.remainder += clamp(seconds, 0, .2);
  while (state.remainder + 1e-10 >= STEP) {
    integrate(state, input);
    state.remainder -= STEP;
  }
  return state;
}

export function boatCamera(run, bow = run.bow ? 1 : 0) {
  const {position: [x, z], heading} = run;
  const point = (distance, height) => [x + Math.sin(heading) * distance, height, z - Math.cos(heading) * distance];
  const chase = point(-17.8, 7.1);
  // Bring the chase camera in when the stern gets close to a wall.
  const nearWall = !inWater([chase[0], chase[2]], 2);
  return {
    eye: mixPoint(nearWall ? point(-5, 5) : chase, point(1.5, 2.45), bow),
    center: mixPoint(point(21, 2.25), point(38, 3.05), bow),
    fov: 60 + 5 * (run.boostAmount ?? Number(run.boosting)),
  };
}
