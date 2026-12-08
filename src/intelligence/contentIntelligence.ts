/**
 * contentIntelligence.ts — which content characteristics correlate with results.
 *
 * Extracts measurable features from published content (length, structure,
 * links, title shape) and relates them to traffic and leads.
 *
 * A deliberate warning that is baked into the output rather than left implicit:
 * this module measures CORRELATION on observational data. It cannot establish
 * that longer posts cause more traffic; it can only report that, among what we
 * published, longer posts had more. Acting on that is a judgement call, which
 * is why `interpretation` always carries the sample size and the caveat.
 */

import type { DB } from './db.js';
import { nowIso, daysAgo } from './db.js';
import { enabled } from './flags.js';
import { normaliseUrl } from './indexation.js';

export interface ContentFeatures {
  wordCount: number;
  headingCount: number;
  linkCount: number;
  imageCount: number;
  titleLength: number;
  hasNumberInTitle: boolean;
  /** Flesch reading ease, approximate. Higher = easier. */
  readability: number;
}

const WORD_RE = /[A-Za-z0-9'-]+/g;

export function stripHtml(html: string): string {
  return (html ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countWords(text: string): number {
  const m = (text ?? '').match(WORD_RE);
  return m ? m.length : 0;
}

export function countSyllables(word: string): number {
  const w = (word ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const groups = w
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '')
    .replace(/^y/, '')
    .match(/[aeiouy]{1,2}/g);
  return groups ? groups.length : 1;
}

/**
 * Flesch reading ease. Approximate by design — we need a comparable number
 * across thousands of posts, not a linguistically exact one.
 */
export function fleschReadingEase(text: string): number {
  const clean = (text ?? '').trim();
  if (!clean) return 0;
  const sentences = Math.max(1, (clean.match(/[.!?]+(\s|$)/g) ?? []).length);
  const words = clean.match(WORD_RE) ?? [];
  if (!words.length) return 0;
  const syllables = words.reduce((n, w) => n + countSyllables(w), 0);
  const score = 206.835 - 1.015 * (words.length / sentences) - 84.6 * (syllables / words.length);
  return Math.round(score * 10) / 10;
}

export function extractFeatures(opts: { html?: string; text?: string; title?: string }): ContentFeatures {
  const html = opts.html ?? '';
  const text = opts.text ?? stripHtml(html);
  const title = opts.title ?? '';

  const headingCount = html
    ? (html.match(/<h[1-6][\s>]/gi) ?? []).length
    : (text.match(/^#{1,6}\s/gm) ?? []).length;

  const linkCount = html
    ? (html.match(/<a\s[^>]*href=/gi) ?? []).length
    // (?<!!) so that an image "![alt](url)" is not also counted as a link —
    // the image syntax contains the link syntax.
    : (text.match(/(?<!!)\[[^\]]*\]\([^)]+\)/g) ?? []).length;

  const imageCount = html
    ? (html.match(/<img\s/gi) ?? []).length
    : (text.match(/!\[[^\]]*\]\([^)]+\)/g) ?? []).length;

  return {
    wordCount: countWords(text),
    headingCount,
    linkCount,
    imageCount,
    titleLength: title.length,
    hasNumberInTitle: /\d/.test(title),
    readability: fleschReadingEase(text),
  };
}

// ── Correlation ──────────────────────────────────────────────────────────────

/**
 * Pearson correlation. Returns null when it would be meaningless: fewer than
 * `minN` pairs, or zero variance in either series (e.g. every post has the
 * same word count), where the formula divides by zero.
 */
export function pearson(xs: number[], ys: number[], minN = 10): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < minN) return null;

  let sx = 0, sy = 0;
  for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; }
  const mx = sx / n, my = sy / n;

  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx, b = ys[i] - my;
    num += a * b; dx += a * a; dy += b * b;
  }
  if (dx === 0 || dy === 0) return null;
  return num / Math.sqrt(dx * dy);
}

