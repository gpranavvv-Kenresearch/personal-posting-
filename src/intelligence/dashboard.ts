/**
 * dashboard.ts — one static HTML page for a non-technical reader.
 *
 * Reuses the exact same library functions the CLI text commands call
 * (scoring.ts, platformIntelligence.ts, contentIntelligence.ts,
 * reporting.ts) — this never computes anything differently from
 * `npm run intel report`, it only renders the same facts as a page instead
 * of terminal text.
 *
 * Deliberately observe-only: there is no button here that approves or
 * applies anything. Approving an interlink proposal stays a conscious CLI
 * action (`intel approve <id>`) — that boundary is the whole point of the
 * approval gate, and a dashboard is not the place to erode it.
 */

import fs from 'node:fs';
import path from 'node:path';
import { currentVersion, nowIso, type DB } from './db.js';
import { FLAGS, enabled } from './flags.js';
import { WEIGHTS_VERSION } from './weights.js';
import { scoreReports, type ScoreResult } from './scoring.js';
import { analysePlatforms, matchPlatformsForReport, computePlatformStats, type PlatformVerdict } from './platformIntelligence.js';
import { analyseContent, type FeatureCorrelation } from './contentIntelligence.js';
import { checkCredentials, tableCounts, knownReportUrls, proposalsByStatus, type CredentialCheck } from './reporting.js';
import { scanAndImportInbox, type InboxResult } from './collectors/inbox.js';
import { describeSheetConfig, KEN_ENV } from '../config/sheetIds.js';

export interface DashboardOptions {
  db: DB;
  windowDays?: number;
  reportLimit?: number;
  inboxDir?: string;
  importedDir?: string;
  domain?: string;
  env?: NodeJS.ProcessEnv;
  /** Override for tests; defaults to now. */
  generatedAt?: string;
}

export interface DashboardData {
  generatedAt: string;
  environment: string;
  sheets: string;
  shadowMode: boolean;
  intelligenceOn: boolean;
  schemaVersion: number;
  weightsVersion: string;
  credentials: CredentialCheck[];
  inbox: InboxResult;
  platforms: PlatformVerdict[];
  scores: ScoreResult[];
  bestNextMove: { reportUrl: string; score: ScoreResult; platform: string | null } | null;
  content: FeatureCorrelation[];
  indexing: IndexingRow[];
  pendingApprovals: number;
  trackedReports: number;
  totalRowsStored: number;
  /** Evidence of what actually ran and what is still open. Optional so older callers keep working. */
  verification?: VerificationData;
}

export interface VerificationData {
  runs: { collector: string; runs: number; lastRunAt: string; lastStatus: string; lastRows: number }[];
  /** Days (YYYY-MM-DD) in the last 14 on which the daily indexation run is recorded, and the days without one. */
  cycleDaysSeen: string[];
  cycleDaysMissing: string[];
  coverageBuckets: { bucket: string; reports: number }[];
  scoredReports: number;
  interlinksByStatus: { status: string; n: number }[];
  calibrationRuns: number;
  contentPagesAnalysed: number;
  contentPagesWithOutcome: number;
  leadsRows: number;
}

export interface IndexingRow {
  group: string;
  indexed: number;
  notIndexed: number;
  /** indexed / (indexed + notIndexed); null when nothing decided. */
  rate: number | null;
}

/** Which platform (or Ken Research page type) a checked URL belongs to. */
export function indexingGroupOf(normalisedUrl: string): string {
  const u = (normalisedUrl ?? '').toLowerCase();
  const host = u.split('/')[0] ?? '';
  const rest = u.slice(host.length);
  if (host.endsWith('kenresearch.com')) return rest.startsWith('/industry-reports/') ? 'Ken Research — /industry-reports/ pages' : 'Ken Research — root-path pages';
  if (host.endsWith('blogspot.com')) return 'Blogger';
  if (host.endsWith('mataroa.blog')) return 'Mataroa';
  if (host.endsWith('wordpress.com')) return 'WordPress';
  if (host.endsWith('tistory.com')) return 'Tistory';
  if (host.includes('notion.')) return 'Notion';
  if (host.endsWith('superhuman.com')) return 'Coda';
  if (host.endsWith('archive.org')) return 'Archive.org';
  if (host.endsWith('linkedin.com')) return rest.startsWith('/pulse/') ? 'LinkedIn Pulse' : 'LinkedIn';
  const known: Record<string, string> = {
    'medium.com': 'Medium', 'hackmd.io': 'HackMD', 'velog.io': 'Velog', 'mediafire.com': 'MediaFire',
    'pdfhost.io': 'PdfHost', '4shared.com': '4shared', 'note.com': 'Note', 'x.com': 'X', 'twitter.com': 'X',
    'facebook.com': 'Facebook', 'telegra.ph': 'Telegraph', 'instapaper.com': 'Instapaper',
  };
  return known[host] ?? host;
}

