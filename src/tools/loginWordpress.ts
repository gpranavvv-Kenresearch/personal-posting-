/**
 * Manual login to WordPress.com — opens a visible browser, you log in by hand
 * (solve any verification/captcha), press Enter, and the session is saved and
 * CHECKED. No password is typed or stored. Needed because the posting login
 * (src/browser/wordpress/login.ts) runs headless and no account has a saved password,
 * so a logged-out session can never recover on its own.
 *   npx tsx src/tools/loginWordpress.ts <nickname>
 *   npx tsx src/tools/loginWordpress.ts --list      (nicknames + whether a session folder exists)
 */
import 'dotenv/config';
import { chromium, BrowserContext } from 'playwright';
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { killChromeForProfile } from '../utils/killChrome.js';
import { getWordpressAccounts, getWordpressAccountByNickname } from '../browser/wordpress/login.js';

const arg = process.argv[2];

// Same folder rule as loginToWordpress(): the account's sessionDir, else .sessions/wordpress/<email>.
function sessionDirFor(acc: { sessionDir?: string; email: string }): string {
  if (acc.sessionDir) return path.resolve(acc.sessionDir);
  const safe = String(acc.email || 'default').replace(/[^a-z0-9_-]/gi, '_') || 'default';
  return path.join(path.resolve('.sessions/wordpress'), safe);
}

if (!arg || arg === '--list') {
  console.log('Usage: npx tsx src/tools/loginWordpress.ts <nickname>\n');
  for (const a of getWordpressAccounts()) {
    const dir = sessionDirFor(a);
    console.log(`  ${(a.nickname || '?').padEnd(12)} ${fs.existsSync(dir) ? 'session folder exists' : 'no session folder'}  (${dir})`);
  }
  process.exit(arg ? 0 : 1);
}

const account = getWordpressAccountByNickname(arg);
if (!account) {
  console.error(`No WordPress account with nickname "${arg}" in .accounts/accounts-wordpress.json. Run with --list.`);
  process.exit(1);
}

(async () => {
  const chromePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const sessionDir = sessionDirFor(account);
  fs.mkdirSync(sessionDir, { recursive: true });
  await killChromeForProfile(sessionDir);

  console.log(`\nOpening browser for WordPress (${account.nickname}, ${account.email})...`);
  console.log(`Session folder: ${sessionDir}`);

  const ctx: BrowserContext = await chromium.launchPersistentContext(sessionDir, {
    headless: false,
    executablePath: chromePath,
    viewport: { width: 1366, height: 900 },
    slowMo: 80,
    ignoreDefaultArgs: ['--enable-automation'],
    args: ['--restore-last-session', '--disable-blink-features=AutomationControlled', '--no-first-run', '--disable-infobars'],
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  });

  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto('https://wordpress.com/log-in', { waitUntil: 'domcontentloaded', timeout: 30000 });

  console.log(`\n✅ Browser open — log in as ${account.email} (solve any verification/captcha if asked) until you see your WordPress dashboard, then press ENTER here.`);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  await new Promise<void>(resolve => rl.question('', () => { rl.close(); resolve(); }));

  // Verify: a logged-out visit to /sites is bounced to the log-in page.
  await page.goto('https://wordpress.com/sites', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(4000);
  const url = page.url();
  const ok = !/log-in|login|start/i.test(url) && /wordpress\.com/i.test(url);
  const cookies = await ctx.cookies('https://wordpress.com');
  const persistent = cookies.filter(c => /wordpress_logged_in|wpcom_/i.test(c.name) && c.expires > 0).length;
  console.log(ok
    ? `✅ Logged in (landed on ${url.slice(0, 70)}). Persistent login cookies: ${persistent}.`
    : `❌ NOT logged in (landed on ${url.slice(0, 70)}) — session saved but unusable; run this command again.`);

  await ctx.close();
  console.log(`Session saved to: ${sessionDir}\nDone.`);
  process.exit(ok ? 0 : 2);
})();
