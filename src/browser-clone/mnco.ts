/**
 * mnco.ts — shared helper for the Mighty Networks (*.mn.co) platforms: Linkmate and Calisthenics.
 *
 * Both posters used to go home -> wait for a[title="Create"] -> pick a space -> a[title="Article"]
 * -> title field. On 2026-10-05 that "Create" button never appeared (30s timeout on every row,
 * both platforms). Now, in order, until the article "Title" field is visible:
 *   1. open https://<site>/spaces/<spaceId>/feed?new_post=true directly (the target of the
 *      "Article" menu item);
 *   2. the Create menu: button[data-id="global-creation-menu-button"] -> (space popup) -> "Article";
 *   3. https://<site>/posts/new.
 * Failures save a screenshot to logs/mnco-<site>-<time>.png.
 */

import { Page } from 'playwright';
import fs from 'fs';
import path from 'path';

export const MNCO_TITLE_SELECTOR = 'p[data-placeholder="Title"]';
const ARTICLE_SELECTOR = 'a[title="Article"]';
const SPACE_SELECTOR = 'span.text-color-title-link.space-name.result-item';
const LOGGED_OUT_URL_RE = /(sign[_-]?in|log[_-]?in|\/session)/i;

/**
 * Opens https://<siteHost>/posts/new and waits until the article title field is visible.
 * If a type chooser or a space chooser shows up on the way, it clicks "Article" / the space.
 * Throws a clear error (and saves a screenshot to logs/) if the editor never appears.
 */
export async function openMnCoArticleEditor(page: Page, siteHost: string, label: string): Promise<void> {
  const url = `https://${siteHost}/posts/new`;
  console.log(`   Opening ${url} directly...`);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });

  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (await page.locator(MNCO_TITLE_SELECTOR).first().isVisible().catch(() => false)) return;

    if (LOGGED_OUT_URL_RE.test(page.url())) {
      await saveShot(page, label);
      throw new Error(`${label}: session is logged out — redirected to ${page.url()}`);
    }

    const article = page.locator(ARTICLE_SELECTOR).first();
    if (await article.isVisible().catch(() => false)) {
      console.log('   Choosing "Article"...');
      await article.click({ delay: 150 }).catch(() => {});
      await page.waitForTimeout(800);
      continue;
    }
    const space = page.locator(SPACE_SELECTOR).first();
    if (await space.isVisible().catch(() => false)) {
      console.log('   Choosing the space...');
      await space.click().catch(() => {});
      await page.waitForTimeout(800);
      continue;
    }
    await page.waitForTimeout(500);
  }

  const shot = await saveShot(page, label);
  throw new Error(`${label}: article editor (title field) never appeared at ${url}. Current URL: ${page.url()}${shot ? `. Screenshot: ${shot}` : ''}`);
}

/** The "Accept All Cookies" bar sits over the bottom of the page and can swallow clicks. */
async function dismissCookieBanner(page: Page): Promise<void> {
  try {
    const accept = page.getByRole('button', { name: /accept all cookies/i }).first();
    if (await accept.isVisible({ timeout: 2500 }).catch(() => false)) {
      await accept.click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(400);
    }
  } catch { /* best effort */ }
}

async function saveShot(page: Page, label: string): Promise<string> {
  try {
    fs.mkdirSync('logs', { recursive: true });
    const file = path.join('logs', `mnco-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${new Date().toISOString().replace(/[:.]/g, '-')}.png`);
    await page.screenshot({ path: file, fullPage: true });
    return file;
  } catch {
    return '';
  }
}

// ── Create-menu flow (Linkmate + Calisthenics; DOM given by the user 2026-10-05) ────────
// Home -> button[data-id="global-creation-menu-button"] ("Create") -> [optional space popup:
// li[role="menuitem"]] -> a[role="menuitem"] "Article" (href .../spaces/<id>/feed?new_post=true)
// -> title field. After Create it reacts to whatever appears (space list or Article link)
// until the title field shows, so it works whether or not a space popup is in between.
// If the Create button is missing it falls back to opening /posts/new directly.
const CREATE_BUTTON = 'button[data-id="global-creation-menu-button"]';

