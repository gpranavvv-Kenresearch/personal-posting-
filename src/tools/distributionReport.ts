/**
 * distributionReport.ts — one HTML report from the intelligence database.
 *
 *   node --import=tsx src/tools/distributionReport.ts [YYYY-MM-DD]
 *
 * Writes dashboard/distribution-report-<date>.html. Read-only on the database.
 * Traffic comes from GA4 "Traffic acquisition" imports (scope utm_source), the
 * post counts from published_posts, indexing from indexation_checks, and landing
 * pages from the ga4-automation import. Nothing here changes posting.
 */

import fs from 'node:fs';
import { openDb } from '../intelligence/db.js';
import { summariseIndexing } from '../intelligence/dashboard.js';

const TODAY = process.argv[2] ?? new Date().toISOString().slice(0, 10);
const OCT = '2026-10-31';
const NOV = '2026-11-24';
const POST_FROM = '2026-10-01';
const POST_TO = '2026-11-25'; // exclusive

const db = openDb('data/intelligence.db');
const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const pc = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '—');
const fmt = (n: number) => n.toLocaleString('en-US');

interface T { s: number; e: number; k: number }
const bySrc = new Map<string, { oct: T; nov: T }>();
const trows = db.prepare(
  `SELECT substr(dimension_value,1,instr(dimension_value,'|')-1) AS src, metric_date AS d,
          SUM(sessions) AS s, SUM(engaged_sessions) AS e, SUM(conversions) AS k
     FROM url_performance WHERE metric_scope='utm_source' GROUP BY 1,2`).all() as any[];
for (const r of trows) {
  const x = bySrc.get(r.src) ?? { oct: { s: 0, e: 0, k: 0 }, nov: { s: 0, e: 0, k: 0 } };
  const t = r.d === OCT ? x.oct : x.nov;
  t.s += Number(r.s ?? 0); t.e += Number(r.e ?? 0); t.k += Number(r.k ?? 0);
  bySrc.set(r.src, x);
}

const PDF_PLATFORMS = ['pdfhost', '4shared', 'mediafire', 'archiveorg'];
const postsIn = (platforms: string[]) => {
  const q = db.prepare(
    `SELECT COUNT(*) n FROM published_posts
      WHERE LOWER(platform) IN (${platforms.map(() => '?').join(',')})
        AND posted_at >= ? AND posted_at < ?`);
  return Number((q.get(...platforms.map(p => p.toLowerCase()), POST_FROM, POST_TO) as any).n ?? 0);
};
const postsFor = (src: string) => (src === 'ppt/pdf' ? postsIn(PDF_PLATFORMS) : postsIn([src, src.replace('-', '')]));

const LABEL: Record<string, string> = {
  'ppt/pdf': 'PDF platforms (PdfHost, 4shared, MediaFire, Archive.org: one shared label)',
  googlesites: 'Google Sites', 'linkedin-pulse': 'LinkedIn Pulse',
};
const MIN_POSTS_FOR_RATIO = 20;
const traffic = [...bySrc.entries()].map(([src, v]) => {
  const s = v.oct.s + v.nov.s, e = v.oct.e + v.nov.e, k = v.oct.k + v.nov.k;
  const posts = postsFor(src);
  return { src, label: LABEL[src] ?? src, oct: v.oct.s, nov: v.nov.s, s, e, k, rate: s ? e / s : 0, posts, per: posts >= MIN_POSTS_FOR_RATIO ? s / posts : null };
}).sort((a, b) => b.s - a.s).filter(r => r.s >= 5).slice(0, 18);
const totOct = [...bySrc.values()].reduce((a, v) => a + v.oct.s, 0);
const totNov = [...bySrc.values()].reduce((a, v) => a + v.nov.s, 0);
const totKe = [...bySrc.values()].reduce((a, v) => a + v.oct.k + v.nov.k, 0);
const verdict = (r: { s: number; rate: number }) =>
  r.s >= 20 && r.rate < 0.05 ? ['bad', 'likely bots / link previews'] :
  r.rate >= 0.8 ? ['good', 'real visitors'] :
  r.rate >= 0.4 ? ['good', 'mostly real'] : ['warn', 'mixed / low'];

