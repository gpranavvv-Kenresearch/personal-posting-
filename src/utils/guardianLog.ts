/**
 * guardianLog.ts — Per-day incident log for the nightly GPT review.
 *
 * Every live posting failure (applyFix with a rowIndex) appends one JSON line to
 * logs/guardian/<IST date>/incidents.jsonl. The Ollama explainer writes its short
 * reasons to explanations.jsonl in the same folder, and day-summary.json merges both.
 * Append-only files, so a crash or two concurrent batches never corrupt them.
 * Read-only for everything else: nothing here retries, edits code or logs in.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

/** Where all Guardian output lives. Set GUARDIAN_LOG_DIR (absolute path) to store it elsewhere; read on every call. */
export function guardianRoot(): string {
  return path.resolve(process.env.GUARDIAN_LOG_DIR?.trim() || 'logs/guardian');
}

export interface IncidentEvidence {
  screenshot?: string;   // repo-relative path
  detailsFile?: string;  // repo-relative path to the .json with url / visible text / elements
  pageUrl?: string;
  note?: string;         // e.g. "browser already closed"
}

export interface Incident {
  id: string;
  ts: string;                 // UTC ISO
  platform: string;
  account: string;
  rowIndex?: number;
  stage?: string;
  classification?: string;    // RETRYABLE / FIXABLE / NEEDS_HUMAN / FATAL
  resolution?: string | null;
  error: string;              // redacted raw message (max 400 chars)
  errorPattern: string;       // normalized (same as error-kb)
  evidence: IncidentEvidence;
}

export interface Explanation {
  key: string;                // platform|account|errorPattern
  ts: string;
  unexplained?: boolean;
  why?: string;               // reason it could not be explained
  class?: 'SESSION' | 'SCRIPT' | 'EXTERNAL';
  reason?: string;
  confidence?: 'low' | 'medium' | 'high';
  model?: string;
  ms?: number;
}

export function istDate(d = new Date()): string {
  return new Date(d.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

export function istTime(d = new Date()): string {
  return new Date(d.getTime() + 5.5 * 3600 * 1000).toISOString().slice(11, 19);
}

export function guardianDayDir(date = istDate()): string {
  return path.join(guardianRoot(), date);
}

/** Screenshots + page details for one day live inside that day's folder. */
export function evidenceDayDir(date = istDate()): string {
  return path.join(guardianDayDir(date), 'evidence');
}

/** Remove credentials / personal data before anything is written to disk or sent to a model. */
export function redact(text: string): string {
  return String(text ?? '')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '<EMAIL>')
    .replace(/(password|passwd|pwd|token|secret|api[_-]?key|cookie|authorization)(["']?\s*[:=]\s*)["']?[^\s"',;]+/gi, '$1$2<REDACTED>')
    .replace(/\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{32,}\b/g, '<TOKEN>')
    .replace(/\b\d{10,}\b/g, '<NUM>');
}

export function incidentKey(i: { platform: string; account: string; errorPattern: string }): string {
  return `${i.platform}|${i.account}|${i.errorPattern}`;
}

function appendLine(file: string, obj: object): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(obj) + '\n');
}

export function recordIncident(p: Omit<Incident, 'id' | 'ts'>): Incident {
  const ts = new Date().toISOString();
  const id = crypto.createHash('sha256').update(`${ts}|${p.platform}|${p.account}|${p.rowIndex ?? ''}|${p.errorPattern}`).digest('hex').slice(0, 10);
  const incident: Incident = { id, ts, ...p };
  try {
    appendLine(path.join(guardianDayDir(), 'incidents.jsonl'), incident);
  } catch { /* logging must never break a batch */ }
  return incident;
}

export function readJsonl<T>(file: string): T[] {
  try {
    return fs.readFileSync(file, 'utf-8').split('\n').filter(l => l.trim()).flatMap(l => {
      try { return [JSON.parse(l) as T]; } catch { return []; }
    });
  } catch {
    return [];
  }
}

export function readIncidents(date = istDate()): Incident[] {
  return readJsonl<Incident>(path.join(guardianDayDir(date), 'incidents.jsonl'));
}

export function readExplanations(date = istDate()): Explanation[] {
  return readJsonl<Explanation>(path.join(guardianDayDir(date), 'explanations.jsonl'));
}

export function appendExplanation(e: Explanation, date = istDate()): void {
  appendLine(path.join(guardianDayDir(date), 'explanations.jsonl'), e);
}
