import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {compile, preview} from '@dom-director/core';
import {canonical} from '@dom-director/core/data';
import {schemaErrors} from '../packages/core/src/schema.js';
import {briefContext, compileBrief} from '../packages/studio/src/brief.js';
import {duration, parseSubtitles, sceneTimeline} from '../packages/studio/src/index.js';
import {readProjectBundle} from '../packages/studio/src/media.js';

const path = name => fileURLToPath(new URL('../' + name, import.meta.url));
const read = file => readFileSync(file, 'utf8');
const example = name => path('examples/brief/' + name + '.json');
const host = example('orbit.host'), reply = example('orbit.brief');
const schema = JSON.parse(read(path('schemas/brief.schema.json')));
const {stories} = JSON.parse(read(path('docs/evidence/brief-tokens.json')));

function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), 'director-brief-'));
  t.after(() => rmSync(dir, {force: true, recursive: true}));
  return dir;
}

function invoke(args, input, {status = 0, flags = []} = {}) {
  const result = spawnSync(process.execPath, [...flags, path('tools/brief.mjs'), ...args],
    {input, encoding: 'utf8', cwd: tmpdir(), timeout: 10000});
  assert.ifError(result.error);
  assert.equal(result.status, status, result.stderr || result.stdout);
  assert.equal(status ? result.stdout : result.stderr, '');
  const raw = status ? result.stderr : result.stdout;
  const json = JSON.parse(raw);
  assert.equal(raw, JSON.stringify(json) + '\n');
  return json;
}

function failure(args, input, code, pointer, flags) {
  const result = invoke(args, input, {status: code === 'CLI_USAGE' ? 2 : 1, flags});
  assert.deepEqual(result, {ok: false, code, path: pointer, message: result.message});
  assert.ok(result.message && result.message.length <= 350);
  assert.doesNotMatch(result.message, /private-draft|do-not-copy/);
}

test('the CLI accepts files or one stdin stream and prints a compact context or summary', () => {
  const {goal, catalog} = JSON.parse(read(host));
  const context = invoke(['context', '-'], read(host));
  assert.equal(JSON.stringify(context), briefContext(goal, catalog));
  assert.deepEqual(invoke(['context', host]), context);
  const summary = invoke(['check', host], read(reply));
  assert.deepEqual(summary, {ok: true, scenes: 3, durationMs: 16300});
  assert.deepEqual(invoke(['check', '-', reply], read(host)), summary);
  assert.deepEqual(invoke(['check', host, '-'], read(reply)), summary);
  for (const args of [[], ['check', '-'], ['context', host, reply], ['build', host], ['build', host, '-']]) {
    failure(args, '', 'CLI_USAGE', '');
  }
});

test('all public examples round-trip as a Studio bundle, a canonical Watch Tour and timed VTT', async t => {
  const root = temporary(t);
  const budgets = {orbit: [3, 1650], energy: [6, 2200], earth: [8, 2850], sky: [6, 2400], run: [6, 2400]};
  assert.deepEqual(stories.map(s => s.example), Object.keys(budgets));
  for (const story of stories) {
    const name = story.example, hostFile = example(name + '.host'), replyFile = example(name + '.brief');
    const {goal, catalog} = JSON.parse(read(hostFile)), source = read(replyFile), brief = JSON.parse(source);
    const [scenes, exchangeLimit] = budgets[name];
    assert.equal(brief.scenes.length, scenes);
    assert.equal(story.scenes, scenes);
    assert.deepEqual(schemaErrors(brief, schema, {}), []);
    const context = JSON.stringify(invoke(['context', hostFile]));
    assert.equal(context, briefContext(goal, catalog));
    const output = join(root, name);
    const summary = invoke(['build', hostFile, output, replyFile]);
    const bundle = await readProjectBundle(read(join(output, 'project.director')));
    const project = bundle.project;
    const tourText = read(join(output, 'tour.json')), tour = compile(tourText).plan.script;
    assert.equal(tourText, canonical(tour) + '\n');
    assert.deepEqual({project, tour}, compileBrief(source, catalog).value);
    assert.deepEqual(bundle.media, []);
    assert.deepEqual(tour.modes, ['watch']);
    assert.deepEqual(preview(tour).preview.requestedEffects, []);
    assert.deepEqual(summary, {ok: true, scenes, durationMs: duration(project),
      files: ['project.director', 'tour.json', 'captions.vtt']});
    assert.deepEqual(readdirSync(output).sort(), summary.files.toSorted());
    const offsets = new Map(sceneTimeline(project).map(s => [s.id, s.startMs]));
    const subtitles = parseSubtitles(read(join(output, 'captions.vtt')));
    assert.deepEqual(subtitles, tour.scenes.flatMap(scene => scene.narration.cues.map(cue => ({
      startMs: offsets.get(scene.id) + cue.startMs, endMs: offsets.get(scene.id) + cue.endMs, text: cue.text,
    }))));

    // Pin exact measured inputs without a tokenizer or downloaded vocabulary in CI.
    const texts = {context, reply: JSON.stringify(brief), tour: canonical(tour), project: JSON.stringify(project)};
    for (const [field, text] of Object.entries(texts)) {
      assert.equal(Buffer.byteLength(text), story[field].bytes, name + ' ' + field);
      assert.equal(createHash('sha256').update(text).digest('hex'), story[field].sha256, name + ' ' + field);
    }
    assert.equal(story.exchange.bytes, story.context.bytes + story.reply.bytes);
    assert.ok(story.exchange.bytes <= exchangeLimit);
    assert.equal(story.exchange.tokens, story.context.tokens + story.reply.tokens);
    for (const field of ['tour', 'project']) {
      assert.equal(story.fewerTokensThan[field], story[field].tokens - story.exchange.tokens);
      assert.ok(story.fewerTokensThan[field] > 0);
    }
    assert.equal(story.fewerTokensThan.both, story.tour.tokens + story.project.tokens - story.exchange.tokens);
  }
});

