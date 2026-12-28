import {LANDMARKS} from './map.mjs';

const TAU = 2 * Math.PI;
const ivory = '#ede8d8', pearl = '#d9dfe1', mist = '#a8bcc9', gold = '#ffcf88';

function at(g, id, angle) {
  const [x, , z] = LANDMARKS[id].point;
  return g.frame(x, z, angle);
}

function sands(g) {
  const {high, face, wall, block, deck, beam} = g;
  const p = at(g, 'sands', -1.07);
  // u runs along the hotel towards the observation deck. The three west
  // walls are plumb. The eastern rooms curve out over a tapering atrium.
  for (const [u, spread, width] of [[-101,46,64],[0,26,62],[101,12,60]]) {
    const a = u - width / 2, b = u + width / 2;
    const rear = y => 12 + spread * Math.max(0, 1 - y / 137) ** 2;
    wall(p, a, -13, b, -13, 3, 193, '#497b92', 'glass', [3.45, 3.48]);
    const levels = high ? [3,19,37,55,74,95,116,137,193] : [3,65,137,193];
    for (let i = 1; i < levels.length; i++) {
      const y = levels[i - 1], h = levels[i], l = rear(y), r = rear(h);
      face([p(b,y,l),p(b,h,r),p(a,h,r),p(a,y,l)], '#78a0b1', 'glass', [3.4,3.48]);
      for (const x of [a, b]) {
        const side = [p(x,y,-13),p(x,h,-13),p(x,h,r),p(x,y,l)];
        face(x === b ? side : side.reverse(), ivory);
        if (!high) continue;
        const v = x === b ? x + .09 : x - .09;
        face([p(v,y,1),p(v,h,1),p(v,h,r-5),p(v,y,l-5)], '#607b8d', 'glass', [3.1,3.48]);
        beam(p(v,y,l-2), p(v,h,r-2), 1.8, pearl);
      }
      if (high) {
        for (let j = 0; j <= 16; j++) {
          const x = a + width * j / 16;
          // A continuous bent fin follows the actual slope of the curtain wall.
          face([p(x,y,l),p(x,h,r),p(x,h,r+1.35),p(x,y,l+1.35)], ivory, 'steel');
        }
      }
    }
    for (const x of [a, b]) {
      block(p, x, -11, 3, 195, 3.3, 8.5, ivory, 'steel');
      wall(p, x - .5, -15.42, x + .5, -15.42, 6, 193, gold, 'lit');
    }
    deck(p, u, 0, 193, width, 26, '#576679');
    block(p, u, 0, 193, 198, width - 7, 20, '#3c596e', 'glass');
    if (!high) continue;
    for (let j = 1; j < 18; j++) {
      const x = a + width * j / 18;
      const depth = j % 3 ? .94 : 1.83;
      block(p, x, -12.96-depth/2, 3.3, 193.4, j % 3 ? .22 : .56, depth, '#c1d0d3', 'steel');
    }
    for (let j = 1; j <= 54; j++) {
      const y = j * 3.48 + 3;
      wall(p, a, -13.18, b, -13.18, y, y + .43, '#344e61', 'steel');
      deck(p, u, -13.35, y+.45, width, .78, '#bfcdcc', 'steel');
    }
    for (const y of [73, 189]) {
      block(p, u, -.3, y, y + 1.7, width + 1, 27.8, '#53687b', 'steel');
      wall(p, a, -14.26, b, -14.26, y, y + .38, ivory, 'lit');
    }
  }
  for (const [u, y] of [[-51,54],[51,35]]) {
    block(p, u, 5, 3, y, 41, 32, '#487481', 'glass', '#a8b5ae', [2.6,2.9]);
  }
  skyPark(g, p);

  // Long, segmented low-rise mall between Bayfront Avenue and the water.
  deck(p, 0, -45, 3.18, 620, 20, '#636d77', 'road');
  for (let i = -2; i <= 2; i++) {
    const u = i * 78, h = [27,24,21,28,26][i + 2];
    block(p, u, -115, 3, h, 77.8, 105, '#6d96a1', 'glass', '#a4a99c', [3.4,4.65]);
    block(p, u, -170, 3, 13, 76, 18, '#64554a', 'facade', '#cac6b8', [2.54,4.35]);
    const n = high ? 12 : 4;
    const arch = (j, x, rise = 0) => p(x, h + rise + 12 * Math.sin(Math.PI * j / n), -158 + j / n * 88);
    for (let j = 0; j < n; j++) {
      const a = u - 38.6, b = u + 38.6;
      const skylight = Math.abs((j + .5) / n - .5) < .16;
      face([arch(j,a),arch(j+1,a),arch(j+1,b),arch(j,b)],
        skylight ? '#517f8f' : j % 2 ? '#c5cccb' : '#b9c3c5', 'steel');
      for (const x of [a,b]) face([p(x,h,-114),arch(j,x),arch(j+1,x)], '#76a1b2', 'glass');
      if (!high) continue;
      // Folded seams sit proud of the barrel vault. A strip needs one face
      // per segment and keeps the arch continuous along the curved roof.
      for (let k = -8; k <= 8; k++) {
        const x = u + k * 4.8, r = k % 4 ? .17 : .49;
        face([arch(j,x-r,.36),arch(j+1,x-r,.36),arch(j+1,x+r,.36),arch(j,x+r,.36)], ivory, 'steel');
      }
    }
    wall(p, u - 38, -179.2, u + 38, -179.2, 12, 13, gold, 'lit');
    if (high) {
      deck(p, u, -181.7, 9.45, 76, 5.7, '#98adb0', 'steel');
      wall(p, u - 38, -184.56, u + 38, -184.56, 8.86, 9.46, '#734d39', 'steel');
      wall(p, u - 38, -184.59, u + 38, -184.59, 8.73, 8.91, '#ffcb83', 'lit');
      for (let x = u - 36; x < u + 38; x += 8) {
        block(p, x, -179, 3, 14, 1.3, 1.8, pearl, 'steel');
        beam(p(x,5,-179.7), p(x,9.44,-184.4), .5, '#b2bfc3');
      }
    }
  }
  bayfront(g, p);
  dragonflyLake(g, p);
}

