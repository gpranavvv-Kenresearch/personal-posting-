import { chromium } from 'playwright';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/**
 * Telegraph has no sign-up/login at all — telegra.ph opens directly into a
 * live editor (Title / Your name / Your story...), and clicking Publish
 * mints the page immediately (confirmed live 2026-09-08). No persistent
 * session, no account file — a fresh anonymous browser per post is enough.
 */
function htmlToTelegraphParagraphs(html: string): string[] {
  let text = html || '';
  // Replace <a href="url">label</a> with the raw url so typing it + a space
  // lets Telegraph's own autolink-on-space matcher turn it into a real link
  // (confirmed live: Playwright's locator.fill()/pressSequentially() silently
  // no-op against this Quill-based editor — only real per-keystroke
  // page.keyboard.type() registers, so the link must come from typed text,
  // not from injecting an <a> node into the DOM directly).
  text = text.replace(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>[\s\S]*?<\/a>/gi, '$1');
  const blocks = text.split(/<\/p>|<br\s*\/?>|\n{2,}/i);
  return blocks
    .map(b => b
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim())
    .filter(Boolean);
}

export async function postToTelegraph(
  title: string,
  authorName: string,
  bodyHtml: string,
): Promise<{ url: string }> {
  const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
  try {
    // Clipboard permissions: the body is pasted from a real OS-level copy of the
    // rendered HTML (a synthetic paste event does NOT register in Telegraph's editor —
    // probed 2026-10-05; a real copy keeps h3/p/ul/li and <a> links).
    const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    await page.goto('https://telegra.ph', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await sleep(1000);

    console.log('   Filling title...');
    await page.click('h1[data-placeholder="Title"]');
    await page.keyboard.type(title.slice(0, 256), { delay: 15 });
    await page.keyboard.press('Enter');

    console.log('   Filling author name...');
    await page.keyboard.type(authorName, { delay: 15 });
    await page.keyboard.press('Enter');

    console.log('   Pasting story body...');
    const paragraphs = htmlToTelegraphParagraphs(bodyHtml);
    if (paragraphs.length === 0) {
      throw new Error('Telegraph: body content empty after HTML-to-text conversion.');
    }
    // Story text = everything in the editor except the title (h1) and author (address).
    const storyChars = () => page.evaluate(() => {
      const ed = document.querySelector('.ql-editor');
      if (!ed) return 0;
      return Array.from(ed.children)
        .filter(e => !/^(H1|ADDRESS)$/.test(e.tagName))
        .reduce((n, e) => n + ((e as HTMLElement).innerText || '').replace(/\s+/g, '').length, 0);
    });

    // Render the HTML in a temp page, copy it for real, paste into the story body
    // (cursor is already there after the author Enter).
    const tempPage = await context.newPage();
    try {
      await tempPage.setContent(bodyHtml, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await tempPage.waitForTimeout(500);
      await tempPage.keyboard.press('Control+A');
      await tempPage.keyboard.press('Control+C');
      await tempPage.waitForTimeout(300);
    } finally {
      await tempPage.close();
    }
    await page.bringToFront();
    await page.keyboard.press('Control+V');
    await sleep(1500);

    if ((await storyChars()) === 0) {
      // Paste didn't land — fall back to the old (slow) typing so the post still goes out.
      console.warn('   ⚠️ Paste left the story empty — falling back to typing...');
      for (let i = 0; i < paragraphs.length; i++) {
        // Trailing space after each paragraph gives any URL at the end a
        // chance to trigger Telegraph's autolink matcher before the newline.
        await page.keyboard.type(paragraphs[i] + ' ', { delay: 12 });
        if (i < paragraphs.length - 1) await page.keyboard.press('Enter');
      }
    }
    await sleep(500);

    console.log('   Clicking Publish...');
    await page.click('button:has-text("Publish")');
    await page.waitForURL(/telegra\.ph\/.+/, { timeout: 15000 }).catch(() => {});
    await sleep(1000);

    const url = page.url();
    if (url === 'https://telegra.ph/' || !/^https:\/\/telegra\.ph\/.+/.test(url)) {
      throw new Error(`Telegraph: publish did not navigate to a page URL (still at ${url}) — post likely failed.`);
    }
    console.log(`   ✅ Telegraph page published: ${url}`);
    return { url };
  } finally {
    await browser.close();
  }
}
