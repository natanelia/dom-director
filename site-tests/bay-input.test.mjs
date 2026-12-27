import assert from 'node:assert/strict';
import test from 'node:test';
import {bindInputs} from '../site/bay/input.mjs';

// Supply the event target boundary directly. The browser suite separately
// exercises real trusted events, including native keyboard and touch input.
function controls() {
  const root = {}, viewport = {}, events = new Map(), presses = [];
  const button = () => ({
    tagName: 'BUTTON', contains(node) { return node === this; }, setPointerCapture() {},
  });
  const throttle = button(), boost = button();
  const ui = {controls:{throttle, boost}, viewport, help:{open:false}};
  const on = (target, type, callback) => {
    if (!events.has(target)) events.set(target, {});
    events.get(target)[type] = callback;
  };
  const fire = (target, type, options = {}) =>
    events.get(target)[type]({target, button:0, detail:1, isTrusted:true, ...options});
  const input = bindInputs({
    root, ui, racing:true, enabled:()=>true, on, change(){}, clear(){}, take(){},
    press(name, single) { presses.push({name, single, ...input.values()}); },
  });
  return {fire, input, presses, throttle, boost};
}

test('a mouse-only hold released outside can be pressed again without a click', t => {
  const previous = {window:globalThis.window, document:globalThis.document};
  globalThis.window = {};
  globalThis.document = {};
  t.after(() => {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[name];
      else globalThis[name] = value;
    }
  });
  const {fire, input, presses, throttle, boost} = controls();
  fire(throttle, 'mousedown');
  assert.equal(input.values().throttle, 1);
  fire(window, 'mouseup', {target:boost});
  assert.equal(input.driving(), false);
  fire(throttle, 'mousedown');
  assert.equal(input.values().throttle, 1);
  fire(window, 'mouseup', {target:throttle});
  fire(throttle, 'click');
  assert.deepEqual(presses.map(p => p.throttle), [1,1]);

  // The compatibility mouse sequence that follows pointerdown is a single
  // hold. A second finger can boost without cancelling that hold.
  fire(throttle, 'pointerdown', {pointerId:1});
  fire(throttle, 'mousedown');
  fire(boost, 'pointerdown', {pointerId:2});
  assert.equal(presses.length, 4);
  assert.equal(presses.at(-1).throttle, 1);
  assert.equal(presses.at(-1).boost, true);
  fire(window, 'lostpointercapture', {pointerId:2});
  assert.equal(input.values().boost, false);
  assert.equal(input.values().throttle, 1);
  fire(window, 'blur');
  assert.equal(input.driving(), false);

  fire(throttle, 'click', {detail:0});
  assert.equal(presses.at(-1).single, true);
  assert.equal(presses.at(-1).throttle, 1);
  assert.equal(input.driving(), false);
  fire(throttle, 'mousedown', {isTrusted:false});
  fire(throttle, 'click', {detail:0, isTrusted:false});
  assert.equal(presses.length, 5);
});
