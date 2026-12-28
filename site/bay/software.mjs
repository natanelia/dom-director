import {QUAY_SIZE as SHADOW_SIZE, QUAY_SPACING as SHADOW_SCALE, quayLighting, sampleQuayLighting} from './world.mjs';
import {createGrade} from './grade.mjs';
import {cameraBasis, smooth, sunlight} from './projection.mjs';

/**
 * Canvas2D renderer for devices without WebGL. Pixel centres sample convex
 * faces in perspective. A reciprocal-depth buffer keeps intersecting quays,
 * buildings and the moving boat in order even below bridge height.
 */
const MAP_CENTER = SHADOW_SIZE / 2, EXTENT = MAP_CENTER * SHADOW_SCALE;
const clamp = x => Math.max(0, Math.min(1, x));
const rgb = (r, g, b) => 0xff000000 | r | g << 8 | b << 16;
const color = hex => {
  const c = parseInt(hex.slice(1), 16);
  return rgb(c >> 16, c >> 8 & 255, c & 255);
};

// Packed RGBA bytes. Do both outer channels in one integer multiply.
function blend(a, b, k) {
  const m = 256 - k;
  return 0xff000000 |
    (((a & 0xff00ff) * m + (b & 0xff00ff) * k) >>> 8 & 0xff00ff) |
    (((a & 0x00ff00) * m + (b & 0x00ff00) * k) >>> 8 & 0x00ff00);
}
const mix = (a, b, t) => blend(a, b, Math.round(256 * clamp(t)));

function lighting(hour) {
  const {sun, night, dusk} = sunlight(hour);
  const day = 1 - dusk - night;
  const pick = (sunset, noon, evening) => mix(mix(color(sunset), color(noon), day), color(evening), night);
  return {
    day, dusk, night, sun,
    top: pick('#364c85', '#247cb9', '#040a1f'),
    sky: pick('#9a779d', '#78bbe1', '#122440'),
    horizon: pick('#ffbd85', '#ddedf2', '#364777'),
    haze: pick('#c89ea7', '#b5cfdf', '#3b436c'),
    near: pick('#124355', '#0d617d', '#04152a'),
    deep: pick('#061d35', '#093453', '#020b1a'),
    far: pick('#bd8296', '#7fbcda', '#324171'),
    glint: pick('#ffcb86', '#fffbd5', '#94b7fb'),
    lamp: pick('#ffbd75', '#ffe6bf', '#ffbf78'),
    wall: pick('#283756', '#3d5a76', '#08132d'),
    leaf: pick('#eab454', '#a6c95c', '#294149'),
    cloud: pick('#ffceac', '#fffef1', '#4f547b'),
    glass: pick('#0d425e', '#0c5176', '#031a31'),
    grass: pick('#42675e', '#357563', '#0a2436'),
  };
}

// Reusable facade basis in metres. Unlit windows share the glass tint and
// room lights stay in the same building as the camera or the clock changes.
function prepare(face, out = {}) {
  const p = face.points, a = p[0], b = p[1], c = p[2];
  const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
  const u = c[0] - a[0], v = c[1] - a[1], w = c[2] - a[2];
  const nx = y * w - z * v, ny = z * u - x * w, nz = x * v - y * u;
  const n = Math.hypot(nx, ny, nz) || 1;
  out.nx = nx / n; out.ny = ny / n; out.nz = nz / n;
  out.x = out.y = out.z = 0;
  let bottom = Infinity, top = -Infinity;
  for (const point of p) {
    out.x += point[0]; out.y += point[1]; out.z += point[2];
    bottom = Math.min(bottom, point[1]); top = Math.max(top, point[1]);
  }
  out.x /= p.length; out.y /= p.length; out.z /= p.length;
  let radius2 = 0;
  for (const point of p) {
    const x = point[0] - out.x, y = point[1] - out.y, z = point[2] - out.z;
    radius2 = Math.max(radius2, x * x + y * y + z * z);
  }
  out.radius = Math.sqrt(radius2);
  out.points = p; out.kind = face.kind; out.tint = color(face.color);
  out.ground = (face.kind === 'park' || face.kind === 'road') && Math.abs(out.ny) > .995 && out.y < 6;
  out.pool = face.kind === 'pool' && Math.abs(out.ny) > .995;
  out.seawall = face.kind === 'solid' && bottom < 0 && top > 0 && Math.abs(out.ny) < .1;
  out.window = (face.kind === 'glass' || face.kind === 'facade') && Math.abs(out.ny) < .75;
  if (out.window) {
    const scale = 1 / (Math.hypot(nx, nz) * (face.pitch?.[0] || (face.kind === 'facade' ? 4 : 3.2)));
    out.tx = nz * scale; out.tz = -nx * scale;
    out.ty = 1 / (face.pitch?.[1] || 3.5);
  }
  return out;
}

