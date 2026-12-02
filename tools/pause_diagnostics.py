"""Opt-in, bounded Playwright evidence for intermittent native transport interactions."""
from contextlib import contextmanager
from functools import wraps
from pathlib import Path
from urllib.parse import urlsplit
import json
import hashlib
import os
import re
from uuid import uuid4


_INSTALL = r"""() => {
  const stage = document.querySelector('#stage');
  const play = document.querySelector('#play');
  const seek = document.querySelector('#seek');
  const scene = document.querySelector('#scene');
  if (!stage || !play || !seek || !scene) throw new Error('The player is not ready for pause diagnostics.');

  const record = {events: [], transitions: [], snapshots: [], droppedEvents: 0, droppedTransitions: 0};
  const cleanups = [];
  const describe = node => {
    const element = node?.nodeType === 1 ? node : node?.parentElement;
    if (!element) return null;
    return {
      tag: element.tagName || element.nodeName,
      id: element.id || null,
      control: element.closest?.('button,input,select,canvas')?.id || null
    };
  };
  const state = () => {
    const box = play.getBoundingClientRect();
    const hit = box.width > 0 && box.height > 0
      ? document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
      : null;
    let cameraTransform = null;
    try { cameraTransform = getComputedStyle(scene).transform; } catch {}
    return {
      atMs: performance.now(),
      status: stage.dataset.status || null,
      state: stage.dataset.state || null,
      scene: stage.dataset.scene || null,
      mode: stage.dataset.mode || null,
      timeSeconds: Number(seek.value),
      label: play.getAttribute('aria-label'),
      disabled: play.disabled,
      hidden: document.hidden,
      activeElement: describe(document.activeElement),
      hit: describe(hit),
      playRect: {x: box.x, y: box.y, width: box.width, height: box.height},
      cameraTransform
    };
  };
  const append = (name, value) => {
    if (record[name].length < 200) record[name].push(value);
    else record[name === 'events' ? 'droppedEvents' : 'droppedTransitions']++;
  };
  for (const type of [
    'pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'click', 'dblclick',
    'focusin', 'focusout', 'keydown', 'keyup', 'visibilitychange'
  ]) {
    for (const capture of [true, false]) {
      const listener = event => {
        if (type === 'click' && capture && window.__domDirectorPauseTrace) {
          window.__domDirectorPauseTrace.lastClick = {
            atMs: performance.now(), trusted: event.isTrusted,
            target: describe(event.target), state: state()
          };
        }
        append('events', {
          type, phase: capture ? 'capture' : 'bubble', trusted: event.isTrusted,
          eventTimeMs: event.timeStamp, target: describe(event.target),
          relatedTarget: describe(event.relatedTarget), defaultPrevented: event.defaultPrevented,
          button: event.button, buttons: event.buttons, clientX: event.clientX, clientY: event.clientY,
          pointerId: event.pointerId, pointerType: event.pointerType, key: event.key,
          detail: event.detail, state: state()
        });
        if (type === 'click' && !capture) {
          queueMicrotask(() => append('events', {type: 'after-click', state: state()}));
        }
      };
      document.addEventListener(type, listener, capture);
      cleanups.push(() => document.removeEventListener(type, listener, capture));
    }
  }
  const observer = new MutationObserver(records => {
    const next = new Map(), changes = [];
    for (let i = records.length - 1; i >= 0; i--) {
      const entry = records[i], name = entry.attributeName;
      const value = next.has(name) ? next.get(name) : stage.getAttribute(name);
      next.set(name, entry.oldValue);
      if (entry.oldValue !== value) changes.unshift({attribute: name, from: entry.oldValue, to: value});
    }
    if (changes.length) append('transitions', {changes, state: state()});
  });
  observer.observe(stage, {
    attributes: true, attributeOldValue: true,
    attributeFilter: ['data-status', 'data-state', 'data-scene', 'data-mode']
  });
  const snapshot = label => {
    if (record.snapshots.length < 40) record.snapshots.push({label, state: state()});
  };
  window.__domDirectorPauseTrace = {
    snapshot,
    lastClick: null,
    finish(label) {
      snapshot(label);
      observer.disconnect();
      cleanups.forEach(off => off());
      const commandTrace = window.__domDirectorCommandTrace;
      return {
        ...record,
        commandTrace: commandTrace ? {
          module: commandTrace.module, sourceSha256: commandTrace.sourceSha256,
          sourceEtag: commandTrace.sourceEtag, commands: commandTrace.commands.slice(),
          events: commandTrace.events.slice(), droppedCommands: commandTrace.droppedCommands,
          droppedEvents: commandTrace.droppedEvents
        } : null,
        final: state(),
        revision: document.querySelector('meta[name="dom-director-revision"]')?.content || null,
        viewport: {width: innerWidth, height: innerHeight, devicePixelRatio},
        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches
      };
    }
  };
  snapshot('probe-installed');
}""";


