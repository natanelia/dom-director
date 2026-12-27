import {COURSE} from './map.mjs';
import {bearing, GATE_RADIUS} from './simulation.mjs';
import {clamp} from './projection.mjs';

const cream = '#fff4db', coral = '#f35121', navy = '#112c40', foam = '#c2f5eb';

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
  for (const side of [-1,1]) {
    box(side*.57,y+.11,-.76,.81,.6,.53,cream);
    box(side*.57,y+.71,-.77,.71,.13,.49,'#b77851');
    box(side*.78,y-.67,-4.74,.6,.72,.61,navy);
    box(side*.78,y+.05,-4.74,.57,.055,.49,coral);
    box(side*1.22,y+.03,-2.65,.085,.075,2.5,navy);
    box(side*1.28,y+.04,-4.15,.09,.1,.28,side === 1 ? '#48eaca' : '#ff5230','lit');
    face([[side*1.15,y+.15,1.42],[side*1.15,y+.15,-1.2],
      [side*1.15,y+.73,.12],[side*1.15,y+.88,.83]],'#245268','steel');
  }
  face([[-1.15,y+.15,1.42],[1.15,y+.15,1.42],[1.15,y+.88,.83],[-1.15,y+.88,.83]],'#337d93','steel');
  box(0,y+.87,.84,2.38,.05,.085,cream);
}

function wake({face}, run) {
  const velocity = clamp(run.speed / 52, 0, 1);
  if (velocity < .04) return;
  for (const side of [-1,1]) {
    for (let i = 0; i < 28; i++) {
      const t = (i + run.time * 16) % 28 / 28;
      const x = side * (1.4 + t * (3.2 + 3*velocity) + .18 * Math.sin(9*i));
      const z = -1.4 - t * (13 + 23*velocity);
      const crest = .16 + (.35 + .15 * Math.sin(31*t)) * velocity * (1-t);
      face([[x,.05,z],[x+side*.29,crest,z-.54],[x+side*.42,.035,z-1.5]],
        i % 3 ? foam : '#68c6c8', 'lit');
      face([[x*.76,.04,z-1],[x*.68,crest*.74,z-1.65],[x*.8,.04,z-3.4]],
        run.boosting ? '#94fff4' : '#71cbd9');
    }
  }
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
  wake(boat, run);
  gate(faces, run.next, true);
  gate(faces, (run.next + 1) % COURSE.length, false);
  return faces;
}
