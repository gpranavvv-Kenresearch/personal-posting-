import assert from 'node:assert/strict';
import test from 'node:test';
import { tumblrPermalink } from '../../src/browser/tumblr/linkPoster.js';

test('accepts real Tumblr post links and removes tracking parameters', () => {
  assert.equal(tumblrPermalink('https://www.tumblr.com/example/123456789012345678/slug?source=share'), 'https://www.tumblr.com/example/123456789012345678/slug');
  assert.equal(tumblrPermalink('https://example.tumblr.com/post/123456789012345678'), 'https://example.tumblr.com/post/123456789012345678');
});

test('never accepts the Tumblr dashboard or an external URL as a posted URL', () => {
  assert.equal(tumblrPermalink('https://www.tumblr.com/'), null);
  assert.equal(tumblrPermalink('https://www.tumblr.com/dashboard'), null);
  assert.equal(tumblrPermalink('https://tumblr.com.evil.test/example/1234567890'), null);
});
