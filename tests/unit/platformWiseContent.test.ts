/**
 * Platform-wise content analysis: features of posted pages vs "is it indexed".
 * Temp-file database only; no network (fetch is injected).
 */
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { openDb, nowIso } from '../../src/intelligence/db.js';
import {
  collectPlatformContentStats, correlateByPlatform, correlateFeatures, refreshOutcomes,
  formatPlatformContentReport, saveContentStats, extractFeatures,
} from '../../src/intelligence/contentIntelligence.js';
import { normaliseUrl } from '../../src/intelligence/indexation.js';

let dir: string, db: any;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ken-pw-'));
  db = openDb(path.join(dir, 'x.db'));
});
afterEach(() => { try { db.close(); } catch {} fs.rmSync(dir, { recursive: true, force: true }); });

function addPost(platform: string, url: string) {
  db.prepare(`INSERT INTO published_posts (report_url, platform, published_url, posted_at, created_at)
    VALUES (?,?,?,?,?)`).run('https://kenresearch.com/r', platform, url, '2026-11-01T00:00:00Z', nowIso());
}
function addIndexation(url: string, status: string) {
  db.prepare(`INSERT INTO indexation_checks (url, checked_at, status, confidence) VALUES (?,?,?,?)`)
    .run(normaliseUrl(url), nowIso(), status, 0.8);
}
const page = (words: number) => `<html><head><title>T</title></head><body><h1>T</h1><p>${'word '.repeat(words)}</p></body></html>`;

describe('collectPlatformContentStats', () => {
  test('tags features with the platform, links the post, skips failures and non-public platforms', async () => {
    addPost('medium', 'https://medium.com/@a/one');
    addPost('medium', 'https://medium.com/@a/broken');
    addPost('facebook', 'https://facebook.com/x/1'); // not in the default list: must not be fetched
    const fetched: string[] = [];
    const fetchImpl = async (u: string) => {
      fetched.push(u);
      return u.includes('broken')
        ? { ok: false, status: 403, text: async () => '' }
        : { ok: true, status: 200, text: async () => page(400) };
    };
    const r = await collectPlatformContentStats(db, { fetchImpl, delayMs: 0 });
    assert.equal(r.saved, 1);
    assert.equal(r.failed, 1);
    assert.ok(!fetched.some(u => u.includes('facebook')));
    const row: any = db.prepare(`SELECT * FROM content_stats WHERE url = ?`).get('https://medium.com/@a/one');
    assert.equal(row.platform, 'medium');
    assert.ok(row.published_post_id > 0 && row.word_count >= 400);
  });
});

describe('correlateByPlatform', () => {
  function seed(platform: string, n: number, indexedWhen: (i: number) => boolean, wordsFor: (i: number) => number) {
    for (let i = 0; i < n; i++) {
      const url = `https://${platform}.test/p${i}`;
      saveContentStats(db, { url, platform, features: extractFeatures({ html: page(wordsFor(i)), title: 'T' }) });
      addIndexation(url, indexedWhen(i) ? 'indexed' : 'not_indexed');
    }
  }

  test('reports a real correlation when the outcome varies', () => {
    seed('medium', 40, i => i >= 20, i => 100 + i * 20); // longer pages are the indexed ones
    const [rep] = correlateByPlatform(db, 30);
    assert.equal(rep.platform, 'medium');
    assert.equal(rep.status, 'ok');
    assert.equal(rep.withOutcome, 40);
    assert.equal(rep.indexed, 20);
    const wc = rep.correlations.find(c => c.feature === 'word_count')!;
    assert.ok(wc.r! > 0.7, `expected a strong positive r, got ${wc.r}`);
    assert.match(formatPlatformContentReport([rep]), /not causes/);
  });

  test('refuses when nothing is indexed: no variation, no correlation', () => {
    seed('hackmd', 40, () => false, i => 100 + i * 10);
    const [rep] = correlateByPlatform(db, 30);
    assert.equal(rep.status, 'no-variation');
    assert.deepEqual(rep.correlations, []);
    assert.match(rep.note, /never varies/);
  });

  test('refuses when there are too few posts with an outcome', () => {
    seed('note', 10, i => i % 2 === 0, i => 100 + i * 10);
    const [rep] = correlateByPlatform(db, 30);
    assert.equal(rep.status, 'insufficient-data');
  });

  test('unknown indexation is not counted as a failure', () => {
    for (let i = 0; i < 40; i++) {
      const url = `https://medium.test/u${i}`;
      saveContentStats(db, { url, platform: 'medium', features: extractFeatures({ html: page(200), title: 'T' }) });
      addIndexation(url, 'unknown');
    }
    const [rep] = correlateByPlatform(db, 30);
    assert.equal(rep.withOutcome, 0);
    assert.equal(rep.status, 'insufficient-data');
  });
});

describe('posts with no traffic data do not pollute the Ken Research correlation', () => {
  test('a platform post with no performance rows has an unknown outcome, not zero', () => {
    const today = new Date().toISOString().slice(0, 10);
    for (let i = 0; i < 12; i++) {
      const url = `https://www.kenresearch.com/m${i}`;
      saveContentStats(db, { url, platform: 'kenresearch', features: extractFeatures({ html: page(100 + i * 50), title: 'T' }) });
      db.prepare(`INSERT INTO url_performance (url, source, metric_date, metric_scope, sessions, clicks, collected_at)
        VALUES (?,?,?,?,?,?,?)`).run(url, 'ga4', today, 'url', i * 10, i, nowIso());
    }
    refreshOutcomes(db);
    const before = correlateFeatures(db, 10).find(c => c.feature === 'word_count' && c.outcome === 'sessions')!;
    assert.equal(before.n, 12);

    // 30 fetched platform posts, no per-post traffic: must not change the result
    for (let i = 0; i < 30; i++) {
      saveContentStats(db, { url: `https://medium.test/z${i}`, platform: 'medium', features: extractFeatures({ html: page(500), title: 'T' }) });
    }
    refreshOutcomes(db);
    const after = correlateFeatures(db, 10).find(c => c.feature === 'word_count' && c.outcome === 'sessions')!;
    assert.equal(after.n, 12);
    assert.equal(after.r, before.r);
  });
});