// The garden lake runs between the hotel and the Supertrees. Its two planted
// banks, narrow middle and bridge remain visible through the tower openings.
function dragonflyLake(g, p) {
  const {high, face, beam, tree} = g;
  const n = high ? 34 : 15;
  const shore = (i, sign, offset = 0, y = 3.54) => {
    const t = i / n, centre = 195 + 23 * Math.sin(8*t) + 8 * Math.cos(4*t);
    const width = 6 + (29 + 14 * Math.cos(10*t)) * Math.sin(Math.PI*t) ** .4;
    return p(-372 + 513*t, y, centre + sign * (width + offset));
  };
  for (let i = 0; i < n; i++) {
    face([shore(i,-1),shore(i,1),shore(i+1,1),shore(i+1,-1)], '#286866', 'steel');
    for (const s of [-1,1]) {
      face([shore(i,s),shore(i+1,s),shore(i+1,s,8),shore(i,s,8)], '#689153', 'park');
      if (high) face([shore(i,s,8),shore(i+1,s,8),shore(i+1,s,12),shore(i,s,12)], '#c2b59b', 'road');
      if (i % (high ? 3 : 7) === 1) {
        const [x,,z] = shore(i,s,17);
        tree(g.frame(x,z),0,0,3.2,12 + Math.sin(i)*3,'#568050');
      }
    }
  }
  const walk = (t, v) => p(-50 + Math.sin(t*Math.PI)*17 + v, 3.72 + Math.sin(t*Math.PI)*8, 24 + 302*t);
  const segments = high ? 14 : 6;
  for (let i = 0; i < segments; i++) {
    const a = i / segments, b = (i+1) / segments;
    face([walk(a,-4),walk(b,-4),walk(b,4),walk(a,4)], '#bd9a72', 'road');
    if (high) for (const v of [-4,4]) beam(walk(a,v), walk(b,v), .76, '#ecc18a', 'lit');
    if (high && i % 2) {
      const [x,y,z] = walk(a,0);
      beam([x,3,z],[x,y,z],2,pearl);
    }
  }
}

function palm(g, p, x, z, base, h) {
  const {high, face, beam} = g;
  const top = p(x + h * .08, base + h, z);
  beam(p(x,base,z), top, high ? .42 : .93, '#755b43', 'solid');
  const n = high ? 7 : 4;
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n + x + .15*Math.sin(z+i);
    const leaf = (r, y, offset) => p(x + h * (.08 + r * Math.cos(a) - offset * Math.sin(a)),
      base + h * (1 + y), z + h * (r * Math.sin(a) + offset * Math.cos(a)));
    const reach = .42 + .087*Math.cos(x+2*i), rise = .11+.062*Math.sin(i*4+z);
    const tip = leaf(reach, -.13 + .14*Math.sin(i*2+z), .03*Math.sin(i));
    const color = i % 2 ? '#2d6942' : '#709144';
    const edge = leaf(.23,rise,-.075);
    if (high) {
      // The frond rises from the crown, folds along a midrib and droops.
      const crest = leaf(.21,rise+.046,.01);
      face([top,edge,crest], color, 'park');
      face([crest,edge,tip], '#44743e', 'park');
      face([top,tip,leaf(.26,rise-.012,.09)], '#4e8654', 'park');
    } else face([top,edge,tip], color, 'park');
  }
}

