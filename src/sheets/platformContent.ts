/**
 * platformContent.ts — the "Platform Content" tab (added 2026-11-25).
 *
 * One tab, one column block per platform (Medium, LinkedIn Pulse, Blogger,
 * HackMD). Blogs for these platforms are generated INTO this tab; the batch
 * runners read their rows from here and write the posted URL + status back to
 * the same row. Every other platform keeps using New Logic / Social Media.
 *
 * Header-driven (column order may change). The tab has no Error column, so a
 * failure is written into "<Platform> Post Status" as "Failed: <reason>".
 *
 * A row is picked when its Article cell has content AND its Posted URL is empty
 * AND its status is empty. Failed/Error rows are NOT retried automatically
 * (that would hammer a broken account every batch): clear the status cell to
 * retry. Set PLATFORM_CONTENT_TAB=0 in .env to fall back to the old sources.
 */

import { google } from 'googleapis';
import 'dotenv/config';
import { MAIN_SHEET_ID } from '../config/sheetIds.js';
import { guardSheetsClient } from '../config/tabGuard.js';
import type { SheetRow } from './sheets.js';

export const PLATFORM_CONTENT_TAB = 'Platform Content';

export type PlatformContentKey = 'medium' | 'linkedinPulse' | 'blogger' | 'hackmd';

interface PlatformCols {
  prefix: string;      // header prefix, e.g. "Medium"
  description: string; // header of the description/search-description column
  article: string;     // header of the article column
}

const PLATFORMS: Record<PlatformContentKey, PlatformCols> = {
  medium:        { prefix: 'Medium',   description: 'Medium SEO Description',      article: 'Medium Article (HTML)' },
  linkedinPulse: { prefix: 'LinkedIn', description: 'LinkedIn Meta Description',   article: 'LinkedIn Article (HTML)' },
  blogger:       { prefix: 'Blogger',  description: 'Blogger Search Description',  article: 'Blogger Article (HTML)' },
  hackmd:        { prefix: 'HackMD',   description: 'HackMD Description',          article: 'HackMD Article (Markdown)' },
};

export function platformContentEnabled(): boolean {
  return (process.env.PLATFORM_CONTENT_TAB ?? '1') !== '0';
}

async function client() {
  let credentials: object;
  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    credentials = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  } else {
    const fs = (await import('fs')).default;
    credentials = JSON.parse(fs.readFileSync('.accounts/google-service-account.json', 'utf8'));
  }
  const auth = new google.auth.GoogleAuth({ credentials, scopes: ['https://www.googleapis.com/auth/spreadsheets'] });
  return guardSheetsClient(google.sheets({ version: 'v4', auth }));
}

function colLetter(idx0: number): string {
  let s = '';
  let n = idx0 + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase();

function findCol(header: string[], name: string): number {
  const want = norm(name);
  return header.findIndex(h => norm(h) === want);
}

/** Rows of this platform's block that are generated and not yet posted. */
export async function getPlatformContentRows(platform: PlatformContentKey, limit: number): Promise<SheetRow[]> {
  const p = PLATFORMS[platform];
  const sheets = await client();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: MAIN_SHEET_ID,
    range: `'${PLATFORM_CONTENT_TAB}'`,
  });
  const values = (res.data.values ?? []) as string[][];
  if (values.length < 2) return [];
  const header = values[0];

  const idx = {
    url:    findCol(header, `${p.prefix} URL`),
    name:   findCol(header, `${p.prefix} Name`),
    title:  findCol(header, `${p.prefix} Title`),
    desc:   findCol(header, p.description),
    seoT:   findCol(header, `${p.prefix} SEO Title`),
    art:    findCol(header, p.article),
    posted: findCol(header, `${p.prefix} Posted URL`),
    status: findCol(header, `${p.prefix} Post Status`),
  };
  const missing = Object.entries(idx).filter(([k, v]) => v < 0 && k !== 'seoT').map(([k]) => k);
  if (missing.length) throw new Error(`"${PLATFORM_CONTENT_TAB}" is missing columns for ${p.prefix}: ${missing.join(', ')}`);

  const cell = (row: string[], i: number) => (i >= 0 ? String(row[i] ?? '').trim() : '');
  const out: SheetRow[] = [];
  for (let r = 1; r < values.length && out.length < limit; r++) {
    const row = values[r];
    if (!cell(row, idx.art)) continue;                 // not generated yet
    if (cell(row, idx.posted) || cell(row, idx.status)) continue; // done, or failed (manual reset)
    const account = cell(row, idx.name);
    out.push({
      rowIndex: r + 1,
      sheetType: 'platformContent',
      title: cell(row, idx.title),
      descriptionTitle: cell(row, idx.title),
      description: cell(row, idx.desc),
      blogSeoTitle: cell(row, idx.seoT),
      blogSeoDescription: cell(row, idx.desc),
      targetUrl: cell(row, idx.url),
      marketValue: '',
      batch: 0,
      date: '',
      name: account,
      newName: account,
      blogContent: cell(row, idx.art),
    } as SheetRow);
  }
  return out;
}

export async function savePlatformContentResult(
  platform: PlatformContentKey,
  rowIndex: number,
  result: { url?: string; status: string; error?: string },
): Promise<void> {
  const p = PLATFORMS[platform];
  const sheets = await client();
  const hdr = await sheets.spreadsheets.values.get({
    spreadsheetId: MAIN_SHEET_ID,
    range: `'${PLATFORM_CONTENT_TAB}'!1:1`,
  });
  const header = (hdr.data.values?.[0] ?? []) as string[];
  const urlCol = findCol(header, `${p.prefix} Posted URL`);
  const statusCol = findCol(header, `${p.prefix} Post Status`);
  if (urlCol < 0 || statusCol < 0) throw new Error(`"${PLATFORM_CONTENT_TAB}": ${p.prefix} Posted URL / Post Status column not found`);

  const ok = norm(result.status) === 'posted';
  const statusText = ok ? 'Posted' : `${result.status}${result.error ? `: ${result.error}` : ''}`.slice(0, 300);

  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId: MAIN_SHEET_ID,
    requestBody: {
      valueInputOption: 'RAW',
      data: [
        { range: `'${PLATFORM_CONTENT_TAB}'!${colLetter(urlCol)}${rowIndex}`,    values: [[ok ? (result.url ?? '') : '']] },
        { range: `'${PLATFORM_CONTENT_TAB}'!${colLetter(statusCol)}${rowIndex}`, values: [[statusText]] },
      ],
    },
  });
  console.log(`   📝 ${PLATFORM_CONTENT_TAB} ${p.prefix} row ${rowIndex}: ${statusText.slice(0, 80)}`);
}
