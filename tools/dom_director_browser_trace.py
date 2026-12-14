"""Failure-only browser trace for real transport interactions in acceptance tests.

The probe is deliberately test-side: it observes trusted input, hit testing,
and presentation state without changing the transport or playback clock.
"""
from contextlib import contextmanager
import json


_INSTALL = """() => {
  const events = [];
  const controller = new AbortController();
  let frames = 0;
  let animation;
  const sample = () => {
    const button = document.querySelector('#play');
    const stage = document.querySelector('#stage');
    const seek = document.querySelector('#seek');
    if (!button || !stage || !seek) return {missing: true};
    const rect = button.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return {
      at: performance.now(),
      status: stage.dataset.status,
      state: stage.dataset.state,
      scene: stage.dataset.scene,
      time: Number(seek.value),
      label: button.getAttribute('aria-label'),
      disabled: button.disabled,
      hidden: document.hidden,
      hit: hit?.closest('button')?.id ?? null,
      rect: [rect.x, rect.y, rect.width, rect.height],
      camera: document.querySelector('#scene')?.style.transform ?? null
    };
  };
  const record = (kind, event) => {
    events.push({kind, target: event?.target?.id ?? null,
      trusted: event?.isTrusted ?? null, ...sample()});
    if (events.length > 64) events.shift();
  };
  for (const name of ['pointerdown', 'pointerup', 'pointercancel', 'click',
                      'focusin', 'visibilitychange']) {
    document.addEventListener(name, event => {
      record(name, event);
      if (name === 'click') queueMicrotask(() => record('after-click'));
    }, {capture: true, signal: controller.signal});
  }
  const observe = () => {
    if (++frames % 4 === 0) record('frame');
    // Keep the input events even if a paused-state wait times out.
    if (frames < 96) animation = requestAnimationFrame(observe);
  };
  animation = requestAnimationFrame(observe);
  window.__directorTransportTrace = () => {
    controller.abort();
    cancelAnimationFrame(animation);
    delete window.__directorTransportTrace;
    return {events, current: sample()};
  };
}"""


@contextmanager
def trace_transport(page):
    """Attach bounded diagnostics to a failed interaction and release the probe."""
    page.evaluate(_INSTALL)
    try:
        yield
    except Exception as error:
        try:
            trace = page.evaluate("() => window.__directorTransportTrace?.()")
            error.add_note("Transport trace: " + json.dumps(trace, sort_keys=True))
        except Exception as trace_error:
            error.add_note(f"Transport trace unavailable: {trace_error}")
        raise
    else:
        page.evaluate("() => { window.__directorTransportTrace(); }")