function shade(f, camera, light) {
  const dx = camera.x - f.x, dz = camera.z - f.z;
  const sign = f.nx * dx + f.ny * (camera.y - f.y) + f.nz * dz > 0 ? 1 : -1;
  const {day, dusk, night, sun} = light;
  const facing = (sun[0] * f.nx + sun[1] * f.ny + sun[2] * f.nz) * sign;
  const key = clamp(facing);
  const distance = Math.sqrt(dx * dx + dz * dz);
  // A lower-density layer above the quays keeps the tops readable in haze.
  const haze = f.ground ? 0 : smooth((distance - 105) / 2830) * (.92 - .17 * clamp(f.y / 140));
  let tint = f.tint;
  if (f.kind === 'light' || f.kind === 'lit') {
    tint = mix(tint, rgb(255, 238, 192), f.kind === 'light' ? .26 : .05);
  } else if (f.ground) {
    tint = mix(tint, f.kind === 'park' ? light.grass : light.wall, .48 + .38 * night);
    f.shade = mix(tint, light.wall, .72);
    f.grain = mix(tint, light.horizon, .24);
    f.haze = light.haze;
    f.horizon = light.horizon;
  } else if (f.window) {
    // Fresnel tint and a directional highlight from the actual reflected
    // eye vector. This keeps curved towers readable during an orbit.
    const dy = camera.y - f.y, inv = 1 / Math.max(.01, Math.hypot(distance, dy));
    const dot = (dx * f.nx + dy * f.ny + dz * f.nz) * inv;
    const fresnel = (1 - Math.abs(dot)) ** 3;
    const sunRay = 2 * dot * key * sign - (dx * sun[0] + dy * sun[1] + dz * sun[2]) * inv;
    const glint = key > 0 ? clamp(sunRay) ** 24 * (1 - night) : 0;
    tint = mix(tint, light.glass, .47 + night * .41);
    tint = mix(tint, light.sky, (.08 + .21 * key + .37 * fresnel) * (1 - night));
    tint = mix(tint, light.glint, .37 * glint);
    // Rows above the eye catch more sky. Lower floors reflect the quay.
    f.heightScale = 190 / Math.max(100, distance);
    f.heightBias = 36 - camera.y * f.heightScale;
    f.heightScale /= f.ty;
  } else {
    const shade = .42 - .4 * key - .14 * Math.abs(f.ny);
    tint = mix(tint, light.wall, shade * (1 - night) + night * .75);
    tint = mix(tint, light.horizon, key * (.15 * day + .34 * dusk));
    if (f.kind === 'pool') tint = mix(tint, rgb(31, 196, 195), .43 - .17 * night);
    if (f.kind === 'steel') tint = mix(tint, light.sky, .13 + .12 * night);
    // Thin leaves pass warm light toward the viewer. Exclude lawns and
    // broad planted decks that use the same palette as the tree crowns.
    if (f.kind === 'park' && facing < 0 && f.radius < 16 && f.y > 4) {
      const dy = camera.y - f.y;
      const back = clamp(-(dx*sun[0] + dy*sun[1] + dz*sun[2]) / Math.max(.01, Math.hypot(distance, dy)));
      tint = mix(tint, light.leaf, -facing * (.09 + .48 * back*back) * (1 - night));
    }
    if (f.pool || f.seawall) {
      f.glint = light.glint;
      f.strength = 119 * key * sun[1] * (1 - night) * (1 - haze);
    }
  }
  f.base = mix(tint, light.haze, haze);
  if (f.window) {
    const detail = (1 - smooth((distance - 940) / 2350)) * (1 - .52 * haze);
    f.pattern = detail > .01;
    f.frame = mix(f.base, f.kind === 'glass' ? light.wall : f.tint, detail * (f.kind === 'glass' ? .57 : .58 - night * .3));
    f.shine = mix(f.base, light.horizon, detail * (.16 - .12 * night));
    f.dark = mix(f.base, light.wall, detail * .29);
    f.top = mix(f.base, light.sky, detail * (.8 - .4 * night));
    f.cool = mix(f.base, rgb(204, 232, 255), detail * (.09 + .47 * dusk + .79 * night));
    f.lamp = mix(f.base, light.lamp, detail * (.13 + dusk * .6 + night * .84) * (1 - .7 * haze));
    f.dim = mix(f.base, f.lamp, .58);
    f.lit = 3 + 27 * dusk + 59 * night;
    f.bright = f.lit * .58;
  }
}

function cameraFor({eye, forward, right, up, lens}, width, height) {
  const halfW = width / (height * lens), halfH = 1 / lens;
  return {
    halfW, halfH, clipX: Math.hypot(1, halfW), clipY: Math.hypot(1, halfH),
    x: eye[0], y: eye[1], z: eye[2], fx: forward[0], fy: forward[1], fz: forward[2],
    rx: right[0], rz: right[2], ux: up[0], uy: up[1], uz: up[2],
    focal: height * lens / 2, width, height,
  };
}

function spans(height) {
  return {height, lo: 0, hi: 0, left: new Float64Array(height), right: new Float64Array(height)};
}

function target(width, height, pixels) {
  return {
    ...spans(height), width, pixels: pixels || new Uint32Array(width * height),
    depth: new Float32Array(width * height),
  };
}