const idx = summariseIndexing(db).filter(r => r.indexed + r.notIndexed >= 20);
const idxTot = idx.reduce((a, r) => ({ i: a.i + r.indexed, n: a.n + r.notIndexed }), { i: 0, n: 0 });

const topPages = (date: string) => db.prepare(
  `SELECT url, sessions, conversions k FROM url_performance
    WHERE source='ga4-automation' AND metric_date=? AND metric_scope='url' AND url <> 'https://www.kenresearch.com/'
    ORDER BY sessions DESC LIMIT 12`).all(date) as any[];
const short = (u: string) => u.replace('https://www.kenresearch.com', '').replace('/industry-reports/', '…/');
const pageRows = (rows: any[]) => rows.map(r => `<tr><td class="u">${esc(short(r.url))}</td><td class="n">${r.sessions}</td><td class="n">${r.k ?? 0}</td></tr>`).join('');
// Reports ranked by GA4 key events (lead proxy), all traffic, October. Cross-checked with our posts.
const slugOf = (u: string) => (u.split('?')[0]!.replace(/\/+$/, '').split('/').pop() ?? '').toLowerCase();
const postedBySlug = new Map<string, { n: number; plats: Set<string> }>();
for (const p of db.prepare("SELECT report_url u, platform p FROM published_posts WHERE report_url <> ''").all() as any[]) {
  const k = slugOf(String(p.u)); const e = postedBySlug.get(k) ?? { n: 0, plats: new Set<string>() };
  e.n++; e.plats.add(String(p.p)); postedBySlug.set(k, e);
}
const leadRows = db.prepare(
  `SELECT url, sessions s, conversions k FROM url_performance
    WHERE source='ga4-manual' AND metric_date=? AND metric_scope='url' AND conversions > 0 AND url <> 'https://www.kenresearch.com/'
    ORDER BY conversions DESC, sessions DESC LIMIT 15`).all(OCT) as any[];
const leadTot = db.prepare(
  `SELECT COUNT(*) n, SUM(conversions) k FROM url_performance
    WHERE source='ga4-manual' AND metric_date=? AND metric_scope='url' AND conversions > 0`).get(OCT) as any;
const leadHtml = leadRows.map(r => {
  const e = postedBySlug.get(slugOf(String(r.url)));
  const posted = e ? `${e.n} post${e.n > 1 ? 's' : ''} on ${esc([...e.plats].slice(0, 4).join(', '))}` : 'not posted by us';
  return `<tr><td class="u">${esc(short(r.url))}</td><td class="n"><b>${r.k}</b></td><td class="n">${r.s}</td><td>${posted}</td></tr>`;
}).join('');
const keRows = trows.filter(r => Number(r.k ?? 0) > 0).map(r => `${r.src} (${r.d === OCT ? 'Oct' : 'Nov'}): ${r.k}`).join(' · ');

