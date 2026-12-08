import assert from 'node:assert/strict';
import test from 'node:test';
import { APPROVED_SOCIAL_IMAGE_TEMPLATES, buildApprovedSocialImagePrompt } from '../../src/agents/socialImagePrompt.js';
import { isPdfMedia } from '../../src/utils/driveDownload.js';

test('both approved infographic templates receive the report title and source URL', () => {
  for (const template of APPROVED_SOCIAL_IMAGE_TEMPLATES) {
    const result = buildApprovedSocialImagePrompt('India Cold Storage Market', 'https://www.kenresearch.com/india-cold-storage-market', template);
    assert.equal(result.template, template);
    assert.match(result.prompt, /India Cold Storage Market/);
    assert.match(result.prompt, /Reference Report URL: https:\/\/www\.kenresearch\.com\/india-cold-storage-market/);
    assert.equal(result.prompt.includes('{{TITLE}}'), false);
    assert.equal(result.promptHash.length, 64);
  }
});

test('template selection is stable for the same report and rejects missing source', () => {
  const one = buildApprovedSocialImagePrompt('Kenya Warehousing Market', 'https://www.kenresearch.com/kenya-warehousing-market');
  const two = buildApprovedSocialImagePrompt('Kenya Warehousing Market', 'https://www.kenresearch.com/kenya-warehousing-market');
  assert.equal(one.template, two.template);
  assert.throws(() => buildApprovedSocialImagePrompt('Kenya Warehousing Market', ''), /HTTPS report URL/);
  const escaped = buildApprovedSocialImagePrompt('Kenya Logistics &amp; Warehousing Market', 'https://www.kenresearch.com/kenya-logistics-market');
  assert.match(escaped.prompt, /Kenya Logistics & Warehousing Market/);
  assert.equal(escaped.prompt.includes('&amp;'), false);
});

test('local LinkedIn carousel PDF stays on the PDF route', async () => {
  assert.equal(await isPdfMedia('C:\\reports\\six-slide-carousel.pdf'), true);
  assert.equal(await isPdfMedia('C:\\reports\\single-card.png'), false);
});
