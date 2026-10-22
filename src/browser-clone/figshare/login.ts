import { cloneSessionPath } from '../cloneSession.js';
import { chromium, BrowserContext, Page } from 'playwright';
import path from 'path';
import fs from 'fs';
import 'dotenv/config';
import { createInterface } from 'readline/promises';
import { killChromeForProfile } from '../../utils/killChrome.js';
import { safeCloseContext } from '../../utils/safeClose.js';

// UNVERIFIED against the live site (written 2026-10-05, copied from the archive.org
// login). Sessions are expected to be created by hand with the manual login tool
// (login.ts --nickname X), so the auto-fill selectors below are best guesses.
// "Logged in" = /account/home stays on figshare.com/account and shows no login prompt.
const FIGSHARE_LOGIN_URL = 'https://figshare.com/login';
const FIGSHARE_HOME_URL = 'https://figshare.com/account/home';
const FIGSHARE_ACCOUNTS_FILE = '.accounts/accounts-figshare.json';
const SESSION_ROOT = path.resolve('.sessions-clone/figshare');

export interface FigshareAccount {
  email: string;
  password?: string;
  nickname?: string;
  sessionDir?: string;
  active: boolean;
}

export function getFigshareAccounts(): FigshareAccount[] {
  if (!fs.existsSync(FIGSHARE_ACCOUNTS_FILE)) return [];
  return JSON.parse(fs.readFileSync(FIGSHARE_ACCOUNTS_FILE, 'utf8'));
}

export function getActiveFigshareAccount(): FigshareAccount | null {
  return getFigshareAccounts().find(a => a.active) || null;
}

export function getFigshareAccountByNickname(nickname: string): FigshareAccount | null {
  return getFigshareAccounts().find(a => a.nickname?.toLowerCase() === nickname.toLowerCase()) || null;
}

function sessionDirFor(nickname: string): string {
  const safe = String(nickname || 'default').replace(/[^a-z0-9_-]/gi, '_');
  return path.join(SESSION_ROOT, safe || 'default');
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

let browserContext: BrowserContext | null = null;
let currentSessionDir: string | null = null;

export async function closeFigshareBrowser(): Promise<void> {
  // Backup of ALL cookies (incl. session-only ones Chrome drops on an unclean
  // shutdown) — restored by launchContext if the profile lost them.
  try {
    if (browserContext && currentSessionDir) {
      fs.writeFileSync(path.join(currentSessionDir, 'cookie-backup.json'), JSON.stringify(await browserContext.cookies()));
    }
  } catch { /* best effort */ }
  await safeCloseContext(browserContext, { label: 'Figshare', sessionDir: currentSessionDir });
  browserContext = null;
}

async function isLoggedIn(page: Page): Promise<boolean> {
  try {
    await page.goto(FIGSHARE_HOME_URL, { waitUntil: 'load', timeout: 40000 });
    await sleep(4000);
    if (/\/(log-?in|sign-?in)\b/i.test(page.url())) return false;
    if (!/figshare\.com\/account/i.test(page.url())) return false;
    const body = (await page.locator('body').innerText().catch(() => '')) || '';
    if (/\b(log in|sign in)\b/i.test(body.slice(0, 600)) && !/log ?out|sign ?out/i.test(body)) return false;
    return true;
  } catch {
    return false;
  }
}

async function waitForEnter(promptText: string): Promise<void> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  await rl.question(promptText);
  rl.close();
}

async function launchContext(sessionDir: string, headless: boolean): Promise<Page> {
  currentSessionDir = sessionDir;
  fs.mkdirSync(sessionDir, { recursive: true });
  await killChromeForProfile(sessionDir);

  const chromePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  console.log(`   Using Figshare session: ${sessionDir}`);

  browserContext = await chromium.launchPersistentContext(sessionDir, {
    headless,
    executablePath: fs.existsSync(chromePath) ? chromePath : undefined,
    channel: fs.existsSync(chromePath) ? undefined : 'chrome',
    permissions: ['clipboard-read', 'clipboard-write'],
    viewport: headless ? { width: 1366, height: 900 } : null,
    slowMo: 50,
    ignoreDefaultArgs: ['--enable-automation'],
    args: [
      // Carried over from the MediaFire login, where Chrome purging session-only
      // cookies on startup logged saved sessions out. Unconfirmed whether
      // Figshare needs it; harmless either way.
      '--restore-last-session',
      '--disable-blink-features=AutomationControlled',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-session-crashed-bubble',
      '--disable-infobars',
    ],
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36',
  });

  await browserContext.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    (window as any).chrome = (window as any).chrome || { runtime: {} };
  });

  try {
    const backupFile = path.join(sessionDir, 'cookie-backup.json');
    if (fs.existsSync(backupFile)) {
      const saved: any[] = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
      const have = new Set((await browserContext.cookies()).map(c => `${c.name}|${c.domain}`));
      const missing = saved.filter(c => !have.has(`${c.name}|${c.domain}`));
      if (missing.length > 0) {
        await browserContext.addCookies(missing);
        console.log(`   ♻️  Restored ${missing.length} cookie(s) the profile had lost.`);
      }
    }
  } catch { /* best effort */ }

  const existingPages = browserContext.pages();
  let page: Page;
  if (existingPages.length > 0) {
    page = existingPages[0];
    for (const p of existingPages.slice(1)) await p.close().catch(() => {});
  } else {
    page = await browserContext.newPage();
  }
  return page;
}