class _NoopTrace:
    def snapshot(self, _label):
        pass


class _Trace:
    def __init__(self, page, errors):
        self.page = page
        self.errors = errors

    def snapshot(self, label):
        try:
            self.page.evaluate('(label)=>window.__domDirectorPauseTrace?.snapshot(label)', label)
        except Exception as error:
            _capture_error(self.errors, 'snapshot:' + label, error)


def _capture_error(errors, phase, error):
    if len(errors) < 10:
        errors.append({
            'phase': phase,
            'type': type(error).__name__,
            'message': str(error)[:300]
        })



def install_pause_command_probe(page):
    """Wrap live Director commands in memory; never modify the deployed files."""
    if os.environ.get('PAUSE_DIAGNOSTICS') != '1':
        return

    marker = 'const checkpoints=createCheckpointStore(director,'

    def instrument(module):
        def handle(route):
            response = route.fetch()
            source = response.text()
            if response.status != 200 or source.count(marker) != 1:
                raise RuntimeError('Unexpected live ' + module + ' response; refusing an unverified probe.')

            metadata = {
                'module': module,
                'sourceSha256': hashlib.sha256(source.encode('utf-8')).hexdigest(),
                'sourceEtag': response.headers.get('etag'),
            }
            probe = """
const __pauseTrace = window.__domDirectorCommandTrace = Object.assign({
  commands: [], events: [], droppedCommands: 0, droppedEvents: 0
}, __PAUSE_METADATA__);
const __pausePush = (key, value) => {
  const list = __pauseTrace[key];
  if (list.length < 160) list.push(value);
  else __pauseTrace[key === 'commands' ? 'droppedCommands' : 'droppedEvents']++;
};
const __pauseState = value => value && ({
  status: value.status, sceneId: value.sceneId, timeMs: value.timeMs,
  rate: value.rate, reasons: value.reasons, waitingFor: value.waitingFor,
  pendingOperation: value.pendingOperation, revision: value.revision,
  narrationAuthority: value.narration?.authority
});
for (const method of ['play', 'pause']) {
  const original = director[method].bind(director);
  director[method] = (...args) => {
    const before = __pauseState(director.inspect());
    let result;
    try {
      result = original(...args);
    } catch (error) {
      __pausePush('commands', {
        method, atMs: performance.now(), before, threw: String(error),
        lastClick: window.__domDirectorPauseTrace?.lastClick || null
      });
      throw error;
    }
    __pausePush('commands', {
      method, atMs: performance.now(), before, ok: result?.ok,
      diagnostics: (result?.diagnostics || []).map(item => item.code),
      value: __pauseState(result?.value), after: __pauseState(director.inspect()),
      lastClick: window.__domDirectorPauseTrace?.lastClick || null
    });
    return result;
  };
}
const subscribe = director.on.bind(director);
director.on = listener => subscribe(event => {
  __pausePush('events', {
    type: event.type, sequence: event.sequence, revision: event.revision,
    status: event.status, sceneId: event.sceneId, timeMs: event.timeMs,
    waitingFor: event.waitingFor, reasons: event.reasons, detail: event.detail
  });
  listener(event);
});
""".replace('__PAUSE_METADATA__', json.dumps(metadata, separators=(',', ':')))
            patched = source.replace(marker, probe + '\n' + marker, 1)
            headers = dict(response.headers)
            for name in ('content-length', 'content-encoding', 'content-md5', 'etag'):
                headers.pop(name, None)
            route.fulfill(status=response.status, headers=headers, body=patched)
        return handle

    page.route('**/app.mjs', instrument('app.mjs'))
    page.route('**/earth-demo.mjs', instrument('earth-demo.mjs'))