// Clip in camera space before dividing by depth. The two scratch buffers
// hold camera coordinates, then pixel x/y, f/z and perspective texture UVs.
function project(f, camera, mirror, temp, screen) {
  const {x, y, z, fx, fy, fz, rx, rz, ux, uy, uz, focal, width, height} = camera;
  const near = .35, p = f.points, size = p.length * 5;
  // Reject only spheres entirely outside the frustum. Large ground faces
  // and geometry crossing the eye still need the exact clipping below.
  const cx = f.x - x, cy = (mirror ? -f.y : f.y) - y, cz = f.z - z;
  const depth = fx * cx + fy * cy + fz * cz;
  if (depth + f.radius < near ||
    Math.abs(rx * cx + rz * cz) > camera.halfW * depth + camera.clipX * f.radius ||
    Math.abs(ux * cx + uy * cy + uz * cz) > camera.halfH * depth + camera.clipY * f.radius) return 0;
  let count = 0, any = false, i = 0;
  for (const point of p) {
    const dx = point[0] - x, dy = (mirror ? -point[1] : point[1]) - y, dz = point[2] - z;
    temp[i] = rx * dx + rz * dz;
    temp[i + 1] = ux * dx + uy * dy + uz * dz;
    temp[i + 2] = fx * dx + fy * dy + fz * dz;
    if (temp[i + 2] >= near) any = true;
    if (f.window) {
      temp[i + 3] = point[0] * f.tx + point[2] * f.tz;
      temp[i + 4] = point[1] * f.ty;
    } else if (f.ground || f.pool) {
      temp[i + 3] = point[0]; temp[i + 4] = point[2];
    } else if (f.seawall) {
      temp[i + 3] = point[0] * f.nz - point[2] * f.nx;
      temp[i + 4] = point[1];
    }
    i += 5;
  }
  if (!any) return 0;
  let outside = 15;
  for (let a = size - 5, b = 0; b < size; a = b, b += 5) {
    const da = temp[a + 2], db = temp[b + 2];
    if ((da < near) !== (db < near) && da !== near && db !== near) {
      const k = (near - da) / (db - da), d = focal / near;
      const sx = width * .5 + d * (temp[a] + k * (temp[b] - temp[a]));
      const sy = height * .5 - d * (temp[a + 1] + k * (temp[b + 1] - temp[a + 1]));
      screen[count++] = sx; screen[count++] = sy; screen[count++] = d;
      screen[count++] = d * (temp[a + 3] + k * (temp[b + 3] - temp[a + 3]));
      screen[count++] = d * (temp[a + 4] + k * (temp[b + 4] - temp[a + 4]));
      outside &= (sx < 0) | (sx > width) << 1 | (sy < 0) << 2 | (sy > height) << 3;
    }
    if (db < near) continue;
    const d = focal / db, sx = width * .5 + d * temp[b], sy = height * .5 - d * temp[b + 1];
    screen[count++] = sx; screen[count++] = sy; screen[count++] = d;
    screen[count++] = d * temp[b + 3]; screen[count++] = d * temp[b + 4];
    outside &= (sx < 0) | (sx > width) << 1 | (sy < 0) << 2 | (sy > height) << 3;
  }
  return outside ? 0 : count;
}

// Projected convex faces have one horizontal span per row. The camera
// and the static shadow maps use the same half-open pixel convention.
function scanEdges(t, p, size, det) {
  const {height, left, right} = t;
  let lo = height, hi = 0;
  for (let j = size - 5, k = 0; k < size; j = k, k += 5) {
    const x0 = p[j], y0 = p[j + 1], x1 = p[k], y1 = p[k + 1];
    const start = Math.max(0, Math.ceil(Math.min(y0, y1) - .5));
    const end = Math.min(height, Math.ceil(Math.max(y0, y1) - .5));
    if (start >= end) continue;
    lo = Math.min(lo, start); hi = Math.max(hi, end);
    const edge = (y1 > y0) === (det > 0) ? right : left;
    const slope = (x1 - x0) / (y1 - y0);
    let pos = x0 + (start + .5 - y0) * slope;
    for (let row = start; row < end; row++, pos += slope) edge[row] = pos;
  }
  t.lo = lo; t.hi = hi;
}

// Interpolate the moving axis of each caustic to avoid time quantization.
function causticWave(noise, across, along) {
  const x = Math.floor(across) & 255, y = Math.floor(along);
  const a = noise[((y & 255) << 8) + x], b = noise[(((y+1) & 255) << 8) + x];
  return a + (b - a) * (along - y);
}

