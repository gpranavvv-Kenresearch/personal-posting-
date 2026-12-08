/**
 * Tests for src/intelligence/collectors/manualImport.ts — the no-credentials
 * GA4/GSC CSV import path.
 */

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { openDb, type DB } from '../../src/intelligence/db.js';
import {
  parseCsv, normaliseExportUrl, parseManualExport, writeManualImportRows, importManualExportFile,
} from '../../src/intelligence/collectors/manualImport.js';

describe('parseCsv', () => {
  test('splits plain rows', () => {
    assert.deepEqual(parseCsv('a,b,c\n1,2,3'), [['a', 'b', 'c'], ['1', '2', '3']]);
  });

  test('handles quoted fields with embedded commas and escaped quotes', () => {
    assert.deepEqual(
      parseCsv('Page,Title\n/foo,"Market, ""Overview"" 2026"'),
      [['Page', 'Title'], ['/foo', 'Market, "Overview" 2026']],
    );
  });

  test('drops blank lines', () => {
    assert.deepEqual(parseCsv('a,b\n\n1,2\n'), [['a', 'b'], ['1', '2']]);
  });
});

describe('normaliseExportUrl', () => {
  test('leaves an absolute URL untouched', () => {
    assert.equal(
      normaliseExportUrl('https://www.kenresearch.com/industry-reports/r-1?utm_source=x'),
      'https://www.kenresearch.com/industry-reports/r-1?utm_source=x',
    );
  });
  test('prefixes a bare path with the domain', () => {
    assert.equal(normaliseExportUrl('/industry-reports/r-1'), 'https://www.kenresearch.com/industry-reports/r-1');
  });
  test('prefixes a path with no leading slash too', () => {
    assert.equal(normaliseExportUrl('industry-reports/r-1'), 'https://www.kenresearch.com/industry-reports/r-1');
  });
});

describe('parseManualExport', () => {
  test('parses a GSC-style "Pages" export', () => {
    const csv = [
      'Top pages,Clicks,Impressions,CTR,Position',
      '/industry-reports/india-hospital-market,12,500,2.4%,8.1',
      '/industry-reports/brazil-ev-market,3,100,3.0%,15.2',
    ].join('\n');
    const res = parseManualExport(csv, { source: 'gsc-manual', metricDate: '2026-11-16' }) as any;
    assert.equal(res.rows.length, 2);
    assert.equal(res.rows[0].url, 'https://www.kenresearch.com/industry-reports/india-hospital-market');
    assert.equal(res.rows[0].clicks, 12);
    assert.equal(res.rows[0].impressions, 500);
    assert.equal(res.rows[0].ctr, 2.4);
    assert.equal(res.rows[0].position, 8.1);
    assert.equal(res.rows[0].source, 'gsc-manual');
    assert.equal(res.rows[0].metric_date, '2026-11-16');
    assert.equal(res.skippedReasons.length, 0);
  });

  test('parses a GA4-style landing-page export', () => {
    const csv = [
      'Landing page,Sessions,Engaged sessions,Active users',
      '/industry-reports/india-hospital-market,240,180,210',
    ].join('\n');
    const res = parseManualExport(csv, { source: 'ga4-manual', metricDate: '2026-11-16' }) as any;
    assert.equal(res.rows.length, 1);
    assert.equal(res.rows[0].sessions, 240);
    assert.equal(res.rows[0].engaged_sessions, 180);
    assert.equal(res.rows[0].users, 210);
    assert.equal(res.rows[0].clicks, null);
  });

  test('reports a clear reason when no URL column is recognised', () => {
    const res = parseManualExport('Foo,Bar\n1,2', { source: 'gsc-manual', metricDate: '2026-11-16' }) as any;
    assert.equal(res.rows.length, 0);
    assert.ok(res.skippedReasons[0].includes('No recognisable URL'));
  });

  test('skips rows with an empty URL and a duplicate URL, keeping the first', () => {
    const csv = [
      'Page,Clicks',
      ',5',
      '/a,1',
      '/a,2',
    ].join('\n');
    const res = parseManualExport(csv, { source: 'gsc-manual', metricDate: '2026-11-16' }) as any;
    assert.equal(res.rows.length, 1);
    assert.equal(res.rows[0].clicks, 1);
    assert.equal(res.rowsSkipped, 2);
  });

  test('rejects a malformed date rather than silently writing one', () => {
    assert.throws(() => parseManualExport('Page,Clicks\n/a,1', { source: 'gsc-manual', metricDate: '16-11-2026' }));
  });

  test('tolerant number parsing: commas, percent signs, N/A, blanks', () => {
    const csv = [
      'Page,Clicks,Impressions,CTR',
      '/a,"1,234",N/A,5.5%',
      '/b,,500,',
    ].join('\n');
    const res = parseManualExport(csv, { source: 'gsc-manual', metricDate: '2026-11-16' }) as any;
    assert.equal(res.rows[0].clicks, 1234);
    assert.equal(res.rows[0].impressions, null);
    assert.equal(res.rows[0].ctr, 5.5);
    assert.equal(res.rows[1].clicks, null);
    assert.equal(res.rows[1].impressions, 500);
  });
});

