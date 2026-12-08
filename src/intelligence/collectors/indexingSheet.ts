/**
 * indexingSheet.ts — bring in indexation results from the "Indexing checking"
 * Google Sheet (a separate checker that already tests URLs against Google).
 *
 * Two kinds of tab are understood:
 *   - "Previous checked":  Source Tab | URL | Status | Checked At | First Result Title
 *       (off-page posts: Medium, HackMD, LinkedIn, ...)
 *   - "Indexing_N":        URL | Status | Checked At | First Result Title | <date> | <date> ...
 *       (kenresearch.com report pages; the right-most filled date column is the
 *        latest result, so that is the one used)
 *
 * Status mapping (evidence, never proof — same rule as indexation.ts):
 *   "Indexed"      -> indexed      confidence 0.85
 *   "Not Indexed"  -> not_indexed  confidence 0.60  (never 1.0)
 *   "ERROR..." / blank / anything else -> skipped (not written; unknown stays unknown)
 *
 * LinkedIn: the sheet checks the canonical /posts/ URL, while published_posts
 * keeps the /feed/update/ URL. Both carry the same activity id, so the result is
 * stored against the published (feed) URL — otherwise platform stats would
 * never find it.
 *
 * Local database writes only. The sheet is read with a read-only scope.
 */

import { nowIso, startRun, finishRun, type DB } from '../db.js';
import { normaliseUrl, type IndexationStatus } from '../indexation.js';
import { platformByName } from '../platforms.js';

export interface SheetIndexRow {
  url: string;
  status: string;
  checkedAt: string;   // as written in the sheet, e.g. "2026-11-12 21:34:56"
  sourceTab: string;
}

export interface IndexImportResult {
  considered: number;
  written: number;
  skipped: number;
  indexed: number;
  notIndexed: number;
  relinkedLinkedIn: number;
  byReason: Record<string, number>;
}

const ACTIVITY_RE = /activity[-:](\d{15,22})/i;

export function activityId(url: string): string | null {
  const m = ACTIVITY_RE.exec(url ?? '');
  return m ? m[1]! : null;
}

export function mapSheetStatus(raw: string): { status: IndexationStatus; confidence: number } | null {
  const s = (raw ?? '').trim().toLowerCase();
  if (s === 'indexed') return { status: 'indexed', confidence: 0.85 };
  if (s === 'not indexed') return { status: 'not_indexed', confidence: 0.6 };
  return null; // error / blank / unknown wording: never guessed into a verdict
}

/** "2026-11-12 21:34:56" -> ISO. Anything unparseable falls back to `fallback`. */
export function sheetTimeToIso(raw: string, fallback: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/.exec((raw ?? '').trim());
  if (m) return `${m[1]}T${m[2]}.000Z`;
  const d = /^(\d{4}-\d{2}-\d{2})$/.exec((raw ?? '').trim());
  return d ? `${d[1]}T00:00:00.000Z` : fallback;
}

/** Turn the raw values of one tab into rows, picking the latest result per URL. */
export function parseIndexingTab(tab: string, values: string[][]): SheetIndexRow[] {
  if (!values.length) return [];
  const header = values[0]!.map(h => (h ?? '').trim().toLowerCase());
  const urlCol = header.indexOf('url');
  const statusCol = header.indexOf('status');
  const timeCol = header.indexOf('checked at');
  if (urlCol === -1 || statusCol === -1) return [];

  // Daily history columns are headed by an ISO date; keep them in order.
  const dateCols = header
    .map((h, i) => (/^\d{4}-\d{2}-\d{2}$/.test(h) ? i : -1))
    .filter(i => i !== -1);

  const out: SheetIndexRow[] = [];
  for (const r of values.slice(1)) {
    const url = (r[urlCol] ?? '').trim();
    if (!/^https?:\/\//i.test(url)) continue;
    let status = (r[statusCol] ?? '').trim();
    let checkedAt = timeCol !== -1 ? (r[timeCol] ?? '').trim() : '';
    for (let k = dateCols.length - 1; k >= 0; k--) {
      const v = (r[dateCols[k]!] ?? '').trim();
      if (v) { status = v; checkedAt = header[dateCols[k]!]!; break; }
    }
    out.push({ url, status, checkedAt, sourceTab: tab });
  }
  return out;
}

export function importIndexingRows(db: DB, rows: SheetIndexRow[], now: string = nowIso()): IndexImportResult {
  const res: IndexImportResult = {
    considered: rows.length, written: 0, skipped: 0, indexed: 0, notIndexed: 0,
    relinkedLinkedIn: 0, byReason: {},
  };
  const skip = (why: string) => { res.skipped++; res.byReason[why] = (res.byReason[why] ?? 0) + 1; };

  // activity id -> published_url for LinkedIn posts we know about.
  const byActivity = new Map<string, { url: string; platform: string }>();
  for (const p of db.prepare(
    `SELECT published_url, platform FROM published_posts
      WHERE published_url LIKE '%linkedin.com%' AND published_url IS NOT NULL`,
  ).all() as any[]) {
    const id = activityId(String(p.published_url));
    if (id) byActivity.set(id, { url: String(p.published_url), platform: String(p.platform ?? 'linkedin') });
  }

  const insert = db.prepare(
    `INSERT INTO indexation_checks (url, platform, checked_at, status, evidence, provider, confidence, raw_hit_count)
     SELECT ?, ?, ?, ?, ?, 'sheet-checker', ?, NULL
     WHERE NOT EXISTS (SELECT 1 FROM indexation_checks WHERE url = ? AND checked_at = ? AND provider = 'sheet-checker')`,
  );

  const platformOf = (u: string): string | null => {
    try {
      const host = new URL(u).hostname.replace(/^www\./, '');
      if (host.endsWith('kenresearch.com')) return 'kenresearch';
      return platformByName(host.split('.').slice(-2, -1)[0] ?? '')?.key ?? null;
    } catch { return null; }
  };

  db.exec('BEGIN');
  try {
    for (const r of rows) {
      const m = mapSheetStatus(r.status);
      if (!m) { skip('no usable status (error/blank)'); continue; }

      let target = r.url;
      let platform = platformOf(r.url);
      if (/linkedin\.com/i.test(r.url)) {
        const id = activityId(r.url);
        const hit = id ? byActivity.get(id) : undefined;
        if (hit) { target = hit.url; platform = hit.platform; res.relinkedLinkedIn++; }
        else platform = 'linkedin';
      }

      const key = normaliseUrl(target);
      if (!key) { skip('empty url'); continue; }
      const at = sheetTimeToIso(r.checkedAt, now);
      const evidence = `Indexing checking sheet (${r.sourceTab}): "${r.status.trim()}" on ${r.checkedAt || 'unknown date'}`;
      const info = insert.run(key, platform, at, m.status, evidence, m.confidence, key, at) as any;
      if (Number(info.changes) > 0) {
        res.written++;
        if (m.status === 'indexed') res.indexed++; else res.notIndexed++;
      } else skip('already imported');
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return res;
}


/** Bookkeeping wrapper so the run shows up in collection_runs like other imports. */
export function importIndexingWithRun(db: DB, rows: SheetIndexRow[]): IndexImportResult {
  const run = startRun(db, 'indexing-sheet-import');
  try {
    const r = importIndexingRows(db, rows);
    finishRun(db, run, 'ok', r.written);
    return r;
  } catch (e: any) {
    finishRun(db, run, 'failed', 0, e?.message ?? String(e));
    throw e;
  }
}
