import {freezeData} from '@dom-director/core/data';
import {STUDIO_VERSION, CAPTION_THEME, CURSOR_THEME, requireProject} from './project.js';

const DURATION = 7000;
// Vary the emphasis by control size. The pullback lands on the second
// phrase in both the editable project and the public Watch tour.
const zoom = {orbit:1.42, zoom:1.58, museum:1.46, labels:1.54, night:1.45, home:1.5,
  throttle:1.52, steer:1.44, boost:1.56, view:1.5, assist:1.52, finish:1.4};

// The split follows the second spoken phrase in each prepared English take.
// Keep titles, action prompts, the transport and the editable cut in sync.
function story(kind, steps) {
  return steps.map(([control, title, instruction, first, split, second]) => {
    const id = 'bay.' + kind + '.' + control;
    return {
      id, target: id, control, title, instruction, durationMs: DURATION,
      camera: {startMs:550, focusMs:1450, releaseMs:Math.round(split * .65), zoom:zoom[control]},
      text: first + ' ' + second,
      captions: [
        {startMs: 0, endMs: split, text: first},
        {startMs: split, endMs: DURATION, text: second},
      ],
    };
  });
}

export const BAY_STORIES = freezeData({
  sky: story('sky', [
    ['orbit', 'Orbit the hotel', 'Drag the skyline or use the left and right arrows to orbit.',
      'Drag to orbit Marina Bay Sands.', 3610, 'Three towers share a single rooftop.'],
    ['zoom', 'Find the rooftop pool', 'Choose Zoom in or press + to move closer.',
      'Move closer to the SkyPark.', 3450, 'Look for the pool along the edge.'],
    ['museum', 'Fly to the museum', 'Choose ArtScience Museum from the landmark list.',
      'Select the ArtScience Museum.', 3560, 'Its white petals open towards the bay.'],
    ['labels', 'Spot the Helix Bridge', 'Turn on Labels to identify landmarks across the bay.',
      'Switch on the labels.', 2900, 'Find the Helix Bridge beside the museum.'],
    ['night', 'Light up the bay', 'Move the time slider to 20:00 or later.',
      'Slide the clock into night.', 3150, 'Watch the lights ripple across the water.'],
    ['home', 'Return to the skyline', 'Choose Home or press R to return to the opening view.',
      'Return to the skyline.', 3020, 'The whole bay is yours to explore.'],
  ]),
  run: story('run', [
    ['throttle', 'Leave the waterfront', 'Hold Throttle or W to accelerate.',
      'Push the throttle forward.', 3050, 'Your boat pulls away from the waterfront.'],
    ['steer', 'Line up a gate', 'Steer with the left and right arrows or the wheel buttons.',
      'Steer through the first gate.', 3210, 'The next one lights up ahead.'],
    ['boost', 'Use the straight', 'Hold Boost or Shift for a burst of speed.',
      'Hold boost on the straight.', 3500, 'Release it to recharge.'],
    ['view', 'Go to the bow', 'Choose Bow or press C to change camera.',
      'Switch to the bow camera.', 3290, 'Now the water is right beneath you.'],
    ['assist', 'Follow the course', 'Turn on Course guide or press G to let the boat steer.',
      'Turn on the course guide.', 3210, 'It steers while you control the speed.'],
    ['finish', 'Finish a lap', 'Hold Throttle with Course guide on, or steer through all nine gates yourself.',
      'Cross the final gate.', 2790, 'Try to beat your time on the next lap.'],
  ]),
});

const labels = {
  sky: ['Orbit the skyline', 'Zoom in', 'Landmark selector', 'Landmark labels', 'Time of day', 'Home view'],
  run: ['Throttle', 'Steering', 'Boost', 'Bow or chase camera', 'Course guide', 'Lap and gate progress'],
};

export const BAY_TARGETS = freezeData(Object.fromEntries(
  Object.entries(BAY_STORIES).map(([kind, steps]) => [kind, [
    {id: 'bay.' + kind + '.overview', label: kind === 'sky' ? 'Skyline flight' : 'Bay Run'},
    {id: 'bay.' + kind + '.world', label: 'Marina Bay 3D view'},
    ...steps.map(({target}, i) => ({id: target, label: labels[kind][i]})),
  ]]),
));

