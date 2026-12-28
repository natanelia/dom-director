/**
 * An original miniature of the bay, in local metres. Both renderers consume
 * the same opaque surfaces. The lower detail pass keeps the large silhouettes.
 */
import {BASIN} from './map.mjs';
import {landmarks} from './landmarks.mjs';

const TAU = 2 * Math.PI;
const ground = 2.8;

// A plan coordinate system. Positive local z is to the right of local x on
// the map. Keep heights absolute so adjoining buildings share their datum.
function frame(x, z, angle = 0) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return (u, y, v) => [x + c * u - s * v, y, z + s * u + c * v];
}

function geometry(high) {
  const faces = [];
  function face(points, color, kind = 'solid', pitch) {
    const surface = {points, color, kind};
    if (pitch) surface.pitch = pitch;
    faces.push(surface);
  }

  // Twisted skins, such as the museum's curving petals, are triangle pairs.
  function skin(a, b, c, d, color, kind) {
    face([a, b, c], color, kind);
    face([a, c, d], color, kind);
  }

  function wall(p, x0, z0, x1, z1, base, top, color, kind, pitch) {
    face([p(x0, base, z0), p(x0, top, z0), p(x1, top, z1), p(x1, base, z1)], color, kind, pitch);
  }

  function deck(p, x, z, y, w, d, color, kind) {
    const a = x - w / 2, b = x + w / 2, l = z - d / 2, r = z + d / 2;
    face([p(a, y, l), p(a, y, r), p(b, y, r), p(b, y, l)], color, kind);
  }

  function block(p, x, z, base, top, w, d, color, kind, roof, pitch) {
    const a = x - w / 2, b = x + w / 2, l = z - d / 2, r = z + d / 2;
    wall(p, a, l, b, l, base, top, color, kind, pitch);
    wall(p, b, l, b, r, base, top, color, kind, pitch);
    wall(p, b, r, a, r, base, top, color, kind, pitch);
    wall(p, a, r, a, l, base, top, color, kind, pitch);
    deck(p, x, z, top, w, d, roof || color, roof ? 'roof' : kind === 'lit' ? kind : 'solid');
  }

  function drum(p, x, z, base, top, radius, upper, color, kind, n = high ? 12 : 6, aspect = 1) {
    const rim = [];
    const point = (i, y, r) => p(x + r * Math.cos(i * TAU / n), y, z + r * aspect * Math.sin(i * TAU / n));
    for (let i = 0; i < n; i++) {
      const a = point(i, base, radius), b = point(i + 1, base, radius);
      const c = point(i + 1, top, upper), d = point(i, top, upper);
      face([a, d, c, b], color, kind);
      rim.push(d);
    }
    // Both renderers consume convex polygons of up to twelve vertices.
    for (let i = 1; i < n - 1; i += 10) {
      face([rim[0], ...rim.slice(i, i + 11)].reverse(), color, kind === 'glass' ? 'roof' : kind);
    }
  }

  // Fine wires need a silhouette in both viewing axes. Reserve a full
  // three-sided cross section for the wider girders and columns.
  function beam(a, b, width, color, kind = 'steel') {
    const [x, y, z] = b.map((v, i) => v - a[i]);
    const h = Math.hypot(x, z), length = Math.hypot(h, y);
    const u = h ? [-z / h, 0, x / h] : [1, 0, 0];
    const v = h ? [-x * y / (h * length), h / length, -z * y / (h * length)] : [0, 0, 1];
    const shift = (point, i) => point.map((k, j) => k + width * .6 *
      (Math.cos(i) * u[j] + Math.sin(i) * v[j]));
    if (!high || width <= .56) {
      const start = h > Math.abs(y) ? Math.PI / 2 : 0;
      for (let j = 0; j < (high ? 2 : 1); j++) {
        const r = start + j * Math.PI / 2;
        face([shift(a, r), shift(a, r + Math.PI), shift(b, r + Math.PI), shift(b, r)], color, kind);
      }
      return;
    }
    for (let i = 0; i < 3; i++) {
      const lo = i * TAU / 3, hi = (i + 1) * TAU / 3;
      face([shift(a, lo), shift(a, hi), shift(b, hi), shift(b, lo)], color, kind);
    }
  }

  // The same closed, shaded crown works for street trees and overlapping
  // groves. Inclined sprays break up its outline from above and at boat level.
  const spray = [[-1,-.12],[-.69,.54],[.07,.73],[.76,.46],[1,-.15],[.36,-.56],[-.55,-.48]];
  const lobe = [[-1,-.12],[-.48,.58],[.46,.66],[1,-.15],[.05,-.57]];
  function canopy(p, x, z, bottom, top, width, depth, tint) {
    const [east, , south] = p(x, 0, z);
    const phase = Math.sin(east * 4.3 + south * 1.7) * Math.PI;
    const height = top - bottom;
    const point = (u, v, t) => p(x + u * width, bottom + t * height, z + v * depth);
    const trunk = point(0, 0, 0), tip = point(.19*Math.sin(phase), .18*Math.cos(phase), 1);
    const ring = Array.from({length:4}, (_, i) => {
      const a = phase + i * TAU / 4;
      return point(.88*Math.cos(a), .88*Math.sin(a), .43 + .1*Math.sin(3*a));
    });
    for (let i = 0; i < 4; i++) {
      const a = ring[i], b = ring[(i+1) % 4];
      face([trunk, a, b], '#284f40', 'park');
      face([a, tip, b], tint, 'park');
    }
    for (let i = 0; i < 5; i++) {
      const a = phase + i * TAU / 5, c = Math.cos(a), s = Math.sin(a);
      const r = .53 + .14*Math.cos(3*a), y = .53 + .19*Math.sin(2*a);
      const color = i % 2 ? tint : y < .5 ? '#356346' : '#73924c';
      face(lobe.map(([u,v]) => {
        const reach = r + v*.49;
        return point(reach*c - .62*u*s, reach*s + .62*u*c, y + .47*v);
      }), color, 'park');
    }
  }

  function tree(p, x, z, base, h, tint = '#4c805b') {
    const crown = base + h * .57;
    if (!high) {
      wall(p, x - .3, z - .16, x + .3, z - .16, base, crown, '#655543');
      const phase = 2*Math.sin(x+z);
      for (const a of [phase, phase + Math.PI/2]) {
        const dx = h*.49*Math.cos(a), dz = h*.49*Math.sin(a);
        face(spray.map(([u,v]) => p(x+dx*u,base+h*(.71+.37*v),z+dz*u)), tint, 'park');
      }
      return;
    }
    beam(p(x, base, z), p(x, crown, z), h * .055, '#775841', 'solid');
    canopy(p, x, z, base + .39*h, base + h, .54*h, .48*h, tint);
  }

  return {faces, high, frame, face, skin, wall, deck, block, drum, beam, tree, canopy};
}