function bayfront(g, p) {
  const {high, face, block, drum, deck, wall, beam, tree} = g;
  deck(p, -31, -207, 3.04, 563, 116, '#c7b399', 'road');
  deck(p, -1, -189, 3.28, 424, 16, '#e7d4ae', 'road');
  deck(p, -35, -252, 3.32, 373, 14, '#bca282', 'road');
  for (let i = -3; i <= 3; i++) {
    deck(p, 58 * i - 13, -222, 3.41, 7, 78, '#e0ceb8', 'road');
    if (high) for (let j = 0; j < 9; j++) {
      deck(p, 58 * i - 9 + j * 6, -223, 3.21, .3, 73, '#967c6c');
    }
  }
  // Plaza steps fan out between two separate waterfront glass pavilions.
  drum(p, -58, -226, 3.45, 3.75, 39, 39, '#d7c3a6', 'road', high ? 24 : 10, .82);
  drum(p, -58, -226, 3.76, 4.16, 16, 16, '#e8e0c3', 'steel', high ? 24 : 10);
  drum(p, -58, -226, 4.17, 4.33, 13.7, 13.7, '#589fa4', 'pool', high ? 24 : 10);
  for (let i = 0; i < 5; i++) {
    block(p, -58, -262 + i * 1.7, 3.43, 3.73 + i * .36, 83 + i * 5, 1.64, '#b29d84');
  }
  drum(p, -212, -239, 3.45, 7.9, 25, 23, '#6c8c9b', 'glass', high ? 20 : 8);
  dome(g, p, -212, -239, 23, 23, 7.9, 21, 0, false);
  const crystal = [[51,-249,24],[68,-282,26],[99,-279,33],[111,-255,22],[92,-234,27],[62,-229,19]];
  for (let i = 0; i < crystal.length; i++) {
    const [x,z,h] = crystal[i], [u,v,k] = crystal[(i + 1) % crystal.length];
    const a = p(x,h,z), b = p(u,k,v);
    face([p(x,3,z),a,b,p(u,3,v)], i % 2 ? '#477680' : '#608a9f', 'glass', [3.3,6]);
    face([a,p(82,36,-251),b], i % 2 ? '#a0bcc2' : '#7d98a6', 'steel');
    if (high) {
      beam(a,b,.96,ivory);
      beam(p(x,3,z),b,1.42,'#cfd5c9');
      beam(p(x,3,z),a,.85,'#e7f4e7','lit');
    }
  }
  // Expo halls and the theatres have their own volumes and stepped canopies.
  for (const [u, v, w, d, h] of [[-259,-123,119,121,28],[220,-119,51,114,31],[214,-193,68,45,18]]) {
    block(p, u, v, 3, h, w, d, '#8999a1', 'glass', '#b5c0bc', [3.85,4.8]);
    block(p, u, v, h, h + 2, w + 5, d + 5, '#d6d8cf', 'steel');
    if (high) {
      for (let j = -2; j <= 2; j++) {
        block(p, u + j * w * .18, v, h + 2, h + 4, w * .114, d * .8, '#8c9ca6', 'steel');
      }
      wall(p, u - w / 2, v - d / 2 - .1, u + w / 2, v - d / 2 - .1, h - 2, h - 1.3, gold, 'lit');
    }
  }
  for (const u of [-148,12,146]) {
    drum(p, u, -219, 3.43, 3.88, 16, 16, '#659467', 'park', high ? 12 : 6, .89);
    for (let i = 0; i < (high ? 6 : 3); i++) {
      palm(g, p, u + 9 * Math.sin(i * 2.2), -219 + 10 * Math.cos(i * 2.2), 3.9, 11 + 2 * Math.sin(i));
    }
  }
  if (!high) return;
  for (let x = -180; x < 187; x += 13) {
    palm(g, p, x, -194, 3.38, 10 + 2 * Math.cos(x));
    tree(p, x, -54, 3, 11 + 2 * Math.sin(x));
  }
  for (let x = -304; x <= -238; x += 10) tree(p, x, -233, 3.2, 11);
  for (let i = 0; i < 6; i++) {
    const x = -129 + i * 25;
    const a = p(x,8,-272), b = p(x+22,8,-272), c = p(x+11,14,-264);
    face([a,c,b], '#eee6cd');
    face([a,p(x+11,7,-256),c], '#daddd7');
    face([b,c,p(x+11,7,-256)], '#f5ecd5');
    beam(p(x+11,3,-264),c,.7,ivory);
  }
}

