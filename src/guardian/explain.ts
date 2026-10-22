/**
 * guardian/explain.ts — Ollama (qwen3:4b) writes a short reason for each failure group,
 * and builds the day summary the 11 PM GPT review reads first.
 *
 * Runs as its OWN process (npm run guardian:explain), never inside the posting daemon, so a
 * slow or crashing model can never stall posting. Read-only with respect to the project:
 * it only reads logs and writes inside logs/guardian/<date>/ plus the "diagnosis" text of
 * matching entries in logs/human-alerts.json.
 *
 * Ollama only SUMMARISES (class + one-line reason). It does not decide whether something
 * failed and never proposes a fix or locator. Bad JSON, a timeout, low RAM or a missing
 * model => the group is recorded as "unexplained". Nothing is invented.
 */

import 'dotenv/config';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  type Explanation, type Incident,
  appendExplanation, guardianDayDir, incidentKey, istDate, readExplanations, readIncidents, redact,
} from '../utils/guardianLog.js';

const OLLAMA_URL = (process.env.OLLAMA_URL || process.env.CE_OLLAMA_URL || 'http://localhost:11434').replace(/\/$/, '');
const MODEL = process.env.GUARDIAN_OLLAMA_MODEL || 'qwen3:4b';
const MIN_FREE_MB = Number(process.env.GUARDIAN_MIN_FREE_MB || 3500);
const CALL_TIMEOUT_MS = Number(process.env.GUARDIAN_OLLAMA_TIMEOUT_MS || 170_000);
const MAX_PER_CYCLE = 3;
const CYCLE_MS = Number(process.env.GUARDIAN_CYCLE_MS || 5 * 60_000);
const HUMAN_ALERTS = path.resolve('logs/human-alerts.json');
const CONSOLE_DIR = path.resolve('logs/console');

const CLASSES = ['SESSION', 'SCRIPT', 'EXTERNAL'] as const;
const CONFIDENCE = ['low', 'medium', 'high'] as const;

const SYSTEM_PROMPT = [
  'You summarise one failed social-media/blog posting attempt for a reviewer. Use ONLY the facts given.',
  'Return ONE JSON object: {"class":"SESSION|SCRIPT|EXTERNAL","reason":"one plain sentence, max 200 chars","confidence":"low|medium|high"}.',
  'SESSION = logged out, login page, cookies expired, suspended account.',
  'SCRIPT = logged in, but the poster code broke (element not found, editor never appeared, wrong URL, timeout inside the page).',
  'EXTERNAL = network/DNS, API key or quota limit, Google Sheets error, site outage, CAPTCHA/bot check.',
  'Never suggest a selector or a code change. If the facts do not show the cause, say so and use confidence "low".',
].join('\n');

// ── Pure helpers (unit tested) ───────────────────────────────────────────────

/** Validate the model's JSON. Returns null when it is not usable. */
export function parseExplanation(raw: string): Pick<Explanation, 'class' | 'reason' | 'confidence'> | null {
  let obj: any;
  try { obj = JSON.parse(raw); } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try { obj = JSON.parse(m[0]); } catch { return null; }
  }
  const cls = String(obj?.class ?? '').toUpperCase();
  const reason = String(obj?.reason ?? '').trim();
  const conf = String(obj?.confidence ?? '').toLowerCase();
  if (!(CLASSES as readonly string[]).includes(cls)) return null;
  if (!reason || reason.length > 400) return null;
  return {
    class: cls as Explanation['class'],
    reason: reason.slice(0, 240),
    confidence: ((CONFIDENCE as readonly string[]).includes(conf) ? conf : 'low') as Explanation['confidence'],
  };
}

/** Group incidents by platform|account|errorPattern; newest incident represents the group. */
export function groupIncidents(incidents: Incident[]): Map<string, { latest: Incident; count: number; rows: number[] }> {
  const groups = new Map<string, { latest: Incident; count: number; rows: number[] }>();
  for (const i of incidents) {
    const k = incidentKey(i);
    const g = groups.get(k);
    if (!g) groups.set(k, { latest: i, count: 1, rows: i.rowIndex !== undefined ? [i.rowIndex] : [] });
    else {
      g.count++;
      if (i.ts > g.latest.ts) g.latest = i;
      if (i.rowIndex !== undefined && !g.rows.includes(i.rowIndex)) g.rows.push(i.rowIndex);
    }
  }
  return groups;
}

export interface BatchLine { batch: string; label: string; posted: number; total: number; failed: number; }

