/**
 * redditSession.ts — one human-paced nurture session for ONE account, in a visible window.
 * Scrolls a subreddit, upvotes a short list of chosen posts, posts a short list of reviewed comments.
 * The browser is LEFT OPEN at the end; close it by hand (the process exits when the window closes).
 *
 *   npx tsx src/scripts/redditSession.ts <nickname> <scan.json> <upvoteIdx,..> <commentIdx:file,..> [subredditUrl]
 *   e.g. profile1 logs/reddit/scan-saudiarabia.json 0,12,13,16,20,23 13:logs/reddit/c1.txt,20:logs/reddit/c2.txt
 *
 * Never run against posts or comments from another of our own accounts (docs/REDDIT-RULEBOOK.md section 6).
 */
import fs from 'fs';
import path from 'path';
import type { Page } from 'playwright';
import { loginToReddit } from '../browser/reddit/login.js';
import { humanDelay } from '../browser/stagehand.js';

const rand = (a: number, b: number) => Math.floor(Math.random() * (b - a + 1)) + a;
const log: any[] = [];
const note = (o: any) => { log.push({ at: new Date().toISOString(), ...o }); console.log(JSON.stringify(o)); };

async function wander(page: Page, steps = rand(2, 4)) {
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, rand(220, 620));
    await humanDelay(900, 2600);
  }
}

async function upvote(page: Page, permalink: string): Promise<boolean> {
  const post = page.locator(`shreddit-post[permalink="${permalink}"]`).first();
  if (!(await post.count())) return false;
  await post.scrollIntoViewIfNeeded();
  await humanDelay(2500, 6000);                       // "read" it first
  const btn = post.locator('button[upvote], button[aria-label="Upvote"]').first();
  if (!(await btn.count())) return false;
  if ((await btn.getAttribute('aria-pressed')) === 'true') return true;
  await btn.click();
  await humanDelay(800, 1500);
  return (await btn.getAttribute('aria-pressed')) === 'true';
}

async function comment(page: Page, permalink: string, text: string): Promise<boolean> {
  await page.goto(new URL(permalink, 'https://www.reddit.com').toString(), { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('shreddit-post', { timeout: 20000 });
  await humanDelay(4000, 8000);
  await wander(page, 2);
  const host = page.locator('comment-composer-host').first();
  await host.waitFor({ state: 'attached', timeout: 15000 });
  await host.scrollIntoViewIfNeeded();
  await humanDelay(1500, 3000);
  await host.click({ position: { x: 60, y: 20 } });
  await humanDelay(1200, 2200);
  const editor = page.locator('shreddit-composer [contenteditable="true"], comment-composer-host [contenteditable="true"], div[contenteditable="true"][role="textbox"]').first();
  await editor.waitFor({ state: 'visible', timeout: 10000 });
  await editor.click();
  const paras = text.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  for (let i = 0; i < paras.length; i++) {
    await page.keyboard.insertText(paras[i]);
    if (i < paras.length - 1) { await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); }
    await humanDelay(1500, 3500);
  }
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
  if (norm(await editor.innerText()) !== norm(text)) { note({ step: 'comment', permalink, ok: false, why: 'editor text mismatch' }); return false; }
  await humanDelay(4000, 9000);                        // re-read before sending
  await host.getByRole('button', { name: 'Comment', exact: true }).click();
  await humanDelay(6000, 9000);
  const needle = norm(text).slice(0, 25);
  const shown = (await page.locator('shreddit-comment').allInnerTexts()).some(t => norm(t).includes(needle));
  return shown;
}

async function main() {
  const [nickname, scanFile, upArg, comArg, subUrl] = process.argv.slice(2);
  if (!nickname || !scanFile || !upArg || !comArg) { console.error('Usage: see file header'); process.exit(1); }
  const scan: any[] = JSON.parse(fs.readFileSync(scanFile, 'utf8'));
  const ups = (upArg === '-' ? [] : upArg.split(',')).map(Number).map(i => scan[i]?.permalink).filter(Boolean) as string[];
  const coms = comArg.split(',').map(s => { const [i, f] = s.split(':'); return { permalink: scan[Number(i)]?.permalink as string, text: fs.readFileSync(f, 'utf8').trim() }; }).filter(c => c.permalink);
  const feedUrl = subUrl || 'https://www.reddit.com/r/saudiarabia/hot/';

  const page = await loginToReddit({ nickname, visible: true });
  page.context().on('close', () => process.exit(0));
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const logFile = path.resolve(`logs/reddit/session-${stamp}.json`);
  fs.mkdirSync(path.dirname(logFile), { recursive: true });

  try {
    await page.goto(feedUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('shreddit-post', { timeout: 20000 });
    await humanDelay(4000, 7000);

    // Pass 1: scroll the feed, upvote chosen posts as they come into view
    const pending = new Set(ups);
    for (let round = 0; round < 18 && pending.size; round++) {
      for (const p of [...pending]) {
        if (await page.locator(`shreddit-post[permalink="${p}"]`).count()) {
          const ok = await upvote(page, p);
          note({ step: 'upvote', permalink: p, ok });
          pending.delete(p);
          await humanDelay(9000, 30000);
        }
      }
      await wander(page);
      await humanDelay(3000, 9000);
    }
    for (const p of pending) note({ step: 'upvote', permalink: p, ok: false, why: 'not seen in feed' });

    // Pass 2: comments, with a gap between them, returning to the feed in between
    for (let i = 0; i < coms.length; i++) {
      if (i > 0) {
        await page.goto(feedUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await humanDelay(3000, 6000);
        await wander(page, 3);
        await humanDelay(20000, 45000);
      }
      let ok = false;
      try { ok = await comment(page, coms[i].permalink, coms[i].text); }
      catch (e: any) { note({ step: 'comment', permalink: coms[i].permalink, ok: false, why: e.message }); continue; }
      note({ step: 'comment', permalink: coms[i].permalink, ok });
      await page.screenshot({ path: path.resolve(`logs/reddit/${stamp}-comment-${i + 1}.png`) });
    }

    await page.goto(feedUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await wander(page, 3);
  } catch (e: any) {
    note({ step: 'error', why: e.message });
  }
  try { fs.writeFileSync(path.join(path.resolve('.sessions/reddit', nickname), 'cookie-backup.json'), JSON.stringify(await page.context().cookies())); } catch { /* best effort */ }
  fs.writeFileSync(logFile, JSON.stringify(log, null, 2), 'utf8');
  console.log(`SESSION DONE. Log: ${logFile}. Browser left open; close the window yourself.`);
  await new Promise(() => {});                         // stay alive so the window stays open
}

main().catch(e => { console.error('Failed:', e.message); process.exit(1); });
