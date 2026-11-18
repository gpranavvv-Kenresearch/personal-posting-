import { chromium, BrowserContext, Page } from 'playwright';
import path from 'path';
import fs from 'fs';
import 'dotenv/config';
import { killChromeForProfile } from '../../utils/killChrome.js';
import { safeCloseContext } from '../../utils/safeClose.js';

const NOTION_ACCOUNTS_FILE = '.accounts/accounts-notion.json';
const SESSION_ROOT = path.resolve('.sessions/notion');

export interface NotionAccount {
  email: string;
  password?: string;
  nickname?: string;
  workspaceName?: string;
  sessionDir?: string;
  active: boolean;
}

// Notion's own site occasionally either times out on goto() or lands on a
// blank/unrendered tab (seen live 2026-09-22 — a bad goto or a page that
// never painted was silently treated as "loaded", then every later step
// failed against an empty page). This wraps navigation with up to 3
// attempts: a failed goto is retried; a goto that succeeds but renders
// nothing gets a hard refresh (CDP reload with cache bypassed, not just a
// soft page.reload()) before the next attempt.
export async function gotoWithHardRefreshRetry(page: Page, url: string, maxAttempts = 3): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    } catch (err: any) {
      console.warn(`   ⚠️ Notion goto attempt ${attempt}/${maxAttempts} failed: ${err.message?.split('\n')[0]}`);
      if (attempt === maxAttempts) throw err;
      continue;
    }
    await sleep(1500);

    const rendered = await page.evaluate(() => (document.body?.innerText ?? '').trim().length > 0).catch(() => false);
    if (rendered) return;

    console.warn(`   ⚠️ Notion page looks blank/unloaded (attempt ${attempt}/${maxAttempts})${attempt < maxAttempts ? ' — hard refreshing...' : ''}`);
    if (attempt < maxAttempts) {
      try {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Page.reload', { ignoreCache: true });
        await cdp.detach().catch(() => {});
      } catch {
        await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
      }
      await sleep(2000);
    }
  }
}

export function getNotionAccounts(): NotionAccount[] {
  if (!fs.existsSync(NOTION_ACCOUNTS_FILE)) return [];
  return JSON.parse(fs.readFileSync(NOTION_ACCOUNTS_FILE, 'utf8'));
}

export function getActiveNotionAccount(): NotionAccount | null {
  return getNotionAccounts().find(a => a.active) || null;
}

export function getNotionAccountByNickname(nickname: string): NotionAccount | null {
  return getNotionAccounts().find(a => a.nickname?.toLowerCase() === nickname.toLowerCase()) || null;
}

function sessionDirFor(nickname: string): string {
  const safe = String(nickname || 'default').replace(/[^a-z0-9_-]/gi, '_');
  return path.join(SESSION_ROOT, safe || 'default');
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

let browserContext: BrowserContext | null = null;
let currentSessionDir: string | null = null;

export async function closeNotionBrowser(): Promise<void> {
  await safeCloseContext(browserContext, { label: 'Notion', sessionDir: currentSessionDir });
  browserContext = null;
}

async function isLoggedIn(page: Page): Promise<boolean> {
  try {
    const url = page.url();
    if (url.includes('/login') || url.includes('/sign-in')) return false;
    const selectors = [
      '[data-testid="sidebar"]',
      '.notion-sidebar',
      '[class*="sidebar"]',
      'nav[class*="side"]',
      '[aria-label="Sidebar"]',
      'div[role="navigation"]',
    ];
    for (const sel of selectors) {
      if (await page.locator(sel).first().isVisible({ timeout: 1000 }).catch(() => false)) return true;
    }
    const loginForm = await page.locator('input[placeholder*="email" i]').first().isVisible({ timeout: 800 }).catch(() => false);
    if (!loginForm && url.includes('notion.so') && !url.includes('login')) return true;
    return false;
  } catch {
    return false;
  }
}

/**
 * Sets the OS window that holds `page` to the given state through CDP. 'minimized' keeps it in the taskbar
 * (it only opens when the user clicks it). Best-effort: never throws.
 */
export async function setNotionWindowState(page: Page, state: 'minimized' | 'maximized'): Promise<void> {
  try {
    const cdp = await page.context().newCDPSession(page);
    const { windowId } = await cdp.send('Browser.getWindowForTarget');
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: state } });
    await cdp.detach().catch(() => {});
  } catch { /* ignore */ }
}

