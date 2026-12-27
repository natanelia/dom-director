import test from 'node:test';
import assert from 'node:assert/strict';
import {verify} from '../../../verification/effect-safety/check.mjs';

test('Guide action conformance reaches every modeled state and checks every outgoing edge', async t => {
  const coverage = await verify();
  t.diagnostic(JSON.stringify(coverage));
  // Changes in coverage need a review of the state abstraction and its documented bounds.
  assert.deepEqual(coverage, {
    fullDepth: 3, shortTraces: 891, limit: 16, maxLength: 13,
    states: 222, transitions: 2421, traces: 3243, frontier: 0,
  });
});

// Deliberately faulty instances verify that the comparison observes real behavior,
// and that breadth-first exploration returns a shortest replay in the tested graph.
async function expectCounterexample(instrument, expected) {
  await assert.rejects(verify({fullDepth: 0, limit: expected.length, instrument}), error => {
    assert.ok(error.cause instanceof assert.AssertionError);
    assert.deepEqual(error.trace, expected);
    assert.ok(error.message.endsWith(expected.join(' ')));
    return true;
  });
}

test('a missing seek barrier produces a one-command counterexample', async () => {
  await expectCounterexample(session => {
    session.firstBarrier = () => undefined;
  }, ['seek-after']);
});

test('a completion that steals the user pause produces a reproducible counterexample', async () => {
  await expectCounterexample(session => {
    const emit = session.onEvent;
    session.onEvent = event => {
      emit(event);
      if (event.type === 'action-completed' && event.status === 'paused') session.play();
    };
  }, ['play', 'tick', 'pause', 'allow', 'succeed']);
});

test('reporting an interrupted action as complete on replay is detected', async () => {
  await expectCounterexample(session => {
    const enter = session.barriers.enter;
    session.barriers.enter = async (...args) => {
      try { return await enter(...args); }
      catch (error) {
        if (error.diagnostic?.code === 'ACTION_OUTCOME_UNKNOWN') return {completed: true};
        throw error;
      }
    };
  }, ['play', 'tick', 'allow', 'seek-at', 'play']);
});
