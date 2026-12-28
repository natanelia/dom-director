import assert from 'node:assert/strict';
import test from 'node:test';
import {bindInputs} from '../site/bay/input.mjs';

// Supply the event target boundary directly. The browser suite separately
// exercises real trusted events, including native keyboard and touch input.
function controls(t, racing = true) {
  const previous = {window:globalThis.window, document:globalThis.document};
  globalThis.window = {};
  globalThis.document = {};
  t.after(() => {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[name];
      else globalThis[name] = value;
    }
  });
  const root = {}, viewport = {focus(){}, setPointerCapture(){}}, events = new Map();
  const presses = [], moves = [];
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
    root, ui, racing, enabled:()=>true, on, clear(){}, take(){},
    change(name, value) { moves.push({name, ...value}); },
    press(name, single) { presses.push({name, single, ...input.values()}); },
  });
  return {fire, input, presses, moves, viewport, throttle, boost};
}

test('a mouse-only hold released outside can be pressed again without a click', t => {
  const {fire, input, presses, throttle, boost} = controls(t);
  fire(throttle, 'mousedown');
  fire(window, 'mouseup', {target:boost, button:2, buttons:1});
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

test('a drag steers only on a horizontal change and releases outside the viewport', t => {
  const {fire, input, viewport, presses} = controls(t);
  const point = {clientX:10, clientY:20, buttons:1};
  fire(viewport, 'mousedown', {...point, isTrusted:false});
  fire(window, 'mousemove', {...point, clientX:50});
  fire(viewport, 'mousedown', point);
  fire(window, 'mousemove', {...point, clientY:50});
  assert.equal(presses.length, 0);
  fire(window, 'mousemove', {...point, clientX:50});
  fire(window, 'mouseup', {button:1, buttons:1});
  assert.equal(input.values().turn, .5);
  fire(window, 'mousemove', point);
  assert.equal(input.values().turn, 0);
  assert.deepEqual(presses.map(p => p.name), ['right']);
  fire(window, 'mousemove', {...point, clientX:-30});
  assert.equal(input.values().turn, -.5);
  fire(window, 'mousemove', {...point, buttons:0});
  assert.equal(input.driving(), false);
  fire(viewport, 'mousedown', point);
  fire(window, 'mouseup');
  fire(window, 'mousemove', {...point, clientX:50});
  assert.equal(input.driving(), false);
  assert.equal(presses.length, 2);
});

test('the flight camera moves once with either mouse-only or paired pointer and mouse events', t => {
  const {fire, viewport, moves} = controls(t, false);
  const from = {clientX:10, clientY:20, buttons:1};
  const to = {...from, clientX:60, clientY:70};
  fire(viewport, 'mousedown', from);
  // A touch on a hybrid display cannot turn a mouse drag into a pinch.
  fire(viewport, 'pointerdown', {...from, clientX:100, pointerId:3, pointerType:'touch'});
  fire(window, 'mousemove', to);
  fire(window, 'pointerup', {pointerId:3});
  fire(window, 'mouseup');
  fire(viewport, 'pointerdown', {...from, pointerId:0});
  fire(viewport, 'mousedown', from);
  fire(viewport, 'pointermove', {...to, pointerId:0});
  fire(window, 'mousemove', to);
  fire(window, 'pointerup', {pointerId:0});
  fire(window, 'mouseup');
  assert.equal(moves.length, 2);
  assert.deepEqual(moves[0], {name:'drag', yaw:-.3, tilt:.2});
  assert.deepEqual(moves[1], moves[0]);
});