/** Media here is local sample metadata. The player decides whether to load it. */
export function createBaySample(kind = 'sky', {narrated = true} = {}) {
  if (kind !== 'sky' && kind !== 'run') throw new TypeError('Choose a sky or run sample.');
  if (typeof narrated !== 'boolean') throw new TypeError('Choose whether to include narration.');
  const steps = BAY_STORIES[kind];
  const title = kind === 'sky' ? 'Skyline flight' : 'Bay Run';
  const scenes = steps.map(({id, title, durationMs}) => ({id, title, durationMs}));
  const assets = narrated ? scenes.map(scene => ({
    id: 'audio.' + scene.id, name: title + ' · ' + scene.title + ' (synthetic voice)',
    mime: 'audio/mpeg', durationMs: scene.durationMs, source: 'sample', sample: 'voice.' + scene.id,
  })) : [];
  const common = (s, track) => ({id: track + '.' + s.id, sceneId: s.id, startMs: 0, durationMs: s.durationMs});
  const track = (id, kind, name, clips) => ({id, kind, name, clips, enabled: true, locked: false});
  const key = (id, atMs, target) => ({id, atMs, target, x: 0, y: 0, easing: 'gentle'});
  // Studio and video share a fixed 960 × 540 canvas. Pan the overview
  // toward the control's corner so the rest of its panel stays in shot.
  const [overview, world] = BAY_TARGETS[kind];
  const camera = steps.map(s => {
    const {startMs, focusMs, releaseMs, zoom} = s.camera;
    const right = ['labels','night','throttle','boost'].includes(s.control);
    const top = ['museum','view','assist','finish'].includes(s.control);
    const pan = 1 - 1 / zoom;
    const wide = (id, at) => ({...key(id + s.id, at, overview.id), zoom:1, easing:'overview'});
    const close = (id, at) => ({...wide(id, at), zoom,
      x:(right ? 1 : -1) * 440 * pan, y:(top ? -1 : 1) * 245 * pan});
    return {...common(s, 'camera'), offsetMs:0, keys:[
      wide('frame.', 0), wide('start.', startMs), close('focus.', focusMs),
      close('hold.', releaseMs), wide('reveal.', s.captions[1].startMs),
    ]};
  });
  const cursor = steps.map(s => ({
    ...common(s, 'cursor'), durationMs: 2600, offsetMs: 0,
    keys: [
      {...key('from.' + s.id, 0, world.id), curve: 0},
      {...key('to.' + s.id, s.camera.focusMs, s.target), curve: 25},
    ],
    gestures: [{id: 'click.' + s.id, atMs: s.camera.focusMs, kind: 'click'}],
  }));
  const voice = steps.map((s, i) => ({
    ...common(s, 'voice'), assetId: assets[i]?.id ?? null, script: s.text,
    sourceInMs: 0, gain: 1, fadeInMs: 0, fadeOutMs: 0,
  }));
  const captions = steps.flatMap(s => s.captions.map(({startMs, endMs, text}, i) => ({
    id: 'cc.' + s.id + '.' + i, sceneId: s.id, startMs, durationMs: endMs - startMs, text,
  })));
  return requireProject({
    studioVersion: STUDIO_VERSION, id: 'bay-' + kind + '-studio', title: 'Marina Bay · ' + title,
    canvas: {width: 960, height: 540}, scenes, assets, captionTrack: 'cc.en',
    captionTheme: {...CAPTION_THEME, background: '#101f2e', size: 22, y: kind === 'run' ? 55 : 74, width: 68, padding: 8},
    cursorTheme: {...CURSOR_THEME, color: '#ffcc79', stroke: '#102638'},
    tracks: [
      track('camera', 'camera', 'Camera', camera),
      track('cursor', 'cursor', 'Cursor', cursor),
      track('voice', 'voice', 'Voiceover', voice),
      {...track('cc.en', 'captions', 'CC · English', captions), language: 'en'},
    ],
  });
}