function skyPark(g, p) {
  const {high, face, skin, deck, tree, block, beam} = g;
  // One continuous hull. The sheer rises to a rounded cantilever at tower 3.
  const sections = [
    [-147,4,202],[-145,11,198],[-138,17,195],[-128,19,194],[-84,20,194],
    [-19,20,194],[55,19,194],[105,20,193.5],[132,21,193.5],[154,21,194],
    [171,20,196],[182,18,198],[190,15,200],[196,10,201.5],[199,5,203],
  ];
  const courses = high ? [
    [-1,1,'#d7e2df'],[-1,.82,'#fce0ac','lit'],[-.94,.7,'#d1d4d5'],[-.69,.2,'#acbbc3'],
    [-.37,0,'#607686'],[.37,0,'#8fa0ae'],[.69,.2,'#c2ced3'],[.94,.7,'#f3dfa7','lit'],
    [1,.82,'#d6e0de'],[1,1],
  ] : [[-1,1,ivory],[-.74,.24,'#afbec3'],[.74,.24,pearl],[1,1]];
  const section = ([x, w, bottom]) => courses.map(([z, h]) => p(x, bottom + h * (205 - bottom), w * z));
  for (let i = 1; i < sections.length; i++) {
    const a = section(sections[i - 1]), b = section(sections[i]);
    for (let j = 1; j < a.length; j++) {
      const [, , color, kind] = courses[j - 1];
      skin(a[j - 1], b[j - 1], b[j], a[j], color, kind);
    }
    face([a[0],a.at(-1),b.at(-1),b[0]], '#bcad8f', 'roof');
    if (high) {
      for (const edge of [0,a.length - 1]) {
        beam(a[edge], b[edge], .7, '#fff2cc', 'lit');
        const rail = ([x,y,z]) => [x,y+1.4,z];
        beam(rail(a[edge]), rail(b[edge]), .24, mist);
        beam(a[edge], rail(a[edge]), .22, mist);
      }
    }
  }
  face(section(sections[0]), pearl);
  face(section(sections.at(-1)).reverse(), ivory);
  // A wet edge drops into a narrow catchment channel on the bay side.
  block(p, -25, -11.05, 205, 205.48, 153.2, 15.3, '#b8d7cf', 'solid', '#eadfc9');
  deck(p, -25, -11.21, 205.57, 151, 14.3, '#258d9d', 'pool');
  g.wall(p, -100.5, -18.75, 50.5, -18.75, 205.08, 205.57, '#48b7c6', 'pool');
  deck(p, -25, -18.54, 205.58, 151, .4, '#86f2e8', 'pool');
  deck(p, -2, 9.5, 205.16, 245, 11, '#62845d', 'park');
  for (const x of [-118, 74, 113]) {
    block(p, x, 5, 205, 212, 24, 17, '#5c838e', 'glass');
    block(p, x, 5, 212, 213.3, 28, 20, pearl, 'steel');
    g.wall(p, x-13.5, -5.1, x+13.5, -5.1, 211.94, 212.4, '#ffdd9a', 'lit');
    if (high) {
      block(p, x, 5, 213.3, 214, 23, 13, '#adcbc7', 'steel');
      for (let j = -10; j <= 10; j += 2.5) deck(p, x+j, 5, 214.16, .3, 13, ivory);
    }
  }
  for (let x = -101; x < 149; x += high ? 6.3 : 17) {
    if (x > 59 && x < 126) continue;
    if (high && Math.sin(x * .6) > -.2) palm(g, p, x, 4, 205, 8 + Math.cos(x) * 1.6);
    else tree(p, x, 6 + Math.sin(x) * 2, 205, 6.8 + Math.cos(x) * 1.4);
  }
  for (const x of [-100.5,-50,.5,50.5]) deck(p, x, -11.21, 205.71, .45, 14.3, '#d6eee9');
  for (let x = -96; x < 49; x += high ? 3.7 : 8) {
    const w = high ? .65 : 1.9;
    const fabric = Math.cos(x) < -.6 ? '#bbe0dd' : '#f8f2dd';
    deck(p, x, -1.95, 205.51, w*2, 2.15, fabric);
    if (high) {
      face([p(x-w,205.51,-.88),p(x-w,206.12,.13),p(x+w,206.12,.13),p(x+w,205.51,-.88)], fabric);
      g.wall(p, x-w, -3.03, x+w, -3.03, 205, 205.5, '#856852');
    }
  }
  if (!high) return;
  for (const x of [-99,-75,-51,-26,-2,22,46]) {
    const pole = p(x,208.15,1.7);
    beam(p(x,205,1.7), pole, .17, '#795c44', 'solid');
    const edge = a => p(x + 2.75*Math.cos(a),207.42,1.7 + 2.75*Math.sin(a));
    for (let j = 0; j < 8; j++) face([edge(j*TAU/8),pole,edge((j+1)*TAU/8)], j%2 ? '#f6ead0' : '#dfbf93');
  }
  for (const x of [-99,-50,.5,49]) {
    for (const side of [-.63,.63]) {
      const u = x + side;
      beam(p(u,205.42,-3.6),p(u,206.42,-3.82),.16,pearl);
      beam(p(u,206.42,-3.82),p(u,206.39,-4.66),.16,pearl);
      beam(p(u,206.39,-4.66),p(u,205.57,-4.92),.16,pearl);
    }
  }
  for (const x of [-70,18,147]) {
    g.drum(p, x, 9.5, 205.18, 205.67, 3.8, 3.8, ivory, 'solid', 9);
    g.drum(p, x, 9.5, 205.68, 205.78, 3.3, 3.3, '#37959c', 'pool', 9);
  }
  for (let u = 131; u <= 178; u += 3.2) {
    deck(p, u, 0, 205.23, .12, 32, '#97866e');
  }
  for (let x = -124; x < 156; x += 5) {
    tree(p, x, 15, 205, 5 + Math.sin(x) * 2.1, '#668353');
  }
}