/** Latest verdict per URL (any provider), rolled up by platform. 'unknown' is not counted. */
export function summariseIndexing(db: DB): IndexingRow[] {
  const rows = db.prepare(
    `SELECT c.url AS url, c.status AS status FROM indexation_checks c
      JOIN (SELECT url, MAX(checked_at) AS m FROM indexation_checks GROUP BY url) l
        ON l.url = c.url AND l.m = c.checked_at`
  ).all() as any[];
  const acc = new Map<string, { i: number; n: number }>();
  for (const r of rows) {
    if (r.status !== 'indexed' && r.status !== 'not_indexed') continue;
    const g = indexingGroupOf(String(r.url));
    const a = acc.get(g) ?? { i: 0, n: 0 };
    if (r.status === 'indexed') a.i++; else a.n++;
    acc.set(g, a);
  }
  return [...acc.entries()]
    .map(([group, a]) => ({ group, indexed: a.i, notIndexed: a.n, rate: a.i + a.n ? a.i / (a.i + a.n) : null }))
    .sort((x, y) => (y.indexed + y.notIndexed) - (x.indexed + x.notIndexed));
}

export function buildVerification(db: DB, now = new Date()): VerificationData {
  const runs = (db.prepare(
    `SELECT collector, COUNT(*) AS runs, MAX(started_at) AS last FROM collection_runs GROUP BY collector ORDER BY last DESC`
  ).all() as any[]).map(r => {
    const l = db.prepare(
      `SELECT status, rows_written FROM collection_runs WHERE collector = ? ORDER BY started_at DESC, id DESC LIMIT 1`
    ).get(r.collector) as any;
    return { collector: String(r.collector), runs: Number(r.runs), lastRunAt: String(r.last), lastStatus: String(l?.status ?? ''), lastRows: Number(l?.rows_written ?? 0) };
  });

  const seen = new Set((db.prepare(`SELECT DISTINCT substr(started_at,1,10) AS d FROM collection_runs WHERE collector = 'indexation'`).all() as any[]).map(r => String(r.d)));
  const cycleDaysSeen: string[] = [], cycleDaysMissing: string[] = [];
  const firstSeen = [...seen].sort()[0];
  const today = now.toISOString().slice(0, 10);
  for (let i = 14; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86_400_000).toISOString().slice(0, 10);
    // Days before the first recorded run predate the feature; today is not "missed" until its run is due.
    if (!firstSeen || d < firstSeen) continue;
    if (d === today && !seen.has(d)) continue;
    // IST 19:30 is 14:00 UTC, so the run is recorded on the same UTC date.
    (seen.has(d) ? cycleDaysSeen : cycleDaysMissing).push(d);
  }

  const buckets = { '0-10%': 0, '10-30%': 0, '30-60%': 0, '60%+': 0 } as Record<string, number>;
  let scored = 0;
  const latest = db.prepare(`SELECT MAX(date(scored_at)) AS d FROM opportunity_scores`).get() as any;
  if (latest?.d) {
    const rows = db.prepare(`SELECT components FROM opportunity_scores WHERE date(scored_at) = ?`).all(latest.d) as any[];
    for (const r of rows) {
      try {
        const parsed = JSON.parse(r.components);
        const comps: any[] = parsed.components ?? parsed;
        const total = comps.reduce((a, c) => a + Number(c.weight ?? 0), 0);
        const have = comps.filter(c => !c.missing).reduce((a, c) => a + Number(c.weight ?? 0), 0);
        const cov = total ? (have / total) * 100 : 0;
        buckets[cov < 10 ? '0-10%' : cov < 30 ? '10-30%' : cov < 60 ? '30-60%' : '60%+']++;
        scored++;
      } catch { /* a malformed row is not counted */ }
    }
  }

  const one = (sql: string) => Number((db.prepare(sql).get() as any)?.n ?? 0);
  return {
    runs, cycleDaysSeen, cycleDaysMissing,
    coverageBuckets: Object.entries(buckets).map(([bucket, reports]) => ({ bucket, reports })),
    scoredReports: scored,
    interlinksByStatus: (db.prepare(`SELECT status, COUNT(*) AS n FROM interlink_proposals GROUP BY status`).all() as any[]).map(r => ({ status: String(r.status), n: Number(r.n) })),
    calibrationRuns: one(`SELECT COUNT(*) AS n FROM calibration_runs`),
    contentPagesAnalysed: one(`SELECT COUNT(*) AS n FROM content_stats`),
    contentPagesWithOutcome: one(`SELECT COUNT(*) AS n FROM content_stats WHERE sessions_30d > 0`),
    leadsRows: one(`SELECT COUNT(*) AS n FROM leads`),
  };
}

