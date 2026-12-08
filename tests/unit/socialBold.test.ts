import assert from 'node:assert/strict';
import test from 'node:test';
import { preparePlainSocialPost } from '../../src/utils/socialText.js';

test('bolds every ASCII figure and Ken Research for plain social posts', () => {
  const actual = preparePlainSocialPost('**Ken Research**: USD 13,200 Mn in 2025 to 29,181 Mn by 2032, 12.0% CAGR.');
  assert.match(actual, /𝐊𝐞𝐧 𝐑𝐞𝐬𝐞𝐚𝐫𝐜𝐡/);
  assert.match(actual, /𝟏𝟑,𝟐𝟎𝟎/);
  assert.match(actual, /𝟐𝟎𝟐𝟓/);
  assert.match(actual, /𝟏𝟐\.𝟎%/);
  assert.equal(actual.includes('**'), false);
});

test('keeps URLs, hashtags, and account handles usable', () => {
  const actual = preparePlainSocialPost('Ken Research 2025 https://example.com/report2025?x=2 #growth2025 @analyst123');
  assert.match(actual, /https:\/\/example\.com\/report2025\?x=2/);
  assert.match(actual, /#growth2025 @analyst123/);
  assert.match(actual, /𝐊𝐞𝐧 𝐑𝐞𝐬𝐞𝐚𝐫𝐜𝐡 𝟐𝟎𝟐𝟓/);
});
