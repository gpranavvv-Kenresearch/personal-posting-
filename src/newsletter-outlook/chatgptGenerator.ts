/**
 * chatgptGenerator.ts — generates ONE newsletter draft for ONE report URL from the
 * master prompt (masterPrompt.ts), via the user's own logged-in ChatGPT session
 * (browser automation, not an API call — same approach blogGenAgent.ts uses).
 *
 * Uses a dedicated ChatGPT account ("newsletter") so this never collides with the
 * accounts already allocated to blog text / carousels / social images. Log into it
 * once via:
 *   npx tsx src/tools/loginChatGpt.ts newsletter
 *
 * The reply has five sections (see masterPrompt.ts). Only "4. Final Email" becomes the
 * draft; the "TARGET INDUSTRIES:" line drives which leads get it; everything else is
 * kept as analysis for the sheet. The reply is read from the DOM as markdown (links and
 * bold preserved) — innerText would drop every link URL.
 */

import { ensureChatGptPage, closeChatGptBrowser, COMPOSER_SELECTOR } from '../browser/chatgpt/login.js';
import { pasteIntoChatGptComposer, dismissBlockingModals } from '../utils/chatgptComposer.js';
import { buildMasterPrompt, buildIndustryMasterPrompt } from './masterPrompt.js';
import type { Page } from 'playwright';
import fs from 'fs';
import path from 'path';

export const NEWSLETTER_CHATGPT_ACCOUNT = process.env.NEWSLETTER_CHATGPT_ACCOUNT || 'newsletter';
export const NEWSLETTER_CHAT_URL = process.env.NEWSLETTER_CHAT_URL || 'https://chatgpt.com/?temporary-chat=true';

// Same list and order as the blog flow (blogGenAgent.ts SEND_SELECTORS), which finds the button reliably.
const SEND_SELECTORS = [
  'button[data-testid="send-button"]',
  'button[aria-label="Send prompt"]',
  'button[aria-label*="Send"]',
];
const STOP_BUTTON_SELECTOR = 'button[data-testid="stop-button"], button[aria-label*="Stop streaming"], button[aria-label*="Stop"]';
// Matches both the old data-message-author-role attribute and the new UI's
// div[data-markdown-text-style="assistant-message"] (confirmed live
// 2026-09-26 — ChatGPT dropped the old attribute in a UI redesign).
const ASSISTANT_MESSAGE_SELECTOR = '[data-message-author-role="assistant"], [data-markdown-text-style="assistant-message"]';

// The master prompt browses the report page and writes five sections — much longer
// than the old placeholder prompt.
const MIN_DONE_CHARS = 800;
const POLL_MS = 20 * 1000;
const MAX_POLLS = 30; // 30 * 20s = 10 min hard cap

export function buildNewsletterPrompt(reportUrl: string, allowedIndustries: string[]): string {
  return buildMasterPrompt(reportUrl, allowedIndustries);
}

// The in-page code is a plain STRING (not a TS function) on purpose: tsx/esbuild injects a
// `__name(...)` helper into named inner functions, which doesn't exist inside the browser
// ("ReferenceError: __name is not defined", seen 2026-10-05).
const MARKDOWN_EXTRACTOR_JS = String.raw`(function (sel) {
  var msgs = document.querySelectorAll(sel);
  if (!msgs.length) return '';
  var root = msgs[msgs.length - 1];
  function walk(n) {
    if (n.nodeType === 3) return n.textContent || '';
    if (n.nodeType !== 1) return '';
    var tag = n.tagName.toLowerCase();
    function inner() { return Array.prototype.map.call(n.childNodes, walk).join(''); }
    switch (tag) {
      case 'script': case 'style': case 'button': case 'svg': return '';
      case 'a': { var href = n.getAttribute('href') || ''; var t = inner().trim(); return href && t ? '[' + t + '](' + href + ')' : t; }
      case 'strong': case 'b': { var tb = inner().trim(); return tb ? '**' + tb + '**' : ''; }
      case 'br': return '\n';
      case 'li': return '- ' + inner().trim() + '\n';
      case 'ul': return inner() + '\n';
      case 'ol': { var idx = parseInt(n.getAttribute('start') || '1', 10); var o = ''; for (var k = 0; k < n.childNodes.length; k++) { var c = n.childNodes[k]; if (c.nodeType === 1 && c.tagName.toLowerCase() === 'li') { o += idx + '. ' + walk(c).replace(/^- /, '').trim() + '\n'; idx++; } else { o += walk(c); } } return o + '\n'; }
      case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6': case 'p': return inner().trim() + '\n\n';
      default: return inner();
    }
  }
  return walk(root).replace(/\n{3,}/g, '\n\n').trim();
})`;