export function buildDashboardData(opts: DashboardOptions): DashboardData {
  const env = opts.env ?? process.env;
  const windowDays = opts.windowDays ?? 90;
  const inboxDir = opts.inboxDir ?? path.resolve('data', 'manual-imports', 'inbox');

  const inbox = scanAndImportInbox({
    db: opts.db,
    inboxDir,
    ...(opts.importedDir ? { importedDir: opts.importedDir } : {}),
    ...(opts.domain ? { domain: opts.domain } : {}),
  });

  const platforms = enabled('PLATFORM_INTELLIGENCE')
    ? analysePlatforms({ db: opts.db, windowDays })
    : [];

  const urls = knownReportUrls(opts.db, opts.reportLimit ?? 25);
  const scores = enabled('OPPORTUNITY_SCORING') && urls.length
    ? scoreReports(opts.db, urls, { windowDays })
    : [];

  let bestNextMove: DashboardData['bestNextMove'] = null;
  if (scores.length) {
    const top = scores[0]!;
    let platform: string | null = null;
    if (enabled('PLATFORM_INTELLIGENCE')) {
      const stats = computePlatformStats({ db: opts.db, windowDays });
      const match = matchPlatformsForReport(opts.db, top.reportUrl, stats);
      platform = match.bestUntried?.platform ?? null;
    }
    bestNextMove = { reportUrl: top.reportUrl, score: top, platform };
  }

  const content = analyseContent(opts.db, 10);
  const pendingApprovals = proposalsByStatus(opts.db, 'proposed', 500).length;
  const totalRowsStored = tableCounts(opts.db).reduce((a, c) => a + Math.max(0, c.rows), 0);

  return {
    generatedAt: opts.generatedAt ?? nowIso(),
    environment: KEN_ENV,
    sheets: describeSheetConfig(),
    shadowMode: FLAGS.SHADOW_MODE,
    intelligenceOn: FLAGS.INTELLIGENCE_ENABLED,
    schemaVersion: currentVersion(opts.db),
    weightsVersion: WEIGHTS_VERSION,
    credentials: checkCredentials(env),
    inbox,
    platforms,
    scores,
    bestNextMove,
    content,
    indexing: summariseIndexing(opts.db),
    pendingApprovals,
    trackedReports: urls.length,
    totalRowsStored,
    verification: buildVerification(opts.db),
  };
}

// ── Rendering helpers ─────────────────────────────────────────────────────────

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pct(n: number | null): string {
  return n === null ? '—' : `${Math.round(n * 100)}%`;
}

function num(n: number | null, digits = 1): string {
  return n === null ? '—' : n.toFixed(digits);
}

const RECOMMENDATION_LABEL: Record<PlatformVerdict['recommendation'], string> = {
  keep: 'KEEP',
  investigate: 'INVESTIGATE',
  'consider-dropping': 'CONSIDER DROPPING',
  'insufficient-data': 'NOT ENOUGH DATA',
};

