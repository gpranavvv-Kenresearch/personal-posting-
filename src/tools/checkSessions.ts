/**
 * checkSessions.ts - HEADLESS login check for the saved MediaFire / Medium / 4shared sessions,
 * one account after another. Read-only: it opens each saved profile, looks at one page, closes it.
 * Nothing is posted, no password is typed, no session is changed.
 *
 *   npx tsx src/tools/checkSessions.ts                      (all three platforms)
 *   npx tsx src/tools/checkSessions.ts mediafire            (one platform: mediafire | medium | fourshared | wordpress)
 *   npx tsx src/tools/checkSessions.ts fourshared vansh     (one platform, one account nickname)
 *   HEADLESS=false npx tsx ... (watch the windows)
 *
 * Stop the daemon first: a profile that is already open elsewhere cannot be opened twice
 * (it is reported as "profile in use" instead of a wrong verdict).
 * Uses the same login test each platform's own login.ts uses; Medium uses /new-story (the
 * homepage never redirects to sign-in, so the poster's own check is too weak).
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { chromium, Page } from 'playwright';

type Platform = 'mediafire' | 'medium' | 'fourshared' | 'wordpress' | 'substack';
interface Acc { nickname?: string; email?: string; sessionDir?: string; active?: boolean; openUrl?: string }

/**
 * WordPress sites sometimes put a "Confirm you are human" page (a plain "I am human" checkbox, label in a .check-wrap) in front of
 * the blog. In this tool it is ticked for you whenever it shows up. Only that plain checkbox is touched: any real challenge
 * (image/captcha puzzle) is left for you to solve in the visible window.
 */
async function tickHumanCheckbox(page: Page): Promise<boolean> {
  let ticked = false;
  for (let i = 0; i < 8; i++) {
    await sleep(2000);
    const label = page.locator('.check-wrap label, label:has-text("I am human")').first();
    if (await label.isVisible({ timeout: 1500 }).catch(() => false)) {
      await label.click({ timeout: 5000 }).catch(() => {});
      ticked = true;
      console.log("   ☑️  Ticked \"I am human\"");
      await sleep(3000); // the page reloads after the tick; a second gate may follow
    } else if (ticked) break;
  }
  return ticked;
}

const CHROME_PATH = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const HEADLESS = process.env.HEADLESS !== 'false';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const safe = (s: string) => String(s || 'default').replace(/[^a-z0-9_-]/gi, '_') || 'default';

const CONFIG: Record<Platform, { file: string; root: string; dirKey: (a: Acc) => string; restoreSession: boolean }> = {
  mediafire:  { file: '.accounts/accounts-mediafire.json',  root: '.sessions/mediafire',  dirKey: (a) => a.nickname || a.email || 'default', restoreSession: true },
  fourshared: { file: '.accounts/accounts-fourshared.json', root: '.sessions/fourshared', dirKey: (a) => a.nickname || a.email || 'default', restoreSession: false },
  medium:     { file: '.accounts/accounts-medium.json',     root: '.sessions/medium',     dirKey: (a) => a.email || a.nickname || 'default', restoreSession: false },
  wordpress:  { file: '.accounts/accounts-wordpress.json',  root: '.sessions/wordpress',  dirKey: (a) => a.nickname || a.email || 'default', restoreSession: false },
  // Substack posting runs with --restore-last-session + cookie-backup.json (same as MediaFire); checked the same way here.
  substack:   { file: '.accounts/accounts-substack.json',   root: '.sessions/substack',   dirKey: (a) => a.nickname || a.email || 'default', restoreSession: true },
};

