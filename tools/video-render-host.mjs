// Local renderer only. This module is never included in the public Pages artifact.
import {createSample, duration, locate, sceneTimeline} from './studio-sdk/index.js';
import {createMediaBank, readProjectBundle, digest} from './studio-sdk/media.js';
import {renderVoiceMix} from './studio-sdk/audio-export.js';
import {createCanvas, TARGETS, hostCheck, samples} from './studio-view.mjs';
import {shotForScene} from './bay/shots.mjs';
import {createBayApp} from './bay/game.mjs';
import {createEarthApp} from './earth.mjs';

const $ = id => document.getElementById(id);
let targetDescriptors = TARGETS;
let project, bank, canvas, app, mix, signature, options, closed = false;
function check(value, message) {if (!value) throw new Error(message);}
function base64(bytes) {
  let text = '';
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return btoa(text);
}
async function close() {
  if (closed) return;
  closed = true; mix = null; canvas?.destroy(); app?.destroy();
  await bank?.destroy();
}
// Use the same validated scene offsets as the canvas. Only explicitly
// requested text from the exported interval can leave this page.
function timedText(config, endMs) {
  const scenes = sceneTimeline(project);
  const chapters = [], cues = [];
  function add(list, start, end, text) {
    const left = Math.max(start, config.startMs), right = Math.min(end, endMs);
    if (left < right) list.push({start: left - config.startMs, end: right - config.startMs, text});
  }
  if (config.chapters) {
    for (const scene of scenes) add(chapters, scene.startMs, scene.endMs, scene.title);
  }
  let language = '';
  if (config.subtitleTrack) {
    const track = project.tracks.find(t => t.kind === 'captions' && t.id === project.captionTrack);
    check(track?.enabled, 'Enable the selected caption track before exporting subtitles.');
    language = track.language ?? 'und';
    const offsets = new Map(scenes.map(scene => [scene.id, scene.startMs]));
    for (const clip of track.clips) {
      const start = offsets.get(clip.sceneId) + clip.startMs;
      add(cues, start, start + clip.durationMs, clip.text);
    }
    check(cues.length, 'No captions intersect this export range.');
    cues.sort((a, b) => a.start - b.start);
  }
  return {chapters, cues, language};
}
async function prepare(config) {
  check(!project && !closed, 'A renderer can prepare only one project.');
  options = config;
  let media = [];
  if (config.sample) project = createSample();
  else {
    const response = await fetch('./project.director', {credentials: 'omit', redirect: 'error'});
    check(response.ok, 'The local project could not be read.');
    ({project, media} = await readProjectBundle(await response.text()));
  }
  const host = hostCheck(project);
  if (host === 'earth') app = createEarthApp({root:$('scene'), interactive:false});
  if (host === 'sky' || host === 'run') {
    $('scene').className = 'bay-app';
    $('scene').toggleAttribute('data-subtitle-space', Boolean(config.subtitleTrack));
    // Always choose a single rendering path for a file. Throughput changes
    // while encoding must never change the artwork midway through a shot.
    app = createBayApp({root:$('scene'), kind:host, interactive:false, quality:'capture'});
    app.setReducedMotion(config.reducedMotion);
  }
  $('studio').dataset.host = host;
  if (app) targetDescriptors = Object.entries(app.targets).map(([id,element]) => ({id,element,label:id}));
  check(Number.isInteger(config.startMs) && config.startMs >= 0, 'Invalid start time.');
  const endMs = config.endMs ?? duration(project);
  check(Number.isInteger(endMs) && config.startMs < endMs && endMs <= duration(project), 'Choose a nonempty range inside the project.');
  check(endMs - config.startMs <= 120000, 'Export at most two minutes at a time.');
  const tracks = config.chapters || config.subtitleTrack ? timedText(config, endMs) : null;
  signature = JSON.stringify(project);
  const projectSha256 = await digest(new TextEncoder().encode(signature));
  bank = createMediaBank({resolveSample: id => {
    check(samples.has(id), 'Unapproved sample audio.');
    return new URL('./assets/' + id + '.mp3', location.href).href;
  }});
  if (config.audio) {
    for (const item of media) {
      const actual = await bank.ingest(item.asset.id, item.asset.name, item.asset.mime, item.bytes);
      check(Math.abs(actual.durationMs - item.asset.durationMs) <= 20, 'Local audio duration differs from its saved take.');
    }
    mix = await renderVoiceMix(project, bank, {range: {startMs: config.startMs, endMs}, sampleRate: 48000, channels: 2});
  }
  canvas = createCanvas({stage: $('stage'), scene: $('scene'), overlay: $('stage-overlays'),
    caption: $('caption-overlay'), cursor: $('cursor-layer'), handles: $('edit-handles'),targets:targetDescriptors});
  await document.fonts.ready;
  check($('scene').inert && $('stage').clientWidth === 960 && $('stage').clientHeight === 540, 'The render-only host did not initialize at its fixed composition size.');
  const metadata = {host, projectSha256, startMs: config.startMs, endMs, projectDurationMs: duration(project),
    audio: mix ? {bytes: mix.wav.byteLength, sampleRate: mix.sampleRate, channels: mix.channels, peak: mix.peak,
      clippedSamples: mix.clippedSamples, clipCount: mix.clipCount} : null};
  await frame(config.startMs);
  return {...metadata, tracks};
}
async function frame(timeMs) {
  check(canvas && !closed && Number.isFinite(timeMs) && timeMs >= 0 && timeMs <= duration(project), 'Invalid render frame.');
  if (app?.showShot) {
    const sample = locate(project, timeMs);
    if (!sample.scene.titleCard) {
      const shot = shotForScene($('studio').dataset.host, project, sample.scene.id);
      app.showShot(shot ?? sample.scene.id, sample.timeMs, sample.scene.durationMs);
    }
  }
  const result = canvas.render(project, timeMs, {reducedMotion: options.reducedMotion, captions: options.captions, zoom: 1});
  check(result, 'The application canvas has no drawable area.');
  // Flush a real paint without starting a playback clock or executing application effects.
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  check(signature === JSON.stringify(project), 'Rendering changed the source project.');
  return {timeMs, sceneId: result.frame.sceneId, camera: result.frame.camera};
}
function audioChunk(offset, length) {
  check(mix && Number.isInteger(offset) && offset >= 0 && Number.isInteger(length) && length > 0 && length <= 262144, 'Invalid audio transfer.');
  return base64(new Uint8Array(mix.wav, offset, Math.min(length, mix.wav.byteLength - offset)));
}
// Explicitly linear, fixed fixture; no transport, recording, provider or app event dispatch.
window.directorVideo = Object.freeze({prepare, frame, audioChunk, close});