function raster(f, t, p, size, mirror, field, focal) {
  const {width, left, right, depth, pixels} = t;
  const {noise, rooms, shadows, cast, shadowPower, quay, power} = field;
  const x = p[0], y = p[1], a = p[5] - x, b = p[6] - y;
  let c, d, det = 0, i = 10;
  for (; i < size; i += 5) {
    c = p[i] - x; d = p[i + 1] - y; det = a * d - c * b;
    if (Math.abs(det) > .0001) break;
  }
  if (i >= size) return;
  // Reciprocal depth and UV/depth are linear in screen space.
  const zx = ((p[7] - p[2]) * d - (p[i + 2] - p[2]) * b) / det;
  const zy = ((p[i + 2] - p[2]) * a - (p[7] - p[2]) * c) / det;
  const caustics = (f.pool || f.seawall) && f.strength >= 1;
  const textured = (f.window && f.pattern) || f.ground || caustics;
  let ux, uy, vx, vy;
  if (textured) {
    ux = ((p[8] - p[3]) * d - (p[i + 3] - p[3]) * b) / det;
    uy = ((p[i + 3] - p[3]) * a - (p[8] - p[3]) * c) / det;
    vx = ((p[9] - p[4]) * d - (p[i + 4] - p[4]) * b) / det;
    vy = ((p[i + 4] - p[4]) * a - (p[9] - p[4]) * c) / det;
  }
  scanEdges(t, p, size, det);
  for (let row = t.lo; row < t.hi; row++) {
    const start = Math.max(0, Math.ceil(left[row] - .5)), end = Math.min(width, Math.ceil(right[row] - .5));
    const dx = start + .5 - x, dy = row + .5 - y;
    let z = p[2] + zx * dx + zy * dy;
    let index = row * width + start, limit = row * width + end;
    if (!textured) {
      for (; index < limit; index++, z += zx) {
        if (z <= depth[index]) continue;
        depth[index] = z; pixels[index] = f.base;
      }
    } else {
      let u = p[3] + ux * dx + uy * dy, v = p[4] + vx * dx + vy * dy;
      if (caustics) {
        // Two crossing, drifting contours suggest light concentrated by the
        // moving surface. Limit reflected light to the wet edge of a wall.
        for (; index < limit; index++, z += zx, u += ux, v += vx) {
          if (z <= depth[index]) continue;
          depth[index] = z;
          const s = u / z, h = v / z;
          const strength = f.strength * (f.pool ? 1 : clamp(1 - h*.42)) * clamp(z*.65);
          const a = causticWave(noise, s*9, h*13 + field.time*5);
          const b = causticWave(noise, h*19, s*17 - field.time*3);
          const glint = Math.max(0, 1 - Math.abs(a - b) / 16);
          pixels[index] = blend(f.base, f.glint, glint * glint * strength | 0);
        }
        continue;
      }
      if (f.ground) {
        // Horizontal ground shares one distance per row, even where very
        // large shoreline triangles meet. The noise is fixed in world space.
        const inverse = Math.abs(zx) < 1e-12 ? 1 / z : 0;
        // Soften the end of the outer bank into the same horizon as the
        // adjacent water, including in a long view down the channel.
        const range = focal / z;
        const edge = smooth((range - 1900) / 1350);
        const sky = edge ? mix(f.haze, f.horizon, edge) : f.haze;
        const haze = Math.round((226 + 30*edge) * smooth((range - 170) / 2650));
        for (; index < limit; index++, z += zx, u += ux, v += vx) {
          if (z <= depth[index]) continue;
          depth[index] = z;
          const d = inverse || 1 / z, x = u * d, y = v * d;
          const n = noise[((y * .7 & 255) << 8) + (x * .7 & 255)];
          let tint = n > 128 ? blend(f.base, f.grain, n - 128) : blend(f.base, f.shade, 128 - n);
          if (Math.abs(x) < EXTENT && Math.abs(y) < EXTENT) {
            const tx = x / SHADOW_SCALE + MAP_CENTER, ty = y / SHADOW_SCALE + MAP_CENTER;
            const texel = (ty | 0) * SHADOW_SIZE + (tx | 0);
            const shade = shadows[texel] + (cast[texel] * shadowPower >> 4);
            if (shade) tint = blend(tint, f.shade, shade);
            if (power) {
              const light = sampleQuayLighting(quay, tx, ty) * power;
              if (light >= 1) tint = blend(tint, field.lamp, light | 0);
            }
          }
          pixels[index] = haze ? blend(tint, sky, haze) : tint;
        }
        continue;
      }
      for (; index < limit; index++, z += zx, u += ux, v += vx) {
        if (z <= depth[index]) continue;
        depth[index] = z;
        const s = u / z, h = v / z, col = Math.floor(s), floor = Math.floor(h);
        const room = rooms[(floor & 63) * 64 + (col & 63)];
        const mullion = !mirror && z > .72 && (s - col < .12 || h - floor < .17);
        if (!mullion && room < f.lit) {
          pixels[index] = room >= f.bright ? f.dim : room % 5 ? f.lamp : f.cool;
          continue;
        }
        const pane = mullion ? f.frame : room < 85 ? f.dark : room < 194 ? f.base : f.shine;
        const reflectedSky = Math.min(138, f.heightBias + floor * f.heightScale) | 0;
        // The first storeys catch less ambient sky than the top floors.
        const glass = reflectedSky > 0 ? blend(pane, f.top, reflectedSky) : pane;
        pixels[index] = h < 7 ? blend(glass, f.dark, clamp(1 - h/7)*138 | 0) : glass;
      }
    }
  }
}

