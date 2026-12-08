/**
 * Test posting an X-tab row with its existing image and X Post text.
 *
 *   npx tsx src/tools/testXImagePost.ts <rowIndex> [accountHandle]
 *
 * Example:
 *   npx tsx src/tools/testXImagePost.ts 2 pranav
 */
import 'dotenv/config';
import { getSheetRowByIndex } from '../sheets/sheets.js';
import { runXAgent } from '../agents/xAgentNew.js';
import { closeBrowser } from '../browser/twitter/login.js';
import fs from 'node:fs';

const rowIndex = parseInt(process.argv[2] || '', 10);

if (!rowIndex) {
  console.error('Usage: npx tsx src/tools/testXImagePost.ts <rowIndex> [accountHandle]');
  process.exit(1);
}

(async () => {
  console.log(`\nFetching X row ${rowIndex}...`);
  const row = await getSheetRowByIndex(rowIndex, 'x');
  if (!row) {
    console.error(`❌ Row ${rowIndex} not found in X tab`);
    process.exit(1);
  }

  console.log(`   Title      : ${row.title}`);
  console.log(`   Prior image: ${row.imagesUrl || '(none)'}`);
  console.log(`   X Post     : ${(row.xPost || '').slice(0, 80)}`);

  const tweetText = row.xPost?.trim() || '';
  if (!tweetText) {
    console.error('❌ X Post is empty for this row.');
    process.exit(1);
  }

  const imagePath = row.socialPostImagePath?.trim() && fs.existsSync(row.socialPostImagePath)
    ? row.socialPostImagePath.trim()
    : row.imagesUrl?.trim();
  if (!imagePath) {
    console.error('❌ Existing image is missing for this row.');
    process.exit(1);
  }

  const accountHandle = process.argv[3] || row.name;
  console.log(`\nPosting to X (@${accountHandle}) with image...\n`);
  const result = await runXAgent({ tweetText, accountHandle, imagePath });
  console.log('\n✅ Result:', JSON.stringify(result, null, 2));
  await closeBrowser().catch(() => {});
  process.exit(result.success ? 0 : 1);
})();