export async function loginToFigshare(options?: { nickname?: string; interactive?: boolean }): Promise<Page> {
  const account = options?.nickname
    ? getFigshareAccountByNickname(options.nickname) ?? getActiveFigshareAccount()
    : getActiveFigshareAccount();

  if (!account) throw new Error('No Figshare account found in .accounts/accounts-figshare.json');

  const sessionDir = account.sessionDir ? path.resolve(cloneSessionPath(account.sessionDir)) : sessionDirFor(account.nickname || account.email || 'default');
  // Posting runs are HEADLESS; only the manual login tool (interactive: true)
  // opens a visible window. Set HEADLESS=false to watch a posting run.
  const headless = !options?.interactive && process.env.HEADLESS !== 'false';
  const page = await launchContext(sessionDir, headless);

  const hasCredentials = !!(account.email && account.password);

  // Always check the saved session first, regardless of whether credentials
  // are on file — a manual/interactive login (no password ever stored) can
  // still have left a perfectly valid persistent session behind, and that
  // must not get thrown away in favor of anonymous mode just because the
  // JSON entry has no password.
  console.log('   Checking Figshare session...');
  if (await isLoggedIn(page)) {
    console.log(`   ✅ Already logged in to Figshare (${account.nickname})`);
    return page;
  }

  // Headless with no stored credentials can't log in (no window, no stdin) —
  // fail fast with the fix instead of hanging on a prompt nobody can answer.
  if (headless && !hasCredentials) {
    await closeFigshareBrowser();
    throw new Error(`Figshare session for "${account.nickname}" is logged out — log in again: npx tsx src/browser/figshare/login.ts --nickname ${account.nickname}`);
  }

  console.log('   Not logged in — starting Figshare login...');
  await page.goto(FIGSHARE_LOGIN_URL, { waitUntil: 'load', timeout: 40000 });
  await sleep(2000);

  // Auto-fill only if real credentials are on file. When called with
  // interactive:true and no stored password (the manual-onboarding path —
  // no credentials ever get typed or saved by this script), skip straight
  // to the manual wait below.
  if (hasCredentials) {
    try {
      const emailInput = page.locator('input[type="email"], input[name="email"], input[name="username"]').first();
      await emailInput.waitFor({ state: 'visible', timeout: 10000 });
      await emailInput.click();
      await page.keyboard.type(account.email, { delay: 80 });
      await sleep(300);

      const pwInput = page.locator('input[type="password"], input[name="password"]').first();
      await pwInput.click();
      await page.keyboard.type(account.password!, { delay: 80 });
      await sleep(300);

      const submitBtn = page.locator('button:has-text("Log in"), input[type="submit"][value*="Log" i], button[type="submit"]:has-text("Log in")').first();
      if (await submitBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
        await submitBtn.click();
      } else {
        await page.keyboard.press('Enter');
      }
      await sleep(2500);
    } catch (err: any) {
      console.warn(`   ⚠️ Could not auto-fill Figshare login: ${err.message}`);
      console.log('   👉 Please log in manually in the browser window.\n');
    }
  } else {
    console.log('   👉 Please log in manually in the browser window (no stored credentials — this script never types or saves a password).\n');
  }

  if (!(await isLoggedIn(page))) {
    console.log('   ⏳ Not detected as logged in yet.');
    await waitForEnter('   If you need to finish logging in manually (captcha, 2FA, etc.), do so now, then press Enter here... ');
  }

  if (!(await isLoggedIn(page))) {
    await closeFigshareBrowser();
    throw new Error('Figshare login failed — still redirected to login after confirmation.');
  }

  console.log(`   ✅ Figshare login confirmed (${account.nickname}).`);
  return page;
}

// Standalone: npx tsx src/browser/figshare/login.ts --nickname aniket
async function main() {
  const args = process.argv.slice(2);
  const nickIdx = args.indexOf('--nickname');
  const nickname = nickIdx !== -1 ? args[nickIdx + 1] : undefined;
  console.log(`\n🔐 Figshare Login${nickname ? ` (${nickname})` : ''}`);
  try {
    await loginToFigshare({ nickname, interactive: true });
    console.log('\n✅ Session saved. Press Ctrl+C to exit.');
    await new Promise(() => {});
  } catch (err: any) {
    console.error('Login failed:', err.message);
    process.exit(1);
  }
}

if (process.argv[1]?.includes('figshare/login') || process.argv[1]?.includes('figshare\\login')) main();
