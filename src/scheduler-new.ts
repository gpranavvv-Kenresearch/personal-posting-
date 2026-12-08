/**
 * scheduler-new.ts — Static Cron Scheduler (Asia/Kolkata)
 *
 * Rules:
 *   1. All posting batches fire between 10:30 and 17:50 IST.
 *   2. Every active platform reads from and writes to its own sheet tab;
 *      there are no shared Social Media / Blogs / New Logic slot columns.
 *   3. The saturated-blue tab group is deliberately excluded from cron.
 *   4. LinkedIn keeps protected windows; remaining jobs are interleaved so
 *      browser-heavy batches do not start at the same minute.
 *   5. The complete posting timeline is printed at daemon startup.
 *
 * Full timeline (IST) — see the printed schedule at daemon startup for the
 * complete, currently-accurate list; kept brief here to avoid drift.
 */

import cron from 'node-cron';
import { DailySlot, runSlotNow, startHeartbeat } from './batchLedger.js';
import {
  runXBatch, runFbBatch, runLiBatch,
  runBloggerBatch, runNotionBatch,
  runCodaBatch, runLinkedinPulseBatch,
  resetBatchCounters,
  runPearltreesBatch, runPdfhostBatch, runTumblrBatch,
  runMediumBatch, runVelogBatch, runGoogleSiteBatch,
  runFourSharedBatch, runMataroaBatch,
  runInstagramBatch,
  runMediaFireBatch, runArchiveOrgBatch,
} from './coordinator/masterCoordinator.js';

function nowIst(): string {
  return new Date().toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }) + ' IST';
}

function wrap(label: string, fn: () => Promise<void>) {
  return async () => {
    console.log(`\n[${nowIst()}] ▶ ${label}`);
    try {
      await fn();
    } catch (err: any) {
      console.error(`[${label}] Error: ${err.message}`);
    }
  };
}

// ── Daily posting slots (IST) ─────────────────────────────────────────────
// One table drives BOTH the node-cron triggers and the missed-slot catch-up
// sweeper (see batchLedger.ts). node-cron silently skips any slot it misses
// (event-loop block, sleep/hibernate, restart) — the sweeper re-runs those
// from this same list, and the ledger guarantees each label runs once/day.
// Grid: :00/:15/:30/:45 = FB/LI/X/New-Logic slots; :05/:35 = SBM/PDF;
// :10/:20 = Medium/Velog/Google Sites/4shared. LI slots are protected windows.
export const DAILY_SLOTS: DailySlot[] = [
  { time: '10:30', label: 'Medium 1/1',           run: () => runMediumBatch(1) },
  { time: '10:30', label: 'FB Batch 1',            run: () => runFbBatch(1) },
  { time: '10:35', label: 'Pearltrees 1/3',        run: () => runPearltreesBatch(1) },
  { time: '10:40', label: 'Velog 1/2',             run: () => runVelogBatch(1) },
  { time: '11:05', label: 'PdfHost 1/3',           run: () => runPdfhostBatch(1) },
  { time: '11:10', label: 'Google Sites 1/3',      run: () => runGoogleSiteBatch(1) },
  { time: '11:25', label: 'Instagram 1/2',         run: () => runInstagramBatch(1) },
  { time: '11:30', label: 'LI Batch 1',           run: () => runLiBatch(undefined, 1) },
  { time: '11:40', label: 'ArchiveOrg 1/2',        run: () => runArchiveOrgBatch(1) },
  { time: '11:45', label: 'Blogger 1/2',           run: () => runBloggerBatch(1) },
  { time: '11:50', label: 'Mataroa 1/2',           run: () => runMataroaBatch(1), parallelOk: true },
  { time: '12:00', label: 'FB Batch 2',            run: () => runFbBatch(2) },
  { time: '12:10', label: '4shared 1/2',           run: () => runFourSharedBatch(1) },
  { time: '12:15', label: 'X Batch 1',             run: () => runXBatch(1) },
  { time: '12:20', label: 'MediaFire 1/2',         run: () => runMediaFireBatch(1) },
  { time: '12:30', label: 'Notion 1/2',            run: () => runNotionBatch(1) },
  { time: '12:35', label: 'Tumblr 1/2',            run: () => runTumblrBatch(1) },
  { time: '13:00', label: 'Coda 1/1',             run: () => runCodaBatch(1) },
  { time: '13:05', label: 'Pearltrees 2/3',        run: () => runPearltreesBatch(2) },
  { time: '13:15', label: 'LinkedIn Pulse 1/1',    run: () => runLinkedinPulseBatch(1) },
  { time: '13:20', label: 'Google Sites 2/3',      run: () => runGoogleSiteBatch(2) },
  { time: '13:35', label: 'PdfHost 2/3',           run: () => runPdfhostBatch(2) },
  { time: '13:45', label: 'FB Batch 3',            run: () => runFbBatch(3) },
  { time: '14:00', label: 'LI Batch 2',            run: () => runLiBatch(undefined, 2) },
  { time: '14:20', label: 'Velog 2/2',             run: () => runVelogBatch(2) },
  { time: '14:45', label: 'X Batch 2',             run: () => runXBatch(2) },
  { time: '14:50', label: 'Mataroa 2/2',           run: () => runMataroaBatch(2), parallelOk: true },
  { time: '15:05', label: 'Tumblr 2/2',            run: () => runTumblrBatch(2) },
  { time: '15:10', label: 'ArchiveOrg 2/2',        run: () => runArchiveOrgBatch(2) },
  { time: '15:20', label: 'Instagram 2/2',         run: () => runInstagramBatch(2) },
  { time: '15:30', label: 'FB Batch 4',           run: () => runFbBatch(4) },
  { time: '15:35', label: 'Pearltrees 3/3',        run: () => runPearltreesBatch(3) },
  { time: '16:00', label: 'Blogger 2/2',           run: () => runBloggerBatch(2) },
  { time: '16:05', label: 'PdfHost 3/3',           run: () => runPdfhostBatch(3) },
  { time: '16:10', label: 'Google Sites 3/3',      run: () => runGoogleSiteBatch(3) },
  { time: '16:15', label: 'Notion 2/2',            run: () => runNotionBatch(2) },
  { time: '16:20', label: '4shared 2/2',           run: () => runFourSharedBatch(2) },
  { time: '16:25', label: 'MediaFire 2/2',         run: () => runMediaFireBatch(2) },
  { time: '16:45', label: 'LI Batch 3',            run: () => runLiBatch(undefined, 3) },
  { time: '17:00', label: 'FB Batch 5',            run: () => runFbBatch(5) },
  { time: '17:20', label: 'X Batch 3',             run: () => runXBatch(3) },
];

