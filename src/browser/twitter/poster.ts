import { Page } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { humanDelay } from '../stagehand.js';
import { preparePlainSocialPost } from '../../utils/socialText.js';
import 'dotenv/config';

// ── Image attach ────────────────────────────────────────────────────────────
// Primary: set the file directly on the underlying <input type="file"> —
// this never clicks the visible "Add photos or video" button, so it never
// triggers X's own click handler and therefore never risks a real native OS
// file-open dialog popping up and blocking the flow (confirmed live: the
// click+filechooser approach alone let the native dialog through).
// Fallback: click+filechooser-interception, same pattern as
// linkedin/imagePoster.ts, for when the raw input isn't directly reachable.
const FILE_INPUT_SEL = 'input[data-testid="fileInput"]';
const ADD_MEDIA_BUTTON_SEL = 'button[aria-label="Add photos or video"]';
const MODERN_FILE_INPUT_SEL = '[role="dialog"] input[type="file"]';
const MODERN_TEXTAREA_SEL = '[role="dialog"] textarea[aria-label="What\'s happening?"]';
type ComposerMode = 'legacy' | 'modern';

async function attachImage(page: Page, imagePath: string): Promise<boolean> {
  if (!fs.existsSync(imagePath)) {
    console.warn(`   ⚠️ Image not found at path: ${imagePath} — posting text only`);
    return false;
  }
  const absImagePath = path.resolve(imagePath);

  try {
    if (await page.waitForSelector(MODERN_FILE_INPUT_SEL, { state: 'attached', timeout: 1500 }).catch(() => null)) {
      await page.locator(MODERN_FILE_INPUT_SEL).first().setInputFiles(absImagePath);
      await humanDelay(2500, 3500);
      return true;
    }
    const fileInput = page.locator(FILE_INPUT_SEL).first();
    if (await page.waitForSelector(FILE_INPUT_SEL, { state: 'attached', timeout: 1500 }).catch(() => null)) {
      await fileInput.setInputFiles(absImagePath);
      await humanDelay(2500, 3500); // let the image preview render before typing
      return true;
    }
  } catch (err: any) {
    console.warn(`   ⚠️ Direct file-input upload failed, falling back to click+filechooser: ${err.message?.split('\n')[0] ?? err}`);
  }

  const addMediaBtn = page.locator(ADD_MEDIA_BUTTON_SEL).first();
  try {
    const visible = await addMediaBtn.isVisible({ timeout: 5000 }).catch(() => false);
    if (!visible) {
      console.warn('   ⚠️ "Add photos or video" button not found — posting text only');
      return false;
    }
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 10_000 }),
      addMediaBtn.click({ force: true }),
    ]);
    await fileChooser.setFiles(absImagePath);
    await humanDelay(2500, 3500);
    return true;
  } catch (err: any) {
    console.warn(`   ⚠️ Image upload failed (continuing text-only): ${err.message?.split('\n')[0] ?? err}`);
    return false;
  }
}

// Simulates real keystroke typing — `insertText` bypasses key events and is
// detected as automation. This fires actual keydown/keypress/keyup per char.
async function humanType(page: Page, text: string): Promise<void> {
  for (const char of text) {
    await page.keyboard.type(char, { delay: Math.floor(Math.random() * 55) + 25 });
    if (Math.random() < 0.04) await humanDelay(80, 250); // occasional natural pause
  }
}

// ── Type + verify ───────────────────────────────────────────────────────────
// X occasionally drops keystrokes mid-type (focus hiccups, React re-renders),
// leaving the composer with truncated/garbled text. After typing, read back
// what's actually in the composer and compare — if it doesn't match, clear
// the box (Ctrl+A, Backspace) and retype, up to a few attempts.

