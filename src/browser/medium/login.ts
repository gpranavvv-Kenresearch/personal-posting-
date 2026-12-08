import { chromium, BrowserContext, Page } from 'playwright';
import path from 'path';
import fs from 'fs';
import 'dotenv/config';
import { killChromeForProfile } from '../../utils/killChrome.js';
import { safeCloseContext } from '../../utils/safeClose.js';
import { humanDelay, waitForPageReady } from '../stagehand.js';

const MEDIUM_ACCOUNTS_FILE = '.accounts/accounts-medium.json';
const SESSION_ROOT = path.resolve('.sessions/medium');

export interface MediumAccount {
  email?: string;
  password?: string;
  sessionDir?: string;
  nickname?: string;
  username?: string;
  active: boolean;
}

export function getMediumAccounts(): MediumAccount[] {
  if (!fs.existsSync(MEDIUM_ACCOUNTS_FILE)) return [];
  return JSON.parse(fs.readFileSync(MEDIUM_ACCOUNTS_FILE, 'utf8'));
}

export function getActiveMediumAccount(): MediumAccount | null {
  return getMediumAccounts().find(a => a.active) || null;
}

export function getMediumAccountByNickname(nickname: string): MediumAccount | null {
  return getMediumAccounts().find(a => a.nickname?.toLowerCase() === nickname.toLowerCase()) || null;
}

function sessionDirFor(username: string): string {
  const safe = String(username || 'default').replace(/[^a-z0-9_-]/gi, '_');
  return path.join(SESSION_ROOT, safe || 'default');
}

let browserContext: BrowserContext | null = null;
let currentSessionDir: string | null = null;

export async function closeMediumBrowser(): Promise<void> {
  await safeCloseContext(browserContext, { label: 'Medium', sessionDir: currentSessionDir });
  browserContext = null;
}

export async function loginToMedium(options?: {
  email?: string;
  password?: string;
  nickname?: string;
  manualLogin?: boolean;
}): Promise<Page> {
  const account = options?.nickname
    ? getMediumAccountByNickname(options.nickname)
    : getActiveMediumAccount();

  if (options?.nickname && !account) {
    throw new Error(`Medium account nickname "${options.nickname}" was not found in ${MEDIUM_ACCOUNTS_FILE}. Refusing to use a different account session.`);
  }

  const email    = options?.email    || account?.email    || process.env.MEDIUM_EMAIL;
  const password = options?.password || account?.password || process.env.MEDIUM_PASSWORD;

  if (!email && !options?.nickname) {
    throw new Error(`Medium email missing. Add account to .accounts/accounts-medium.json or set MEDIUM_EMAIL env var.`);
  }

  const chromePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const sessionDir = account?.sessionDir
    ? path.resolve(account.sessionDir)
    : sessionDirFor(email || options?.nickname || account?.nickname || 'default');
  currentSessionDir = sessionDir;

  // Don't create if it doesn't exist - use existing saved session
  if (!fs.existsSync(sessionDir)) {
    fs.mkdirSync(sessionDir, { recursive: true });
  }
  await killChromeForProfile(sessionDir);

  console.log(`   Using session folder: ${sessionDir}`);
  console.log('   Launching Medium browser...');

  browserContext = await chromium.launchPersistentContext(sessionDir, {
    headless: false,
    executablePath: chromePath,
    viewport: { width: 1366, height: 900 },
    slowMo: 50,
    ignoreDefaultArgs: ['--enable-automation'],
    args: [
      options?.manualLogin ? '--start-maximized' : '--start-minimized',
      '--disable-blink-features=AutomationControlled',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-session-crashed-bubble',
      '--disable-infobars',
    ],
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  });

  await browserContext.grantPermissions(['clipboard-read', 'clipboard-write']);

  await browserContext.addInitScript(() => {
    Object.defineProperty((globalThis as any).navigator, 'webdriver', { get: () => false });
    (globalThis as any).window.chrome = (globalThis as any).window.chrome || { runtime: {} };
  });

  // Reuse the page the persistent context opened; close any extras
  const existingPages = browserContext.pages();
  let page: Page;
  if (existingPages.length > 0) {
    page = existingPages[0];
    for (const p of existingPages.slice(1)) await p.close().catch(() => {});
  } else {
    page = await browserContext.newPage();
  }

  // Go to Medium homepage
  console.log('   Navigating to Medium...');
  await page.goto('https://medium.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await waitForPageReady(page);

  // A logged-out visitor also lands on medium.com, so URL-only checks produce
  // false positives. The authenticated Write control is the reliable signal.
  console.log('   Checking saved Medium session...');
  await humanDelay(1500, 2500);
  const loggedIn = await page.waitForSelector('[data-testid="headerWriteButton"]', {
    state: 'visible',
    timeout: 10000,
  }).then(() => true).catch(() => false);
  if (loggedIn) {
    console.log(`   ✅ Already logged in to Medium (session restored)`);
    return page;
  }

  if (options?.manualLogin) {
    console.log('   🔐 Please complete Medium login in the opened browser. Waiting up to 5 minutes...');
    await page.bringToFront();
    const deadline = Date.now() + 5 * 60 * 1000;
    while (Date.now() < deadline) {
      const authenticated = await page.waitForSelector('[data-testid="headerWriteButton"]', {
        state: 'visible',
        timeout: 5000,
      }).then(() => true).catch(() => false);
      if (authenticated) {
        console.log('   ✅ Medium login detected; persistent session is ready');
        await humanDelay(1000, 1500);
        return page;
      }
    }
    await closeMediumBrowser();
    throw new Error(`Manual Medium login timed out for ${options.nickname || email}.`);
  }

  await page.waitForSelector('body', { state: 'visible', timeout: 5000 }).catch(() => {});
  const pageText = await page.locator('body').innerText().catch(() => '');
  const loggedOut = /\bSign in\b|\bGet started\b/i.test(pageText) || page.url().includes('signin');

  // If password provided, try auto-login
  if (password) {
    console.log(`   Attempting auto-login...`);
    // [Auto-login flow could be implemented here if needed]
    // For now, just wait for manual login
  }

  await closeMediumBrowser();
  throw new Error(
    `Unable to verify Medium login for ${options?.nickname || email}. ` +
    `${loggedOut ? 'Session is logged out or expired.' : 'Authenticated Write control did not appear.'} ` +
    `Run save-medium-session manually.`
  );
}

