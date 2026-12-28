// Import only the chosen experience. Archived fixtures stay addressable for
// existing projects and links without loading their renderers into the games.
const example = new URLSearchParams(location.search).get('example');
if (example === 'earth' || example === 'orbit') {
  document.body.classList.remove('bay-demo', 'cover');
  const sky = document.getElementById('sky-link'), run = document.getElementById('run-link');
  sky.id = 'earth-link';
  sky.href = './?example=earth#experience';
  sky.textContent = 'Earth';
  run.id = 'orbit-link';
  run.href = './?example=orbit#experience';
  run.textContent = 'Orbit';
  document.getElementById('try-action').textContent = 'Try it yourself ↘';
  document.querySelector('.studio-link').href = './studio.html?example=' + example;
  if (example === 'orbit') await import('./app.mjs');
  else await import('./earth-demo.mjs');
} else {
  const {mountBayDemo} = await import('./bay-demo.mjs');
  mountBayDemo(example === 'run' ? 'run' : 'sky');
}
