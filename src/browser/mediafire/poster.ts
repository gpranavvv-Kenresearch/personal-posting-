/**
 * mediafire/poster.ts — Upload a PDF to MediaFire and get the shareable link.
 * Expects an already-logged-in page from loginToMediaFire().
 *
 * Flow given directly by the user (2026-10-03), selectors taken from the
 * pasted DOM — not yet confirmed against an authenticated live run:
 *   1. Open https://app.mediafire.com/folder/myfiles and click the
 *      "UPLOAD" button (button[aria-label="Upload files"]).
 *   2. A "Select Files to Upload" popup opens. It has NO second "Upload
 *      files" button (confirmed live 2026-10-03 — the pasted HTML for the
 *      2nd click was the same button as the 1st); the control that opens the
 *      file chooser is "Add file" inside the popup. The filechooser listener
 *      is registered BEFORE that click so Playwright satisfies it
 *      programmatically — no OS folder window ever opens.
 *   3. Wait 5s, click the popup's "UPLOAD" (button[aria-label="Start upload"]).
 *   4. Wait 5s, click "Copy Link" (span.text-link) and read the clipboard.
 *   5. If the clipboard holds https://www.mediafire.com/file/<id>/<name>/file
 *      → done. Otherwise wait 5s and click Copy Link once more; if still
 *      nothing, return whatever URL the browser is on.
 *
 * No title/description field has been identified, so the UTM target URL has
 * nowhere to go on MediaFire. Which "Blog URL N" column the result is saved
 * to is decided later, at batch-runner wiring time.
 */
import { Page } from 'playwright';
import path from 'path';
import fs from 'fs';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

const MYFILES_URL = 'https://app.mediafire.com/folder/myfiles';
const UPLOAD_BTN_SEL = 'button[aria-label="Upload files"]';
const ADD_FILE_SEL = String.raw`text=/^\s*Add file\s*$/`;
const START_UPLOAD_BTN_SEL = 'button[aria-label="Start upload"]';
const COPY_LINK_SEL = 'span.text-link:has-text("Copy Link")';
const FILE_URL_RE = /^https?:\/\/(www\.)?mediafire\.com\/file\//i;

// Native DOM .click() on a genuinely visible match (first or last) — same
// approach as the 4shared/velog posters, immune to occluded/duplicate nodes.
async function clickVisible(page: Page, selector: string, which: 'first' | 'last' = 'first', timeout = 15000): Promise<void> {
  const locator = page.locator(selector);
  await locator.first().waitFor({ state: 'attached', timeout });
  const count = await locator.count();
  const order = Array.from({ length: count }, (_, i) => (which === 'first' ? i : count - 1 - i));
  for (const i of order) {
    const candidate = locator.nth(i);
    if (!(await candidate.isVisible().catch(() => false))) continue;
    await candidate.evaluate((el: HTMLElement) => el.click());
    return;
  }
  throw new Error(`Found ${count} match(es) for "${selector}" but none were visible on screen`);
}

// Copy Link writes to the clipboard, which the browser only allows from a
// TRUSTED user gesture — a native el.click() (untrusted) copies nothing, so
// this must be a real Playwright click (confirmed live 2026-10-03).
async function copyLinkAndRead(page: Page): Promise<string> {
  const btn = page.locator(COPY_LINK_SEL).first();
  await btn.waitFor({ state: 'visible', timeout: 30000 });
  await btn.click();
  await sleep(1000);
  return (await page.evaluate(() => navigator.clipboard.readText()).catch(() => null))?.trim() ?? '';
}

export interface MediaFirePostResult {
  success: true;
  postUrl: string;
  postedAt: Date;
}

export async function postToMediaFire(page: Page, filePath: string): Promise<MediaFirePostResult> {
  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }

  console.log('   Navigating to MediaFire My Files...');
  await page.goto(MYFILES_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await sleep(4000);

  console.log('   Clicking "Upload"...');
  await clickVisible(page, UPLOAD_BTN_SEL, 'first');
  await sleep(2000);

  // "Add file" inside the popup opens the (intercepted) file chooser.
  console.log('   Clicking "Add file" in the popup (file chooser intercepted)...');
  await page.locator(START_UPLOAD_BTN_SEL).first().waitFor({ state: 'attached', timeout: 15000 });
  const [fileChooser] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 15000 }),
    clickVisible(page, ADD_FILE_SEL, 'first'),
  ]);
  await fileChooser.setFiles(filePath);
  console.log(`   File selected: ${path.basename(filePath)}`);

  console.log('   Waiting 5s, then starting the upload...');
  await sleep(5000);
  await clickVisible(page, START_UPLOAD_BTN_SEL, 'first', 15000);

  console.log('   Waiting 5s, then for the upload to complete...');
  await sleep(5000);
  // Copy Link is clickable while the file is still "Verifying" but the link
  // isn't final yet — wait for the dialog's "Upload Completed" state first.
  await page.getByText('Upload Completed').first().waitFor({ state: 'visible', timeout: 120000 })
    .catch(() => console.warn('   ⚠️ "Upload Completed" never appeared — trying Copy Link anyway.'));

  console.log('   Clicking "Copy Link"...');
  let link = await copyLinkAndRead(page);

  if (!FILE_URL_RE.test(link)) {
    console.log('   No MediaFire file link yet — waiting 5s and retrying Copy Link...');
    await sleep(5000);
    link = await copyLinkAndRead(page).catch(() => '');
  }

  let postUrl: string;
  if (FILE_URL_RE.test(link)) {
    postUrl = link;
  } else {
    postUrl = page.url();
    console.warn(`   ⚠️ Clipboard never held a /file/ link — returning the browser URL: ${postUrl}`);
  }

  console.log(`   ✅ MediaFire link: ${postUrl}`);
  return { success: true, postUrl, postedAt: new Date() };
}