export function describeCorrelation(r: number | null, n: number): string {
  if (r === null) return `not enough data (n=${n})`;
  const a = Math.abs(r);
  const strength = a < 0.1 ? 'negligible' : a < 0.3 ? 'weak' : a < 0.5 ? 'moderate' : 'strong';
  const dir = r > 0 ? 'positive' : 'negative';
  return `${strength} ${dir} (r=${r.toFixed(2)}, n=${n})`;
}

export interface FeatureCorrelation {
  feature: string;
  outcome: 'sessions' | 'clicks' | 'leads';
  r: number | null;
  n: number;
  interpretation: string;
}

const FEATURE_COLUMNS = [
  'word_count', 'heading_count', 'link_count', 'image_count',
  'title_length', 'readability',
] as const;

const OUTCOME_COLUMNS = {
  sessions: 'sessions_30d',
  clicks: 'clicks_30d',
  leads: 'leads_30d',
} as const;

export function correlateFeatures(db: DB, minN = 10): FeatureCorrelation[] {
  const rows = db.prepare(
    `SELECT word_count, heading_count, link_count, image_count, title_length,
            readability, sessions_30d, clicks_30d, leads_30d
       FROM content_stats`
  ).all() as any[];

  const out: FeatureCorrelation[] = [];

  for (const feature of FEATURE_COLUMNS) {
    for (const [outcome, col] of Object.entries(OUTCOME_COLUMNS) as [keyof typeof OUTCOME_COLUMNS, string][]) {
      const pairs = rows
        .filter(r => r[feature] !== null && r[feature] !== undefined && r[col] !== null && r[col] !== undefined)
        .map(r => [Number(r[feature]), Number(r[col])] as const);

      const r = pearson(pairs.map(p => p[0]), pairs.map(p => p[1]), minN);
      out.push({
        feature,
        outcome,
        r,
        n: pairs.length,
        interpretation: describeCorrelation(r, pairs.length),
      });
    }
  }

  return out.sort((a, b) => Math.abs(b.r ?? 0) - Math.abs(a.r ?? 0));
}

