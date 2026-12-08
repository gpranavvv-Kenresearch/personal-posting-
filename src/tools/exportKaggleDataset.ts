/**
 * exportKaggleDataset.ts — build a CSV of our generated blogs for a Kaggle dataset.
 *
 *   node --import=tsx src/tools/exportKaggleDataset.ts
 *
 * Reads the "New Logic" tab READ-ONLY (column "Blog Content" = the generated blog),
 * writes files into exports/kaggle-blogs/. Nothing is uploaded anywhere; upload is manual.
 *
 * Cleaning: HTML -> plain text, emails / phone numbers / non-Ken Research URLs removed,
 * short or empty blogs dropped. No contact data is exported.
 */

import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { MAIN_SHEET_ID } from '../config/sheetIds.js';
import { createReadOnlySheets } from '../config/readOnlySheets.js';
import { slugInfo } from './reportTopics.js';

const OUT_DIR = 'exports/kaggle-blogs';
const MIN_WORDS = 300;

function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|h[1-6]|li|tr|table|ul|ol|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<\/t[dh]>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&ndash;|&mdash;/g, '-')
    .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Remove personal contact data and links to anything other than kenresearch.com. */
function scrub(text: string): { text: string; removed: number; emails: number; phones: number; links: number } {
  const n = { emails: 0, phones: 0, links: 0 };
  const sub = (re: RegExp, key: keyof typeof n) => { text = text.replace(re, () => { n[key]++; return ''; }); };
  sub(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, 'emails');
  // phone numbers only in phone-like shapes, so tables of figures ("12.5 14.2 16.8") are untouched
  sub(/\+\d{1,3}[\s-]?\(?\d{2,5}\)?[\s-]?\d{3,5}[\s-]?\d{3,5}/g, 'phones');
  sub(/\(\d{3}\)\s?\d{3}[-\s]\d{4}/g, 'phones');
  sub(/\b\d{3}[-\s]\d{3}[-\s]\d{4}\b/g, 'phones');
  sub(/https?:\/\/(?!(?:www\.)?kenresearch\.com)[^\s)>\]]+/gi, 'links');
  const clean = text.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { text: clean, removed: n.emails + n.phones + n.links, ...n };
}

