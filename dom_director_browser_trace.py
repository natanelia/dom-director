"""Failure-only browser trace for real transport interactions in acceptance tests.

The probe is deliberately test-side: it observes trusted input, hit testing,
and presentation state without changing the transport or playback clock.
"""
import json


_INSTALL = """() => {
  const events = [];
  let frames = 0;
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
    }, true);
  }
  const observe = () => {
    if (++frames % 4 === 0) record('frame');
    requestAnimationFrame(observe);
  };
  requestAnimationFrame(observe);
  window.__directorTransportTrace = () => ({events: events.slice(), current: sample()});
}"""


def install_transport_trace(page):
    """Start a bounded, in-memory trace immediately before the real click."""
    page.evaluate(_INSTALL)


def transport_trace(page):
    """Return the trace for assertion diagnostics; never persist or transmit it."""
    return json.dumps(page.evaluate(
        "() => window.__directorTransportTrace?.() ?? null"
    ), sort_keys=True)