function normalizeForCompare(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

async function typeWithVerification(
  page: Page,
  slotIndex: number,
  text: string,
  maxAttempts = 3,
  mode: ComposerMode = 'legacy',
): Promise<void> {
  const selector = mode === 'modern' ? MODERN_TEXTAREA_SEL : `[data-testid="tweetTextarea_${slotIndex}"]`;
  await page.waitForSelector(selector, { state: 'visible', timeout: 10000 });
  const textarea = page.locator(selector).first();
  const expected = normalizeForCompare(text);

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await humanType(page, text);
    await humanDelay(500, 800);

    const actual = normalizeForCompare(mode === 'modern'
      ? await textarea.inputValue().catch(() => '')
      : await textarea.innerText().catch(() => ''));
    if (actual === expected) return;

    console.log(`   ⚠️ Typed text incomplete/mismatched (attempt ${attempt}/${maxAttempts}) — clearing and retyping...`);
    await textarea.click().catch(() => {});
    await page.keyboard.press('Control+A');
    await humanDelay(150, 300);
    await page.keyboard.press('Backspace');
    await humanDelay(300, 500);
  }

  console.warn(`   ⚠️ Tweet text still doesn't match expected content after ${maxAttempts} attempts — proceeding with what's typed.`);
}

// ── Character counter ──────────────────────────────────────────────────────
// Reads the X composer counter (e.g. "-2" means 2 chars over the limit).

async function getCharCounter(page: Page): Promise<number | null> {
  try {
    const el = page.locator(
      'div.css-146c3p1.r-n6v787.r-1l4fgox.r-285fr0.r-q4m81j.r-9l7dzd'
    ).first();
    const visible = await el.isVisible({ timeout: 2000 }).catch(() => false);
    if (!visible) return null;
    const text = (await el.innerText()).trim();
    const num = parseInt(text, 10);
    return isNaN(num) ? null : num;
  } catch {
    return null;
  }
}

// ── Content trimmer ────────────────────────────────────────────────────────
// Removes exactly `charsToRemove` characters from the editable portion of a
// tweet (working from the end), leaving URLs and hashtags untouched.

function trimTweetContent(text: string, charsToRemove: number): string {
  const protectedPattern = /(https?:\/\/\S+|#\w+)/g;

  // Split into alternating [editable, protected, editable, ...] segments
  const segments: Array<{ text: string; isProtected: boolean }> = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = protectedPattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, match.index), isProtected: false });
    }
    segments.push({ text: match[0], isProtected: true });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), isProtected: false });
  }

  // Remove chars from editable segments, working from the end
  let toRemove = charsToRemove;
  for (let i = segments.length - 1; i >= 0 && toRemove > 0; i--) {
    if (segments[i].isProtected) continue;
    const seg = segments[i].text;
    if (seg.length <= toRemove) {
      toRemove -= seg.length;
      segments[i] = { text: '', isProtected: false };
    } else {
      segments[i] = { text: seg.slice(0, seg.length - toRemove).trimEnd(), isProtected: false };
      toRemove = 0;
    }
  }

  return segments.map(s => s.text).join('').trimEnd();
}

// ── Popup dismissal ────────────────────────────────────────────────────────
// Silently closes any modal/overlay that X shows on page load before posting.

async function dismissPopups(page: Page): Promise<void> {
  await humanDelay(1500, 2000);

  const popups = [
    { selector: '[data-testid="confirmationSheetConfirm"]',       label: 'consent confirm' },
    { selector: '[data-testid="confirmationSheetCancel"]',         label: 'notification decline' },
    { selector: '[data-testid="sheetDialog"] [aria-label="Close"]',label: 'sheet dialog close' },
    { selector: 'div[role="dialog"] [aria-label="Close"]',         label: 'dialog close' },
    { selector: '[data-testid="app-bar-close"]',                   label: 'app bar close' },
  ];

  for (const popup of popups) {
    try {
      const el = page.locator(popup.selector).first();
      const visible = await el.isVisible({ timeout: 1500 }).catch(() => false);
      if (visible) {
        console.log(`   🚫 Dismissing popup: ${popup.label}`);
        await el.click({ force: true });
        await humanDelay(500, 800);
      }
    } catch {
      // Popup not present — continue
    }
  }
}

