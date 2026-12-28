import type {Diagnostic, Tour} from '@dom-director/core';
import type {Project} from '@dom-director/studio';
import {briefContext, compileBrief, type Brief, type BriefDraft, type BriefScene, type BriefTarget} from '@dom-director/studio/brief';

const catalog: readonly BriefTarget[] = [{id: 'app.report', label: 'Report'}];
const prompt: string = briefContext('Explain the report', catalog);
const scene: BriefScene = {id: 'read', target: 'app.report', line: 'Read the report.', click: true};
const brief: Brief = {version: 1, title: 'Read a report', scenes: [scene]};
const result = compileBrief(brief, catalog);
if (result.ok) {
  const draft: BriefDraft = result.value;
  const project: Project = draft.project;
  const tour: Tour = draft.tour;
  // @ts-expect-error Project snapshots are deeply readonly.
  project.scenes[0].title = 'Renamed';
  // @ts-expect-error The Watch Tour cannot be mutated in place.
  tour.scenes[0].durationMs = 4000;
} else {
  const problem: Diagnostic = result.diagnostics[0];
  void problem;
}
void compileBrief(JSON.stringify(brief), catalog);
void prompt;
// @ts-expect-error The catalog must supply a public label.
briefContext('Review totals', [{id: 'app.report'}]);
// @ts-expect-error Click is a visual boolean.
const invalid: BriefScene = {...scene, click: 'submit'};
// @ts-expect-error Unsupported versions have no typed authoring contract.
const future: Brief = {...brief, version: 2};
