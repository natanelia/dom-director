/**
 * Local illustration in metres. X points east, Y up, Z south. The origin is
 * near 1.2845 N, 103.855 E. Coordinates are composed for a game, never navigation.
 */
export const LANDMARKS = Object.freeze({
  sands: {name: 'Marina Bay Sands', point: [634, 111, 126]},
  museum: {name: 'ArtScience Museum', point: [476, 28, -208]},
  helix: {name: 'Helix Bridge', point: [573, 15, -339]},
  flyer: {name: 'Singapore Flyer', point: [895, 83, -521]},
  gardens: {name: 'Gardens by the Bay', point: [1020, 40, 265]},
  merlion: {name: 'Merlion Park', point: [-65, 9, -254]},
  esplanade: {name: 'Esplanade', point: [90, 33, -570]},
  city: {name: 'Downtown Core', point: [-351, 135, 162]},
});

// Clockwise outline around the playable basin. The race stays inside the
// promenade even where the illustrated water continues under a bridge.
export const BASIN = Object.freeze([
  [-205,-352], [-163,-442], [-63,-477], [86,-485], [174,-457], [346,-461],
  [460,-425], [522,-405], [550,-356], [515,-279], [435,-259], [422,-204],
  [439,-147], [396,-76], [363,17], [325,119], [271,224], [207,326],
  [143,380], [31,397], [-89,386], [-165,340], [-208,275], [-233,167],
  [-227,39], [-215,-80], [-148,-166], [-77,-210], [-63,-259], [-136,-302],
]);
export const COURSE = Object.freeze([
  [0,251], [157,205], [264,52], [324,-110], [271,-289],
  [100,-353], [25,-207], [-74,-56], [-118,135],
]);