// Bake a soft contact shadow along the base of each building. This is
// deliberately direction-independent, so sunrise and sunset can share it.
function contactShadows(city) {
  const map = new Uint8Array(SHADOW_SIZE * SHADOW_SIZE);
  for (const f of city) {
    if (f.y < 6 || Math.abs(f.ny) > .3) continue;
    const points = f.points;
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      if (a[1] > 8 || b[1] > 8) continue;
      const dx = b[0] - a[0], dz = b[2] - a[2];
      const steps = Math.ceil(Math.hypot(dx, dz) / SHADOW_SCALE);
      for (let j = 0; j < steps; j++) {
        const x = Math.round((a[0] + dx * j / steps) / SHADOW_SCALE + MAP_CENTER);
        const z = Math.round((a[2] + dz * j / steps) / SHADOW_SCALE + MAP_CENTER);
        if (x < 7 || x >= SHADOW_SIZE - 7 || z < 7 || z >= SHADOW_SIZE - 7) continue;
        for (let k = -6; k <= 6; k++) {
          for (let m = -6; m <= 6; m++) {
            const index = (z + k) * SHADOW_SIZE + x + m;
            map[index] = Math.max(map[index], 122 / (1 + .28 * (k * k + m * m)));
          }
        }
      }
    }
  }
  return map;
}

// Project the static mesh on to the park and streets from both low sun
// directions. Use the same scan converter as the camera, once at setup.
function sunShadows(city, direction) {
  const size = SHADOW_SIZE;
  const mask = new Uint8Array(size * size), horizontal = new Uint8Array(mask.length);
  const t = spans(size), p = new Float64Array(12 * 5);
  for (const f of city) {
    if (f.y < 5 || f.kind === 'light') continue;
    let count = 0;
    for (const [x, y, z] of f.points) {
      const length = (y - 3) * direction;
      p[count] = (x + length * .91) / SHADOW_SCALE + MAP_CENTER;
      p[count + 1] = (z + length * .416) / SHADOW_SCALE + MAP_CENTER;
      count += 5;
    }
    const det = (p[5] - p[0]) * (p[11] - p[1]) - (p[10] - p[0]) * (p[6] - p[1]);
    if (Math.abs(det) < .0001) continue;
    scanEdges(t, p, count, det);
    for (let row = t.lo; row < t.hi; row++) {
      const first = Math.max(0, Math.ceil(t.left[row] - .5));
      const end = Math.min(size, Math.ceil(t.right[row] - .5));
      if (first < end) mask.fill(1, row * size + first, row * size + end);
    }
  }
  // Separable blur, with 0..16 coverage in each shadow texel.
  for (let row = 0; row < size; row++) {
    for (let i = row * size + 1; i < (row + 1) * size - 1; i++) {
      horizontal[i] = mask[i - 1] + 2 * mask[i] + mask[i + 1];
    }
  }
  for (let i = size; i < mask.length - size; i++) mask[i] = horizontal[i - size] + 2 * horizontal[i] + horizontal[i + size];
  return mask;
}

// One periodic field, sampled in world coordinates on both land and the
// cloud plane. Bake the octaves once instead of evaluating noise per frame.
function weather(samples) {
  const field = new Uint8Array(256 * 256).fill(128);
  for (let cells = 8, amplitude = 60; cells <= 128; cells *= 2, amplitude *= .54) {
    const step = cells / 256;
    for (let y = 0; y < 256; y++) {
      const row = Math.floor(y * step), dy = smooth(y * step - row);
      const a = (row & 63) * 64, b = ((row + 1) % cells & 63) * 64;
      for (let x = 0; x < 256; x++) {
        const col = Math.floor(x * step), dx = smooth(x * step - col);
        const l = col & 63, r = (col + 1) % cells & 63;
        const top = samples[a + l] * (1 - dx) + samples[a + r] * dx;
        const bottom = samples[b + l] * (1 - dx) + samples[b + r] * dx;
        field[y * 256 + x] += Math.round(amplitude * (top * (1 - dy) + bottom * dy));
      }
    }
  }
  return field;
}

// Periodic slopes and roughness from the seeded height field. Seven bits
// per lane let the pixel loop add two octaves without carrying between them.
function waterNormals(noise) {
  const slopes = new Uint32Array(noise.length);
  for (let i = 0; i < noise.length; i++) {
    const row = i & 0xff00;
    const dx = noise[row + ((i-1) & 255)] - noise[row + ((i+1) & 255)];
    const dz = noise[(i-256) & 65535] - noise[(i+256) & 65535];
    const x = Math.max(0, Math.min(127, 64 + dx*2));
    const z = Math.max(0, Math.min(127, 64 + dz*2));
    slopes[i] = x | z << 8 | (noise[i] >> 1) << 16;
  }
  return slopes;
}

// The wake is on the water plane. Work in metres along the boat's local
// axes so the crest meets the hull as the chase camera moves to the bow.
function washRow(wake, camera, distance, elevation, width, time) {
  const [x,z,s,c] = wake.pose;
  const dx = camera.x - x + (camera.fx + camera.ux * elevation) * distance;
  const dz = camera.z - z + (camera.fz + camera.uz * elevation) * distance;
  const trail = -s * dx - c * dz;
  if (trail < -1 || trail > 32) return null;
  const metres = distance / camera.focal;
  return {
    trail, intensity:wake.power * smooth((trail+1)*.46) * (1-smooth((trail-5)/27)),
    flow:trail - time * 7.4, offset:s * dz - c * dx - metres * width * .5, metres,
  };
}

