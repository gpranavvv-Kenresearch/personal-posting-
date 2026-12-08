import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../../src/intelligence/db.js';
import { platformOfUrl, planScanRow, ingestScanRows } from '../../src/intelligence/collectors/scanTab.js';

// Same shape as row 7206 of "Previous blog post": A report, C title, then date | platform | url triples.
const row = (extra: string[] = []): string[] => {
  const r = new Array(33).fill('');
  r[0] = 'https://www.kenresearch.com/industry-reports/malaysia-industrial-packaging-pallets-market';
  r[2] = 'Malaysia Industrial Packaging';
  r[6] = 'https://lh3.googleusercontent.com/d/abc';
  r[11] = '2026-11-06'; r[12] = 'Medium'; r[13] = 'https://medium.com/@a.ken/malaysia-industrial-packaging-pallets-market-9f3';
  r[14] = '2026-11-06'; r[15] = 'Calisthenics'; r[16] = 'https://calisthenics.mn.co/posts/malaysia-industrial-packaging-pallets-market';
  r[17] = '2026-11-06'; r[18] = 'HackMD'; r[19] = 'https://hackmd.io/@MarketResearcherKennies/r1DDFJiTfx';
  r[29] = 'https://note.com/login';
  return [...r, ...extra];
};

describe('scanTab', () => {
  test('platform comes from the URL host; images, login pages and our own site are ignored', () => {
    assert.equal(platformOfUrl('https://medium.com/@a/b-1'), 'medium');
    assert.equal(platformOfUrl('https://hackmd.io/@u/abc'), 'hackmd');
    assert.equal(platformOfUrl('https://x.blogspot.com/2026/11/post.html'), 'blogger');
    assert.equal(platformOfUrl('https://www.linkedin.com/pulse/some-article-abc'), 'linkedin-pulse');
    assert.equal(platformOfUrl('https://note.com/login'), null);
    assert.equal(platformOfUrl('https://lh3.googleusercontent.com/d/abc'), null);
    assert.equal(platformOfUrl('https://www.kenresearch.com/industry-reports/x'), null);
  });

  test('a row yields Medium, Calisthenics and HackMD posts with their own date', () => {
    const p = planScanRow(row(), 7206, 'Previous blog post');
    assert.deepEqual(p.posts.map(x => x.platform).sort(), ['calisthenics', 'hackmd', 'medium']);
    assert.ok(p.posts.every(x => x.postedAt === '2026-11-06T00:00:00.000Z'));
    assert.equal(p.posts[0]!.reportUrl, 'https://www.kenresearch.com/industry-reports/malaysia-industrial-packaging-pallets-market');
  });

  test('a URL with no date next to it is skipped, not given an invented date', () => {
    const r = row();
    r[11] = ''; r[14] = '';
    r[10] = ''; r[9] = '';
    const p = planScanRow(r, 5, 't');
    assert.ok(!p.posts.some(x => x.platform === 'medium'));
    assert.ok(p.undated >= 1);
  });

  test('a row whose column A is not a report URL is skipped', () => {
    const r = row(); r[0] = 'lastPosted linkedin Pulse';
    assert.equal(planScanRow(r, 2, 't').skipped, true);
  });

  test('ingest writes posts and is idempotent', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-'));
    const db = openDb(path.join(dir, 't.db'));
    try {
      const rows = [['header'], row()];
      const a = ingestScanRows(db, rows, 'Previous blog post');
      const b = ingestScanRows(db, rows, 'Previous blog post');
      assert.equal(a.postsUpserted, 3);
      assert.equal(b.postsUpserted, 3);
      const n = (db.prepare('SELECT COUNT(*) n FROM published_posts').get() as any).n;
      assert.equal(n, 3, 'second run must not duplicate');
    } finally {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
