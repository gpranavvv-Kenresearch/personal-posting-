/**
 * Pure helpers of the rebuilt HackMD poster. The click flow itself needs a live,
 * logged-in HackMD session; it was verified end to end on 2026-11-25 (two public
 * notes published, permalinks read back and fetched with HTTP 200).
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { normaliseTopics, permalinkLooksValid, looksLikeHtml, DEFAULT_TOPICS } from '../../src/browser/hackmd/posterV2.js';

describe('hackmd posterV2 helpers', () => {
  test('topics: at least one is always supplied (HackMD refuses to publish with none)', () => {
    assert.deepEqual(normaliseTopics(undefined), DEFAULT_TOPICS);
    assert.deepEqual(normaliseTopics([]), DEFAULT_TOPICS);
    assert.deepEqual(normaliseTopics(['  ', '']), DEFAULT_TOPICS);
  });
  test('topics: trimmed, de-duplicated case-insensitively, capped at 5', () => {
    assert.deepEqual(normaliseTopics([' A ', 'a', 'B']), ['A', 'B']);
    assert.equal(normaliseTopics(['1', '2', '3', '4', '5', '6', '7']).length, 5);
  });
  test('permalink check accepts a published note URL and rejects an edit URL or empty', () => {
    assert.equal(permalinkLooksValid('https://hackmd.io/@sqUN-81eTDu48cu7fe0f1g/rJEVyEEJmx'), true);
    assert.equal(permalinkLooksValid('https://hackmd.io/QbDQpfbeTXmdXvDTuhRBDg'), false, 'private edit URL is not a public permalink');
    assert.equal(permalinkLooksValid('https://hackmd.io/@user'), false, 'profile page is not a note');
    assert.equal(permalinkLooksValid(null), false);
  });
  test('markdown is not mistaken for HTML (Turndown would escape every # and *)', () => {
    assert.equal(looksLikeHtml('# Title\n\nSome **bold** text and a [link](https://x.com)'), false);
    assert.equal(looksLikeHtml('# Title\n\nline<br>break and a | table | row |'), false);
    assert.equal(looksLikeHtml('<h1>Title</h1><p>Body</p>'), true);
    assert.equal(looksLikeHtml('  <p>Body</p>'), true);
    assert.equal(looksLikeHtml('Intro\n\n<div>x</div>'), true);
  });
});
