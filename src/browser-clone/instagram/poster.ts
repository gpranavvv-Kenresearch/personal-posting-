import { Page } from 'playwright';

// ── Selectors (from original script) ─────────────────────────────────────────

// Confirmed live 2026-10-02: the hashed utility-class selector this used to
// share between "Next" and "Share" buttons (ACTION_BUTTON_SELECTOR) no longer
// matches the Share button at all — Instagram recompiled its CSS and Share's
// classes diverged from Next's (Next happened to still match, Share didn't).
// Role-based lookup (already proven reliable for the Step 2 "Post" popup
// button below) isn't tied to any specific class list, so it survives these
// recompiles instead of silently breaking Step 5/7 again next time.
function nextButton(page: Page) {
  return page.getByRole('button', { name: 'Next', exact: true }).first();
}
function shareButton(page: Page) {
  return page.getByRole('button', { name: 'Share', exact: true }).first();
}

// Confirmed live 2026-09-23 via real DOM: the actual aria-label is
// "Add a caption...", not "Write a caption..." — the mismatch was why the
// caption step timed out and the whole post aborted before ever reaching
// Share.
const CAPTION_SELECTOR =
  'div[aria-label="Add a caption..."][contenteditable="true"]';

const CROP_BUTTON_SELECTOR =
  'svg[aria-label="Select crop"]';

// The crop popup's aspect-ratio options (Original, 1:1, 4:5, 16:9) are hashed
// utility-class divs with role="button" — same fragile pattern that broke
// the Share button. Target by the visible "Original" label text instead so
// a class recompile can't silently break this step again.
function originalCropOption(page: Page) {
  return page.getByText('Original', { exact: true }).first();
}

const CLOSE_BUTTON_SELECTOR = 'svg[aria-label="Close"]';

// ── Timings ───────────────────────────────────────────────────────────────────

const FIRST_CLICK_DELAY    = 2000;
const BETWEEN_CLICKS       = 1000;
const AFTER_SECOND_CLICK   = 3000;
const AFTER_THIRD_CLICK    = 5000;
const NEXT_TIMEOUT         = 15000;
const SHARE_TIMEOUT        = 20000;
const CLOSE_TIMEOUT        = 10000;
const WAIT_BEFORE_CLOSE    = 8000;
const URL_EXTRACT_WAIT     = 5000;
const URL_EXTRACT_RETRIES  = 4;

// ── Post result ───────────────────────────────────────────────────────────────

export interface InstagramPostResult {
  success: boolean;
  error?: string;
  postUrl?: string;
}

// Instagram's share-confirmation dialog never exposes the new post's URL
// directly, so after Share we go to the profile and read the newest post
// tile's href (first grid item = most recent post). Retries because the
// grid can take a few seconds to show the just-published post.
async function extractLatestPostUrl(page: Page): Promise<string> {
  for (let attempt = 1; attempt <= URL_EXTRACT_RETRIES; attempt++) {
    await page.waitForTimeout(URL_EXTRACT_WAIT);
    try {
      const profileLink = page
        .locator('img[alt$="\'s profile picture"]')
        .first()
        .locator('xpath=ancestor::a[1]');
      const profileHref = await profileLink.getAttribute('href', { timeout: 3000 });
      if (profileHref) {
        await page.goto(`https://www.instagram.com${profileHref}`, { waitUntil: 'domcontentloaded' });
      }

      const firstPost = page.locator('a[href*="/p/"]').first();
      await firstPost.waitFor({ state: 'visible', timeout: 5000 });
      const postHref = await firstPost.getAttribute('href');
      if (postHref) {
        return `https://www.instagram.com${postHref}`;
      }
    } catch {
      // fall through to retry
    }
    console.log(`   Post URL not found yet (attempt ${attempt}/${URL_EXTRACT_RETRIES})`);
  }
  return '';
}

// ── Post to Instagram ─────────────────────────────────────────────────────────