const scalar = (sql: string, ...p: any[]) => Number((db.prepare(sql).get(...p) as any).n);
const nPosts = scalar('SELECT COUNT(*) n FROM published_posts');
const nWindow = scalar('SELECT COUNT(*) n FROM published_posts WHERE posted_at >= ? AND posted_at < ?', POST_FROM, POST_TO);
const nBadDate = scalar("SELECT COUNT(*) n FROM published_posts WHERE posted_at < '2005-01-01'");
const nIdxMatched = scalar(
  `SELECT COUNT(DISTINCT c.url) n FROM indexation_checks c WHERE c.provider='sheet-checker'`);

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Distribution Report ${TODAY}</title>
<style>
:root{color-scheme:light dark;--bg:#f9f9f7;--card:#fcfcfb;--tx:#0b0b0b;--mu:#5f5e5a;--ln:#e2e1dc;--ac:#2a78d6;--good:#0c8a0c;--warn:#b97a00;--bad:#c23a3a;--tr:#e9e8e3}
@media(prefers-color-scheme:dark){:root{--bg:#0d0d0d;--card:#1a1a19;--tx:#f0efec;--mu:#a3a29c;--ln:#2e2e2c;--ac:#3987e5;--good:#3fb43f;--warn:#e0a21a;--bad:#e06060;--tr:#2a2a28}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:15px/1.55 system-ui,Segoe UI,Roboto,sans-serif}
main{max-width:1000px;margin:0 auto;padding:24px 16px 64px}h1{font-size:26px;margin:0 0 4px}h2{font-size:19px;margin:34px 0 8px}
.sub{color:var(--mu);margin:0 0 18px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}
.card{background:var(--card);border:1px solid var(--ln);border-radius:10px;padding:14px 16px}.big{font-size:27px;font-weight:700}.l{color:var(--mu);font-size:13px}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--ln);border-radius:10px;overflow:hidden}
th,td{padding:8px 10px;text-align:left;border-bottom:1px solid var(--ln);font-size:14px;vertical-align:middle}th{color:var(--mu);font-size:12px;text-transform:uppercase;letter-spacing:.03em}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}td.u{word-break:break-all;font-size:13px}tr:last-child td{border-bottom:0}
.bar{height:9px;background:var(--tr);border-radius:5px;min-width:90px;overflow:hidden}.bar i{display:block;height:100%;background:var(--ac)}
.tag{font-size:12px;padding:2px 8px;border-radius:999px;border:1px solid var(--ln);white-space:nowrap}.good{color:var(--good)}.warn{color:var(--warn)}.bad{color:var(--bad)}
.note{background:var(--card);border-left:4px solid var(--warn);padding:10px 14px;border-radius:6px;margin-top:14px}.sc{overflow-x:auto}ul{padding-left:20px}li{margin:6px 0}
.two{display:grid;grid-template-columns:1fr 1fr;gap:14px}@media(max-width:760px){.two{grid-template-columns:1fr}}
</style></head><body><main>
<h1>Distribution Report</h1>
<p class="sub">${TODAY} · GA4 Traffic acquisition (Oct 1–31 and Nov 1–24), post list from the sheet (Social Media, New Logic, Previous social media, Previous blog post), indexing sheet, GA4 landing pages. Posting is unchanged; this only measures.</p>

<div class="grid">
 <div class="card"><div class="big">${fmt(totOct)}</div><div class="l">Sessions from our posts, Oct 1–31</div></div>
 <div class="card"><div class="big">${fmt(totNov)}</div><div class="l">Sessions from our posts, Nov 1–24</div></div>
 <div class="card"><div class="big">${fmt(nWindow)}</div><div class="l">Posts in the sheet, 1 Oct – 24 Nov</div></div>
 <div class="card"><div class="big">${totKe}</div><div class="l">Key events (lead proxy)</div></div>
 <div class="card"><div class="big">${pc(idxTot.i, idxTot.i + idxTot.n)}</div><div class="l">URLs indexed (${fmt(idxTot.i)} of ${fmt(idxTot.i + idxTot.n)} checked)</div></div>
</div>

<h2>1. Which platform sends visitors</h2>
<p class="sub">Sessions are grouped by utm_source across every campaign name. "Per post" = sessions ÷ posts published 1 Oct – 24 Nov on that platform; it is left blank when there are fewer than ${MIN_POSTS_FOR_RATIO} posts.</p>
<div class="sc"><table>
<tr><th>Platform</th><th class="n">Oct</th><th class="n">Nov (24 d)</th><th class="n">Total</th><th class="n">Posts</th><th class="n">Per post</th><th class="n">Engaged</th><th>What it looks like</th></tr>
${traffic.map(r => { const [c, t] = verdict(r); return `<tr><td>${esc(r.label)}</td><td class="n">${fmt(r.oct)}</td><td class="n">${fmt(r.nov)}</td><td class="n"><b>${fmt(r.s)}</b></td><td class="n">${r.posts ? fmt(r.posts) : '—'}</td><td class="n">${r.per === null ? '—' : r.per.toFixed(2)}</td><td class="n">${pc(r.e, r.s)}</td><td><span class="tag ${c}">${t}</span></td></tr>`; }).join('')}
</table></div>
<div class="note"><b>Read this carefully.</b> "Likely bots / link previews" is an inference: those sources show about 0% engaged sessions and 2–3 second visits, which is not how people browse. It is not proven. Facebook and the PDF platforms show normal engagement.</div>