function museum(g) {
  const {high, face, skin, drum, beam} = g;
  const p = at(g, 'museum', .15);
  drum(p, 0, 0, 3, 3.92, 51, 51, '#ddcfb7', 'solid', high ? 32 : 10);
  drum(p, 0, 0, 3.93, 4.08, 48.5, 48.5, '#367774', 'steel', high ? 32 : 10);
  drum(p, 0, 0, 4, 16, 10, 15, '#517784', 'glass', high ? 20 : 8);
  g.deck(p, 38, 0, 4.31, 59, 8, '#c3b49c', 'road');
  if (high) {
    // Irregular drifts of lily pads, leaving the approach and oculus clear.
    for (let i = 0; i < 66; i++) {
      const a = .36 + 5.6 * i / 65 + .18*Math.sin(i*2.77);
      const r = 33 + 7*Math.sin(i*6.04) + 5*Math.cos(i*2.86);
      const point = (t, radius) => p(r*Math.cos(a)+radius*Math.cos(t),4.22,r*Math.sin(a)+radius*Math.sin(t));
      for (let j = 0; j < 3; j++) {
        const centre = point(j*2.1, j*1.45), size = 1.35 - j*.29;
        const pad = Array.from({length:6}, (_,k) => [centre[0]+size*Math.cos(k*TAU/6), 4.22+j*.05,
          centre[2]+size*Math.sin(k*TAU/6)]);
        face(pad.reverse(), ['#51764d','#819761','#668851'][j], 'park');
      }
      if (i % 3 === 0) beam(point(1,.3),point(1,.3).map((v,j) => j === 1 ? v+.46 : v),.75,'#f4bdcb','solid');
    }
  }
  // Vary reach, breadth and elevation independently to open ten galleries
  // around the central oculus. Each terminates in a narrow glazed skylight.
  const heights = [41,53,60,49,38,32,43,54,48,35];
  for (let i = 0; i < 10; i++) {
    const angle = i * TAU / 10, c = Math.cos(angle), s = Math.sin(angle);
    const h = heights[i], reach = 53 - (h - 32) * .32;
    const radial = (r, y, w) => p(c * r - s * w, y, s * r + c * w);
    const point = (t, side, top) => {
      const r = 7 + (reach - 7) * Math.sin(t * 1.36) - (top ? 4 * t * t : 0);
      const w = (2.3 + 10.6 * Math.sin(t * 1.89)) * side * (top ? 1 - .11*t**3 : 1);
      const y = top ? 25 + (h - 25) * t ** 1.85 : 13 + (h - 20) * t ** 2.4;
      return radial(r, y, w);
    };
    const steps = high ? 7 : 2;
    for (let j = 0; j < steps; j++) {
      const a = j / steps, b = (j + 1) / steps;
      face([point(a,-1,true),point(a,1,true),point(b,1,true),point(b,-1,true)], i%2 ? '#dedfdc' : '#e6e7e3');
      face([point(a,-1,false),point(b,-1,false),point(b,1,false),point(a,1,false)], '#bdc8cd');
      for (const sign of [-1, 1]) {
        skin(point(a,sign,false), point(a,sign,true), point(b,sign,true), point(b,sign,false), ivory);
      }
    }
    face([point(1,-1,false),point(1,-1,true),point(1,1,true),point(1,1,false)], '#7499aa', 'glass', [2.5,5]);
    if (high) {
      beam(radial(15,4,0), radial(22,17,0), 1.3, '#e4e5df');
      beam(point(1,-1,true), point(1,1,true), 1.1, ivory);
      beam(point(1,-1,false), point(1,1,false), .78, '#fff3ca', 'lit');
      for (const k of [-1,1]) {
        beam(point(1,k,true),point(1,k,false),1.45,ivory);
        const rim = j => point(j/steps,k*.985,true).map((v,axis) => axis === 1 ? v+.19 : v);
        for (let j = 0; j < steps; j++) beam(rim(j),rim(j+1),.38,'#bcc9ca');
      }
    }
  }
}

function helix(g) {
  const {high, face, beam, drum} = g;
  const p = at(g, 'helix', 1.02);
  const rail = (t, y, v) => p(t * 265 - 132.5, y, 14 * Math.sin(Math.PI * t) - 16 + v);
  const n = high ? 84 : 36;
  for (const [a,b] of [[0,-.13],[1,1.13]]) {
    face([rail(a,11,-5),rail(a,11,5),rail(b,3.24,5),rail(b,3.24,-5)], '#b6a185', 'road');
    for (const v of [-5,5]) {
      face([rail(a,10,v),rail(a,11,v),rail(b,3.24,v),rail(b,2.24,v)], mist, 'steel');
      beam(rail(a,12,v), rail(b,4.24,v), .65, ivory, 'lit');
    }
  }
  for (let j = 0; j < n; j++) {
    const a = j / n, b = (j + 1) / n;
    face([rail(a,11,-5),rail(a,11,5),rail(b,11,5),rail(b,11,-5)], '#a3927e', 'road');
    for (const sign of [-1, 1]) {
      const strand = (t, phase) => {
        const theta = sign * t * TAU * 6 + phase + (sign < 0 ? .43 : 0);
        const radius = sign > 0 ? 7.4 : 6.2;
        return rail(t, 13 + .88 * radius * Math.sin(theta), radius * Math.cos(theta));
      };
      beam(strand(a,0), strand(b,0), high ? .86 : 1.65, sign === 1 ? '#fff2dd' : '#86d6e1', 'lit');
      if (high) {
        for (const phase of [TAU / 3, 2 * TAU / 3]) beam(strand(a,phase), strand(b,phase), .52, pearl);
        face([rail(a,11.88,sign*5),rail(a,12.23,sign*5),
          rail(b,12.23,sign*5),rail(b,11.88,sign*5)], gold, 'lit');
      }
    }
  }
  for (const i of [1,2,3,4]) {
    const [x, , z] = rail(i / 5, 0, 0);
    const base = g.frame(x, z, 1.02);
    drum(base, 0, 0, -1, 10.95, 2.1, 4.9, mist, 'steel', high ? 8 : 4);
    if (high) drum(base, 0, 6, 9.7, 11.1, 6, 7.3, pearl, 'steel');
  }
}

