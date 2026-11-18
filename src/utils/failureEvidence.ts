/**
 * failureEvidence.ts — Screenshot + page details saved when a post fails.
 *
 * Posters own their Playwright page and the batch loop's catch block never sees it, so
 * installBrowserTracker() wraps chromium.launchPersistentContext ONCE and remembers every
 * open context together with its profile directory (.sessions/<platform>-<nickname> ...).
 * captureFailureEvidence() then finds the context for the failing platform + account and
 * saves, under logs/failure-evidence/<IST date>/:
 *   <base>.png   screenshot of the page the poster was on
 *   <base>.json  page url, title, redacted visible text and the first interactive elements
 *                (tag / role / aria-label / text / data-testid / id / placeholder), so a
 *                reviewer can propose a locator from what is really on the page.
 * Capture is read-only (no clicks, no navigation), time-boxed, and never throws.
 */

import fs from 'fs';
import path from 'path';
import { chromium, type BrowserContext, type Page } from 'playwright';
import { evidenceDayDir, guardianRoot, istTime, redact, type IncidentEvidence } from './guardianLog.js';

const KEEP_DAYS = 7;
const CAPTURE_BUDGET_MS = 8000;

const tracked = new Map<BrowserContext, { dir: string; openedAt: number }>();
let installed = false;
let pruned = false;

/** Call once at process start. Idempotent. */
export function installBrowserTracker(): void {
  if (installed) return;
  installed = true;
  const original = (chromium.launchPersistentContext as any).bind(chromium);
  (chromium as any).launchPersistentContext = async (userDataDir: string, options?: unknown) => {
    const ctx: BrowserContext = await original(userDataDir, options);
    try {
      tracked.set(ctx, { dir: String(userDataDir), openedAt: Date.now() });
      ctx.on('close', () => { tracked.delete(ctx); });
    } catch { /* tracking is best effort */ }
    return ctx;
  };
}

const PLATFORM_ALIASES: Record<string, string[]> = {
  x: ['x', 'twitter'],
  facebook: ['facebook', 'fb'],
  linkedin: ['linkedin', 'li'],
  googlesite: ['googlesite', 'google', 'sites'],
  archiveorg: ['archiveorg', 'archive'],
  fourshared: ['fourshared', '4shared'],
};

