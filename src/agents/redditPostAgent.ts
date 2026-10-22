/**
 * redditPostAgent.ts — generate a Reddit image post (title + text body + POV image)
 * entirely through ChatGPT's browser session.
 *
 *  1. Text:  one ChatGPT prompt returns TITLE / BODY / IMAGE_PROMPT sections
 *            (runChatGptPrompt — same rotation path as the LinkedIn post writer).
 *  2. Image: IMAGE_PROMPT is wrapped in a POV style brief and rendered via the
 *            dedicated image account (generateSocialPostImageLocalOnly with a custom prompt).
 *
 * Rules baked into the prompt: no links of any kind, Ken Research mentioned only
 * as a plain-text data source, government/regulatory sources allowed, no
 * competitor research firms (see feedback_no_competitor_citations).
 */

import { runChatGptPrompt } from '../browser/chatgpt/promptRunner.js';
import { generateSocialPostImageLocalOnly } from './socialPostImageAgent.js';
import fs from 'fs';
import path from 'path';

// Image account — canonical blog-cover image account. Change here if Reddit
// should get its own login (npx tsx src/tools/loginChatGpt.ts <name>) so it
// can't collide with blogImageAgent.ts holding the same Chrome profile.
const REDDIT_IMAGE_ACCOUNT = 'account2';
const OUTPUT_DIR = path.resolve('generated_images/reddit-posts');

export interface RedditPostContent {
  title: string;
  body: string;
  imagePrompt: string;
  imagePath?: string;
}

export function buildRedditTextPrompt(params: { topic: string; reportContext?: string }): string {
  return `You are writing a Reddit post for a B2B / business audience, as a knowledgeable industry practitioner sharing an observation — not as a brand or marketer.

TOPIC: "${params.topic}"
${params.reportContext ? `BACKGROUND DATA (from Ken Research's market data, use for facts only):\n${params.reportContext}\n` : ''}
ANGLE:
- Tie the topic to what is happening right now (current affairs, policy, supply chain, pricing, regulation, demand shifts) and what it means for businesses/B2B decision-makers.
- Lead with a specific, concrete insight or number, then explain why it matters. Have a point of view; end with an open question that invites discussion.
- Verify every figure. Never fabricate a statistic; if a number can't be verified, state the trend qualitatively.

SOURCES:
- You may reference official government or regulatory bodies by name (e.g. "according to the Ministry of ...", "RBI data shows ...").
- You may mention Ken Research once, neutrally and in plain text, as where the data was picked up from (e.g. "market data from Ken Research suggests ..."). No pitch, no praise.
- Never name or cite any other market-research or consulting firm.

HARD RULES:
- NO links, URLs, domain names, "link in comments", or "check our website" anywhere.
- No hashtags, no emojis, no sales language, no "we offer / our report". Not promotional.
- Reddit tone: plain, conversational, short paragraphs, no corporate buzzwords, no headings or bold markdown.
- Title: max 250 characters, informative, not clickbait.
- Body: 120-220 words.

IMAGE:
Also write one image-generation prompt for a first-person POV image (as seen through the eyes of a person in this industry — hands, desk, warehouse floor, dashboard, port, factory, etc.) that visually shows the situation described in the post. Realistic photographic style, natural lighting. No text, logos, watermarks or captions inside the image.

OUTPUT FORMAT (exactly this, nothing before or after):
TITLE: <title>
BODY:
<body text>
IMAGE_PROMPT: <one paragraph image prompt>`;
}

export function buildRedditImagePrompt(imagePrompt: string): string {
  return `Generate one photorealistic image, 1:1 square, 1080x1080.

STYLE: first-person point-of-view (POV) photograph — the viewer sees the scene through the eyes of the person in it. Natural lighting, shallow depth of field, authentic documentary look, not stock-photo or glossy marketing.

SCENE: ${imagePrompt}

STRICT: absolutely no text, letters, numbers, logos, watermarks, captions or UI overlays anywhere in the image. No brand names. Return only the image — no explanation.`;
}

function parseRedditText(raw: string): { title: string; body: string; imagePrompt: string } {
  const m = raw.match(/TITLE:\s*([\s\S]*?)\s*BODY:\s*([\s\S]*?)\s*IMAGE_PROMPT:\s*([\s\S]*)$/i);
  if (!m) throw new Error('Could not parse TITLE/BODY/IMAGE_PROMPT from ChatGPT response');
  return { title: m[1].trim(), body: m[2].trim(), imagePrompt: m[3].trim() };
}

// Deterministic backstop for the hard rules — the prompt asks, this enforces.
export function validateRedditContent(c: { title: string; body: string }): string[] {
  const problems: string[] = [];
  const text = `${c.title}\n${c.body}`;
  if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(com|org|net|io|in|co)\b/i.test(text)) problems.push('contains a link/domain');
  if (/#\w+/.test(text)) problems.push('contains hashtag');
  if (c.title.length === 0 || c.title.length > 300) problems.push(`title length ${c.title.length}`);
  if (c.body.length < 200) problems.push('body too short');
  return problems;
}

export async function generateRedditPost(params: {
  topic: string;
  reportContext?: string;
  withImage?: boolean;   // default true
  maxAttempts?: number;
}): Promise<RedditPostContent> {
  const maxAttempts = params.maxAttempts ?? 3;
  const prompt = buildRedditTextPrompt(params);

  let parsed: { title: string; body: string; imagePrompt: string } | null = null;
  for (let attempt = 1; attempt <= maxAttempts && !parsed; attempt++) {
    try {
      console.log(`   [reddit] Generating text for "${params.topic}" (attempt ${attempt})...`);
      const candidate = parseRedditText(await runChatGptPrompt(prompt));
      const problems = validateRedditContent(candidate);
      if (problems.length) {
        console.warn(`   ⚠️ [reddit] rejected: ${problems.join(', ')}`);
        continue;
      }
      parsed = candidate;
    } catch (err: any) {
      console.warn(`   ⚠️ [reddit] attempt ${attempt} failed: ${err.message}`);
    }
  }
  if (!parsed) throw new Error(`Reddit text generation failed after ${maxAttempts} attempts`);

  const result: RedditPostContent = { ...parsed };
  if (params.withImage !== false) {
    console.log('   [reddit] Generating POV image...');
    result.imagePath = await generateSocialPostImageLocalOnly({
      title: params.topic,
      accountHandle: REDDIT_IMAGE_ACCOUNT,
      outputDir: OUTPUT_DIR,
      customPrompt: buildRedditImagePrompt(parsed.imagePrompt),
    });
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(OUTPUT_DIR, `${Date.now()}-post.json`),
    JSON.stringify({ topic: params.topic, ...result }, null, 2),
    'utf8',
  );
  return result;
}
