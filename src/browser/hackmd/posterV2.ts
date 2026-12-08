/**
 * posterV2.ts — HackMD browser poster rebuilt from a recorded run (2026-11-25).
 *
 * Why this exists: the old poster.ts was written for an older HackMD UI. Recorded
 * against the live site, these things had changed:
 *   1. Note settings button is now `.ui-note-navbar-settings` (the old
 *      `div[data-original-title='Note settings']` no longer exists).
 *   2. The settings modal is a ReactModal. Escape does NOT close it, and it blocks
 *      the Share button until closed with its `aria-label="Close"` button. The old
 *      "click CodeMirror / Discard" workaround was compensating for this.
 *   3. One "Update" click is enough to apply title + description.
 *   4. Share is now a dialog with Share / Invite / Publish tabs. Visibility is a
 *      "Read" dropdown ("Only me" -> "Everyone"); old `.ui-sharing`,
 *      `.menuitem-dropdown-trigger` and `a.ui-note-read-everyone` are hidden/gone.
 *   5. Publish is a form that REQUIRES 1-5 topics plus an "I agree" checkbox.
 *      The old script never set a topic, so publishing silently did nothing.
 *
 * Unlike poster.ts this never reports success for a note that was not published:
 * it throws unless the "Your note has been published" confirmation appears and a
 * public permalink is read back.
 *
 * Plain Playwright only (no Stagehand). Not wired into browserTools yet.
 */

import type { Page } from 'playwright';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { injectUTM, UTM_PARAMS } from '../../utils/utm.js';
import { humanDelay } from '../stagehand.js';

const require = createRequire(import.meta.url);
const TurndownService = require('turndown') as { new(options?: any): { turndown(html: string): string } };

export interface HackMDPostResult {
  success: true;
  postUrl: string;
  postText: string;
  postedAt: Date;
}

export const DEFAULT_TOPICS = ['market research'];

/** HackMD allows 1 to 5 topics per published note. */
export function normaliseTopics(topics?: string[]): string[] {
  const cleaned = (topics ?? [])
    .map(t => String(t ?? '').trim())
    .filter(Boolean)
    .filter((t, i, a) => a.findIndex(x => x.toLowerCase() === t.toLowerCase()) === i)
    .slice(0, 5);
  return cleaned.length ? cleaned : DEFAULT_TOPICS;
}

/**
 * The article is HTML (Turndown it) or already Markdown (use as is). Running
 * Turndown over Markdown would escape every # and *, so this must be strict:
 * HTML only when it starts with a tag or contains a closing block tag.
 */
export function looksLikeHtml(s: string): boolean {
  return /^\s*</.test(s) || /<\/(p|h[1-6]|div|ul|ol|li|table)>/i.test(s);
}

/**
 * ensureTargetUrl() appends an HTML footer (<p><a href="...">text</a></p>) to
 * whatever it is given. On a Markdown article that single </p> made looksLikeHtml()
 * true, so the whole article went through Turndown: line breaks collapsed into one
 * line and every ** and [ was escaped (seen 2026-12-07). For Markdown input, turn
 * that footer into a Markdown link instead.
 */
export function markdownizeFooter(s: string): string {
  if (/^\s*</.test(s)) return s; // real HTML article, leave it alone
  return s.replace(
    /\n*<p><a href="([^"]+)">([^<]+)<\/a><\/p>\s*$/i,
    (_m, href: string, text: string) => `\n\n[${text}](${href})\n`,
  );
}

export function permalinkLooksValid(url: string | null | undefined): url is string {
  return !!url && /^https:\/\/hackmd\.io\/@[^/]+\/[^/?#]+/.test(url);
}

async function step<T>(name: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e: any) {
    throw new Error(`HackMD step "${name}" failed: ${String(e?.message ?? e).split('\n')[0]}`);
  }
}

/**
 * Posts one note. On any failure a screenshot is saved to logs/hackmd-failures/
 * and its path is appended to the error, so a failed post can be diagnosed from
 * what the page actually showed.
 */
