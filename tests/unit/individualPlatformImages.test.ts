import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ensureCoverImageFirst } from '../../src/sheets/individualPlatformSheets.js';

const IMAGE = 'https://lh3.googleusercontent.com/d/example-image';

describe('ensureCoverImageFirst', () => {
  test('prepends the cover image before an H1', () => {
    assert.equal(
      ensureCoverImageFirst('<h1>Market report</h1>\n<p>Body</p>', IMAGE),
      `<img src='${IMAGE}'>\n<h1>Market report</h1>\n<p>Body</p>`,
    );
  });

  test('does not duplicate an already-leading cover image', () => {
    const html = `<img src='${IMAGE}'>\n<h1>Market report</h1>`;
    assert.equal(ensureCoverImageFirst(html, IMAGE), html);
  });

  test('moves the same cover image from later in the article to the top', () => {
    const html = `<h1>Market report</h1>\n<p>Intro</p>\n<img src="${IMAGE}">\n<p>End</p>`;
    const repaired = ensureCoverImageFirst(html, IMAGE);
    assert.ok(repaired.startsWith(`<img src='${IMAGE}'>\n<h1>`));
    assert.equal(repaired.match(new RegExp(IMAGE, 'g'))?.length, 1);
  });

  test('keeps other article images after the cover', () => {
    const other = 'https://example.com/chart.png';
    const repaired = ensureCoverImageFirst(`<h1>Report</h1>\n<img src='${other}'>`, IMAGE);
    assert.ok(repaired.startsWith(`<img src='${IMAGE}'>\n<h1>`));
    assert.ok(repaired.includes(`<img src='${other}'>`));
  });

  test('leaves content unchanged without a valid cover URL', () => {
    const html = '<h1>Market report</h1>';
    assert.equal(ensureCoverImageFirst(html, ''), html);
    assert.equal(ensureCoverImageFirst(html, 'not-a-url'), html);
  });
});
