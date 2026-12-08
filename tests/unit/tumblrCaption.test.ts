import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTumblrCaption, buildTumblrTags } from '../../src/browser/tumblr/linkPoster.js';

test('formats a real CAGR, bold attribution, and one clickable report link', () => {
  const report = 'https://www.kenresearch.com/saudi-arabia-eco-fiber-market';
  const caption = `Ken Research sees growth representing an 8.53% CAGR. ${report}?utm_source=tumblr`;
  const result = buildTumblrCaption(caption, report);
  assert.match(result.html, /<strong>Ken Research<\/strong>/);
  assert.match(result.html, /<strong>8\.53%<\/strong> CAGR/);
  assert.equal(result.html.includes('Key stat:'), false);
  assert.equal(result.html.includes('href='), false);
  assert.equal(result.plain.includes('https://'), false);
});

test('does not invent a statistic when the source caption has none', () => {
  const result = buildTumblrCaption('Demand for eco fibers is growing.', 'https://www.kenresearch.com/report');
  assert.equal(result.html.includes('Key stat:'), false);
  assert.match(result.html, /<strong>Ken Research<\/strong>/);
});

test('link-card mode keeps the report URL out of the pasted caption', () => {
  const report = 'https://www.kenresearch.com/report';
  const result = buildTumblrCaption(`Ken Research found 8.53% CAGR. ${report}`, report);
  assert.equal(result.link.startsWith(`${report}?`), true);
  assert.equal(result.html.includes('href='), false);
  assert.equal(result.plain.includes('https://'), false);
  assert.match(result.html, /<strong>Ken Research<\/strong>/);
});

test('uses report subject and brand as separate Tumblr tags without duplicate hashtags', () => {
  const tags = buildTumblrTags('Europe Wearable Technology Market Size, Growth and Forecast to 2032', 'https://www.kenresearch.com/europe-wearable-technology-market');
  assert.deepEqual(tags, ['Europe Wearable Technology Market', 'Wearable Technology', 'Market Research', 'Market Forecast', 'Industry Analysis', 'Ken Research']);
  assert.equal(tags.some(tag => tag.startsWith('#')), false);
});

test('derives tags from the report URL when a manual post has no title', () => {
  const tags = buildTumblrTags('', 'https://www.kenresearch.com/saudi-arabia-eco-fiber-market');
  assert.equal(tags[0], 'saudi arabia eco fiber market');
  assert.equal(tags.includes('Ken Research'), true);
});

test('appends five relevant hashtags to the Tumblr caption', () => {
  const result = buildTumblrCaption('Ken Research projects 12.0% CAGR.', 'https://www.kenresearch.com/europe-wearable-technology-market', 'Europe Wearable Technology Market Size and Forecast');
  assert.match(result.plain, /#EuropeWearableTechnologyMarket #WearableTechnology #MarketResearch #MarketForecast #IndustryAnalysis$/);
  assert.match(result.html, /<strong>12\.0%<\/strong>/);
  assert.match(result.html, /<p>#EuropeWearableTechnologyMarket #WearableTechnology #MarketResearch #MarketForecast #IndustryAnalysis<\/p>$/);
});
