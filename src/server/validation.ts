import { HttpError } from './db';
import { MAX_SOURCES, titleFromQuestion, truncate } from './evidence.js';

export const CURRENT_YEAR = new Date().getFullYear();
export const STAGES = new Set(['discover', 'analyze', 'synthesize', 'review']);
export const PRESET_KEYS = new Set([
  'recent',
  'foundational',
  'open_access',
  'methods',
  'conflicts',
  'critical',
  'empirical',
  'broaden',
]);

export function parseYear(value: unknown, label: string): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1900 || n > CURRENT_YEAR + 1) {
    throw new HttpError(400, `Enter a ${label} year between 1900 and ${CURRENT_YEAR + 1}.`);
  }
  return n;
}

export function parseMaxSources(value: unknown, fallback = 8): number {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 3 || n > MAX_SOURCES) {
    throw new HttpError(400, `Choose a source limit between 3 and ${MAX_SOURCES}.`);
  }
  return n;
}

export function cleanTitle(value: unknown, question: string): string {
  const title = truncate(String(value || '').trim(), 140) || truncate(titleFromQuestion(question), 140);
  if (title.length < 2) throw new HttpError(400, 'Enter a project title.');
  return title;
}

export function validateQuestion(value: unknown): string {
  const question = String(value || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (question.length < 8) throw new HttpError(400, 'Enter a research question with at least 8 characters.');
  if (question.length > 500) throw new HttpError(400, 'Keep the research question under 500 characters.');
  return question;
}

export function verifyScope(yearFrom: number | null, yearTo: number | null): void {
  if (yearFrom !== null && yearTo !== null && yearFrom > yearTo) {
    throw new HttpError(400, 'The start year must not be after the end year.');
  }
}

export function agentErrorText(err: any, fallback?: string): string {
  return truncate(String(err?.message || fallback || 'Unknown error').replace(/\s+/g, ' '), 220);
}
