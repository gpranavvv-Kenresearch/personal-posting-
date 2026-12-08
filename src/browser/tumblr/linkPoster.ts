import type { Page, Response } from 'playwright';
import { humanDelay } from '../stagehand.js';
import { injectUTM, UTM_PARAMS } from '../../utils/utm.js';
import { stripMarkdownBold } from '../../utils/socialText.js';

export function tumblrPermalink(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !/(^|\.)tumblr\.com$/i.test(url.hostname)) return null;
    if (!url.pathname.split('/').some(part => /^\d{6,}$/.test(part))) return null;
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch { return null; }
}

const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export function buildTumblrCaption(postText: string, targetUrl: string, title = ''): { html: string; plain: string; link: string; mainPlain: string } {
  const link = targetUrl.trim() ? injectUTM(targetUrl.trim(), UTM_PARAMS.Tumblr) : '';
  const pathOf = (value: string) => {
    try { const parsed = new URL(value); return `${parsed.hostname.toLowerCase()}${parsed.pathname.replace(/\/$/, '')}`; }
    catch { return ''; }
  };
  const targetPath = pathOf(targetUrl);
  const withoutUrl = stripMarkdownBold(postText).replace(/https?:\/\/[^\s<>]+/gi, match => {
    const bare = match.replace(/[.,;!?]+$/, '');
    return targetPath && pathOf(bare) === targetPath ? match.slice(bare.length) : match;
  }).replace(/^Key stat:[^\n]*\n+/i, '').replace(/\s+([,.;!?])/g, '$1').replace(/\s{2,}/g, ' ').trim();
  const mainPlain = /Ken Research/i.test(withoutUrl) ? withoutUrl : `Ken Research reports: ${withoutUrl}`;
  const html = mainPlain.split(/(Ken Research|\d+(?:[.,]\d+)*(?:\s*%|\s*(?:billion|million|trillion|Mn|Bn|CAGR))?)/gi)
    .map(part => /^(Ken Research|\d)/i.test(part) ? `<strong>${escapeHtml(part)}</strong>` : escapeHtml(part)).join('');
  const hashtags = buildTumblrTags(title, targetUrl).slice(0, 5).map(tag => `#${tag.replace(/[^\p{L}\p{N}]+/gu, '')}`).join(' ');
  return { html: `<p>${html}</p><p>${escapeHtml(hashtags)}</p>`, plain: `${mainPlain}\n\n${hashtags}`, link, mainPlain };
}

export function buildTumblrTags(title: string, targetUrl: string): string[] {
  let source = title.trim();
  if (!source) {
    try { source = decodeURIComponent(new URL(targetUrl).pathname.split('/').filter(Boolean).pop() || '').replace(/[-_]+/g, ' '); }
    catch { /* the report URL is validated by the poster */ }
  }
  const market = source.match(/^(.{3,90}?\bMarket)\b/i)?.[1]
    || source.split(/\s*[|:–—]\s*/)[0].replace(/\b(?:Size|Share|Growth|Forecast|Outlook)\b.*$/i, '').trim();
  const topic = market.replace(/\bMarket\b.*$/i, '').replace(/^(?:Global|Worldwide|Europe|Asia Pacific|North America|South America|Middle East|Africa)\s+/i, '').trim();
  const candidates = [market, topic, 'Market Research', 'Industry Analysis', 'Ken Research'];
  if (/\bforecast\b/i.test(source)) candidates.splice(3, 0, 'Market Forecast');
  const seen = new Set<string>();
  return candidates.map(value => value.replace(/^#+/, '').replace(/\s+/g, ' ').trim())
    .filter(value => value.length >= 3 && value.length <= 90 && !seen.has(value.toLowerCase()) && !!seen.add(value.toLowerCase()))
    .slice(0, 6);
}

async function waitVisible(page: Page, selectors: string[], timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const selector of selectors) {
      const locator = page.locator(selector).first();
      if (await locator.isVisible().catch(() => false)) return locator;
    }
    await humanDelay(350, 550);
  }
  throw new Error(`Tumblr control not found: ${selectors.join(', ')}`);
}

async function findNewPermalink(page: Page, before: Set<string>): Promise<string | null> {
  const current = tumblrPermalink(page.url());
  if (current) return current;
  const links = await page.locator('a[href]').evaluateAll(anchors => anchors.map(anchor => (anchor as HTMLAnchorElement).href)).catch(() => [] as string[]);
  return links.map(tumblrPermalink).find((url): url is string => !!url && !before.has(url)) || null;
}

