import {BASIN, COURSE, LANDMARKS} from './map.mjs';
import {cameraBasis, projectPoint} from './projection.mjs';
import {angleDelta, bearing, distanceTo} from './simulation.mjs';

const paths = {
  pin: 'M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13ZM15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  expand: 'M8 4H4v4M16 4h4v4M20 16v4h-4M4 16v4h4',
  home: 'M3 11 12 3l9 8M5 10v11h5v-7h4v7h5V10',
  map: 'M3 5 9 3l6 2 6-2v16l-6 2-6-2-6 2V5ZM9 3v16M15 5v16',
  left: 'M14 5 7 12l7 7', right: 'M10 5l7 7-7 7',
  up: 'M5 15l7-7 7 7', down: 'M5 9l7 7 7-7',
  minus: 'M5 12h14', plus: 'M5 12h14M12 5v14',
  time: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5 5 19',
  reset: 'M4 11a8 8 0 1 1 2 7M4 4v7h7',
  speed: 'M4 19 12 4l8 15-8-4-8 4Z',
  boost: 'M5 13l8-11v8h6l-8 12v-9H5Z',
  camera: 'M2 6h13v12H2ZM15 10l7-4v12l-7-4',
};

const icon = name => '<svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" fill="none" aria-hidden="true"><path d="' + paths[name] + '"/></svg>';
function button(control, label, content, attributes = '') {
  return '<button type="button" data-control="' + control + '" title="' + label + '" aria-label="' + label + '" ' +
    attributes + '>' + content + '</button>';
}

function map(racing) {
  const bounds = racing ? '-370 -570 1100 1100' : '-640 -920 2100 2100';
  const route = racing ? '<polygon points="' + COURSE.join(' ') + '" fill="none" stroke="#d4eaf0" stroke-width="10" stroke-dasharray="18 24"/>' +
    COURSE.map(([x,z]) => '<circle cx="' + x + '" cy="' + z + '" r="19" fill="#d7f2ff"/>').join('') :
    Object.values(LANDMARKS).map(({point: [x,,z]}) => '<circle cx="' + x + '" cy="' + z + '" r="44" fill="#eef6fb"/>').join('');
  return '<div class="bay-map" aria-hidden="true"><svg viewBox="' + bounds + '">' +
    '<polygon points="' + BASIN.join(' ') + '" fill="#19657b" stroke="#90b8c5" stroke-width="12"/>' + route +
    '<circle data-display="destination" r="' + (racing ? 47 : 82) + '" fill="#6bf5d2"/>' +
    '<path data-display="marker" d="M0 -64 42 52 0 29 -42 52Z" stroke="#142a35" stroke-width="11" fill="#ffb868"/></svg><span>N</span></div>';
}

function flightControls() {
  const places = Object.entries(LANDMARKS).map(([value, {name}]) => '<option value="' + value + '">' + name + '</option>');
  return '<div class="bay-location bay-panel">' + icon('pin') +
    '<select data-control="museum" aria-label="Fly to landmark">' + places.join('') + '</select></div>' +
    '<div class="bay-flight bay-panel">' +
    '<div class="bay-group" role="group" data-control="orbit" aria-label="Orbit and tilt">' +
    button('left', 'Orbit left', icon('left')) + button('right', 'Orbit right', icon('right')) +
    button('up', 'Raise camera', icon('up')) + button('down', 'Lower camera', icon('down')) + '</div>' +
    '<div class="bay-group">' + button('out', 'Zoom out', icon('minus')) + button('zoom', 'Zoom in', icon('plus')) + '</div>' +
    button('home', 'Home view', icon('home') + '<span>Home</span>') + '</div>' +
    '<div class="bay-light bay-panel"><label>' + icon('time') +
    '<input type="range" min="6" max="23" value="18.6" step=".1" data-control="night" aria-label="Time of day">' +
    '<span data-display="time"></span></label>' + button('labels', 'Labels', 'Labels', 'aria-pressed="false"') + '</div>';
}