/** Parse "[FB BATCH] Batch 3 complete: 14/15 posted, 1 failed" lines from a console log. */
export function parseBatchLines(consoleText: string): BatchLine[] {
  const out: BatchLine[] = [];
  const re = /\[([A-Z0-9][A-Z0-9 _-]*) BATCH\]\s+(.*?)\s+complete:\s+(\d+)\/(\d+)\s+posted(?:,\s*(\d+)\s+failed)?/;
  for (const line of consoleText.split('\n')) {
    const m = line.match(re);
    if (!m) continue;
    const posted = Number(m[3]); const total = Number(m[4]);
    out.push({ batch: m[1].trim(), label: m[2].trim(), posted, total, failed: m[5] !== undefined ? Number(m[5]) : Math.max(0, total - posted) });
  }
  return out;
}

// ── Ollama call ──────────────────────────────────────────────────────────────

function consoleContext(date: string, incident: Incident): string {
  try {
    const lines = fs.readFileSync(path.join(CONSOLE_DIR, `console-${date}.log`), 'utf-8').split('\n');
    const needle = incident.error.slice(0, 50);
    let idx = -1;
    for (let i = lines.length - 1; i >= 0; i--) { if (needle && lines[i].includes(needle)) { idx = i; break; } }
    if (idx < 0) return '';
    return redact(lines.slice(Math.max(0, idx - 22), idx + 1).join('\n')).slice(-2500);
  } catch { return ''; }
}

function pageContext(incident: Incident): string {
  try {
    const f = incident.evidence.detailsFile;
    if (!f) return incident.evidence.note ? `no page evidence: ${incident.evidence.note}` : '';
    const d = JSON.parse(fs.readFileSync(path.resolve(f), 'utf-8'));
    return `page url: ${d.pageUrl ?? ''}\npage title: ${d.title ?? ''}\nvisible text (start): ${String(d.visibleText ?? '').slice(0, 700)}`;
  } catch { return ''; }
}

async function askOllama(userPrompt: string): Promise<{ text: string; ms: number }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), CALL_TIMEOUT_MS);
  const t0 = Date.now();
  try {
    const res = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        stream: false,
        think: false,
        format: 'json',
        keep_alive: 0, // unload right after the answer so Chrome batches keep the RAM
        options: { num_ctx: 4096, temperature: 0.1 },
        messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: userPrompt }],
      }),
    });
    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
    const data: any = await res.json();
    return { text: String(data?.message?.content ?? ''), ms: Date.now() - t0 };
  } finally {
    clearTimeout(timer);
  }
}

async function explainGroup(key: string, latest: Incident, count: number, date: string): Promise<Explanation> {
  const base = { key, ts: new Date().toISOString(), model: MODEL };
  const freeMb = Math.round(os.freemem() / 1024 / 1024);
  if (freeMb < MIN_FREE_MB) return { ...base, unexplained: true, why: `low memory (${freeMb} MB free, need ${MIN_FREE_MB})` };

  const prompt = [
    `platform: ${latest.platform}`,
    `account: ${latest.account}`,
    `stage: ${latest.stage ?? ''}`,
    `occurrences today: ${count}`,
    `error: ${latest.error}`,
    `code classification (rule based, may be wrong): ${latest.classification ?? ''}`,
    pageContext(latest),
    'console log just before the error:',
    consoleContext(date, latest),
  ].filter(Boolean).join('\n');

  try {
    const { text, ms } = await askOllama(prompt);
    const parsed = parseExplanation(text);
    if (!parsed) return { ...base, ms, unexplained: true, why: 'model returned unusable JSON' };
    return { ...base, ms, ...parsed };
  } catch (e: any) {
    const why = e?.name === 'AbortError' ? `model timed out after ${CALL_TIMEOUT_MS} ms` : `ollama unavailable: ${String(e?.message ?? e).slice(0, 100)}`;
    return { ...base, unexplained: true, why };
  }
}

// ── Reflect explanations into human-alerts.json (only the empty diagnosis text) ──

function updateHumanAlerts(latestByKey: Map<string, Explanation>): void {
  try {
    const alerts: any[] = JSON.parse(fs.readFileSync(HUMAN_ALERTS, 'utf-8'));
    let changed = false;
    for (const a of alerts) {
      if (typeof a.diagnosis !== 'string' || !a.diagnosis.startsWith('No diagnosis available')) continue;
      const ex = latestByKey.get(`${a.platform}|${a.account}|${a.errorPattern}`);
      if (!ex || ex.unexplained || !ex.reason) continue;
      a.diagnosis = `[${ex.class}/${ex.confidence}, ${ex.model}] ${ex.reason}`;
      changed = true;
    }
    if (changed) fs.writeFileSync(HUMAN_ALERTS, JSON.stringify(alerts, null, 2));
  } catch { /* alerts file missing or unreadable: skip */ }
}

