import assert from 'node:assert/strict';
import {setImmediate as drain} from 'node:timers/promises';
import {compile} from '../../packages/core/src/compiler.js';
import {createGuidance} from '../../packages/core/src/guidance.js';
import {Session} from '../../packages/core/src/session.js';

const compiled = compile({
  schemaVersion: '0.1.0-draft.1', id: 'effect-safety', title: 'Effect safety', locale: 'en',
  entryScene: 'edit', modes: ['guide'], capabilities: ['action:save'], targets: {},
  scenes: [{
    id: 'edit', title: 'Edit', summary: 'Save once.', durationMs: 300,
    cues: [{id: 'write', kind: 'action', at: 100, actionRef: 'save', args: {}, timeoutMs: 1000}],
  }],
});
assert.equal(compiled.ok, true, JSON.stringify(compiled.diagnostics));

// Aborted host promises deliberately remain deliverable. Settle all stale
// promises of one kind together, regardless of how many times a run was stopped.
function mailbox() {
  const jobs = new Set();
  const select = aborted => [...jobs].filter(job => job.signal.aborted === aborted);
  return {
    open: signal => new Promise((resolve, reject) => jobs.add({signal, resolve, reject})),
    settle(value, late = false) {
      const batch = select(late);
      assert.ok(batch.length > 0, 'No matching deferred host work');
      if (!late) assert.equal(batch.length, 1, 'Overlapping live operations');
      for (const job of batch) {
        jobs.delete(job);
        if (value instanceof Error) job.reject(value);
        else job.resolve(value);
      }
    },
    get live() { return select(false).length > 0; },
    get stale() { return select(true).length > 0; },
  };
}

// Every trace starts with fresh production objects. No private state is copied
// between traces. The optional instrument is used only by mutation tests.
export function runtime(instrument) {
  const checks = mailbox(), effects = mailbox(), timers = new Map();
  let now = 0, deadlineTime = 0, authorized = true, evidence, key, event;
  const guidance = createGuidance({
    now: () => deadlineTime,
    setTimer(callback, ms) { timers.set(callback, deadlineTime + ms); return callback; },
    clearTimer: callback => timers.delete(callback),
    authorize: () => authorized,
    actions: {save: {
      impact: 'persistent', validate: () => true,
      check: (_request, signal) => checks.open(signal),
      execute(_args, context) {
        event.dispatches++;
        key ??= context.idempotencyKey;
        assert.equal(context.idempotencyKey, key, 'The idempotency key changed within a visit');
        return effects.open(context.signal);
      },
      reconcile: () => evidence,
    }},
  });
  const session = new Session(compiled.plan, {
    mode: 'guide', now: () => now,
    barriers: {enter(...args) { event.entries++; return guidance.enter(...args); }},
    onEvent({type}) { if (type === 'action-completed') event.completions++; },
  });
  instrument?.(session);

  function observe() {
    const {status, timeMs, waitingFor} = session.inspect();
    const ledger = guidance.inspect();
    assert.ok(ledger.length <= 1, 'Multiple receipts in a single visit');
    if (key) assert.equal(ledger[0]?.key, key);
    return {
      status, time: timeMs, running: session.clock.running,
      barrier: waitingFor ? waitingFor.error || 'active' : null,
      receipt: ledger[0]?.state ?? null, lateCheck: checks.stale, lateEffect: effects.stale,
      activeCheck: checks.live, activeEffect: effects.live, timers: timers.size,
    };
  }

  async function send(command) {
    event = {error: null, entries: 0, dispatches: 0, completions: 0};
    authorized = command !== 'deny';
    try {
      switch (command) {
        case 'play': session.play(); break;
        case 'pause': session.pause(); break;
        case 'tick': now += 100; session.tick(); break;
        case 'seek-before': session.seek({timeMs: 0}); break;
        case 'seek-at': session.seek({timeMs: 100}); break;
        case 'seek-after': session.seek({timeMs: 200}); break;
        case 'retry': session.retryBarrier(); break;
        case 'stop': session.stop(); break;
        case 'destroy': session.destroy(); guidance.destroy(); break;
        case 'play-stop': session.play(); session.stop(); break;
        case 'play-rewind': session.play(); session.seek({timeMs: 0}); break;
        case 'play-destroy': session.play(); session.destroy(); guidance.destroy(); break;
        case 'allow': case 'deny': checks.settle(true); break;
        case 'succeed': effects.settle({completed: true}); break;
        case 'fail': effects.settle(new Error('Unknown host outcome')); break;
        case 'late-check': checks.settle(true, true); break;
        case 'late-effect': effects.settle({completed: true}, true); break;
        case 'timeout':
          assert.equal(timers.size, 1);
          for (const [fire, due] of timers) {
            deadlineTime = due;
            fire();
          }
          break;
        case 'confirm-success': case 'confirm-absent': case 'unconfirmed':
          evidence = {'confirm-success': 'succeeded', 'confirm-absent': 'not-started', unconfirmed: 'unknown'}[command];
          assert.equal(await guidance.reconcile(key), evidence);
          break;
        default: throw new Error('Unknown runtime command ' + command);
      }
    } catch (error) {
      if (!error.diagnostic) throw error;
      event.error = error.diagnostic.code;
    }
    // Only native promise continuations can run here. No real timer or animation
    // frame is installed. Never guess the number of microtasks in the runtime.
    await drain();
    return event;
  }

  return {observe, send, close() { session.destroy(); guidance.destroy(); }};
}
