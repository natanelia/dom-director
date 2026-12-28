// Independent, finite specification for one Guide visit. The host receipt and
// the player's acknowledgment are separate. Reconciliation changes only the former.
export const initial = Object.freeze({
  intent: 'ready', time: 0, barrier: null, receipt: null, acknowledged: false,
  lateCheck: false, lateEffect: false,
});

const seeks = {'seek-before': 0, 'seek-at': 100, 'seek-after': 200};
const controls = ['play', 'pause', 'tick', ...Object.keys(seeks), 'retry', 'stop', 'destroy'];

export function enabled(s) {
  // Keep issuing controls even after destroy. These are negative test cases.
  const commands = [...controls];
  if (s.lateCheck) commands.push('late-check');
  if (s.lateEffect) commands.push('late-effect');
  if (s.intent === 'destroyed') return commands;
  if (s.time === 100 && !s.acknowledged && !s.barrier) {
    commands.push('play-stop', 'play-rewind', 'play-destroy');
  }
  if (s.receipt === 'authorizing') commands.push('allow', 'deny', 'timeout');
  if (s.receipt === 'pending') commands.push('succeed', 'fail', 'timeout');
  if (s.receipt === 'unknown') commands.push('confirm-success', 'confirm-absent', 'unconfirmed');
  return commands;
}

function interrupt(s) {
  if (s.receipt === 'authorizing') {
    s.receipt = 'not-started';
    s.lateCheck = true;
  } else if (s.receipt === 'pending') {
    s.receipt = 'unknown';
    s.lateEffect = true;
  }
  s.barrier = null;
}

function block(s, error) {
  s.intent = 'paused';
  s.barrier = error;
}

function attempt(s, event) {
  event.entries++;
  if (s.receipt === 'unknown') {
    block(s, 'ACTION_OUTCOME_UNKNOWN');
  } else if (s.receipt === 'succeeded') {
    s.acknowledged = true;
    s.barrier = null;
    event.completions++;
  } else {
    s.receipt = 'authorizing';
    s.barrier = 'active';
  }
}

// Each step is a command or a single scheduler decision followed by quiescence.
// The three play-* pairs interrupt a queued invocation within the same turn.
export function step(before, command) {
  const s = {...before};
  const event = {error: null, entries: 0, dispatches: 0, completions: 0};
  if (command === 'late-check') s.lateCheck = false;
  else if (command === 'late-effect') s.lateEffect = false;
  else if (s.intent === 'destroyed') {
    if (command !== 'destroy') event.error = 'DESTROYED';
  } else if (Object.hasOwn(seeks, command)) {
    s.intent = 'paused';
    if (seeks[command] > 100 && !s.acknowledged) event.error = 'SEEK_BARRIER';
    else {
      interrupt(s);
      s.time = seeks[command];
    }
  } else switch (command) {
    case 'play':
      if (s.intent === 'completed') s.time = 0;
      s.intent = 'playing';
      if (s.time === 100 && !s.acknowledged && !s.barrier) attempt(s, event);
      break;
    case 'tick':
      if (s.intent === 'playing' && !s.barrier) {
        s.time += 100;
        if (s.time === 100 && !s.acknowledged) attempt(s, event);
        if (s.time === 300) s.intent = 'completed';
      }
      break;
    case 'pause':
      if (s.intent !== 'completed') s.intent = 'paused';
      break;
    case 'retry':
      if (!s.barrier || s.barrier === 'active') event.error = 'BARRIER_UNAVAILABLE';
      else {
        s.intent = 'playing';
        attempt(s, event);
      }
      break;
    case 'stop': case 'play-stop': case 'play-rewind':
      interrupt(s);
      s.intent = command === 'play-rewind' ? 'paused' : 'ready';
      s.time = 0;
      break;
    case 'destroy': case 'play-destroy':
      interrupt(s);
      s.intent = 'destroyed';
      break;
    case 'allow':
      s.receipt = 'pending';
      event.dispatches++;
      break;
    case 'deny':
      s.receipt = 'not-started';
      block(s, 'CAPABILITY_DENIED');
      break;
    case 'timeout':
      interrupt(s);
      block(s, 'TIMEOUT');
      break;
    case 'fail':
      s.receipt = 'unknown';
      block(s, 'HOST_FAILURE');
      break;
    case 'succeed':
      s.receipt = 'succeeded';
      s.acknowledged = true;
      s.barrier = null;
      event.completions++;
      break;
    case 'confirm-success': s.receipt = 'succeeded'; break;
    case 'confirm-absent': s.receipt = 'not-started'; break;
    case 'unconfirmed': break;
    default: throw new Error('Unknown command ' + command);
  }
  return {state: s, event};
}

export function observe(s) {
  const status = s.intent === 'playing' && s.barrier ? 'waiting' : s.intent;
  return {
    status, time: s.time, running: status === 'playing', barrier: s.barrier,
    receipt: s.receipt, lateCheck: s.lateCheck, lateEffect: s.lateEffect,
    activeCheck: s.receipt === 'authorizing', activeEffect: s.receipt === 'pending',
    timers: s.barrier === 'active' ? 1 : 0,
  };
}
