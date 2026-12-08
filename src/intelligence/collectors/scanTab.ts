/**
 * scanTab.ts — read posts from a tab whose header no longer matches its rows.
 *
 * The "Previous blog post" tab is a pile of rows copied over from "New Logic"
 * at different times. Its row 1 is an old header ("lastPosted linkedin Pulse",
 * "Medium Post URL", ...) and has no report-URL column, while the rows below it
 * (from about row 3,100 down) use the New Logic layout:
 *
 *     A  report URL (kenresearch.com)        C  title
 *     ...  <date> | <platform name> | <post URL>   repeated per platform
 *
 * Header-driven ingest (urlMapping.ts) cannot read that, so this module reads
 * each ROW on its own terms:
 *   - column A must hold a kenresearch.com report URL, otherwise the row is skipped;
 *   - every other http(s) URL in the row is a candidate post; its platform comes
 *     from the URL's own host (never guessed), and its date from the nearest
 *     YYYY-MM-DD cell to its left;
 *   - image hosts, placeholder/login pages and kenresearch.com links are ignored;
 *   - a post with no date is skipped rather than given an invented one.
 *
 * Local database writes only; the sheet is read with a read-only client.
 */

import type { DB } from '../db.js';
import {
  classifyMapping, extractReportUrl, isStatusText, normalizeUrl, rawUrlsIn, utmSourceOf,
  upsertMapping, upsertPublishedPost, MIN_CONFIDENCE, type PostRecord,
} from '../urlMapping.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}/;

/** Platform key (matches published_posts.platform elsewhere) from a post URL, or null. */
export function platformOfUrl(url: string): string | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const path = u.pathname.toLowerCase();

  if (/(^|\.)kenresearch\.com$/.test(host)) return null;
  if (/googleusercontent\.com$|gstatic\.com$|drive\.google\.com$|docs\.google\.com$/.test(host)) return null;
  if (/\/(login|signin|sign-in|logout)\/?$/.test(path)) return null;
  if (path === '/' || path === '') return null;

  if (host === 'medium.com' || host.endsWith('.medium.com')) return 'medium';
  if (host === 'hackmd.io') return 'hackmd';
  if (host === 'calisthenics.mn.co') return 'calisthenics';
  if (host === 'linkmate.mn.co') return 'linkmate';
  if (host === 'sites.google.com') return 'googlesites';
  if (host.endsWith('.blogspot.com')) return 'blogger';
  if (host.endsWith('.wordpress.com')) return 'wordpress';
  if (host === 'dev.to') return 'devto';
  if (host === 'note.com') return 'note';
  if (host.endsWith('.mataroa.blog')) return 'mataroa';
  if (host === 'velog.io') return 'velog';
  if (host.includes('notion.')) return 'notion';
  if (host.endsWith('superhuman.com')) return 'coda';
  if (host === 'telegra.ph') return 'telegraph';
  // Present in the sheet (Oct 2026: 337 / 302 / 267 rows) but were silently dropped before.
  if (host === 'archive.org' || host.endsWith('.archive.org')) return 'archiveorg';
  if (host === 'mediafire.com' || host.endsWith('.mediafire.com')) return 'mediafire';
  if (host === 'pdfhost.io') return 'pdfhost';
  if (host.endsWith('tistory.com')) return 'tistory';
  if (host === 'paragraph.com' || host === 'paragraph.xyz') return 'paragraph';
  if (host === 'linkedin.com') return path.startsWith('/pulse/') ? 'linkedin-pulse' : 'linkedin';
  // "Previous Socila media" rows from Oct 2026 use a different column layout and also hold
  // lnkd.in short links, X and Facebook post URLs (found by URL, not by header).
  if (host === 'lnkd.in') return 'linkedin';
  if (host === 'facebook.com' || host === 'm.facebook.com') return 'facebook';
  if (host === 'x.com' || host === 'twitter.com') return 'x';
  return null;
}

export interface ScanPlan {
  posts: PostRecord[];
  maps: Array<{ report: string; published: string; platform: string; cls: ReturnType<typeof classifyMapping> }>;
  skipped: boolean;
  reason?: string;
  undated: number;
}

function toIso(date: string): string {
  const d = DATE_RE.exec(date.trim())?.[0];
  return d ? `${d}T00:00:00.000Z` : '';
}

export function planScanRow(row: string[], sheetRow: number, sheetTab: string): ScanPlan {
  const empty = (reason: string): ScanPlan => ({ posts: [], maps: [], skipped: true, reason, undated: 0 });
  const report = extractReportUrl(row[0]);
  if (!report || !/(^|\.)kenresearch\.com$/i.test(new URL(report).hostname)) return empty('column A is not a kenresearch.com URL');

  const title = (row[2] ?? row[1] ?? '').toString().trim().slice(0, 300) || null;
  const posts: PostRecord[] = [];
  const maps: ScanPlan['maps'] = [];
  const seen = new Set<string>();
  let undated = 0;

  for (let j = 3; j < row.length; j++) {
    const cell = row[j] ?? '';
    if (!cell || isStatusText(cell)) continue;
    for (const raw of rawUrlsIn(cell)) {
      const published = normalizeUrl(raw);
      if (!published) continue;
      const platform = platformOfUrl(published);
      if (!platform) continue;
      const key = `${platform}\u0000${published}`;
      if (seen.has(key)) continue;
      seen.add(key);

      // Nearest date cell to the left (the layout is date, platform, url).
      let dateCell = '';
      for (let k = j - 1; k >= Math.max(0, j - 3); k--) {
        if (DATE_RE.test((row[k] ?? '').toString().trim())) { dateCell = row[k]!.toString(); break; }
      }
      const postedAt = toIso(dateCell);
      if (!postedAt) { undated++; continue; }

      const cls = classifyMapping(report, raw, { fromSheetColumn: true, platform });
      if (cls.confidence < MIN_CONFIDENCE) continue;

      posts.push({
        reportUrl: report, platform, publishedUrl: published, account: null, postedAt,
        sheetTab, sheetRow, title, utmSource: utmSourceOf(raw) ?? platform,
      });
      maps.push({ report, published, platform, cls });
    }
  }
  return { posts, maps, skipped: posts.length === 0, reason: posts.length ? undefined : 'no dated post urls', undated };
}

export interface ScanResult { rowsRead: number; postsUpserted: number; skippedRows: number; undatedPosts: number; byPlatform: Record<string, number> }

export function ingestScanRows(db: DB, rows: string[][], sheetTab: string): ScanResult {
  const res: ScanResult = { rowsRead: Math.max(0, rows.length - 1), postsUpserted: 0, skippedRows: 0, undatedPosts: 0, byPlatform: {} };
  for (let i = 1; i < rows.length; i++) {
    const plan = planScanRow(rows[i] ?? [], i + 1, sheetTab);
    res.undatedPosts += plan.undated;
    if (plan.skipped) { res.skippedRows++; continue; }
    db.exec('BEGIN');
    try {
      for (const p of plan.posts) { upsertPublishedPost(db, p); res.postsUpserted++; res.byPlatform[p.platform] = (res.byPlatform[p.platform] ?? 0) + 1; }
      for (const m of plan.maps) upsertMapping(db, m.report, m.published, m.platform, m.cls);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      res.skippedRows++;
    }
  }
  return res;
}
