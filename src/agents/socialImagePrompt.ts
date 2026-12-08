import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const APPROVED_SOCIAL_IMAGE_TEMPLATES = ['template_infographic.txt', 'template_infographic_v2.txt'] as const;
export type SocialImageTemplate = typeof APPROVED_SOCIAL_IMAGE_TEMPLATES[number];

const templateDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../li-carousel/images/briefs');

export function buildApprovedSocialImagePrompt(title: string, reportUrl: string, template?: SocialImageTemplate) {
  if (!title.trim()) throw new Error('Social image needs a report title');
  if (!/^https:\/\//i.test(reportUrl.trim())) throw new Error('Social image needs an HTTPS report URL');
  const cleanTitle = title.trim().replace(/&amp;/gi, '&');
  const digest = createHash('sha256').update(`${cleanTitle}\n${reportUrl.trim()}`).digest();
  const selected = template ?? APPROVED_SOCIAL_IMAGE_TEMPLATES[digest[0] % APPROVED_SOCIAL_IMAGE_TEMPLATES.length];
  const source = fs.readFileSync(path.join(templateDir, selected), 'utf8');
  if (!source.includes('{{TITLE}}')) throw new Error(`Social image template lacks {{TITLE}}: ${selected}`);
  const prompt = `${source.split('{{TITLE}}').join(cleanTitle)}\n\nReference Report URL: ${reportUrl.trim()}\nUse that URL as the source for the market figures. If a figure cannot be verified, omit it rather than estimate it.`;
  return { prompt, template: selected, promptHash: createHash('sha256').update(prompt).digest('hex') };
}