/** Reads the last assistant message as markdown: <a> -> [text](href), <strong>/<b> -> **text**, <li> -> "- ". */
async function lastAssistantMarkdown(page: Page): Promise<string> {
  return page.evaluate(`${MARKDOWN_EXTRACTOR_JS}(${JSON.stringify(ASSISTANT_MESSAGE_SELECTOR)})`) as Promise<string>;
}

async function waitForCompletion(page: Page): Promise<void> {
  let goneChecks = 0;
  let lastLength = -1;
  let unchangedChecks = 0;
  let tinyStallChecks = 0;
  for (let poll = 1; poll <= MAX_POLLS; poll++) {
    await page.waitForTimeout(POLL_MS);
    await dismissBlockingModals(page).catch(() => {});
    const stopping = await page.locator(STOP_BUTTON_SELECTOR).first().isVisible({ timeout: 2000 }).catch(() => false);
    const text = await lastAssistantMarkdown(page);
    console.log(`   [newsletter:chatgpt] …check ${poll}/${MAX_POLLS}: ${stopping ? 'still writing' : 'looks finished'} (${text.length} chars)`);
    if (!stopping && text.length > MIN_DONE_CHARS) {
      goneChecks++;
      if (goneChecks >= 2) return;
    } else {
      goneChecks = 0;
    }
    if (text.length > MIN_DONE_CHARS && text.length === lastLength) {
      unchangedChecks++;
      if (unchangedChecks >= 2) return;
    } else {
      unchangedChecks = 0;
    }
    // Dead generation (same approach as blogGenAgent.waitForBlogCompletion): not streaming, a few
    // characters, and no movement between checks — fail fast instead of polling out the full 10 minutes.
    if (!stopping && text.length > 0 && text.length < 500 && text.length === lastLength) {
      tinyStallChecks++;
      if (tinyStallChecks >= 3) {
        throw new Error(`STALLED: ChatGPT reply stuck at ${text.length} characters across 3 consecutive checks — treating as a dead generation.`);
      }
    } else {
      tinyStallChecks = 0;
    }
    lastLength = text.length;
  }
}

/** Same idea as blogGenAgent.extractBlogStable: re-read the reply until its length stops changing. */
async function readReplyStable(page: Page): Promise<string> {
  let prev = -1;
  let last = '';
  for (let i = 1; i <= 4; i++) {
    await dismissBlockingModals(page).catch(() => {});
    last = await lastAssistantMarkdown(page);
    console.log(`   [newsletter:chatgpt] Extraction check ${i}/4: ${last.length} chars`);
    if (last.length > 0 && last.length === prev) return last;
    prev = last.length;
    await page.waitForTimeout(3000);
  }
  console.log('   [newsletter:chatgpt] Length did not fully stabilize after 4 checks — using the last read.');
  return last;
}

/**
 * Clicks Send (Enter as fallback) and CONFIRMS it registered — the Stop button or an assistant message
 * must appear — retrying up to 3 times. A click right after attaching a file can silently no-op
 * (confirmed live on the blog flow 2026-09-28), which otherwise burns the whole poll budget at 0 chars.
 */