// Clip convex ears from each bank, never span a river or the playable basin.
function land({face}, outline, color) {
  const ring = outline.slice();
  const turn = ([x, z], [a, b], [c, d]) => (a - x) * (d - z) - (b - z) * (c - x);
  while (ring.length >= 3) {
    const cut = ring.findIndex((b, i) => {
      const a = ring[(i + ring.length - 1) % ring.length], c = ring[(i + 1) % ring.length];
      if (turn(a, b, c) >= 0) return false;
      if (ring.some(q => q !== a && q !== b && q !== c &&
        turn(a, b, q) <= 0 && turn(b, c, q) <= 0 && turn(c, a, q) <= 0)) return false;
      face([a, b, c].map(([x, z]) => [x, ground, z]), color, 'park');
      return true;
    });
    if (cut === -1) throw new Error('Invalid bay shoreline');
    ring.splice(cut, 1);
  }
}

function waterfront(g) {
  const {high, wall, deck, beam, tree} = g;
  // The Singapore River opens west and the reservoir continues northeast.
  const north = [[-2420,-453],[-635,-425],[-420,-391],...BASIN.slice(0, 8),
    [687,-416],[990,-390],[1330,-560],[2050,-1100],[2460,-1560],[2460,-2420],[-2420,-2420]];
  const south = [[1490,-22],[865,-164],[660,-230],...BASIN.slice(9),
    [-240,-289],[-590,-336],[-2420,-350],[-2420,2440],[950,2440],[1250,980],[1630,470]];
  land(g, north, '#778875');
  land(g, south, '#738674');
  land(g, [[1580,-360],[1770,20],[1900,450],[1730,1020],[1710,2270],[1440,2970],
    [2120,3840],[4150,3150],[4420,30],[3300,-1590],[2520,-1100],[2140,-903],[1850,-640]], '#5a8266');
  for (const bank of [north, south]) {
    for (let i = 1; i < bank.length - 4; i++) {
      const [x, z] = bank[i - 1], [a, b] = bank[i];
      const p = frame(x, z, Math.atan2(b - z, a - x)), length = Math.hypot(a - x, b - z);
      wall(p, length, 0, 0, 0, -1, 3.25, '#746e69');
      deck(p, length / 2, -6, 3.1, length, 12, '#c8b8a3', 'road');
      wall(p, length, .1, 0, .1, 2.7, 3.3, '#f7cb8e', 'lit');
      if (Math.hypot(x, z) > (high ? 1030 : 652)) continue;
      deck(p, length / 2, -1, 3.28, length, 2, '#e2d5bb');
      deck(p, length / 2, -15, 2.95, length, 5, '#435e56', 'park');
      for (let j = 8; j < length - 2; j += high ? 17 : 33) {
        const [tx, , tz] = p(j, 0, -14);
        if (Math.hypot(tx, tz) > 795 || Math.hypot(tx - 476, tz + 208) < 49 ||
            Math.hypot(tx + 72, tz + 254) < 18) continue;
        tree(p, j, -14, 2.9, 10.5 + 2.5 * Math.sin(j), j % 3 ? '#407a55' : '#748d53');
        if (high) beam(p(j, 3, -2), p(j, 7.8, -2), .22, '#484751');
        wall(p, j - .45, -2, j + .45, -2, 7.5, 8.65, '#ffd79e', 'light');
      }
    }
  }
}

