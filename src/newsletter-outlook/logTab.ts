/**
 * Single append-only "Newsletter Log" tab shared by the newsletter scripts (daily-batch -> generate -> send).
 *
 * One row per person per day. The row is the proof: it keeps the batch date, the lead, the report ChatGPT used,
 * the exact subject + body ChatGPT generated, when it was generated, and (after sending) the send status + time.
 * Old rows are never deleted or rewritten by a new day; each new batch is appended below the old ones.
 * This module NEVER creates a tab. The tab named by NEWSLETTER_LOG_TAB (default "Newsletter Log") must already exist;
 * on first use its header row is completed (missing columns are appended at the end, existing columns are left as is).
 */
import fs from 'fs';
import { google, sheets_v4 } from 'googleapis';

export const SHEET_ID = '1p_N3zzJbUx-7t8sjuAtbQsHaUfVmYxytQU_gDd2MGwQ';
export const LOG_TAB = process.env.NEWSLETTER_LOG_TAB || 'Newsletter Log';

// 'Batch' holds the batch date (YYYY-MM-DD, IST).
export const HEADERS = ['Batch', 'Industry', 'Name', 'Email', 'Source Row', 'Report URL', 'Sample Report Link', 'Angle', 'Style', 'Status', 'Subject', 'Body', 'Error', 'Generated At', 'Approved', 'Sent At'];
// Column positions are read from the tab's real header row (filled in by loadColumns); defaults = HEADERS order.
export const COL: Record<string, number> = Object.fromEntries(HEADERS.map((h, i) => [h, i]));
export const colLetter = (i: number): string => { let n = i + 1, s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
export const LAST_COL = 'AZ';
export const emptyRow = (): string[] => new Array(Math.max(...Object.values(COL)) + 1).fill('');

// One angle x one subject style = a distinct email for every person in an industry (20 x 5 = 100 combinations).
export const ANGLES = [
  'market-size momentum and the forecast trajectory',
  'the fastest-growing segment and what is driving it',
  'a regional or country hotspot and why it matters now',
  'regulation, policy or compliance tailwinds and headwinds',
  'technology and innovation adoption reshaping the market',
  'cost pressure, supply-chain shifts and margin implications',
  'competitive landscape, consolidation and new entrants',
  'investment appetite, risk and where value is concentrating',
  'shifting consumer preferences and demand patterns',
  'channel mix: retail, foodservice, e-commerce and delivery economics',
  'import/export flows and trade dependencies',
  'pricing power, premiumisation and value-tier trade-offs',
  'sustainability, packaging and ESG pressure',
  'health, wellness and reformulation trends',
  'local manufacturing, capacity expansion and localisation',
  'private label versus branded competition',
  'raw-material volatility and sourcing resilience',
  'urbanisation, income growth and population-driven demand',
  'product innovation, new launches and portfolio gaps',
  'M&A, partnerships and market-entry options for newcomers',
];
export const STYLES = [
  'a statistic-led subject line',
  'a question-style subject line',
  'a contrarian-insight subject line (a surprising observation, no hype)',
  'a trigger-event subject line (what just changed)',
  'a short, plain-spoken subject line under 8 words',
];

export function getSheets(): sheets_v4.Sheets {
  const creds = JSON.parse(fs.readFileSync('.accounts/google-service-account.json', 'utf8'));
  return google.sheets({ version: 'v4', auth: new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets'] }) });
}

export const istDate = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

async function tabTitles(s: sheets_v4.Sheets): Promise<string[]> {
  const meta = await s.spreadsheets.get({ spreadsheetId: SHEET_ID, fields: 'sheets(properties(title))' });
  return meta.data.sheets?.map(x => x.properties!.title as string) ?? [];
}

let columnsLoaded = false;
/** Requires the log tab to exist (never creates it), appends any missing header columns, and maps COL to the real positions. */
export async function ensureLogTab(s: sheets_v4.Sheets): Promise<void> {
  if (columnsLoaded) return;
  if (!(await tabTitles(s)).includes(LOG_TAB)) throw new Error(`Tab "${LOG_TAB}" not found in the newsletter spreadsheet. This code never creates tabs: point NEWSLETTER_LOG_TAB (.env) at an existing tab.`);
  const have: string[] = ((await s.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `'${LOG_TAB}'!1:1` })).data.values?.[0] ?? []).map(h => String(h).trim());
  const norm = (h: string) => h.toLowerCase();
  const missing = HEADERS.filter(h => !have.some(x => norm(x) === norm(h)));
  if (missing.length) {
    await s.spreadsheets.values.update({ spreadsheetId: SHEET_ID, range: `'${LOG_TAB}'!${colLetter(have.length)}1`, valueInputOption: 'RAW', requestBody: { values: [missing] } });
    console.log(`[log] added ${missing.length} column(s) to "${LOG_TAB}": ${missing.join(', ')}`);
    have.push(...missing);
  }
  for (const k of Object.keys(COL)) delete COL[k];
  HEADERS.forEach(h => { COL[h] = have.findIndex(x => norm(x) === norm(h)); });
  columnsLoaded = true;
}

/** All log rows (header excluded) with their 1-based sheet row number. */
export async function readLog(s: sheets_v4.Sheets): Promise<{ r: string[]; row: number }[]> {
  await ensureLogTab(s);
  const rows = (await s.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `'${LOG_TAB}'!A1:${LAST_COL}` })).data.values ?? [];
  return rows.slice(1).map((r, i) => ({ r: r as string[], row: i + 2 }));
}

export const cell = (r: string[], h: string) => String(r[COL[h]] ?? '');

export async function appendLogRows(s: sheets_v4.Sheets, values: (string | number)[][]): Promise<void> {
  await s.spreadsheets.values.append({ spreadsheetId: SHEET_ID, range: `'${LOG_TAB}'!A:${LAST_COL}`, valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS', requestBody: { values } });
}

export async function updateLogRow(s: sheets_v4.Sheets, row: number, cells: Record<string, string>): Promise<void> {
  await s.spreadsheets.values.batchUpdate({
    spreadsheetId: SHEET_ID,
    requestBody: { valueInputOption: 'RAW', data: Object.entries(cells).map(([h, v]) => ({ range: `'${LOG_TAB}'!${colLetter(COL[h])}${row}`, values: [[v.slice(0, 49000)]] })) },
  });
}

/**
 * Every email already handled = any row in the log tab (any day, any status). The older tabs from before the log
 * ("Newsletter Sends", "Newsletter Draft Sends", "Batch ...") are deliberately NOT read any more: those 11 Oct
 * recipients are meant to be emailed again. Use the lead sheet's Contacted column to hold anyone back.
 */
export async function handledEmails(s: sheets_v4.Sheets): Promise<Set<string>> {
  const out = new Set<string>();
  (await readLog(s)).forEach(x => { const e = cell(x.r, 'Email').trim().toLowerCase(); if (e) out.add(e); });
  return out;
}