const RECOMMENDATION_CLASS: Record<PlatformVerdict['recommendation'], string> = {
  keep: 'badge-good',
  investigate: 'badge-warning',
  'consider-dropping': 'badge-serious',
  'insufficient-data': 'badge-muted',
};

function barWidth(value: number | null, max: number): string {
  if (value === null || max <= 0) return '0%';
  return `${Math.max(2, Math.round((value / max) * 100))}%`;
}

function indexingRows(rows: IndexingRow[]): string {
  if (!rows.length) {
    return `<tr><td colspan="5" class="empty">No indexation results stored yet. Run: npm run intel -- import-indexing --sheet=&lt;id&gt;</td></tr>`;
  }
  return rows.map(r => `
    <tr>
      <td class="name">${esc(r.group)}</td>
      <td>${r.indexed}</td>
      <td>${r.notIndexed}</td>
      <td>${r.rate === null ? '—' : `<div class="bar-row"><span class="bar-label">${pct(r.rate)}</span><div class="bar-track"><div class="bar-fill" style="width:${barWidth(r.rate, 1)}"></div></div></div>`}</td>
    </tr>`).join('');
}

function platformRows(verdicts: PlatformVerdict[]): string {
  if (!verdicts.length) {
    return `<tr><td colspan="5" class="empty">FEATURE_PLATFORM_INTELLIGENCE is off, or there is no data yet.</td></tr>`;
  }
  const maxSessions = Math.max(1, ...verdicts.map(v => v.stats.sessionsPerPost ?? 0));
  return verdicts.map(v => `
    <tr>
      <td class="name">${esc(v.platform)}</td>
      <td><span class="badge ${RECOMMENDATION_CLASS[v.recommendation]}">${RECOMMENDATION_LABEL[v.recommendation]}</span></td>
      <td>${v.stats.posts}</td>
      <td>
        <div class="bar-row"><span class="bar-label">${pct(v.stats.indexationRate)}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${barWidth(v.stats.indexationRate === null ? null : v.stats.indexationRate * 100, 100)}"></div></div>
        </div>
      </td>
      <td>
        <div class="bar-row"><span class="bar-label">${num(v.stats.sessionsPerPost, 2)}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${barWidth(v.stats.sessionsPerPost, maxSessions)}"></div></div>
        </div>
      </td>
      <td class="num">${v.stats.leads}</td>
    </tr>`).join('');
}

function scoreRows(scores: ScoreResult[]): string {
  if (!scores.length) {
    return `<tr><td colspan="4" class="empty">FEATURE_OPPORTUNITY_SCORING is off, or no reports are known yet — run "ingest" first.</td></tr>`;
  }
  return scores.slice(0, 15).map(s => `
    <tr>
      <td class="urlcell"><a href="${esc(s.reportUrl)}" target="_blank" rel="noopener">${esc(shortenUrl(s.reportUrl))}</a></td>
      <td class="num">${s.score.toFixed(3)}</td>
      <td class="num">${pct(s.coverage)}</td>
      <td class="explain">${esc(s.explanation)}</td>
    </tr>`).join('');
}

function contentRows(rows: FeatureCorrelation[]): string {
  const usable = rows.filter(r => r.r !== null);
  if (!usable.length) {
    return `<tr><td colspan="4" class="empty">FEATURE_CONTENT_INTELLIGENCE is off, or not enough posts yet to say anything (needs a minimum sample size per feature).</td></tr>`;
  }
  return usable.map(r => `
    <tr>
      <td class="name">${esc(r.feature)}</td>
      <td>${esc(r.outcome)}</td>
      <td class="num">${r.r!.toFixed(2)}</td>
      <td class="num">${r.n}</td>
      <td class="explain">${esc(r.interpretation)}</td>
    </tr>`).join('');
}

function shortenUrl(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
}

function credentialRows(checks: CredentialCheck[]): string {
  return checks.map(c => `
    <tr>
      <td class="name">${esc(c.feature)}</td>
      <td><span class="badge ${c.ok ? 'badge-good' : 'badge-muted'}">${c.ok ? 'CONNECTED' : 'NOT CONNECTED'}</span></td>
      <td class="explain">${esc(c.detail)}</td>
    </tr>`).join('');
}

