import {COURSE} from './map.mjs';
import {bearing, GATE_RADIUS} from './simulation.mjs';
import {clamp} from './projection.mjs';

const cream = '#fff4db', coral = '#f35121', navy = '#112c40', chrome = '#b4c9cf';
const sides = [-1, 1];

// Build in right, up, forward coordinates once. Neighbouring faces share
// transformed vertices, while each returned frame owns all its geometry.
function mesh(build) {
  const vertices = [], polygons = [], indices = new Map();
  function index(p) {
    const key = p.join(',');
    if (!indices.has(key)) {
      indices.set(key, vertices.length);
      vertices.push(p);
    }
    return indices.get(key);
  }
  function face(points, color, kind = 'solid') {
    polygons.push({ids:points.map(index), color, kind});
  }
  // Join matching cross sections. Each pair of corresponding edges is
  // parallel, keeping each strip planar for the software depth buffer.
  function skin(a, b, color, kind, closed = true) {
    const n = a.length;
    for (let i = 0; i < (closed ? n : n-1); i++) {
      const j = (i+1) % n;
      face([a[i],a[j],b[j],b[i]],color,kind);
    }
  }
  build(face,skin);
  return (faces, [x,z], heading, lift = 0) => {
    const c = Math.cos(heading), s = Math.sin(heading);
    const points = vertices.map(([r,h,f]) => [x + c*r + s*f, h + lift, z + s*r - c*f]);
    const at = i => points[i];
    for (const {ids,color,kind} of polygons) faces.push({points:ids.map(at),color,kind});
  };
}

// Longitudinal stations give the flared bow a rising sheer and a rounded
// shoulder at the stern. The last station clears the tip of the keel.
const stations = [
  [-4.53,1.17,.99], [-4.24,1.37,1.01], [-3.46,1.49,1.03],
  [-2.16,1.57,1.06], [.1,1.59,1.09], [1.64,1.45,1.15],
  [2.68,1.25,1.2], [3.65,.94,1.25], [4.55,.56,1.31],
  [5.16,.23,1.35], [5.48,.04,1.38],
];

