/** Read-only schema check for every active individual platform tab. */
import fs from 'node:fs';
import { google } from 'googleapis';
import 'dotenv/config';
import { MAIN_SHEET_ID } from '../config/sheetIds.js';
import { INDIVIDUAL_PLATFORM_TABS } from '../sheets/individualPlatformSheets.js';

async function main(): Promise<void> {
  const credentials = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
    ? JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON)
    : JSON.parse(fs.readFileSync('.accounts/google-service-account.json', 'utf8'));
  const auth = new google.auth.GoogleAuth({ credentials, scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] });
  const sheets = google.sheets({ version: 'v4', auth });

  const ranges = Object.values(INDIVIDUAL_PLATFORM_TABS).map(config => `'${config.tab.replace(/'/g, "''")}'!1:1`);
  const response = await sheets.spreadsheets.values.batchGet({ spreadsheetId: MAIN_SHEET_ID, ranges });

  let failures = 0;
  Object.entries(INDIVIDUAL_PLATFORM_TABS).forEach(([key, config], index) => {
    const headers = new Set(((response.data.valueRanges?.[index]?.values?.[0] ?? []) as string[]).map(value => value.trim().toLowerCase()));
    const expected = [
      'Report Title', 'Report URL', 'Name', config.lastPosted, config.batch,
      config.postedUrl, config.status, config.error,
      config.title, config.description, config.seoTitle, config.seoDescription,
      config.content, config.image, config.localImage, config.pdfPath,
    ].filter((value): value is string => Boolean(value));
    const missing = expected.filter(header => !headers.has(header.toLowerCase()));
    if (missing.length > 0) {
      failures++;
      console.error(`❌ ${key} -> ${config.tab}: missing ${missing.join(', ')}`);
    } else {
      console.log(`✅ ${key} -> ${config.tab}: ${headers.size} headers mapped`);
    }
  });

  if (failures > 0) {
    console.error(`\n${failures} platform tab(s) failed schema validation.`);
    process.exitCode = 1;
    return;
  }
  console.log(`\nAll ${Object.keys(INDIVIDUAL_PLATFORM_TABS).length} active platform tabs are mapped correctly.`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