/** Tumblr Link post: report card first, then formatted caption with hashtags. Never uploads an image. */
export async function postTumblrLink(page: Page, postText: string, targetUrl: string, title = ''): Promise<{ success: true; postUrl: string; postedAt: Date }> {
  const content = buildTumblrCaption(postText, targetUrl, title);
  if (!content.plain) throw new Error('Tumblr text is empty');
  if (!content.link) throw new Error('Tumblr report URL is empty');

  await page.goto('https://www.tumblr.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await humanDelay(900, 1400);
  const linkButton = await waitVisible(page, ['button[aria-label="Link"]', 'a[aria-label="Link"]', 'button:has(use[href="#managed-icon__posts-link"])']);
  await linkButton.click();
  await humanDelay(800, 1200);

  await page.waitForSelector('[data-type="tumblr/link"]', { state: 'visible', timeout: 15000 });
  const input = await waitVisible(page, ['[data-type="tumblr/link"] input[type="url"]', '[data-type="tumblr/link"] input[type="text"]', '[data-type="tumblr/link"] input']);
  await input.fill(content.link);
  await humanDelay(400, 650);
  await input.press('Enter');
  await humanDelay(1100, 1600);

  const editor = page.locator('[role="dialog"][aria-modal="true"]').last();
  await editor.waitFor({ state: 'visible', timeout: 10000 });
  const card = editor.locator('[data-type="tumblr/link"], [data-type="tumblr/link-card"]');
  await card.first().waitFor({ state: 'visible', timeout: 10000 });
  const visibleUrl = await card.first().innerText();
  if (!visibleUrl.includes(content.link) && !visibleUrl.includes(new URL(content.link).hostname)) {
    throw new Error('Tumblr link card does not show the report destination');
  }

  const body = editor.locator('p[aria-label="Add default block"], [contenteditable="true"][data-placeholder], .block-editor-default-block-appender__content').last();
  await body.waitFor({ state: 'visible', timeout: 10000 });
  await body.click();
  await humanDelay(350, 550);
  if (!await page.evaluate(() => !!document.activeElement?.closest('[contenteditable="true"]'))) {
    throw new Error('Tumblr caption cursor is not in the editor below the link card');
  }
  await page.evaluate(async ({ html, plain }) => {
    await navigator.clipboard.write([new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([plain], { type: 'text/plain' }),
    })]);
  }, content);
  await humanDelay(300, 500);
  await page.keyboard.press('Control+V');
  await humanDelay(1100, 1600);

  const editorText = await editor.innerText();
  if (!editorText.includes(content.plain.slice(0, 30))) throw new Error('Tumblr caption was not pasted');
  if (/Ken Research/i.test(content.plain) && await editor.locator('strong, b').filter({ hasText: /Ken Research/i }).count() === 0) {
    throw new Error('Tumblr Ken Research attribution is not bold');
  }
  const numbers = content.mainPlain.match(/\d+(?:[.,]\d+)*/g) || [];
  const boldText = await editor.locator('strong, b').allTextContents();
  if (numbers.some(number => !boldText.some(value => value.includes(number)))) {
    throw new Error('Tumblr numeric figures are not bold');
  }
  const blockOrder = await editor.locator('[data-type]').evaluateAll(elements => elements.map(el => el.getAttribute('data-type')));
  if (blockOrder.lastIndexOf('core/paragraph') < Math.max(blockOrder.lastIndexOf('tumblr/link'), blockOrder.lastIndexOf('tumblr/link-card'))) {
    throw new Error('Tumblr caption is not below the report card');
  }

  const before = new Set((await page.locator('a[href]').evaluateAll(anchors => anchors.map(anchor => (anchor as HTMLAnchorElement).href)))
    .map(tumblrPermalink).filter((url): url is string => !!url));
  const responseUrls: string[] = [];
  const onResponse = async (response: Response) => {
    if (!/tumblr\.com/i.test(response.url()) || response.request().method() !== 'POST' || !response.ok()) return;
    try {
      const result = (await response.json())?.response;
      const url = result?.post_url || result?.post?.post_url;
      if (typeof url === 'string') responseUrls.push(url);
      const id = result?.id_string || result?.id;
      const blog = result?.blog_name || result?.blog?.name;
      if (id && blog && /^\d{6,}$/.test(String(id)) && /^[\w-]+$/.test(String(blog))) responseUrls.push(`https://www.tumblr.com/${blog}/${id}`);
    } catch { /* other response */ }
  };
  page.on('response', onResponse);
  try {
    const publish = await waitVisible(page, ['[role="dialog"][aria-modal="true"] button:has-text("Post now")']);
    await publish.click();
    await humanDelay(900, 1300);
    const confirm = editor.getByRole('button', { name: 'Post', exact: true }).last();
    if (await confirm.isVisible().catch(() => false)) {
      if (!await confirm.isEnabled()) throw new Error('Tumblr confirmation Post button is disabled');
      await humanDelay(350, 550);
      await confirm.evaluate((button: HTMLElement) => button.click());
      await humanDelay(600, 900);
    }
    for (let attempt = 0; attempt < 24; attempt++) {
      const fromResponse = responseUrls.map(tumblrPermalink).find((url): url is string => !!url);
      if (fromResponse) return { success: true, postUrl: fromResponse, postedAt: new Date() };
      const fromUi = await findNewPermalink(page, before);
      if (fromUi) return { success: true, postUrl: fromUi, postedAt: new Date() };
      await humanDelay(700, 1000);
    }
    throw new Error('Tumblr post may have published but no permalink was verified; check blog before retrying');
  } finally {
    page.off('response', onResponse);
  }
}