// Keep the primary silhouette at either detail. Roof, coping and glass
// share one height function so a raked crown stays closed along every edge.
function office(g, p, i, h, w, d, color) {
  const {high, block, drum, face, wall, beam} = g;
  const round = i % 7 === 2;
  const style = i % 5;
  const setback = !round && (style === 0 || style === 3);
  const slope = !round && style === 1 ? (i % 2 ? .38 : -.31) : 0;
  const shoulder = setback ? h * (style === 0 ? .78 : .9) : h;
  const roof = round ? h + 5 : h;
  const pitch = [2.65 + (i % 4) * .43, 3.62 + .14 * (i % 3)];
  if (round) {
    drum(p, 0, 0, ground, high ? h : roof, w*.52, w*.5, color, 'glass', high ? 16 : 8, d/w);
    if (high) drum(p, 0, 0, h, roof, w*.5, w*.5, '#d6dbd9', 'steel', 16, d/w);
  } else {
    const a = w/2, b = d/2, cut = w*.14;
    const corners = high && style === 4 ?
      [[-a+cut,-b],[a-cut,-b],[a,-b+cut],[a,b-cut],[a-cut,b],[-a+cut,b],[-a,b-cut],[-a,-b+cut]] :
      [[-a,-b],[a,-b],[a,b],[-a,b]];
    const top = (x, z, dy = 0) => p(x, shoulder + slope*x + dy, z);
    for (let j = 0; j < corners.length; j++) {
      const [x,z] = corners[j], [u,v] = corners[(j+1) % corners.length];
      const trim = high ? 1.6 : 0;
      face([p(x,ground,z), top(x,z,-trim), top(u,v,-trim), p(u,ground,v)], color, 'glass', pitch);
      if (!high) continue;
      const glow = style === 1 || style === 3;
      face([top(x,z,-trim), top(x,z), top(u,v), top(u,v,-trim)],
        glow ? '#f0c595' : '#c0cfd0', glow ? 'lit' : 'steel');
      // Recessed service floors and vertical fins wrap both street fronts.
      if (x !== u && z !== v) continue;
      const outward = x === u ? Math.sign(x) : Math.sign(z);
      const strip = (s,t,y,r,offset,tint) => {
        const dx = x === u ? outward*offset : 0, dz = z === v ? outward*offset : 0;
        wall(p, x+(u-x)*s+dx, z+(v-z)*s+dz, x+(u-x)*t+dx, z+(v-z)*t+dz, y, r, tint, 'steel');
      };
      const floors = style === 0 ? [.47] : [.36,.71];
      for (const f of floors) strip(0, 1, shoulder*f, shoulder*f + 2.1, .14, '#3e525c');
      const width = (style === 4 ? 2.1 : 1.3) / Math.hypot(u-x,v-z);
      for (const s of [0,1-width]) {
        const end = shoulder + slope*(x+(u-x)*(s+width/2));
        strip(s, s+width, 16, end - trim, .32, '#b0c3c8');
      }
    }
    face(corners.map(([x,z]) => top(x,z)).reverse(), '#90a5a7', 'roof');
    if (setback) {
      const offset = style === 0 ? -.1 : .09;
      block(p, w*offset, 0, shoulder, roof, w*.73, d*.78, color, 'glass', '#98acb3', pitch);
    }
  }
  if (!high) return;
  block(p, 0, 0, ground, 19 + style*3, w + 14, d + 13, '#9da8ae', 'facade', '#bbc1bc');
  // Mechanical penthouses sit back from the roof edge, with a taller
  // elevator core on selected towers and beacon masts on the tallest units.
  const riser = roof + 5 + style;
  block(p, 0, 0, roof - Math.abs(slope)*w*.26, riser, w*.43, d*.35, '#637684', 'steel', '#99a9ad');
  if (i % 3 !== 0) block(p, -w*.09, 0, riser, riser + 4, w*.18, d*.28, '#b1bfc3', 'steel');
  if (h > 227) {
    const spike = riser + 11 + (i % 4) * 5;
    beam(p(3,riser,2), p(3,spike,2), 1.15, '#bdc9ce');
    beam(p(3,spike,2), p(3,spike+1,2), 1.5, '#e96b53', 'light');
  }
}

