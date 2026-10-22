/**
 * Manual login to Tistory — opens a visible browser, you log in by hand
 * (Kakao account, solve any checkpoint/captcha), press Enter to save the
 * session. No username/password ever stored on disk.
 *   npx tsx src/tools/loginTistory.ts <nickname>
 */
import 'dotenv/config';
import { chromium, BrowserContext } from 'playwright';
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { killChromeForProfile } from '../utils/killChrome.js';
import { sessionDirFor } from '../browser/tistory/login.js';

const nickname = process.argv[2];
if (!nickname) {
  console.error('Usage: npx tsx src/tools/loginTistory.ts <nickname>');
  process.exit(1);
}

(async () => {
  const chromePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const sessionDir = sessionDirFor(nickname);
  fs.mkdirSync(sessionDir, { recursive: true });
  await killChromeForProfile(sessionDir);

  console.log(`\nOpening browser for Tistory (${nickname})...`);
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

  // Start from a logged-out state: if the profile still holds a (session-only) Kakao
  // login, Kakao skips the login form, the "keep me logged in" box never shows, and the
  // cookies stay session-only (seen on pranav/sanya 2026-10-05).
  await ctx.clearCookies({ domain: /(^|\.)(kakao|tistory|daum)\.(com|net)$/ }).catch(() => {});
  try { fs.unlinkSync(path.join(sessionDir, 'cookie-backup.json')); } catch { /* none yet */ }

  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto('https://www.tistory.com/auth/login', { waitUntil: 'domcontentloaded', timeout: 30000 });

  console.log('\n✅ Browser open — log in manually with your Kakao account (solve any checkpoint/captcha if asked), then press ENTER here to save session and close.');

  // Snapshot ALL cookies (incl. session-only Kakao login ones Chrome would drop)
  // every 3s, so the login survives even if the window is closed before ENTER.
  const backupFile = path.join(sessionDir, 'cookie-backup.json');
  let lastCount = 0;
  const snapshot = async () => {
    try {
      const all = await ctx.cookies();
      if (all.some(c => c.name === 'TSSESSION')) { fs.writeFileSync(backupFile, JSON.stringify(all)); lastCount = all.length; }
    } catch { /* context closed */ }
  };
  // Auto-tick "keep me logged in" (로그인 상태 유지 / Stay signed in) on the Tistory and
  // Kakao login pages, so the login cookies come out persistent. UNVERIFIED selectors:
  // Kakao's checkbox is input[name=saveSignedIn] with a <label for=id> (the input is
  // visually hidden, so the label is clicked). Best effort — never throws.
  const KEEP_RE = /로그인\s*상태\s*유지|stay signed in|keep me (logged|signed) in|remember me/i;
  const tickKeepSignedIn = async () => {
    for (const p of ctx.pages()) {
      try {
        if (!/kakao\.com|tistory\.com/.test(p.url())) continue;
        const boxes = p.locator('input[type="checkbox"]');
        const n = await boxes.count();
        for (let i = 0; i < n; i++) {
          const box = boxes.nth(i);
          const id = await box.getAttribute('id').catch(() => null);
          const name = (await box.getAttribute('name').catch(() => '')) || '';
          const label = id ? p.locator(`label[for="${id}"]`).first() : box.locator('xpath=ancestor::label[1]');
          const text = ((await label.innerText().catch(() => '')) || '') + ' ' + name;
          if (!KEEP_RE.test(text) && !/saveSignedIn|keep/i.test(name)) continue;
          if (await box.isChecked().catch(() => true)) continue;
          if (await label.count().then(c => c > 0).catch(() => false)) await label.click({ timeout: 2000 });
          else await box.check({ force: true, timeout: 2000 });
          console.log('   ☑️  Ticked "keep me logged in" on', new URL(p.url()).hostname);
        }
      } catch { /* page navigating / closed */ }
    }
  };

  const timer = setInterval(() => { void tickKeepSignedIn(); void snapshot(); }, 2000);

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  await new Promise<void>(resolve => rl.question('', () => { rl.close(); resolve(); }));
  clearInterval(timer);
  await snapshot();
  if (!lastCount) console.warn('⚠️  No Tistory login cookie (TSSESSION) was seen — login did not complete, session NOT saved.');
  else {
    // Without "keep me logged in" (로그인 상태 유지) on BOTH the Tistory and Kakao pages,
    // TSSESSION / _kawlt / _kawltea are session-only and the session dies within hours.
    const finalCookies = await ctx.cookies();
    const sessionOnly = ['TSSESSION', '_kawlt', '_kawltea'].filter(n => {
      const c = finalCookies.filter(x => x.name === n);
      return c.length === 0 || c.every(x => !(x.expires > 0));
    });
    if (sessionOnly.length > 0) {
      console.warn(`\n⚠️  SESSION WILL EXPIRE SOON — these login cookies are session-only: ${sessionOnly.join(', ')}.`);
      console.warn('   Run this command again for this account and tick "로그인 상태 유지" (Keep me logged in) on the Kakao AND Tistory login pages.\n');
    } else {
      console.log('✅ Login cookies are persistent (keep-logged-in was ticked).');
    }
  }

  console.log(`Session saved to: ${sessionDir}`);
  await ctx.close();
  console.log('Done.');
  process.exit(0);
})();