function flyer(g) {
  const {high, face, block, beam} = g;
  const p = at(g, 'flyer', .96);
  block(p, 0, 0, 2.8, 16, 111, 59, '#89a5ab', 'glass', '#d3dbd8');
  const rim = (t, r, z) => p(r * Math.cos(t), 89 + r * Math.sin(t), z);
  for (const k of [-1, 1]) {
    for (const sign of [-1, 1]) beam(p(sign * 32, 4, k * 14),p(0,89,k * 6),4.5,ivory);
  }
  beam(p(0,89,-10),p(0,89,10),10,pearl);
  const n = high ? 84 : 28;
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n, b = (i + 1) * TAU / n;
    face([rim(a,71,0),rim(a,74,0),rim(b,74,0),rim(b,71,0)], ivory, 'lit');
    if (high) {
      for (const sign of [-1,1]) {
        beam(rim(a,73,sign * 2), rim(b,73,sign * 2), 1.1, ivory, 'lit');
        beam(rim(a,73,sign * 2), rim(b,70.3,0), .55, '#b1c6c8');
      }
    }
    if (high && i % 3) continue;
    const u = 75 * Math.cos(a), y = 89 + 75 * Math.sin(a);
    if (high) {
      block(p, u, 0, y-1.9, y+1.9, 5, 8, '#5293af', 'glass', '#d3e4e1');
      beam(p(u-2.5,y+1.9,4), p(u+2.5,y+1.9,4), .66, '#e6fcff', 'lit');
      for (const sign of [-1,1]) beam(rim(a,71,0), p(0,89,sign * 6), .29, pearl);
    } else {
      // Separate the thin silhouette layers even in the depth-buffered fallback.
      face([p(u-2.6,y-2,2.5),p(u+2.6,y-2,2.5),p(u+2.6,y+2,2.5),p(u-2.6,y+2,2.5)], '#61899a');
      face([p(-.33,89,-1.3),rim(a-.008,71,-1.3),rim(a+.008,71,-1.3)], pearl);
    }
  }
}

export function landmarks(g) {
  sands(g);
  museum(g);
  helix(g);
  flyer(g);
  esplanade(g);
  gardens(g);
  fullerton(g);
  merlion(g);
}

// A stack of successively smaller, laterally displaced ellipses gives the two
// conservatories a swept profile. The theatre roofs have projecting sunshades.
function dome(g, p, x, z, w, d, base, rise, lean, theatre) {
  const {high, face, beam} = g;
  const count = high ? 24 : 10, bands = high ? 6 : 3;
  const point = (i, j, lift = 0) => {
    const a = i * TAU / count, b = 1.37 * j / bands;
    const r = Math.cos(b) + lift * .012;
    return p(x + w * r * Math.cos(a) + lean * Math.sin(b), base + rise * Math.sin(b) + lift,
      z + d * r * Math.sin(a));
  };
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < bands; j++) {
      const a = point(i,j), b = point(i,j+1), c = point(i+1,j+1), e = point(i+1,j);
      if (high && theatre) {
        const tip = point(i+.5,j+.31,3.6);
        face([a,b,tip], '#dacfaf', 'steel');
        face([b,c,tip], '#f3ebd7', 'steel');
        face([c,e,tip], '#a39b8b', 'steel');
        face([e,a,tip], '#567786', 'glass');
      } else {
        const hue = theatre ? (i + j) % 2 ? '#b4a692' : '#e5d2b1' : i % 2 ? '#81b3b7' : '#7a9cae';
        face([a,b,c,e], hue, 'steel');
        if (high) beam(a, b, 1.2, '#e0ebe9');
      }
    }
    face([point(i,bands),p(x+lean,base+rise,z),point(i+1,bands)], theatre ? ivory : '#a8cacf', 'steel');
  }
}