function inboxSummary(inbox: InboxResult): string {
  if (!inbox.files.length) {
    return `<p class="muted">No new files in the drop folder this run.</p>`;
  }
  const items = inbox.files.map(f => {
    if (f.outcome === 'imported') {
      return `<li><span class="badge badge-good">IMPORTED</span> ${esc(f.file)} — ${f.rowsWritten} row(s) written</li>`;
    }
    return `<li><span class="badge badge-warning">SKIPPED</span> ${esc(f.file)} — ${esc(f.reason ?? '')}</li>`;
  }).join('');
  return `<ul class="inbox-list">${items}</ul>`;
}

function verificationSection(v: VerificationData | undefined): string {
  if (!v) return '';
  const runRows = v.runs.map(r =>
    `<tr><td>${esc(r.collector)}</td><td>${r.runs}</td><td>${esc(r.lastRunAt.slice(0, 16).replace('T', ' '))}</td><td>${esc(r.lastStatus)}</td><td>${r.lastRows}</td></tr>`).join('');
  const covRows = v.coverageBuckets.map(b => `<tr><td>${esc(b.bucket)}</td><td>${b.reports}</td></tr>`).join('');
  const ilRows = v.interlinksByStatus.map(b => `<tr><td>${esc(b.status)}</td><td>${b.n}</td></tr>`).join('') || '<tr><td colspan="2">none</td></tr>';
  return `
  <section>
    <h2>Proof: what actually ran</h2>
    <p class="muted">Read straight from the database. Each row is a recorded run, not a claim.</p>
    <table>
      <thead><tr><th>Step</th><th>Runs recorded</th><th>Last run (UTC)</th><th>Last status</th><th>Rows written</th></tr></thead>
      <tbody>${runRows}</tbody>
    </table>
    <p class="footnote">Daily 19:30 IST cycle, last 15 days — recorded: ${esc(v.cycleDaysSeen.join(', ') || 'none')}. No record: ${esc(v.cycleDaysMissing.join(', ') || 'none')}.</p>
  </section>

  <section>
    <h2>Proof: score coverage</h2>
    <p class="muted">${v.scoredReports} reports scored in the latest scoring run. Coverage is the share of the score backed by real data. The maximum is 70% while lead (Pipedrive) data is unavailable.</p>
    <table>
      <thead><tr><th>Coverage</th><th>Reports</th></tr></thead>
      <tbody>${covRows}</tbody>
    </table>
  </section>

  <section>
    <h2>Proof: other steps</h2>
    <table>
      <thead><tr><th>Item</th><th>State</th></tr></thead>
      <tbody>
        <tr><td>Content pages analysed</td><td>${v.contentPagesAnalysed} (${v.contentPagesWithOutcome} with session data)</td></tr>
        <tr><td>Calibration runs recorded</td><td>${v.calibrationRuns} — needs daily-dated GA4 data for a valid result</td></tr>
        <tr><td>Leads rows (Pipedrive)</td><td>${v.leadsRows} — no Pipedrive access</td></tr>
      </tbody>
    </table>
    <h3>Interlink proposals by status</h3>
    <table>
      <thead><tr><th>Status</th><th>Count</th></tr></thead>
      <tbody>${ilRows}</tbody>
    </table>
    <p class="footnote">Apply is OFF; a link is only applied after a human approves it.</p>
  </section>`;
}

