import {clamp} from './projection.mjs';

const steering = {arrowleft:'left', a:'left', arrowright:'right', d:'right'};
const flight = {...steering, w:'zoom', '+':'zoom', '=':'zoom', s:'out', '-':'out',
  arrowup:'up', arrowdown:'down', l:'labels', r:'home'};
const race = {...steering, w:'throttle', arrowup:'throttle', s:'brake', arrowdown:'brake',
  shift:'boost', g:'assist', c:'view', r:'home'};
const continuous = new Set(['left','right','up','down','zoom','out','throttle','brake','boost',
  'panLeft','panRight','panUp','panDown']);

/** One set of intent signals, regardless of mouse, multitouch or keyboard.
 * No global keydown capture. Sliders and native menus keep their own keys. */
export function bindInputs({root, ui, racing, enabled, take, press, change, on, clear}) {
  const {controls, viewport} = ui;
  const held = new Map(), fingers = new Map();
  const activated = new Set();
  const mouse = Symbol('mouse');
  let wheel = 0;
  const keyMap = racing ? race : flight;
  const active = () => enabled() && !ui.help.open;
  function values() {
    const names = new Set(held.values());
    const axis = (a,b) => Number(names.has(a)) - Number(names.has(b));
    return {
      turn: axis('right','left') || wheel, boost: names.has('boost'),
      throttle: axis('throttle','brake'), tilt: axis('up','down'),
      zoom: axis('out','zoom'), strafe: axis('panRight','panLeft'),
      forward: axis('panUp','panDown'),
    };
  }
  function stop() {
    fingers.clear();
    held.clear();
    activated.clear();
    wheel = 0;
    clear();
  }
  function down(id, name) {
    take();
    if (continuous.has(name)) held.set(id, name);
    press(name);
  }
  on(root, 'keydown', event => {
    if (!active() || event.altKey || event.metaKey || event.ctrlKey ||
        event.target.closest('input,select,textarea')) return;
    let name = keyMap[event.key.toLowerCase()];
    if (!name) return;
    if (!racing && event.shiftKey && event.key.startsWith('Arrow')) name = 'pan' + event.key.slice(5);
    event.preventDefault();
    if (event.isTrusted && !event.repeat) down(event.code, name);
  });
  on(window, 'keyup', event => held.delete(event.code));
  on(window, 'mouseup', event => {
    if (event.button !== 0) return;
    const name = held.get(mouse);
    // A mouse-only drag can release outside the original button. In that
    // case there is no following click to clear its compatibility guard.
    if (name && !controls[name].contains(event.target)) activated.delete(name);
    release(mouse);
  });
  on(window, 'blur', stop);
  on(document, 'visibilitychange', () => { if (document.hidden) stop(); });
  on(root, 'focusout', event => {
    if (!root.contains(event.relatedTarget)) held.forEach((_, id) => {
      if (typeof id === 'string') held.delete(id);
    });
  });

  for (const [name, node] of Object.entries(controls)) {
    if (node.tagName !== 'BUTTON') continue;
    const hold = continuous.has(name);
    if (hold) {
      on(node, 'pointerdown', event => {
        if (!active() || !event.isTrusted || event.button !== 0) return;
        node.setPointerCapture(event.pointerId);
        activated.add(name);
        down(event.pointerId, name);
      });
      // Some hybrid devices deliver mouse events without pointer events.
      // Only the first press owns the hold, even when both sequences arrive.
      on(node, 'mousedown', event => {
        if (!active() || !event.isTrusted || event.button !== 0 || activated.has(name)) return;
        activated.add(name);
        down(mouse, name);
      });
      on(node, 'pointercancel', () => activated.delete(name));
    }
    on(node, 'click', event => {
      if (!active() || !event.isTrusted) return;
      if (activated.delete(name) && event.detail > 0) return;
      // Keyboard activation and switch access can make a short, discrete move.
      take();
      if (hold) held.set('single', name);
      press(name, true);
      held.delete('single');
    });
  }

  for (const name of ['night','museum']) {
    const field = controls[name];
    if (!field) continue;
    on(field, 'pointerdown', event => { if (active() && event.isTrusted) take(); });
    on(field, 'input', event => {
      if (!active() || !event.isTrusted) return;
      take();
      change(name, field.value);
    });
  }
  if (!racing) on(viewport, 'wheel', event => {
    if (!active() || !event.isTrusted || event.ctrlKey || viewport !== document.activeElement) return;
    event.preventDefault();
    take();
    change('drag', {zoom: clamp(event.deltaY * (event.deltaMode ? .045 : .0015), -.35, .35)});
  }, {passive: false});

  const gap = () => {
    const [a,b] = fingers.values();
    return b && Math.hypot(a.x-b.x, a.y-b.y);
  };
  function beginDrag(event, id) {
    // Keep a mouse drag exclusive so an incidental finger cannot start a pinch.
    if (fingers.has(mouse)) return;
    if (!active() || !event.isTrusted || event.button !== 0 || fingers.size >= 2) return;
    take();
    viewport.focus({preventScroll: true});
    if (id !== mouse) viewport.setPointerCapture(id);
    fingers.set(id, {x:event.clientX, y:event.clientY, origin:event.clientX});
  }
  function moveDrag(event, id) {
    const p = fingers.get(id);
    if (!active() || !event.isTrusted || !p) return;
    const dx = event.clientX - p.x, dy = event.clientY - p.y, before = gap();
    if (!dx && !dy) return;
    p.x = event.clientX;
    p.y = event.clientY;
    if (racing) {
      wheel = clamp((p.x - p.origin) / 80, -1, 1);
      if (wheel) press(wheel > 0 ? 'right' : 'left');
    } else if (fingers.size === 2) {
      const after = gap();
      if (before && after) change('drag', {zoom: Math.log(before / after)});
    } else {
      change('drag', {yaw: -dx * .006, tilt: dy * .004});
    }
  }
  function release(id) {
    held.delete(id);
    if (fingers.delete(id)) wheel = 0;
  }
  on(viewport, 'pointerdown', event => beginDrag(event, event.pointerId));
  on(viewport, 'pointermove', event => moveDrag(event, event.pointerId));
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    on(window, type, event => release(event.pointerId));
  }
  // A compatibility mousedown follows pointerdown. Only start a mouse drag
  // when there is no captured pointer, including on hybrid touch displays.
  on(viewport, 'mousedown', event => {
    if (!fingers.size) beginDrag(event, mouse);
  });
  on(window, 'mousemove', event => {
    if (!fingers.has(mouse)) return;
    if (event.buttons & 1) moveDrag(event, mouse);
    else release(mouse);
  });
  return {values, stop, driving: () => held.size > 0 || !!wheel};
}