function foamAt(wash, x, wave, noise, waves) {
  const {trail, offset, metres, intensity, flow} = wash;
  const cross = offset + metres * x, side = Math.abs(cross);
  if (side > 2.8 + trail * .55) return 0;
  const aft = Math.max(0, trail - 4.6);
  const swirl = (noise[((flow*19 & 255) << 8) + (cross*31 & 255)] - 128) / 113;
  const variation = waves[((flow*13 & 63) << 6) + (cross*22 & 63)];
  // Displacement of the V-shaped bow wave, plus spreading propeller wash.
  const turbulent = side + wave * .18 + swirl * .64 + variation * .12;
  const ridge = clamp(1 - Math.abs(turbulent - 1.3 - .25 * trail) / (.36 + .085 * trail));
  const thrust = clamp(1 - Math.abs(turbulent - .79) / (.36 + .36 * aft)) * clamp(4 * aft);
  const sheet = clamp((1.5 + .2 * aft - side) * 1.5) * clamp(aft * .8);
  return intensity * clamp((ridge * .9 + thrust * .68 + sheet * .32) * (.84 + .37 * variation + swirl * .66));
}

function background(t, reflection, camera, light, time, {waves, noise, slopes}, wake) {
  const {width, height, pixels, depth} = t;
  const {fx, fy, fz, rx, rz, ux, uy, uz, focal} = camera;
  const [sx, sy, sz] = light.sun;
  const sd = fx * sx + fy * sy + fz * sz;
  const sunX = width * .5 + focal * (rx * sx + rz * sz) / Math.max(.01, sd);
  const sunY = height * .5 - focal * (ux * sx + uy * sy + uz * sz) / Math.max(.01, sd);
  const sun = sd > .1 && light.night < 1 && sunX > -focal && sunX < width + focal;
  const halo = mix(rgb(255, 154, 83), rgb(255, 255, 219), light.day);
  const disc = rgb(255, 250, 215), strength = 1 - light.night;
  const wr = reflection.width, hr = reflection.height, stepX = wr / width;
  // Project the reflected sun separately. Its centre can be in view when
  // the real sun is above the top of the canvas.
  const reflectedDepth = sd - 2*fy*sy;
  const glintX = (rx*sx + rz*sz) / Math.max(.01, reflectedDepth);
  const glintY = (ux*sx - uy*sy + uz*sz) / Math.max(.01, reflectedDepth);
  const glints = reflectedDepth > .1 && Math.abs(glintX) < camera.halfW + .5 && strength > 0;
  // Blur the reflected window grid down the water before rippling it.
  // Empty texels use zero to let the open-water sky gradient show through.
  const froth = mix(rgb(211, 248, 241), rgb(104, 176, 188), light.night);
  const reflected = reflection.pixels;
  // Transform both slope axes into the camera's basis. The factor scales
  // the packed gradients into reflection offsets.
  const forwardX = fx / 83, forwardZ = fz / 83, sideX = rx / 83, sideZ = rz / 83;
  const sparkleX = width*.5 + focal*glintX;
  const crossWind = time*17, downWind = time*21;
  for (let i = wr; i < reflected.length - wr; i++) {
    if (reflected[i] && reflected[i - wr] && reflected[i + wr]) {
      reflected[i] = blend(reflected[i], blend(reflected[i - wr], reflected[i + wr], 128), 113);
    }
  }
  for (let y = 0; y < height; y++) {
    const elevation = (height * .5 - y - .5) / focal, up = fy + elevation * uy;
    const start = y * width;
    if (up >= 0) {
      const row = mix(mix(light.horizon, light.sky, smooth(up * 4.5)), light.top, smooth(up * 1.8));
      const dy = (y - sunY) / focal, cloud = smooth(up * 14) * (.95 - light.night * .67);
      const scale = 52.5 / (up + .17);
      const stepU = rx * scale / focal, stepV = rz * scale * .62 / focal;
      let u = (fx + elevation * ux) * scale - width * .5 * stepU + time * .29;
      let v = (fz + elevation * uz) * scale * .62 - width * .5 * stepV;
      // The atmospheric gradients are smooth over two horizontal pixels.
      // Keep the depth test at native resolution for every skyline edge.
      const stride = sun ? 1 : 2;
      for (let x = 0; x < width; x += stride, u += stepU * stride, v += stepV * stride) {
        const i0 = start + x, pair = stride === 2 && x + 1 < width;
        if (depth[i0] && (!pair || depth[i0 + 1])) continue;
        const a = Math.floor(u), b = Math.floor(v), du = u - a, dv = v - b;
        const i = (a & 255) << 8, j = ((a + 1) & 255) << 8;
        const l = b & 255, r = (b + 1) & 255;
        const n = (noise[i + l] * (1 - dv) + noise[i + r] * dv) * (1 - du) +
          (noise[j + l] * (1 - dv) + noise[j + r] * dv) * du;
        let tint = blend(row, light.cloud, cloud * Math.min(178, Math.max(0, (n - 120) * 3.2)) | 0);
        if (sun) {
          const dx = (x - sunX) / focal, r2 = dx * dx + dy * dy;
          tint = r2 < .00047 ? mix(tint, disc, strength) :
            blend(tint, halo, (210 * strength / (1 + 55 * r2)) | 0);
        }
        if (!depth[i0]) pixels[i0] = tint;
        if (pair && !depth[i0 + 1]) pixels[i0 + 1] = tint;
      }
      continue;
    }
    const waterDepth = -up * focal / camera.y;
    const incidence = smooth(-up * 1.9);
    const distance = -camera.y / up, fog = smooth((distance - 880) / 2860);
    const water = mix(mix(light.far, light.near, .21 + .79 * incidence), light.horizon, fog);
    const wash = wake && distance < 60 && washRow(wake, camera, distance, elevation, width, time);
    // Intersect the camera rays with the bay. The normal map moves with
    // the wind, not the camera. Fade the capillary ripples at distance.
    const stepU = rx * distance * 4 / focal, stepV = rz * distance * 8 / focal;
    let u = (camera.x + (fx + ux*elevation)*distance)*2 - width*.25*stepU + time;
    let v = (camera.z + (fz + uz*elevation)*distance)*4 - width*.25*stepV - time*2;
    const row = y * hr / height;
    const amplitude = (1 - fog) * (1 - .78 * smooth((distance - 36) / 615));
    const reflectX = wr * .021 * amplitude, reflectY = hr * .081 * amplitude;
    const glint = glints && Math.abs(elevation - glintY) < .6;
    let previous = 0;
    for (let x = 0; x < width; x += 2, u += stepU, v += stepV) {
      const i = start + x;
      const first = depth[i] < waterDepth;
      const second = x + 1 < width && depth[i + 1] < waterDepth;
      if (!first && !second) { previous = 0; continue; }
      const swell = slopes[((Math.floor(v) & 255) << 8) + (Math.floor(u) & 255)];
      const chop = slopes[((Math.floor(v*9.8+downWind) & 255) << 8) + (Math.floor(u*7.74-crossWind) & 255)];
      const packed = swell + chop;
      const nx = (packed & 255) - 128, nz = ((packed >> 8) & 255) - 128;
      const wave = nx*forwardX + nz*forwardZ, tilt = nx*sideX + nz*sideZ;
      const roughness = (packed >> 16) * (1/255);
      const ripple = .36 + 1.2 * roughness;
      const ry = Math.max(0, Math.min(hr - 1, row + wave * reflectY * ripple | 0));
      const column = Math.max(0, Math.min(wr - 1, x * stepX + tilt * reflectX * ripple | 0));
      const reflectionTint = reflected[ry * wr + column];
      let tint = water;
      if (reflectionTint) {
        const grazing = clamp(1 + up + .12 * wave);
        const opacity = (106 + 107 * grazing*grazing*grazing - 20 * roughness) | 0;
        tint = blend(tint, reflectionTint, opacity);
      }
      tint = wave > 0 ? blend(tint, light.far, wave * amplitude * 91 | 0) :
        blend(tint, light.deep, -wave * amplitude * 96 | 0);
      if (glint) {
        const across = (x - sparkleX) / focal - .17 * tilt * up;
        const along = elevation - glintY + .28 * wave;
        const error = 244 * across * across + 90 * along * along;
        const spec = 54 / (1 + error) + 193 * clamp(1 - error * (5 - 2 * roughness));
        tint = blend(tint, light.glint, spec * strength * (1 - fog) | 0);
      }
      if (wash) {
        const opacity = foamAt(wash, x + 1, wave, noise, waves);
        tint = blend(tint, froth, Math.round(240 * opacity));
      }
      // Interpolate the half-width wave field, preserving the hull contour.
      if (first) pixels[i] = previous ? blend(previous, tint, 128) : tint;
      if (second) pixels[i + 1] = tint;
      previous = tint;
    }
  }
}

