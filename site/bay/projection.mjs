/** Perspective shared by labels, the minimap and the WebGL projection. */
export const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
export const radians = degrees => degrees * Math.PI / 180;
export const mix = (a, b, t) => a + (b - a) * t;
export const mixPoint = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
export const smooth = value => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};

export function cameraBasis({eye, center, fov}) {
  const x = center[0] - eye[0], y = center[1] - eye[1], z = center[2] - eye[2];
  const length = Math.hypot(x, y, z), floor = Math.hypot(x, z);
  if (!length || !floor || !(fov > 0 && fov < 180)) throw Error('Invalid bay camera');
  const forward = [x / length, y / length, z / length];
  const right = [-z / floor, 0, x / floor];
  const up = [-x * y / (length * floor), floor / length, -z * y / (length * floor)];
  return {eye, forward, right, up, lens: 1 / Math.tan(radians(fov) / 2)};
}

/** Return CSS pixel coordinates. Behind-camera points are never clamped into view. */
export function projectPoint({eye, forward, right, up, lens}, point, width, height) {
  const x = point[0] - eye[0], y = point[1] - eye[1], z = point[2] - eye[2];
  const dot = d => x * d[0] + y * d[1] + z * d[2];
  const depth = dot(forward);
  if (depth <= .35) return null;
  const scale = height * lens / (2 * depth);
  return {x: width / 2 + dot(right) * scale, y: height / 2 - dot(up) * scale, depth};
}

export function sunlight(hour) {
  const elevation = (hour - 6.6) / 12.4 * Math.PI;
  const night = smooth((hour - 18.92) / 1.0);
  const dusk = (1-smooth((Math.abs(hour-18.84)-.05)/1.9)) * (1-night);
  const warm = (1-smooth((hour-6.3)/1.6)) + dusk;
  const horizon = mixPoint(mixPoint([.82,.9,.96],[1.,.71,.47],warm),[.145,.235,.39],night);
  const zenith = mixPoint(mixPoint([.235,.56,.8],[.34,.46,.73],warm),[.009,.034,.095],night);
  const sun = [Math.cos(elevation)*.91,Math.max(.04,Math.sin(elevation)),Math.cos(elevation)*.416];
  const size = Math.hypot(...sun);
  return {night,dusk:clamp(warm,0,1),horizon,zenith,sun:sun.map(v=>v/size)};
}
