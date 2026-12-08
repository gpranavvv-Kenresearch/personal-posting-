/**
 * postRedditText.ts — submit ONE text post to a subreddit from one of our accounts,
 * in a visible Chrome window, at human typing speed. No voting, no commenting.
 *
 *   npx tsx src/scripts/postRedditText.ts <nickname> <subreddit> <titleFile> <bodyFile>
 *
 * Prints the resulting post URL (or the reason it could not post). Screenshots go
 * to logs/reddit/. Read docs/REDDIT-RULEBOOK.md before using.
 */

import fs from 'fs';
import path from 'path';
import { loginToReddit } from '../browser/reddit/login.js';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function main() {
  const [nickname, subreddit, titleFile, bodyFile] = process.argv.slice(2);
  if (!nickname || !subreddit || !titleFile || !bodyFile) {
    console.error('Usage: postRedditText.ts <nickname> <subreddit> <titleFile> <bodyFile>');
    process.exit(1);
  }
  const title = fs.readFileSync(titleFile, 'utf8').trim();
  const body = fs.readFileSync(bodyFile, 'utf8').trim();
  const shotDir = path.resolve('logs/reddit');
  fs.mkdirSync(shotDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');

  const page = await loginToReddit({ nickname, visible: true });
  await page.goto(`https://www.reddit.com/r/${subreddit}/submit/?type=TEXT`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await sleep(5000);

  const titleBox = page.locator('textarea[name="title"], textarea[placeholder*="Title"], [placeholder^="Title"]').first();
  await titleBox.waitFor({ state: 'visible', timeout: 20000 });
  await titleBox.click();
  await page.keyboard.type(title, { delay: 35 });
  await sleep(1500);

  // Flair is required on many subreddits. Pick the flair named in REDDIT_FLAIR (default "Discussion")
  // and switch on Reddit's own "Brand affiliate" tag: it is Reddit's built-in disclosure marker.
  const flairName = process.env.REDDIT_FLAIR || 'Discussion';
  const flairBtn = page.getByText('Add flair and tags', { exact: false }).first();
  if (await flairBtn.isVisible().catch(() => false)) {
    await flairBtn.click();
    await sleep(2000);
    // The flair dialog is built from faceplate web components (no role=dialog), so target them directly.
    await page.locator('faceplate-radio-input').filter({ hasText: flairName }).first().click();
    await sleep(800);
    const brand = page.locator('r-post-flairs-modal').getByRole('switch', { name: /Brand affiliate/i }).first();
    if ((await brand.count()) > 0) {
      if ((await brand.getAttribute('aria-checked')) !== 'true') await brand.click();
      const on = (await brand.getAttribute('aria-checked')) === 'true';
      console.log(`Brand affiliate tag on: ${on}`);
    } else {
      console.log('Brand affiliate switch not found on this subreddit');
    }
    await sleep(800);
    await page.getByRole('button', { name: 'Add', exact: true }).last().click();
    await sleep(1500);
  }

  // Body: paste each paragraph in one go (character-by-character typing dropped text in Reddit's editor),
  // then verify the editor holds the whole text before anything is submitted.
  const bodyBox = page.locator('[aria-label="Post body text field"]').first();
  await bodyBox.waitFor({ state: 'visible', timeout: 15000 });
  await bodyBox.click();
  const paragraphs = body.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  for (let i = 0; i < paragraphs.length; i++) {
    await page.keyboard.insertText(paragraphs[i]);
    if (i < paragraphs.length - 1) { await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); }
    await sleep(600);
  }
  await sleep(1500);
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
  const typed = norm(await bodyBox.innerText());
  if (typed !== norm(body)) {
    await page.screenshot({ path: path.join(shotDir, `${stamp}-body-mismatch.png`) });
    console.log(`RESULT: body in the editor does not match the draft (${typed.length} vs ${norm(body).length} chars). Nothing submitted.`);
    process.exit(3);
  }
  const flairOk = !(await page.getByText('Add flair and tags', { exact: false }).first().isVisible().catch(() => false));
  await page.screenshot({ path: path.join(shotDir, `${stamp}-before-post.png`) });

  if (process.env.DRY_RUN === '1') {
    console.log(`RESULT: DRY RUN complete, nothing submitted. body matches draft; flair selected: ${flairOk}`);
    process.exit(0);
  }

  const postBtn = page.locator('button:has-text("Post")').last();
  const disabled = await postBtn.isDisabled().catch(() => true);
  if (disabled || !flairOk) {
    console.log('RESULT: Post button is disabled or flair was not applied. Screenshot saved. Nothing submitted.');
    process.exit(2);
  }
  await postBtn.click();
  await sleep(9000);
  await page.screenshot({ path: path.join(shotDir, `${stamp}-after-post.png`) });
  console.log('RESULT_URL:', page.url());
  await sleep(4000);
  process.exit(0);
}

main().catch(err => { console.error('Failed:', err.message); process.exit(1); });
