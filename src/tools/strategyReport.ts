/**
 * strategyReport.ts — content correlation, platform-wise content guidance and
 * interlinking suggestions, from the intelligence database.
 *
 *   node --import=tsx src/tools/strategyReport.ts [YYYY-MM-DD]
 *
 * Writes dashboard/strategy-report-<date>.html. READ-ONLY on the database and
 * on the sheet: interlinking suggestions are computed in memory and shown in
 * the report only. Nothing is written to interlink_proposals and nothing is
 * applied anywhere.
 *
 * Outcomes used (and why):
 *  - "our-post traffic" = ga4-automation sessions on the report page (visits
 *    that came through our tagged links); "all traffic" = ga4-manual Oct export
 *    (search + direct + our posts). A third-party post has no sessions of its
 *    own in GA4, so per-post outcomes are INDEXED / NOT INDEXED from the
 *    indexing sheet, not traffic.
 *  - Everything is observational correlation, not proof of cause.
 */

import fs from 'node:fs';
import { openDb } from '../intelligence/db.js';

const TODAY = process.argv[2] ?? new Date().toISOString().slice(0, 10);
const db = openDb('data/intelligence.db');
const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '—');
const all = (sql: string, ...a: any[]) => db.prepare(sql).all(...a) as any[];

// ---------- helpers ----------
function norm(u: string | null | undefined): string {
  if (!u) return '';
  try {
    const t = u.trim();
    const x = new URL(/^https?:\/\//i.test(t) ? t : 'https://' + t); // some stored URLs have no scheme
    return (x.hostname.toLowerCase().replace(/^www\./, '') + x.pathname.replace(/\/+$/, '')).toLowerCase();
  } catch { return String(u).trim().toLowerCase(); }
}
const isKen = (n: string) => n.startsWith('kenresearch.com/');
const median = (xs: number[]) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function ranks(xs: number[]): number[] {
  const idx = xs.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array<number>(xs.length);
  for (let i = 0; i < idx.length;) {
    let j = i; while (j + 1 < idx.length && idx[j + 1]![0] === idx[i]![0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[idx[k]![1]] = avg;
    i = j + 1;
  }
  return r;
}
function pearsonR(xs: number[], ys: number[]): number | null {
  const n = xs.length; if (n < 10) return null;
  const mx = mean(xs), my = mean(ys); let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) { const a = xs[i]! - mx, b = ys[i]! - my; num += a * b; dx += a * a; dy += b * b; }
  return dx === 0 || dy === 0 ? null : num / Math.sqrt(dx * dy);
}
const spearman = (xs: number[], ys: number[]) => pearsonR(ranks(xs), ranks(ys));
function strength(r: number | null, n: number): { label: string; cls: string } {
  if (r === null) return { label: n < 10 ? `too few (n=${n})` : 'no variation', cls: 'mu' };
  const a = Math.abs(r);
  const s = a < 0.1 ? 'none' : a < 0.3 ? 'weak' : a < 0.5 ? 'moderate' : 'strong';
  return { label: `${s} ${r >= 0 ? '+' : '−'} (r=${r.toFixed(2)}, n=${n})`, cls: a >= 0.3 ? (r > 0 ? 'good' : 'bad') : 'mu' };
}

import { slugInfo, type Slug } from './reportTopics.js';
const jaccard = (a: string[], b: string[]) => { const A = new Set(a), B = new Set(b); let i = 0; for (const x of A) if (B.has(x)) i++; const u = A.size + B.size - i; return u ? i / u : 0; };

// ---------- load data ----------
interface Rep {
  n: string; url: string; info: Slug;
  allOct: number; allOctKe: number; ours: number; oursOct: number; oursNov: number;
  impr: number; clicks: number;
  posts: number; platforms: Set<string>; idx: number; notIdx: number;
  feat?: { words: number; heads: number; links: number; imgs: number; tlen: number };
}
const reps = new Map<string, Rep>();
const getRep = (u: string): Rep => {
  const n = norm(u); let r = reps.get(n);
  if (!r) { r = { n, url: 'https://www.' + n, info: slugInfo(n), allOct: 0, allOctKe: 0, ours: 0, oursOct: 0, oursNov: 0, impr: 0, clicks: 0, posts: 0, platforms: new Set(), idx: 0, notIdx: 0 }; reps.set(n, r); }
  return r;
};

for (const r of all(`SELECT url,SUM(sessions) s,SUM(conversions) k FROM url_performance WHERE source='ga4-manual' AND metric_scope='url' AND metric_date='2026-10-31' GROUP BY url`)) {
  if (isKen(norm(r.url))) { const x = getRep(r.url); x.allOct += Number(r.s ?? 0); x.allOctKe += Number(r.k ?? 0); }
}
for (const r of all(`SELECT url,metric_date d,SUM(sessions) s FROM url_performance WHERE source='ga4-automation' AND metric_scope='url' GROUP BY url,metric_date`)) {
  if (isKen(norm(r.url))) { const x = getRep(r.url); const s = Number(r.s ?? 0); x.ours += s; if (r.d <= '2026-10-31') x.oursOct += s; else x.oursNov += s; }
}
// GSC: latest export per URL (the two exports overlap in time, so do not add them).
const gscSeen = new Map<string, { d: string; i: number; c: number }>();
for (const r of all(`SELECT url,metric_date d,SUM(impressions) i,SUM(clicks) c FROM url_performance WHERE source='gsc-manual' AND metric_scope='url' GROUP BY url,metric_date`)) {
  const n = norm(r.url); if (!isKen(n)) continue;
  const p = gscSeen.get(n); if (!p || r.d > p.d) gscSeen.set(n, { d: r.d, i: Number(r.i ?? 0), c: Number(r.c ?? 0) });
}
for (const [n, g] of gscSeen) { const x = getRep('https://' + n); x.impr = g.i; x.clicks = g.c; }

// latest index status per post URL
const idxStatus = new Map<string, string>();
for (const r of all(`SELECT url,status FROM indexation_checks ORDER BY checked_at ASC, id ASC`)) idxStatus.set(norm(r.url), r.status);

interface Post { id: number; report: string; platform: string; url: string; title: string; at: string; status: 'indexed' | 'not_indexed' | 'unknown' }
const posts: Post[] = [];
for (const p of all(`SELECT id,report_url,platform,published_url,title,posted_at FROM published_posts WHERE published_url IS NOT NULL AND published_url <> ''`)) {
  const rn = norm(p.report_url); if (!isKen(rn)) continue;
  const st = idxStatus.get(norm(p.published_url));
  const status = st === 'indexed' ? 'indexed' : st === 'not_indexed' ? 'not_indexed' : 'unknown';
  posts.push({ id: p.id, report: rn, platform: String(p.platform).toLowerCase(), url: p.published_url, title: String(p.title ?? ''), at: String(p.posted_at), status });
  const r = getRep(p.report_url); r.posts++; r.platforms.add(String(p.platform).toLowerCase());
  if (status === 'indexed') r.idx++; else if (status === 'not_indexed') r.notIdx++;
}
for (const f of all(`SELECT url,word_count w,heading_count h,link_count l,image_count i,title_length t FROM content_stats WHERE platform='kenresearch'`)) {
  const n = norm(f.url); const r = reps.get(n);
  if (r) r.feat = { words: Number(f.w ?? 0), heads: Number(f.h ?? 0), links: Number(f.l ?? 0), imgs: Number(f.i ?? 0), tlen: Number(f.t ?? 0) };
}
const repList0 = [...reps.values()].filter(r => r.info.slug && r.info.slug !== 'industry-reports');
const repList = repList0;
const postedReps = repList.filter(r => r.posts > 0);
if (process.env.DEBUG_OTHER) { const c = new Map<string, number>(); for (const r of repList) if (r.info.sector === 'Other') for (const t of new Set(r.info.topic)) c.set(t, (c.get(t) ?? 0) + 1); console.log([...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, 120).map(([t, n]) => `${t}:${n}`).join(' ')); }

// ---------- 1. content correlation ----------
// 1a report-page features vs traffic
const featRows = repList.filter(r => r.feat && r.feat.words > 0);
const featDefs: Array<[string, (r: Rep) => number]> = [
  ['Words on the report page', r => r.feat!.words], ['Headings', r => r.feat!.heads], ['Links on the page', r => r.feat!.links],
  ['Images', r => r.feat!.imgs], ['Title length (characters)', r => r.feat!.tlen],
];
const featHtml = featDefs.map(([name, fn]) => {
  const xs = featRows.map(fn);
  const distinct = new Set(xs).size;
  const a = strength(spearman(xs, featRows.map(r => r.ours)), featRows.length);
  const b = strength(spearman(xs, featRows.map(r => r.allOct)), featRows.length);
  return `<tr><td>${esc(name)}</td><td class="n">${fmt(median(xs))}</td><td class="n">${distinct}</td><td class="${a.cls}">${a.label}</td><td class="${b.cls}">${b.label}</td></tr>`;
}).join('');

// 1b distribution vs traffic
const buckets: Array<[string, (r: Rep) => boolean]> = [
  ['1–2 posts', r => r.posts >= 1 && r.posts <= 2], ['3–5 posts', r => r.posts >= 3 && r.posts <= 5], ['6–10 posts', r => r.posts >= 6 && r.posts <= 10], ['11+ posts', r => r.posts >= 11],
];
const bucketData = buckets.map(([label, fn]) => {
  const g = postedReps.filter(fn);
  return { label, n: g.length, oursMed: median(g.map(r => r.ours)), oursMean: mean(g.map(r => r.ours)), oursAny: g.filter(r => r.ours > 0).length, allMed: median(g.map(r => r.allOct)), allMean: mean(g.map(r => r.allOct)), ke: g.reduce((s, r) => s + r.allOctKe, 0) };
});
const checkedReps = postedReps.filter(r => r.idx + r.notIdx > 0);
// Is the report page itself indexed? (indexing sheet also lists kenresearch.com pages)
const pageIdx = { yes: [] as Rep[], no: [] as Rep[] };
for (const r of repList) { const st = idxStatus.get(r.n); if (st === 'indexed') pageIdx.yes.push(r); else if (st === 'not_indexed') pageIdx.no.push(r); }
const pageIdxHtml = ([['Report page is indexed', pageIdx.yes], ['Report page is not indexed', pageIdx.no]] as Array<[string, Rep[]]>).map(([l, g]) => `<tr><td>${l}</td><td class="n">${fmt(g.length)}</td><td class="n">${median(g.map(r => r.allOct)).toFixed(1)}</td><td class="n">${mean(g.map(r => r.allOct)).toFixed(1)}</td><td class="n">${pct(g.filter(r => r.allOct > 0).length, g.length)}</td><td class="n">${median(g.map(r => r.impr)).toFixed(0)}</td></tr>`).join('');
const corrDist = [
  ['Posts published about the report', (r: Rep) => r.posts], ['Different platforms used', (r: Rep) => r.platforms.size], ['Indexed posts', (r: Rep) => r.idx],
].map(([name, fn]) => {
  const f = fn as (r: Rep) => number;
  const a = strength(spearman(checkedReps.map(f), checkedReps.map(r => r.ours)), checkedReps.length);
  const b = strength(spearman(checkedReps.map(f), checkedReps.map(r => r.allOct)), checkedReps.length);
  return `<tr><td>${esc(name as string)}</td><td class="${a.cls}">${a.label}</td><td class="${b.cls}">${b.label}</td></tr>`;
}).join('');

// 1c title patterns vs indexing (all posts with an index result)
const known = posts.filter(p => p.status !== 'unknown' && p.title.length > 0);
const rate = (g: Post[]) => ({ n: g.length, i: g.filter(p => p.status === 'indexed').length });
const titleTests: Array<[string, (p: Post) => boolean]> = [
  ['Title under 40 characters', p => p.title.length < 40], ['Title 40–60 characters', p => p.title.length >= 40 && p.title.length < 60],
  ['Title 60–80 characters', p => p.title.length >= 60 && p.title.length < 80], ['Title 80+ characters', p => p.title.length >= 80],
  ['Has a number in the title', p => /\d/.test(p.title)], ['No number in the title', p => !/\d/.test(p.title)],
  ['Has a year (2024–2035)', p => /\b20(2[4-9]|3[0-5])\b/.test(p.title)], ['No year', p => !/\b20(2[4-9]|3[0-5])\b/.test(p.title)],
  ['Has "forecast / outlook / trends"', p => /forecast|outlook|trends/i.test(p.title)], ['Has "size / share / growth"', p => /size|share|growth/i.test(p.title)],
  ['Names a country or region', p => slugInfo(p.report).region !== 'Not stated'], ['No country / region in the report name', p => slugInfo(p.report).region === 'Not stated'],
];
const titleHtml = titleTests.map(([name, fn]) => { const r = rate(known.filter(fn)); return `<tr><td>${esc(name)}</td><td class="n">${fmt(r.n)}</td><td class="n"><b>${pct(r.i, r.n)}</b></td><td><div class="bar"><i style="width:${r.n ? Math.round((r.i / r.n) * 100) : 0}%"></i></div></td></tr>`; }).join('');
const baseRate = rate(known);

// 1d sector and region demand
function groupTable(keyFn: (r: Rep) => string, minReports: number) {
  const m = new Map<string, Rep[]>();
  for (const r of repList) { const k = keyFn(r); if (!m.has(k)) m.set(k, []); m.get(k)!.push(r); }
  return [...m.entries()].filter(([, g]) => g.length >= minReports).map(([k, g]) => ({
    k, n: g.length, ours: g.reduce((s, r) => s + r.ours, 0), all: g.reduce((s, r) => s + r.allOct, 0), ke: g.reduce((s, r) => s + r.allOctKe, 0),
    perRep: g.reduce((s, r) => s + r.allOct, 0) / g.length, impr: g.reduce((s, r) => s + r.impr, 0), posted: g.filter(r => r.posts > 0).length,
  })).sort((a, b) => b.all - a.all);
}
const sectorRows = groupTable(r => r.info.sector, 5);
const regionRows = groupTable(r => r.info.region, 15).slice(0, 14);
const gtHtml = (rows: ReturnType<typeof groupTable>) => rows.map(r => `<tr><td>${esc(r.k)}</td><td class="n">${fmt(r.n)}</td><td class="n">${fmt(r.all)}</td><td class="n">${r.perRep.toFixed(1)}</td><td class="n">${fmt(r.ours)}</td><td class="n">${r.ke}</td><td class="n">${fmt(r.impr)}</td></tr>`).join('');

// ---------- 2. platform-wise ----------
const BAND = (p: Post) => (p.title.length < 40 ? '<40' : p.title.length < 60 ? '40–59' : p.title.length < 80 ? '60–79' : '80+');
const postsNew = posts.filter(p => p.at >= '2026-10-01');
const platKeys = [...new Set(posts.map(p => p.platform))];
interface PlatRow { p: string; posted: number; checked: number; indexed: number; sectorTop: Array<[string, number, number]>; sectorLow: Array<[string, number, number]>; bestBand: string; words: string }
const contentFeat = new Map<number, { w: number }>();
for (const f of all(`SELECT published_post_id id,word_count w FROM content_stats WHERE published_post_id IS NOT NULL`)) contentFeat.set(Number(f.id), { w: Number(f.w ?? 0) });
const platRows: PlatRow[] = platKeys.map(pk => {
  const g = posts.filter(p => p.platform === pk);
  const k = g.filter(p => p.status !== 'unknown');
  const bySector = new Map<string, { n: number; i: number }>();
  for (const p of k) { const s = slugInfo(p.report).sector; const e = bySector.get(s) ?? { n: 0, i: 0 }; e.n++; if (p.status === 'indexed') e.i++; bySector.set(s, e); }
  const sec = [...bySector.entries()].filter(([s, e]) => e.n >= 8 && s !== 'Other').map(([s, e]) => [s, e.i / e.n, e.n] as [string, number, number]).sort((a, b) => b[1] - a[1]);
  const bands = new Map<string, { n: number; i: number }>();
  for (const p of k) { const b = BAND(p); const e = bands.get(b) ?? { n: 0, i: 0 }; e.n++; if (p.status === 'indexed') e.i++; bands.set(b, e); }
  const bb = [...bands.entries()].filter(([, e]) => e.n >= 15).sort((a, b) => b[1].i / b[1].n - a[1].i / a[1].n)[0];
  const wi = k.filter(p => p.status === 'indexed' && contentFeat.has(p.id)).map(p => contentFeat.get(p.id)!.w);
  const wn = k.filter(p => p.status === 'not_indexed' && contentFeat.has(p.id)).map(p => contentFeat.get(p.id)!.w);
  return {
    p: pk, posted: postsNew.filter(p => p.platform === pk).length, checked: k.length, indexed: k.filter(p => p.status === 'indexed').length,
    sectorTop: sec.slice(0, 3), sectorLow: sec.length > 4 ? sec.slice(-2).reverse() : [],
    bestBand: bb ? `${bb[0]} chars (${pct(bb[1].i, bb[1].n)} of ${bb[1].n})` : '—',
    words: wi.length >= 5 && wn.length >= 5 ? `indexed median ${fmt(median(wi))} words vs not indexed ${fmt(median(wn))}` : '—',
  };
}).filter(r => r.checked >= 30).sort((a, b) => b.checked - a.checked);

const covRows = platKeys.map(pk => { const g = posts.filter(p => p.platform === pk); const k = g.filter(p => p.status !== 'unknown').length; return { pk, n: g.length, k, newN: postsNew.filter(p => p.platform === pk).length }; })
  .filter(r => r.k < 30 && r.n >= 40).sort((a, b) => b.n - a.n);
// platform traffic (GA4 source -> platform, loose name match; PDF sites share one label)
const srcSess = new Map<string, number>();
for (const r of all(`SELECT lower(substr(dimension_value,1,instr(dimension_value,'|')-1)) src,SUM(sessions) s FROM url_performance WHERE metric_scope='utm_source' AND source='ga4-manual' GROUP BY 1`)) srcSess.set(String(r.src), Number(r.s ?? 0));
const srcEng = new Map<string, number>();
for (const r of all(`SELECT lower(substr(dimension_value,1,instr(dimension_value,'|')-1)) src,SUM(engaged_sessions) e,SUM(sessions) s FROM url_performance WHERE metric_scope='utm_source' AND source='ga4-manual' GROUP BY 1`)) srcEng.set(String(r.src), Number(r.s) > 0 ? Number(r.e ?? 0) / Number(r.s) : 1);
const ALIAS: Record<string, string[]> = { googlesites: ['googlesites', 'googlesite', 'google-sites', 'sites'], 'linkedin-pulse': ['linkedin-pulse', 'linkedinpulse', 'pulse'], x: ['x', 'twitter', 't.co'], archiveorg: ['archiveorg', 'archive.org', 'ppt/pdf'], pdfhost: ['ppt/pdf'], '4shared': ['ppt/pdf'], mediafire: ['ppt/pdf'] };
const engFor = (pk: string) => { const keys = ALIAS[pk] ?? [pk, pk.replace(/-/g, '')]; const best = keys.filter(k => srcSess.has(k)).sort((a, b) => (srcSess.get(b) ?? 0) - (srcSess.get(a) ?? 0))[0]; return best ? srcEng.get(best) ?? 1 : 1; };
const botLike = (pk: string) => sessFor(pk) >= 100 && engFor(pk) < 0.1;
const sessFor = (pk: string) => { const keys = ALIAS[pk] ?? [pk, pk.replace(/-/g, '')]; return Math.max(0, ...keys.map(k => srcSess.get(k) ?? 0)); };
const PDFKEYS = new Set(['archiveorg', 'pdfhost', '4shared', 'mediafire']);
const covHtml = covRows.map(r => `<tr><td>${esc(r.pk)}</td><td class="n">${fmt(r.n)}</td><td class="n">${fmt(r.newN)}</td><td class="n">${fmt(r.k)}</td><td class="n">${PDFKEYS.has(r.pk) ? '<span class="mu">shared label</span> ' : ''}${fmt(sessFor(r.pk))}${botLike(r.pk) ? ' <span class="warn">bot-like</span>' : ''}</td><td class="n">${r.newN > 0 ? (sessFor(r.pk) / r.newN).toFixed(1) : '—'}</td></tr>`).join('');

function verdictOf(r: PlatRow): { t: string; c: string } {
  const ir = r.indexed / r.checked;
  const perPost = r.posted > 0 ? sessFor(r.p) / r.posted : 0;
  if (ir >= 0.2) return { t: 'Gets indexed', c: 'good' };
  if (botLike(r.p)) return { t: 'Visits look automated, not indexed', c: 'warn' };
  if (perPost >= 1) return { t: 'Sends visitors, rarely indexed', c: 'good' };
  return { t: 'Neither indexed nor visited', c: 'bad' };
}
const platHtml = platRows.map(r => {
  const v = verdictOf(r); const ss = sessFor(r.p);
  const top = r.sectorTop.length ? r.sectorTop.map(([s, x, n]) => `${esc(s)} <span class="mu">${Math.round(x * 100)}% of ${n}</span>`).join('<br>') : '<span class="mu">no sector has 8+ checked posts</span>';
  const low = r.sectorLow.length ? r.sectorLow.map(([s, x, n]) => `${esc(s)} <span class="mu">${Math.round(x * 100)}% of ${n}</span>`).join('<br>') : '<span class="mu">—</span>';
  return `<tr><td><b>${esc(r.p)}</b></td><td class="n">${fmt(r.posted)}</td><td class="n">${fmt(r.checked)}</td><td class="n"><b>${pct(r.indexed, r.checked)}</b></td><td class="${v.c}">${v.t}</td><td class="n">${PDFKEYS.has(r.p) ? '<span class="mu">shared label</span> ' : ''}${fmt(ss)}${botLike(r.p) ? ' <span class="warn">bot-like</span>' : ''}</td><td>${top}</td><td>${low}</td><td>${esc(r.bestBand)}</td></tr>`;
}).join('');

// sector x platform matrix (indexed %)
const topSectors = sectorRows.map(r => r.k).filter(s => s !== 'Other').slice(0, 8);
const matPlats = platRows.filter(r => r.checked >= 60).slice(0, 14).map(r => r.p);
const mat = new Map<string, { n: number; i: number }>();
for (const p of known) { const k = `${p.platform}|${slugInfo(p.report).sector}`; const e = mat.get(k) ?? { n: 0, i: 0 }; e.n++; if (p.status === 'indexed') e.i++; mat.set(k, e); }
const matHtml = `<tr><th>Platform</th>${topSectors.map(s => `<th class="n">${esc(s)}</th>`).join('')}</tr>` + matPlats.map(pk => `<tr><td><b>${esc(pk)}</b></td>${topSectors.map(s => { const e = mat.get(`${pk}|${s}`); if (!e || e.n < 8) return '<td class="n mu">·</td>'; const v = e.i / e.n; return `<td class="n ${v >= 0.5 ? 'good' : v < 0.2 ? 'bad' : 'warn'}">${Math.round(v * 100)}%<span class="mu"> ${e.n}</span></td>`; }).join('')}</tr>`).join('');

// ---------- 3. interlinking ----------
const hubCut = (() => { const s = repList.map(r => r.allOct).sort((a, b) => a - b); return s[Math.floor(s.length * 0.9)] ?? 0; })();
const hubs = repList.filter(r => (r.allOct >= Math.max(hubCut, 20) || r.allOctKe > 0) && r.info.sector !== 'Other').sort((a, b) => b.allOctKe * 50 + b.allOct - (a.allOctKe * 50 + a.allOct)).slice(0, 60);
const medAll = median(repList.filter(r => r.allOct > 0).map(r => r.allOct));
const targets = repList.filter(r => r.info.sector !== 'Other' && (r.impr > 0 || r.posts > 0) && r.allOct <= medAll);
interface Sug { from: string; fromLabel: string; to: Rep; score: number; why: string }
function bestTargets(src: Rep, take: number, excludeN: Set<string>): Array<{ t: Rep; s: number }> {
  return targets.filter(t => t.n !== src.n && !excludeN.has(t.n) && t.info.sector === src.info.sector)
    .map(t => {
      const j = jaccard(src.info.topic, t.info.topic);
      const sameRegion = src.info.region === t.info.region || t.info.region === 'Global' || src.info.region === 'Global' ? 1 : 0;
      const demand = Math.min(1, Math.log10(1 + t.impr) / 4);
      return { t, s: 0.45 + 0.25 * j * 4 + 0.15 * sameRegion + 0.15 * demand };
    })
    .filter(x => x.s >= 0.62).sort((a, b) => b.s - a.s).slice(0, take);
}
const used = new Set<string>();
const hubSug: Sug[] = [];
for (const h of hubs) {
  for (const x of bestTargets(h, 2, used)) {
    used.add(x.t.n);
    hubSug.push({ from: h.url, fromLabel: h.info.title, to: x.t, score: Math.min(0.99, x.s), why: `${h.info.sector}; hub gets ${fmt(h.allOct)} sessions${h.allOctKe ? ` and ${h.allOctKe} key events` : ''}, target gets ${fmt(x.t.allOct)}${x.t.impr ? ` (${fmt(x.t.impr)} Google impressions)` : ''}` });
  }
  if (hubSug.length >= 45) break;
}
// indexed third-party posts of proven reports -> related under-served reports
const indexedPosts = posts.filter(p => p.status === 'indexed' && reps.get(p.report) && (reps.get(p.report)!.allOct >= 10 || reps.get(p.report)!.ours > 0) && !PDFKEYS.has(p.platform) && p.platform !== 'x' && p.platform !== 'facebook' && p.platform !== 'linkedin');
const postSug: Array<Sug & { platform: string }> = [];
const usedPostSrc = new Set<string>(); const usedPostTgt = new Set<string>();
for (const p of indexedPosts.sort((a, b) => (reps.get(b.report)!.allOct) - (reps.get(a.report)!.allOct))) {
  if (usedPostSrc.has(p.report)) continue;
  const src = reps.get(p.report)!; if (src.info.sector === 'Other') continue;
  const x = bestTargets(src, 1, usedPostTgt)[0]; if (!x) continue;
  usedPostSrc.add(p.report); usedPostTgt.add(x.t.n);
  postSug.push({ from: p.url, fromLabel: `${p.platform}: ${src.info.title}`, to: x.t, score: Math.min(0.99, x.s), why: `Indexed ${p.platform} post for a report with ${fmt(src.allOct)} sessions; target is ${src.info.sector.toLowerCase()} too and gets ${fmt(x.t.allOct)}`, platform: p.platform });
  if (postSug.length >= 30) break;
}
// audit of the 20 proposals already in the database
const GENERIC = new Set(['market', 'markets', 'asia', 'pacific', 'global', 'report', 'reports', 'industry', 'size', 'growth', 'forecast', 'analysis', 'trends', 'outlook', 'share', 'africa', 'europe', 'india', 'china']);
const existing = all(`SELECT source_platform,source_url,destination_url,anchor_text,relevance,status FROM interlink_proposals ORDER BY relevance DESC`).map(r => {
  const toks = String(r.anchor_text).toLowerCase().split(/\s+/);
  const generic = toks.every(t => GENERIC.has(t));
  const verdict = generic ? ['Reject', 'bad', 'anchor is a generic word'] : Number(r.relevance) < 0.55 ? ['Weak', 'warn', 'low relevance score'] : ['Keep', 'good', 'specific anchor, relevance ok'];
  return { ...r, v: verdict as [string, string, string] };
});

// ---------- 4. headline findings ----------
const top = bucketData;
const withIdx = top.slice(1).reduce((a, b) => ({ n: a.n + b.n, med: 0 }), { n: 0, med: 0 });
void withIdx;
const fewR = postedReps.filter(r => r.posts <= 2), manyR = postedReps.filter(r => r.posts >= 6);
const medHas = median(manyR.map(r => r.allOct)), medNo = median(fewR.map(r => r.allOct));
const hasIdx = manyR, noIdx = fewR;
const bestPlat = platRows.filter(r => r.checked >= 100).sort((a, b) => b.indexed / b.checked - a.indexed / a.checked).slice(0, 3);
const worstPlat = platRows.filter(r => r.checked >= 100).sort((a, b) => a.indexed / a.checked - b.indexed / b.checked).slice(0, 3);
const bestSector = sectorRows.filter(r => r.n >= 20 && r.k !== 'Other').sort((a, b) => b.perRep - a.perRep).slice(0, 3);

// ---------- html ----------
const bars = (rows: typeof bucketData) => rows.map(r => `<tr><td>${esc(r.label)}</td><td class="n">${fmt(r.n)}</td><td class="n">${r.oursMed.toFixed(1)}</td><td class="n">${r.oursMean.toFixed(1)}</td><td class="n">${pct(r.oursAny, r.n)}</td><td class="n">${r.allMed.toFixed(1)}</td><td class="n">${r.allMean.toFixed(1)}</td><td class="n">${r.ke}</td></tr>`).join('');
const sugRow = (s: Sug) => `<tr><td class="u">${esc(s.fromLabel)}<br><span class="mu">${esc(s.from)}</span></td><td class="u"><b>${esc(s.to.info.title)}</b><br><span class="mu">${esc(s.to.url)}</span></td><td>${esc(s.to.info.title)}</td><td class="n">${s.score.toFixed(2)}</td><td>${esc(s.why)}</td></tr>`;

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Strategy Report ${TODAY}</title>
<style>
:root{color-scheme:light dark;--bg:#f9f9f7;--card:#fcfcfb;--tx:#0b0b0b;--mu:#5f5e5a;--ln:#e2e1dc;--ac:#2a78d6;--good:#0c8a0c;--warn:#b97a00;--bad:#c23a3a;--tr:#e9e8e3}
@media(prefers-color-scheme:dark){:root{--bg:#0d0d0d;--card:#1a1a19;--tx:#f0efec;--mu:#a3a29c;--ln:#2e2e2c;--ac:#3987e5;--good:#3fb43f;--warn:#e0a21a;--bad:#e06060;--tr:#2a2a28}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:15px/1.55 system-ui,Segoe UI,Roboto,sans-serif}
main{max-width:1100px;margin:0 auto;padding:24px 16px 64px}h1{font-size:26px;margin:0 0 4px}h2{font-size:20px;margin:38px 0 6px}h3{font-size:16px;margin:24px 0 6px}
.sub{color:var(--mu);margin:0 0 12px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
.card{background:var(--card);border:1px solid var(--ln);border-radius:10px;padding:14px 16px}.big{font-size:26px;font-weight:700}.l{color:var(--mu);font-size:13px}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--ln);border-radius:10px;overflow:hidden}
th,td{padding:7px 10px;text-align:left;border-bottom:1px solid var(--ln);font-size:13.5px;vertical-align:top}th{color:var(--mu);font-size:12px;text-transform:uppercase;letter-spacing:.03em}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}td.u{word-break:break-all;font-size:13px}tr:last-child td{border-bottom:0}
.bar{height:9px;background:var(--tr);border-radius:5px;min-width:80px;overflow:hidden}.bar i{display:block;height:100%;background:var(--ac)}
.good{color:var(--good)}.warn{color:var(--warn)}.bad{color:var(--bad)}.mu{color:var(--mu)}
.note{background:var(--card);border-left:4px solid var(--warn);padding:10px 14px;border-radius:6px;margin:12px 0}.sc{overflow-x:auto}ul{padding-left:20px}li{margin:6px 0}
</style></head><body><main>
<h1>Strategy Report</h1>
<p class="sub">${TODAY} · built on the existing data: ${fmt(posts.length)} posts, ${fmt(known.length)} with an indexing result, ${fmt(repList.length)} report pages, GA4 Oct 1–31 and Nov 1–24, Google Search Console exports. Read-only; nothing is posted, written to the sheet or applied.</p>

<div class="grid">
 <div class="card"><div class="big">${pct(baseRate.i, baseRate.n)}</div><div class="l">of ${fmt(baseRate.n)} checked posts are indexed</div></div>
 <div class="card"><div class="big">${medHas.toFixed(0)} vs ${medNo.toFixed(0)}</div><div class="l">median Oct sessions: reports with 6+ posts vs 1–2 posts (${fmt(hasIdx.length)} vs ${fmt(noIdx.length)} reports)</div></div>
 <div class="card"><div class="big">${hubSug.length + postSug.length}</div><div class="l">interlinking suggestions below (report-only)</div></div>
</div>

<h2>What this says in short</h2>
<ul>
 <li><b>Posts on outside platforms are almost never indexed:</b> ${pct(baseRate.i, baseRate.n)} of ${fmt(baseRate.n)} checked posts, with every platform that has data between 0% and ${Math.round(Math.max(...platRows.map(r => r.indexed / r.checked)) * 100)}%. The report pages on kenresearch.com themselves are indexed far more (${pct(pageIdx.yes.length, pageIdx.yes.length + pageIdx.no.length)} of ${fmt(pageIdx.yes.length + pageIdx.no.length)} checked). So the value of a post today is the clicks it sends, not its own Google ranking.</li>
 <li><b>Reports with more posts ${medHas > medNo ? 'get more' : 'do not clearly get more'} visits:</b> median ${medHas.toFixed(0)} October sessions for reports with 6+ posts against ${medNo.toFixed(0)} for reports with 1–2 posts. This is a correlation: heavily posted reports may have been chosen because they were already popular.</li>
 <li><b>Depth beats spread:</b> see 1b. Reports with 11+ posts across many platforms get visits; reports with 1–2 posts mostly get none.</li>
 <li><b>Topics that bring the most visits per report:</b> ${bestSector.map(r => `${esc(r.k)} (${r.perRep.toFixed(1)} per report)`).join(', ')}.</li>
 <li>The report page itself (words, headings, links) is built from one template, so those numbers hardly vary and cannot explain traffic. What varies is the topic, the region and where we post it.</li>
</ul>

<h2>1. Content correlation</h2>
<h3>1a. Does the report page's own content explain traffic?</h3>
<p class="sub">Spearman rank correlation across ${fmt(featRows.length)} report pages whose page content was measured. "Distinct values" shows how little the feature varies.</p>
<div class="sc"><table><tr><th>Feature</th><th class="n">Median</th><th class="n">Distinct values</th><th>vs our-post sessions</th><th>vs all Oct sessions</th></tr>${featHtml}</table></div>

<h3>1b. Does more distribution mean more traffic?</h3>
<p class="sub">Reports we posted about, grouped by how many posts we published about each. "Our-post sessions" = visits through our tagged links (Oct+Nov); "all sessions" = everything in October, including search and direct.</p>
<div class="sc"><table><tr><th>Group</th><th class="n">Reports</th><th class="n">Our-post median</th><th class="n">Our-post mean</th><th class="n">With any visit</th><th class="n">All median</th><th class="n">All mean</th><th class="n">Key events</th></tr>${bars(bucketData)}</table></div>
<div class="sc" style="margin-top:12px"><table><tr><th>Is the report page itself in Google?</th><th class="n">Pages</th><th class="n">Median Oct sessions</th><th class="n">Mean</th><th class="n">With any visit</th><th class="n">Median Google impressions</th></tr>${pageIdxHtml}</table></div>
<div class="sc" style="margin-top:12px"><table><tr><th>Measure (reports with at least one checked post: ${fmt(checkedReps.length)})</th><th>vs our-post sessions</th><th>vs all Oct sessions</th></tr>${corrDist}</table></div>

<h3>1c. Which title patterns get indexed?</h3>
<p class="sub">Indexed share of ${fmt(known.length)} posts with a known result (overall ${pct(baseRate.i, baseRate.n)}). A pattern only matters if it is clearly above or below that line.</p>
${baseRate.i / Math.max(1, baseRate.n) < 0.05 ? '<div class="note">Almost nothing is indexed, so no title pattern can show a real difference here. Treat these rows as "no signal", not as advice.</div>' : ''}
<div class="sc"><table><tr><th>Pattern</th><th class="n">Posts</th><th class="n">Indexed</th><th></th></tr>${titleHtml}</table></div>

<h3>1d. Which topics and regions get visits</h3>
<div class="two-note"></div>
<div class="sc"><table><tr><th>Topic</th><th class="n">Reports</th><th class="n">All Oct sessions</th><th class="n">Per report</th><th class="n">Our-post sessions</th><th class="n">Key events</th><th class="n">Google impressions</th></tr>${gtHtml(sectorRows)}</table></div>
<div class="sc" style="margin-top:12px"><table><tr><th>Region named in the report</th><th class="n">Reports</th><th class="n">All Oct sessions</th><th class="n">Per report</th><th class="n">Our-post sessions</th><th class="n">Key events</th><th class="n">Google impressions</th></tr>${gtHtml(regionRows)}</table></div>
<div class="note">Topic and region are read from the report's URL name by keyword, so "Other" and "Not stated" are reports the keywords did not recognise. These are correlations, not causes.</div>

<h2>2. Platform-wise: what content works where</h2>
<p class="sub">"Indexed" is the result from the indexing sheet (${fmt(known.length)} posts). Best topics show the indexed share per topic on that platform, only where 8+ posts were checked. GA4 sessions come from the source label, and PDF sites share one label.</p>
<div class="sc"><table><tr><th>Platform</th><th class="n">Posts Oct–Nov</th><th class="n">Checked</th><th class="n">Indexed</th><th>Verdict</th><th class="n">GA4 sessions Oct+Nov</th><th>Topics that index best</th><th>Topics that index worst</th><th>Title length that indexes best</th></tr>${platHtml}</table></div>

<h3>Platforms with no (or too little) indexing data</h3>
<p class="sub">The indexing sheet has results for only some platforms, so no content guidance can be given for these until their URLs are checked. "Checked" is how many of their posts have an indexed / not-indexed result.</p>
<div class="sc"><table><tr><th>Platform</th><th class="n">Posts, all time</th><th class="n">Posts Oct–Nov</th><th class="n">Checked</th><th class="n">GA4 sessions Oct+Nov</th><th class="n">Sessions per Oct–Nov post</th></tr>${covHtml}</table></div>

<h3>Topic × platform: indexed share (n = checked posts; "·" = fewer than 8)</h3>
<div class="sc"><table>${matHtml}</table></div>

<h2>3. Interlinking suggestions</h2>
<p class="sub">Suggestions only. Nothing is applied and nothing is saved to the proposals table; applying needs human approval. A target is a report page in the same topic, with similar subject words and region, that gets few visits but has Google impressions or posts about it.</p>

<h3>3a. Report page → related report page (on kenresearch.com)</h3>
<div class="sc"><table><tr><th>Add the link on (hub)</th><th>Link to (target)</th><th>Anchor text</th><th class="n">Score</th><th>Why</th></tr>${hubSug.map(sugRow).join('')}</table></div>

<h3>3b. Indexed outside post → related report page</h3>
<p class="sub">Posts that Google already indexes, for reports that bring visits. Adding one link to a related report passes that post's reach to a page that is under-served.</p>
<div class="sc"><table><tr><th>Edit this post</th><th>Link to (target)</th><th>Anchor text</th><th class="n">Score</th><th>Why</th></tr>${postSug.map(sugRow).join('')}</table></div>

<h3>3c. The 20 proposals already in the database</h3>
<div class="sc"><table><tr><th>Platform</th><th>Source post</th><th>Anchor</th><th class="n">Relevance</th><th>Verdict</th></tr>${existing.map(e => `<tr><td>${esc(e.source_platform)}</td><td class="u">${esc(e.source_url)}<br><span class="mu">→ ${esc(String(e.destination_url).split('?')[0])}</span></td><td>${esc(e.anchor_text)}</td><td class="n">${Number(e.relevance).toFixed(2)}</td><td class="${e.v[1]}"><b>${e.v[0]}</b> <span class="mu">${esc(e.v[2])}</span></td></tr>`).join('')}</table></div>

<h2>4. What to do</h2>
<ul>
 <li><b>Concentrate posts.</b> Pick fewer reports and publish each one on 6+ platforms, instead of 1–2 posts on many reports (table 1b).</li>
 <li><b>Choose report topics by demand:</b> topics with the most sessions per report (table 1d) deserve more posts. Check "Google impressions": topics with many impressions and few clicks are where a better page title or a link can win visits.</li>
 <li><b>Do not judge outside platforms by Google ranking yet.</b> Only ${pct(baseRate.i, baseRate.n)} of checked posts are indexed everywhere. Spot-check a few of the "0%" URLs by hand in Google before changing any schedule; the sheet checker is the only source for these numbers.</li>
 <li><b>Fill the indexing gaps.</b> Facebook, Google Sites, X, Telegraph, Instapaper and others have no indexing data (second table in section 2), so there is no content guidance for them beyond their GA4 sessions.</li>
 <li><b>Use the interlinking tables as a worklist.</b> 3b first (posts Google already indexes), then the highest-scoring rows of 3a. Approve by hand; reject the rows marked "Reject" in 3c.</li>
 <li>For a true per-platform view of which report each platform sent visitors to, export GA4 with Landing page × Session source / medium. Today GA4 gives source totals and page totals separately.</li>
</ul>
</main></body></html>`;

const out = `dashboard/strategy-report-${TODAY}.html`;
fs.writeFileSync(out, html);
console.log(out);
console.log('reports', repList.length, '| posted reports', postedReps.length, '| featRows', featRows.length, '| posts', posts.length, '| known', known.length);
console.log('buckets', bucketData.map(b => `${b.label}:${b.n} ours-med ${b.oursMed} all-med ${b.allMed}`).join(' | '));
console.log('platforms', platRows.length, '| hubSug', hubSug.length, '| postSug', postSug.length, '| existing', existing.length);
db.close();