async function sendAndConfirm(page: Page): Promise<void> {
  // Same send logic as the blog flow (generateBlogViaChatGpt): loop SEND_SELECTORS taking .last(), a click that throws
  // counts as "not clicked", focus the composer + Enter when no button is visible, and treat Stop button / assistant
  // message / URL moving to /c/<id> / our own message bubble as "it went through". Keeps clicking every ~5 s.
  async function clickSend(): Promise<boolean> {
    for (const sel of SEND_SELECTORS) {
      const btn = page.locator(sel).last();
      if (await btn.isVisible({ timeout: 3000 }).catch(() => false)) {
        if (await btn.click({ timeout: 5000 }).then(() => true).catch(() => false)) return true;
      }
    }
    return false;
  }
  const MAX_SEND_ATTEMPTS = 20; // ~100 s cap so a dead session cannot hang the run forever
  for (let attempt = 1; attempt <= MAX_SEND_ATTEMPTS; attempt++) {
    await dismissBlockingModals(page).catch(() => {});
    if (!(await clickSend())) {
      console.log(`   [newsletter:chatgpt] ⚠️ Send button not visible — focusing the composer and pressing Enter`);
      await page.locator(COMPOSER_SELECTOR).first().click({ timeout: 3000 }).catch(() => {});
      await page.keyboard.press('Enter').catch(() => {});
    }
    const registered = await Promise.race([
      page.locator(STOP_BUTTON_SELECTOR).first().waitFor({ state: 'visible', timeout: 5000 }).then(() => true).catch(() => false),
      page.locator(ASSISTANT_MESSAGE_SELECTOR).first().waitFor({ state: 'visible', timeout: 5000 }).then(() => true).catch(() => false),
      page.waitForURL(/\/c\/[0-9a-f-]{8,}/i, { timeout: 5000 }).then(() => true).catch(() => false),
      page.locator('[data-message-author-role="user"]').first().waitFor({ state: 'visible', timeout: 5000 }).then(() => true).catch(() => false),
    ]);
    if (registered) return;
    console.log(`   [newsletter:chatgpt] ⚠️ Send did not register (attempt ${attempt}/${MAX_SEND_ATTEMPTS})${attempt < MAX_SEND_ATTEMPTS ? ' — clicking send again...' : ''}`);
  }
  throw new Error(`SEND_NOT_CONFIRMED: could not confirm the newsletter prompt was sent after ${MAX_SEND_ATTEMPTS} attempts (no Stop button or assistant message appeared).`);
}

// Sent once if the reply is not the five-section deliverable (e.g. "I have reviewed the prompt...").
const NUDGE_MESSAGE = 'That reply is not an accepted output. Explanations, acknowledgements and "unable to complete" messages are failed responses. Now output only the deliverable the prompt defines: first the line "TARGET INDUSTRIES:", then sections 1 to 5 including "4. Final Email" with a "Subject:" line and the full email starting "Hi {{First_Name}},". Nothing else.';

