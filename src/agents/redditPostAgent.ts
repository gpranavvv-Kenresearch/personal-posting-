/**
 * redditPostAgent.ts — generate ONE disclosed Reddit text post through ChatGPT's browser session.
 *
 * The instruction prompt lives in docs/REDDIT-POST-GENERATOR-PROMPT.md (single source of
 * truth, edit it there). This file loads it, fills {{REPORT_TITLE}} / {{REPORT_URL}},
 * parses the four labelled sections it returns, and enforces the rulebook in code
 * (docs/REDDIT-RULEBOOK.md section 4): the prompt asks, validateRedditContent enforces.
 *
 * Output is a DRAFT for human review. Nothing is posted from here.
 */

import { runChatGptPrompt } from '../browser/chatgpt/promptRunner.js';
import { injectUTM, UTM_PARAMS } from '../utils/utm.js';
import fs from 'fs';
import path from 'path';

const PROMPT_FILE = path.resolve('docs/REDDIT-POST-GENERATOR-PROMPT.md');
const OUTPUT_DIR = path.resolve('generated_images/reddit-posts');
const PROMPT_START_MARKER = /Prompt starts below this line\.\s*\n+---\s*\n/i;

export interface RedditPostContent {
  title: string;
  body: string;
  fitNotes: string;
  firstComment: string;
  reportTitle: string;
  reportUrl: string;
}

export function buildRedditTextPrompt(params: { reportTitle: string; reportUrl: string }): string {
  const doc = fs.readFileSync(PROMPT_FILE, 'utf8');
  const m = doc.match(PROMPT_START_MARKER);
  if (!m || m.index === undefined) {
    throw new Error(`Marker "Prompt starts below this line" not found in ${PROMPT_FILE}`);
  }
  return doc
    .slice(m.index + m[0].length)
    .replace(/\{\{REPORT_TITLE\}\}/g, params.reportTitle)
    .replace(/\{\{REPORT_URL\}\}/g, params.reportUrl)
    .trim();
}

const SECTION_LABELS = ['Post Title', 'Post Body', 'Subreddit Fit Notes', 'First Comment'] as const;

