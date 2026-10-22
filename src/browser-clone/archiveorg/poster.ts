/**
 * archiveorg/poster.ts — Upload a PDF to the Internet Archive and get the item link.
 * Expects an already-logged-in page from loginToArchiveOrg().
 *
 * Flow given directly by the user (2026-10-03), selectors taken from the
 * pasted DOM — NOT yet confirmed against an authenticated live run (the
 * logged-out upload page shows no uploader to inspect):
 *   1. Click the header "Upload" link (a.upload → https://archive.org/upload).
 *   2. Attach the PDF. The file input is set directly (no OS dialog opens);
 *      a filechooser is only used as a fallback if no <input type=file> shows up.
 *   3. Click the description placeholder (span#description); this reveals a
 *      WYSIWYG editor in an iframe — click into its body, then type.
 *   4. Click the keywords field (span#subjects → input[aria-label="Edit
 *      Subject Tags"]) and type the keywords (comma-separated).
 *   5. Click "Upload and Create Your Item" (#upload_button).
 *   6. Poll the address bar every 5s until it becomes
 *      https://archive.org/details/<identifier> and return that URL.
 *
 * The title is set in the "Item Title" field (span#page_title, defaults to the
 * file name) and, per the script's "write the title" after the keywords step,
 * also typed into the Subject Tags field (comma-separated with any extra
 * keywords).
 */
import { Page } from 'playwright';
import path from 'path';
import fs from 'fs';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

const UPLOAD_PAGE_URL = 'https://archive.org/upload';
const DETAILS_URL_RE = /^https?:\/\/archive\.org\/details\/[^/?#]+/i;
const POLL_MS = 5000;
const POLL_TIMEOUT_MS = 15 * 60 * 1000;

// Real Playwright click on the first VISIBLE match (the pasted DOM has
// several elements sharing id="description", so a bare #description is
// ambiguous).
async function clickVisible(page: Page, selector: string, timeout = 20000): Promise<void> {
  const locator = page.locator(selector);
  await locator.first().waitFor({ state: 'attached', timeout });
  const count = await locator.count();
  for (let i = 0; i < count; i++) {
    const c = locator.nth(i);
    if (await c.isVisible().catch(() => false)) { await c.click(); return; }
  }
  throw new Error(`Found ${count} match(es) for "${selector}" but none were visible on screen`);
}

export interface ArchiveOrgPostParams {
  filePath: string;
  title: string;
  description: string;
  keywords?: string[];
}

export interface ArchiveOrgPostResult {
  success: true;
  postUrl: string;
  postedAt: Date;
}

export async function postToArchiveOrg(page: Page, params: ArchiveOrgPostParams): Promise<ArchiveOrgPostResult> {
  const { filePath, title, description } = params;
  if (!fs.existsSync(filePath)) throw new Error(`File not found: ${filePath}`);

  console.log('   Opening archive.org and clicking "Upload"...');
  await page.goto('https://archive.org/', { waitUntil: 'load', timeout: 40000 });
  await sleep(2000);
  await clickVisible(page, 'a.upload[href="/upload"]').catch(async () => {
    await page.goto(UPLOAD_PAGE_URL, { waitUntil: 'load', timeout: 40000 });
  });
  await page.waitForURL(/archive\.org\/upload/, { timeout: 20000 }).catch(() => {});
  await sleep(3000);

  console.log('   Attaching the PDF (no OS dialog)...');
  const fileInput = page.locator('input[type="file"]').first();
  if (await fileInput.count().then(n => n > 0).catch(() => false)) {
    await fileInput.setInputFiles(filePath);
  } else {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 15000 }),
      clickVisible(page, 'button:has-text("Choose files"), button:has-text("Choose files to upload"), .upload-button, [class*="choose"]'),
    ]);
    await chooser.setFiles(filePath);
  }
  console.log(`   File selected: ${path.basename(filePath)}`);
  await sleep(5000);

  // Item Title defaults to the file name — replace it (span#page_title turns
  // into an input when clicked).
  console.log('   Setting the item title...');
  await clickVisible(page, 'span#page_title');
  await sleep(600);
  await page.keyboard.press('Control+A');
  await page.keyboard.type(title, { delay: 15 });
  await sleep(500);

  // The description is a WYSIWYG editor inside an iframe: clicking the
  // placeholder span only REVEALS it (span goes display:none, focus lands on
  // the iframe element itself, not its body), so typing straight away never
  // reaches the editor. Click into the iframe body, then type (confirmed on
  // the live logged-in page 2026-10-04).
  console.log('   Writing the description...');
  await clickVisible(page, 'span#description');
  const editorBody = page.frameLocator('#description_editor-wysiwyg-iframe').locator('body');
  await editorBody.waitFor({ state: 'visible', timeout: 15000 });
  await editorBody.click();
  await sleep(400);
  await page.keyboard.type(description, { delay: 15 });
  await sleep(500);

  console.log('   Writing the keywords...');
  await clickVisible(page, 'span#subjects').catch(() => {});
  const kwInput = page.locator('input[aria-label="Edit Subject Tags"]').first();
  await kwInput.waitFor({ state: 'visible', timeout: 15000 });
  await kwInput.click();
  await page.keyboard.type([title, ...(params.keywords ?? [])].join(', '), { delay: 15 });
  await page.keyboard.press('Tab'); // blur so the tags field commits (its checkmark appears on blur)
  await sleep(800);

  console.log('   Clicking "Upload and Create Your Item"...');
  await clickVisible(page, '#upload_button');

  console.log(`   Waiting for the address bar to become /details/<id> (checking every ${POLL_MS / 1000}s)...`);
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(POLL_MS);
    const url = page.url();
    if (DETAILS_URL_RE.test(url)) {
      console.log(`   ✅ archive.org item: ${url}`);
      return { success: true, postUrl: url, postedAt: new Date() };
    }
  }
  throw new Error(`archive.org upload never reached /details/ — last URL: ${page.url()}`);
}
