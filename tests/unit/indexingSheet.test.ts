import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../../src/intelligence/db.js';
import { normaliseUrl } from '../../src/intelligence/indexation.js';
import {
  parseIndexingTab, importIndexingRows, mapSheetStatus, activityId,
} from '../../src/intelligence/collectors/indexingSheet.js';

describe('indexing sheet import', () => {
  test('status mapping never turns an error or blank into a verdict', () => {
    assert.equal(mapSheetStatus('Indexed')?.status, 'indexed');
    assert.equal(mapSheetStatus('Not Indexed')?.status, 'not_indexed');
    assert.ok((mapSheetStatus('Not Indexed')?.confidence ?? 1) < 1);
    assert.equal(mapSheetStatus('ERROR: Error'), null);
    assert.equal(mapSheetStatus(''), null);
  });

  test('Indexing_N tab: the right-most filled date column wins', () => {
    const rows = parseIndexingTab('Indexing_1', [
      ['URL', 'Status', 'Checked At', 'First Result Title', '2026-11-16', '2026-11-19'],
      ['https://www.kenresearch.com/a', 'Not Indexed', '2026-11-16 18:39:29', '', 'Not Indexed', 'Indexed'],
      ['https://www.kenresearch.com/b', 'Indexed', '2026-11-16 18:39:30', 't', 'Indexed', ''],
    ]);
    assert.equal(rows[0]!.status, 'Indexed');
    assert.equal(rows[0]!.checkedAt, '2026-11-19');
    assert.equal(rows[1]!.status, 'Indexed');
    assert.equal(rows[1]!.checkedAt, '2026-11-16');
  });

  test('activity id is read from both LinkedIn URL shapes', () => {
    assert.equal(activityId('https://www.linkedin.com/feed/update/urn:li:activity:7526888931812954112/'), '7526888931812954112');
    assert.equal(activityId('https://www.linkedin.com/posts/x_y-activity-7526888931812954112-AbCd'), '7526888931812954112');
  });

  test('writes evidence, re-links LinkedIn to the published feed URL, is idempotent', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idx-sheet-'));
    const db = openDb(path.join(dir, 't.db'));
    try {
      const feed = 'https://www.linkedin.com/feed/update/urn:li:activity:7526888931812954112/';
      db.prepare(`INSERT INTO published_posts (report_url, platform, published_url, posted_at, created_at) VALUES (?,?,?,?,?)`)
        .run('https://www.kenresearch.com/r', 'linkedin', feed, '2026-11-13T00:00:00Z', '2026-11-13T00:00:00Z');
      const rows = [
        { url: 'https://www.linkedin.com/posts/p_q-activity-7526888931812954112-AbCd', status: 'Not Indexed', checkedAt: '2026-11-12 21:34:56', sourceTab: 'Previous checked' },
        { url: 'https://hackmd.io/@a/b', status: 'ERROR: Error', checkedAt: '', sourceTab: 'Previous checked' },
        { url: 'https://www.kenresearch.com/industry-reports/x', status: 'Indexed', checkedAt: '2026-11-19', sourceTab: 'Indexing_1' },
      ];
      const r1 = importIndexingRows(db, rows);
      assert.equal(r1.written, 2);
      assert.equal(r1.skipped, 1);
      assert.equal(r1.relinkedLinkedIn, 1);
      const li = db.prepare('SELECT status, provider FROM indexation_checks WHERE url = ?').get(normaliseUrl(feed)) as any;
      assert.equal(li.status, 'not_indexed');
      assert.equal(li.provider, 'sheet-checker');
      const r2 = importIndexingRows(db, rows);
      assert.equal(r2.written, 0, 'second run must not duplicate');
    } finally {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