function skyline(g) {
  const {high, block, deck} = g;
  const palette = ['#38677b','#95a6a6','#57938e','#7e8e9b','#435873','#43717c','#807873','#a8bfc3'];
  // The high points and low gaps are composed separately from distant infill.
  const towers = [
    [-342,139,244,53,62],[-404,184,223,65,57],[-348,246,197,61,63],[-447,90,272,57,65],
    [-310,54,171,64,59],[-407,-9,185,60,71],[-332,-77,237,55,57],[-400,-150,255,62,57],
    [-293,-171,159,58,69],[-504,-82,209,50,62],[-570,-133,270,57,64],[-534,39,225,84,50],
    [-266,301,155,58,57],[-341,381,214,76,61],[-445,358,195,51,55],[-551,336,208,58,70],
    [-182,421,167,64,68],[-91,492,209,62,63],[7,538,236,62,61],[115,502,218,66,57],
    [196,453,183,67,60],[294,427,203,61,59],[372,477,146,61,60],[170,648,245,55,60],
    [-616,129,251,64,55],[-652,211,232,61,65],[-726,51,280,55,59],[-809,21,240,62,55],
    [-509,-630,144,67,61],[-230,-786,181,67,61],[-90,-837,220,58,65],[141,-870,220,75,60],
    [284,-812,196,70,62],[418,-795,175,62,64],[512,-890,203,66,62],[605,-846,167,51,70],
    [742,-994,145,72,68],[814,-958,151,66,69],[878,-883,159,65,54],[684,-787,132,72,67],
  ];
  for (let i = 0; i < towers.length; i++) {
    const [x, z, h, w, d] = towers[i], p = frame(x, z, z > 350 ? .48 : -.25 + i % 3 * .16);
    office(g, p, i, h, w, d, palette[i % palette.length]);
  }

  // Local seeded variation gives each view the same skyline without storage.
  let seed = 9849;
  const roll = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
  const districts = [[-2030,-790,1350,325],[-2110,-243,1250,1520],[-1740,-2000,2920,920],
    [-460,810,980,1180],[1240,-2130,1050,530],[1420,-1530,435,460],[2000,-646,470,1220],
    [1950,660,860,1260],[2770,-696,710,1180]];
  for (const [x, z, width, depth] of districts) {
    const step = high ? (x > 1750 ? 194 : 166) : (x > 1750 ? 602 : 490);
    for (let i = 0; i < width; i += step) {
      for (let j = 0; j < depth; j += step) {
        const p = frame(x + i + roll() * 15, z + j + roll() * 15, roll() * .4);
        const h = 25 + roll() ** 2 * (x > 1750 ? 80 : 118);
        block(p, 0, 0, ground, h, 40 + roll() * 38, 40 + roll() * 36,
          palette[Math.floor(roll() * palette.length)], h > 74 ? 'glass' : 'facade', '#a4aeb2');
      }
    }
  }
  // Narrow clusters along the shore break up the distant horizontal band.
  // Keep their silhouettes aligned at both detail levels through a fixed seed.
  seed = 8365;
  for (let i = 0; i < 18; i++) {
    const z = -560 + i * 106 + roll() * 40;
    const x = 1920 - 178 * Math.exp(-((z + 210)**2) / 67000) + 26 * Math.cos(i);
    const h = 49 + 112 * roll()**2, w = 26 + 21 * roll();
    const p = frame(x, z, .45 * (roll() - .5));
    const c = palette[(i+3) % palette.length];
    // On the far bank a handful of taller points separate the residential
    // blocks into groups, visible behind the hotel even from the SkyPark.
    if (i % 4 === 0) office(g, p, i, h + 29, w, 43, c);
    else {
      block(p, 0, 0, ground, h, w, 43, c, 'facade', '#a6afb2');
      if (high) block(p, 0, 0, h, h+5.4, w*.61, 28, '#94a3ae', 'steel');
    }
    if (high) {
      block(p, 16, -34, ground, h*(.7+.18*Math.sin(i)), 40, 24, c, 'glass', '#b1bbbf');
    }
  }
  for (let i = 0; i < 8; i++) {
    const p = frame(-817 + i * 176, -690, -.08);
    deck(p, 0, -7, 3, 174, 18, '#657079', 'road');
    block(p, 0, 31, ground, 34 + i % 4 * 6, 112, 51, '#b3b8b1', 'facade', '#d9d9ce');
  }
}

