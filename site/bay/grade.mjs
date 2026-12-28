import {clamp, smooth} from './projection.mjs';

const edge = t => t * t;
const code = t => Math.round(255 * clamp(t, 0, 1));

// Match the GPU's exposure and Narkowicz ACES fit in a small lookup table.
// The software scene has eight-bit channels, so glow is applied after the fit.
export function film(c) {
  const square = c*c;
  const x = .58*square + .065*c + .46*square*square*square;
  return Math.sqrt((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14));
}

// A display-space approximation of the GPU grade. Cache the channel curves
// and edge falloff. Diffusion runs at quarter size. Stills and video use one
// additional scanline for contrast-adaptive antialiasing.
export function createGrade(width, height, detailed = false) {
  const above = detailed ? new Uint32Array(width) : null;
  const red = new Uint8Array(256), green = new Uint8Array(256), blue = new Uint8Array(256);
  const light = new Uint8Array(256);
  const w = Math.ceil(width/4), h = Math.ceil(height/4);
  const glow = new Uint16Array(w*h), temp = new Uint16Array(w*h);
  const vignette = new Uint8Array(w*h);
  for (let y = 0; y < h; y++) {
    const v = edge((y+.5)*2/h - 1);
    for (let x = 0; x < w; x++) {
      const u = edge((x+.5)*2/w - 1);
      vignette[y*w+x] = Math.round(8 * edge(u+v));
    }
  }

  let lastDusk, lastNight;
  function exposure({dusk, night}) {
    if (lastDusk === dusk && lastNight === night) return;
    lastDusk = dusk;
    lastNight = night;
    const knee = .69 - .19 * (night + dusk * .4);
    const strength = .12 + dusk * .20 + night * .45;
    for (let i = 0; i < 256; i++) {
      const c = i/255;
      const toe = 1 - smooth((c-.04)/.46);
      const shoulder = smooth((c-.49)/.47) * dusk;
      const base = c+.023*toe*night;
      red[i] = code(film(Math.max(0,base - .005*toe + .029*shoulder)));
      green[i] = code(film(base + .007*toe + .007*shoulder));
      blue[i] = code(film(base + .024*toe - .013*shoulder));
      light[i] = code(strength * c*c * smooth((c-knee)/(.98-knee)));
    }
  }

  function scatter(pixels) {
    glow.fill(0);
    // Accumulate the bright pixels *before* shrinking the frame. This keeps
    // lit windows and the thin illuminated rails visible in the night shot.
    for (let y = 0; y < height; y++) {
      const line = y*width, row = (y>>2)*w;
      for (let x = 0; x < width; x++) {
        const c = pixels[line+x];
        const luminance = ((c&255) * 3 + ((c>>8)&255) * 4 + ((c>>16)&255)) >> 3;
        glow[row+(x>>2)] += light[luminance];
      }
    }
    // The separable kernel sums to eight on each axis. Combined with the
    // 16 source pixels per cell that makes a 10-bit normalization.
    for (let y = 0; y < h; y++) {
      const lo = y*w, hi = lo+w-1;
      for (let i = lo; i <= hi; i++) {
        temp[i] = 2 * (glow[Math.max(lo,i-1)] + glow[i] + glow[Math.min(hi,i+1)])
          + glow[Math.max(lo,i-2)] + glow[Math.min(hi,i+2)];
      }
    }
    for (let y = 0; y < h; y++) {
      const a = Math.max(0,y-2)*w, b = Math.max(0,y-1)*w;
      const c = y*w, d = Math.min(h-1,y+1)*w, e = Math.min(h-1,y+2)*w;
      for (let x = 0; x < w; x++) {
        glow[c+x] = (temp[a+x] + 2*(temp[b+x] + temp[c+x] + temp[d+x]) + temp[e+x] + 512) >> 10;
      }
    }
  }

  return (pixels, light) => {
    exposure(light);
    scatter(pixels);
    if (above) softenEdges(pixels, width, height, above);
    for (let y = 0; y < height; y++) {
      const row = (y>>2)*w, line = y*width;
      for (let x = 0; x < width; x++) {
        const i = line+x, j = row+(x>>2), c = pixels[i];
        const r = red[c&255], g = green[(c>>8)&255], b = blue[(c>>16)&255];
        const lift = glow[j], gain = 256 - lift - vignette[j];
        // Accumulate red and blue together. Only the low eight fractional
        // bits are discarded from either channel.
        const rb = (((r | b<<16)*gain)>>>8)&0xff00ff;
        pixels[i] = 0xff000000 | ((rb | (g*gain & 0xff00)) + lift*0x010101);
      }
    }
  };
}

// Keep the original neighbours while writing back to the same image. A
// flat run or a gradient gets no blur. A thin high-contrast highlight mixes
// with its four neighbours in proportion to how far it stands above them.
function softenEdges(pixels, width, height, above) {
  const luma = c => ((c&255)*3 + ((c>>8)&255)*4 + ((c>>16)&255)) >> 3;
  above.set(pixels.subarray(0, width));
  for (let y = 1; y < height-1; y++) {
    let i = y*width, left = pixels[i++];
    for (let x = 1; x < width-1; x++, i++) {
      const n = above[x], c = pixels[i], r = pixels[i+1], s = pixels[i+width];
      above[x] = c;
      const contrast = Math.abs(4*luma(c) - luma(n) - luma(left) - luma(s) - luma(r));
      if (contrast > 68) {
        const k = Math.min(24, (contrast-68)>>3);
        const m = 256 - 4*k;
        const rb = ((n&0xff00ff)+(s&0xff00ff)+(left&0xff00ff)+(r&0xff00ff))*k;
        const g = ((n&0xff00)+(s&0xff00)+(left&0xff00)+(r&0xff00))*k;
        pixels[i] = 0xff000000 | ((((c&0xff00ff)*m + rb)>>>8)&0xff00ff) |
          ((((c&0xff00)*m + g)>>>8)&0xff00);
      }
      left = c;
    }
  }
}