test('unsafe, malformed, oversized and ambiguous inputs fail without creating output', t => {
  const dir = temporary(t), out = join(dir, 'draft'), source = read(reply);
  const build = ['build', host, out];
  failure(build, source.replace('orbit.metrics', 'private-draft'), 'BRIEF_TARGET', '/scenes/0/target');
  failure(build, source.replace('"id":', '"action":"do-not-copy","id":'), 'BRIEF_INVALID', '/scenes/0/action');
  failure(build, source.replace('"version":', '"version":1,"\\u0076ersion":'), 'INPUT_INVALID', '');
  failure(build, Buffer.from([0xff, 0xfe]), 'INPUT_INVALID', '');
  failure(build, source.padEnd(32769), 'BRIEF_LIMIT', '');
  failure(build, source.replace('West', '🌐').padEnd(32768), 'BRIEF_LIMIT', '');
  failure(['context', '-'], read(host).padEnd(32769), 'BRIEF_LIMIT', '/host');
  failure(['context', '-'], read(host).replace('"goal":', '"goal":"x","goal":'), 'INPUT_INVALID', '/host');
  failure(['context', '-'], '{"goal":"a","catalog":[],"extra":false}', 'CLI_HOST', '/host');
  failure(['context', '-'], read(host).replace('"id":', '"value":"do-not-copy","id":'),
    'BRIEF_INVALID', '/catalog/0/value');
  failure(['check', host, join(dir, 'absent')], '', 'CLI_READ', '');
  const large = join(dir, 'large.json');
  writeFileSync(large, source.padEnd(100000));
  failure([...build, large], '', 'BRIEF_LIMIT', '');
  assert.equal(existsSync(out), false);
  assert.equal(invoke(['check', host], source.padEnd(32768)).ok, true);
});

test('output is exclusive and fixed even when titles contain path separators', t => {
  const dir = temporary(t), out = join(dir, 'fresh');
  const source = read(reply).replace('Find the last unchecked stop on West Loop', '../outside');
  const args = ['build', host, out];
  invoke(args, source);
  assert.deepEqual(readdirSync(dir), ['fresh']);
  const before = readdirSync(out).map(name => [name, read(join(out, name))]);
  failure(args, read(reply), 'CLI_EXISTS', '/output');
  assert.deepEqual(readdirSync(out).map(name => [name, read(join(out, name))]), before);
  const empty = join(dir, 'empty'), link = join(dir, 'link');
  mkdirSync(empty);
  symlinkSync(empty, link, 'dir');
  for (const destination of [empty, link, join(out, 'tour.json')]) {
    failure(['build', host, destination], source, 'CLI_EXISTS', '/output');
  }
  assert.deepEqual(readdirSync(empty), []);
  failure(['build', host, join(dir, 'missing', 'draft')], source, 'CLI_WRITE', '/output');
});

test('an I/O failure partway through a build removes the partial file and earlier files', t => {
  const dir = temporary(t), out = join(dir, 'draft');
  // Load a test-only filesystem fault in the child after the first file succeeds.
  const fault = `
    import fs from 'node:fs/promises';
    import {syncBuiltinESMExports} from 'node:module';
    const open = fs.open;
    fs.open = async (...args) => {
      const handle = await open(...args);
      if (args[0].endsWith('tour.json')) handle.writeFile = async () => {
        await handle.write('partial');
        throw new Error('simulated write failure');
      };
      return handle;
    };
    syncBuiltinESMExports();
  `;
  failure(['build', host, out], read(reply), 'CLI_WRITE', '/output',
    ['--import', 'data:text/javascript,' + encodeURIComponent(fault)]);
  assert.deepEqual(readdirSync(dir), []);
});
