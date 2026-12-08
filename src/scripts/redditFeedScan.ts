/**
 * redditFeedScan.ts — READ-ONLY. Open the account's home feed in a visible Chrome window,
 * scroll at human pace with random pauses, and save the posts it sees to a JSON file.
 * No votes, no comments.
 *
 *   npx tsx src/scripts/redditFeedScan.ts <nickname> [maxPosts=25] [outFile]
 */

import fs from 'fs';
import path from 'path';
import { loginToReddit, closeRedditBrowser } from '../browser/reddit/login.js';
import { humanDelay } from '../browser/stagehand.js';

async function main() {
  const [nickname, maxArg, outArg, urlArg] = process.argv.slice(2);
  if (!nickname) { console.error('Usage: redditFeedScan.ts <nickname> [maxPosts] [outFile] [url]'); process.exit(1); }
  const startUrl = urlArg || 'https://www.reddit.com/';
  const maxPosts = Number(maxArg) || 25;
  const outFile = path.resolve(outArg || 'logs/reddit/feed-scan.json');
  fs.mkdirSync(path.dirname(outFile), { recursive: true });

  const page = await loginToReddit({ nickname, visible: true });
  const seen = new Map<string, any>();
  try {
    await page.goto(startUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('shreddit-post', { timeout: 20000 });
    await humanDelay(2500, 4500);

    for (let i = 0; i < 14 && seen.size < maxPosts; i++) {
      const batch = await page.$$eval('shreddit-post', els => els.map(e => ({
        permalink: e.getAttribute('permalink'),
        subreddit: e.getAttribute('subreddit-prefixed-name'),
        title: e.getAttribute('post-title'),
        author: e.getAttribute('author'),
        score: e.getAttribute('score'),
        comments: e.getAttribute('comment-count'),
        type: e.getAttribute('post-type'),
        text: (e.querySelector('[slot="text-body"]') as HTMLElement | null)?.innerText?.slice(0, 600) ?? '',
      })));
      for (const p of batch) if (p.permalink && !seen.has(p.permalink)) seen.set(p.permalink, p);

      // scroll in uneven steps, with pauses that look like reading
      const steps = 2 + Math.floor(Math.random() * 3);
      for (let s = 0; s < steps; s++) {
        await page.mouse.wheel(0, 250 + Math.floor(Math.random() * 450));
        await humanDelay(700, 2200);
      }
      await humanDelay(2500, 6500);
    }
  } finally {
    fs.writeFileSync(outFile, JSON.stringify([...seen.values()], null, 2), 'utf8');
    console.log(`Saved ${seen.size} posts -> ${outFile}`);
    await closeRedditBrowser();
  }
  process.exit(0);
}

main().catch(err => { console.error('Failed:', err.message); process.exit(1); });
