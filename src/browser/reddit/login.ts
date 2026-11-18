import { chromium, BrowserContext, Page } from 'playwright';
import path from 'path';
import fs from 'fs';
import 'dotenv/config';
import { killChromeForProfile } from '../../utils/killChrome';
import { safeCloseContext } from '../../utils/safeClose.js';

const REDDIT_ACCOUNTS_FILE = '.accounts/accounts-reddit.json';
const SESSION_ROOT = path.resolve('.sessions/reddit');

export interface RedditAccount {
  username: string;       // u/<username> — posts go to this profile
  password?: string;
  nickname: string;
  sessionDir?: string;
  active: boolean;
}

export function getRedditAccounts(): RedditAccount[] {
  if (!fs.existsSync(REDDIT_ACCOUNTS_FILE)) return [];
  return JSON.parse(fs.readFileSync(REDDIT_ACCOUNTS_FILE, 'utf8'));
}

export function getRedditAccountByNickname(nickname: string): RedditAccount | null {
  return getRedditAccounts().find(a => a.nickname?.toLowerCase() === nickname.toLowerCase()) || null;
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

let browserContext: BrowserContext | null = null;
let currentSessionDir: string | null = null;
let currentAccount: RedditAccount | null = null;

export function getCurrentRedditAccount(): RedditAccount | null {
  return currentAccount;
}

export async function closeRedditBrowser(): Promise<void> {
  // Backup of ALL cookies (incl. session-only ones Chrome drops on an unclean
  // shutdown) — restored on next launch if the profile lost them.
  try {
    if (browserContext && currentSessionDir) {
      fs.writeFileSync(path.join(currentSessionDir, 'cookie-backup.json'), JSON.stringify(await browserContext.cookies()));
    }
  } catch { /* best effort */ }
  await safeCloseContext(browserContext, { label: 'Reddit', sessionDir: currentSessionDir });
  browserContext = null;
}

export async function loginToReddit(options: {
  nickname: string;
  visible?: boolean;   // real window for manual login; posting runs stay headless
}): Promise<Page> {
  const account = getRedditAccountByNickname(options.nickname);
  if (!account) throw new Error(`No Reddit account "${options.nickname}" in ${REDDIT_ACCOUNTS_FILE}`);
  currentAccount = account;

  const chromePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const sessionDir = account.sessionDir ? path.resolve(account.sessionDir) : path.join(SESSION_ROOT, account.nickname);
  currentSessionDir = sessionDir;
  fs.mkdirSync(sessionDir, { recursive: true });
  await killChromeForProfile(sessionDir);

  console.log(`   Using session folder: ${sessionDir}`);
  browserContext = await chromium.launchPersistentContext(sessionDir, {
    headless: !options.visible && process.env.HEADLESS !== 'false',
    executablePath: chromePath,
    viewport: { width: 1280, height: 800 },
    slowMo: 50,
    ignoreDefaultArgs: ['--enable-automation'],
    args: [
      '--restore-last-session',
      '--window-size=1280,800',
      '--disable-blink-features=AutomationControlled',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-session-crashed-bubble',
      '--disable-infobars',
    ],
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36',
  });

  await browserContext.addInitScript(() => {
    Object.defineProperty((globalThis as any).navigator, 'webdriver', { get: () => false });
    (globalThis as any).window.chrome = (globalThis as any).window.chrome || { runtime: {} };
  });

  try {
    const backupFile = path.join(sessionDir, 'cookie-backup.json');
    if (fs.existsSync(backupFile)) {
      const saved: any[] = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
      const have = new Set((await browserContext.cookies()).map(c => `${c.name}|${c.domain}`));
      const missing = saved.filter(c => !have.has(`${c.name}|${c.domain}`));
      if (missing.length > 0) await browserContext.addCookies(missing);
    }
  } catch { /* best effort */ }

  const existing = browserContext.pages();
  const page = existing[0] || await browserContext.newPage();
  for (const p of existing.slice(1)) await p.close().catch(() => {});

  await page.goto('https://www.reddit.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await sleep(3000);

  if (await isLoggedIn(page)) {
    console.log(`   ✅ Already logged in to Reddit (u/${account.username})`);
    return page;
  }

  if (!options.visible) {
    await closeRedditBrowser();
    throw new Error(`Reddit session expired for ${account.nickname} — run: npm run dev -- save-reddit-session ${account.nickname}`);
  }

  await page.goto('https://www.reddit.com/login/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  console.log('   👉 Log in manually in the browser window...');
  for (let i = 0; i < 300; i += 3) {
    await sleep(3000);
    if (await isLoggedIn(page)) {
      console.log('   ✅ Login detected.');
      return page;
    }
  }
  await closeRedditBrowser();
  throw new Error('Reddit login timed out after 5 minutes.');
}

async function isLoggedIn(page: Page): Promise<boolean> {
  try {
    if (/\/(login|register)/.test(page.url())) return false;
    // Positive signals only — never infer "logged in" from the absence of a Log In button
    // (that gave a false positive on the logged-out page). Reddit sets reddit_session on login.
    const cookies = await page.context().cookies('https://www.reddit.com');
    if (!cookies.some(c => c.name === 'reddit_session' && c.value)) return false;
    const loggedInSel = '#expand-user-drawer-button, [aria-label="Open user menu"], [aria-label="Create post"]';
    return await page.locator(loggedInSel).first().isVisible({ timeout: 3000 }).catch(() => false);
  } catch {
    return false;
  }
}

// Standalone: npx tsx src/browser/reddit/login.ts --nickname <nickname>
async function main() {
  const args = process.argv.slice(2);
  const i = args.indexOf('--nickname');
  const nickname = i !== -1 ? args[i + 1] : undefined;
  if (!nickname) { console.error('Usage: --nickname <nickname>'); process.exit(1); }
  try {
    await loginToReddit({ nickname, visible: true });
    await sleep(3000);
    await closeRedditBrowser(); // writes cookie-backup.json
    console.log('\n✅ Reddit session saved.');
    process.exit(0);
  } catch (err: any) {
    console.error('Login failed:', err.message);
    process.exit(1);
  }
}

if (process.argv[1]?.includes('reddit/login') || process.argv[1]?.includes('reddit\\login')) main();