export function buildWorld({detail = 'high'} = {}) {
  const g = geometry(detail !== 'low');
  waterfront(g);
  skyline(g);
  streets(g);
  gardensAndParks(g);
  landmarks(g);
  return {faces: g.faces, high: g.high};
}

// The sweep of the roads and a few distinct street frontages give the city
// scale even in the overhead view. All piers sit in the river or the channel.
function streets(g) {
  const {high, face, deck, block, beam, wall} = g;
  const roads = [
    [[-266,-280],[-264,100],[-246,245],[-201,361],[-116,422],[37,449],[205,387],[338,365],[447,376]],
    [[-428,-273],[-498,248],[-405,462],[-90,584],[222,585],[461,525],[565,443],[810,-12],[863,-99]],
    [[-691,-264],[-627,212],[-531,556],[-311,710],[30,771],[433,707],[566,443],[780,565],[1160,650]],
    [[-1421,-300],[-523,-288],[-249,-277],[-207,-225],[-209,-143]],
    [[-638,535],[-493,245],[-270,191]],
    [[-961,-467],[-480,-454],[-244,-467],[-126,-541],[-61,-626],[386,-610],[593,-576],[850,-635],[1434,-808]],
    [[-1164,-877],[-615,-852],[-360,-868],[-56,-921],[411,-918],[713,-1002],[1195,-1132]],
    [[-250,-464],[-277,-893],[-350,-1162]],
    [[194,-620],[225,-1007]],
    [[628,-825],[690,-564],[661,-429]],
    [[744,-170],[864,-97],[1137,-62],[1345,6],[1460,175],[1467,466],[1162,650],[969,1250]],
  ];
  for (const line of roads) {
    for (let i = 1; i < line.length; i++) {
      const [x,z] = line[i - 1], [a,b] = line[i];
      const p = frame(x,z,Math.atan2(b-z,a-x)), len = Math.hypot(a-x,b-z);
      deck(p, len/2, 0, 3.02, len + 4, 16, '#6a757a', 'road');
      if (high) {
        deck(p, len/2, 0, 3.12, len, 1.1, '#a1a891', 'road');
        for (const side of [-7.2,7.2]) deck(p, len/2, side, 3.15, len, .42, '#ded7c7');
      }
    }
  }

  const bridge = frame(704,-307,1.258);
  block(bridge, 0, 0, 9.2, 11.2, 276, 19, '#acb4b7', 'solid', '#737f86');
  for (const v of [-9.5,9.5]) wall(bridge,-138,v,138,v,11.2,12.15,'#e6cdac','lit');
  for (const u of [-99,-33,33,99]) block(bridge, u, 0, -1, 9.2, 5.3, 14, '#afb7b1');
  for (const side of [-1,1]) {
    const u = 138 * side, v = 175 * side;
    face([bridge(u,11.2,-9.5),bridge(u,11.2,9.5),bridge(v,3.2,9.5),bridge(v,3.2,-9.5)], '#737f86', 'road');
  }
  for (const [x,z,angle,reach] of [[-366,-339,.12,43],[785,-375,.08,34],[816,-212,3.39,35]]) {
    const p = frame(x,z,angle);
    block(p, 0, 0, .4, 1.85, 62, 7, '#725c51', 'solid', '#b99b76');
    face([p(-3,1.86,-3),p(3,1.86,-3),p(3,3.52,-reach),p(-3,3.52,-reach)], '#a68c6d', 'road');
    wall(p, -31,3.54,31,3.54,1.32,1.7,'#ffd385','lit');
    if (high) {
      for (const u of [-3,3]) {
        beam(p(u,2.9,-3.5),p(u,4.56,-reach),.31,'#b9c4c5');
        for (let j = 0; j < 5; j++) {
          const z = -3.5 - (reach - 3.5) * j / 4, y = 1.86 + 1.66 * j / 4;
          beam(p(u,y,z),p(u,y+1.04,z),.22,'#c1c7be');
        }
      }
      for (let u = -30; u <= 30; u += 2.5) deck(p,u,0,1.93,.09,6.85,'#8c7256');
    }
    if (high) for (let u = -29; u <= 30; u += 9.7) {
      block(p, u, 3.6, -1, 3.1, .78, .78, '#4e5356');
      beam(p(u,3.1,3.6),p(u,3.7,3.6),.67,'#ffe7aa','light');
    }
  }

  for (const [x,z,angle,w,d,h] of [
    [-246,15,1.64,97,22,24],[-260,130,1.65,73,22,16],[-192,341,.83,48,19,13],
    [-87,412,.14,65,17,11],[-330,-262,.13,109,31,20],
    [-596,-497,.12,104,45,29],[-456,-505,.06,125,47,24],[-359,-536,-.12,53,78,32],
    [275,-562,.06,101,48,28],[457,-569,.15,132,66,22],[760,-577,-.16,95,41,16],
    [1031,-518,-.28,125,70,26],[1151,-638,-.34,82,75,58],[1240,-714,-.32,88,70,75],
  ]) {
    const p = frame(x,z,angle);
    block(p, 0, 0, ground, h, w, d, '#bbbba9', 'facade', '#b0b1ad', [4.8,4.2]);
    if (high) {
      block(p, 0, 0, h, h + 1.3, w + 2.6, d + 2.6, '#ece8d9', 'steel');
      block(p, 0, 0, h + 1.3, h + 3.2, w * .6, d * .4, '#789d9e', 'steel');
      wall(p, -w/2, d/2+.15, w/2, d/2+.15, h-1.2, h-.4, '#f1d19a', 'lit');
    }
  }
}