function raceControls() {
  return '<div class="bay-score bay-panel" data-control="finish" role="group" aria-label="Lap and gate progress">' +
    '<div><b data-display="lap"></b><span data-display="gate"></span></div>' +
    '<div><b data-display="clock"></b><span data-display="best"></span></div></div>' +
    '<div class="bay-nav bay-panel"><i data-display="needle">' + icon('speed') + '</i><b data-display="distance"></b></div>' +
    '<div class="bay-aids bay-panel">' +
    button('view', 'Bow camera', icon('camera') + '<span data-display="view">Bow</span>', 'aria-pressed="false"') +
    button('assist', 'Course guide', 'Guide', 'aria-pressed="false"') +
    button('cruise', 'Cruise control', 'Cruise', 'aria-pressed="false"') +
    button('home', 'Restart lap', icon('reset')) + '</div>' +
    '<div class="bay-steering bay-panel" role="group" data-control="steer" aria-label="Steering">' +
    button('left', 'Steer left', icon('left')) + button('right', 'Steer right', icon('right')) + '</div>' +
    '<div class="bay-engine bay-panel">' + button('boost', 'Boost', icon('boost') + 'Boost') +
    button('brake', 'Brake or reverse', 'Brake') + button('throttle', 'Throttle', 'Throttle') + '</div>' +
    '<div class="bay-speed"><b data-display="speed"></b> km/h' +
    '<div><div data-display="power"></div></div></div>' +
    '<div data-display="notice" class="bay-notice" role="status" hidden></div>';
}

function help(racing) {
  const lines = racing ? [
    ['W / ↑', 'Hold Throttle to accelerate. Cruise holds speed for you.'],
    ['A D / ← →', 'Steer towards the lit gate. The arrow points to it, even when it is behind you.'],
    ['S / ↓', 'Brake, then reverse. Tap a steering control to turn in place.'],
    ['Shift', 'Hold Boost for extra speed. Release to refill.'],
    ['G / C', 'Toggle Course guide or switch between chase and bow views.'],
    ['R', 'Restart this lap. Your best complete lap stays here until you leave.'],
  ] : [
    ['Drag', 'Orbit the view. Drag up or down to change altitude.'],
    ['A D / ← →', 'Orbit around the selected landmark.'],
    ['↑ ↓', 'Raise or lower the viewpoint. Shift with arrows to pan.'],
    ['W S / + −', 'Move in or out. You can also scroll with the view focused, or pinch.'],
    ['L / R', 'Toggle Labels or return Home.'],
  ];
  return '<dialog class="bay-help" aria-label="Game controls"><form method="dialog"><button type="submit" aria-label="Close controls">Done</button></form>' +
    '<h2>' + (racing ? 'Race the bay' : 'Explore the skyline') + '</h2>' +
    '<p>Select the view to use the keyboard. You can also use the on-screen buttons.</p><dl>' +
    lines.map(([key, text]) => '<dt>' + key + '</dt><dd>' + text + '</dd>').join('') +
    '</dl><p>Escape pauses the walkthrough. This illustrated course is for play only.</p></dialog>';
}

function write(node, text) {
  if (node.textContent !== text) node.textContent = text;
}
function attr(node, key, value) {
  if (node.getAttribute(key) !== String(value)) node.setAttribute(key, String(value));
}
const two = n => String(Math.floor(n)).padStart(2, '0');
const clock = t => two(t/60) + ':' + two(t%60) + '.' + Math.floor(t*10)%10;

// Hide annotations that would collide instead of stacking labels on a small
// screen. The landmark selector always contains the full list.
function positionLabels(nodes, {width, height, frame}, state) {
  const camera = cameraBasis(frame);
  const occupied = [];
  const keys = Object.keys(LANDMARKS).sort((a,b) => Number(b === state.place) - Number(a === state.place));
  for (const key of keys) {
    const node = nodes[key], place = LANDMARKS[key];
    const pt = state.labels && projectPoint(camera, place.point, width, height);
    const pad = place.name.length * 3.6 + 14;
    const show = !!pt && pt.x > pad && pt.x < width - pad && pt.y > 110 && pt.y < height-84 &&
      !occupied.some(([x,y,w]) => Math.abs(y-pt.y) < 42 && Math.abs(x-pt.x) < w + pad);
    if (node.hidden === show) node.hidden = !show;
    if (!show) continue;
    occupied.push([pt.x, pt.y, pad]);
    node.style.left = Math.round(pt.x) + 'px';
    node.style.top = Math.round(pt.y) + 'px';
  }
}

