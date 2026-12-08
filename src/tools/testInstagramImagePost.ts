/**
 * Test posting an Instagram-tab row with a newly generated or verified
 * approved social infographic.
 *
 *   npx tsx src/tools/testInstagramImagePost.ts <rowIndex> [instagramNickname]
 *
 * Example:
 *   npx tsx src/tools/testInstagramImagePost.ts 2
 */
import 'dotenv/config';
import { getSheetRowByIndex } from '../sheets/sheets.js';
import { loginToInstagram, closeInstagramBrowser, getInstagramAccountByNickname } from '../browser/instagram/login.js';
import { postToInstagram } from '../browser/instagram/poster.js';
import { ensureApprovedSocialImage } from '../agents/socialImagePipeline.js';

const rowIndex = parseInt(process.argv[2] || '', 10);
const nickname = process.argv[3] || 'account1';

if (!rowIndex) {
  console.error('Usage: npx tsx src/tools/testInstagramImagePost.ts <rowIndex> [instagramNickname]');
  process.exit(1);
}

(async () => {
  console.log(`\nFetching Instagram row ${rowIndex}...`);
  const row = await getSheetRowByIndex(rowIndex, 'instagram');
  if (!row) {
    console.error(`❌ Row ${rowIndex} not found in Instagram tab`);
    process.exit(1);
  }

  console.log(`   Title      : ${row.title}`);
  console.log(`   Prior image: ${row.imagesUrl || '(none)'}`);

  const caption = row.instagramPost || row.title || '';
  console.log(`\n--- CAPTION (${caption.length} chars) ---\n${caption}\n`);
  const imagePath = await ensureApprovedSocialImage(row, 'instagram');

  const account = getInstagramAccountByNickname(nickname);
  if (!account) {
    console.error(`❌ Instagram account "${nickname}" not found in .accounts/accounts-instagram.json`);
    process.exit(1);
  }

  console.log(`Logging in to Instagram (${account.username})...`);
  let page;
  try {
    page = await loginToInstagram(account);
  } catch (err: any) {
    console.error(`❌ Login failed: ${err.message}`);
    process.exit(1);
  }

  console.log('\nPosting to Instagram with image...\n');
  try {
    const result = await postToInstagram(page, { filePath: imagePath, description: caption });
    console.log('\n✅ Result:', JSON.stringify(result, null, 2));
  } catch (err: any) {
    console.error(`❌ Post failed: ${err.message}`);
  } finally {
    await closeInstagramBrowser();
  }

  process.exit(0);
})();