async function verdict(platform: Platform, page: Page): Promise<{ ok: boolean; note: string }> {
  if (platform === 'fourshared') {
    await page.goto('https://www.4shared.com/web/account/myFiles', { waitUntil: 'domcontentloaded', timeout: 25000 });
    await sleep(2500);
    if (page.url().includes('/login')) return { ok: false, note: 'redirected to /login' };
    const add = await page.locator('button._addBtn_1r54u_48').first().isVisible({ timeout: 5000 }).catch(() => false);
    return { ok: add, note: add ? 'myFiles + Add button visible' : 'no "+Add" button (logged out / anonymous view?)' };
  }
  if (platform === 'mediafire') {
    await page.goto('https://app.mediafire.com/folder/myfiles', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await sleep(5000);
    const url = page.url();
    const ok = url.includes('app.mediafire.com') && !url.includes('/login');
    return { ok, note: ok ? 'app.mediafire.com open' : `landed on ${url.slice(0, 70)}` };
  }
  if (platform === 'substack') {
    // Logged in = the real session cookie is in the profile AND substack.com did not bounce us to sign-in. (The poster's own
    // "no email box visible = logged in" fallback says yes for logged-out visitors, so it is not used here.)
    await page.goto('https://substack.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await sleep(4000);
    const url = page.url();
    const urlOk = !/sign-in|signin/i.test(url);
    const cookies = await page.context().cookies('https://substack.com');
    const sid = cookies.filter((c) => /^(substack\.sid|connect\.sid)$/i.test(c.name));
    const ok = urlOk && sid.length > 0;
    return { ok, note: `${urlOk ? 'URL ok' : 'URL is sign-in'} | login cookie ${sid.length ? `yes (${sid.map((c) => c.name).join(', ')})` : `NO (cookies seen: ${cookies.map((c) => c.name).slice(0, 6).join(', ') || 'none'})`} | ${url.slice(0, 45)}` };
  }
  if (platform === 'wordpress') {
    // Two things must both hold: (1) a logged-out visit to /sites is bounced to the log-in page, so the URL must not be a
    // log-in/start page; (2) the real login cookie (wordpress_logged_in / wpcom_*) must be in the profile. The profile avatar
    // in the top bar is reported as an extra signal only (selector unverified, so it never decides the verdict).
    await page.goto('https://wordpress.com/sites', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await sleep(4000);
    const url = page.url();
    const urlOk = /wordpress\.com/i.test(url) && !/log-in|login|start/i.test(url);
    const cookies = await page.context().cookies('https://wordpress.com');
    const loginCookies = cookies.filter((c) => /^wordpress_logged_in/i.test(c.name));
    const loginCookie = loginCookies.length > 0;
    const avatar = await page.locator('.masterbar__item-me, a[href*="wordpress.com/me"], a[href="/me"]').first().isVisible({ timeout: 3000 }).catch(() => false);
    const ok = urlOk && loginCookie;
    return { ok, note: `${urlOk ? 'URL ok' : 'URL is a log-in page'} | login cookie ${loginCookie ? `yes (${loginCookies.map((c) => c.name.slice(0, 22)).join(', ')})` : `NO (cookies seen: ${cookies.map((c) => c.name).slice(0, 6).join(', ') || 'none'})`} | profile avatar ${avatar ? 'yes' : 'not seen'} | ${url.slice(0, 55)}` };
  }
  // medium: the editor only opens when signed in
  await page.goto('https://medium.com/new-story', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await sleep(5000);
  const url = page.url();
  const signedOut = /signin|sign-in|m\/signin|\/login/i.test(url);
  return { ok: !signedOut && /medium\.com\/(new-story|p\/)/i.test(url), note: signedOut ? 'redirected to sign-in' : `at ${url.slice(0, 70)}` };
}

async function checkOne(platform: Platform, acc: Acc): Promise<{ ok: boolean; note: string }> {
  const cfg = CONFIG[platform];
  const sessionDir = path.resolve(acc.sessionDir || path.join(cfg.root, safe(cfg.dirKey(acc))));
  if (!fs.existsSync(sessionDir) || fs.readdirSync(sessionDir).length === 0) return { ok: false, note: 'no saved session folder' };

  const ctx = await chromium.launchPersistentContext(sessionDir, {
    headless: HEADLESS,
    executablePath: fs.existsSync(CHROME_PATH) ? CHROME_PATH : undefined,
    channel: fs.existsSync(CHROME_PATH) ? undefined : 'chrome',
    viewport: { width: 1366, height: 900 },
    ignoreDefaultArgs: ['--enable-automation'],
    args: [
      ...(cfg.restoreSession ? ['--restore-last-session'] : []), // MediaFire keeps its login in session-only cookies
      '--disable-blink-features=AutomationControlled',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-session-crashed-bubble',
      '--disable-infobars',
    ],
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36',
  });
  try {
    // Same cookie-backup restore as MediaFire's own login.ts.
    const backup = path.join(sessionDir, 'cookie-backup.json');
    if (cfg.restoreSession && fs.existsSync(backup)) {
      const saved: any[] = JSON.parse(fs.readFileSync(backup, 'utf8'));
      const have = new Set((await ctx.cookies()).map((c) => `${c.name}|${c.domain}`));
      const missing = saved.filter((c) => !have.has(`${c.name}|${c.domain}`));
      if (missing.length) await ctx.addCookies(missing);
    }
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    const res = await verdict(platform, page);
    if (platform === 'wordpress' && acc.openUrl) {
      const blogPage = await ctx.newPage();
      await blogPage.goto(acc.openUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
      const ticked = await tickHumanCheckbox(blogPage);
      res.note += ` | blog tab ${ticked ? 'opened, "I am human" ticked' : 'opened'} (${blogPage.url().slice(0, 50)})`;
    }
    if (!HEADLESS) {
      // Visible mode: keep the window open so you can look at it, close it only when you press Enter.
      console.log(`   ${res.ok ? '✅' : '❌'} ${acc.nickname || acc.email || '?'}: ${res.note}`);
      // Throw away anything already sitting in the terminal's input (e.g. several commands pasted at once): without this the
      // first queued line counted as "ENTER" and the window closed the moment it opened. Only a fresh ENTER counts.
      await new Promise<void>((resolve) => {
        const discard = () => {};
        process.stdin.on('data', discard);
        process.stdin.resume();
        setTimeout(() => { process.stdin.off('data', discard); resolve(); }, 1200);
      });
      console.log('   Look at the browser window. It stays open until you press ENTER here...');
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      await new Promise<void>((resolve) => rl.question('', () => { rl.close(); resolve(); }));
    }
    return res;
  } finally {
    await ctx.close().catch(() => {});
  }
}

(async () => {
  const [platArg, nickArg] = process.argv.slice(2);
  const platforms: Platform[] = platArg && platArg !== 'all' ? [platArg as Platform] : ['mediafire', 'medium', 'fourshared'];
  for (const p of platforms) if (!CONFIG[p]) { console.error(`Unknown platform "${p}" (mediafire | medium | fourshared | wordpress | substack | all)`); process.exit(1); }
  console.log(`Headless: ${HEADLESS}. Stop the daemon first (profiles cannot be opened twice).\n`);

  const summary: Record<string, { ok: string[]; bad: string[] }> = {};
  for (const platform of platforms) {
    const cfg = CONFIG[platform];
    const all: Acc[] = fs.existsSync(cfg.file) ? JSON.parse(fs.readFileSync(cfg.file, 'utf8')) : [];
    const accs = nickArg ? all.filter((a) => (a.nickname || '').toLowerCase() === nickArg.toLowerCase()) : all;
    console.log(`=== ${platform.toUpperCase()} (${accs.length} account(s)) ===`);
    summary[platform] = { ok: [], bad: [] };
    for (const acc of accs) {
      const name = acc.nickname || acc.email || '?';
      let res: { ok: boolean; note: string };
      try {
        res = await checkOne(platform, acc);
      } catch (e: any) {
        const msg = String(e?.message || e).split('\n')[0].slice(0, 90);
        res = { ok: false, note: /existing browser session|already in use|Target page, context or browser has been closed/i.test(msg) ? `profile in use (close its Chrome / stop the daemon): ${msg}` : `error: ${msg}` };
      }
      console.log(`${res.ok ? '✅' : '❌'} ${name.padEnd(14)} ${res.note}`);
      (res.ok ? summary[platform].ok : summary[platform].bad).push(name);
    }
    console.log('');
  }

  console.log('--- SUMMARY ---');
  for (const [p, s] of Object.entries(summary)) {
    console.log(`${p}: ✅ ${s.ok.length} active | ❌ ${s.bad.length} need login${s.bad.length ? ` -> ${s.bad.join(', ')}` : ''}`);
  }
})();
