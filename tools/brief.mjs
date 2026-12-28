#!/usr/bin/env node
/** Local authoring only. No provider, browser, host resolver or application actions. */
import {createReadStream} from 'node:fs';
import {mkdir, open, rmdir, unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {DirectorError} from '@dom-director/core';
import {canonical, parseJSON} from '@dom-director/core/data';
import {briefContext, compileBrief} from '../packages/studio/src/brief.js';
import {duration, exportSubtitles} from '../packages/studio/src/index.js';
import {saveProjectBundle} from '../packages/studio/src/media.js';

const usage = `node tools/brief.mjs context HOST
node tools/brief.mjs check HOST [REPLY]
node tools/brief.mjs build HOST NEW_DIRECTORY [REPLY]
HOST is JSON with goal and catalog. Omit REPLY or use - for stdin.
Only one input may use stdin. Each input is limited to 32 KiB of UTF-8.`;

function fail(code, message, path = '') {
  throw new DirectorError(code, message, 'validation', path);
}

async function input(source, path) {
  const chunks = [];
  let bytes = 0;
  try {
    for await (const chunk of source === '-' ? process.stdin : createReadStream(source)) {
      bytes += chunk.length;
      if (bytes > 32768) fail('BRIEF_LIMIT', 'Keep each input within 32 KiB of UTF-8.', path);
      chunks.push(chunk);
    }
  } catch (error) {
    if (error instanceof DirectorError) throw error;
    fail('CLI_READ', 'Could not read the input. Check the file and permissions.', path);
  }
  try {
    return new TextDecoder('utf-8', {fatal: true}).decode(Buffer.concat(chunks));
  } catch {
    fail('INPUT_INVALID', 'Expected valid UTF-8.', path);
  }
}

async function readHost(source) {
  const text = await input(source, '/host');
  let host;
  try {
    host = parseJSON(text);
  } catch {
    fail('INPUT_INVALID', 'Use host JSON without duplicate or reserved keys.', '/host');
  }
  if (!host || typeof host !== 'object' || !Object.hasOwn(host, 'goal') ||
      !Object.hasOwn(host, 'catalog') || Object.keys(host).length !== 2) {
    fail('CLI_HOST', 'Supply exactly goal and catalog in the host file.', '/host');
  }
  const context = briefContext(host.goal, host.catalog);
  return {context, catalog: host.catalog};
}

async function build(directory, {project, tour}) {
  // Finish serialization before claiming the directory. An exclusive mkdir
  // rejects existing files, empty directories, symlinks and concurrent builds.
  const files = {
    'project.director': await saveProjectBundle(project, {bytes: () => null}),
    'tour.json': canonical(tour) + '\n',
    'captions.vtt': exportSubtitles(project).text,
  };
  try {
    await mkdir(directory, {mode: 0o700});
  } catch (error) {
    if (error.code === 'EEXIST') fail('CLI_EXISTS', 'Choose an unused output directory.', '/output');
    fail('CLI_WRITE', 'Choose a new directory inside an existing writable parent.', '/output');
  }
  const created = [];
  try {
    for (const [name, contents] of Object.entries(files)) {
      const path = join(directory, name);
      const handle = await open(path, 'wx', 0o600);
      created.push(path);
      try { await handle.writeFile(contents); } finally { await handle.close(); }
    }
  } catch {
    // Remove only files we actually created, never unrelated directory contents.
    await Promise.allSettled(created.map(path => unlink(path)));
    try { await rmdir(directory); } catch {
      fail('CLI_CLEANUP', 'Write failed. Check the output directory for remaining files.', '/output');
    }
    fail('CLI_WRITE', 'Could not write the output files.', '/output');
  }
  return Object.keys(files);
}

async function run([command, hostFile, ...args]) {
  if (command === '--help' && hostFile === undefined) return usage;
  const valid = command === 'context' ? args.length === 0
    : command === 'check' ? args.length <= 1
    : command === 'build' && args.length >= 1 && args.length <= 2 && args[0] && args[0] !== '-';
  const replyFile = args[command === 'build' ? 1 : 0] ?? '-';
  if (!valid || !hostFile || (command !== 'context' && hostFile === '-' && replyFile === '-')) {
    fail('CLI_USAGE', usage);
  }
  const {context, catalog} = await readHost(hostFile);
  if (command === 'context') return context;
  // Pass the raw transport to the compiler so duplicate keys are still detectable.
  const result = compileBrief(await input(replyFile, ''), catalog);
  if (!result.ok) {
    const {code, message, path} = result.diagnostics[0];
    fail(code, message, path);
  }
  const {project} = result.value;
  const summary = {ok: true, scenes: project.scenes.length, durationMs: duration(project)};
  if (command === 'build') summary.files = await build(args[0], result.value);
  return JSON.stringify(summary);
}

try {
  console.log(await run(process.argv.slice(2)));
} catch (error) {
  const {code, path, message} = error.diagnostic ??
    {code: 'CLI_FAILURE', path: '', message: 'Could not compile or serialize the draft.'};
  console.error(JSON.stringify({ok: false, code, path, message}));
  process.exitCode = code === 'CLI_USAGE' ? 2 : 1;
}
