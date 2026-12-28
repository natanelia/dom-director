import {createGraphics} from './graphics.mjs';
import {instruments} from './instruments.mjs';
import {bindInputs} from './input.mjs';
import {createRun, drive, fly, skyView} from './simulation.mjs';
import {sampleShot} from './shots.mjs';

/**
 * One clock at a time. A presentation supplies complete scene-local samples.
 * Only a real handoff can start a manual animation loop, which stops on blur,
 * lost visibility, end of input, switching scenes or teardown.
 */
export function createBayApp({root, kind, interactive = true, quality = 'auto', cover = false,
  onTakeControl = () => {}, onChange = () => {}}) {
  if (kind !== 'sky' && kind !== 'run') throw Error('Choose a Marina Bay demo.');
  const racing = kind === 'run';
  root.classList.add('bay-app');
  root.dataset.kind = kind;
  const ui = instruments(root, kind);
  const graphics = createGraphics(ui.viewport, kind, {quality});
  const cleanup = new AbortController();
  const on = (node, type, handler, options = {}) =>
    node.addEventListener(type, handler, {...options, signal: cleanup.signal});
  const announce = control => onChange(state, {control});
  let state = racing ? createRun() : skyView();
  let reduced = false, enabled, disposed = false, cruise = false;
  let lastShot = null, frame = 0, previous = 0, resizeFrame = 0;
  let paintedWidth, paintedHeight;

  function paint(playing = false) {
    if (disposed) return;
    const view = graphics.draw(state, cover, playing);
    paintedWidth = view?.width;
    paintedHeight = view?.height;
    ui.update(state, view, cruise);
  }

  function cancel() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    previous = 0;
    if (cruise) {
      cruise = false;
      ui.controls.cruise.setAttribute('aria-pressed', 'false');
    }
  }

  function releaseShot() {
    if (lastShot) {
      // A partial demo lap counts as practice. Never transfer a demonstrated
      // record, an automatic throttle or a preview-only camera interpolation.
      if (racing) {
        const {bowAmount, boostAmount, ...current} = state;
        state = {...current, boosting: false, laps: 0};
      }
      lastShot = null;
      root.dataset.shot = '';
      // Transport takeover can leave the boat stationary indefinitely.
      // Show the manual camera, lap and boost state before the next input.
      if (racing) paint();
    }
  }
  function take() {
    onTakeControl();
    releaseShot();
  }

  function step(dt) {
    const input = inputs.values();
    if (racing) {
      if (cruise && !input.throttle) input.throttle = 1;
      const before = state;
      state = drive(state, input, dt);
      if (state.next !== before.next) announce(state.laps > before.laps ? 'finish' : 'gate');
    } else {
      const {turn, tilt, zoom, strafe, forward} = input;
      state = fly(state, {yaw: turn * dt * 1.22, tilt: tilt * dt * .76,
        zoom: zoom * dt * 1.1, strafe: strafe * dt * 180, forward: forward * dt * 180});
    }
  }

  function active() {
    return !disposed && enabled && !lastShot && !document.hidden &&
      (cruise || inputs.driving() || (racing && !reduced && state.speed !== 0));
  }
  function tick(now) {
    frame = 0;
    if (lastShot || disposed || !enabled || document.hidden) return;
    const dt = Math.max(0, Math.min(.2, (now - previous) / 1000));
    previous = now;
    step(dt);
    paint(true);
    if (active()) frame = requestAnimationFrame(tick);
  }

  function press(name, single = false) {
    switch (name) {
      case 'map':
        ui.mini.hidden = !ui.mini.hidden;
        ui.controls.map.setAttribute('aria-pressed', String(!ui.mini.hidden));
        return;
      case 'expand':
        if (document.fullscreenElement === root) document.exitFullscreen().catch(() => {});
        else root.requestFullscreen?.().catch(() => { ui.controls.expand.hidden = true; });
        return;
      case 'help':
        inputs.stop();
        ui.help.showModal();
        return;
      case 'home':
        inputs.stop();
        state = racing ? createRun(state.best) : skyView();
        break;
      case 'labels': state = {...state, labels: !state.labels}; break;
      case 'view': state = {...state, bow: !state.bow}; break;
      case 'assist': state = {...state, assist: !state.assist}; break;
      case 'cruise': cruise = !cruise; break;
      default:
        if (name === 'brake') cruise = false;
        // A key press or switch-device activation must move even if released
        // before the next animation frame. Repeats use elapsed time only.
        if (!frame || single) step(racing ? .075 : .135);
    }
    paint();
    announce(name);
    if (!frame && active()) {
      previous = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }
  function change(name, value) {
    if (name === 'night') state = {...state, hour: Number(value)};
    else if (name === 'museum') state = skyView(value, state);
    else state = fly(state, value);
    paint();
    announce(name === 'drag' ? (value.zoom < 0 ? 'zoom' : 'orbit') : name);
  }

  const inputs = bindInputs({root, ui, racing, enabled: () => enabled, take, press, change, on, clear:cancel});
  ui.controls.expand.hidden = !document.fullscreenEnabled;
  on(document, 'fullscreenchange', () => {
    const full = document.fullscreenElement === root;
    ui.controls.expand.setAttribute('aria-pressed', String(full));
    ui.controls.expand.setAttribute('aria-label', full ? 'Exit full screen' : 'Full screen');
    if (full) ui.viewport.focus({preventScroll: true});
    else inputs.stop();
  });
  // Rotation can settle the viewport units in several steps. Keep canvas
  // allocation and instrument changes out of the observer's layout cycle.
  const resize = new ResizeObserver(() => {
    if (!resizeFrame) resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      if (ui.viewport.clientWidth !== paintedWidth || ui.viewport.clientHeight !== paintedHeight) paint();
    });
  });
  resize.observe(ui.viewport);

  function setInteractive(value) {
    if (enabled === value || disposed) return;
    enabled = value;
    root.dataset.interactive = String(enabled);
    if (enabled) releaseShot();
    else {
      inputs.stop();
      ui.help.close();
      if (document.fullscreenElement === root) document.exitFullscreen().catch(() => {});
    }
    for (const control of root.querySelectorAll('input,button,select')) control.disabled = !enabled;
    ui.viewport.tabIndex = enabled ? 0 : -1;
  }

  function showShot(sceneId, timeMs, durationMs, playing = false) {
    if (disposed) return;
    if (lastShot?.sceneId === sceneId && lastShot.durationMs === durationMs &&
        lastShot.reduced === reduced && (reduced || lastShot.timeMs === timeMs)) return;
    if (!lastShot) inputs.stop();
    lastShot = {sceneId, timeMs, durationMs, reduced};
    if (root.dataset.shot !== sceneId) root.dataset.shot = sceneId;
    state = sampleShot(kind, sceneId, timeMs, durationMs, reduced);
    paint(playing && !reduced);
  }

  function setCover(value) {
    cover = value;
    // A swipe over the opening picture should scroll the page. Interaction
    // starts only after the viewer chooses Play or Take control.
    for (const child of root.children) child.inert = cover;
    paint();
  }
  setInteractive(interactive);
  setCover(cover);
  return {
    targets: ui.targets, setInteractive, showShot, setCover, releaseShot,
    setReducedMotion(value) {
      if (reduced === value) return;
      reduced = value;
      if (lastShot) showShot(lastShot.sceneId, lastShot.timeMs, lastShot.durationMs);
    },
    getState: () => ({...state}),
    setState(value) {
      inputs.stop();
      lastShot = null;
      root.dataset.shot = '';
      state = {...value};
      paint();
    },
    focus: () => ui.viewport.focus({preventScroll: true}),
    stop: inputs.stop,
    destroy() {
      if (disposed) return;
      setInteractive(false);
      disposed = true;
      cleanup.abort();
      resize.disconnect();
      cancelAnimationFrame(resizeFrame);
      graphics.destroy();
      root.replaceChildren();
      for (const key of ['interactive','kind','shot']) delete root.dataset[key];
      root.classList.remove('bay-app');
    },
  };
}
