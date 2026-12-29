import {fit, interpolate, easing} from '@dom-director/core';
import {requireProject, sceneTimeline, CAPTION_THEME, CURSOR_THEME} from './project.js';

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

// Validated clips on a track never overlap. Build ordered scene-local lanes once
// and keep all live bounds outside the index so a resize changes the next sample.
function indexTimeline(project) {
  const timeline = sceneTimeline(project).map(scene => ({...scene, lanes: []}));
  const byId = new Map(timeline.map(scene => [scene.id, scene]));
  for (const track of project.tracks) {
    if (!track.enabled) continue;
    const groups = new Map();
    for (const clip of track.clips) {
      if (!groups.has(clip.sceneId)) groups.set(clip.sceneId, []);
      groups.get(clip.sceneId).push(clip);
    }
    for (const [id, clips] of groups) {
      clips.sort((a, b) => a.startMs - b.startMs);
      byId.get(id).lanes.push({track, clips});
    }
  }
  return timeline;
}

// Upper bound makes a cut belong to the incoming scene or clip.
function latestStart(items, time) {
  let low = 0, high = items.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (items[mid].startMs <= time) low = mid + 1;
    else high = mid;
  }
  return items[low - 1];
}

function keyPair(keys, time) {
  if (time <= keys[0].atMs) return [keys[0], keys[0], 1];
  for (let i = 1; i < keys.length; i++) {
    const next = keys[i], previous = keys[i - 1];
    if (time < next.atMs) return [previous, next, (time - previous.atMs) / (next.atMs - previous.atMs)];
  }
  return [keys.at(-1), keys.at(-1), 1];
}

function target(key, bounds) {
  const rect = Object.hasOwn(bounds, key.target) ? bounds[key.target] : null;
  if (!rect) throw new Error('Target “' + key.target + '” is unavailable.');
  return rect;
}

function point(key, bounds) {
  const rect = target(key, bounds);
  return {x: rect.x + rect.width / 2 + key.x, y: rect.y + rect.height / 2 + key.y};
}

function cursorPoint(keys, time, bounds) {
  const [a, b, t] = keyPair(keys, time);
  const from = point(a, bounds), to = point(b, bounds), u = easing(t, b.easing);
  const dx = to.x - from.x, dy = to.y - from.y, length = Math.hypot(dx, dy) || 1;
  const control = {
    x: (from.x + to.x) / 2 - dy / length * b.curve,
    y: (from.y + to.y) / 2 + dx / length * b.curve,
  };
  return {
    x: (1 - u) ** 2 * from.x + 2 * (1 - u) * u * control.x + u * u * to.x,
    y: (1 - u) ** 2 * from.y + 2 * (1 - u) * u * control.y + u * u * to.y,
  };
}

function pose(key, bounds, box) {
  const rect = target(key, bounds);
  const fitted = fit(rect, box, {paddingPx: Math.min(24, box.width * .025), minScale: .01, maxScale: 8});
  const scale = fitted.pose.scale * key.zoom;
  return {
    x: box.x + box.width / 2 - (rect.x + rect.width / 2 + key.x) * scale,
    y: box.y + box.height / 2 - (rect.y + rect.height / 2 + key.y) * scale,
    scale,
  };
}

function cursorAt(clip, source, bounds, style) {
  const trail = style.trail
    ? [80, 160, 240].map(delta => cursorPoint(clip.keys, Math.max(clip.offsetMs, source - delta), bounds))
    : [];
  const gestures = clip.gestures
    .filter(g => g.atMs >= clip.offsetMs && g.atMs < clip.offsetMs + clip.durationMs &&
      source >= g.atMs && source - g.atMs < 700)
    .map(g => ({...g, progress: (source - g.atMs) / 700}));
  return {clipId: clip.id, ...cursorPoint(clip.keys, source, bounds), style, trail, gestures};
}

export function createEvaluator(input) {
  const project = requireProject(input);
  const timeline = indexTimeline(project), durationMs = timeline.at(-1).endMs;
  const canvas = {x: 0, y: 0, ...project.canvas};
  const targets = [...new Set(project.tracks.flatMap(t => t.clips.flatMap(c => c.keys?.map(k => k.target) || [])))];

  function sample(timeMs, bounds, box = canvas, {reducedMotion = false, captionTrack = project.captionTrack} = {}) {
    if (!Number.isFinite(timeMs)) throw new Error('Playhead time must be finite.');
    const time = clamp(timeMs, 0, durationMs), scene = latestStart(timeline, time);
    const sceneTimeMs = time - scene.startMs;
    // Retain the last visible frame at the exact project end.
    const at = Math.min(sceneTimeMs, scene.durationMs - .0001);
    const result = {
      sceneId: scene.id, sceneTimeMs, timeMs: time,
      camera: fit(canvas, box, {paddingPx: 0, minScale: .01, maxScale: 8}).pose,
      cursor: null, caption: null, voice: [],
    };
    if (scene.titleCard) result.titleCard = scene.titleCard;
    for (const {track, clips} of scene.lanes) {
      const clip = latestStart(clips, at);
      if (!clip) continue;
      const local = at - clip.startMs;
      // A camera holds its last pose across gaps. Other tracks go inactive.
      if (track.kind === 'camera') {
        const source = clip.offsetMs + Math.min(local, clip.durationMs);
        const [a, b, u] = keyPair(clip.keys, source);
        result.camera = reducedMotion ? pose(clip.keys.at(-1), bounds, box)
          : interpolate(pose(a, bounds, box), pose(b, bounds, box), u, b.easing);
      } else if (local >= clip.durationMs) continue;
      else if (track.kind === 'cursor' && !reducedMotion) {
        const style = {...CURSOR_THEME, ...project.cursorTheme, ...track.style, ...clip.style};
        result.cursor = cursorAt(clip, clip.offsetMs + local, bounds, style);
      } else if (track.kind === 'captions' && track.id === captionTrack) {
        const style = {...CAPTION_THEME, ...project.captionTheme, ...track.style, ...clip.style};
        const wordIndex = clip.words?.findIndex(w => local >= w.startMs && local < w.endMs) ?? -1;
        result.caption = {clipId: clip.id, text: clip.text, style, words: clip.words || null, wordIndex};
      } else if (track.kind === 'voice') {
        result.voice.push({clipId: clip.id, assetId: clip.assetId, sourceTimeMs: clip.sourceInMs + local});
      }
    }
    if (result.cursor) {
      const {x, y, scale} = result.camera;
      const projectPoint = p => ({x: x + p.x * scale, y: y + p.y * scale});
      result.cursor.client = projectPoint(result.cursor);
      result.cursor.trail = result.cursor.trail.map(projectPoint);
    }
    return result;
  }

  return Object.freeze({project, targets, durationMs, sample});
}