const csvCell = (v: unknown) => {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const wc = (t: string) => (t.match(/\S+/g) ?? []).length;
function isoDate(v: string): string {
  const t = Date.parse(String(v ?? '').trim());
  return Number.isFinite(t) && t > Date.parse('2024-01-01') ? new Date(t).toISOString().slice(0, 10) : '';
}

async function main(): Promise<void> {
const ro: any = await createReadOnlySheets({ log: () => {} });
  const rows: string[][] = await ro.getValues(MAIN_SHEET_ID, `'New Logic'!A:BZ`);
  const H = (rows[0] ?? []).map(x => String(x).trim().toLowerCase());
  const col = (name: string) => H.indexOf(name.toLowerCase());
  const cReport = col('Target URL'), cRepTitle = col('Report Title'), cTitle = col('Title'), cDesc = col('Description'), cBlog = col('Blog Content');
  const platCols = [col('Blog Platform 1'), col('Blog Platform 2'), col('Blog Platform 3')];
  const dateCols = [col('Last Posted Blog Platform 1'), col('Last Posted Blog Platform 2'), col('Last Posted Blog Platform 3'), col('Last Posted Blog')];
  if ([cReport, cTitle, cBlog].some(i => i < 0)) throw new Error('Expected columns Target URL / Title / Blog Content not found in "New Logic"');
  
  interface Row { title: string; reportTitle: string; url: string; desc: string; sector: string; region: string; platforms: string; date: string; words: number; content: string }
  const out: Row[] = [];
  const seen = new Set<string>();
  const tally = { emails: 0, phones: 0, links: 0 };
  let dropped = { short: 0, noTitle: 0, dup: 0 }, scrubbed = 0;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const raw = String(r[cBlog] ?? '');
    if (raw.length < 500) continue;
    const title = String(r[cTitle] ?? '').trim();
    const url = String(r[cReport] ?? '').trim();
    if (!title || !/^https?:\/\/(www\.)?kenresearch\.com\//i.test(url)) { dropped.noTitle++; continue; }
    const key = title.toLowerCase();
    if (seen.has(key)) { dropped.dup++; continue; }
    const sc = scrub(htmlToText(raw));
    const words = wc(sc.text);
    if (words < MIN_WORDS) { dropped.short++; continue; }
    seen.add(key); scrubbed += sc.removed; tally.emails += sc.emails; tally.phones += sc.phones; tally.links += sc.links;
    const info = slugInfo(url.replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase());
    const platforms = [...new Set(platCols.map(c => (c >= 0 ? String(r[c] ?? '').trim() : '')).filter(Boolean))].join('; ');
    const dates = dateCols.map(c => (c >= 0 ? isoDate(r[c] ?? '') : '')).filter(Boolean).sort();
    out.push({
      title, reportTitle: String(r[cRepTitle] ?? '').trim(), url, desc: scrub(String(r[cDesc] ?? '')).text.slice(0, 400),
      sector: info.sector, region: info.region, platforms, date: dates[0] ?? '', words, content: sc.text,
    });
  }
  out.sort((a, b) => a.title.localeCompare(b.title));
  
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const header = ['blog_title', 'report_title', 'report_url', 'meta_description', 'topic', 'region', 'platforms_posted', 'first_posted_date', 'word_count', 'content'];
  const csv = '﻿' + [header.join(','), ...out.map(r => [r.title, r.reportTitle, r.url, r.desc, r.sector, r.region, r.platforms, r.date, r.words, r.content].map(csvCell).join(','))].join('\r\n');
  fs.writeFileSync(path.join(OUT_DIR, 'ken_research_market_blogs.csv'), csv, 'utf8');
  
  const bySector = new Map<string, number>(); for (const r of out) bySector.set(r.sector, (bySector.get(r.sector) ?? 0) + 1);
  const topics = [...bySector.entries()].sort((a, b) => b[1] - a[1]);
  const totalWords = out.reduce((s, r) => s + r.words, 0);
  const dates = out.map(r => r.date).filter(Boolean).sort();
  
  fs.writeFileSync(path.join(OUT_DIR, 'dataset-metadata.json'), JSON.stringify({
    title: 'Market Research Blogs: Industry and Regional Analysis',
    id: 'REPLACE_WITH_YOUR_KAGGLE_USERNAME/market-research-blogs-industry-regional',
    licenses: [{ name: 'CC-BY-4.0' }],
    subtitle: `${out.length} long-form market research blog articles across ${topics.length} industries and many regions, as plain text.`,
    keywords: ['nlp', 'text-data', 'market-research', 'business', 'industry', 'text-classification', 'topic-modeling'],
  }, null, 2), 'utf8');
  
  const desc = `# Market Research Blogs: Industry and Regional Analysis
  
  ${out.length} long-form blog articles on industry and regional market analysis, written by Ken Research (https://www.kenresearch.com), as plain text with metadata. About ${Math.round(totalWords / 1000)}k words in total (${Math.round(totalWords / Math.max(1, out.length))} words per article on average).
  
  ## What is in it
  Each row is one article about a market (for example "Vietnam plant-based beverages market"). The articles cover ${topics.length} topic groups, from technology and healthcare to food, energy, finance and industrials, across many countries and regions.
  
  ## Columns
  | Column | Description |
  |---|---|
  | blog_title | Title of the article |
  | report_title | Title of the full market report the article is about |
  | report_url | Page on kenresearch.com for that report |
  | meta_description | Short summary written for search results |
  | topic | Industry group, read from the report name by keyword (approximate) |
  | region | Country or region named in the report (approximate; "Not stated" if none) |
  | platforms_posted | Publishing platforms the article was posted to |
  | first_posted_date | Earliest posting date found (YYYY-MM-DD), blank if unknown |
  | word_count | Words in the cleaned text |
  | content | Full article as plain text (HTML removed) |
  
  ## Possible uses
  Topic modelling, text classification by industry or region, summarisation, keyword extraction, readability and style analysis, and training small domain-specific language models.
  
  ## Cleaning
  HTML tags were removed, and email addresses, phone numbers and links to other sites were deleted. Articles under ${MIN_WORDS} words and duplicate titles were dropped. The topic and region columns are keyword guesses from the report URL, so expect some errors.
  
  ## Notes
  - Figures and forecasts in the articles are not audited statistics, so do not use them as a source for investment decisions.
  - There is no engagement data (views, likes, comments).
  
  ## Topic mix
  ${topics.map(([k, n]) => `- ${k}: ${n}`).join('\n')}
  
  ## License and credit
  CC BY 4.0. You may use and share it with credit to Ken Research (https://www.kenresearch.com).
  
  Date range of first-posted dates: ${dates[0] ?? 'n/a'} to ${dates[dates.length - 1] ?? 'n/a'}.
  `;
  fs.writeFileSync(path.join(OUT_DIR, 'KAGGLE_DESCRIPTION.md'), desc, 'utf8');
  
  console.log(`blogs exported: ${out.length} | words: ${totalWords} | dropped: short ${dropped.short}, bad title/url ${dropped.noTitle}, duplicate ${dropped.dup} | removed: ${tally.emails} emails, ${tally.phones} phones, ${tally.links} outside links`);
  console.log('topics:', topics.map(([k, n]) => `${k}=${n}`).join(', '));
  console.log('size KB:', Math.round(fs.statSync(path.join(OUT_DIR, 'ken_research_market_blogs.csv')).size / 1024));
  
}
main().catch(e => { console.error(e); process.exit(1); });
