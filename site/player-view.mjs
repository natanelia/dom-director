/** The two example hosts share a player. Host actions and mode changes stay in each app. */
import {timecode} from './model.mjs';

const $ = id => document.getElementById(id);
function setText(id, value) {
  const element = $(id);
  if (element.textContent !== value) element.textContent = value;
}

/** Only the playback element receives play(). Keep its user activation
 * across chapters even when the browser ignores preload hints. */
export function preparedNarration(assets) {
  const audio = new Audio();
  let upcoming = null;
  function resolveAsset(id, asset) {
    if (!Object.hasOwn(assets, id) || asset?.uri !== assets[id].uri) throw Error('Unapproved audio');
    const url = new URL(asset.uri, location.href);
    if (url.origin !== location.origin) throw Error('Unapproved audio origin');
    return url.href;
  }
  return {
    enabled: false,
    onFailure: 'text',
    createAudio: () => audio,
    resolveAsset,
    // Warm the browser's media cache for at most one approved take. No
    // playback, clock or completion callback belongs to this element.
    preload(id = null) {
      if ((upcoming?.id ?? null) === id) return;
      if (upcoming) {
        upcoming.media.removeAttribute('src');
        upcoming.media.load();
        upcoming = null;
      }
      if (id === null) return;
      const source = resolveAsset(id, assets[id]);
      const media = new Audio();
      media.preload = 'auto';
      media.src = source;
      upcoming = {id, media};
    },
  };
}

export function scrollToDemo() {
  // Complete the scroll before the renderer measures fixed-overlay coordinates.
  const target = innerHeight < 900 ? $('theater') : $('experience');
  target.scrollIntoView({behavior: 'instant', block: 'start'});
}

export function buildChapters(story, on, seek) {
  $('seek').max = String(story.total / 1000);
  for (const el of document.querySelectorAll('[data-duration]')) el.textContent = timecode(story.total);
  for (const [index, scene] of story.scenes.entries()) {
    const chapter = document.createElement('button');
    chapter.className = 'chapter-button';
    chapter.dataset.scene = scene.id;
    const number = document.createElement('span');
    number.className = 'chapter-no';
    number.textContent = String(index + 1).padStart(2,'0') + ' / ' + timecode(scene.startMs);
    const title = document.createElement('strong');
    title.textContent = scene.title;
    chapter.append(number, title);
    on(chapter, 'click', () => seek(scene.startMs, true));
    $('chapter-strip').append(chapter);

    const row = document.createElement('button');
    const stamp = document.createElement('time');
    stamp.textContent = timecode(scene.startMs);
    const text = document.createElement('span');
    text.textContent = scene.narration?.transcript || scene.summary;
    row.append(stamp, text);
    on(row, 'click', () => seek(scene.startMs));
    $('transcript').append(row);
    if (index) {
      const tick = document.createElement('i');
      tick.style.left = scene.startMs / story.total * 100 + '%';
      $('chapter-ticks').append(tick);
    }
  }
}

export function renderPosition(position, total) {
  setText('current-time', timecode(position));
  $('seek').value = String(position / 1000);
  $('seek').style.setProperty('--progress', position / total * 100 + '%');
  setText('code-clock', timecode(position, true));
}

