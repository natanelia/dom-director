import assert from 'node:assert/strict';
import {compile} from '@dom-director/core';
import {createEvaluator, validateProject} from '@dom-director/studio';
import {briefContext, compileBrief} from '@dom-director/studio/brief';

const catalog = [{id: 'app.summary', label: 'Report summary'}];
const request = JSON.parse(briefContext('Explain the report', catalog));
const result = compileBrief(JSON.stringify(request.example), catalog);
assert.equal(result.ok, true);
const {project, tour} = result.value;
assert.equal(validateProject(project).ok, true);
assert.deepEqual(createEvaluator(project).targets, ['app.summary']);
assert.equal(compile(tour).ok, true);
assert.deepEqual(tour.modes, ['watch']);
assert.equal(compileBrief('{"version":1,"version":1}', catalog).ok, false);
console.log('Installed brief compiler produced a Studio project and a Watch Tour');
