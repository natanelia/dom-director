import {briefContext, compileBrief} from './studio-sdk/brief.js';
import {BAY_STORIES} from './studio-sdk/bay.js';

function bayExample(kind, title, goal) {
  // Reuse the stable shot IDs so Studio can show the corresponding view of the bay.
  const scenes = BAY_STORIES[kind].slice(0, 3).map(({id, title, target, text, durationMs, control}) =>
    ({id, title, target, frame: 'bay.' + kind + '.overview', line: text, durationMs,
      ...(['zoom', 'museum', 'throttle', 'boost'].includes(control) ? {click: true} : {})}));
  return {title, goal, scenes};
}

const examples = {
  sky: bayExample('sky', 'A new angle on Marina Bay', 'Show a first-time visitor how to explore the skyline around Marina Bay Sands.'),
  run: bayExample('run', 'First lap on the bay', 'Teach a new pilot how to steer a speedboat through the Marina Bay course.'),
  earth: {
    goal: 'Show how to compare the share of clean electricity across years.',
    title: 'Tracking clean energy',
    scenes: [
      {id: 'read', title: 'Read the globe', target: 'earth.globe', frame: 'earth.globeFrame',
        line: 'Each pillar marks a city. Taller pillars mean higher values.'},
      {id: 'energy', title: 'Choose a statistic', target: 'earth.metric', frame: 'earth.detail', click: true,
        line: 'Choose Energy to compare each city’s clean electricity share.'},
      {id: 'compare', title: 'Compare years', target: 'earth.year', frame: 'earth.overview',
        line: 'Move the year slider and watch which cities change the most.'},
    ],
  },
  orbit: {
    goal: 'Help a reviewer find the last checkpoint on the West loop.',
    title: 'The last checkpoint',
    scenes: [
      {id: 'count', title: 'Check progress', target: 'orbit.metrics',
        line: 'Of the twenty-five checkpoints, only one still needs review.'},
      {id: 'locate', title: 'Follow the West loop', target: 'orbit.map',
        line: 'The amber dot marks the review point on the West loop.'},
      {id: 'review', title: 'Open the checkpoint', target: 'orbit.action', frame: 'orbit.review', click: true,
        line: 'Choose Review checkpoint to inspect it before clearing the route.'},
    ],
  },
};

function showReview(panel, tour) {
  const title = panel.querySelector('#brief-title');
  title.textContent = tour.title;
  const duration = tour.scenes.reduce((sum, scene) => sum + scene.durationMs, 0);
  panel.querySelector('#brief-summary').textContent =
    [tour.scenes.length + (tour.scenes.length === 1 ? ' scene' : ' scenes'), duration / 1000 + 's',
      'Camera, cursor, voice script and CC', 'No audio'].join(' · ');
  const list = panel.querySelector('#brief-scenes');
  for (const scene of tour.scenes) {
    const item = document.createElement('li');
    const camera = scene.cues.find(c => c.kind === 'camera');
    const pointer = scene.cues.find(c => c.kind === 'cursor');
    const click = scene.cues.some(c => c.kind === 'cursor' && c.gesture === 'click');
    const heading = document.createElement('strong'), line = document.createElement('p'), direction = document.createElement('small');
    heading.textContent = scene.title + ' · ' + scene.durationMs / 1000 + 's';
    line.textContent = scene.narration.transcript;
    direction.textContent = scene.id + ' · Camera → ' + camera.target + (click ? ' · Click ring → ' : ' · Point → ') + pointer.target;
    item.append(heading, line, direction);
    list.append(item);
  }
  panel.querySelector('#brief-result').hidden = false;
  title.focus({preventScroll: true});
  title.scrollIntoView({block: 'start'});
}

