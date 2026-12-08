/**
 * openRedditProfile.ts — open a visible Chrome window logged in as one of our
 * Reddit accounts, so a human can use it by hand (edit bio, verify email,
 * comment). Stays open until the window is closed.
 *
 *   npx tsx src/scripts/openRedditProfile.ts <nickname> [url]
 *
 * Example: npx tsx src/scripts/openRedditProfile.ts profile1 https://www.reddit.com/settings/profile
 */

import { loginToReddit } from '../browser/reddit/login.js';

async function main() {
  const nickname = process.argv[2];
  const url = process.argv[3] || 'https://www.reddit.com/settings/profile';
  if (!nickname) { console.error('Usage: openRedditProfile.ts <nickname> [url]'); process.exit(1); }

  const page = await loginToReddit({ nickname, visible: true });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
  console.log(`Window open for ${nickname}. Close the Chrome window when finished.`);
  await new Promise<void>(resolve => page.context().on('close', () => resolve()));
  console.log('Window closed.');
  process.exit(0);
}

main().catch(err => { console.error('Failed:', err.message); process.exit(1); });