// Broad planted areas use overlapping low canopies. Individual trunks and
// foliage are reserved for the immediate quays and rooftop gardens.
function gardensAndParks(g) {
  const {high, canopy, deck, block, tree} = g;
  const paddock = frame(363,-504,.085);
  deck(paddock, 0, 0, 3.28, 177, 65, '#809975', 'park');
  for (const side of [-1,1]) deck(paddock, 64*side, 0, 3.4, .75, 52, '#dedfc3');
  for (let i = 0; i < 5; i++) {
    block(paddock, 0, -23 - i*4, 3, 5 + 1.55*i, 137, 3.91, i%2 ? '#b98370' : '#7c929e');
  }
  const groves = [
    [549,386,.18,192],[794,458,-.55,253],[997,522,.15,217],[1025,147,.46,334],
    [888,337,1.2,187],[1302,252,.92,346],[901,-87,.16,234],[649,250,-1,156],
    [1168,398,-.48,211],[1422,265,1.54,246],[1104,581,.19,120],
    [908,-460,-.12,220],[500,-481,.26,83],[-48,-581,-.9,134],[-362,-469,.01,183],
    [1265,-755,-.48,343],[1742,-342,.84,297],[2123,342,1.25,498],
  ];
  for (const [x,z,angle,len] of groves) {
    const p = frame(x,z,angle);
    if (!high || x === 908 || x === 500) {
      const n = high ? Math.ceil(len / 11) : 2;
      for (let i = 0; i < n; i++) {
        tree(p, (i+.5)*len/n - len/2, 4*Math.sin(i*1.3), 2.9, 12+3*Math.cos(i+x));
      }
      continue;
    }
    const n = Math.ceil(len / 25);
    for (let i = 0; i < n; i++) {
      const centre = (i + .5) * len / n - len / 2;
      const h = 14 + Math.cos(i * 4.35 + x) * 4.5;
      const v = 7 * Math.sin(i * 2.2 + z), d = 11 + 4 * Math.cos(i + z);
      const tint = ['#46744a','#557d49','#4e7c54','#42765b'][i % 4];
      canopy(p, centre, v, ground, h + 2, .85 * len / n, d * 1.4, tint);
    }
  }
}

