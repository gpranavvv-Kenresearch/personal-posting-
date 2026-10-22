/**
 * Test-upload a PDF to MediaFire with a saved session.
 * Usage: npx tsx src/tools/testMediafirePost.ts <pdfPath> [nickname]
 */
import { loginToMediaFire, closeMediaFireBrowser } from '../browser/mediafire/login.js';
import { postToMediaFire } from '../browser/mediafire/poster.js';

const [pdfPath, nickname] = process.argv.slice(2);
if (!pdfPath) {
  console.error('Usage: npx tsx src/tools/testMediafirePost.ts <pdfPath> [nickname]');
  process.exit(1);
}

(async () => {
  try {
    const page = await loginToMediaFire({ nickname });
    const result = await postToMediaFire(page, pdfPath);
    console.log('Result:', result);
  } catch (err: any) {
    console.error('Failed:', err.message);
    process.exitCode = 1;
  } finally {
    await closeMediaFireBrowser().catch(() => {});
  }
})();
