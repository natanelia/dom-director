import type {Result, Tour} from '@dom-director/core';
import type {Project} from './index.js';

/** Only public metadata deliberately chosen by the host. */
export interface BriefTarget {
  readonly id: string;
  readonly label: string;
}
export interface BriefScene {
  readonly id: string;
  readonly target: string;
  readonly line: string;
  readonly title?: string;
  /** Approved camera target containing the pointer's target. Defaults to target. */
  readonly frame?: string;
  /** Optional integer override from 2500 through 30000 milliseconds. */
  readonly durationMs?: number;
  /** Show a visual click after arrival. Never dispatches an event. */
  readonly click?: boolean;
}
export interface Brief {
  readonly version: 1;
  readonly title: string;
  readonly scenes: readonly BriefScene[];
}
export interface BriefDraft {
  readonly project: Project;
  readonly tour: Tour;
}
/** Copyable JSON context. Invalid goals and catalogs throw DirectorError. */
export function briefContext(goal: string, catalog: readonly BriefTarget[]): string;
/** Validate bounded JSON text or plain data and produce independent, frozen Watch and Studio drafts. */
export function compileBrief(input: unknown, catalog: readonly BriefTarget[]): Result<BriefDraft>;