function esplanade(g) {
  const {high, drum, block, deck, beam} = g;
  const p = at(g, 'esplanade', -.14);
  block(p, 0, 0, 3, 14, 179, 71, '#7c9ca1', 'glass', '#b2b39e');
  deck(p, 0, 48, 3.12, 212, 29, '#c9b8a1', 'road');
  for (const [x, z, w, d] of [[-53,-6,55,50],[58,4,51,44]]) {
    drum(p, x, z, 3, 15, w * .95, w, '#537985', 'glass', high ? 24 : 10, d / w);
    dome(g, p, x, z, w, d, 15, 33, 0, true);
    if (high) for (let i = 0; i < 16; i++) {
      const a = i * TAU / 16;
      const foot = p(x + w * Math.cos(a), 3, z + d * Math.sin(a));
      for (const t of [a-.1,a+.1]) beam(foot, p(x + w * Math.cos(t), 15, z + d * Math.sin(t)), 1.15, ivory);
    }
  }
  block(p, 9, 42, 3, 9, 48, 24, '#6f9599', 'glass', '#91a678');
  block(p, 9, 42, 9, 10, 51, 27, ivory);
}

function gardens(g) {
  const {high, frame, drum, deck, face, beam, tree} = g;
  const p = at(g, 'gardens', 0);
  drum(p, 0, 0, 2.82, 2.98, 230, 230, '#53795b', 'park', high ? 24 : 10, 1.19);
  drum(p, -6, 7, 3, 3.18, 132, 132, '#72955c', 'park', high ? 24 : 10, .89);
  drum(p, 0, 2, 3.2, 3.35, 78, 78, '#c9bfa2', 'road', high ? 20 : 9, .68);
  const grove = [[0,0,52],[-53,18,46],[46,-30,44],[32,35,38],[-19,-36,34],[-96,-8,38],
    [84,13,41],[9,65,32],[-74,66,34],[74,65,30],[-71,-55,31],[21,-77,39]];
  for (const [x, z, h] of grove) {
    const n = high ? 10 : 5, r = h * .43;
    const edge = (i, level, radius) => p(x + Math.cos(i * TAU / n) * radius, h * level, z + Math.sin(i * TAU / n) * radius);
    drum(p, x, z, 3.36, h * .71, h * .13, h * .082, '#557551', 'park', n);
    drum(p, x, z, h * .71, h * .9, h * .082, r * .63, '#86547e', 'steel', n);
    drum(p, x, z, h * .89, h * .94, r * .63, r * .69, '#cc8aa1', 'lit', n);
    for (let i = 0; i < n; i++) {
      const tip = edge(i,1.03,r);
      beam(edge(i-.42,.8,r*.45), tip, high ? .7 : 1.4, '#c771a8', 'lit');
      if (!high) continue;
      beam(edge(i,.095,h*.14), edge(i+.45,.71,h*.09), 1.12, '#995878');
      beam(edge(i+.45,.71,h*.09), edge(i+.82,.88,r*.63), .98, '#b05591');
      beam(edge(i+1,.91,r*.66), tip, .72, '#e68bb2', 'lit');
      beam(edge(i,.95,r*.77), edge(i+1,.95,r*.77), .66, '#ffc6b2', 'lit');
      beam(edge(i,.93,r*.68), edge(i,1.035,r*.72), .64, '#804775');
      face([edge(i,.93,r*.7),edge(i+.5,1.04,r*.89),edge(i+1,.93,r*.7)], '#667854', 'park');
    }
    if (h === 52) drum(p, x, z, h * .94, h, r * .41, r * .46, '#7096a0', 'glass', n);
  }
  const walk = t => p(-53 + t * 99, 25, 18 - t * 48 - Math.sin(Math.PI * t) * 31);
  const spans = high ? 24 : 9;
  for (let i = 0; i < spans; i++) {
    const a = walk(i / spans), b = walk((i + 1) / spans);
    beam(a, b, 2.7, '#fbb568', 'lit');
    if (high) beam(a, [a[0], a[1] + 3.4, a[2]], .34, ivory);
  }
  for (const [x, z, w, d, rise] of [[963,6,100,59,51],[1165,76,80,55,64]]) {
    const house = frame(x, z, .27);
    drum(house, 0, 0, 3, 8, w, w, '#729e9f', 'glass', high ? 24 : 10, d / w);
    dome(g, house, 0, 0, w, d, 8, rise, -28, false);
  }
  // A curving garden promenade with a double line of broad tree crowns.
  const path = t => [810 + t * 512, 62 + 432 * t + 68 * Math.sin(6.2 * t)];
  for (let i = 0; i < 19; i++) {
    const [x, z] = path(i / 19), [a, b] = path((i + 1) / 19);
    const section = frame(x, z, Math.atan2(b - z, a - x)), len = Math.hypot(a - x, b - z);
    deck(section, len / 2, 0, 3.4, len + 2, 6.4, '#cebfa2', 'road');
    for (const v of high ? [-16,11,25] : [-15]) {
      tree(section, 2, v, 3, 13 + Math.cos(v * i) * 4, i % 2 ? '#426f52' : '#6a8e59');
    }
  }
}