function hull(face, skin) {
  for (const side of sides) {
    const rail = stations.map(([f,w,h]) => {
      const taper = Math.min(1,w);
      return [[-.53,-1.32],[-.15,-.56],[-.05,-.37],[0,-.12],[0,-.04],[-.14,0]]
        .map(([r,y]) => [side*(w + r*taper),h + y*taper,f]);
    });
    const finishes = [navy,coral,cream,navy,cream];
    for (let i = 1; i < rail.length; i++) {
      const a = rail[i-1], b = rail[i];
      for (let j = 0; j < finishes.length; j++) face([a[j],b[j],b[j+1],a[j+1]],finishes[j]);
      const [f,w,h] = stations[i], [prev,,ph] = stations[i-1];
      // The foredeck has a shallow crown and a pair of tapered racing stripes.
      if (i > 5) {
        const cross = ([z,r,y], edge) => {
          const rise = Math.min(1,r)*.11;
          const ledge = edge[5];
          const deck = t => [ledge[0]*t,y + rise*(1-t),z];
          return [deck(0),deck(.067),deck(.37),ledge];
        };
        const start = cross(stations[i-1],a), end = cross(stations[i],b);
        for (let j = 0; j < 3; j++) {
          // Split the compound curvature into triangles.
          const tint = j === 1 ? coral : cream;
          face([start[j],end[j],end[j+1]],tint);
          face([start[j],end[j+1],start[j+1]],tint);
        }
      } else {
        const width = Math.min(1.11,w*.72), before = Math.min(1.11,stations[i-1][1]*.72);
        const inner = [side*width,h,f], old = [side*before,ph,prev];
        face([a[5],old,inner,b[5]],cream);
        face([old,inner,[inner[0],.7,f],[old[0],.7,prev]],navy);
        face([[0,.7,prev],[old[0],.7,prev],[inner[0],.7,f],[0,.7,f]],'#263945');
      }
      // The keel rises out of the water toward the bow.
      if (i >= 7) {
        const keel = ([z,r,y]) => [0,y - 1.66*Math.min(1,r),z];
        const k = keel(stations[i]), l = keel(stations[i-1]);
        face([a[0],b[0],k],navy);
        face([a[0],k,l],navy);
      }
    }
    // Close the bulkhead below the raised foredeck.
    const [z,,height] = stations[5], edge = rail[5][5];
    face([[0,.7,z],[edge[0],.7,z],edge,[0,height+.11,z]],navy);
    for (const end of [rail[0],rail.at(-1)]) {
      for (let i = 1; i < end.length; i++) {
        const a = end[i-1], b = end[i];
        face([a,b,[0,b[1],b[2]],[0,a[1],a[2]]],finishes[i-1]);
      }
    }
    seat(face,side*.56);
    outboard(face,skin,side*.72);
    // Recessed cleats and red/green running lights at the gunwale.
    const r = side*1.31;
    face([[r,1.1,-2.01],[r+.06,1.1,-2.01],[r+.06,1.11,-1.36],[r,1.11,-1.36]],chrome,'steel');
    face([[side*1.15,1.157,1.33],[side*1.26,1.157,1.33],
      [side*1.25,1.17,1.62],[side*1.14,1.17,1.62]],side === 1 ? '#48eaca' : '#ff5230','lit');
  }
  // Quilted aft sun pad over a sloped teak transom.
  const stern = (width,y,z) => [[-width,y,z],[width,y,z]];
  const aft = stern(.92,1,-4.5), middle = stern(1.11,1.17,-3.95);
  const rim = stern(1.11,1.24,-2.02), lip = stern(1.11,.7,-1.81);
  skin(aft,middle,'#966040','solid',false);
  skin(middle,rim,'#b17b55','solid',false);
  skin(rim,lip,navy,'solid',false);
  const floor = ([x,,z]) => [x,.7,z];
  for (let i = 0; i < 2; i++) {
    face([aft[i],middle[i],floor(middle[i]),floor(aft[i])],'#966040');
    face([middle[i],rim[i],lip[i],floor(middle[i])],navy);
  }
  for (let i = -3; i <= 3; i++) {
    const strip = (r,w,y,z) => [[r-w,y,z],[r+w,y,z]];
    const row = (w,y,z) => strip(i*.297,w,y,z);
    const tint = i ? coral : cream;
    const back = row(.136,1.19,-3.9), top = row(.142,1.31,-3.68), end = row(.142,1.35,-2.24);
    skin(back,top,tint,'solid',false);
    skin(top,end,tint,'solid',false);
    skin(end,row(.136,1.24,-2.08),tint,'solid',false);
  }
  foredeck(face,skin);
  helm(face,skin);
}

function foredeck(face,skin) {
  // Stainless grab rails taper inward with the foredeck. Each support
  // penetrates the cambered surface so the rail stays seated in bow view.
  for (const side of sides) {
    const ring = (r,y,f) => [[-.021,0],[0,.023],[.021,0],[0,-.023]]
      .map(([x,h]) => [side*r+x,y+h,f]);
    const a = ring(.81,1.34,3.2), b = ring(.49,1.4,4.17);
    skin(ring(.87,1.2,3),a,chrome,'steel');
    skin(a,b,chrome,'steel');
    skin(b,ring(.45,1.28,4.31),chrome,'steel');
  }
  // Anchor cleat on a dark, recessed backing plate.
  const rim = (r,y,d) => [[-r,y,4.59-d],[r,y,4.59-d],[r,y,4.59+d],[-r,y,4.59+d]];
  const base = rim(.15,1.39,.078);
  skin(rim(.18,1.34,.101),base,navy);
  face(base,navy);
  const top = rim(.173,1.49,.035);
  skin(rim(.061,1.39,.037),rim(.061,1.44,.037),chrome,'steel');
  skin(rim(.154,1.44,.035),top,chrome,'steel');
  face(top,cream,'steel');
}

