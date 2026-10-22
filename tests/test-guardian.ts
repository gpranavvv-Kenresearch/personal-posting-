/**
 * Offline checks for the failure-evidence + Ollama-explainer pieces. No browser, no network,
 * no Ollama call. Run: npm run guardian:test
 */
import assert from 'node:assert/strict';
import { pickContextDir } from '../src/utils/failureEvidence.js';
import { redact, incidentKey } from '../src/utils/guardianLog.js';
import { parseExplanation, parseBatchLines, groupIncidents } from '../src/guardian/explain.js';

let n = 0;
const t = (name: string, fn: () => void) => { fn(); n++; console.log(`ok  ${name}`); };

t('redact removes emails, secrets and long tokens', () => {
  const out = redact('login a.b@ken.com failed password=Hunter2! token: abcDEF1234567890abcDEF1234567890xyz');
  assert.ok(!out.includes('a.b@ken.com') && !out.includes('Hunter2') && !out.includes('abcDEF1234567890'));
});

t('pickContextDir matches platform + account, newest first', () => {
  const dirs = [
    { dir: 'C:/x/.sessions/calisthenics-aniket', openedAt: 100 },
    { dir: 'C:/x/.sessions/calisthenics-krishi', openedAt: 200 },
    { dir: 'C:/x/.sessions/x/aniket', openedAt: 300 },
  ];
  assert.equal(pickContextDir(dirs, 'calisthenics', 'aniket')?.dir, 'C:/x/.sessions/calisthenics-aniket');
  assert.equal(pickContextDir(dirs, 'x', 'aniket')?.dir, 'C:/x/.sessions/x/aniket');
  const fallback = pickContextDir(dirs, 'calisthenics', 'nobody');
  assert.equal(fallback?.dir, 'C:/x/.sessions/calisthenics-krishi');
  assert.equal(fallback?.exactAccount, false);
  assert.equal(pickContextDir(dirs, 'medium', 'aniket'), null);
});

t('parseExplanation accepts valid JSON only', () => {
  const ok = parseExplanation('{"class":"session","reason":"Login page shown.","confidence":"high"}');
  assert.equal(ok?.class, 'SESSION');
  assert.equal(parseExplanation('{"class":"MAGIC","reason":"x"}'), null);
  assert.equal(parseExplanation('not json'), null);
  assert.equal(parseExplanation('{"class":"SCRIPT","reason":""}'), null);
  assert.equal(parseExplanation('noise {"class":"EXTERNAL","reason":"429 quota","confidence":"weird"} tail')?.confidence, 'low');
});

t('parseBatchLines reads posted/failed counts', () => {
  const lines = parseBatchLines([
    '[14:46:00] [FB BATCH] Batch 3 complete: 14/15 posted, 1 failed',
    '[14:50:00] [X BATCH] Batch 1 complete: 3/5 posted',
    '[14:51:00] [MATAROA BATCH] Batch 2 complete: 15/15 posted, 0 failed',
    'unrelated line',
  ].join('\n'));
  assert.equal(lines.length, 3);
  assert.deepEqual([lines[0].batch, lines[0].posted, lines[0].failed], ['FB', 14, 1]);
  assert.equal(lines[1].failed, 2);
});

t('groupIncidents groups by platform|account|pattern', () => {
  const mk = (ts: string, row: number) => ({ id: ts, ts, platform: 'pdfhost', account: 'aniket', rowIndex: row, error: 'e', errorPattern: 'p', evidence: {} });
  const g = groupIncidents([mk('2026-10-22T01:00:00Z', 1), mk('2026-10-22T02:00:00Z', 2)]);
  assert.equal(g.size, 1);
  const only = [...g.values()][0];
  assert.equal(only.count, 2);
  assert.equal(only.latest.rowIndex, 2);
  assert.equal(incidentKey(only.latest), 'pdfhost|aniket|p');
});

console.log(`\n${n} checks passed`);
