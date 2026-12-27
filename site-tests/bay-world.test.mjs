import test from 'node:test';
import assert from 'node:assert/strict';
import {BASIN, COURSE, LANDMARKS} from '../site/bay/map.mjs';
import {buildWorld, QUAY_SIZE, QUAY_SPACING, quayLighting, sampleQuayLighting} from '../site/bay/world.mjs';

const materials = new Set(['solid','glass','lit','park','road','light','roof','facade','steel','pool']);
const subtract = (a, b) => a.map((v, i) => v - b[i]);
const cross = ([a,b,c], [x,y,z]) => [b*z-c*y, c*x-a*z, a*y-b*x];
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];

// A convex face containing a corner of the track or spanning the water between
// two gates can be much larger than the route itself. Check the entire face,
// including its interior. The normal of a vertical wall projects to an edge.
function nearFace(x, z, points) {
  let left = false, right = false;
  for (let j = 0; j < points.length; j++) {
    const [u, , v] = points[j], [a, , b] = points[(j + 1) % points.length];
    const dx = a - u, dz = b - v, rx = x - u, rz = z - v;
    const turn = rx * dz - rz * dx;
    if (turn > 0) left = true;
    if (turn < 0) right = true;
    const t = Math.max(0, Math.min(1, (rx * dx + rz * dz) / (dx * dx + dz * dz || 1)));
    if ((rx - t * dx) ** 2 + (rz - t * dz) ** 2 < 20 ** 2) return true;
  }
  return left !== right;
}

function insideBasin(x, z) {
  let inside = false;
  for (let j = 0; j < BASIN.length; j++) {
    const [a,b] = BASIN[j], [u,v] = BASIN[(j+1) % BASIN.length];
    const dx = u - a, dz = v - b;
    const t = Math.max(0, Math.min(1, ((x-a) * dx + (z-b) * dz) / (dx*dx + dz*dz)));
    if (Math.hypot(x-a-t*dx, z-b-t*dz) < .2) return false; // Seawall trim
    if ((b > z) !== (v > z) && x < a + dx * (z-b) / dz) inside = !inside;
  }
  return inside;
}

// Project coplanar faces along the dominant normal. Touching along a seam is
// expected. Positive-area overlaps of different materials compete for depth.
function sharesInterior(a, b) {
  function separated(p, q) {
    return p.some(([x,y], i) => {
      const [u,v] = p[(i+1) % p.length];
      const project = ([s,t]) => s*(v-y) - t*(u-x);
      const m = p.map(project), n = q.map(project);
      return Math.max(...n) <= Math.min(...m)+1e-5 || Math.max(...m) <= Math.min(...n)+1e-5;
    });
  }
  return !separated(a,b) && !separated(b,a);
}

function checkLayers(faces) {
  const planes = new Map();
  for (const {points,color,kind} of faces) {
    const [a,b,c] = points;
    const n = cross(subtract(b,a),subtract(c,a));
    const axis = n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)));
    const scale = Math.hypot(...n) * Math.sign(n[axis]);
    const normal = n.map(v => v / scale);
    const key = [...normal,dot(normal,a)].map(v => Math.round(v*1e5)).join(',');
    const polygon = points.map(p => p.filter((_,i) => i !== axis));
    const xs = polygon.map(p => p[0]), ys = polygon.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const group = planes.get(key) || [];
    for (const other of group) {
      if (color === other.color && kind === other.kind) continue;
      if (x0 >= other.x1 || x1 <= other.x0 || y0 >= other.y1 || y1 <= other.y0) continue;
      assert.ok(!sharesInterior(polygon,other.polygon), 'overlapping materials near ' + a);
    }
    group.push({polygon,x0,x1,y0,y1,color,kind});
    planes.set(key,group);
  }
}