describe('writeManualImportRows / importManualExportFile — database round trip', () => {
  let dir: string;
  let db: DB;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manual-import-test-'));
    db = openDb(path.join(dir, 'test.db'));
  });

  afterEach(() => {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('writes rows into url_performance and they are idempotent on re-import', () => {
    const file = path.join(dir, 'export.csv');
    fs.writeFileSync(file, [
      'Top pages,Clicks,Impressions,Position',
      '/industry-reports/foo,10,200,5.0',
    ].join('\n'));

    const first = importManualExportFile(db, file, { source: 'gsc-manual', metricDate: '2026-11-16' });
    assert.equal(first.rowsWritten, 1);

    const countAfterFirst = (db.prepare('SELECT COUNT(*) AS n FROM url_performance').get() as any).n;
    assert.equal(countAfterFirst, 1);

    // Re-import the SAME file/date: must update, not duplicate.
    const second = importManualExportFile(db, file, { source: 'gsc-manual', metricDate: '2026-11-16' });
    assert.equal(second.rowsWritten, 1);
    const countAfterSecond = (db.prepare('SELECT COUNT(*) AS n FROM url_performance').get() as any).n;
    assert.equal(countAfterSecond, 1, 'same (url, source, date) must UPDATE, not duplicate');

    const row = db.prepare('SELECT * FROM url_performance WHERE source = ?').get('gsc-manual') as any;
    assert.equal(row.clicks, 10);
    assert.equal(row.impressions, 200);
    assert.equal(row.position, 5.0);
  });

  test('a GA4 import and a GSC import for the same URL/date coexist as separate rows', () => {
    const gaFile = path.join(dir, 'ga4.csv');
    fs.writeFileSync(gaFile, 'Landing page,Sessions\n/industry-reports/foo,100'.split('\n').join('\n'));
    const gscFile = path.join(dir, 'gsc.csv');
    fs.writeFileSync(gscFile, 'Page,Clicks\n/industry-reports/foo,10'.split('\n').join('\n'));

    importManualExportFile(db, gaFile, { source: 'ga4-manual', metricDate: '2026-11-16' });
    importManualExportFile(db, gscFile, { source: 'gsc-manual', metricDate: '2026-11-16' });

    const n = (db.prepare('SELECT COUNT(*) AS n FROM url_performance').get() as any).n;
    assert.equal(n, 2, 'different source = different row, even for the same url/date');
  });
});


describe('real GA4 Exploration export (comment preamble + Grand total row)', () => {
  const GA4 = [
    '# ----------------------------------------',
    '# Ken Research - GA4',
    '# Automation exploration-Free form 1',
    '# 20261113-20261118',
    '# ----------------------------------------',
    '',
    'Landing page,Sessions,Active users,Engaged sessions',
    ',1025,1027,643,Grand total',
    '/industry-reports/india-property-management-software-market,18,18,11',
    '/,12,11,5',
  ].join('\n');

  test('skips the # preamble, finds the header, and drops the Grand total row', async () => {
    const { parseManualExport } = await import('../../src/intelligence/collectors/manualImport.js');
    const r: any = parseManualExport(GA4, { source: 'ga4', metricDate: '2026-11-18' });
    assert.equal(r.matchedColumns.url, 'Landing page');
    assert.equal(r.matchedColumns.sessions, 'Sessions');
    assert.equal(r.rows.length, 2);
    assert.equal(r.rows[0].url, 'https://www.kenresearch.com/industry-reports/india-property-management-software-market');
    assert.equal(r.rows[0].sessions, 18);
    assert.equal(r.rows[0].engaged_sessions, 11);
    assert.equal(r.rows[1].url, 'https://www.kenresearch.com/');
    assert.equal(r.rowsSkipped, 1);
  });

  test('a file without a preamble is unaffected', async () => {
    const { parseManualExport } = await import('../../src/intelligence/collectors/manualImport.js');
    const r: any = parseManualExport('Top pages,Clicks,Impressions,CTR,Position\nhttps://www.kenresearch.com/,988,18184,5.43%,10.05',
      { source: 'gsc', metricDate: '2026-11-18' });
    assert.equal(r.rows.length, 1);
    assert.equal(r.rows[0].clicks, 988);
  });
});

