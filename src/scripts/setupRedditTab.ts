/**
 * setupRedditTab.ts — One-time setup script
 *
 * Creates the "Reddit" tab (if it doesn't already exist) on the shared
 * spreadsheet, writes the header row, freezes it, and adds dropdowns.
 *
 *   npx tsx src/scripts/setupRedditTab.ts
 *
 * One row = one Reddit post (planned or posted). The tab tracks which account
 * posted, which account posts next, for which report URL, and when.
 *
 * Safe to re-run: if the tab already exists it only rewrites the header row
 * and the dropdowns. It never touches data rows.
 *
 * Deliberately NOT tracked: upvote or comment accounts. Our accounts do not
 * vote on or comment under each other's posts (see docs/REDDIT-RULEBOOK.md).
 */

import 'dotenv/config';
import fs from 'fs';
import { google } from 'googleapis';
import { MAIN_SHEET_ID } from '../config/sheetIds.js';
import { guardSheetsClient } from '../config/tabGuard.js';

const SPREADSHEET_ID = MAIN_SHEET_ID;
const SHEET_NAME = 'Reddit';

const HEADERS = [
  // Identity and order
  'Post ID', 'Sequence', 'Status',
  // Schedule
  'Planned Date', 'Posted At (IST)', 'Gap Days',
  // Which account
  'Account', 'Reddit Username', 'Previous Account', 'Next Account',
  // Where
  'Subreddit', 'Rules Checked On', 'Links Allowed',
  // What
  'Post Type', 'Report Title', 'Report URL', 'Tracked URL (UTM)',
  'Post Title', 'Post Body', 'Disclosure Included',
  // Review
  'Reviewed By', 'Reviewed On',
  // Result
  'Reddit Post URL', 'Visible In Private Window',
  // Source comment (posted by the same account, only where links are allowed)
  'Source Comment Posted', 'Source Comment URL', 'Source Comment At (IST)',
  // Removal
  'Removed', 'Removal Reason', 'Removed At',
  // Performance
  'Upvotes 24h', 'Comments 24h', 'Upvotes 7d', 'Comments 7d', 'Live After 7d',
  // Misc
  'Error', 'Notes',
];

const DROPDOWNS: Record<string, string[]> = {
  'Status': ['Planned', 'Drafted', 'Reviewed', 'Posted', 'Removed', 'Failed', 'Skipped'],
  'Links Allowed': ['Yes', 'No', 'Unknown'],
  'Post Type': ['Ken data', 'Official data', 'Discussion'],
  'Disclosure Included': ['Yes', 'No', 'Not needed'],
  'Visible In Private Window': ['Yes', 'No', 'Not checked'],
  'Source Comment Posted': ['Yes', 'No', 'Not planned'],
  'Removed': ['No', 'Yes'],
  'Live After 7d': ['Yes', 'No', 'Pending'],
};

const WIDTHS: Record<string, number> = {
  'Post Title': 360, 'Post Body': 420, 'Report URL': 280, 'Tracked URL (UTM)': 320,
  'Reddit Post URL': 280, 'Source Comment URL': 280, 'Report Title': 260,
  'Removal Reason': 240, 'Error': 220, 'Notes': 260,
};

async function main() {
  let credentials: object;
  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    credentials = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  } else {
    credentials = JSON.parse(fs.readFileSync('.accounts/google-service-account.json', 'utf8'));
  }

  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  const sheets = guardSheetsClient(google.sheets({ version: 'v4', auth }));

  const meta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID });
  let existing = meta.data.sheets?.find(s => s.properties?.title === SHEET_NAME);

  if (!existing) {
    console.log(`Creating "${SHEET_NAME}" tab...`);
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SPREADSHEET_ID,
      requestBody: { requests: [{ addSheet: { properties: { title: SHEET_NAME, gridProperties: { frozenRowCount: 1 } } } }] },
    });
    const again = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID });
    existing = again.data.sheets?.find(s => s.properties?.title === SHEET_NAME);
    console.log('Tab created.');
  } else {
    console.log(`"${SHEET_NAME}" tab already exists. Only updating the header row and dropdowns.`);
  }
  const sheetId = existing?.properties?.sheetId;
  if (sheetId === undefined || sheetId === null) throw new Error('Could not resolve the Reddit tab sheetId');

  await sheets.spreadsheets.values.update({
    spreadsheetId: SPREADSHEET_ID,
    range: `${SHEET_NAME}!A1`,
    valueInputOption: 'RAW',
    requestBody: { values: [HEADERS] },
  });

  const requests: any[] = [
    { updateSheetProperties: { properties: { sheetId, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
    {
      repeatCell: {
        range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
        cell: { userEnteredFormat: { textFormat: { bold: true }, backgroundColor: { red: 0.9, green: 0.93, blue: 0.98 }, wrapStrategy: 'WRAP' } },
        fields: 'userEnteredFormat(textFormat,backgroundColor,wrapStrategy)',
      },
    },
  ];

  HEADERS.forEach((h, i) => {
    if (WIDTHS[h]) {
      requests.push({
        updateDimensionProperties: {
          range: { sheetId, dimension: 'COLUMNS', startIndex: i, endIndex: i + 1 },
          properties: { pixelSize: WIDTHS[h] },
          fields: 'pixelSize',
        },
      });
    }
    const options = DROPDOWNS[h];
    if (options) {
      requests.push({
        setDataValidation: {
          range: { sheetId, startRowIndex: 1, endRowIndex: 2000, startColumnIndex: i, endColumnIndex: i + 1 },
          rule: {
            condition: { type: 'ONE_OF_LIST', values: options.map(v => ({ userEnteredValue: v })) },
            showCustomUi: true,
            strict: false,
          },
        },
      });
    }
  });

  await sheets.spreadsheets.batchUpdate({ spreadsheetId: SPREADSHEET_ID, requestBody: { requests } });

  console.log(`✅ Header row written (${HEADERS.length} columns), header frozen, ${Object.keys(DROPDOWNS).length} dropdown columns added.`);
  console.log('Add one row per post. Leave rows blank until a post is planned.');
}

main().catch(err => {
  console.error('❌ Setup failed:', err.message);
  process.exit(1);
});
