import { Page } from 'playwright';
import { execSync } from 'child_process';
import { injectUTM, UTM_PARAMS } from '../../utils/utm.js';
import { humanDelay, waitForPageReady } from '../stagehand.js';

const TITLE_SELECTOR = '[data-testid="editorTitleParagraph"]';
const BODY_SELECTOR = '[data-testid="editorParagraphText"]';
const EDITOR_SELECTOR = 'div.postArticle-content[contenteditable="true"]';

function normalizeMediumText(value: string): string {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function meaningfulTokens(value: string): Set<string> {
  return new Set(
    normalizeMediumText(value)
      .split(/[^\p{L}\p{N}]+/u)
      .filter(token => token.length >= 4),
  );
}

export interface MediumPasteAssessment {
  verified: boolean;
  addedChars: number;
  expectedChars: number;
  lengthRatio: number;
  tokenCoverage: number;
}

/**
 * Medium rewrites pasted HTML (smart quotes, spacing, headings and image
 * placeholders), so an exact leading substring is not a reliable signal.
 * Verify that the editor grew by most of the rendered article and contains a
 * broad set of its meaningful words instead.
 */
export function assessMediumPaste(
  baselineText: string,
  editorText: string,
  plainText: string,
): MediumPasteAssessment {
  const baseline = normalizeMediumText(baselineText);
  const editor = normalizeMediumText(editorText);
  const expected = normalizeMediumText(plainText);
  const addedChars = Math.max(0, editor.length - baseline.length);
  const expectedChars = expected.length;
  const lengthRatio = expectedChars === 0 ? 0 : addedChars / expectedChars;

  const expectedTokens = meaningfulTokens(expected);
  const editorTokens = meaningfulTokens(editor);
  let matchingTokens = 0;
  for (const token of expectedTokens) {
    if (editorTokens.has(token)) matchingTokens++;
  }
  const tokenCoverage = expectedTokens.size === 0 ? 0 : matchingTokens / expectedTokens.size;

  const minimumAddedChars = Math.min(100, expectedChars);
  return {
    verified:
      expectedChars > 0 &&
      addedChars >= minimumAddedChars &&
      lengthRatio >= 0.55 &&
      tokenCoverage >= 0.55,
    addedChars,
    expectedChars,
    lengthRatio,
    tokenCoverage,
  };
}

async function readVisibleEditorText(page: Page): Promise<string> {
  return page.locator(EDITOR_SELECTOR).evaluateAll((editors) => {
    const visibleEditors = editors.filter((editor) => {
      const element = editor as HTMLElement;
      const style = window.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0;
    });
    const candidates = visibleEditors.length > 0 ? visibleEditors : editors;
    return candidates
      .map(editor => (editor as HTMLElement).innerText || editor.textContent || '')
      .sort((left, right) => right.length - left.length)[0] || '';
  });
}

async function waitForMediumPaste(
  page: Page,
  baselineText: string,
  plainText: string,
  timeoutMs: number,
): Promise<{ editorText: string; assessment: MediumPasteAssessment }> {
  const deadline = Date.now() + timeoutMs;
  let editorText = '';
  let assessment = assessMediumPaste(baselineText, editorText, plainText);

  while (Date.now() < deadline) {
    editorText = await readVisibleEditorText(page);
    assessment = assessMediumPaste(baselineText, editorText, plainText);
    if (assessment.verified) return { editorText, assessment };
    await humanDelay(600, 900);
  }

  return { editorText, assessment };
}

async function copyRichHtml(page: Page, html: string): Promise<string> {
  const plainText = await page.evaluate((source) => {
    const doc = new DOMParser().parseFromString(source, 'text/html');
    return (doc.body.innerText || doc.body.textContent || '').trim();
  }, html);

  try {
    await page.evaluate(async ({ rich, plain }) => {
      const item = new ClipboardItem({
        'text/html': new Blob([rich], { type: 'text/html' }),
        'text/plain': new Blob([plain], { type: 'text/plain' }),
      });
      await navigator.clipboard.write([item]);
    }, { rich: html, plain: plainText });
    return plainText;
  } catch (error: any) {
    throw new Error(`Could not prepare Medium content clipboard: ${error.message}`);
  }
}

/**
 * Post to Medium (expects logged-in page)
 * Content Format: HTML
 */
export async function postToMedium(
  page: Page,
  title: string,
  htmlContent: string,
): Promise<{ success: true; postUrl: string; postText: string; postedAt: Date }> {
  // Minimize browser at start — stays minimized throughout
  try {
    const cdpMain = await page.context().newCDPSession(page);
    const { windowId } = await cdpMain.send('Browser.getWindowForTarget');
    await cdpMain.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } });
    await cdpMain.detach().catch(() => {});
  } catch { /* ignore */ }

  // UTM safety net — ensure correct UTMs before posting
  htmlContent = injectUTM(htmlContent, UTM_PARAMS.Medium);

  // Medium's header "Write" button no longer navigates: since late Nov 2026 it opens a
  // dropdown (Story / Note), so clicking it and waiting for /new-story always timed out
  // ("New story page did not load"). Open the story editor by URL instead.
  console.log('   Opening Medium story editor...');
  await page.goto('https://medium.com/new-story', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await waitForPageReady(page);
  try {
    await page.waitForURL('**/new-story**', { timeout: 15000 });
    await page.waitForSelector(TITLE_SELECTOR, { state: 'visible', timeout: 20000 });
    await page.waitForSelector(BODY_SELECTOR, { state: 'visible', timeout: 20000 });
    await page.waitForSelector(EDITOR_SELECTOR, { state: 'visible', timeout: 20000 });
    console.log('   New story page opened');
  } catch {
    // Fallback: header Write button -> "Story" menu item.
    try {
      await page.goto('https://medium.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForSelector('[data-testid="headerWriteButton"]', { timeout: 15000 });
      await page.click('[data-testid="headerWriteButton"]');
      // The dropdown item is <a role="menuitem" href="https://medium.com/new-story?...">Story</a>.
      const storyItem = page.locator('a[role="menuitem"][href*="/new-story"]').first();
      await storyItem.waitFor({ state: 'visible', timeout: 10000 });
      await storyItem.click();
      await humanDelay(800, 1300);
      await page.waitForURL('**/new-story**', { timeout: 15000 });
      await page.waitForSelector(TITLE_SELECTOR, { state: 'visible', timeout: 20000 });
      await page.waitForSelector(BODY_SELECTOR, { state: 'visible', timeout: 20000 });
      console.log('   New story page opened (via Write menu)');
    } catch {
      throw new Error('New story page did not load');
    }
  }

  await humanDelay(800, 1300);

  // Fill title — the live editor successfully handles Ctrl+A after the title
  // is focused. Do not block on an exact DOM text comparison afterwards:
  // Medium keeps formatting/placeholder nodes that can make a correct visible
  // title fail a strict textContent equality check.
  console.log('   Typing title...');
  try {
    const cleanTitle = String(title).trim();
    if (!cleanTitle) throw new Error('Medium title is empty');
    await page.waitForSelector(TITLE_SELECTOR, { state: 'visible', timeout: 10000 });
    await page.click(TITLE_SELECTOR);
    await humanDelay(500, 900);
    await page.keyboard.press('Control+A');
    await humanDelay(250, 450);
    await page.keyboard.press('Backspace');
    await humanDelay(250, 450);
    await page.keyboard.type(cleanTitle, { delay: 50 });
    await humanDelay(700, 1100);
    await page.keyboard.press('Enter');
    await humanDelay(600, 1000);
    console.log('   ✅ Title entered — continuing to content');
  } catch (error: any) {
    throw new Error(`Title field not writable: ${error.message}`);
  }

  console.log('   Preparing formatted article content...');
  const plainText = await copyRichHtml(page, htmlContent);
  if (!plainText) throw new Error('Medium article content is empty after HTML rendering');
  console.log('   ✅ Formatted content copied to clipboard');

  // Paste into the real body paragraph. Capture the editor before pasting so
  // the title cannot be mistaken for article content during verification.
  console.log('   Clicking paragraph field and pasting...');
  await page.waitForSelector(BODY_SELECTOR, { state: 'visible', timeout: 10000 });
  await page.waitForSelector(EDITOR_SELECTOR, { state: 'visible', timeout: 10000 });
  const baselineEditorText = await readVisibleEditorText(page);
  await page.locator(BODY_SELECTOR).first().click();
  await humanDelay(500, 900);
  await page.keyboard.press('Control+V');
  await humanDelay(1200, 1800);

  let pasteResult = await waitForMediumPaste(page, baselineEditorText, plainText, 18000);

  // A completely blank paste means the keyboard/clipboard event was missed.
  // Retry once only in that case; never retry after partial content because it
  // could duplicate an article that is still being processed by Medium.
  if (pasteResult.assessment.addedChars < 40) {
    console.warn('   ⚠️ First content paste was blank — retrying once...');
    await copyRichHtml(page, htmlContent);
    await page.waitForSelector(BODY_SELECTOR, { state: 'visible', timeout: 10000 });
    await page.locator(BODY_SELECTOR).first().click();
    await humanDelay(500, 900);
    await page.keyboard.press('Control+V');
    await humanDelay(1200, 1800);
    pasteResult = await waitForMediumPaste(page, baselineEditorText, plainText, 18000);
  }

  if (!pasteResult.assessment.verified) {
    const { addedChars, expectedChars, lengthRatio, tokenCoverage } = pasteResult.assessment;
    throw new Error(
      `Medium content paste incomplete: ${addedChars}/${expectedChars} rendered chars ` +
      `(${Math.round(lengthRatio * 100)}%), ${Math.round(tokenCoverage * 100)}% word coverage; refusing to publish`,
    );
  }
  console.log(
    `   ✅ Article content pasted and verified ` +
    `(${pasteResult.assessment.addedChars}/${pasteResult.assessment.expectedChars} rendered chars)`,
  );

  // Click publish button
  console.log('   Waiting 2 seconds before clicking Publish...');
  await humanDelay(1800, 2400);
  console.log('   Clicking pre-publish button...');
  try {
    await page.waitForSelector('button[data-action="show-prepublish"], button.js-publishButton', { timeout: 15000, state: 'visible' });
    await page.click('button[data-action="show-prepublish"], button.js-publishButton');
    await humanDelay(1000, 1600);
  } catch {
    throw new Error('Publish button not found');
  }

  // Wait and click final publish
  console.log('   Waiting 3 seconds before final Publish...');
  await humanDelay(2500, 3500);
  console.log('   Clicking final Publish button...');
  try {
    await page.waitForSelector('button:has-text("Publish")', { timeout: 15000, state: 'visible' });
    await page.click('button:has-text("Publish")');
    await humanDelay(1200, 1800);
  } catch {
    throw new Error('Final Publish button not found');
  }

  // Wait for success and copy link
  console.log('   Waiting 3 seconds for publish success popup...');
  await humanDelay(2500, 3500);
  console.log('   Clicking Copy Link button...');
  try {
    await page.waitForSelector('[data-testid="publishSuccessCopyLinkButton"]', { timeout: 15000, state: 'visible' });
    await page.click('[data-testid="publishSuccessCopyLinkButton"]');
    await humanDelay(800, 1200);
  } catch {
    throw new Error('Medium rate limit — cannot post for 24 hr');
  }

  // Read clipboard
  let postUrl = '';
  try {
    postUrl = await page.evaluate(() => navigator.clipboard.readText());
  } catch {
    try {
      postUrl = execSync('powershell -command Get-Clipboard', { timeout: 5000 }).toString().trim();
    } catch {
      postUrl = page.url();
    }
  }

  console.log(`   ✅ Post published successfully. URL: ${postUrl}`);
  return {
    success: true,
    postUrl,
    postText: htmlContent,
    postedAt: new Date(),
  };
}