export async function startCoordinatorDaemon(): Promise<void> {
  const tz = 'Asia/Kolkata';


  // Start-on-demand sequence (2026-12-07): no per-slot cron and no catch-up.
  // `npm run dev` runs DAILY_SLOTS once, top to bottom, one batch at a time, and
  // nothing missed is ever picked up later. The `time` field is only a label now.
  // Runs in the background so the other crons below still get registered.
  void (async () => {
    console.log(`\n[${nowIst()}] ▶ Sequence start: ${DAILY_SLOTS.length} batches, one after another`);
    for (let i = 0; i < DAILY_SLOTS.length; i++) {
      const slot = DAILY_SLOTS[i];
      console.log(`\n[${nowIst()}] (${i + 1}/${DAILY_SLOTS.length}) ${slot.label}`);
      try {
        await runSlotNow(slot, { force: true, tag: 'SEQUENCE' });
      } catch (e: any) {
        console.error(`[${slot.label}] Error: ${e.message}`);
      }
    }
    console.log(`\n[${nowIst()}] ✅ Sequence complete (${DAILY_SLOTS.length} batches)`);
  })();

  // Liveness heartbeat (watched by supervisor.ts).
  startHeartbeat();

  // ── Daily reset at midnight IST ───────────────────────────────────────────
  cron.schedule('0 0 * * *', () => {
    console.log(`\n[${nowIst()}] Midnight — resetting daily batch counters`);
    resetBatchCounters();
  }, { timezone: tz });

  // ── Intelligence cycle: 19:30 IST, after the day's posting and the 18:30 ──
  // nightly feed, so it never competes with a posting slot for the browser or
  // the API quotas.
  //
  // This is ADDITIVE and inert by default: runIntelligenceCycle() returns
  // immediately unless FEATURE_INTELLIGENCE is set, without opening a database
  // or making a network call. It never throws, never posts, and never changes
  // the schedule — a failure inside it cannot affect posting.
  cron.schedule('30 19 * * *', wrap('Intelligence Cycle', async () => {
    const { runIntelligenceCycle, formatCycleResult } = await import('./intelligence/runCycle.js');
    console.log(formatCycleResult(await runIntelligenceCycle()));
  }), { timezone: tz });

  // ── Startup banner ──
  console.log(`Scheduler started — sequence mode: ${DAILY_SLOTS.length} batches run once, in this order, one at a time (no cron slots, no catch-up)`);
  console.log(`  ${DAILY_SLOTS.map((s, i) => `${i + 1}. ${s.label}`).join(' · ')}`);
}

export async function runCoordinatorOnce(): Promise<void> {
  console.log('Running all batches once...\n');
  await runXBatch();
  await runFbBatch();
  await runLiBatch();
  console.log('\nDone.');
}