export async function postToInstagram(
  page: Page,
  params: { filePath: string; description: string }
): Promise<InstagramPostResult> {
  const { filePath, description } = params;

  try {
    await page.waitForTimeout(FIRST_CLICK_DELAY);

    // Step 1: Click + (create) icon
    const plusIcon = page.locator('path[d="M21 11h-8V3a1 1 0 1 0-2 0v8H3a1 1 0 1 0 0 2h8v8a1 1 0 1 0 2 0v-8h8a1 1 0 1 0 0-2Z"]').first();
    await plusIcon.waitFor({ state: 'visible', timeout: 10000 });
    await plusIcon.click();
    console.log('   Clicked + icon');

    await page.waitForTimeout(BETWEEN_CLICKS);

    // Step 2: Click "Post" option in the + icon popup — confirmed live
    // 2026-10 that Instagram now sometimes opens the upload dialog directly
    // from the + icon, skipping this menu entirely, which made the required
    // wait here time out and fail the whole post. Treat it as optional.
    try {
      const popupBtn = page.getByText('Post', { exact: true }).first();
      await popupBtn.waitFor({ state: 'visible', timeout: 4000 });
      await popupBtn.click();
      console.log('   Clicked popup action button');
      await page.waitForTimeout(AFTER_SECOND_CLICK);
    } catch {
      console.log('   "Post" popup skipped (upload dialog opened directly)');
    }

    // Step 3: Click "Select from computer" — set up file chooser first
    const fileChooserPromise = page.waitForEvent('filechooser');
    const selectBtn = page.locator('button._aswp._aswr._aswu._asw_._asx2:has-text("Select from computer")').first();
    await selectBtn.waitFor({ state: 'visible', timeout: 10000 });
    await selectBtn.click();
    console.log('   Clicked "Select from computer"');

    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles(filePath);
    console.log(`   Selected file: ${filePath}`);

    await page.waitForTimeout(AFTER_THIRD_CLICK);

    // Step 4: Crop + popup after crop
    try {
      const cropIcon = page.locator(CROP_BUTTON_SELECTOR).first();
      await cropIcon.waitFor({ state: 'visible', timeout: NEXT_TIMEOUT });
      await cropIcon.click();
      console.log('   Clicked crop icon');

      await page.waitForTimeout(BETWEEN_CLICKS);

      const cropPopupBtn = originalCropOption(page);
      await cropPopupBtn.waitFor({ state: 'visible', timeout: NEXT_TIMEOUT });
      await cropPopupBtn.click();
      console.log('   Clicked "Original" crop option');

      await page.waitForTimeout(BETWEEN_CLICKS);
    } catch {
      console.log('   Crop step skipped (not visible)');
    }

    // Step 5: Next → Next
    for (let i = 1; i <= 2; i++) {
      const nextBtn = nextButton(page);
      await nextBtn.waitFor({ state: 'visible', timeout: NEXT_TIMEOUT });
      await nextBtn.click();
      console.log(`   Clicked Next (${i}/2)`);
      await page.waitForTimeout(BETWEEN_CLICKS);
    }

    // Step 6: Fill caption
    if (description) {
      const caption = page.locator(CAPTION_SELECTOR).first();
      await caption.waitFor({ state: 'visible', timeout: NEXT_TIMEOUT });
      await caption.click();
      // This is a Lexical-based rich text editor (data-lexical-editor="true"),
      // same class of editor as LinkedIn's composer — .fill() sets the DOM
      // value directly without going through Lexical's own input handling,
      // which can leave its internal model empty/stale. Type via the
      // keyboard API instead, same fix already confirmed working there.
      await page.keyboard.type(description, { delay: 10 });
      console.log('   Filled caption');
      await page.waitForTimeout(BETWEEN_CLICKS);
    }

    // Step 7: Share
    const shareBtn = shareButton(page);
    await shareBtn.waitFor({ state: 'visible', timeout: SHARE_TIMEOUT });
    await shareBtn.click();
    console.log('   Clicked Share');

    // Give the upload/processing a real window to finish before touching
    // Close — clicking too soon risks closing mid-share.
    await page.waitForTimeout(WAIT_BEFORE_CLOSE);

    // Step 8: Close dialog
    try {
      const closeBtn = page.locator(CLOSE_BUTTON_SELECTOR).first();
      await closeBtn.waitFor({ state: 'visible', timeout: CLOSE_TIMEOUT });
      await closeBtn.click();
      console.log('   Clicked Close');
      await page.waitForTimeout(BETWEEN_CLICKS);
    } catch {
      console.log('   Close step skipped (not visible)');
    }

    // Step 9: Extract the published post's URL (waits 5s, retries up to 4x)
    const postUrl = await extractLatestPostUrl(page);
    if (postUrl) {
      console.log(`   Post URL: ${postUrl}`);
    } else {
      console.log('   ⚠️ Could not extract post URL after retries');
    }

    return { success: true, postUrl };

  } catch (err: any) {
    console.error(`   ❌ Instagram post failed: ${err.message}`);
    return { success: false, error: err.message };
  }
}
