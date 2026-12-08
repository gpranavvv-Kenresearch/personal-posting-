import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../../src/intelligence/db.js';
import { parseTrafficAcquisition, splitSourceMedium, importTrafficFile } from '../../src/intelligence/collectors/trafficSources.js';

const CSV = [
  '# Traffic acquisition: Session default channel group',
  '# Start date: 20261101',
  'Session campaign,Session source / medium,Active users,Sessions,Engaged sessions,Views,Key events',
  'automation,linkedin / referral,18,24,13,33,3',
  'Automation,Linkedin / Referral,53,57,6,63,2',
  'VanshAutomation,Facebook / Referral,68,68,67,68,0',
  'automation,facebook / referral,1219,1216,1041,1238,0',
].join('\n');

describe('traffic acquisition import', () => {
  test('splits source / medium and lower-cases', () => {
    assert.deepEqual(splitSourceMedium('Linkedin / Referral'), { source: 'linkedin', medium: 'referral' });
    assert.deepEqual(splitSourceMedium('PPT/PDF / Referral'), { source: 'ppt/pdf', medium: 'referral' });
  });

  test('rows that differ only by case are summed, campaigns kept apart', () => {
    const r = parseTrafficAcquisition(CSV);
    const li = r.rows.find(x => x.source === 'linkedin')!;
    assert.equal(li.sessions, 81);
    assert.equal(li.keyEvents, 5);
    assert.equal(r.rows.filter(x => x.source === 'facebook').length, 2);
  });

  test('writes the utm_source convention platformIntelligence reads, idempotently', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'traffic-'));
    const db = openDb(path.join(dir, 't.db'));
    try {
      const f = path.join(dir, 'a.csv');
      fs.writeFileSync(f, CSV);
      importTrafficFile(db, f, '2026-11-24');
      importTrafficFile(db, f, '2026-11-24');
      const rows = db.prepare(`SELECT url, metric_scope, dimension_value, sessions FROM url_performance ORDER BY dimension_value`).all() as any[];
      assert.equal(rows.length, 3);
      assert.ok(rows.every(r => r.metric_scope === 'utm_source' && r.url === '(property)'));
      assert.ok(rows.some(r => r.dimension_value === 'linkedin|automation' && r.sessions === 81));
    } finally {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