function fullerton(g) {
  const {high, frame, block, wall, deck, drum, beam} = g;
  const p = frame(-175, -231, -.98);
  block(p, 0, 0, 3, 33, 117, 55, '#dfc8a6', 'facade', '#8f9387', [4.05,4.3]);
  block(p, 0, 0, 32.8, 35, 120, 58, ivory, 'steel');
  block(p, 0, 0, 35, 41, 105, 43, '#ede2c6', 'facade', '#739089', [4.2,3.2]);
  deck(p, 0, 0, 41.16, 37, 19, '#8aafba', 'steel');
  for (const x of [-48.8,48.8]) {
    block(p, x, 30, 3, 35.2, 24, 12, ivory, 'facade', '#bea780');
    block(p, x, 30, 35.3, 37, 26, 14, '#e1ceb0');
  }
  for (let x = -33; x <= 33; x += 6) {
    if (high) drum(p, x, 30.4, 8, 31, 1.5, 1.17, ivory, 'solid', 7);
    else wall(p, x - 1.1, 30.4, x + 1.1, 30.4, 8, 31, ivory);
  }
  block(p, 0, 30, 30.7, 33.7, 78, 6, '#f3e0bb');
  block(p, 0, 30, 3, 8.5, 78, 5.6, '#cfbc9e', 'facade');
  wall(p, -40, 33.2, 40, 33.2, 32.9, 33.6, gold, 'lit');
  drum(p, 42, 0, 41, 44, 7, 7, ivory, 'solid', high ? 12 : 6);
  drum(p, 42, 0, 44, 49, 7, 1.7, '#567f77', 'steel', high ? 12 : 6);
  // Crossing at the mouth of the Singapore River, behind Merlion Park.
  const q = frame(-247, -326, -1.53);
  block(q, 0, 0, 7, 9, 124, 18, '#b7b6a8', 'solid', '#8d968e');
  for (const z of [-8,8]) {
    const arch = x => q(x, 10 + 11 * Math.sin((x + 52) * Math.PI / 104), z);
    for (let x = -52; x < 52; x += 13) {
      beam(arch(x), arch(x + 13), 1.45, ivory, 'lit');
      if (high) beam(q(x, 9, z), arch(x), .64, '#e6d2b8');
    }
  }
}

function merlion(g) {
  const {high, frame, face, skin, drum, beam} = g;
  const [mx, , mz] = LANDMARKS.merlion.point;
  const p = frame(mx - 10, mz, .46);
  drum(p, 0, 0, 2.9, 3.85, 8.5, 8, '#ede1cb', 'steel', high ? 16 : 7);
  drum(p, 0, 0, 3.85, 4.3, 4.2, 3.8, '#6fbcbe', 'pool', high ? 16 : 7);
  const sections = [[4.3,-.3,2.3,1.7],[5.3,-.8,1.9,1.55],[7.1,-.7,1.25,1.03],
    [8.65,.05,1.22,.96],[9.9,.26,1.69,1.38],[11.4,.4,1.65,1.56],[12.55,.57,1.27,1.34],[13,.52,.6,.7]];
  const n = high ? 12 : 5;
  const ring = ([y,x,w,d], i) => p(x + w * Math.cos(i * TAU / n),y,d * Math.sin(i * TAU / n));
  for (let j = 1; j < sections.length; j++) {
    const a = sections[j - 1], b = sections[j];
    for (let i = 0; i < n; i++) {
      skin(ring(a,i), ring(b,i), ring(b,i+1), ring(a,i+1), j < 3 ? '#c4e0dc' : '#fff5df');
    }
  }
  face(Array.from({length:n},(_, i) => ring(sections.at(-1),i)).reverse(), ivory);
  drum(p, 2, 0, 10.05, 11.06, .88, .7, '#fff9ec', 'solid', n, 1.12);
  drum(p, 2.36, 0, 10.98, 11.26, .42, .3, '#968979', 'solid', n);
  for (const sign of [-1,1]) {
    face([p(.06,12.1,sign * .82),p(.32,13.36,sign * 1.52),p(1.1,12.12,sign * 1.1)], ivory);
    beam(p(1.56,11.65,sign * .84), p(1.6,11.39,sign * .91), .35, '#665548', 'solid');
    if (high) {
      for (let j = 0; j < 5; j++) {
        face([p(1.2-j*.4,12.12,sign*1.1),p(-.23-j*.37,10.14-j*.4,sign*1.51),
          p(.96-j*.35,11.53,sign*1.6)], '#f8ebd3');
      }
      for (let j = 0; j < 4; j++) {
        const y = 5.25 + j * .75;
        beam(p(-1.6+j*.19,y+.3,sign*1.25),p(-.57+j*.19,y,sign*1.43),.24,pearl);
      }
    }
  }
  const stream = t => p(2.74 + 20 * t,10.25 + 2.7 * t - 12.78 * t * t,0);
  const steps = high ? 19 : 8;
  for (let i = 0; i < steps; i++) beam(stream(i / steps),stream((i + 1) / steps),.45+i/steps*.38,'#d5f3fc','lit');
}
