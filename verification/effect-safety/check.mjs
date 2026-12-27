import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {enabled, initial, observe, step} from './model.mjs';
import {runtime} from './runtime.mjs';

const run = 'node verification/effect-safety/check.mjs';

export async function replay(trace, instrument) {
  const host = runtime(instrument);
  let state = initial, dispatched = false;
  const prefix = [];
  try {
    assert.deepEqual(host.observe(), observe(state));
    for (const command of trace) {
      prefix.push(command);
      assert.ok(enabled(state).includes(command), 'Command is unavailable in this state');
      const next = step(state, command);
      const event = await host.send(command);
      const actual = host.observe();
      // Independent safety monitors also constrain the specification. A host
      // certification of non-execution is the only way to rearm a dispatch.
      if (command.startsWith('seek-')) {
        assert.equal(event.entries, 0, 'Seek invoked a host barrier');
        assert.equal(event.dispatches, 0, 'Seek dispatched an action');
      }
      if (event.dispatches) {
        assert.ok(!dispatched && event.dispatches === 1, 'Repeated dispatch without evidence of non-execution');
        dispatched = true;
      }
      if (command === 'confirm-absent' && actual.receipt === 'not-started') dispatched = false;
      if (actual.time > 100) assert.ok(next.state.acknowledged, 'Passed an unresolved barrier');
      if (state.receipt === 'unknown' && !command.startsWith('confirm-')) {
        assert.equal(actual.receipt, 'unknown', 'Lost an unknown outcome without host evidence');
      }
      assert.deepEqual(event, next.event);
      assert.deepEqual(actual, observe(next.state));
      state = next.state;
    }
    return state;
  } catch (cause) {
    const error = new Error('Effect safety counterexample. Replay with ' + [run, ...prefix].join(' '), {cause});
    error.trace = prefix;
    throw error;
  } finally {
    host.close();
  }
}

// Breadth first, including all histories through fullDepth. Past that bound,
// expand one shortest representative per abstract state, including self-loops
// and transitions to states already seen. Every tested edge gets a fresh replay.
export async function verify({fullDepth = 3, limit = 16, instrument} = {}) {
  assert.ok(Number.isInteger(fullDepth) && fullDepth >= 0 && Number.isInteger(limit) && limit >= fullDepth);
  const queue = [{state: initial, path: [], first: true}];
  const seen = new Set([JSON.stringify(initial)]);
  let transitions = 0, traces = 0, shortTraces = 0, maxLength = 0, frontier = 0;
  for (const {state, path, first} of queue) {
    if (path.length === limit) {
      if (first) frontier++;
      continue;
    }
    for (const command of enabled(state)) {
      const trace = [...path, command];
      const next = await replay(trace, instrument);
      const key = JSON.stringify(next);
      const fresh = !seen.has(key);
      if (fresh) seen.add(key);
      if (fresh || trace.length < fullDepth) queue.push({state: next, path: trace, first: fresh});
      if (first) transitions++;
      if (trace.length <= fullDepth) shortTraces++;
      traces++;
      maxLength = trace.length;
    }
  }
  return {fullDepth, shortTraces, limit, maxLength, states: seen.size, transitions, traces, frontier};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const trace = process.argv.slice(2);
  const result = trace.length ? await replay(trace) : await verify();
  console.log(JSON.stringify(result, null, 2));
  if (result.frontier) throw new Error('Increase the depth limit to cover the remaining states');
}
