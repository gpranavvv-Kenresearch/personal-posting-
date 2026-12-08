/**
 * trafficSources.ts — platform-level traffic from a GA4 "Traffic acquisition" export.
 *
 * WHY
 * ───────────────────────────────────────────────────────────────────────────
 * Landing-page exports say which REPORT got visits. They cannot say which
 * PLATFORM sent them. The Traffic acquisition report can: every posted link
 * carries utm_source=<platform>&utm_campaign=automation (src/utils/utm.ts), so
 * GA4 splits sessions by Session campaign x Session source / medium.
 *
 * Expected CSV (Reports > Acquisition > Traffic acquisition, primary dimension
 * "Session source / medium", secondary "Session campaign", export as CSV):
 *   Session campaign, Session source / medium, Active users, Sessions,
 *   Engaged sessions, ..., Key events, ...
 *
 * STORAGE — the convention platformIntelligence.ts already reads
 * (see collectors/ga4.ts):
 *   metric_scope    = 'utm_source'
 *   url             = '(property)'
 *   dimension_value = '<source>|<campaign>'   (both lower-cased)
 *
 * Rows that differ only in letter case ("Linkedin / Referral" vs
 * "linkedin / referral") are the same source and are summed, otherwise the
 * UNIQUE key would silently keep only one of them.
 *
 * Local database writes only; the file is read once, nothing is sent anywhere.
 */

import fs from 'node:fs';
import { tx, nowIso, type DB } from '../db.js';
import { parseCsv, stripPreamble } from './manualImport.js';
import { PROPERTY_SCOPE_URL } from './ga4.js';

export interface TrafficRow {
  source: string;     // e.g. "linkedin"
  medium: string;     // e.g. "referral"
  campaign: string;   // e.g. "automation", "vanshautomation"
  sessions: number;
  users: number;
  engaged: number;
  keyEvents: number;
}

export interface TrafficParse {
  rows: TrafficRow[];
  rowsParsed: number;
  matchedColumns: Record<string, string>;
  problems: string[];
}

const norm = (s: string) => (s ?? '').trim().toLowerCase();
const n = (s: string | undefined) => {
  const v = Number(String(s ?? '').trim().replace(/,/g, ''));
  return Number.isFinite(v) ? v : 0;
};

/** "Linkedin / Referral" -> {source:'linkedin', medium:'referral'}. */
export function splitSourceMedium(raw: string): { source: string; medium: string } {
  const t = (raw ?? '').trim();
  const i = t.indexOf(' / ');
  if (i < 0) return { source: norm(t), medium: '' };
  return { source: norm(t.slice(0, i)), medium: norm(t.slice(i + 3)) };
}

export function parseTrafficAcquisition(csvText: string): TrafficParse {
  const table = stripPreamble(parseCsv(csvText));
  const out: TrafficParse = { rows: [], rowsParsed: 0, matchedColumns: {}, problems: [] };
  if (!table.length) { out.problems.push('Empty file.'); return out; }

  const head = table[0]!.map(h => norm(h));
  const col = (...names: string[]) => { for (const x of names) { const i = head.indexOf(x); if (i !== -1) return i; } return -1; };
  const iCamp = col('session campaign');
  const iSrc = col('session source / medium', 'session source/medium');
  const iSess = col('sessions');
  const iUsers = col('active users');
  const iEng = col('engaged sessions');
  const iKey = col('key events');
  if (iSrc === -1 || iSess === -1) {
    out.problems.push(`Need "Session source / medium" and "Sessions" columns; found ${JSON.stringify(table[0])}.`);
    return out;
  }
  out.matchedColumns = {
    source: table[0]![iSrc]!, sessions: table[0]![iSess]!,
    ...(iCamp !== -1 ? { campaign: table[0]![iCamp]! } : {}),
    ...(iKey !== -1 ? { keyEvents: table[0]![iKey]! } : {}),
  };

  const merged = new Map<string, TrafficRow>();
  for (const r of table.slice(1)) {
    out.rowsParsed++;
    const { source, medium } = splitSourceMedium(r[iSrc] ?? '');
    if (!source) continue;
    const campaign = iCamp === -1 ? '' : norm(r[iCamp] ?? '');
    const key = `${source}|${campaign}`;
    const row = merged.get(key) ?? { source, medium, campaign, sessions: 0, users: 0, engaged: 0, keyEvents: 0 };
    row.sessions += n(r[iSess]);
    row.users += iUsers === -1 ? 0 : n(r[iUsers]);
    row.engaged += iEng === -1 ? 0 : n(r[iEng]);
    row.keyEvents += iKey === -1 ? 0 : n(r[iKey]);
    merged.set(key, row);
  }
  out.rows = [...merged.values()];
  return out;
}

const SQL = `
  INSERT INTO url_performance
    (url, source, metric_date, metric_scope, dimension_value,
     sessions, users, engaged_sessions, conversions, collected_at)
  VALUES (?, 'ga4-manual', ?, 'utm_source', ?, ?, ?, ?, ?, ?)
  ON CONFLICT(url, source, metric_date, metric_scope, dimension_value) DO UPDATE SET
    sessions = excluded.sessions, users = excluded.users,
    engaged_sessions = excluded.engaged_sessions, conversions = excluded.conversions,
    collected_at = excluded.collected_at`;

export function writeTrafficRows(db: DB, rows: TrafficRow[], metricDate: string, at = nowIso()): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(metricDate)) throw new Error(`metricDate must be YYYY-MM-DD, got ${JSON.stringify(metricDate)}.`);
  return tx(db, () => {
    const st = db.prepare(SQL);
    for (const r of rows) st.run(PROPERTY_SCOPE_URL, metricDate, `${r.source}|${r.campaign}`, r.sessions, r.users, r.engaged, r.keyEvents, at);
    return rows.length;
  });
}

export function importTrafficFile(db: DB, file: string, metricDate: string) {
  const parsed = parseTrafficAcquisition(fs.readFileSync(file, 'utf8'));
  const written = writeTrafficRows(db, parsed.rows, metricDate);
  return { ...parsed, written };
}