<h2>2. Leads (key events)</h2>
<p>${totKe} key events across both months: ${esc(keRows) || 'none'}.</p>
<p class="sub">Key events are a lead proxy, not confirmed leads. LinkedIn is the only platform with key events in October.</p>

<h2>3. Does Google have the posts? (indexing)</h2>
<p class="sub">Latest verdict per URL from the Indexing checking sheet. "Not indexed" is evidence, not proof. Platforms with fewer than 20 decided URLs are left out.</p>
<div class="sc"><table>
<tr><th>Platform / page type</th><th class="n">Indexed</th><th class="n">Not indexed</th><th class="n">Indexed %</th><th></th></tr>
${idx.map(r => `<tr><td>${esc(r.group)}</td><td class="n">${r.indexed}</td><td class="n">${r.notIndexed}</td><td class="n">${r.rate === null ? '—' : Math.round(r.rate * 100) + '%'}</td><td><div class="bar"><i style="width:${Math.round((r.rate ?? 0) * 100)}%"></i></div></td></tr>`).join('')}
</table></div>

<h2>4. Which reports got visits (automation traffic)</h2>
<div class="two">
 <div><p class="l">October: top landing pages</p><table><tr><th>Page</th><th class="n">Sessions</th><th class="n">Key ev.</th></tr>${pageRows(topPages(OCT))}</table></div>
 <div><p class="l">November 1–24: top landing pages</p><table><tr><th>Page</th><th class="n">Sessions</th><th class="n">Key ev.</th></tr>${pageRows(topPages(NOV))}</table></div>
</div>

<h2>4b. Which reports got key events (lead proxy)</h2>
<p class="sub">October, <b>all traffic</b> (search, direct and our posts together): ${fmt(Number(leadTot.k ?? 0))} key events across ${fmt(Number(leadTot.n ?? 0))} pages. Top 15 shown. The last column says whether we published posts about that report.</p>
<div class="sc"><table>
<tr><th>Report page</th><th class="n">Key events</th><th class="n">Sessions</th><th>Our posts about it</th></tr>
${leadHtml}
</table></div>
<div class="note">Key events are a lead proxy, not confirmed leads, and these counts include visitors who never saw our posts. A page marked "not posted by us" got its key events from some other source. Even for pages we did post about, this table does not prove the post caused the key event. Real lead counts need the CRM or form data, which is not connected. (The "Sample Report Leads" tab is an outbound contact list, not inbound leads, so it is not used.)</div>

<h2>5. What to do with this</h2>
<ul>
 <li><b>Keep and grow:</b> Facebook and the PDF platforms send real visitors. LinkedIn sends fewer visitors but is the only source with key events.</li>
 <li><b>Do not count as traffic yet:</b> Devto, Note, Blogger, Tumblr, Paragraph and Medium sessions look automated. Check a few in GA4 before trusting them.</li>
 <li><b>Platforms with many posts and almost no sessions per post</b> (see the table) deserve a closer look, but that is not by itself a reason to cut a schedule.</li>
 <li><b>Platforms with about 0% indexed</b> should be tested by hand on a few URLs before any change.</li>
 <li>Nothing changes automatically. Platform recommendations in the dashboard stay advisory.</li>
</ul>
</main></body></html>`;

const out = `dashboard/distribution-report-${TODAY}.html`;
fs.writeFileSync(out, html);
console.log(out, '| posts', nPosts, '| in window', nWindow);
console.log(traffic.slice(0, 14).map(r => `${r.src}:${r.s}/${r.posts}=${r.per === null ? '-' : r.per.toFixed(2)}`).join(' | '));
db.close();