/** Splits the response on the four labels, each of which sits alone on its own line. */
export function parseRedditText(raw: string): { title: string; body: string; fitNotes: string; firstComment: string } {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const sections: Record<string, string[]> = {};
  let current: string | null = null;
  for (const line of lines) {
    const label = SECTION_LABELS.find(l => line.trim().replace(/^[#*\s]+|[*:\s]+$/g, '').toLowerCase() === l.toLowerCase());
    if (label) { current = label; sections[label] = []; continue; }
    if (current) sections[current].push(line);
  }
  const get = (l: string) => (sections[l] ?? []).join('\n').trim();
  const out = {
    title: get('Post Title'),
    body: get('Post Body'),
    fitNotes: get('Subreddit Fit Notes'),
    firstComment: get('First Comment'),
  };
  if (!out.title || !out.body || !out.firstComment) {
    throw new Error('Could not parse Post Title / Post Body / First Comment from ChatGPT response');
  }
  return out;
}

const PROMO_PHRASES = /\b(our report|we offer|contact us|buy now|download (the|our|a) |subscribe|sign up|click here|check out our|visit our)\b/i;
const EMOJI = /\p{Extended_Pictographic}/u;
const MD_LINK = /\[[^\]]+\]\((https?:\/\/[^)\s]+)\)/g;

const wordCount = (s: string) => (s.match(/\S+/g) ?? []).length;
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

// Deterministic backstop for docs/REDDIT-RULEBOOK.md section 4 and the generator prompt's hard limits.
export function validateRedditContent(
  c: { title: string; body: string; firstComment?: string },
  ctx: { reportUrl?: string; previous?: Array<{ title: string; body: string }> } = {},
): string[] {
  const problems: string[] = [];
  const { title, body } = c;

  // Title
  if (title.length < 60 || title.length > 120) problems.push(`title length ${title.length} (need 60-120)`);
  if (/ken research/i.test(title)) problems.push('brand in title');

  // Body length
  const words = wordCount(body);
  if (words < 150 || words > 300) problems.push(`body ${words} words (need 150-300)`);

  // Disclosure first, plain
  const firstPara = body.split(/\n\s*\n/)[0] ?? '';
  if (!/disclos|i work at|i'm with|i am with/i.test(firstPara) || !/ken research/i.test(firstPara)) {
    problems.push('first paragraph is not a Ken Research disclosure line');
  }
  if (wordCount(firstPara) > 35) problems.push('disclosure paragraph over 35 words');

  // Format
  if (/—/.test(title + body)) problems.push('contains em dash');
  if (EMOJI.test(title + body)) problems.push('contains emoji');
  if (/(^|\s)#\w+/.test(title + body.replace(/^#+\s/gm, ''))) problems.push('contains hashtag');
  if (/^#{1,6}\s/m.test(body)) problems.push('contains heading');
  if (/<\/?[a-z][^>]*>/i.test(body)) problems.push('contains HTML');
  if (/^\s*\|.*\|\s*$/m.test(body)) problems.push('contains table');
  if (PROMO_PHRASES.test(title + '\n' + body)) problems.push('promotional phrase');
  if (/\*\*|__/.test(body)) problems.push('contains bold');
  if (/^\s*([-*]|\d+\.)\s+\S/m.test(body)) problems.push('contains bullets/list');

  // Rulebook section 4.2: no link of any kind in the post (links live only in the First Comment)
  if (MD_LINK.test(body)) problems.push('markdown link in body');
  MD_LINK.lastIndex = 0;
  if (/https?:\/\/|\bwww\.|\b[a-z0-9-]+\.(com|org|net|io|in|co|gov|edu)\b/i.test(title + '\n' + body)) {
    problems.push('link or domain in title/body');
  }
  if (ctx.reportUrl && body.includes(ctx.reportUrl)) problems.push('report URL in body');

  // Closing question: last paragraph, exactly one question
  const last = body.trim().split(/\n\s*\n/).pop() ?? '';
  if (!/\?\s*$/.test(last)) problems.push('body does not end with a question');
  if ((last.match(/\?/g) ?? []).length !== 1) problems.push('closing paragraph must hold exactly one question');
  if (wordCount(last) > 40) problems.push('closing question over 40 words');

  // First comment
  if (c.firstComment !== undefined) {
    if (c.firstComment.length > 300) problems.push(`first comment ${c.firstComment.length} chars (max 300)`);
    if (ctx.reportUrl && (c.firstComment.split(ctx.reportUrl).length - 1) !== 1) {
      problems.push('first comment must contain the report URL exactly once');
    }
  }

  // Never reuse text on another account or subreddit
  for (const p of ctx.previous ?? []) {
    if (norm(p.title) === norm(title) || norm(p.body).slice(0, 80) === norm(body).slice(0, 80)) {
      problems.push('duplicates a previously generated post');
      break;
    }
  }
  return problems;
}

function loadPrevious(): Array<{ title: string; body: string }> {
  if (!fs.existsSync(OUTPUT_DIR)) return [];
  const out: Array<{ title: string; body: string }> = [];
  for (const f of fs.readdirSync(OUTPUT_DIR)) {
    if (!f.endsWith('-post.json')) continue;
    try {
      const j = JSON.parse(fs.readFileSync(path.join(OUTPUT_DIR, f), 'utf8'));
      if (j.title && j.body) out.push({ title: j.title, body: j.body });
    } catch { /* skip unreadable */ }
  }
  return out;
}

export async function generateRedditPost(params: {
  reportTitle: string;
  reportUrl: string;
  maxAttempts?: number;
}): Promise<RedditPostContent> {
  const maxAttempts = params.maxAttempts ?? 3;
  const prompt = buildRedditTextPrompt(params);
  const previous = loadPrevious();

  let parsed: ReturnType<typeof parseRedditText> | null = null;
  for (let attempt = 1; attempt <= maxAttempts && !parsed; attempt++) {
    try {
      console.log(`   [reddit] Generating "${params.reportTitle}" (attempt ${attempt})...`);
      const candidate = parseRedditText(await runChatGptPrompt(prompt));
      const problems = validateRedditContent(candidate, { reportUrl: params.reportUrl, previous });
      if (problems.length) {
        console.warn(`   ⚠️ [reddit] rejected: ${problems.join('; ')}`);
        continue;
      }
      parsed = candidate;
    } catch (err: any) {
      console.warn(`   ⚠️ [reddit] attempt ${attempt} failed: ${err.message}`);
    }
  }
  if (!parsed) throw new Error(`Reddit text generation failed after ${maxAttempts} attempts`);

  // Rulebook section 5: the source comment carries the report URL with the Reddit UTM (added here, never by the model).
  parsed.firstComment = injectUTM(parsed.firstComment, UTM_PARAMS.Reddit);

  const result: RedditPostContent = { ...parsed, reportTitle: params.reportTitle, reportUrl: params.reportUrl };
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUTPUT_DIR, `${Date.now()}-post.json`), JSON.stringify(result, null, 2), 'utf8');
  return result;
}