// One ground-space grid for the software shadows and for the light reflected
// by pavement, seawalls and the lower storeys. Generate this field once from
// the actual lamps and storefronts. No moving geometry goes into the bake.
export const QUAY_SIZE = 768, QUAY_SPACING = 3;

export function quayLighting(faces) {
  const size = QUAY_SIZE;
  const map = new Uint8Array(size * size);
  const coord = v => v / QUAY_SPACING + (size - 1) / 2;
  function pool(x, z, radius, power) {
    const cx = coord(x), cz = coord(z), r = radius / QUAY_SPACING;
    // Leave a dark border for clamp-to-edge sampling beyond the local grid.
    const right = Math.min(size - 2, cx + r), bottom = Math.min(size - 2, cz + r);
    for (let y = Math.max(1, Math.ceil(cz - r)); y <= bottom; y++) {
      for (let i = Math.max(1, Math.ceil(cx - r)); i <= right; i++) {
        const d2 = ((i-cx)**2 + (y-cz)**2) / (r*r);
        if (d2 >= 1) continue;
        const light = power * (1-d2)**2 / (1 + 2*d2);
        const index = y * size + i;
        map[index] = Math.max(map[index], light);
      }
    }
  }
  for (const {kind, points} of faces) {
    if (kind === 'light') {
      const a = points[0], b = points[2];
      if (a[1] < 14) pool((a[0]+b[0])/2, (a[2]+b[2])/2, 16, 255);
      continue;
    }
    const strip = kind === 'lit';
    if (!strip && kind !== 'glass' && kind !== 'facade') continue;
    // Lower edges of the facades and luminous rails are area lights.
    const height = strip ? 14 : 7;
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i+1) % points.length];
      if (a[1] > height || b[1] > height) continue;
      const dx = b[0]-a[0], dz = b[2]-a[2], length = Math.hypot(dx,dz);
      if (length < 4) continue;
      const n = Math.ceil(length / (strip ? 7 : 12));
      for (let j = 0; j < n; j++) {
        const t = (j+.5) / n;
        pool(a[0]+dx*t, a[2]+dz*t, strip ? 12 : 24, strip ? 81 : 97);
      }
      break;
    }
  }
  return map;
}

// Match the GPU's linear filter, including light spilling across a dark
// texel. Inputs are in field coordinates. The outermost ring is black.
export function sampleQuayLighting(map, x, y) {
  const u = x - .5, v = y - .5;
  if (u <= 0 || v <= 0 || u >= QUAY_SIZE-1 || v >= QUAY_SIZE-1) return 0;
  const i = u | 0, j = v | 0;
  const lo = j * QUAY_SIZE + i, hi = lo + QUAY_SIZE;
  const nw = map[lo], ne = map[lo+1], sw = map[hi], se = map[hi+1];
  if (!(nw | ne | sw | se)) return 0;
  const a = u-i, b = v-j;
  return (1-b) * (nw*(1-a) + ne*a) + b * (sw*(1-a) + se*a);
}