async function openTweetComposer(page: Page, xHandle: string): Promise<ComposerMode> {
  const loginFieldSelector = 'input[autocomplete="username"], input[name="text"], input[placeholder*="Email or username"]';
  await page.waitForSelector(`${MODERN_TEXTAREA_SEL}, [data-testid="tweetTextarea_0"], ${loginFieldSelector}`, {
    state: 'visible', timeout: 15000,
  }).catch(() => {});
  if (await page.locator(loginFieldSelector).first().isVisible().catch(() => false)) {
    throw new Error(`X_SESSION_NOT_AUTHENTICATED:${xHandle} — Email or username field appeared; row skipped`);
  }

  if (await page.locator(MODERN_TEXTAREA_SEL).first().isVisible().catch(() => false)) {
    await page.locator(MODERN_TEXTAREA_SEL).first().click();
    return 'modern';
  }

  const inlineComposer = page.locator('[data-testid="tweetTextarea_0"]').first();
  if (await inlineComposer.isVisible().catch(() => false)) {
    await inlineComposer.click();
    return 'legacy';
  }

  const outDir = path.resolve('logs', 'x-composer-debug');
  fs.mkdirSync(outDir, { recursive: true });
  const debugPath = path.join(outDir, `${xHandle.replace(/[^a-z0-9_-]/gi, '_')}-${Date.now()}.png`);
  await page.screenshot({ path: debugPath, fullPage: true }).catch(() => {});
  const url = page.url();
  const title = await page.title().catch(() => '');
  if (await page.locator(loginFieldSelector).first().isVisible().catch(() => false)
    || /^https:\/\/x\.com\/?(?:[?#].*)?$/i.test(url) || url.includes('/i/flow/login')) {
    throw new Error(`X_SESSION_NOT_AUTHENTICATED:${xHandle} — redirected to ${url}; screenshot: ${debugPath}`);
  }
  throw new Error(`X_COMPOSER_NOT_FOUND: ${xHandle} at ${url} (${title}); screenshot: ${debugPath}`);
}

async function findPublishedTweetUrl(page: Page, tweetText: string): Promise<string> {
  const profileSelector = 'a[data-testid="AppTabBar_Profile_Link"], a[aria-label="Profile"]';
  await page.waitForSelector(profileSelector, { state: 'visible', timeout: 10000 });
  const profileHref = await page.locator(profileSelector).first().getAttribute('href');
  if (!profileHref) throw new Error('X profile link has no href');
  await page.goto(new URL(profileHref, 'https://x.com').toString(), { waitUntil: 'commit', timeout: 20000 });
  await humanDelay(1500, 2200);

  const expectedStart = normalizeForCompare(tweetText).slice(0, 45);
  for (let attempt = 1; attempt <= 3; attempt++) {
    await page.waitForSelector('article', { state: 'visible', timeout: 10000 }).catch(() => {});
    const articles = page.locator('article');
    const count = Math.min(await articles.count(), 20);
    for (let index = 0; index < count; index++) {
      const article = articles.nth(index);
      const displayed = normalizeForCompare(await article.innerText().catch(() => ''));
      if (!displayed.includes(expectedStart)) continue;
      const hrefs = await article.locator('a[href*="/status/"]').evaluateAll(links =>
        links.map(link => link.getAttribute('href') || ''),
      );
      const href = hrefs.find(value => /^\/[^/]+\/status\/\d+/.test(value));
      if (href) return new URL(href, 'https://x.com').origin + new URL(href, 'https://x.com').pathname;
    }
    if (attempt < 3) {
      await humanDelay(1500, 2200);
      await page.reload({ waitUntil: 'commit', timeout: 20000 });
    }
  }
  return '';
}

export async function postTweet(page: Page, tweetText: string, handle?: string, imagePath?: string) {
  tweetText = preparePlainSocialPost(tweetText);
  const xHandle = handle || process.env.X_HANDLE!;

  console.log('   Opening X composer directly...');
  await page.goto('https://x.com/compose/post', { waitUntil: 'commit', timeout: 20000 });
  await humanDelay(800, 1200);

  console.log('   Opening tweet composer...');
  const composerMode = await openTweetComposer(page, xHandle);
  await humanDelay(1000, 1500);

  if (imagePath) {
    console.log('   Attaching image...');
    const attached = await attachImage(page, imagePath);
    if (!attached) throw new Error('X image upload failed; post was not published');
    if (attached) {
      // Uploading the image can shift focus onto the thumbnail's "Add
      // description" (alt-text) overlay instead of leaving it on the main
      // composer — confirmed live: typed text was landing there instead of
      // the tweet body. Explicitly re-click the real composer box before
      // typing so focus is never ambiguous.
      console.log('   Re-focusing tweet composer after image upload...');
      const editorSelector = composerMode === 'modern' ? MODERN_TEXTAREA_SEL : '[data-testid="tweetTextarea_0"]';
      await page.waitForSelector(editorSelector, { state: 'visible', timeout: 10000 });
      await page.locator(editorSelector).first().click({ force: true });
      await humanDelay(500, 800);
    }
  }

  console.log('   Typing tweet...');
  await typeWithVerification(page, 0, tweetText, 3, composerMode);
  await humanDelay(800, 1200);

  // Fit existing sheet text without generating replacement content. Keep the
  // report URL and hashtags intact when X's weighted counter differs.
  let counter = await getCharCounter(page);
  if (counter !== null && counter < 0) {
    const excess = Math.abs(counter);
    const shorter = trimTweetContent(tweetText, excess + 1);
    if (!shorter || shorter === tweetText) throw new Error(`TWEET_OVER_LIMIT:${excess}`);
    console.log(`   ⚠️ Tweet over limit by ${excess} chars — shortening existing text`);
    await page.keyboard.press('Escape');
    await humanDelay(250, 400);
    const editorSelector = composerMode === 'modern' ? MODERN_TEXTAREA_SEL : '[data-testid="tweetTextarea_0"]';
    await page.waitForSelector(editorSelector, { state: 'visible', timeout: 5000 });
    await page.locator(editorSelector).first().click({ force: true });
    await humanDelay(250, 400);
    await page.keyboard.press('Control+A');
    await humanDelay(200, 300);
    await page.keyboard.press('Backspace');
    await humanDelay(300, 500);
    tweetText = shorter;
    await typeWithVerification(page, 0, tweetText, 3, composerMode);
    counter = await getCharCounter(page);
    if (counter !== null && counter < 0) throw new Error(`TWEET_OVER_LIMIT:${Math.abs(counter)}`);
  }

  console.log('   Clicking Post...');
  if (composerMode === 'modern') {
    await page.waitForSelector('[role="dialog"]', { state: 'visible', timeout: 10000 });
    const postButton = page.getByRole('dialog').getByRole('button', { name: 'Post', exact: true }).first();
    await postButton.click({ timeout: 30000 });
    await humanDelay(1000, 1500);
    await page.waitForSelector('[role="dialog"]', { state: 'hidden', timeout: 30000 });
  } else {
    // Legacy composer supports Ctrl+Enter; click only if it stayed open.
    await page.keyboard.down('Control');
    await page.keyboard.press('Enter');
    await page.keyboard.up('Control');
    await humanDelay(1000, 1500);

    const postButton = page.getByRole('button', { name: 'Post', exact: true });
    if (await postButton.isVisible({ timeout: 3000 }).catch(() => false)) {
      await postButton.click({ force: true });
    }
  }
  await humanDelay(3000, 3000);

  const tweetUrl = await findPublishedTweetUrl(page, tweetText).catch(err => {
    console.warn(`   ⚠️ Could not verify new post URL on own profile: ${err.message}`);
    return '';
  });
  console.log(tweetUrl ? `   Verified Tweet URL: ${tweetUrl}` : '   ⚠️ New post URL could not be verified on own profile');
  return { success: true, tweetUrl, tweetText, postedAt: new Date() };
}

export async function postThread(page: Page, tweets: string[], handle?: string) {
  tweets = tweets.map(preparePlainSocialPost);
  const xHandle = handle || process.env.X_HANDLE!;

  if (!tweets.length) throw new Error('postThread: tweets array is empty');

  // Diagnostic: log char count of each tweet
  tweets.forEach((t, i) => console.log(`   Tweet ${i + 1}: ${t.length} chars`));

  console.log(`   Navigating to home (thread: ${tweets.length} tweets)...`);
  await page.goto('https://x.com/home', { waitUntil: 'domcontentloaded' });
  await humanDelay(2000, 3000);

  await dismissPopups(page).catch(() => {});
  await humanDelay(500, 800);

  console.log('   Opening tweet composer...');
  await openTweetComposer(page, xHandle);
  await humanDelay(1000, 1500);

  for (let i = 0; i < tweets.length; i++) {
    const tweet = tweets[i];

    // Focus the correct textarea for this slot
    const textareaSel = `[data-testid="tweetTextarea_${i}"]`;
    const textarea = page.locator(textareaSel).first();
    await textarea.waitFor({ state: 'visible', timeout: 10000 });
    await textarea.click();
    await humanDelay(500, 800);

    console.log(`   Typing tweet ${i + 1}/${tweets.length}...`);
    await typeWithVerification(page, i, tweet);
    await humanDelay(800, 1200);

    // If not the last tweet — click Add post button to open next slot
    if (i < tweets.length - 1) {
      const addBtn = page.locator('[data-testid="addButton"]').last();
      await addBtn.waitFor({ state: 'visible', timeout: 8000 });
      await addBtn.click();
      await humanDelay(1000, 1500);
    }
  }

  // Blur the textarea so the Post button becomes fully interactive
  await page.keyboard.press('Escape');
  await humanDelay(500, 800);
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await humanDelay(800, 1200);

  // Diagnostic: log Post button state
  const btnState = await page.evaluate(() => {
    const btns = document.querySelectorAll('[data-testid="tweetButton"]');
    const last = btns[btns.length - 1] as HTMLElement | undefined;
    if (!last) return 'NO BUTTON FOUND';
    return `count=${btns.length} aria-disabled=${last.getAttribute('aria-disabled')} disabled=${last.hasAttribute('disabled')} text="${last.innerText}"`;
  });
  console.log(`   Post button state: ${btnState}`);

  console.log('   Clicking Post all (thread)...');

  const isPosted = async () => {
    const composer = page.locator('[data-testid="tweetTextarea_0"]');
    return !(await composer.isVisible({ timeout: 1500 }).catch(() => false));
  };

  // 1. Real mouse click via bounding box — most reliable for React buttons
  const btn = page.locator('[data-testid="tweetButton"]').last();
  const box = await btn.boundingBox().catch(() => null);
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await humanDelay(200, 400);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    console.log('   Tried real mouse click on tweetButton...');
    await humanDelay(2000, 3000);
  }

  if (await isPosted()) {
    console.log('   ✅ Posted via mouse click');
  } else {
    // 2. Playwright force click
    if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await btn.scrollIntoViewIfNeeded();
      await btn.click({ force: true });
      console.log('   Tried Playwright force click...');
      await humanDelay(2000, 3000);
    }

    if (await isPosted()) {
      console.log('   ✅ Posted via force click');
    } else {
      // 3. Ctrl+Enter
      await page.keyboard.down('Control');
      await page.keyboard.press('Enter');
      await page.keyboard.up('Control');
      console.log('   Tried Ctrl+Enter...');
      await humanDelay(2000, 3000);

      if (await isPosted()) {
        console.log('   ✅ Posted via Ctrl+Enter');
      } else {
        // 4. Shift+Enter last resort
        await page.keyboard.down('Shift');
        await page.keyboard.press('Enter');
        await page.keyboard.up('Shift');
        console.log('   Tried Shift+Enter...');
        await humanDelay(2000, 3000);
        console.log(await isPosted() ? '   ✅ Posted via Shift+Enter' : '   ⚠️ Post may not have gone through');
      }
    }
  }
  await humanDelay(3000, 4000);

  // Get URL of the first tweet (thread root)
  let tweetUrl = '';
  const getShareUrl = async (): Promise<string> => {
    const shareBtn = page.locator('button[aria-label="Share post"]').first();
    await shareBtn.waitFor({ timeout: 5000 });
    await shareBtn.click({ force: true });
    await humanDelay(2000, 3000);
    const copyLink = page.locator('span.css-1jxf684').filter({ hasText: 'Copy link' }).first();
    await copyLink.waitFor({ timeout: 3000 });
    await copyLink.click({ force: true });
    await humanDelay(800, 1000);
    return await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  };

  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      console.log(`   Getting thread URL (attempt ${attempt}/5)...`);
      const clip = await getShareUrl();
      tweetUrl = clip.startsWith('http') ? clip : '';
      if (tweetUrl) break;
      await humanDelay(2000, 3000);
    } catch (err: any) {
      console.log(`   ⚠️ Attempt ${attempt} failed: ${err.message?.slice(0, 80)}`);
      await humanDelay(2000, 3000);
    }
  }

  console.log(tweetUrl ? `   Thread URL: ${tweetUrl}` : '   ⚠️ Thread posted but URL not captured');
  return { success: true, tweetUrl, tweetText: tweets[0], postedAt: new Date() };
}
