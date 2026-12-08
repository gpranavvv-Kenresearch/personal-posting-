/**
 * redditComment.ts — post ONE top-level comment on a post, at human pace, in a visible window.
 *   npx tsx src/scripts/redditComment.ts <nickname> <permalink> <commentFile>
 * DRY_RUN=1 types the text, screenshots, and submits nothing.
 */
import fs from 'fs';
import path from 'path';
import { loginToReddit, closeRedditBrowser } from '../browser/reddit/login.js';
import { humanDelay } from '../browser/stagehand.js';

async function main() {
  const [nickname, permalink, file] = process.argv.slice(2);
  if (!nickname || !permalink || !file) { console.error('Usage: redditComment.ts <nickname> <permalink> <commentFile>'); process.exit(1); }
  const text = fs.readFileSync(file, 'utf8').trim();
  const shotDir = path.resolve('logs/reddit');
  fs.mkdirSync(shotDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const page = await loginToReddit({ nickname, visible: true });
  let code = 0;
  try {
    await page.goto(new URL(permalink, 'https://www.reddit.com').toString(), { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('shreddit-post', { timeout: 20000 });
    await humanDelay(3500, 6000);
    await page.mouse.wheel(0, 300); await humanDelay(1200, 2500);   // "read" the post first
    await page.mouse.wheel(0, -200); await humanDelay(1000, 2000);

    const host = page.locator('comment-composer-host').first();
    await host.waitFor({ state: 'attached', timeout: 15000 });
    await host.scrollIntoViewIfNeeded();
    await humanDelay(800, 1500);
    await host.click({ position: { x: 60, y: 20 } });
    await humanDelay(1200, 2200);
    const editor = page.locator('shreddit-composer [contenteditable="true"], comment-composer-host [contenteditable="true"], div[contenteditable="true"][role="textbox"]').first();
    await editor.waitFor({ state: 'visible', timeout: 10000 });
    await editor.click();
    const paragraphs = text.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
    for (let i = 0; i < paragraphs.length; i++) {
      await page.keyboard.insertText(paragraphs[i]);
      if (i < paragraphs.length - 1) { await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); }
      await humanDelay(900, 2200);
    }
    await humanDelay(1500, 2500);
    const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
    const typed = norm(await editor.innerText());
    await page.screenshot({ path: path.join(shotDir, `${stamp}-comment-typed.png`) });
    if (typed !== norm(text)) { console.log(`RESULT: editor text does not match the draft (${typed.length} vs ${norm(text).length}). Nothing submitted.`); code = 3; }
    else if (process.env.DRY_RUN === '1') { console.log('RESULT: DRY RUN, text typed and matches, nothing submitted.'); }
    else {
      await humanDelay(2500, 5000);
      const btn = page.locator('button[type="submit"]:has-text("Comment"), button:has-text("Comment")').last();
      await btn.waitFor({ state: 'visible', timeout: 10000 });
      await btn.click();
      await humanDelay(5000, 8000);
      await page.screenshot({ path: path.join(shotDir, `${stamp}-comment-posted.png`) });
      console.log('RESULT: comment submitted. Check the screenshot and the post.');
    }
  } catch (e: any) {
    console.log('Failed:', e.message); code = 1;
  } finally {
    if (process.env.KEEP_OPEN !== '1') await closeRedditBrowser();
  }
  process.exit(code);
}
main().catch(e => { console.error('Failed:', e.message); process.exit(1); });