// Called only on visible status changes. The play target survives pointerdown → click.
export function renderTransport(state, {running, started, busy, saved, caption, isPrompt = false}) {
  const voice = state.narration;
  const waiting = state.waitingFor?.kind === 'gate';
  const clock = voice?.authority || 'text';
  Object.assign($('stage').dataset, {
    runtime: 'sdk', scene: state.sceneId, status: state.status, mode: state.mode,
    state: waiting ? 'waiting' : running ? 'playing' : 'paused',
    clock, narrationError: voice?.error || '', reducedMotion: String(state.reducedMotion), ready: 'true',
  });
  setText('play-icon', running ? 'Ⅱ' : '▶');
  $('play').setAttribute('aria-label', running ? 'Pause walkthrough' : 'Play walkthrough');
  $('play').disabled = busy;
  $('next-step').hidden = !state.reasons?.includes('step');
  $('next-step').disabled = busy;
  $('retry-step').hidden = !state.waitingFor?.error;
  $('extend-step').hidden = $('hint-step').hidden = !waiting;
  setText('sound', voice?.enabled ? 'Voice on' : 'Voice off');
  $('sound').setAttribute('aria-pressed', String(!!voice?.enabled));
  $('sound').setAttribute('aria-label', voice?.enabled ? 'Disable synthetic narration' : 'Enable synthetic narration');
  $('sound').disabled = $('chapter-audio').disabled = busy;
  $('captions').setAttribute('aria-pressed', String(state.captionsEnabled));
  setText('motion-toggle', state.reducedMotion ? 'Motion off' : 'Motion on');
  $('motion-toggle').setAttribute('aria-pressed', String(state.reducedMotion));
  setText('rate', state.rate + '×');
  $('rate').setAttribute('aria-label', 'Playback speed, ' + state.rate + ' times');
  $('caption').hidden = !started || !state.captionsEnabled || !caption;
  setText('caption-label', isPrompt ? 'Your turn' : 'Narrator');
  setText('caption-text', caption);
  const blocked = busy || !!state.waitingFor || !!state.pendingOperation;
  $('save-position').disabled = blocked;
  $('restore-position').disabled = blocked || !saved;
  for (const button of document.querySelectorAll('button[data-mode]')) {
    const active = button.dataset.mode === state.mode;
    button.classList.toggle('selected', active);
    button.setAttribute('aria-pressed', String(active));
    button.disabled = busy;
  }
  for (const button of $('chapter-strip').children) {
    const active = button.dataset.scene === state.sceneId;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  }
}

export function bindPlayer({director, story, on, seek, play, pause, begin, takeControl, isPlaying,
  render, result, toast, getScript, filename}) {
  buildChapters(story, on, seek);
  const toggle = () => isPlaying() ? pause() : play();
  on($('play'), 'click', toggle);
  for (const id of ['hero-play', 'footer-play']) on($(id), 'click', begin);
  on($('seek'), 'input', event => seek(Number(event.target.value) * 1000));
  on($('chapter-audio'), 'click', () => {
    pause();
    if (result(director.setNarrationEnabled(true))) begin();
  });
  on($('sound'), 'click', () => {
    result(director.setNarrationEnabled(!director.inspect().narration.enabled));
    render();
  });
  on($('captions'), 'click', () => {
    result(director.setCaptions(!director.inspect().captionsEnabled));
    render();
  });
  on($('motion-toggle'), 'click', () => {
    result(director.setReducedMotion(!director.inspect().reducedMotion));
    render();
  });
  on($('rate'), 'click', () => {
    const rates = [1, 1.25, 1.5, .75];
    result(director.setRate(rates[(rates.indexOf(director.inspect().rate) + 1) % rates.length]));
    render();
  });
  on($('transcript-toggle'), 'click', () => {
    const show = $('transcript').hidden;
    $('transcript').hidden = !show;
    $('transcript-toggle').setAttribute('aria-expanded', String(show));
    setText('transcript-toggle', show ? 'Hide transcript −' : 'Read transcript ＋');
  });
  function openDialog(id) { pause(); $(id).showModal(); }
  on($('script-open'), 'click', () => openDialog('script-dialog'));
  for (const id of ['about-open', 'about-open-footer']) on($(id), 'click', () => openDialog('about-dialog'));
  for (const button of document.querySelectorAll('[data-close]')) {
    on(button, 'click', () => button.closest('dialog').close());
  }
  on($('copy-cue'), 'click', async () => {
    try {
      await navigator.clipboard.writeText($('live-code').textContent);
      toast('Current scene details copied.');
    } catch { openDialog('script-dialog'); }
  });
  on($('download-script'), 'click', () => {
    const content = JSON.stringify(getScript(), null, 2) + '\n';
    const url = URL.createObjectURL(new Blob([content], {type:'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  on(document, 'keydown', event => {
    if (document.querySelector('dialog[open]') || document.fullscreenElement) return;
    if (document.body.classList.contains('cover')) return;
    if (event.key === 'Escape') { takeControl(); return; }
    if (event.code !== 'Space' || event.altKey || event.ctrlKey || event.metaKey ||
        event.target.closest('input,textarea,select,button,a,canvas,[contenteditable=true]')) return;
    const box = $('theater').getBoundingClientRect();
    if (box.bottom < 0 || box.top > innerHeight) return;
    event.preventDefault();
    toggle();
  });
}
