/**
 * Run X (Twitter) posting for specific rows by sheet index.
 * Mirrors runLinkedinRows.ts, but for X — generates content if the row's X
 * Post cell is empty, then posts live via the real production X agent.
 *   npx tsx src/tools/runXRows.ts 703
 */
import 'dotenv/config';
import { getSheetRowByIndex, savePlatformColumnResult } from '../sheets/sheets.js';
import { runXAgent } from '../agents/xAgentNew.js';
import { closeBrowser } from '../browser/twitter/login.js';
import fs from 'node:fs';

const rowIndexes = process.argv.slice(2).map(n => parseInt(n, 10));

if (rowIndexes.length === 0) {
  console.error('Usage: npx tsx src/tools/runXRows.ts <row1> [row2] ...');
  process.exit(1);
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

(async () => {
  console.log(`\nFetching social sheet rows: ${rowIndexes.join(', ')}...`);

  const rows = [];
  for (const idx of rowIndexes) {
    const row = await getSheetRowByIndex(idx, 'x');
    if (!row) {
      console.warn(`⚠️  Row ${idx} not found — skipping`);
      continue;
    }
    console.log(`   [${idx}] account: ${row.name} | xPost: ${row.xPost ? row.xPost.slice(0, 60) + '...' : '(empty)'}`);
    rows.push({ idx, row });
  }

  if (rows.length === 0) {
    console.error('❌ No valid rows found');
    process.exit(1);
  }

  const results = [];

  for (const { idx, row } of rows) {
    const nickname = row.name;
    const tweetText = row.xPost?.trim() || '';
    if (!tweetText) {
      console.log(`   ⏭ Row ${idx}: X Post is empty`);
      results.push({ idx, nickname, success: false, skipped: true, error: 'X Post is empty' });
      continue;
    }

    const imagePath = row.socialPostImagePath?.trim() && fs.existsSync(row.socialPostImagePath)
      ? row.socialPostImagePath.trim()
      : row.imagesUrl?.trim();
    if (!imagePath) {
      console.log(`   ⏭ Row ${idx}: existing image is missing`);
      results.push({ idx, nickname, success: false, skipped: true, error: 'Existing image is missing' });
      continue;
    }

    console.log(`\n[Row ${idx}] Posting as ${nickname}...`);

    try {
      const result = await runXAgent({ tweetText, accountHandle: nickname, imagePath });
      if (!result.success && result.error?.startsWith('X_SESSION_NOT_AUTHENTICATED:')) {
        console.log(`   ⏭ Row ${idx}: saved X Chrome profile is not logged in`);
        results.push({ idx, nickname, success: false, skipped: true, error: result.error });
        continue;
      }
      if (!result.success) {
        throw new Error(result.error || 'Post failed');
      }

      console.log(`   ✅ Posted: ${result.tweetUrl || '(no url)'}`);

      await savePlatformColumnResult(idx, 'X', {
        url: result.tweetUrl || '',
        status: 'Posted',
        batch: 'Manual',
        post: tweetText,
      });
      console.log(`   ✅ Sheet updated`);
      results.push({ idx, nickname, success: true, postUrl: result.tweetUrl });
    } catch (err: any) {
      console.error(`   ❌ Row ${idx} failed: ${err.message}`);
      await savePlatformColumnResult(idx, 'X', {
        url: '',
        status: 'Failed',
        error: err.message,
        batch: 'Manual',
        post: tweetText,
      }).catch(() => {});
      results.push({ idx, nickname, success: false, error: err.message });
    }

    await sleep(2000);
  }

  console.log('\n=== Summary ===');
  console.log(JSON.stringify(results, null, 2));
  await closeBrowser().catch(() => {});
  process.exit(0);
})();