export async function loginToNotion(options?: { nickname?: string; headless?: boolean; minimized?: boolean }): Promise<Page> {
  const account = options?.nickname
    ? getNotionAccountByNickname(options.nickname) ?? getActiveNotionAccount()
    : getActiveNotionAccount();

  if (!account) throw new Error('No Notion account found in .accounts/accounts-notion.json');

  const chromePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const sessionDir = account.sessionDir ? path.resolve(account.sessionDir) : sessionDirFor(account.nickname || account.email || 'default');
  currentSessionDir = sessionDir;

  fs.mkdirSync(sessionDir, { recursive: true });
  await killChromeForProfile(sessionDir);

  console.log(`   Using Notion session: ${sessionDir}`);

  const headless = options?.headless ?? true;
  // Independent of headless — headless:false gets you a REAL window
  // (needed for reliable clipboard paste etc. during batch posting), but
  // that window should still start minimized to the taskbar rather than
  // popping up front-and-center. Defaults to `headless` for backward
  // compat with the interactive/manual-login callers below (login.ts's own
  // main() and index.ts's save-notion-session), which explicitly need a
  // VISIBLE window for the user to complete OTP/login by hand and must
  // never be minimized.
  const minimized = options?.minimized ?? headless;
  browserContext = await chromium.launchPersistentContext(sessionDir, {
    headless,
    executablePath: fs.existsSync(chromePath) ? chromePath : undefined,
    channel: fs.existsSync(chromePath) ? undefined : 'chrome',
    viewport: null,
    slowMo: 50,
    ignoreDefaultArgs: ['--enable-automation'],
    args: [
      ...(minimized ? ['--start-minimized'] : []),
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

  // poster.ts's setViewportSize() gives the page a full-size render surface
  // for reliable interaction without ever having to un-minimize the window.
  if (minimized) {
    try {
      const tmpPage = browserContext.pages()[0] || await browserContext.newPage();
      // maximize FIRST, then minimize: Chrome remembers the maximized state, so when the user clicks the
      // taskbar icon the window opens FULL SCREEN (briefly flashes once at launch).
      await setNotionWindowState(tmpPage, 'maximized');
      await setNotionWindowState(tmpPage, 'minimized');
    } catch { /* ignore */ }
  }

  const existingPages = browserContext.pages();
  let page: Page;
  if (existingPages.length > 0) {
    page = existingPages[0];
    for (const p of existingPages.slice(1)) await p.close().catch(() => {});
  } else {
    page = await browserContext.newPage();
  }

  // Check saved session
  console.log('   Checking Notion session...');
  await gotoWithHardRefreshRetry(page, 'https://www.notion.so/');
  await sleep(4000);

  if (await isLoggedIn(page)) {
    console.log(`   ✅ Already logged in to Notion (${account.nickname})`);
    return page;
  }

  // Login flow
  console.log('   Not logged in — starting Notion login...');
  await gotoWithHardRefreshRetry(page, 'https://www.notion.so/login');
  await sleep(2000);

  // Enter email
  if (account.email) {
    try {
      const emailInput = page.locator('input[type="email"], input[placeholder*="email" i]').first();
      await emailInput.waitFor({ state: 'visible', timeout: 10000 });
      await emailInput.fill(account.email);
      await sleep(500);

      const continueBtn = page.locator('button:has-text("Continue"), button[type="submit"]').first();
      if (await continueBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
        await continueBtn.click();
        await sleep(1500);
      } else {
        await page.keyboard.press('Enter');
        await sleep(1500);
      }

      // If password available, try filling it
      if (account.password) {
        const passInput = page.locator('input[type="password"]').first();
        if (await passInput.isVisible({ timeout: 3000 }).catch(() => false)) {
          await passInput.fill(account.password);
          await sleep(300);
          const loginBtn = page.locator('button:has-text("Continue"), button:has-text("Log in"), button[type="submit"]').first();
          if (await loginBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
            await loginBtn.click();
          } else {
            await page.keyboard.press('Enter');
          }
          await sleep(3000);
        } else {
          console.log(`\n   📧 OTP sent to ${account.email}`);
          console.log('   👉 Enter the OTP/magic link in the browser, then wait...\n');
        }
      } else {
        console.log(`\n   📧 OTP/magic link sent to ${account.email}`);
        console.log('   👉 Complete login in the browser window...\n');
      }
    } catch (err: any) {
      console.warn(`   ⚠️ Could not auto-type email: ${err.message}`);
      console.log('   👉 Please log in manually in the browser window.\n');
    }
  } else {
    console.log('   👉 Please log in manually in the browser window.\n');
  }

  // Poll for login — up to 3 minutes
  console.log('   ⏳ Waiting for login (up to 3 minutes)...');
  for (let i = 0; i < 60; i++) {
    await sleep(3000);
    if (await isLoggedIn(page)) {
      console.log(`\n   ✅ Notion login detected! Session saved.`);
      return page;
    }
    if ((i + 1) % 10 === 0) console.log(`   ⏳ Still waiting... (${(i + 1) * 3}s)`);
  }

  await closeNotionBrowser();
  throw new Error('Notion login timed out after 3 minutes.');
}

// Standalone: npx tsx src/browser/notion/login.ts --nickname aniket
async function main() {
  const args = process.argv.slice(2);
  const nickIdx = args.indexOf('--nickname');
  const nickname = nickIdx !== -1 ? args[nickIdx + 1] : undefined;
  console.log(`\n🔐 Notion Login${nickname ? ` (${nickname})` : ''}`);
  try {
    await loginToNotion({ nickname, headless: false });
    console.log('\n✅ Session saved. Press Ctrl+C to exit.');
    await new Promise(() => {});
  } catch (err: any) {
    console.error('Login failed:', err.message);
    process.exit(1);
  }
}

if (process.argv[1]?.includes('notion/login') || process.argv[1]?.includes('notion\\login')) main();