// Outboard cowls taper both toward the skeg and toward the top cap.
// A flat aft section carries the cooling slots and narrow running light.
function outboard(face,skin,r) {
  const band = (h,scale) => [[-.23,-.5],[.23,-.5],[.34,-.33],[.34,.26],
    [.2,.42],[-.2,.42],[-.34,.26],[-.34,-.33]].map(([x,z]) => [r+x*scale,h,-4.86+z*scale]);
  let last = band(-.19,.54);
  for (const [y,w,tint] of [[.69,.91,'#132937'],[1.18,1,navy],[1.27,.97,coral],[1.42,.72,'#405364']]) {
    const ring = band(y,w);
    skin(last,ring,tint);
    last = ring;
  }
  face(last,'#263f4c','steel');
  for (const h of [.77,.88,1.02]) {
    const z = -5.326 - .093*(h-.69);
    face([[r-.17,h,z],[r+.17,h,z],[r+.17,h+.05,z-.005],[r-.17,h+.05,z-.005]],
      h === 1.02 ? '#ff683d' : '#768a98',h === 1.02 ? 'lit' : 'steel');
  }
}

function seat(face,r) {
  // Tapered bucket shells with a contrasting inset and raised headrest.
  const profile = [[-.38,1.05],[-.41,1.48],[-.31,1.75],[-.2,1.9],
    [.2,1.9],[.31,1.75],[.41,1.48],[.38,1.05]];
  const shell = (depth,scale) => profile.map(([x,y]) => [r+x*scale,y,depth-.22*(y-1)]);
  const front = shell(-.68,.87), back = shell(-1.02,1);
  face(front,'#b27142');
  face(back,cream);
  for (let i = 0; i < front.length; i++) {
    const j = (i+1) % front.length;
    face([front[i],front[j],back[j]],cream);
    face([front[i],back[j],back[i]],cream);
  }
  const trim = (width,y) => [[r-width,y,-1.035-.22*(y-1)],[r+width,y,-1.035-.22*(y-1)]];
  face([...trim(.28,1.18),...trim(.23,1.67).reverse()],'#9d6041');
  face([...trim(.2,1.73),...trim(.16,1.84).reverse()],navy);
  face([[r-.39,1.06,-.96],[r+.39,1.06,-.96],[r+.4,1.11,-.06],[r-.4,1.11,-.06]],'#c5885d');
  face([[r-.36,.7,-1],[r+.36,.7,-1],[r+.36,1.06,-1],[r-.36,1.06,-1]],navy);
}

function helm(face,skin) {
  // Wrap the tinted windscreen around the cockpit. The steel shader
  // reflects sky without the office window grid of architectural glass.
  const arc = [[-1.23,-.84],[-1.22,.75],[-.95,1.29],[-.49,1.52],
    [0,1.57],[.49,1.52],[.95,1.29],[1.22,.75],[1.23,-.84]];
  const rim = (h,inset,rake) => arc.map(([x,z]) => [x*inset,h,z-rake]);
  const bottom = rim(1.07,1,0), crest = rim(1.89,.92,.57);
  for (const i of [0,8]) {
    crest[i][1] = 1.2;
    crest[i][2] = -.99;
  }
  const cap = crest.map(([x,y,z]) => [x,y+.05,z]);
  for (let i = 0; i < arc.length-1; i++) {
    const tint = Math.abs(i-3.5) > 2 ? '#174058' : '#33758a';
    face([bottom[i],bottom[i+1],crest[i+1]],tint,'steel');
    face([bottom[i],crest[i+1],crest[i]],tint,'steel');
  }
  skin(crest,cap,chrome,'steel',false);
  for (const i of [1,4,7]) {
    const [x,y,z] = crest[i], [u,v,w] = bottom[i];
    face([[x-.03,y,z-.02],[x+.03,y,z-.02],[u+.03,v,w-.02],[u-.03,v,w-.02]],chrome,'steel');
  }
  face([[-1.1,.7,.51],[1.1,.7,.51],[1.1,1.35,.3],[-1.1,1.35,.3]],navy);
  face([[-1.1,1.35,.3],[1.1,1.35,.3],[.99,1.19,1.6],[-.99,1.19,1.6]],'#56606a');
  const dial = (x,y,z,r) => Array.from({length:8},(_,i) => {
    const a = Math.PI*i/4;
    return [x+r*Math.cos(a),y+r*Math.sin(a),z-r*.35*Math.sin(a)];
  });
  for (const x of [.32,.55,.78]) {
    face(dial(x,1.25,.31,.089),chrome,'steel');
    face(dial(x,1.25,.296,.06),'#40afc4','lit');
  }
  const wheel = dial(.55,1.24,.04,.214);
  face([[.51,1.24,.04],[.59,1.24,.04],[.59,1.15,.43],[.51,1.15,.43]],navy);
  face([[.55,1.2,.04],[.55,1.28,.04],[.55,1.19,.43],[.55,1.11,.43]],navy);
  skin(wheel,dial(.55,1.24,.04,.171),navy);
  face(dial(.55,1.24,.035,.064),chrome,'steel');
  for (const i of [0,4,6]) {
    const [x,y,z] = wheel[i];
    face([[.518,1.27,.03],[.582,1.21,.03],[x,y,z]],chrome,'steel');
  }
}

