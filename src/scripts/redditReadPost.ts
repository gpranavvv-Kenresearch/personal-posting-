/**
 * redditReadPost.ts — READ-ONLY. Open one post as the account, screenshot it, print its text and top comments.
 *   npx tsx src/scripts/redditReadPost.ts <nickname> <permalink>
 */
import fs from 'fs';
import path from 'path';
import { loginToReddit, closeRedditBrowser } from '../browser/reddit/login.js';
import { humanDelay } from '../browser/stagehand.js';

async function main() {
  const [nickname, permalink] = process.argv.slice(2);
  if (!nickname || !permalink) { console.error('Usage: redditReadPost.ts <nickname> <permalink>'); process.exit(1); }
  const shotDir = path.resolve('logs/reddit');
  fs.mkdirSync(shotDir, { recursive: true });
  const page = await loginToReddit({ nickname, visible: true });
  try {
    await page.goto(new URL(permalink, 'https://www.reddit.com').toString(), { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('shreddit-post', { timeout: 20000 });
    await humanDelay(3000, 5000);
    await page.mouse.wheel(0, 400);
    await humanDelay(1500, 3000);
    const shot = path.join(shotDir, 'post-read.png');
    await page.screenshot({ path: shot, fullPage: false });
    const post = await page.$eval('shreddit-post', e => ({
      title: e.getAttribute('post-title'),
      sub: e.getAttribute('subreddit-prefixed-name'),
      flair: e.querySelector('shreddit-post-flair')?.textContent?.trim() ?? '',
      text: (e.querySelector('[slot="text-body"]') as HTMLElement | null)?.innerText ?? '',
    }));
    const comments = await page.$$eval('shreddit-comment', els => els.slice(0, 12).map(c => ({
      author: c.getAttribute('author'), depth: c.getAttribute('depth'), score: c.getAttribute('score'),
      text: (c.querySelector('[slot="comment"]') as HTMLElement | null)?.innerText?.slice(0, 500) ?? '',
    })));
    console.log(JSON.stringify({ post, comments, shot }, null, 2));
  } finally { await closeRedditBrowser(); }
  process.exit(0);
}
main().catch(e => { console.error('Failed:', e.message); process.exit(1); });
