import {COURSE} from './map.mjs';
import {bearing, GATE_RADIUS} from './simulation.mjs';
import {clamp} from './projection.mjs';

const cream = '#fff4db', coral = '#f35121', navy = '#112c40';

// Local modelling axes are right, up and forward. Small moving meshes share
// exactly the same face contract as the fixed city, including the depth test.
function model(faces, [x, z], heading) {
  const c = Math.cos(heading), s = Math.sin(heading);
  const point = ([r, h, f]) => [x + c*r + s*f, h, z + s*r - c*f];
  function face(vertices, color, kind = 'solid') {
    faces.push({points: vertices.map(point), kind, color});
  }
  function box(r, y, f, w, h, d, color, kind) {
    const rect = level => [[r-w/2,level,f-d/2],[r+w/2,level,f-d/2],
      [r+w/2,level,f+d/2],[r-w/2,level,f+d/2]];
    const top = rect(y+h), base = rect(y);
    face(top, color, kind);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      face([top[i], top[j], base[j], base[i]], color, kind);
    }
  }
  return {face, box};
}

function hull({face, box}, run) {
  const lift = .08 * clamp(run.speed / 42, 0, 1) + .025 * Math.sin(run.time * 3);
  const y = 1 + lift;
  // Separate chines, gunwales and foredeck keep the silhouette crisp from
  // directly astern, from the bow and in the reflection below it.
  const ring = (width, height) => [
    [-1.32*width,height,-4.6], [1.32*width,height,-4.6], [1.58*width,height,-2.3],
    [1.5*width,height,1.3], [.9*width,height,3.58], [0,height,5.48],
    [-.9*width,height,3.58], [-1.5*width,height,1.3], [-1.58*width,height,-2.3],
  ];
  let base = ring(.65, -.16);
  for (const [width, level, color] of [[.93,y-.51,navy],[.97,y-.32,coral],[1,y-.1,cream],[1,y,navy]]) {
    const deck = ring(width, level);
    for (let i = 0; i < deck.length; i++) {
      const j = (i + 1) % deck.length;
      face([base[i],base[j],deck[j],deck[i]], color);
    }
    base = deck;
  }
  face(base, cream);
  face([[-.36,y+.01,1.2],[.36,y+.01,1.2],[0,y+.01,5.46]],coral);
  box(0,y+.005,-.35,2.31,.12,3.74,navy);
  box(0,y+.02,-3.32,2.1,.16,1.82,coral);
  box(0,y+.18,-3.32,.34,.02,1.8,cream);
  // Raised teak battens, twin seats and engine covers. Keep the stripes
  // attached to the hull so the water can reflect the livery at speed.
  for (const side of [-1,1]) {
    for (let i = 0; i < 4; i++) {
      box(side*(.29 + i*.21),y+.18,-3.32,.016,.009,1.75,'#af3821');
    }
    box(side*.57,y+.11,-.76,.81,.6,.53,cream);
    box(side*.57,y+.71,-.77,.71,.13,.49,'#b77851');
    box(side*.78,y-.67,-4.74,.6,.72,.61,navy);
    box(side*.78,y+.05,-4.74,.57,.055,.49,coral);
    box(side*.78,y-.35,-5.06,.54,.07,.04,'#8794a0','steel');
    box(side*.78,y-.17,-5.065,.42,.055,.05,'#ff6240','lit');
    box(side*.57,y+.19,-1.04,.64,.24,.035,'#d4a67e');
    box(side*.57,y+.5,-1.04,.74,.036,.04,'#ab7958');
    box(side*1.17,y+.105,-2.24,.044,.16,1.6,'#b2cad1','steel');
    box(side*.95,y+.10,1.76,.12,.1,.24,'#d9e5e5','steel');
    box(side*1.22,y+.03,-2.65,.085,.075,2.5,navy);
    box(side*1.28,y+.04,-4.15,.09,.1,.28,side === 1 ? '#48eaca' : '#ff5230','lit');
    face([[side*1.15,y+.15,1.42],[side*1.15,y+.15,-1.2],
      [side*1.15,y+.73,.12],[side*1.15,y+.88,.83]],'#245268','steel');
  }
  face([[-1.15,y+.15,1.42],[1.15,y+.15,1.42],[1.15,y+.88,.83],[-1.15,y+.88,.83]],'#337d93','steel');
  box(0,y+.17,.91,.05,.69,.085,'#c3dde7','steel');
  box(0,y+.87,.84,2.38,.05,.085,cream);
}

// Both water shaders sample this local boat frame. No particle history
// needs to be stored, advanced or replayed when the film seeks.
export function boatWake({position: [x,z], heading, speed}) {
  if (speed < .4) return null;
  return {pose:[x, z, Math.sin(heading), -Math.cos(heading)], power:clamp(speed / 38, 0, 1)};
}

function gate(faces, index, active) {
  const previous = COURSE[(index + COURSE.length - 1) % COURSE.length];
  const next = COURSE[(index + 1) % COURSE.length];
  const {box, face} = model(faces, COURSE[index], bearing(previous, next));
  const accent = active ? index === 0 ? '#ffd679' : '#54f3dc' : '#efd6a8';
  for (const side of [-1, 1]) {
    const x = side * GATE_RADIUS;
    box(x,0,0,2.8,1.1,2.8,navy);
    box(x,1.1,0,1.28,active ? 9 : 2.7,1.28,accent,'lit');
    if (active) {
      box(x,10.1,0,1.28,1.4,1.28,navy);
      box(x,11.5,0,1.28,2.7,1.28,accent,'lit');
      for (const h of [6,9]) {
        face([[x,h+1.45,0],[x-side*3,h,0],[x,h-1.45,0]],accent,'lit');
      }
    }
  }
  if (active) {
    box(0,14.2,0,2 * GATE_RADIUS + 1.3,.62,.46,accent,'lit');
    box(0,14.82,0,12,.86,.44,navy);
  }
}

export function raceFaces(run) {
  const faces = [], boat = model(faces, run.position, run.heading);
  hull(boat, run);
  gate(faces, run.next, true);
  gate(faces, (run.next + 1) % COURSE.length, false);
  return faces;
}
