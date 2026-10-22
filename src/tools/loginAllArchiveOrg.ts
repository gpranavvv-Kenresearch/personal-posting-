/**
 * loginAllArchiveOrg.ts — log in every archive.org account in one run.
 *
 * Opens one visible Chrome window per account (skipping accounts that are
 * already logged in), waits until you finish logging in, saves the session,
 * closes the window and moves to the next account. No Ctrl+C needed.
 *
 * Usage:
 *   npx tsx src/tools/loginAllArchiveOrg.ts            # all accounts
 *   npx tsx src/tools/loginAllArchiveOrg.ts aniket krishi   # only these
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { chromium } from 'playwright';
import { killChromeForProfile } from '../utils/killChrome.js';
import { safeCloseContext } from '../utils/safeClose.js';
import { getArchiveOrgAccounts } from '../browser/archiveorg/login.js';

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const WAIT_MS = 10 * 60 * 1000;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function loginOne(nickname: string, sessionDir: string): Promise<'already' | 'logged-in' | 'timeout'> {
  fs.mkdirSync(sessionDir, { recursive: true });
  await killChromeForProfile(sessionDir);

  const ctx = await chromium.launchPersistentContext(sessionDir, {
    headless: false,
    executablePath: fs.existsSync(CHROME) ? CHROME : undefined,
    channel: fs.existsSync(CHROME) ? undefined : 'chrome',
    viewport: null,
    slowMo: 50,
    ignoreDefaultArgs: ['--enable-automation'],
    args: ['--restore-last-session', '--disable-blink-features=AutomationControlled', '--no-first-run', '--no-default-browser-check'],
  });
  const hasLoginCookie = async () => (await ctx.cookies('https://archive.org')).some(c => c.name === 'logged-in-user');

  let result: 'already' | 'logged-in' | 'timeout' = 'timeout';
  try {
    const page = ctx.pages()[0] ?? await ctx.newPage();
    for (const p of ctx.pages().slice(1)) await p.close().catch(() => {});
    await page.goto('https://archive.org/account/login', { waitUntil: 'load', timeout: 40000 });
    await sleep(2500);

    if (await hasLoginCookie()) {
      result = 'already';
    } else {
      console.log(`   👉 Log in to archive.org as "${nickname}" in the open window (waiting up to 10 min)...`);
      const end = Date.now() + WAIT_MS;
      while (Date.now() < end) {
        await sleep(3000);
        if (await hasLoginCookie()) { result = 'logged-in'; break; }
      }
    }

    if (result !== 'timeout') {
      await sleep(2500); // let the cookies settle before saving
      fs.writeFileSync(path.join(sessionDir, 'cookie-backup.json'), JSON.stringify(await ctx.cookies()));
    }
  } finally {
    await safeCloseContext(ctx, { label: `archive.org ${nickname}`, sessionDir });
  }
  return result;
}

(async () => {
  const only = new Set(process.argv.slice(2).map(a => a.toLowerCase()));
  const accounts = getArchiveOrgAccounts().filter(a => a.nickname && (only.size === 0 || only.has(a.nickname.toLowerCase())));
  if (accounts.length === 0) { console.error('No matching archive.org accounts.'); process.exit(1); }

  console.log(`\n🔐 archive.org login — ${accounts.length} account(s)\n`);
  const summary: string[] = [];
  for (let i = 0; i < accounts.length; i++) {
    const a = accounts[i];
    const dir = a.sessionDir ? path.resolve(a.sessionDir) : path.resolve('.sessions/archiveorg', a.nickname!);
    console.log(`[${i + 1}/${accounts.length}] ${a.nickname}`);
    try {
      const r = await loginOne(a.nickname!, dir);
      console.log(r === 'already' ? '   ✅ already logged in — skipped' : r === 'logged-in' ? '   ✅ logged in and saved' : '   ❌ timed out — not logged in');
      summary.push(`${a.nickname}: ${r}`);
    } catch (err: any) {
      console.log(`   ❌ error: ${err.message}`);
      summary.push(`${a.nickname}: error`);
    }
  }
  console.log('\nSummary:\n  ' + summary.join('\n  '));
  process.exit(0);
})();