/** Markup is built once from private, static strings. Host content and agent
 * data never enter this template. Keep all registered targets stable on seek. */
export function instruments(root, kind) {
  const racing = kind === 'run';
  const viewportLabel = racing ? 'Pilot the boat with W A S D or the arrow keys' : 'Orbit the skyline with the arrow keys or drag';
  root.innerHTML = '<div class="bay-viewport" role="group" tabindex="0" aria-label="' + viewportLabel + '"></div>' +
    '<div class="bay-names" aria-hidden="true"></div>' +
    (racing ? raceControls() : flightControls()) +
    '<div class="bay-tools bay-panel">' +
    button('help', 'Game controls', '<span>Controls</span> ?', 'aria-haspopup="dialog"') +
    button('map', 'Mini map', icon('map'), 'aria-pressed="' + racing + '"') +
    button('expand', 'Full screen', icon('expand'), 'aria-pressed="false"') + '</div>' +
    map(racing) + help(racing);
  const viewport = root.querySelector('.bay-viewport');
  const controls = {}, fields = {}, labels = {};
  for (const el of root.querySelectorAll('[data-control]')) controls[el.dataset.control] = el;
  for (const el of root.querySelectorAll('[data-display]')) fields[el.dataset.display] = el;
  const mini = root.querySelector('.bay-map');
  mini.hidden = !racing;
  if (!racing) for (const [id, {name}] of Object.entries(LANDMARKS)) {
    const label = document.createElement('span');
    label.hidden = true;
    label.textContent = name;
    root.querySelector('.bay-names').append(label);
    labels[id] = label;
  }

  function update(state, graphics, cruise) {
    if (racing) {
      const gate = COURSE[state.next], [x, z] = state.position;
      write(fields.lap, 'Lap ' + (state.laps+1));
      write(fields.gate, 'Gate ' + (state.next || COURSE.length) + '/' + COURSE.length);
      write(fields.clock, clock(state.elapsed));
      write(fields.best, state.best ? 'Best ' + clock(state.best) : 'Best —');
      write(fields.distance, Math.round(distanceTo(state.position, gate)) + ' m');
      fields.needle.style.transform = 'rotate(' + angleDelta(state.heading, bearing(state.position, gate)) + 'rad)';
      write(fields.speed, String(Math.round(Math.abs(state.speed)*3.6)));
      fields.power.style.width = Math.round(state.energy * 100) + '%';
      for (const [name,value] of Object.entries({view:state.bow, assist:state.assist, cruise})) {
        attr(controls[name], 'aria-pressed', value);
      }
      const message = state.shore > 0 ? 'Shoreline · Reverse or turn away' :
        state.laps && state.elapsed < 4 ? 'Lap complete' + (state.last ? ' · ' + clock(state.last) : '') : '';
      if (fields.notice.hidden === !!message) fields.notice.hidden = !message;
      write(fields.notice, message);
      attr(fields.marker, 'transform', 'translate(' + x + ' ' + z + ') rotate(' + state.heading * 180 / Math.PI + ')');
      attr(fields.destination, 'cx', gate[0]);
      attr(fields.destination, 'cy', gate[1]);
    } else {
      const minutes = Math.round(state.hour * 60);
      const hour = two(minutes/60) + ':' + two(minutes%60);
      write(fields.time, hour);
      attr(controls.night, 'aria-valuetext', hour);
      controls.night.value = String(state.hour);
      controls.museum.value = state.place;
      attr(controls.labels, 'aria-pressed', state.labels);
      if (graphics) {
        const [x,,z] = graphics.frame.eye;
        attr(fields.marker, 'transform', 'translate(' + x + ' ' + z + ') rotate(' + state.yaw * -180 / Math.PI + ') scale(1.8)');
        attr(fields.destination, 'cx', state.center[0]);
        attr(fields.destination, 'cy', state.center[2]);
        positionLabels(labels, graphics, state);
      }
    }
  }
  const prefix = 'bay.' + kind + '.';
  const targets = {[prefix + 'overview']: root, [prefix + 'world']: viewport};
  const names = racing ? ['throttle','steer','boost','view','assist','finish'] : ['orbit','zoom','museum','labels','night','home'];
  for (const id of names) targets[prefix + id] = controls[id];
  return {viewport, targets, controls, mini, help: root.querySelector('.bay-help'), update};
}