function tokens(p: string): string[] {
  const rel = p.split(/[\\/]\.sessions[\\/]/i).pop() ?? p;
  return rel.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

/** Pure matcher (unit tested): pick the newest tracked dir that matches platform and, if known, account. */
export function pickContextDir(
  dirs: Array<{ dir: string; openedAt: number }>,
  platform: string,
  account?: string,
): { dir: string; openedAt: number; exactAccount: boolean } | null {
  const plat = platform.toLowerCase();
  const aliases = PLATFORM_ALIASES[plat] ?? [plat];
  const acct = (account ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const byPlatform = dirs.filter(d => {
    const t = tokens(d.dir);
    return aliases.some(a => t.includes(a));
  });
  const newest = (arr: typeof byPlatform) => [...arr].sort((a, b) => b.openedAt - a.openedAt)[0];
  if (acct && acct !== 'unknown') {
    const exact = byPlatform.filter(d => tokens(d.dir).join('').includes(acct));
    if (exact.length) return { ...newest(exact), exactAccount: true };
  }
  const any = newest(byPlatform);
  return any ? { ...any, exactAccount: false } : null;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
    p.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

/** Deletes only the evidence/ subfolder of day folders older than KEEP_DAYS; daily logs are kept. */
function pruneOldEvidence(): void {
  if (pruned) return;
  pruned = true;
  try {
    const root = guardianRoot();
    const cutoff = Date.now() - KEEP_DAYS * 86400 * 1000;
    for (const d of fs.readdirSync(root)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
      const ev = path.join(root, d, 'evidence');
      if (fs.existsSync(ev) && fs.statSync(ev).mtimeMs < cutoff) fs.rmSync(ev, { recursive: true, force: true });
    }
  } catch { /* nothing to prune */ }
}

/** Evidence paths are stored relative to the Guardian folder's parent-independent root when possible, else absolute. */
function rel(p: string): string {
  const abs = path.resolve(p);
  const r = path.relative(process.cwd(), abs);
  return (r.startsWith('..') || path.isAbsolute(r) ? abs : r).split(path.sep).join('/');
}

async function pageDetails(page: Page): Promise<Record<string, unknown>> {
  const data = await page.evaluate(() => {
    const visible = (el: Element): boolean => {
      const r = (el as HTMLElement).getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const els = Array.from(document.querySelectorAll('button, a, input, textarea, select, [role="button"], [role="textbox"], [contenteditable="true"], [data-testid]'))
      .filter(visible).slice(0, 60).map(e => {
        const h = e as HTMLElement;
        return {
          tag: e.tagName.toLowerCase(),
          role: e.getAttribute('role') || undefined,
          ariaLabel: e.getAttribute('aria-label') || undefined,
          text: (h.innerText || '').trim().slice(0, 40) || undefined,
          testid: e.getAttribute('data-testid') || undefined,
          id: h.id || undefined,
          placeholder: e.getAttribute('placeholder') || undefined,
          type: e.getAttribute('type') || undefined,
        };
      });
    return { title: document.title, text: (document.body?.innerText || '').slice(0, 2500), elements: els };
  });
  return { title: data.title, visibleText: redact(data.text), elements: data.elements };
}

export async function captureFailureEvidence(p: {
  platform: string;
  account?: string;
  rowIndex?: number;
  error: string;
}): Promise<IncidentEvidence> {
  const evidence: IncidentEvidence = {};
  try {
    pruneOldEvidence();
    const found = pickContextDir(
      [...tracked.values()],
      p.platform,
      p.account,
    );
    if (!found) { evidence.note = 'no open browser found for this platform when the failure was recorded'; return evidence; }
    const ctxEntry = [...tracked.entries()].find(([, v]) => v.dir === found.dir && v.openedAt === found.openedAt);
    const pages = ctxEntry ? ctxEntry[0].pages().filter(pg => !pg.isClosed()) : [];
    const page = pages[pages.length - 1];
    if (!page) { evidence.note = 'browser context open but no live page'; return evidence; }

    const dir = evidenceDayDir();
    fs.mkdirSync(dir, { recursive: true });
    const safe = (s: string) => s.replace(/[^a-z0-9_-]/gi, '_').slice(0, 30);
    const base = `${safe(p.platform)}-${safe(p.account || 'na')}-r${p.rowIndex ?? 'x'}-${istTime().replace(/:/g, '')}`;

    await withTimeout((async () => {
      evidence.pageUrl = redact(page.url());
      const png = path.join(dir, `${base}.png`);
      await page.screenshot({ path: png, timeout: 5000 }).then(() => { evidence.screenshot = rel(png); }).catch(() => { /* page may be mid-navigation */ });
      const details = await pageDetails(page).catch(() => ({}));
      const jsonFile = path.join(dir, `${base}.json`);
      fs.writeFileSync(jsonFile, JSON.stringify({
        platform: p.platform,
        account: p.account,
        rowIndex: p.rowIndex,
        error: redact(p.error).slice(0, 400),
        pageUrl: evidence.pageUrl,
        accountMatched: found.exactAccount,
        ...details,
      }, null, 2));
      evidence.detailsFile = rel(jsonFile);
      if (!found.exactAccount) evidence.note = 'page taken from the newest browser of this platform; account could not be matched exactly';
    })(), CAPTURE_BUDGET_MS);
  } catch (e: any) {
    evidence.note = `evidence capture failed: ${String(e?.message ?? e).slice(0, 120)}`;
  }
  return evidence;
}
