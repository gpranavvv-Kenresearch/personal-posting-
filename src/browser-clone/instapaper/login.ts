import { cloneSessionPath } from '../cloneSession.js';
import { chromium, BrowserContext, Page } from 'playwright';
import path from 'path';
import fs from 'fs';
import 'dotenv/config';
import { createInterface } from 'readline/promises';
import { killChromeForProfile } from '../../utils/killChrome.js';
import { safeCloseContext } from '../../utils/safeClose.js';

// TODO(locators): selectors below are best-effort against Instapaper's public
// login form — confirm against the real DOM on first authenticated test run
// and fix any that miss, same convention as Issuu/Naver.
const INSTAPAPER_LOGIN_URL = 'https://www.instapaper.com/user/login';
const INSTAPAPER_HOME_URL = 'https://www.instapaper.com/u';

const INSTAPAPER_ACCOUNTS_FILE = '.accounts/accounts-instapaper.json';
const SESSION_ROOT = path.resolve('.sessions-clone/instapaper');

export interface InstapaperAccount {
  email: string;
  password?: string;
  nickname?: string;
  sessionDir?: string;
  active: boolean;
}

export function getInstapaperAccounts(): InstapaperAccount[] {
  if (!fs.existsSync(INSTAPAPER_ACCOUNTS_FILE)) return [];
  return JSON.parse(fs.readFileSync(INSTAPAPER_ACCOUNTS_FILE, 'utf8'));
}

export function getActiveInstapaperAccount(): InstapaperAccount | null {
  return getInstapaperAccounts().find(a => a.active) || null;
}

export function getInstapaperAccountByNickname(nickname: string): InstapaperAccount | null {
  return getInstapaperAccounts().find(a => a.nickname?.toLowerCase() === nickname.toLowerCase()) || null;
}

function sessionDirFor(nickname: string): string {
  const safe = String(nickname || 'default').replace(/[^a-z0-9_-]/gi, '_');
  return path.join(SESSION_ROOT, safe || 'default');
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

let browserContext: BrowserContext | null = null;
let currentSessionDir: string | null = null;

export async function closeInstapaperBrowser(): Promise<void> {
  await safeCloseContext(browserContext, { label: 'Instapaper', sessionDir: currentSessionDir });
  browserContext = null;
}

async function isLoggedIn(page: Page): Promise<boolean> {
  try {
    await page.goto(INSTAPAPER_HOME_URL, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await sleep(1500);
    return !page.url().includes('/user/login') && !page.url().includes('/user/signup');
  } catch {
    return false;
  }
}

async function waitForEnter(promptText: string): Promise<void> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  await rl.question(promptText);
  rl.close();
}

async function launchContext(sessionDir: string): Promise<Page> {
  currentSessionDir = sessionDir;
  fs.mkdirSync(sessionDir, { recursive: true });
  await killChromeForProfile(sessionDir);

  const chromePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  console.log(`   Using Instapaper session: ${sessionDir}`);

  browserContext = await chromium.launchPersistentContext(sessionDir, {
    headless: process.env.HEADLESS !== 'false',
    executablePath: fs.existsSync(chromePath) ? chromePath : undefined,
    channel: fs.existsSync(chromePath) ? undefined : 'chrome',
    permissions: ['clipboard-read', 'clipboard-write'],
    viewport: null,
    slowMo: 50,
    ignoreDefaultArgs: ['--enable-automation'],
    args: [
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

export async function loginToInstapaper(options?: { nickname?: string }): Promise<Page> {
  const account = options?.nickname
    ? getInstapaperAccountByNickname(options.nickname) ?? getActiveInstapaperAccount()
    : getActiveInstapaperAccount();

  if (!account) throw new Error('No Instapaper account found in .accounts/accounts-instapaper.json');

  const sessionDir = account.sessionDir ? path.resolve(cloneSessionPath(account.sessionDir)) : sessionDirFor(account.nickname || account.email || 'default');
  const page = await launchContext(sessionDir);

  console.log('   Checking Instapaper session...');
  if (await isLoggedIn(page)) {
    console.log(`   ✅ Already logged in to Instapaper (${account.nickname})`);
    return page;
  }

  console.log('   Not logged in — starting Instapaper login...');
  await page.goto(INSTAPAPER_LOGIN_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await sleep(2000);

  if (account.email && account.password) {
    try {
      const emailInput = page.locator('input[name="username"], input#username, input[type="email"]').first();
      await emailInput.waitFor({ state: 'visible', timeout: 10000 });
      await emailInput.click();
      await page.keyboard.type(account.email, { delay: 80 });
      await sleep(300);

      const pwInput = page.locator('input[name="password"], input#password, input[type="password"]').first();
      await pwInput.click();
      await page.keyboard.type(account.password, { delay: 80 });
      await sleep(300);

      // #log_in is the real button id confirmed live 2026-09-20 — put it
      // first so it's always tried explicitly, not just matched incidentally
      // by the generic type="submit" selector.
      const submitBtn = page.locator('#log_in, input[type="submit"], button[type="submit"]').first();
      if (await submitBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
        await submitBtn.click();
      } else {
        await page.keyboard.press('Enter');
      }
      await sleep(2500);
    } catch (err: any) {
      console.warn(`   ⚠️ Could not auto-fill Instapaper login: ${err.message}`);
      console.log('   👉 Please log in manually in the browser window.\n');
    }
  } else {
    console.log('   👉 Please log in manually in the browser window.\n');
  }

  if (!(await isLoggedIn(page))) {
    // Explicit fallback: click the confirmed #log_in button directly, in
    // case the fill/submit block above was skipped entirely (no stored
    // password) or its click didn't register.
    const logInBtn = page.locator('#log_in').first();
    if (await logInBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      console.log('   Trying explicit #log_in button click...');
      await logInBtn.click().catch(() => {});
      await sleep(2000);
    }
  }

  if (!(await isLoggedIn(page))) {
    // Headless (daemon) runs have nobody to press Enter — waiting here hung the whole
    // batch forever (Instapaper 1/3 stuck on "shrey", 2026-10-05). Fail fast with the fix.
    if (process.env.HEADLESS !== 'false') {
      await closeInstapaperBrowser();
      throw new Error(`Instapaper session for "${account.nickname}" is logged out — log in again: npx tsx src/browser/instapaper/login.ts --nickname ${account.nickname}`);
    }
    console.log('   ⏳ Not detected as logged in yet.');
    await waitForEnter('   If you need to finish logging in manually (captcha, 2FA, etc.), do so now, then press Enter here... ');
  }

  if (!(await isLoggedIn(page))) {
    await closeInstapaperBrowser();
    throw new Error('Instapaper login failed — still redirected to login after confirmation.');
  }

  console.log(`   ✅ Instapaper login confirmed (${account.nickname}).`);
  return page;
}

// Standalone: npx tsx src/browser/instapaper/login.ts --nickname aniket
async function main() {
  const args = process.argv.slice(2);
  const nickIdx = args.indexOf('--nickname');
  const nickname = nickIdx !== -1 ? args[nickIdx + 1] : undefined;
  console.log(`\n🔐 Instapaper Login${nickname ? ` (${nickname})` : ''}`);
  process.env.HEADLESS = 'false'; // manual login needs a real window
  try {
    await loginToInstapaper({ nickname });
    console.log('\n✅ Session saved. Press Ctrl+C to exit.');
    await new Promise(() => {});
  } catch (err: any) {
    console.error('Login failed:', err.message);
    process.exit(1);
  }
}

if (process.argv[1]?.includes('instapaper/login') || process.argv[1]?.includes('instapaper\\login')) main();