// Both water shaders sample this local boat frame. No particle history
// needs to be stored, advanced or replayed when the film seeks.
export function boatWake({position: [x,z], heading, speed}) {
  if (speed < .4) return null;
  return {pose:[x, z, Math.sin(heading), -Math.cos(heading)], power:clamp(speed / 38, 0, 1)};
}

// Tapered navigation buoys carry the illuminated race pylons. The openings
// are centred on the exact radius used by the simulator for gate credit.
function gate(face,skin,active,accent) {
  for (const side of sides) {
    const x = side * GATE_RADIUS;
    const band = (h,r) => Array.from({length:active ? 8 : 6},(_,i) => {
      const a = (i+.5) * Math.PI * 2 / (active ? 8 : 6);
      return [x + r*Math.cos(a),h,r*Math.sin(a)];
    });
    let last = band(-.2,1.22);
    const layers = active ? [
      [.58,1.68,navy], [.88,1.59,accent,'lit'], [1.55,.94,navy], [2,.82,chrome,'steel'],
      [9.6,.52,accent,'lit'], [10.8,.5,navy], [14.2,.36,accent,'lit'],
    ] : [[.8,1.3,navy],[1.47,.68,accent,'lit'],[3.42,.4,navy],[4,.32,accent,'lit']];
    for (const [y,r,tint,kind] of layers) {
      const rim = band(y,r);
      skin(last,rim,tint,kind);
      last = rim;
    }
    face(last,accent,'lit');
    if (!active) continue;
    for (const h of [6,9]) {
      const arrow = (offset,y) => [x-side*offset,h+y,0];
      for (const sign of sides) {
        face([arrow(.3,sign*1.68),arrow(3.48,0),arrow(2.06,0),arrow(.3,sign*.77)],accent,'lit');
      }
    }
  }
  if (!active) return;
  // A shallow swept light bar and short checkered pennant across the apex.
  const rail = [[-GATE_RADIUS,14],[-GATE_RADIUS*.6,15.1],[0,15.48],
    [GATE_RADIUS*.6,15.1],[GATE_RADIUS,14]];
  const strip = (height,z) => rail.map(([x,y]) => [x,y+height,z]);
  const back = strip(0,-.27), front = strip(0,.27), top = strip(.68,0);
  skin(back,top,accent,'lit',false);
  skin(front,top,accent,'lit',false);
  skin(back,front,navy,'solid',false);
  for (let i = 0; i < 12; i++) {
    const x = i-6;
    for (let j = 0; j < 2; j++) {
      const y = 15.92 + j*.8;
      face([[x,y,0],[x+1,y,0],[x+1,y+.8,0],[x,y+.8,0]],(i+j)%2 ? cream : navy);
    }
  }
}

let vessel, approach, checkpoint, finish;
export function raceFaces(run) {
  vessel ??= mesh(hull);
  approach ??= mesh((face,skin) => gate(face,skin,false,'#efd6a8'));
  checkpoint ??= mesh((face,skin) => gate(face,skin,true,'#54f3dc'));
  finish ??= mesh((face,skin) => gate(face,skin,true,'#ffd679'));
  const faces = [];
  const lift = .08 * clamp(run.speed / 42, 0, 1) + .025 * Math.sin(run.time * 3);
  vessel(faces,run.position,run.heading,lift);
  function marker(draw,index) {
    const previous = COURSE[(index + COURSE.length - 1) % COURSE.length];
    const next = COURSE[(index + 1) % COURSE.length];
    draw(faces,COURSE[index],bearing(previous,next));
  }
  marker(run.next ? checkpoint : finish,run.next);
  marker(approach,(run.next + 1) % COURSE.length);
  return faces;
}