// On stills and exported frames, darken close concave edges. Inverse depth
// is linear over flat faces so opposite taps cancel inclines. Reject large
// discontinuities to avoid halos where a roof crosses the distant skyline.
function recesses({width, height, depth, pixels}, focal) {
  const radius = Math.max(2, Math.round(height / 164));
  const offset = width * radius;
  function pair(left, right, center, range) {
    if (Math.abs(left-center) > range || Math.abs(right-center) > range) return 0;
    return Math.max(0, left + right - center * 2);
  }
  for (let y = radius; y < height - radius; y++) {
    const end = (y+1)*width - radius;
    for (let i = y*width + radius; i < end; i++) {
      const z = depth[i];
      if (!z) continue;
      const range = Math.min(.25*z, z*z*25/focal);
      const gap = pair(depth[i-radius], depth[i+radius], z, range) +
        pair(depth[i-offset], depth[i+offset], z, range);
      if (gap > .012*range) pixels[i] = blend(pixels[i], 0xff211409, Math.min(44, gap*91/range) | 0);
    }
  }
}

// Project a sparse, stable sky and soft glows from authored promenade lamps.
// Consult the same depth buffer so neither shines through foreground objects.
function nightLights(t, camera, light, {waves, lamps}) {
  const {width, height, pixels, depth} = t;
  const {fx, fy, fz, rx, rz, ux, uy, uz, focal} = camera;
  const power = .44 * light.dusk + light.night;
  if (!power) return;
  const stars = light.night ? 520 : 0;
  for (let i = 0; i < stars + lamps.length; i++) {
    const lamp = i < stars ? null : lamps[i - stars];
    const x = lamp ? lamp.x - camera.x : waves[3 * i];
    const y = lamp ? lamp.y - camera.y : .08 + Math.abs(waves[3 * i + 1]);
    const z = lamp ? lamp.z - camera.z : waves[3 * i + 2];
    const d = x * fx + y * fy + z * fz;
    if (d < (lamp ? .35 : .01)) continue;
    const lens = focal / d;
    const cx = width / 2 + (x * rx + z * rz) * lens;
    const cy = height / 2 - (x * ux + y * uy + z * uz) * lens;
    if (cx < 0 || cy < 0 || cx >= width || cy >= height) continue;
    const center = Math.floor(cy) * width + Math.floor(cx);
    if (!lamp) {
      if (!depth[center]) pixels[center] = blend(pixels[center], 0xffffffff, light.night * (58 + 64 * y) | 0);
      continue;
    }
    if (depth[center] > lens * 1.02) continue;
    const radius = Math.max(2, Math.min(10, lens * 4));
    for (let row = Math.max(0, Math.floor(cy - radius)); row < Math.min(height, cy + radius); row++) {
      for (let col = Math.max(0, Math.floor(cx - radius)); col < Math.min(width, cx + radius); col++) {
        const dx = (col + .5 - cx) / radius, dy = (row + .5 - cy) / radius;
        const amount = Math.max(0, 1 - dx * dx - dy * dy);
        const k = row * width + col;
        if (depth[k] < lens * 1.02) pixels[k] = blend(pixels[k], lamp.tint, power * amount ** 3 * 110 | 0);
      }
    }
  }
}

