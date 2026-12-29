import {createDirector, createGuidance, createCheckpointStore} from './sdk/index.js';
import {BAY_STORIES, BAY_TARGETS} from './studio-sdk/bay.js';
import {addPreview} from './bay/graphics.mjs';
import {sampleShot} from './bay/shots.mjs';
import {createBayApp} from './bay/game.mjs';
import {bindPlayer, preparedNarration, renderPosition, renderTransport, scrollToDemo} from './player-view.mjs';
import {timeline, createBayTour, bayCamera} from './model.mjs';

const $ = id => document.getElementById(id);
const modes = ['watch', 'try', 'guide'];

function evidence(name, state) {
  switch (name) {
    case 'left': case 'right': return state.position ? 'steer' : 'orbit';
    case 'up': case 'down': return 'orbit';
    case 'museum': return state.place === 'museum' && 'museum';
    case 'night': return state.hour >= 20 && 'night';
    case 'labels': return state.labels && 'labels';
    case 'cruise': return 'throttle';
    case 'view': return state.bow && 'view';
    case 'assist': return state.assist && 'assist';
    // The starting heading already points at gate one. Cruising through it
    // proves progress on the course, but cannot demonstrate steering.
    case 'gate': return false;
    default: return name;
  }
}

export function mountBayDemo(kind) {
  const racing = kind === 'run';
  const steps = BAY_STORIES[kind];
  const film = createBayTour(kind, steps, BAY_TARGETS[kind]);
  const practice = createBayTour(kind, steps, BAY_TARGETS[kind], true);
  const story = timeline(film);
  const stage = $('stage');
  const cleanup = new AbortController();
  const on = (node, type, listener) => node.addEventListener(type, listener, {signal:cleanup.signal});
  const observers = new Set();
  const notify = () => { for (const callback of [...observers]) callback(); };
  const byId = new Map(steps.map((step, index) => [step.id, {step, index}]));
  const byControl = new Map(steps.map(step => [step.control, step.id]));
  const mode = () => director.inspect().mode;
  let director, script = film, disposed = false, busy = false, saved = null;
  let cover = true;
  let started = false, manual = false, lastUi = -Infinity, signature = '', toastTimer;

  for (const name of ['sky', 'run']) {
    const scene = BAY_STORIES[name][0];
    const shot = sampleShot(name, scene.id, name === 'sky' ? 5000 : 3400, scene.durationMs);
    addPreview($(name + '-link').querySelector('.shot-preview'), name, shot, scene.id);
  }
  stage.setAttribute('aria-label', film.title + ' · interactive 3D demo');
  $('playback-heading').textContent = film.title;
  $('scene').classList.add('bay-live');
  $('takeover').textContent = racing ? 'Drive now' : 'Fly now';
  if (racing) {
    $('sky-link').removeAttribute('aria-current');
    $('run-link').setAttribute('aria-current', 'page');
    $('try-action').textContent = 'Drive the boat ↗';
    for (const link of document.querySelectorAll('a[href^="./studio.html"]')) {
      const url = new URL(link.href);
      url.searchParams.set('example', 'run');
      link.href = url.href;
    }
  }

  function toast(message) {
    clearTimeout(toastTimer);
    $('toast').textContent = message;
    $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4000);
  }
  function result(response) {
    if (response?.ok !== false) return true;
    const issue = response.diagnostics[0];
    toast(issue?.code === 'SEEK_BARRIER' ? 'Complete this step first, or switch to Watch to skip ahead.' :
      issue?.message || 'Please try that control again.');
    return false;
  }

  function enter() {
    if (!cover) return;
    cover = false;
    $('playback-heading').hidden = false;
    document.body.classList.remove('cover');
    game.setCover(false);
    scrollToDemo();
  }
  function handoff() {
    if (!director || disposed || manual || mode() !== 'watch') return;
    enter();
    manual = true;
    // A handoff from the transport is just as final as an in-scene gesture.
    // Motion preferences must no longer resample the directed camera.
    game.releaseShot();
    result(director.pause());
    // The paused frame can be a close-up. Reproject it immediately even
    // when the game is idle and has no further drawing work.
    director.registry.invalidate();
    render(true);
  }
  const game = createBayApp({
    root: $('scene'), kind, onTakeControl: handoff, cover,
    onChange(state, {control}) {
      const current = fixtures[mode()];
      current.revision++;
      const id = byControl.get(evidence(control, state));
      if (mode() !== 'watch' && id && !current.completed.has(id)) {
        current.completed.add(id);
        notify();
      }
      render(true);
    },
  });
  // Keyboard navigation can reach controls outside the current crop.
  on($('scene'), 'focusin', event => {
    if (!cover && event.target.matches(':focus-visible')) handoff();
  });
  const initial = game.getState();
  const fresh = revision => ({state: initial, completed: new Set(), revision});
  const fixtures = Object.fromEntries(modes.map(name => [name, fresh(0)]));
  const conditions = Object.fromEntries(steps.map(step => [step.id, {
    label: step.title, evidence: 'domain', trigger: 'level', hints: [step.instruction],
    read: context => context.mode === 'watch' || fixtures[context.mode].completed.has(step.id),
    subscribe(callback) {
      // Gate completion can arrive on pointerdown. Let that event and its
      // native focus change reach the SDK before it resumes the film.
      let frame = 0;
      const schedule = () => {
        if (!frame) frame = requestAnimationFrame(() => { frame = 0; callback(); });
      };
      observers.add(schedule);
      return () => { observers.delete(schedule); cancelAnimationFrame(frame); };
    },
  }]));
  const guidance = createGuidance({
    authorize: request => modes.some(name => request.capability === 'mode:' + name) ||
      (request.capability.startsWith('condition:') && Object.hasOwn(conditions, request.capability.slice(10))) ||
      (request.capability === 'fixture:reset' && request.mode === 'try'),
    conditions,
    fixture: {isolated:true, reset: async ({signal}) => {
      if (signal.aborted) return {completed:false};
      fixtures.try = fresh(fixtures.try.revision + 1);
      if (mode() === 'try') game.setState(initial);
      notify();
      return {completed:true};
    }},
  });
  const narration = preparedNarration(film.assets);
  director = createDirector({
    projectCamera: (camera, box) => manual ? {x:0, y:0, scale:1} : bayCamera(camera, box),
    surface: {viewport:stage, scene:$('scene'), overlay:$('sdk-overlay')}, guidance,
    targets: Object.fromEntries(Object.entries(game.targets).map(([id, element]) => [id, () => element])),
    narration,
  });
  const version = () => [mode(), fixtures[mode()].revision,
    mode() === 'watch' ? '' : game.getState().time ?? ''].join(':');
  const checkpoints = createCheckpointStore(director, {
    versions: () => ({script:script.id + '-v1', host:'bay-v1', fixture:version()}),
    authorize: () => true, verify: snapshot => snapshot.versions.fixture === version(),
  });
  function isPlaying(state = director.inspect()) {
    return ['playing','buffering'].includes(state.status);
  }

  function render(force = false) {
    if (disposed) return;
    const state = director.inspect();
    const current = byId.get(state.sceneId);
    if (!current) return;
    const {step, index} = current;
    const watch = state.mode === 'watch';
    game.setReducedMotion(state.reducedMotion);
    if (!cover && watch && !manual && !busy) {
      game.showShot(step.id, state.timeMs, step.durationMs, state.status === 'playing');
    }
    const pointing = started && !manual && state.timeMs >= step.camera.startMs && state.timeMs < 2600 && state.status !== 'completed';
    if ($('sdk-overlay').hidden === pointing) $('sdk-overlay').hidden = !pointing;
    const now = performance.now();
    if (!force && now-lastUi < 70 && stage.dataset.reducedMotion === String(state.reducedMotion)) return;
    lastUi = now;
    renderPosition(story.position(state), story.total);
    const {completed} = fixtures[state.mode];
    const waiting = state.waitingFor?.kind === 'gate' ? state.waitingFor : null;
    const running = isPlaying(state), complete = state.status === 'completed';
    if (!watch || !running || !state.narration.enabled || state.narration.error) {
      narration.preload();
    } else if (state.narration.authority === 'audio' && state.timeMs >= 500) {
      // Let the active take start first. A cold seek still uses the real
      // media clock, even if the browser has not cached its destination.
      narration.preload(film.scenes[index + 1]?.narration.audioAsset);
    }
    const summary = [state.revision, state.sceneId, state.status, state.mode, state.reducedMotion,
      state.captionsEnabled, state.narration.enabled, state.narration.authority, state.narration.error,
      state.caption, state.rate, state.reasons.join(','), waiting?.error, started, manual, busy, !!saved, completed.size].join('|');
    if (signature === summary) return;
    signature = summary;
    renderTransport(state, {running, started, busy, saved,
      caption:waiting?.instruction || state.caption, isPrompt:!!waiting});
    stage.dataset.manual = String(manual);
    $('shot-number').textContent = 'SCENE 0' + (index + 1) + ' / 06';
    $('shot-title').textContent = step.title;
    $('practice-help').hidden = !(waiting && !state.captionsEnabled || complete);
    $('earth-step-title').textContent = complete ? 'Tour complete.' : 'Your turn';
    $('earth-instruction').textContent = complete ?
      (racing ? 'Drive another lap or choose Replay demo.' : 'Explore the landmarks or choose Replay demo.') : step.instruction;
    $('mode-hint').textContent = {
      watch: 'Take over at any point. Press Play to return to the same moment in the walkthrough.',
      try: 'The tour waits for real input. Reset practice to start with a fresh scene.',
      guide: 'Use the highlighted control. Choose Next scene when you’re ready.',
    }[state.mode];
    $('earth-coach').hidden = state.mode === 'guide' || (watch && !complete);
    $('earth-progress').textContent = watch ? '' : completed.size + ' / ' + steps.length + ' skills';
    $('earth-reset').textContent = watch ? 'Replay demo' : 'Reset practice';
    $('earth-reset').disabled = busy;
    let status = !started ? 'Ready to play' : 'Paused';
    if (manual) status = racing ? 'You’re driving' : 'You’re flying';
    else if (complete) status = 'Tour complete';
    else if (waiting) status = waiting.error || 'Your turn';
    else if (state.reasons.includes('step')) status = 'Continue when you are ready';
    else if (running) status = state.narration.error ? 'Voice unavailable · continuing silently' :
      state.narration.authority === 'audio' ? 'Playing with narration' : 'Playing';
    $('player-state').textContent = status;
    for (const button of $('chapter-strip').children) {
      button.dataset.complete = String(completed.has(button.dataset.scene));
    }
    $('live-code').textContent = JSON.stringify({
      sceneId:step.id, target:step.target, mode:state.mode,
      ...(watch ? {durationMs:step.durationMs} : {condition:step.id, completed:completed.has(step.id)}),
    }, null, 2);
  }

  function load(next) {
    const {rate, narration} = director.inspect();
    if (!result(director.load(next))) return false;
    script = next;
    $('script-json').textContent = JSON.stringify(next, null, 2);
    saved = null;
    checkpoints.clear();
    return result(director.setRate(rate)) && (!narration.enabled || result(director.setNarrationEnabled(true)));
  }
  function play() {
    if (busy || disposed) return;
    enter();
    if (mode() === 'watch') {
      game.stop();
      manual = false;
    }
    if (director.inspect().status === 'completed' && !load(script)) return;
    started = true;
    result(director.play());
    render(true);
  }
  function pause() {
    game.stop();
    result(director.pause());
    render(true);
  }
  function seek(ms, resume = false) {
    if (busy) return false;
    enter();
    game.stop();
    manual = false;
    started = true;
    const ok = result(director.seek(story.locate(ms)));
    render(true);
    if (ok && resume) play();
    return ok;
  }
  function begin() {
    enter();
    scrollToDemo();
    if (seek(0)) {
      play();
      // The cover that held focus has disappeared. Keep Pause one key away.
      $('play').focus({preventScroll:true});
    }
  }
  function takeControl() {
    enter();
    game.stop();
    if (mode() === 'watch') handoff();
    else pause();
    game.focus();
  }
  async function transaction(work, success) {
    if (busy || disposed) return false;
    busy = true;
    render(true);
    try {
      const ok = result(await work());
      if (ok && success) toast(success);
      return ok;
    } catch (error) {
      toast(error.message || 'The operation stopped. Exit remains available.');
      return false;
    } finally {
      busy = false;
      render(true);
    }
  }
  async function chooseMode(next, start = false) {
    if (busy || disposed) return;
    enter();
    if (next !== mode()) {
      game.stop();
      fixtures[mode()].state = game.getState();
      const ok = await transaction(async () => {
        const response = await director.setMode(next);
        if (!response.ok || disposed) return response;
        manual = false;
        started = false;
        if (next !== 'watch') game.setState(fixtures[next].state);
        return {ok:load(next === 'watch' ? film : practice), diagnostics:[]};
      });
      if (!ok) return;
    }
    if (start) begin();
    else render(true);
  }
  bindPlayer({director, story, on, seek, play, pause, begin, takeControl, isPlaying,
    render: () => render(true), result, toast, getScript: () => script, filename:'marina-' + kind + '.tour.json'});
  on($('restart'), 'click', () => seek(0));
  on($('exit-tour'), 'click', async () => {
    clearTimeout(toastTimer);
    $('toast').hidden = true;
    game.stop();
    fixtures[mode()].state = game.getState();
    manual = false;
    started = false;
    result(director.stop());
    if (mode() !== 'watch') {
      const back = await director.setMode('watch');
      if (disposed || !result(back) || !load(film)) return;
    }
    cover = true;
    $('playback-heading').hidden = true;
    document.body.classList.add('cover');
    game.setState(initial);
    game.setCover(true);
    $('hero-play').focus({preventScroll:true});
    window.scrollTo({top:0, behavior:'instant'});
    render(true);
  });
  on($('nav-show'), 'click', event => {
    event.preventDefault();
    if (cover) begin();
    else scrollToDemo();
  });
  on($('takeover'), 'click', takeControl);
  on($('try-action'), 'click', takeControl);
  on($('practice-start'), 'click', () => chooseMode('try', true));
  on($('guide-start'), 'click', () => chooseMode('guide', true));
  for (const button of document.querySelectorAll('button[data-mode]')) {
    on(button, 'click', () => chooseMode(button.dataset.mode, button.dataset.mode !== 'watch'));
  }
  on($('earth-reset'), 'click', () => {
    if (mode() === 'watch') return begin();
    game.stop();
    void transaction(async () => {
      const response = await director.resetFixture();
      if (response.ok) { saved = null; checkpoints.clear(); }
      return response;
    }, 'Practice reset. Play to begin again.');
  });
  on($('next-step'), 'click', () => { result(director.next()); render(true); });
  on($('retry-step'), 'click', () => { result(director.retryBarrier()); render(true); });
  on($('extend-step'), 'click', () => { result(director.extendWait()); render(true); });
  on($('hint-step'), 'click', () => toast(byId.get(director.inspect().sceneId).step.instruction));
  on($('save-position'), 'click', () => transaction(async () => {
    saved = null;
    checkpoints.clear();
    const response = await checkpoints.capture();
    if (response.ok) saved = response.value;
    return response;
  }, 'Position saved for this run.'));
  on($('restore-position'), 'click', () => transaction(async () => {
    const response = await checkpoints.restore(saved.id);
    if (response.ok) { game.stop(); manual = false; }
    return response;
  }, 'Position restored. Your inputs were not replayed.'));

  const offEvents = director.on(event => {
    if (event.type === 'diagnostic') toast(event.detail?.diagnostic?.message || 'Playback needs attention.');
    if (event.type === 'step-required' || event.type === 'gate-entered') {
      $('announcements').textContent = event.waitingFor?.instruction || 'Scene complete. Continue when ready.';
    }
    queueMicrotask(() => render(true));
  });
  const offFrames = director.onFrame(state => {
    // The outgoing endpoint and incoming start share a pose. The boundary
    // event above paints once, after the next clock has started. Seeks and
    // practice barriers must still paint their exact position immediately.
    if (state.mode === 'watch' && state.status === 'playing' &&
        (state.timeMs === state.durationMs || state.timeMs === 0)) return;
    render();
  });
  $('script-json').textContent = JSON.stringify(script, null, 2);
  if (!result(director.load(film))) throw Error('The Marina Bay tour could not load.');
  render(true);
  on(window, 'pageshow', event => { if (event.persisted) render(true); });
  on(window, 'pagehide', event => {
    pause();
    narration.preload();
    clearTimeout(toastTimer);
    if (event.persisted) return;
    disposed = true;
    cleanup.abort();
    offFrames();
    offEvents();
    checkpoints.destroy();
    director.destroy();
    guidance.destroy();
    game.destroy();
    observers.clear();
  });
}