export function saveContentStats(
  db: DB,
  entry: { url: string; platform?: string; publishedPostId?: number; features: ContentFeatures },
): number {
  const f = entry.features;
  const r = db.prepare(
    `INSERT INTO content_stats
       (published_post_id, url, platform, word_count, heading_count, link_count,
        image_count, title_length, has_number_in_title, readability, computed_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    entry.publishedPostId ?? null, entry.url, entry.platform ?? null,
    f.wordCount, f.headingCount, f.linkCount, f.imageCount, f.titleLength,
    f.hasNumberInTitle ? 1 : 0, f.readability, nowIso(),
  );
  return Number(r.lastInsertRowid);
}

export interface CollectContentOptions {
  /** Max pages to fetch per call. Keeps one cycle short and polite to the site. */
  limit?: number;
  /** Only URLs under this prefix are fetched (the report pages we measure). */
  urlPrefix?: string;
  /** Injectable for tests; defaults to global fetch. */
  fetchImpl?: (url: string, init?: any) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;
  timeoutMs?: number;
  delayMs?: number;
}

export interface CollectContentResult { attempted: number; saved: number; failed: number }

function pageTitle(html: string): string {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? stripHtml(m[1]) : '';
}

/**
 * Fill content_stats. Nothing else writes this table, so without this step the
 * content correlation report is permanently empty (n=0).
 *
 * Picks report URLs that already have performance data but no content_stats
 * row yet, in RANDOM order — taking the top pages by traffic would only ever
 * sample winners and bias every correlation. Fetches each public page, extracts
 * features, stores them. A page that fails to load is counted and skipped; it
 * never aborts the batch. Read-only HTTP GET: nothing is posted or changed.
 */
export async function collectContentStats(db: DB, opts: CollectContentOptions = {}): Promise<CollectContentResult> {
  const limit = opts.limit ?? 100;
  const prefix = opts.urlPrefix ?? 'https://www.kenresearch.com/';
  const doFetch = opts.fetchImpl ?? ((u: string, init?: any) => fetch(u, init) as any);
  const timeoutMs = opts.timeoutMs ?? 15000;
  const delayMs = opts.delayMs ?? 300;

  const urls = (db.prepare(
    `SELECT DISTINCT p.url AS url
       FROM url_performance p
      WHERE p.metric_scope = 'url'
        AND p.url LIKE ? || '%'
        AND NOT EXISTS (SELECT 1 FROM content_stats c WHERE c.url = p.url)
      ORDER BY random()
      LIMIT ?`
  ).all(prefix, limit) as any[]).map(r => r.url as string);

  const res: CollectContentResult = { attempted: 0, saved: 0, failed: 0 };

  for (const url of urls) {
    res.attempted++;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      let html: string;
      try {
        const r = await doFetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'KenResearchContentAudit/1.0' } });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        html = await r.text();
      } finally {
        clearTimeout(timer);
      }
      const features = extractFeatures({ html, title: pageTitle(html) });
      if (features.wordCount === 0) throw new Error('empty page');
      saveContentStats(db, { url, platform: 'kenresearch', features });
      res.saved++;
    } catch {
      res.failed++;
    }
    if (delayMs > 0) await new Promise(r => setTimeout(r, delayMs));
  }
  return res;
}

// ── Platform-wise: features of posts on each platform vs "is it indexed" ──────
//
// Per-post sessions do not exist (GA4 gives platform totals, not per post), so the
// only per-post outcome we hold is indexation (indexation_checks). Features are
// read from the LIVE posted page, which also backfills history: no article text
// needs to have been stored at post time.

/** Public article platforms whose posted pages can be fetched without a login. */
export const PLATFORM_CONTENT_DEFAULTS = [
  'medium', 'hackmd', 'blogger', 'mataroa', 'velog', 'note', 'devto', 'wordpress', 'tistory', 'linkedin-pulse',
] as const;

export interface CollectPlatformOptions extends CollectContentOptions {
  platforms?: readonly string[];
  /** Max pages fetched per platform per call. */
  perPlatform?: number;
}

export interface CollectPlatformResult {
  perPlatform: Record<string, CollectContentResult>;
  attempted: number; saved: number; failed: number;
}

/**
 * Fetch posted pages (published_posts.published_url) that have no content_stats
 * row yet, extract features, store them tagged with their platform. Random order,
 * per-platform cap, failures counted and skipped. Read-only HTTP GET.
 */
export async function collectPlatformContentStats(db: DB, opts: CollectPlatformOptions = {}): Promise<CollectPlatformResult> {
  const platforms = opts.platforms ?? PLATFORM_CONTENT_DEFAULTS;
  const perPlatform = opts.perPlatform ?? 20;
  const doFetch = opts.fetchImpl ?? ((u: string, init?: any) => fetch(u, init) as any);
  const timeoutMs = opts.timeoutMs ?? 15000;
  const delayMs = opts.delayMs ?? 300;

  const total: CollectPlatformResult = { perPlatform: {}, attempted: 0, saved: 0, failed: 0 };

  for (const platform of platforms) {
    const res: CollectContentResult = { attempted: 0, saved: 0, failed: 0 };
    const posts = db.prepare(
      `SELECT p.id AS id, p.published_url AS url
         FROM published_posts p
        WHERE lower(p.platform) = ?
          AND p.published_url LIKE 'http%'
          AND NOT EXISTS (SELECT 1 FROM content_stats c WHERE c.url = p.published_url)
        ORDER BY random()
        LIMIT ?`
    ).all(platform, perPlatform) as any[];

    for (const post of posts) {
      res.attempted++;
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), timeoutMs);
        let html: string;
        try {
          const r = await doFetch(post.url, { signal: ctrl.signal, headers: { 'User-Agent': 'KenResearchContentAudit/1.0' } });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          html = await r.text();
        } finally {
          clearTimeout(timer);
        }
        const features = extractFeatures({ html, title: pageTitle(html) });
        if (features.wordCount === 0) throw new Error('empty page');
        saveContentStats(db, { url: post.url, platform, publishedPostId: post.id, features });
        res.saved++;
      } catch {
        res.failed++;
      }
      if (delayMs > 0) await new Promise(r => setTimeout(r, delayMs));
    }
    total.perPlatform[platform] = res;
    total.attempted += res.attempted; total.saved += res.saved; total.failed += res.failed;
  }
  return total;
}

export type PlatformContentStatus = 'ok' | 'insufficient-data' | 'no-variation';

export interface PlatformContentReport {
  platform: string;
  /** Pages with extracted features. */
  pages: number;
  /** Pages that also have a definite indexation result (indexed / not indexed). */
  withOutcome: number;
  indexed: number;
  status: PlatformContentStatus;
  /** Why there is (or is not) a correlation to show. */
  note: string;
  correlations: Array<{ feature: string; r: number | null; interpretation: string }>;
}

/**
 * Per platform: correlate each content feature with "post is indexed" (1/0).
 * Observational only. Two honest refusals: fewer than `minN` posts with an
 * outcome, or an outcome with no variation (all indexed / none indexed) where a
 * correlation does not exist, however many pages there are.
 */
export function correlateByPlatform(db: DB, minN = 30): PlatformContentReport[] {
  const rows = db.prepare(
    `SELECT platform, url, word_count, heading_count, link_count, image_count, title_length, readability
       FROM content_stats
      WHERE platform IS NOT NULL AND platform <> 'kenresearch'`
  ).all() as any[];

  const latest = new Map<string, string>();
  for (const r of db.prepare(
    `SELECT url, status FROM indexation_checks ORDER BY checked_at ASC`
  ).all() as any[]) {
    latest.set(normaliseUrl(r.url), r.status);
  }

  const byPlatform = new Map<string, any[]>();
  for (const r of rows) {
    if (!byPlatform.has(r.platform)) byPlatform.set(r.platform, []);
    byPlatform.get(r.platform)!.push(r);
  }

  const out: PlatformContentReport[] = [];
  for (const [platform, list] of [...byPlatform.entries()].sort((a, b) => b[1].length - a[1].length)) {
    const usable = list
      .map(r => ({ r, status: latest.get(normaliseUrl(r.url)) }))
      .filter(x => x.status === 'indexed' || x.status === 'not_indexed');
    const indexed = usable.filter(x => x.status === 'indexed').length;
    const rep: PlatformContentReport = {
      platform, pages: list.length, withOutcome: usable.length, indexed,
      status: 'ok', note: '', correlations: [],
    };

    if (usable.length < minN) {
      rep.status = 'insufficient-data';
      rep.note = `only ${usable.length} post(s) with an indexation result (need ${minN})`;
    } else if (indexed === 0 || indexed === usable.length) {
      rep.status = 'no-variation';
      rep.note = `${indexed} of ${usable.length} posts indexed — the outcome never varies, so no content trait can be correlated with it`;
    } else {
      rep.note = `${indexed} of ${usable.length} posts indexed (observational, not causal)`;
      const y = usable.map(x => (x.status === 'indexed' ? 1 : 0));
      for (const feature of FEATURE_COLUMNS) {
        const xs = usable.map(x => Number(x.r[feature]));
        const r = pearson(xs, y, minN);
        rep.correlations.push({ feature, r, interpretation: describeCorrelation(r, usable.length) });
      }
      rep.correlations.sort((a, b) => Math.abs(b.r ?? 0) - Math.abs(a.r ?? 0));
    }
    out.push(rep);
  }
  return out;
}

export function formatPlatformContentReport(reports: PlatformContentReport[]): string {
  if (!reports.length) {
    return 'No platform content analysed yet. Run: npm run intel -- content --collect';
  }
  const lines = ['PLATFORM-WISE CONTENT vs "IS THE POST INDEXED"', ''];
  for (const p of reports) {
    lines.push(`${p.platform}  (${p.pages} pages fetched, ${p.withOutcome} with an indexation result)`);
    lines.push(`   ${p.status === 'ok' ? '' : `[${p.status}] `}${p.note}`);
    for (const c of p.correlations.filter(c => c.r !== null).slice(0, 6)) {
      lines.push(`   ${c.feature.padEnd(16)} -> indexed  ${c.interpretation}`);
    }
    lines.push('');
  }
  lines.push('CAVEAT: correlations on observational data, not causes. The outcome is indexation');
  lines.push('(per-post sessions are not available). Pages are the live posted pages, fetched read-only.');
  return lines.join('\n');
}

/**
 * Backfill the 30-day outcome columns from url_performance and leads, so the
 * correlation has something to correlate against.
 */
export function refreshOutcomes(db: DB, windowDays = 30): number {
  const since = daysAgo(windowDays);
  const rows = db.prepare('SELECT id, url FROM content_stats').all() as any[];
  let updated = 0;

  for (const row of rows) {
    const perf = db.prepare(
      `SELECT SUM(sessions) AS sessions, SUM(clicks) AS clicks
         FROM url_performance WHERE url = ? AND metric_date >= ?`
    ).get(row.url, since) as any;

    const leads = db.prepare(
      `SELECT COUNT(*) AS c FROM leads WHERE landing_url = ? AND created_at >= ?`
    ).get(row.url, since) as any;

    // A URL with no performance rows AT ALL (e.g. a post on another platform: GA4
    // gives platform totals, not per-post traffic) has an UNKNOWN outcome, not a
    // zero one. NULL keeps it out of the correlation instead of dragging r to 0.
    const hasAnyPerf = !!db.prepare('SELECT 1 FROM url_performance WHERE url = ? LIMIT 1').get(row.url);
    if (!hasAnyPerf) {
      db.prepare('UPDATE content_stats SET sessions_30d = NULL, clicks_30d = NULL, leads_30d = NULL WHERE id = ?').run(row.id);
      updated++;
      continue;
    }

    db.prepare(
      'UPDATE content_stats SET sessions_30d = ?, clicks_30d = ?, leads_30d = ? WHERE id = ?'
    ).run(Number(perf?.sessions ?? 0), Number(perf?.clicks ?? 0), Number(leads?.c ?? 0), row.id);
    updated++;
  }
  return updated;
}

export function analyseContent(db: DB, minN = 10): FeatureCorrelation[] {
  if (!enabled('CONTENT_INTELLIGENCE')) return [];
  refreshOutcomes(db);
  return correlateFeatures(db, minN);
}

export function formatContentReport(correlations: FeatureCorrelation[]): string {
  if (!correlations.length) {
    return 'No content data. Is FEATURE_CONTENT_INTELLIGENCE enabled, and has any content been analysed?';
  }
  const usable = correlations.filter(c => c.r !== null);
  const lines = ['CONTENT FEATURE vs OUTCOME', ''];

  if (!usable.length) {
    lines.push(`No correlation is computable yet — every pairing has fewer than the minimum sample.`);
    lines.push(`Largest sample seen: n=${Math.max(0, ...correlations.map(c => c.n))}.`);
    return lines.join('\n');
  }

  for (const c of usable.slice(0, 12)) {
    lines.push(`  ${c.feature.padEnd(16)} -> ${c.outcome.padEnd(9)}  ${c.interpretation}`);
  }
  lines.push('');
  lines.push('CAVEAT: these are correlations on observational data, not causes.');
  lines.push('A strong correlation is a reason to run an experiment, not a reason to act.');
  return lines.join('\n');
}