export function createSoftware(canvas, {faces, high = false}) {
  const context = canvas.getContext('2d', {alpha: false});
  if (!context) throw new Error('A 2D canvas is required to draw the bay.');
  const city = faces.map(f => prepare(f)), moving = [];
  const temp = new Float64Array(12 * 5), screen = new Float64Array(14 * 5);
  const rooms = new Uint8Array(4096), waves = new Float32Array(4096);
  let seed = 1341;
  for (let i = 0; i < rooms.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    rooms[i] = seed >>> 24; waves[i] = (seed & 65535) / 32768 - 1;
  }
  const noise = weather(waves);
  let field = {
    rooms, waves, noise, slopes: waterNormals(noise), shadows: contactShadows(city), quay: quayLighting(faces),
    east: sunShadows(city, -1), west: sunShadows(city, 1),
    lamps: city.filter(face => face.kind === 'light'),
  };
  // Opaque buildings can reject most of the ground beneath them in the
  // depth test. Preserve order within each group and never sort per frame.
  city.sort((a,b) => Number(a.ground)-Number(b.ground));
  let image, view, reflection, grade, destroyed = false;
  function draw(frame) {
    const {width, height} = canvas;
    if (destroyed || !width || !height) return;
    if (!view || width !== view.width || height !== view.height) {
      image = context.createImageData(width, height);
      grade = createGrade(width, height, high);
      view = target(width, height, new Uint32Array(image.data.buffer));
      reflection = target(Math.ceil(width / 3), Math.ceil(height / 3));
    }
    const basis = cameraBasis(frame), light = lighting(frame.hour);
    field.time = frame.time;
    field.power = .72 * light.night + .17 * light.dusk;
    field.lamp = light.lamp;
    field.cast = light.sun[0] > 0 ? field.east : field.west;
    field.shadowPower = Math.round(Math.abs(light.sun[0]) * (1 - light.night) * 105);
    const camera = cameraFor(basis, width, height);
    const mirror = cameraFor(basis, reflection.width, reflection.height);
    view.depth.fill(0); reflection.depth.fill(0); reflection.pixels.fill(0);
    const count = frame.moving?.length || 0;
    for (let i = 0; i < count; i++) moving[i] = prepare(frame.moving[i], moving[i]);
    for (let i = 0; i < city.length + count; i++) {
      const face = i < city.length ? city[i] : moving[i - city.length];
      const n = project(face, camera, false, temp, screen);
      if (n) {
        shade(face, camera, light);
        raster(face, view, screen, n, false, field, camera.focal);
      }
      if (face.y <= 1 || face.kind === 'road' || face.kind === 'park') continue;
      const m = project(face, mirror, true, temp, screen);
      if (!m) continue;
      if (!n) shade(face, camera, light);
      raster(face, reflection, screen, m, true, field, mirror.focal);
    }
    background(view, reflection, camera, light, frame.time, field, frame.wake);
    if (high) recesses(view, camera.focal);
    nightLights(view, camera, light, field);
    grade(view.pixels, light);
    context.putImageData(image, 0, 0);
  }
  function destroy() {
    destroyed = true;
    city.length = moving.length = 0;
    field = image = view = reflection = grade = null;
  }
  return {draw, destroy};
}
