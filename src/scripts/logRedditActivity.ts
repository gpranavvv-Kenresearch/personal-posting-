/**
 * logRedditActivity.ts — append a Reddit nurture session (from redditSession.ts) to the
 * "Reddit Activity" tab of the main spreadsheet. Creates the tab (header + frozen row) if missing.
 * Never touches the "Reddit" tab or any other tab.
 *
 *   npx tsx src/scripts/logRedditActivity.ts <account> <session-log.json> <scan.json>
 */
import 'dotenv/config';
import fs from 'fs';
import { google } from 'googleapis';
import { MAIN_SHEET_ID } from '../config/sheetIds.js';
import { guardSheetsClient } from '../config/tabGuard.js';

const TAB = 'Reddit Activity';
const HEADERS = ['Date (IST)', 'Time (IST)', 'Account', 'Action', 'Subreddit', 'Post Title', 'Post URL', 'Result', 'Notes'];

const ist = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 5.5 * 3600 * 1000);
  const p = d.toISOString();
  return { date: p.slice(0, 10), time: p.slice(11, 19) };
};

async function main() {
  const [account, logFile, scanFile] = process.argv.slice(2);
  if (!account || !logFile || !scanFile) { console.error('Usage: logRedditActivity.ts <account> <session-log.json> <scan.json>'); process.exit(1); }
  const log: any[] = JSON.parse(fs.readFileSync(logFile, 'utf8'));
  const scan: any[] = JSON.parse(fs.readFileSync(scanFile, 'utf8'));
  const byLink = new Map(scan.map(p => [p.permalink, p]));

  const rows: string[][] = [];
  for (const e of log) {
    if (e.step !== 'upvote' && e.step !== 'comment') continue;
    const p = byLink.get(e.permalink);
    const t = ist(e.at);
    const result = e.ok ? (e.step === 'upvote' ? 'Done' : 'Posted') : 'Not done';
    rows.push([
      t.date, t.time, account, e.step === 'upvote' ? 'Upvote' : 'Comment',
      p?.subreddit ?? '', p?.title ?? '', `https://www.reddit.com${e.permalink}`, result,
      e.ok ? '' : (/ERR_NAME_NOT_RESOLVED/.test(e.why || '') ? 'Network (DNS) dropped; nothing was posted' : (e.why || '').split('\n')[0].slice(0, 200)),
    ]);
  }

  const credentials = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
    ? JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON)
    : JSON.parse(fs.readFileSync('.accounts/google-service-account.json', 'utf8'));
  const auth = new google.auth.GoogleAuth({ credentials, scopes: ['https://www.googleapis.com/auth/spreadsheets'] });
  const sheets = guardSheetsClient(google.sheets({ version: 'v4', auth }));

  const meta = await sheets.spreadsheets.get({ spreadsheetId: MAIN_SHEET_ID });
  let tab = meta.data.sheets?.find(s => s.properties?.title === TAB);
  if (!tab) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: MAIN_SHEET_ID,
      requestBody: { requests: [{ addSheet: { properties: { title: TAB, gridProperties: { frozenRowCount: 1 } } } }] },
    });
    await sheets.spreadsheets.values.update({
      spreadsheetId: MAIN_SHEET_ID, range: `${TAB}!A1`, valueInputOption: 'RAW', requestBody: { values: [HEADERS] },
    });
    console.log(`Created tab "${TAB}".`);
  }

  await sheets.spreadsheets.values.append({
    spreadsheetId: MAIN_SHEET_ID, range: `${TAB}!A:I`, valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS',
    requestBody: { values: rows },
  });
  console.log(`Appended ${rows.length} rows to "${TAB}".`);
}

main().catch(err => { console.error('Failed:', err.message); process.exit(1); });