for (const detail of ['low', 'high']) {
  const {faces} = buildWorld({detail});
  test(detail + ' mesh is deterministic, bounded and safe for both rasterizers', () => {
    assert.ok(faces.length <= (detail === 'low' ? 3600 : 32000));
    assert.deepEqual(faces, buildWorld({detail}).faces);
    for (const {points, color, kind, pitch} of faces) {
      assert.match(color, /^#[0-9a-f]{6}$/);
      assert.ok(materials.has(kind));
      if (pitch) assert.ok(pitch.length === 2 && pitch.every(value => Number.isFinite(value) && value > 0));
      assert.ok(points.length >= 3 && points.length <= 12);
      assert.ok(points.every(p => p.length === 3 && p.every(Number.isFinite)));
      const normal = cross(subtract(points[1], points[0]), subtract(points[2], points[0]));
      const size = Math.hypot(...normal);
      assert.ok(size > 1e-7, 'nonzero area');
      for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length], c = points[(i + 2) % points.length];
        assert.ok(Math.abs(dot(subtract(a, points[0]), normal)) < 1e-6 * size, 'planar face');
        assert.ok(dot(cross(subtract(b, a), subtract(c, a)), normal) > 0, 'convex face');
      }
    }
  });

  test(detail + ' contrasting materials do not overlap on the same plane', () => checkLayers(faces));

  test(detail + ' model keeps water clear around all nine sailing legs', () => {
    const low = faces.filter(({points}) => points.some(p => p[1] < 12)).map(({points}) => {
      const xs = points.map(p => p[0]), zs = points.map(p => p[2]);
      return {points, x0: Math.min(...xs)-20, x1: Math.max(...xs)+20, z0: Math.min(...zs)-20, z1: Math.max(...zs)+20};
    });
    for (let i = 0; i < COURSE.length; i++) {
      const [u,v] = COURSE[i], [a,b] = COURSE[(i + 1) % COURSE.length];
      const steps = Math.ceil(Math.hypot(a-u,b-v) / 5);
      for (let j = 0; j <= steps; j++) {
        const x = u + (a - u) * j / steps, z = v + (b - v) * j / steps;
        const blocked = low.some(f => f.x0 < x && x < f.x1 && f.z0 < z && z < f.z1 && nearFace(x,z,f.points));
        assert.ok(!blocked, 'clear water at ' + [x,z]);
      }
    }
  });

  test(detail + ' quays, buildings and bridge foundations stay outside the basin', () => {
    for (const {kind, points} of faces) {
      if (kind === 'lit') continue; // The Merlion fountain arcs over the water.
      for (const [x, y, z] of points) {
        if (y < 4 && x > -234 && x < 551 && z > -486 && z < 398) {
          assert.ok(!insideBasin(x, z), 'unexpected obstacle at ' + [x, y, z]);
        }
      }
    }
  });

  test(detail + ' retains the skyline, all viewpoints and the rooftop pool', () => {
    const vertices = faces.flatMap(face => face.points);
    for (const {point: [x,y,z], name} of Object.values(LANDMARKS)) {
      assert.ok(vertices.some(([a,h,b]) => h >= y && Math.hypot(a - x, b - z) < 65), name);
    }
    const [x, , z] = LANDMARKS.sands.point;
    const towerFronts = faces.filter(f => f.kind === 'glass' &&
      f.points.some(([a,h,b]) => h > 180 && Math.hypot(a-x,b-z) < 150) &&
      f.points.some(([,h]) => h < 10));
    assert.equal(towerFronts.length, 3);
    const pool = faces.find(f => f.kind === 'pool' && f.points.every(([,h]) => h > 190));
    assert.ok(pool && pool.points.some(p => Math.hypot(...subtract(p, pool.points[0])) >= 145));
  });
}

test('light pools follow low fixtures, preserve a dark border and ignore high beacons', () => {
  const x = 43.5, z = -22.5;
  const lamp = y => ({kind: 'light', points: [[x-1,y,z], [x-1,y+1,z], [x+1,y+1,z], [x+1,y,z]]});
  const lit = {kind:'lit', points:[[8,3,35], [8,3.5,35], [80,3.5,35], [80,3,35]]};
  const map = quayLighting([lamp(7),lit]);
  const cell = v => Math.floor(QUAY_SIZE/2 + v/QUAY_SPACING);
  const at = (x,z) => map[cell(z)*QUAY_SIZE + cell(x)];
  assert.equal(map.length, QUAY_SIZE ** 2);
  assert.equal(at(x,z),255);
  assert.ok(at(x+3,z)>at(x+9,z) && at(x+9,z)>at(x+15,z));
  assert.equal(at(x+3,z), at(x-3,z));
  assert.equal(at(x+18,z),0);
  for (let d=15; d<75; d+=3) assert.ok(at(d,35)>0);
  assert.deepEqual(map, quayLighting([lit,lamp(7),lamp(100)]));
  assert.equal(quayLighting([lamp(100)]).some(Boolean),false);
  const border = lamp(7);
  for (const point of border.points) point[2] = -QUAY_SPACING*QUAY_SIZE/2;
  const edge = quayLighting([border]);
  assert.ok(edge.some(Boolean));
  assert.equal(edge.slice(0,QUAY_SIZE).some(Boolean),false);
  assert.equal(edge.slice(-QUAY_SIZE).some(Boolean),false);
});

test('the light field fades across a dark cell and clamps outside its border', () => {
  const field = new Uint8Array(QUAY_SIZE ** 2);
  field[17*QUAY_SIZE + 23] = 192;
  assert.equal(sampleQuayLighting(field,23.5,17.5),192);
  assert.equal(sampleQuayLighting(field,24.25,17.5),48);
  assert.equal(sampleQuayLighting(field,24.25,16.75),12);
  assert.equal(sampleQuayLighting(field,24.5,17.5),0);
  for (const x of [-1,0,.25,.5,QUAY_SIZE-.5,QUAY_SIZE-.1,QUAY_SIZE,QUAY_SIZE+1]) {
    assert.equal(sampleQuayLighting(field,x,17.5),0);
    assert.equal(sampleQuayLighting(field,23.5,x),0);
  }
});