@contextmanager
def pause_diagnostics(test_case, label):
    """Capture trusted input and state only when PAUSE_DIAGNOSTICS=1."""
    if os.environ.get('PAUSE_DIAGNOSTICS') != '1':
        yield _NoopTrace()
        return

    page = test_case.page
    output = Path(getattr(test_case, 'output', Path('test-results')))
    safe_label = re.sub(r'[^a-zA-Z0-9_-]+', '-', label).strip('-') or 'pause'
    prefix = output / (safe_label + '-' + uuid4().hex)
    report = {
        'test': test_case.id(),
        'label': label,
        'engine': os.environ.get('BROWSER_ENGINE'),
        'browserVersion': getattr(getattr(page.context, 'browser', None), 'version', None),
        'expectedRevision': os.environ.get('DEPLOYED_SHA'),
        'path': urlsplit(page.url).path,
        'result': 'passed',
        'captureErrors': []
    }
    trace_started = False
    failed = False
    recorder = _Trace(page, report['captureErrors'])
    try:
        try:
            page.context.tracing.start(screenshots=True, snapshots=True, sources=True)
            trace_started = True
        except Exception as error:
            _capture_error(report['captureErrors'], 'trace-start', error)
        try:
            page.evaluate(_INSTALL)
            if not page.evaluate('!!window.__domDirectorCommandTrace'):
                raise RuntimeError('The live Director command probe was not installed before module execution.')
        except Exception as error:
            _capture_error(report['captureErrors'], 'probe-install', error)
            raise
        yield recorder
    except BaseException as error:
        failed = True
        report.update(result='failed', failure={
            'type': type(error).__name__, 'message': str(error)[:500]
        })
        raise
    finally:
        if not failed:
            report['result'] = 'passed'
        try:
            report['diagnostics'] = page.evaluate(
                'label=>window.__domDirectorPauseTrace?.finish(label)||null', report['result'])
        except Exception as error:
            _capture_error(report['captureErrors'], 'state-capture', error)
        if failed:
            try:
                page.screenshot(path=str(prefix) + '.png', full_page=True, timeout=3000)
            except Exception as error:
                _capture_error(report['captureErrors'], 'screenshot', error)
        if trace_started:
            try:
                page.context.tracing.stop(**({'path': str(prefix) + '.trace.zip'} if failed else {}))
            except Exception as error:
                _capture_error(report['captureErrors'], 'trace-stop', error)
        try:
            output.mkdir(parents=True, exist_ok=True)
            prefix.with_suffix('.json').write_text(json.dumps(report, indent=2) + '\n')
        except Exception as error:
            _capture_error(report['captureErrors'], 'report-write', error)
        try:
            diagnostics = report.get('diagnostics') or {}
            events = diagnostics.get('events') or []
            summary = {
                'label': label,
                'result': report['result'],
                'revision': diagnostics.get('revision'),
                'expectedRevision': report['expectedRevision'],
                'clickEvents': [
                    {key: event.get(key) for key in ('type', 'phase', 'trusted', 'target', 'state')}
                    for event in events if event.get('type') in ('pointerdown', 'pointerup', 'click', 'after-click')
                ],
                'instrumentedModule': {
                    'module': (diagnostics.get('commandTrace') or {}).get('module'),
                    'sourceSha256': (diagnostics.get('commandTrace') or {}).get('sourceSha256'),
                    'sourceEtag': (diagnostics.get('commandTrace') or {}).get('sourceEtag')
                } if diagnostics.get('commandTrace') else None,
                'commands': (diagnostics.get('commandTrace') or {}).get('commands', []),
                'semanticEvents': (diagnostics.get('commandTrace') or {}).get('events', []),
                'transitions': diagnostics.get('transitions', []),
                'snapshots': diagnostics.get('snapshots', []),
                'final': diagnostics.get('final'),
                'captureErrors': report['captureErrors']
            }
            print('PAUSE_DIAGNOSTICS ' + json.dumps(summary, separators=(',', ':')), flush=True)
        except Exception:
            pass


def diagnose_pause(label):
    """Decorator for one test that spans a single live document."""
    def decorate(test):
        @wraps(test)
        def run(test_case, *args, **kwargs):
            with pause_diagnostics(test_case, label) as trace:
                test_case.pause_trace = trace
                try:
                    return test(test_case, *args, **kwargs)
                finally:
                    test_case.pause_trace = _NoopTrace()
        return run
    return decorate
