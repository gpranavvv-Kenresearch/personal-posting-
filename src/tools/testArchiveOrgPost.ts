/**
 * Test-upload a PDF to archive.org with a saved session.
 * Usage: npx tsx src/tools/testArchiveOrgPost.ts <pdfPath> <nickname> ["Title"] ["Description"]
 */
import { loginToArchiveOrg, closeArchiveOrgBrowser } from '../browser/archiveorg/login.js';
import { postToArchiveOrg } from '../browser/archiveorg/poster.js';

const [pdfPath, nickname, title = 'Test upload', description = 'Test upload description.'] = process.argv.slice(2);
if (!pdfPath || !nickname) {
  console.error('Usage: npx tsx src/tools/testArchiveOrgPost.ts <pdfPath> <nickname> ["Title"] ["Description"]');
  process.exit(1);
}

(async () => {
  try {
    const page = await loginToArchiveOrg({ nickname });
    const result = await postToArchiveOrg(page, { filePath: pdfPath, title, description });
    console.log('Result:', result);
  } catch (err: any) {
    console.error('Failed:', err.message);
    process.exitCode = 1;
  } finally {
    await closeArchiveOrgBrowser().catch(() => {});
  }
})();