// ── Day summary ──────────────────────────────────────────────────────────────

export function buildDaySummary(date = istDate()): string {
  const incidents = readIncidents(date);
  const latestEx = new Map<string, Explanation>();
  for (const e of readExplanations(date)) latestEx.set(e.key, e);

  let consoleText = '';
  try { consoleText = fs.readFileSync(path.join(CONSOLE_DIR, `console-${date}.log`), 'utf-8'); } catch { /* none yet */ }
  const batches = parseBatchLines(consoleText);

  const perPlatform: Record<string, { batches: number; posted: number; total: number; failed: number }> = {};
  for (const b of batches) {
    const p = (perPlatform[b.batch] ??= { batches: 0, posted: 0, total: 0, failed: 0 });
    p.batches++; p.posted += b.posted; p.total += b.total; p.failed += b.failed;
  }

  const groups = [...groupIncidents(incidents).entries()].map(([key, g]) => {
    const ex = latestEx.get(key);
    return {
      platform: g.latest.platform,
      account: g.latest.account,
      occurrences: g.count,
      rows: g.rows,
      firstSeenUtc: incidents.filter(i => incidentKey(i) === key).map(i => i.ts).sort()[0],
      lastSeenUtc: g.latest.ts,
      error: g.latest.error,
      ruleClassification: g.latest.classification,
      resolution: g.latest.resolution,
      explanation: ex ? (ex.unexplained ? { unexplained: true, why: ex.why } : { class: ex.class, reason: ex.reason, confidence: ex.confidence, model: ex.model }) : { pending: true },
      evidence: g.latest.evidence,
    };
  }).sort((a, b) => b.occurrences - a.occurrences);

  const perAccount: Record<string, number> = {};
  for (const g of groups) { const k = `${g.platform}/${g.account}`; perAccount[k] = (perAccount[k] ?? 0) + g.occurrences; }

  const summary = {
    date,
    generatedAtUtc: new Date().toISOString(),
    note: 'Batch counts come from the console log; failure groups come from live failures with a row. Missing console log or batch line means unknown, not success.',
    consoleLogFound: consoleText.length > 0,
    batchesParsed: batches.length,
    perPlatform,
    batches,
    failuresByAccount: perAccount,
    failureGroups: groups,
  };
  const file = path.join(guardianDayDir(date), 'day-summary.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(summary, null, 2));
  return file;
}

// ── One cycle + loop ─────────────────────────────────────────────────────────

export async function runExplainCycle(date = istDate()): Promise<{ explained: number; unexplained: number; summary: string }> {
  const incidents = readIncidents(date);
  const done = new Set(readExplanations(date).filter(e => !e.unexplained).map(e => e.key));
  const groups = groupIncidents(incidents);
  let explained = 0; let unexplained = 0;

  let tried = 0;
  for (const [key, g] of groups) {
    if (done.has(key) || tried >= MAX_PER_CYCLE) continue;
    tried++;
    const ex = await explainGroup(key, g.latest, g.count, date);
    appendExplanation(ex, date);
    if (ex.unexplained) unexplained++; else explained++;
    console.log(`[guardian] ${key.slice(0, 90)} -> ${ex.unexplained ? `unexplained (${ex.why})` : `${ex.class}/${ex.confidence}: ${ex.reason}`}`);
  }

  const latestByKey = new Map<string, Explanation>();
  for (const e of readExplanations(date)) latestByKey.set(e.key, e);
  updateHumanAlerts(latestByKey);
  const summary = buildDaySummary(date);
  return { explained, unexplained, summary };
}

const isMain = /explain\.(ts|js)$/.test(process.argv[1] ?? '');
if (isMain) {
  const once = process.argv.includes('--once');
  const summaryOnly = process.argv.includes('--summary-only');
  (async () => {
    if (summaryOnly) { console.log(`[guardian] day summary: ${buildDaySummary()}`); return; }
    do {
      try {
        const r = await runExplainCycle();
        console.log(`[guardian] cycle done: explained ${r.explained}, unexplained ${r.unexplained}, summary ${r.summary}`);
      } catch (e: any) {
        console.error(`[guardian] cycle failed: ${e?.message ?? e}`);
      }
      if (once) break;
      await new Promise(r => setTimeout(r, CYCLE_MS));
    } while (true);
  })();
}