const hasFinalEmail = (t: string) => /^\s*(?:#+\s*)?(?:[-*•]\s+)?\**\s*(?:\d+\.\s*)?\**\s*Final Email\b/im.test(t);

export interface ParsedNewsletter {
  subject: string;
  /** Email body as markdown (greeting through signature), placeholders still unresolved. */
  bodyMarkdown: string;
  targetIndustries: string[];
  /** Everything except the final email (positioning, sweet spots, subject options, CTA mapping). */
  analysis: string;
  /** A sample-report URL ChatGPT claims it verified (section 5), or '' if it kept {{SAMPLE_REPORT_LINK}}. */
  verifiedSampleLink: string;
  /** Industry mode only: the report ChatGPT says it chose ("REPORT USED:" line), or '' when none was stated. Must be verified by the caller. */
  reportUsed: string;
}

/** "AAA" glued back-to-back three times -> "AAA". Input that is not a whole-number repetition is returned trimmed. */
export function collapseRepeats(s: string): string {
  const t = s.trim();
  for (let len = 1; len <= t.length / 2; len++) {
    if (t.length % len === 0 && t === t.slice(0, len).repeat(t.length / len)) return t.slice(0, len);
  }
  return t;
}

/** Splits the five-section master-prompt reply. Throws if the "4. Final Email" section can't be found — never guess. */
export function parseMasterResponse(text: string): ParsedNewsletter {
  const targetMatch = text.match(/^[\s*_#>-]*TARGET INDUSTRIES[*_]*\s*:[*_]*\s*(.+)$/im);
  const targetIndustries = targetMatch
    ? targetMatch[1].split('|').map(s => s.replace(/[*_`]/g, '').trim()).filter(Boolean)
    : [];

  // ChatGPT often renders "4. Final Email" as a markdown list, so the number can be missing
  // ("- Final Email") — match on the section title, with or without "N.", "-", "*" or "#".
  const finalRe = /^\s*(?:#+\s*)?(?:[-*•]\s+)?\**\s*(?:\d+\.\s*)?\**\s*Final Email\b.*$/im;
  const ctaRe = /^\s*(?:#+\s*)?(?:[-*•]\s+)?\**\s*(?:\d+\.\s*)?\**\s*CTA Mapping\b.*$/im;
  const finalMatch = finalRe.exec(text);
  if (!finalMatch) throw new Error('parseMasterResponse: section "4. Final Email" not found in the reply');
  const afterFinal = text.slice(finalMatch.index + finalMatch[0].length);
  const ctaMatch = ctaRe.exec(afterFinal);
  const finalSection = (ctaMatch ? afterFinal.slice(0, ctaMatch.index) : afterFinal).trim();
  const ctaSection = ctaMatch ? afterFinal.slice(ctaMatch.index) : '';

  // Everything from the greeting on is the email; whatever sits in front of it inside this section is the
  // subject (when labelled) and/or the chat UI's "email card" header.
  let greetingIdx = finalSection.search(/Hi\s+\{\{\s*First_Name\s*\}\}/i);
  let nameless = false;
  if (greetingIdx < 0) {
    // 2026-10-11: ChatGPT's reply sometimes comes back with the {{First_Name}} token rendered as nothing
    // ("Hi ,"). Accept a line-start "Hi ," as the greeting and put the token back (the name is merged per recipient anyway).
    const m = /(^|\n)[ \t]*Hi[ \t]*,/i.exec(finalSection);
    if (m) { greetingIdx = m.index + m[1].length; nameless = true; }
  }
  if (greetingIdx < 0) {
    throw new Error('parseMasterResponse: Final Email has no "Hi {{First_Name}}," greeting');
  }
  const beforeGreeting = finalSection.slice(0, greetingIdx);

  // Subject, in order of trust:
  //  1. an explicit "Subject:" line in the Final Email ("Subject:", "**Subject:**", "Subject line:", bullets/quotes ok)
  //  2. the "BEST SUBJECT LINE" the reply names in section 3
  //  3. the card header glued in front of the greeting (the subject repeated back-to-back, optionally after "Email")
  // (2026-10-11: ChatGPT returned a Final Email with no "Subject:" label at all — only 2 and 3 were present.)
  const labelled = beforeGreeting.match(/^[\s*_#>-]*Subject(?:\s+line)?\s*:\s*[*_]*\s*(.+)$/im)?.[1];
  const best = text.match(/BEST SUBJECT LINE[*_]*\s*:?\s*[*_]*\s*\n*\s*([^\n]+)/i)?.[1];
  // The header is only trusted if it was visibly the subject repeated, or is one clean short line —
  // anything else (glued "Email" labels, several lines) is rejected rather than shipped as a subject.
  const headerRaw = beforeGreeting.replace(/^\s*Email\b[:\s]*/i, '').trim();
  const headerCollapsed = collapseRepeats(headerRaw);
  const header = headerCollapsed !== headerRaw || (!/\n/.test(headerRaw) && headerRaw.length <= 150 && !/[a-z]Email[A-Z0-9]/.test(headerRaw))
    ? headerCollapsed
    : '';
  const subject = [labelled, best, header]
    .map(s => (s ?? '').replace(/[*_`]/g, '').trim())
    .find(s => s.length >= 8 && s.length <= 200 && !s.includes('{{')) ?? '';
  if (!subject) throw new Error('parseMasterResponse: no subject found (no "Subject:" line, no "BEST SUBJECT LINE", no card header before the greeting)');

  // Citation "pills" ChatGPT sometimes adds render as links whose text is a bare domain — drop them.
  const stripCitations = (s: string) => s.replace(/\s?\[[a-z0-9.-]+\.[a-z]{2,}(?:\s*\+\d+)?\]\([^)]*\)/gi, '');
  // The body starts at "Hi {{First_Name}}" (the card header glued in front of it is dropped).
  let fromGreeting = finalSection.slice(greetingIdx).trim();
  if (nameless) fromGreeting = fromGreeting.replace(/^Hi[ \t]*,/i, 'Hi {{First_Name}},');
  let body = stripCitations(fromGreeting);
  // ChatGPT appends utm_source=chatgpt.com to links it cites — never ship that.
  const stripChatgptUtm = (s: string) => s.replace(/\?utm_source=chatgpt\.com&/gi, '?').replace(/[?&]utm_source=chatgpt\.com/gi, '');
  body = stripChatgptUtm(body);
  // When ChatGPT cannot verify a sample URL it writes [Download the Sample Report →]({{SAMPLE_REPORT_LINK}}); a placeholder is
  // not a valid href, so the page renders it as plain text and the link is lost on reading (seen on rows 9, 21, 33).
  // Restore the link so the placeholder is merged per recipient later.
  body = body.replace(/(^|[^\[])Download the Sample Report →(?!\]\()/g, (_m, pre: string) => `${pre}[Download the Sample Report →]({{SAMPLE_REPORT_LINK}})`);

  const sampleMatch = ctaSection.match(/Download the Sample Report[^\n]*\n+\s*Destination:\s*([^\n]+)/i);
  const sampleUrlInLine = sampleMatch ? (sampleMatch[1].match(/https?:\/\/[^\s)\]]+/) ?? [''])[0] : '';
  const sampleCandidate = stripChatgptUtm(sampleUrlInLine);
  const verifiedSampleLink = /^https?:\/\//i.test(sampleCandidate) && !sampleCandidate.includes('{{') ? sampleCandidate : '';

  // "REPORT USED: <url>" (industry mode). Accepts a bare URL or a markdown link; ChatGPT's utm tracking is dropped.
  const usedMatch = text.slice(0, finalMatch.index).match(/^[\s*_#>-]*REPORT USED[*_]*\s*:[*_]*\s*(.+)$/im);
  const reportUsed = stripChatgptUtm((usedMatch?.[1].match(/https?:\/\/[^\s)\]>*]+/) ?? [''])[0]).replace(/[.,;]+$/, '');

  const analysis = [
    text.slice(0, finalMatch.index).replace(/^[\s*_#>-]*TARGET INDUSTRIES[*_]*\s*:.*$/im, '').replace(/^[\s*_#>-]*REPORT USED[*_]*\s*:.*$/im, '').trim(),
    ctaSection.trim(),
  ].filter(Boolean).join('\n\n---\n\n');

  return { subject, bodyMarkdown: body, targetIndustries, analysis, verifiedSampleLink, reportUsed };
}

/** Types the whole prompt into the chat box (no file upload) and verifies it really landed there before anything is sent. */
async function typePromptIntoComposer(page: Page, prompt: string): Promise<void> {
  const composer = page.locator(COMPOSER_SELECTOR).first();
  await composer.waitFor({ state: 'visible', timeout: 30000 });
  await composer.click();
  await page.keyboard.insertText(prompt);
  await page.waitForTimeout(1500);
  const len = await composer.evaluate((el: Element) => ((el as HTMLElement).innerText || el.textContent || '').length);
  if (len < prompt.length * 0.9) {
    throw new Error(`PROMPT_NOT_TYPED: the chat box holds ${len} of ${prompt.length} characters (ChatGPT may have converted it to an attachment or truncated it).`);
  }
}

/**
 * A temporary chat still "can reference memory, plugins, and custom instructions" (shown on its start screen) and the
 * account's saved memory leaked earlier newsletters into new chats. The top-right "Personalized" selector offers
 * "Unpersonalized: this chat will ignore memory, plugins, and custom instructions". Select it and VERIFY it took — if it
 * did not, stop instead of generating emails from a contaminated chat.
 */
async function ensureUnpersonalized(page: Page): Promise<void> {
  // "Personalization" is the trigger label in the newer UI (seen on account2, 2026-12-03).
  const stateEl = () => page.getByText(/^(Personalization|Personalized|Unpersonalized)$/).first();
  // 2026-10-22: ChatGPT removed the Personalized/Unpersonalized selector from temporary chats (the start screen now only
  // says "Temporary chat - This chat won't appear in your conversation history", with a "Turn off temporary chat" icon),
  // so the loop below could never succeed and every generation died here. When the selector does not exist at all but the
  // page IS a temporary chat, go ahead: that is the protection against memory leaking into the draft.
  const isTemporaryChat = () => page.getByRole('button', { name: /Turn off temporary chat/i }).first().isVisible({ timeout: 3000 }).catch(() => false);
  if (!(await stateEl().isVisible({ timeout: 8000 }).catch(() => false)) && (await isTemporaryChat())) {
    console.log('   [newsletter:chatgpt] No Personalized/Unpersonalized selector in this ChatGPT UI; chat is a temporary chat — continuing.');
    return;
  }
  for (let attempt = 1; attempt <= 3; attempt++) {
    await stateEl().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    const label = ((await stateEl().innerText({ timeout: 5000 }).catch(() => '')) || '').trim();
    console.log(`   [newsletter:chatgpt] Chat personalization selector reads "${label || '(not found)'}" (attempt ${attempt}/3)`);
    if (label === 'Unpersonalized') { console.log('   [newsletter:chatgpt] Chat is Unpersonalized (memory, plugins and custom instructions ignored).'); return; }
    await stateEl().click({ timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(1000);
    // Newer UI: the trigger keeps reading "Personalization" whatever is picked, so the radio's checked state is the proof.
    const radio = page.getByRole('menuitemradio', { name: /^Unpersonalized/ }).first();
    if (await radio.isVisible({ timeout: 2000 }).catch(() => false)) {
      if ((await radio.getAttribute('aria-checked')) === 'true') {
        await page.keyboard.press('Escape');
        console.log('   [newsletter:chatgpt] Chat is Unpersonalized (menu radio checked).');
        return;
      }
      await radio.click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(1500);
      await stateEl().click({ timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(1000);
      const on = (await radio.getAttribute('aria-checked', { timeout: 3000 }).catch(() => null)) === 'true';
      await page.keyboard.press('Escape');
      if (on) { console.log('   [newsletter:chatgpt] Chat is Unpersonalized (menu radio checked).'); return; }
      await page.waitForTimeout(500);
      continue;
    }
    const item = page.getByRole('menuitemradio', { name: /^Unpersonalized/ }).or(page.getByRole('menuitem', { name: /Unpersonalized/ })).first();
    if (await item.isVisible({ timeout: 2000 }).catch(() => false)) await item.click({ timeout: 5000 }).catch(() => {});
    else await page.getByText('Unpersonalized', { exact: true }).first().click({ timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(1500);
  }
  throw new Error('UNPERSONALIZED_NOT_SET: could not switch the temporary chat to "Unpersonalized" — refusing to generate from a chat that can use ChatGPT memory.');
}

export async function generateNewsletterViaChatGpt(opts: {
  /** Report mode: write the email about this report. Not needed in industry mode. */
  reportUrl?: string;
  /** Industry mode: only the industry is given; ChatGPT finds the newest Ken Research report in it (see buildIndustryMasterPrompt). */
  industry?: string;
  industryPageUrl?: string;
  allowedIndustries: string[];
  /** Appended to the master prompt — used to give each per-person email its own angle/style (see scripts/newsletter-generate-100.ts). */
  extraInstruction?: string;
}): Promise<ParsedNewsletter> {
  if (!opts.reportUrl && !opts.industry) throw new Error('generateNewsletterViaChatGpt: give either a report URL or an industry');

  const page = await ensureChatGptPage(NEWSLETTER_CHATGPT_ACCOUNT);
  // ensureChatGptPage reuses the same page for the same account, so without this every email in a batch would be
  // written inside ONE growing conversation (each draft could see and echo the previous ones). One fresh chat per email.
  // A plain /new chat is NOT enough: ChatGPT's memory / "reference chat history" leaked earlier newsletters into new chats
  // (2026-10-11: after ~14 emails every reply was about the same report and ignored the prompt it was given, even
  // the allowed-industries list). A TEMPORARY chat uses neither memory nor history and is not saved.
  await page.goto(NEWSLETTER_CHAT_URL, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(3000);
  await dismissBlockingModals(page);
  await ensureUnpersonalized(page);

  const prompt = (opts.industry
    ? buildIndustryMasterPrompt(opts.industry, opts.industryPageUrl ?? '', opts.allowedIndustries)
    : buildNewsletterPrompt(opts.reportUrl!, opts.allowedIndustries))
    + (opts.extraInstruction ? `\n\n${opts.extraInstruction.trim()}\n` : '');
  console.log(`   [newsletter:chatgpt] Sending master prompt for ${opts.industry ? `industry "${opts.industry}" (ChatGPT finds the newest report)` : opts.reportUrl} (typed into the chat box, ${prompt.length} chars)...`);
  // NOT attached as a file: this account is on the Free plan, whose daily file-upload limit ran out after ~14 emails.
  // From then on the upload silently failed ("The attached prompt file is not available in this conversation") and ChatGPT
  // answered from memory — every reply was about the same report. The prompt (~17k chars) fits in the chat box, so type it.
  // Pasted exactly like the blog flow (pasteIntoChatGptComposer: clears the box, synthetic paste event, insertText
  // fallback, accepts ChatGPT turning a long paste into its own attachment, throws if neither landed).
  await pasteIntoChatGptComposer(page, prompt);
  await page.waitForTimeout(1000);
  await dismissBlockingModals(page).catch(() => {});
  await sendAndConfirm(page);

  await waitForCompletion(page);
  let raw = await readReplyStable(page);

  // Not the deliverable (e.g. "I have reviewed the prompt...") — nudge once, as the blog flow does.
  if (!hasFinalEmail(raw)) {
    // Keep the first reply (text + HTML) — the nudge's reply replaces it in the raw log.
    try {
      fs.mkdirSync('logs', { recursive: true });
      fs.writeFileSync(path.join('logs', 'newsletter-prenudge.txt'), raw);
      fs.writeFileSync(path.join('logs', 'newsletter-prenudge.html'), await page.locator(ASSISTANT_MESSAGE_SELECTOR).last().evaluate(el => el.outerHTML));
      await page.screenshot({ path: path.join('logs', 'newsletter-prenudge.png'), fullPage: true });
    } catch { /* diagnostic only */ }
    console.warn('   [newsletter:chatgpt] ⚠️ Reply has no "Final Email" section — sending a "produce the deliverable" nudge...');
    await dismissBlockingModals(page).catch(() => {});
    await pasteIntoChatGptComposer(page, NUDGE_MESSAGE);
    await page.waitForTimeout(800);
    await sendAndConfirm(page);
    await waitForCompletion(page);
    raw = await readReplyStable(page);
  }
  if (!raw || raw.length < MIN_DONE_CHARS) {
    throw new Error(`generateNewsletterViaChatGpt: response too short (${raw.length} chars) — generation likely failed`);
  }

  // Always keep the raw reply: a parse failure must be diagnosable without paying for another generation.
  try {
    fs.mkdirSync('logs', { recursive: true });
    fs.writeFileSync(path.join('logs', `newsletter-raw-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`), raw);
  } catch { /* best effort */ }

  return parseMasterResponse(raw);
}

export { closeChatGptBrowser, COMPOSER_SELECTOR };