export async function openMnCoViaCreateMenu(
  page: Page,
  opts: { host: string; label: string; spaceName?: string; spaceId?: string },
): Promise<void> {
  const { host, label, spaceName, spaceId } = opts;

  // 1) The "Article" menu item is just a link to <space>/feed?new_post=true — open that URL
  //    directly. (Calisthenics: clicking Create -> "Home" only navigated to the feed and no
  //    Article entry ever appeared, 2026-10-05.) The article editor is recognised by its
  //    "Title" field; if it doesn't show, fall through to the menu route below.
  if (spaceId) {
    const direct = `https://${host}/spaces/${spaceId}/feed?new_post=true`;
    console.log(`   Opening ${direct} directly...`);
    await page.goto(direct, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
    await dismissCookieBanner(page);
    if (await page.locator(MNCO_TITLE_SELECTOR).first().waitFor({ state: 'visible', timeout: 25000 }).then(() => true).catch(() => false)) return;
    console.warn('   ⚠️ Title field did not appear via the direct new_post URL — trying the Create menu...');
  }

  // 2) Create menu route.
  console.log(`   Opening ${host} home...`);
  await page.goto(`https://${host}/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await dismissCookieBanner(page);

  const create = page.locator(CREATE_BUTTON).first();
  try {
    await create.waitFor({ state: 'visible', timeout: 30000 });
  } catch {
    console.warn(`   ⚠️ "Create" button (data-id=global-creation-menu-button) not found on ${host} — falling back to /posts/new`);
    return openMnCoArticleEditor(page, host, label);
  }

  try {
    console.log('   Clicking Create...');
    await create.click({ delay: 150 });

    const deadline = Date.now() + 40_000;
    let spaceClicked = false;
    while (Date.now() < deadline) {
      if (await page.locator(MNCO_TITLE_SELECTOR).first().isVisible().catch(() => false)) return;

      // "Article" entry — prefer the one for the wanted space, else any.
      let article = page.locator('a[role="menuitem"]').filter({ hasText: 'Article' });
      if (spaceId) {
        const forSpace = article.and(page.locator(`[href*="/spaces/${spaceId}/"]`));
        if (await forSpace.first().isVisible().catch(() => false)) article = forSpace;
      }
      if (await article.first().isVisible().catch(() => false)) {
        console.log('   Clicking Article...');
        await article.first().click({ delay: 150 }).catch(() => {});
        await page.waitForTimeout(1000);
        continue;
      }

      // Space list in the popup (only once).
      const spaces = page.locator('li[role="menuitem"]');
      if (!spaceClicked && await spaces.first().isVisible().catch(() => false)) {
        const named = spaceName ? spaces.filter({ hasText: spaceName }).first() : spaces.first();
        const chosen = (await named.isVisible().catch(() => false)) ? named : spaces.first();
        console.log(`   Choosing space "${((await chosen.innerText().catch(() => '')) || spaceName || '').trim()}"...`);
        await chosen.click({ delay: 150 }).catch(() => {});
        spaceClicked = true;
        await page.waitForTimeout(800);
        continue;
      }
      await page.waitForTimeout(400);
    }
    throw new Error('title field never appeared after the Create menu');
  } catch (err: any) {
    const shot = await saveShot(page, label);
    throw new Error(`${label}: Create menu flow failed: ${String(err.message).split('\n')[0]}. Current URL: ${page.url()}${shot ? `. Screenshot: ${shot}` : ''}`);
  }
}

/** Linkmate: space "Daily Quest" (space 9350115). */
export async function openLinkmateArticleEditor(page: Page, spaceName = 'Daily Quest'): Promise<void> {
  return openMnCoViaCreateMenu(page, { host: 'linkmate.mn.co', label: 'Linkmate', spaceName, spaceId: '9350115' });
}

/** Calisthenics: the space is 9350032 (its Article link is .../spaces/9350032/feed?new_post=true). */
export async function openCalisthenicsArticleEditor(page: Page): Promise<void> {
  return openMnCoViaCreateMenu(page, { host: 'calisthenics.mn.co', label: 'Calisthenics', spaceId: '9350032' });
}