export function renderDashboardHtml(data: DashboardData): string {
  const statTiles = [
    { label: 'Reports tracked', value: String(data.trackedReports) },
    { label: 'Platforms measured', value: String(data.platforms.length) },
    { label: 'Leads attributed (window)', value: String(data.platforms.reduce((a, p) => a + p.stats.leads, 0)) },
    { label: 'Interlink suggestions awaiting your approval', value: String(data.pendingApprovals) },
  ];

  const bestMove = data.bestNextMove
    ? `<div class="callout">
         <div class="callout-title">Best next move</div>
         <p><a href="${esc(data.bestNextMove.reportUrl)}" target="_blank" rel="noopener">${esc(shortenUrl(data.bestNextMove.reportUrl))}</a>
            is the highest-scoring report right now (score ${data.bestNextMove.score.score.toFixed(3)}, ${pct(data.bestNextMove.score.coverage)} of the score backed by real data).
            ${data.bestNextMove.platform ? `It has not been posted to <strong>${esc(data.bestNextMove.platform)}</strong> yet, and that platform has the strongest track record for it.` : 'No untried platform clears the minimum evidence bar for it yet.'}</p>
         <p class="muted">${esc(data.bestNextMove.score.explanation)}</p>
       </div>`
    : `<div class="callout muted-callout"><p class="muted">Not enough data yet for a recommendation. Run "ingest", then drop a GA4/GSC export in the inbox folder (see below).</p></div>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Distribution Tracker</title>
<style>
  :root, .viz-root {
    color-scheme: light;
    --surface-1:      #fcfcfb;
    --page-plane:     #f9f9f7;
    --text-primary:   #0b0b0b;
    --text-secondary: #52514e;
    --text-muted:     #898781;
    --gridline:       #e1e0d9;
    --border:         rgba(11,11,11,0.10);
    --series-1:       #2a78d6;
    --status-good:        #0ca30c;
    --status-warning:     #fab219;
    --status-serious:     #ec835a;
    --status-critical:    #d03b3b;
  }
  @media (prefers-color-scheme: dark) {
    :root:where(:not([data-theme="light"])),
    :root:where(:not([data-theme="light"])) .viz-root {
      color-scheme: dark;
      --surface-1:      #1a1a19;
      --page-plane:     #0d0d0d;
      --text-primary:   #f0efec;
      --text-secondary: #c3c2b7;
      --text-muted:     #898781;
      --gridline:       #2c2c2a;
      --border:         rgba(255,255,255,0.10);
      --series-1:       #3987e5;
      --status-good:        #0ca30c;
      --status-warning:     #fab219;
      --status-serious:     #ec835a;
      --status-critical:    #d03b3b;
    }
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--page-plane); color: var(--text-primary);
         font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  .viz-root { max-width: 1040px; margin: 0 auto; padding: 32px 24px 64px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  h2 { font-size: 15px; margin: 0 0 12px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: .04em; }
  .meta { color: var(--text-muted); font-size: 13px; margin-bottom: 28px; }
  .meta span { margin-right: 16px; }
  section { margin-bottom: 36px; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; margin-bottom: 28px; }
  .tile { background: var(--surface-1); border: 1px solid var(--border); border-radius: 10px; padding: 16px 18px; }
  .tile .value { font-size: 28px; font-weight: 600; font-variant-numeric: proportional-nums; }
  .tile .label { font-size: 13px; color: var(--text-secondary); margin-top: 4px; }
  .callout { background: var(--surface-1); border: 1px solid var(--border); border-left: 4px solid var(--series-1);
             border-radius: 10px; padding: 16px 20px; }
  .callout-title { font-weight: 600; font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: var(--text-secondary); margin-bottom: 8px; }
  .callout p { margin: 6px 0; line-height: 1.5; }
  .muted-callout { border-left-color: var(--text-muted); }
  table { width: 100%; border-collapse: collapse; background: var(--surface-1); border: 1px solid var(--border); border-radius: 10px; overflow: hidden; }
  th, td { text-align: left; padding: 10px 14px; border-bottom: 1px solid var(--gridline); font-size: 13.5px; vertical-align: top; }
  th { color: var(--text-secondary); font-weight: 600; font-size: 12px; text-transform: uppercase; letter-spacing: .03em; }
  tr:last-child td { border-bottom: none; }
  td.num { font-variant-numeric: tabular-nums; text-align: right; }
  td.name { font-weight: 600; white-space: nowrap; }
  td.explain { color: var(--text-secondary); }
  td.empty { color: var(--text-muted); text-align: center; padding: 20px; }
  .urlcell a, .callout a { color: var(--series-1); text-decoration: none; }
  .urlcell a:hover, .callout a:hover { text-decoration: underline; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700;
           letter-spacing: .02em; color: #fff; white-space: nowrap; }
  .badge-good { background: var(--status-good); }
  .badge-warning { background: var(--status-warning); color: #0b0b0b; }
  .badge-serious { background: var(--status-serious); }
  .badge-critical { background: var(--status-critical); }
  .badge-muted { background: var(--text-muted); }
  .bar-row { display: flex; align-items: center; gap: 8px; min-width: 120px; }
  .bar-label { font-variant-numeric: tabular-nums; font-size: 12.5px; width: 42px; text-align: right; flex: none; }
  .bar-track { flex: 1; height: 6px; border-radius: 4px; background: var(--gridline); overflow: hidden; }
  .bar-fill { height: 100%; border-radius: 4px; background: var(--series-1); }
  .muted { color: var(--text-muted); font-size: 13px; }
  .inbox-list { list-style: none; margin: 0; padding: 0; font-size: 13.5px; }
  .inbox-list li { padding: 6px 0; border-bottom: 1px solid var(--gridline); }
  .inbox-list li:last-child { border-bottom: none; }
  .footnote { color: var(--text-muted); font-size: 12px; margin-top: 8px; }
</style>
</head>
<body>
<div class="viz-root">
  <h1>Distribution Tracker</h1>
  <div class="meta">
    <span>Generated ${esc(data.generatedAt)}</span>
    <span>Environment: ${esc(data.environment)}</span>
    <span>${data.intelligenceOn ? (data.shadowMode ? 'Shadow mode ON — observing only' : 'LIVE — can act on approved items') : 'Intelligence layer OFF'}</span>
  </div>

  <section>
    <div class="tiles">
      ${statTiles.map(t => `<div class="tile"><div class="value">${esc(t.value)}</div><div class="label">${esc(t.label)}</div></div>`).join('')}
    </div>
    ${bestMove}
  </section>

  <section>
    <h2>Indexing — what the checker found (all stored results)</h2>
    <p class="muted">Latest verdict per URL, any source. "Not indexed" is evidence, not proof; errors and unknowns are left out.</p>
    <table>
      <thead><tr><th>Platform / page type</th><th>Indexed</th><th>Not indexed</th><th>Indexed %</th></tr></thead>
      <tbody>${indexingRows(data.indexing)}</tbody>
    </table>
  </section>

  <section>
    <h2>Which platforms actually work</h2>
    <table>
      <thead><tr><th>Platform</th><th>Verdict</th><th>Posts</th><th>Indexed</th><th>Sessions / post</th><th>Leads</th></tr></thead>
      <tbody>${platformRows(data.platforms)}</tbody>
    </table>
  </section>

  <section>
    <h2>Top reports by opportunity score</h2>
    <table>
      <thead><tr><th>Report</th><th>Score</th><th>Coverage</th><th>Why</th></tr></thead>
      <tbody>${scoreRows(data.scores)}</tbody>
    </table>
  </section>

  <section>
    <h2>Content patterns (observational, not causal)</h2>
    <table>
      <thead><tr><th>Trait</th><th>Outcome</th><th>Correlation</th><th>Sample</th><th>Reading</th></tr></thead>
      <tbody>${contentRows(data.content)}</tbody>
    </table>
  </section>

  ${verificationSection(data.verification)}

  <section>
    <h2>New files picked up this run (data/manual-imports/inbox)</h2>
    ${inboxSummary(data.inbox)}
    <p class="footnote">Drop a GA4/GSC CSV export named like "ga4-2026-11-17.csv" or "gsc-2026-11-17.csv" into that folder — it's read in automatically next refresh and moved to "imported" once done.</p>
  </section>

  <section>
    <h2>Data sources</h2>
    <table>
      <thead><tr><th>Source</th><th>Status</th><th>Detail</th></tr></thead>
      <tbody>${credentialRows(data.credentials)}</tbody>
    </table>
    <p class="footnote">${data.totalRowsStored} total row(s) stored locally. Nothing on this page can change a live post — approvals and applies stay in the CLI on purpose.</p>
  </section>
</div>
</body>
</html>`;
}

export function writeDashboard(data: DashboardData, outFile: string): void {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, renderDashboardHtml(data), 'utf8');
}
