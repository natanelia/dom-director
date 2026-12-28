import {createGPU} from './gpu.mjs';
import {createSoftware} from './software.mjs';
import {buildWorld} from './world.mjs';
import {boatWake, raceFaces} from './entities.mjs';
import {boatCamera, skyCamera} from './simulation.mjs';
import {clamp} from './projection.mjs';

/** Bound pixel work independently of device zoom. Preserve the camera's
 * horizontal field of view when the player narrows to a phone screen. */
export function framing(camera, aspect) {
  const extra = clamp(1.38 / aspect, 1, 1.85);
  const fov = 360 / Math.PI * Math.atan(Math.tan(camera.fov * Math.PI / 360) * extra);
  return {...camera, fov};
}

// Compose the live cover with enough negative space for the headline. No
// downloaded poster, second canvas or background playback loop is needed.
function openingView(camera, racing, aspect) {
  const compact = matchMedia('(orientation: landscape) and (min-width: 520px) and (max-height: 540px)').matches;
  const mobile = !compact && matchMedia('(max-width: 820px), (max-aspect-ratio: 11/10)').matches;
  if (!racing) {
    const eye = mobile ? [-42, 97, 69] : [-68, 134, 45];
    const center = mobile ? [602, 96, 73] : [570, 72, -96];
    return {eye, center, fov: mobile ? 43 : clamp(75 / aspect, 35, 60)};
  }
  if (mobile) return {...camera, fov:64};
  const {eye, center} = camera;
  const dx = center[0] - eye[0], dz = center[2] - eye[2];
  return {eye, center:[center[0]+dz*.39, center[1]+1.05, center[2]-dx*.39], fov:65};
}

export function createGraphics(viewport, kind, {quality = 'auto'} = {}) {
  const capture = quality === 'capture';
  let canvas, renderer, drawingGPU = false, last, lastCover = false;
  let pressure = 0, probe = 0, previousDraw = 0, polish = 0;
  let coverView;

  function surface() {
    const node = document.createElement('canvas');
    node.setAttribute('aria-hidden', 'true');
    return node;
  }

  function dispose() {
    cancelAnimationFrame(probe);
    clearTimeout(polish);
    probe = polish = 0;
    coverView = null;
    canvas?.removeEventListener('webglcontextlost', lost);
    renderer?.destroy();
    canvas?.remove();
    renderer = null;
  }

  function fallback() {
    dispose();
    drawingGPU = false;
    canvas = surface();
    renderer = createSoftware(canvas, buildWorld({detail: capture ? 'high' : 'low'}));
    viewport.prepend(canvas);
    viewport.dataset.renderer = 'software';
  }

  function lost(event) {
    event.preventDefault();
    fallback();
    if (last) draw(last, lastCover);
  }

  function start() {
    canvas = surface();
    const gl = !capture && quality !== 'software' && canvas.getContext('webgl2', {
      alpha: false, antialias: true, failIfMajorPerformanceCaveat: quality === 'auto',
    });
    if (gl) {
      try {
        renderer = createGPU(canvas, gl, buildWorld({detail: 'high'}));
        canvas.addEventListener('webglcontextlost', lost);
        viewport.prepend(canvas);
        viewport.dataset.renderer = 'webgl2';
        drawingGPU = true;
        return;
      } catch (error) {
        // Drivers may expose WebGL but reject a shader or a render target.
        console.warn('Marina Bay is switching to the software renderer.', error);
      }
    }
    fallback();
  }

  // Only a sustained delay during motion should switch renderers. Even a
  // sequence of slow paused seeks must keep the same image at the same time.
  function measureDelay() {
    if (probe || quality !== 'auto') return;
    const start = performance.now();
    if (start - previousDraw > 1000) pressure = 0;
    previousDraw = start;
    probe = requestAnimationFrame(() => {
      probe = 0;
      pressure = !document.hidden && performance.now() - start >= 80 ? pressure + 1 : 0;
      if (pressure >= 5) {
        fallback();
        draw(last, lastCover);
      }
    });
  }

  function draw(state, cover = false, playing = false) {
    last = state;
    lastCover = cover;
    const width = viewport.clientWidth, height = viewport.clientHeight;
    if (!width || !height) return;
    if (!renderer) start();
    if (cover && width === coverView?.width && height === coverView.height) return coverView;
    clearTimeout(polish);
    coverView = null;
    // Capture is a fixed path, independent of throughput. Supersample stills
    // and local exports while capping the live software workload.
    const maxPixels = capture ? 2304000 : cover ? 1800000 : drawingGPU ? 1450000 : 390000;
    const density = capture ? devicePixelRatio * 1.5 : cover ? Math.max(1.5, devicePixelRatio) : devicePixelRatio;
    const scale = Math.min(density || 1, Math.sqrt(maxPixels / (width * height)));
    const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const racing = kind === 'run';
    const camera = racing ? boatCamera(state, state.bowAmount) : skyCamera(state);
    const view = cover ? openingView(camera, racing, width / height) : framing(camera, width / height);
    const frame = {...view, hour: cover ? (racing ? 19.22 : 18.94) : state.hour, time: state.time ?? 0,
      moving: racing ? raceFaces(state) : [], wake: racing ? boatWake(state) : null};
    if (drawingGPU) {
      if (playing && !cover) measureDelay();
      else {
        cancelAnimationFrame(probe);
        probe = pressure = 0;
      }
    }
    try {
      renderer.draw(frame);
    } catch (error) {
      if (!drawingGPU) throw error;
      console.warn('Marina Bay could not render this size on WebGL.', error);
      fallback();
      return draw(state, cover);
    }
    const result = {frame, width, height};
    if (cover) {
      coverView = result;
      if (!drawingGPU && !capture) {
        // The interactive renderer is usable immediately. Only a settled
        // cover gets the extra facade, shoreline and vegetation geometry.
        polish = setTimeout(() => {
          const still = createSoftware(canvas, buildWorld({detail:'high'}));
          try { still.draw(frame); } finally { still.destroy(); }
        }, 140);
      }
    }
    return result;
  }
  return {draw, destroy: dispose};
}

/** A small, bounded cache of the twelve stock compositions. Unknown scene IDs
 * get the editor's text treatment. Never re-render a live canvas for a thumbnail. */
const previews = new Map();
let scratch;
function previewSurface() {
  if (!scratch) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 144;
    scratch = {canvas, renderer:createSoftware(canvas, buildWorld({detail:'low'}))};
    // All cards in a list are populated synchronously. Build the geometry
    // and shadow fields once per batch, then retain only the small pictures.
    queueMicrotask(() => { scratch.renderer.destroy(); scratch = null; });
  }
  return scratch;
}

export function addPreview(parent, kind, state, sceneId) {
  let preview = previews.get(sceneId);
  if (!preview) {
    if (previews.size === 12) return;
    const {canvas, renderer} = previewSurface();
    const camera = kind === 'sky' ? skyCamera(state) : boatCamera(state, state.bowAmount);
    renderer.draw({...camera, hour:state.hour, time:state.time ?? 0,
      moving:kind === 'run' ? raceFaces(state) : [], wake:kind === 'run' ? boatWake(state) : null});
    preview = document.createElement('canvas');
    preview.width = canvas.width;
    preview.height = canvas.height;
    preview.getContext('2d').drawImage(canvas, 0, 0);
    previews.set(sceneId, preview);
  }
  const copy = document.createElement('canvas');
  copy.width = preview.width;
  copy.height = preview.height;
  copy.setAttribute('aria-hidden','true');
  copy.getContext('2d').drawImage(preview, 0, 0);
  parent.append(copy);
}
