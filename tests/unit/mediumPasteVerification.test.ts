import assert from 'node:assert/strict';
import test from 'node:test';
import { assessMediumPaste } from '../../src/browser/medium/poster.js';

const title = "India's Road Freight Transport Market: Can Revenue Outrun Cargo?";
const article = [
  title,
  'The road freight transport market continues to expand across major industrial corridors.',
  'Operators are investing in digital platforms, fleet visibility, and route optimisation.',
  'Ken Research expects infrastructure spending and organised logistics to support long-term growth.',
].join(' ');

test('accepts a complete paste even when Medium changes punctuation and spacing', () => {
  const editor = `${title}\n${article.replace("India's", 'India’s').replace(/ /g, '  ')}`;
  const result = assessMediumPaste(title, editor, article);
  assert.equal(result.verified, true);
  assert.ok(result.tokenCoverage >= 0.9);
});

test('rejects an editor containing only the already-entered title', () => {
  const result = assessMediumPaste(title, title, article);
  assert.equal(result.verified, false);
  assert.equal(result.addedChars, 0);
});

test('rejects a partial paste instead of publishing an incomplete story', () => {
  const editor = `${title}\n${article.slice(0, 45)}`;
  const result = assessMediumPaste(title, editor, article);
  assert.equal(result.verified, false);
  assert.ok(result.lengthRatio < 0.55);
});