export async function postToHackMDV2(
  page: Page,
  title: string,
  htmlContent: string,
  description?: string,
  topics?: string[],
): Promise<HackMDPostResult> {
  try {
    return await postToHackMDV2Inner(page, title, htmlContent, description, topics);
  } catch (e: any) {
    let shot = '';
    try {
      const dir = path.resolve('logs/hackmd-failures');
      fs.mkdirSync(dir, { recursive: true });
      shot = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}.png`);
      await page.screenshot({ path: shot });
    } catch { shot = ''; }
    throw new Error(`${String(e?.message ?? e).split('\n')[0]}${shot ? ` [screenshot: ${shot}]` : ''}`);
  }
}

async function postToHackMDV2Inner(
  page: Page,
  title: string,
  htmlContent: string,
  description?: string,
  topics?: string[],
): Promise<HackMDPostResult> {
  // HTML gets the HackMD UTM then is converted. Markdown is posted as given: the
  // caller (generateHackmdPost) has already tagged it, and Turndown would mangle it.
  htmlContent = markdownizeFooter(htmlContent);
  const markdown = looksLikeHtml(htmlContent)
    ? new TurndownService().turndown(injectUTM(htmlContent, UTM_PARAMS.HackMD))
    : htmlContent;
  const topicList = normaliseTopics(topics);
  const descText = (description || '').trim() || title;

  await step('open new note', async () => {
    await page.goto('https://hackmd.io/new', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('.CodeMirror', { timeout: 30000 });
    await humanDelay(1500, 2500);
  });

  await step('set body', async () => {
    await page.click('.CodeMirror');
    await page.evaluate((md: string) => {
      const cm = (document.querySelector('.CodeMirror') as any)?.CodeMirror;
      if (!cm) throw new Error('CodeMirror instance not found');
      cm.setValue(md);
    }, markdown);
    await humanDelay(800, 1400);
  });

  await step('note settings (title + description)', async () => {
    await page.waitForSelector('.ui-note-navbar-settings', { state: 'visible', timeout: 15000 });
    await page.click('.ui-note-navbar-settings');
    const titleInput = page.locator('input[placeholder="Untitled"]');
    await titleInput.waitFor({ state: 'visible', timeout: 15000 });
    await titleInput.fill(title);
    await page.locator('textarea[placeholder*="What is the note about?"]').fill(descText);
    await humanDelay(500, 900);
    await page.getByRole('button', { name: 'Update', exact: true }).click();
    await humanDelay(1500, 2200);
    // Escape does not close this modal; its Close button must be used or it blocks Share.
    await page.locator('.ReactModalPortal.note-settings button[aria-label="Close"]:visible').first().click();
    await page.locator('.ReactModalPortal.note-settings .ReactModal__Overlay').waitFor({ state: 'detached', timeout: 10000 });
  });

  await step('open share dialog', async () => {
    await page.getByRole('button', { name: 'Share', exact: true }).first().click({ timeout: 15000 });
    await page.getByRole('dialog').getByRole('button', { name: 'Publish' }).first().waitFor({ state: 'visible', timeout: 15000 });
    await humanDelay(600, 1000);
  });

  await step('set read permission to Everyone', async () => {
    const dialog = page.getByRole('dialog').first();
    await dialog.getByRole('button', { name: 'Only me' }).first().click();
    await page.getByRole('button', { name: 'Everyone', exact: true }).click();
    await humanDelay(800, 1300);
  });

  await step('open publish tab', async () => {
    await page.getByRole('dialog').first().getByRole('button', { name: 'Publish', exact: true }).first().click();
    await page.getByPlaceholder('Select or create topics...').waitFor({ state: 'visible', timeout: 15000 });
    await humanDelay(600, 1000);
  });

  await step('set topics', async () => {
    const topicInput = page.getByPlaceholder('Select or create topics...');
    for (const t of topicList) {
      await topicInput.click();
      await topicInput.fill(t);
      await humanDelay(400, 700);
      await page.keyboard.press('Enter');
      await humanDelay(400, 700);
    }
  });

  await step('agree and publish', async () => {
    const agree = page.getByRole('checkbox', { name: /I agree to HackMD/ });
    await agree.waitFor({ state: 'visible', timeout: 10000 });
    if (!(await agree.isChecked())) await agree.click();
    const publish = page.getByRole('button', { name: 'Publish', exact: true }).last();
    if (!(await publish.isEnabled())) throw new Error('Publish button is disabled (topic or agreement missing)');
    await publish.click();
    await page.getByText('Your note has been published', { exact: false }).waitFor({ state: 'visible', timeout: 30000 });
  });

  const publicUrl = await step('read permalink', async () => {
    const link = await page.evaluate(() =>
      document.querySelector('[data-permalink]')?.getAttribute('data-permalink') ?? null);
    if (!permalinkLooksValid(link)) throw new Error(`no valid public permalink found (got: ${link})`);
    return link;
  });

  return { success: true, postUrl: publicUrl, postText: markdown, postedAt: new Date() };
}