describe('manually imported GA4/GSC rows are visible to scoring', () => {
  test('a CSV-imported URL gets real coverage instead of "no signals available"', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manual-score-test-'));
    const db = openDb(path.join(dir, 'test.db'));
    try {
      const today = new Date().toISOString().slice(0, 10);
      const url = 'https://www.kenresearch.com/industry-reports/foo-market';
      fs.writeFileSync(path.join(dir, 'gsc.csv'), 'Top pages,Clicks,Impressions,Position\n' + `${url},12,300,6.5`);
      fs.writeFileSync(path.join(dir, 'ga4.csv'), 'Landing page,Sessions\n/industry-reports/foo-market,9');
      importManualExportFile(db, path.join(dir, 'gsc.csv'), { source: 'gsc-manual', metricDate: today });
      importManualExportFile(db, path.join(dir, 'ga4.csv'), { source: 'ga4-manual', metricDate: today });

      const { gatherSignals } = await import('../../src/intelligence/scoring.js');
      const sig: any = gatherSignals({ db, reportUrl: url });
      assert.notEqual(sig.searchDemand, null, 'GSC impressions (gsc-manual) must feed searchDemand');
      assert.notEqual(sig.rankingOpportunity, null, 'GSC position (gsc-manual) must feed rankingOpportunity');
      assert.notEqual(sig.historicalTraffic, null, 'GA4 sessions (ga4-manual) must feed historicalTraffic');
    } finally {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('GA4 automation export: key events, (not set), broken UTM paths', () => {
  const csv = [
    '# Ken Research - GA4',
    '',
    'Landing page,Sessions,Active users,Engaged sessions,Key events,Bounce rate,Engagement rate',
    ',10,9,5,2,0.5,0.5,Grand total',
    '(not set),2,0,0,0,1,0',
    '/industry-reports/foo-market,4,4,3,2,0.25,0.75',
    '/industry-reports/bar-market&utm_medium=referral&utm_campaign=automation,3,3,2,0,0.3,0.7',
  ].join('\n');

  test('maps Key events to conversions, skips (not set), repairs the missing "?"', () => {
    const r: any = parseManualExport(csv, { source: 'ga4-automation', metricDate: '2026-10-31' });
    assert.equal(r.matchedColumns.conversions, 'Key events');
    assert.equal(r.rows.length, 2);
    assert.equal(r.rows[0].url, 'https://www.kenresearch.com/industry-reports/foo-market');
    assert.equal(r.rows[0].conversions, 2);
    assert.equal(r.rows[1].url, 'https://www.kenresearch.com/industry-reports/bar-market');
    assert.ok(r.skippedReasons.some((x: string) => x.includes('(not set)')));
  });

  test('ga4-automation rows never overwrite ga4-manual rows for the same url/date', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manual-auto-test-'));
    const db = openDb(path.join(dir, 'test.db'));
    try {
      fs.writeFileSync(path.join(dir, 'all.csv'), 'Landing page,Sessions\n/industry-reports/foo-market,100');
      fs.writeFileSync(path.join(dir, 'auto.csv'), 'Landing page,Sessions\n/industry-reports/foo-market,4');
      importManualExportFile(db, path.join(dir, 'all.csv'), { source: 'ga4-manual', metricDate: '2026-10-31' });
      importManualExportFile(db, path.join(dir, 'auto.csv'), { source: 'ga4-automation', metricDate: '2026-10-31' });
      const rows = db.prepare('SELECT source, sessions FROM url_performance ORDER BY source').all() as any[];
      assert.deepEqual(rows.map(r => [r.source, r.sessions]), [['ga4-automation', 4], ['ga4-manual', 100]]);
    } finally {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