/** The editor supplies public metadata and a revision-bound commit. No application or media access here. */
export function showBrief({host, name, catalog, modal, closeDialog, download, assertCurrent, apply}) {
  const {goal: initialGoal, ...example} = examples[host];
  const panel = document.getElementById('brief-template').content.firstElementChild.cloneNode(true);
  const field = id => panel.querySelector('#brief-' + id);
  const goal = field('goal'), reply = field('reply'), context = field('context');
  const error = field('error'), copy = field('copy'), status = field('copy-status');
  let review = null, epoch = 0, active = true;
  goal.value = initialGoal;
  field('example').textContent = 'Load local ' + name + ' example';
  if (host === 'sky' || host === 'run') {
    field('format').textContent += ' Choose a target to use its 3D shot. The overview and world targets show the opening view.';
  }
  modal('Agent draft · ' + name, body => body.append(panel), [
    ['Cancel', closeDialog], ['Review scenes', validate, true],
    ['Download Tour', () => use(false)], ['Use draft', () => use(true), true],
  ]);
  const [, check, tour, accept] = document.getElementById('dialog-actions').children;
  check.id = 'brief-review';
  tour.id = 'brief-tour';
  accept.id = 'brief-apply';

  function invalidate() {
    epoch++;
    review = null;
    check.hidden = field('entry').hidden = false;
    tour.hidden = accept.hidden = field('result').hidden = true;
    field('scenes').replaceChildren();
    error.textContent = status.textContent = '';
    reply.removeAttribute('aria-invalid');
  }
  function updateContext() {
    invalidate();
    try {
      context.value = briefContext(goal.value, catalog);
      field('goal-error').textContent = '';
      goal.removeAttribute('aria-invalid');
      copy.disabled = false;
    } catch (cause) {
      context.value = '';
      field('goal-error').textContent = cause.message;
      goal.setAttribute('aria-invalid', 'true');
      copy.disabled = true;
    }
  }
  function fail(message, invalidReply = false) {
    invalidate();
    error.textContent = message;
    if (invalidReply) reply.setAttribute('aria-invalid', 'true');
    reply.focus({preventScroll: true});
    error.scrollIntoView({block: 'nearest'});
  }
  function validate() {
    if (!active) return;
    updateContext();
    if (!context.value) return goal.focus();
    try { assertCurrent(); } catch (cause) { return fail(cause.message); }
    const result = compileBrief(reply.value, catalog);
    if (!result.ok) {
      const {path, message} = result.diagnostics[0];
      return fail((path || 'JSON reply') + ' — ' + message, true);
    }
    review = {goal: goal.value, reply: reply.value, ...result.value};
    check.hidden = field('entry').hidden = true;
    tour.hidden = accept.hidden = false;
    showReview(panel, review.tour);
  }
  function use(replace) {
    if (!active || !review) return;
    if (reply.value !== review.reply || goal.value !== review.goal) return fail('The input changed. Review the scenes again.');
    try {
      assertCurrent();
      if (replace) {
        apply(review.project);
        closeDialog();
      } else download(JSON.stringify(review.tour, null, 2) + '\n', 'walkthrough.tour.json', 'application/json');
    } catch (cause) { fail(cause.message); }
  }
  field('edit').addEventListener('click', () => {
    invalidate();
    reply.focus();
  });
  goal.addEventListener('input', updateContext);
  reply.addEventListener('input', invalidate);
  field('example').addEventListener('click', () => {
    invalidate();
    reply.value = JSON.stringify({version: 1, ...example}, null, 2);
    reply.setSelectionRange(0, 0);
    reply.focus();
  });
  copy.addEventListener('click', async () => {
    const token = ++epoch, text = context.value;
    const current = () => active && token === epoch && panel.closest('dialog')?.open && context.value === text;
    status.textContent = '';
    try {
      await navigator.clipboard.writeText(text);
      if (current()) status.textContent = 'Copied. Paste this context into your agent.';
    } catch {
      if (!current()) return;
      field('inspect').open = true;
      context.focus();
      context.select();
      status.textContent = 'Clipboard unavailable. Copy the selected text manually.';
    }
  });
  updateContext();
  goal.focus();
  goal.setSelectionRange(0, 0);
  return () => { active = false; invalidate(); };
}
