/**
 * scheduler-new.ts — Static Cron Scheduler (Asia/Kolkata)
 *
 * Rules:
 *   1. ALL batches fire between 10:30 and 18:00 IST (7.5-hour window).
 *   2. LinkedIn (LI) gets protected windows.
 *   3. All New Logic platforms are permanently assigned to exactly one of 3
 *      shared slot columns ("Blog Platform N"/"Blog URL N") and each runs on
 *      its OWN independent cron trigger — no group orchestration for these:
 *        Slot 1: Linkmate, Blogger, Coda, Medium, Velog, Mataroa
 *        Slot 2: Calisthenics, Notion, LinkedIn Pulse, Google Sites, PdfHost, Tistory
 *        Slot 3: HackMD, WordPress, Dev.to, 4shared, Telegraph, MediaFire, ArchiveOrg
 *      Whenever a platform's cron fires it independently scans New Logic for
 *      the next row where its own slot is still empty, posts, and writes
 *      there — skipping rows a sibling in the same slot already filled.
 *      Daily run counts: Linkmate/Calisthenics = 3/day each, HackMD/Blogger/
 *      Notion/Dev.to/WordPress/Velog/Google Sites(→3)/4shared = 2/day
 *      each (Google Sites is 3/day), Coda/LinkedIn Pulse/Medium = 1/day each.
 *      Scribd removed from cron (2026-08-27) — headless posting kept hitting
 *      an unsolvable recaptcha and its manual-login fallback blocked the
 *      whole daemon; agent/browser code left in place, just not scheduled.
 *      Group4/Group4b still run (still claim rows + assign "New Name" via
 *      the 25-name roster) but no longer post to Medium/Google Sites
 *      themselves — see the empty GROUP_DEFS platforms lists in
 *      masterCoordinator.ts. Naver and Paragraph are excluded from cron.
 *   4. FB×5, LI×3, X×2 remain independent, unchanged.
 *   5. SBM/PPT-PDF platforms (Pearltrees, PdfHost, Instapaper, Raindrop ×3/day
 *      each; Tumblr ×2/day) run at :05/:35 minute offsets, and the new slot
 *      platforms above run at :10/:20/:25/:40/:50 offsets — both interleaved
 *      with the :00/:15/:30/:45 grid below so nothing collides.
 *   6. Telegraph (×3/day, 11:20, 13:50 & 15:50) shares the Social Media tab's slot 2
 *      columns with Facebook/Tumblr/Pearltrees (see runTelegraphBatch in
 *      masterCoordinator.ts) — no login/accounts, browser-only, added
 *      2026-09-08.
 *
 * Full timeline (IST) — see the printed schedule at daemon startup for the
 * complete, currently-accurate list; kept brief here to avoid drift.
 */

import cron from 'node-cron';
import { DailySlot, cronExprFor, runSlotOnce, waitForOtherSlots, slotConcurrencyDescription, startCatchUpSweeper, startHeartbeat, seedIfOldDaemonRanToday } from './batchLedger.js';
import {
  runXBatch, runFbBatch, runLiBatch,
  runGroupBatch, GROUP_DEFS,
  runLinkmateBatch, runCalisthenicsNBatch, runHackmdBatch,
  runBloggerBatch, runNotionBatch, runDevtoBatch,
  runCodaBatch, runLinkedinPulseBatch, runWordpressBatch,
  runWeeklySerpRecheck, runSundayExamination, resetBatchCounters,
  runDailyPostingSummary,
  runPearltreesBatch, runPdfhostBatch, runInstapaperBatch,
  runRaindropBatch, runTumblrBatch, runTelegraphBatch,
  runMediumBatch, runVelogBatch, runGoogleSiteBatch,
  runFourSharedBatch, runReportDiscoveryBatch, runMataroaBatch,
  runNoteBatch, runVcruBatch, runInstagramBatch,
  runMediaFireBatch, runArchiveOrgBatch, runTistoryBatch,
} from './coordinator/masterCoordinator.js';
import { runNightlyRssFeed } from './coordinator/rssFeeder.js';
import { runNewsletterLogSend } from './newsletter-outlook/runLogDraftSend.js';

function runGroup(name: string) {
  const def = GROUP_DEFS[name];
  return () => runGroupBatch(name, def.platforms, def.accountCount, def.batchNum);
}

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
  // FIRST of the day: the newsletter's daily target (100 emails to Approved campaign rows) goes out before any posting batch. Outlook/Graph API, no browser. Sends only if NEWSLETTER_LIVE=1. Earliest time so the catch-up sweeper also runs it first after a late start.
  { time: '10:30', label: 'Medium 1/1',           run: () => runMediumBatch(1) },
  { time: '10:30', label: 'FB Batch 1',            run: () => runFbBatch(1) },
  { time: '10:35', label: 'Pearltrees 1/3',        run: () => runPearltreesBatch(1) },
  { time: '10:40', label: 'Velog 1/2',             run: () => runVelogBatch(1) },
  { time: '10:45', label: 'Linkmate 1/2',          run: () => runLinkmateBatch(1) },
  { time: '10:50', label: 'Note 1/2',              run: () => runNoteBatch(1) },
  // { time: '10:55', label: 'Vcru 1/1',              run: () => runVcruBatch(1) }, // TODO: enable once real vc.ru login/post selectors are in and login_vcru/post_vcru have been manually verified
  { time: '10:55', label: 'Newsletter 1/1',        run: () => runNewsletterLogSend(100), parallelOk: true }, // nothing runs before 10:30; SEND only (generation is run by hand: npm run newsletter:all), skipped quietly if nothing is generated
  { time: '11:00', label: 'Calisthenics 1/2',     run: () => runCalisthenicsNBatch(1) },
  { time: '11:05', label: 'PdfHost 1/3',           run: () => runPdfhostBatch(1) },
  { time: '11:10', label: 'Google Sites 1/3',      run: () => runGoogleSiteBatch(1) },
  { time: '11:15', label: 'HackMD 1/2',            run: () => runHackmdBatch(1), parallelOk: true }, // posts via the HackMD API (postToHackMDApi), no browser
  { time: '11:20', label: 'Telegraph 1/3',         run: () => runTelegraphBatch(1) },
  { time: '11:25', label: 'Instagram 1/2',         run: () => runInstagramBatch(1) },
  { time: '11:30', label: 'LI Batch 1',           run: () => runLiBatch(undefined, 1) },
  { time: '11:35', label: 'Instapaper 1/3',        run: () => runInstapaperBatch(1) },
  { time: '11:40', label: 'ArchiveOrg 1/2',        run: () => runArchiveOrgBatch(1) },
  { time: '11:45', label: 'Blogger 1/2',           run: () => runBloggerBatch(1) },
  { time: '11:50', label: 'Mataroa 1/2',           run: () => runMataroaBatch(1), parallelOk: true }, // Mataroa API (postToMataroaApi), no browser
  { time: '11:55', label: 'Tistory 1/2',          run: () => runTistoryBatch(1) },
  { time: '12:00', label: 'FB Batch 2',            run: () => runFbBatch(2) },
  { time: '12:05', label: 'Raindrop 1/3',          run: () => runRaindropBatch(1) },
  { time: '12:10', label: '4shared 1/2',           run: () => runFourSharedBatch(1) },
  { time: '12:15', label: 'X Batch 1',             run: () => runXBatch(1) },
  { time: '12:20', label: 'MediaFire 1/2',         run: () => runMediaFireBatch(1) },
  { time: '12:30', label: 'Notion 1/2',            run: () => runNotionBatch(1) },
  { time: '12:35', label: 'Tumblr 1/2',            run: () => runTumblrBatch(1) },
  // { time: '12:45', label: 'Dev.to 1/2',            run: () => runDevtoBatch(1) }, // removed from cron 2026-10-26 at the user's request; uncomment to re-enable
  { time: '13:00', label: 'Coda 1/1',             run: () => runCodaBatch(1) },
  { time: '13:05', label: 'Pearltrees 2/3',        run: () => runPearltreesBatch(2) },
  { time: '13:15', label: 'LinkedIn Pulse 1/1',    run: () => runLinkedinPulseBatch(1) },
  { time: '13:20', label: 'Google Sites 2/3',      run: () => runGoogleSiteBatch(2) },
  { time: '13:30', label: 'WordPress 1/1',         run: () => runWordpressBatch(1) }, // re-enabled 2026-10-26 at the user's request (was paused 2026-10-23)
  { time: '13:35', label: 'PdfHost 2/3',           run: () => runPdfhostBatch(2) },
  { time: '13:45', label: 'FB Batch 3',            run: () => runFbBatch(3) },
  { time: '13:50', label: 'Telegraph 2/3',         run: () => runTelegraphBatch(2) },
  { time: '14:00', label: 'LI Batch 2',            run: () => runLiBatch(undefined, 2) },
  { time: '14:05', label: 'Instapaper 2/3',        run: () => runInstapaperBatch(2) },
  { time: '14:15', label: 'Linkmate 2/2',          run: () => runLinkmateBatch(2) },
  { time: '14:20', label: 'Velog 2/2',             run: () => runVelogBatch(2) },
  { time: '14:30', label: 'Calisthenics 2/2',      run: () => runCalisthenicsNBatch(2) },
  { time: '14:35', label: 'Raindrop 2/3',          run: () => runRaindropBatch(2) },
  { time: '14:45', label: 'X Batch 2',             run: () => runXBatch(2) },
  { time: '14:50', label: 'Mataroa 2/2',           run: () => runMataroaBatch(2), parallelOk: true },
  { time: '15:00', label: 'HackMD 2/2',            run: () => runHackmdBatch(2), parallelOk: true },
  { time: '15:05', label: 'Tumblr 2/2',            run: () => runTumblrBatch(2) },
  { time: '15:10', label: 'ArchiveOrg 2/2',        run: () => runArchiveOrgBatch(2) },
  { time: '15:15', label: 'Group4',                run: runGroup('Group4'), parallelOk: true }, // GROUP_DEFS platforms are empty: only claims sheet rows
  { time: '15:20', label: 'Instagram 2/2',         run: () => runInstagramBatch(2) },
  { time: '15:25', label: 'Tistory 2/2',          run: () => runTistoryBatch(2) },
  { time: '15:30', label: 'FB Batch 4',           run: () => runFbBatch(4) },
  { time: '15:35', label: 'Pearltrees 3/3',        run: () => runPearltreesBatch(3) },
  { time: '15:45', label: 'Group4b',               run: runGroup('Group4b'), parallelOk: true },
  { time: '15:50', label: 'Telegraph 3/3',         run: () => runTelegraphBatch(3) },
  { time: '16:00', label: 'Blogger 2/2',           run: () => runBloggerBatch(2) },
  { time: '16:05', label: 'PdfHost 3/3',           run: () => runPdfhostBatch(3) },
  { time: '16:10', label: 'Google Sites 3/3',      run: () => runGoogleSiteBatch(3) },
  { time: '16:15', label: 'Notion 2/2',            run: () => runNotionBatch(2) },
  { time: '16:20', label: '4shared 2/2',           run: () => runFourSharedBatch(2) },
  { time: '16:25', label: 'MediaFire 2/2',         run: () => runMediaFireBatch(2) },
  // { time: '16:30', label: 'Dev.to 2/2',            run: () => runDevtoBatch(2) }, // removed from cron 2026-10-26 at the user's request; uncomment to re-enable
  { time: '16:35', label: 'Instapaper 3/3',        run: () => runInstapaperBatch(3) },
  { time: '16:45', label: 'LI Batch 3',            run: () => runLiBatch(undefined, 3) },
  { time: '17:00', label: 'FB Batch 5',            run: () => runFbBatch(5) },
  { time: '17:05', label: 'Raindrop 3/3',          run: () => runRaindropBatch(3) },
  { time: '17:15', label: 'WordPress 2/2',         run: () => runWordpressBatch(2) }, // re-enabled 2026-10-26 at the user's request (was paused 2026-10-23)
  { time: '17:20', label: 'X Batch 3',             run: () => runXBatch(3) },
  { time: '17:30', label: 'Calisthenics 3/3',      run: () => runCalisthenicsNBatch(3) },
  { time: '17:45', label: 'Linkmate 3/3',          run: () => runLinkmateBatch(3) },
  { time: '17:50', label: 'Note 2/2',              run: () => runNoteBatch(2) },
  { time: '18:20', label: 'Daily Posting Summary', run: async () => { await waitForOtherSlots(DAILY_SLOTS, 'Daily Posting Summary'); await runDailyPostingSummary(); }, noWatchdog: true },
];

export async function startCoordinatorDaemon(): Promise<void> {
  const tz = 'Asia/Kolkata';


  for (const slot of DAILY_SLOTS) {
    cron.schedule(cronExprFor(slot.time), () => { runSlotOnce(slot).catch((e: any) => console.error(`[${slot.label}] Error: ${e.message}`)); }, { timezone: tz });
  }

  // Liveness heartbeat (watched by supervisor.ts) + catch-up sweeper for slots
  // missed while the process was blocked, asleep, or not running.
  startHeartbeat();
  seedIfOldDaemonRanToday(DAILY_SLOTS);
  startCatchUpSweeper(DAILY_SLOTS);

  // ── Daily reset at midnight IST ───────────────────────────────────────────
  cron.schedule('0 0 * * *', () => {
    console.log(`\n[${nowIst()}] Midnight — resetting daily batch counters`);
    resetBatchCounters();
  }, { timezone: tz });

  // ── Report discovery (RSS feed poll) ──────────────────────────────────────
  // Not a once-per-day slot: this is idempotent (dedup via the shared
  // seen-store + since=<lastPoll>) and should keep detecting newly published
  // content all day, so it runs on its own interval outside the ledger —
  // every 30 min, 10:00-18:59 IST, ahead of the 10:20 first posting batch.
  cron.schedule('*/30 10-18 * * *', wrap('Report Discovery (RSS)', runReportDiscoveryBatch), { timezone: tz });

  // ── Nightly RSS/Distributed-URL feed + blog generation: 18:30 IST ─────────
  // After the day's last posting batch (18:00 slot). Feeds New Logic (100/day
  // quota) + Social Media (200/day quota) from unfed RSS Extraction rows,
  // falling back to the Distributed URL pool (R.P->R.A->R.S->R.V) if short,
  // then generates blog content for whatever just landed in New Logic.
  cron.schedule('30 18 * * *', wrap('Nightly RSS Feed', runNightlyRssFeed), { timezone: tz });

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

  // ── Weekly SERP recheck: Saturday 10 PM IST ───────────────────────────────
  cron.schedule('0 22 * * 6', wrap('Weekly SERP Recheck', runWeeklySerpRecheck), { timezone: tz });

  // ── Sunday Examination: Move failed posts to end of sheet ─────────────────
  cron.schedule('0 10 * * 0', wrap('Sunday Failed Posts Examination', runSundayExamination), { timezone: tz });

  // ── Startup banner (kept short — full slot list lives in DAILY_SLOTS / `npm run ledger`) ──
  const istHm = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });
  const next = DAILY_SLOTS.find(s => s.time > istHm);
  const first = DAILY_SLOTS[0], last = DAILY_SLOTS[DAILY_SLOTS.length - 1];
  console.log(`Scheduler started — ${DAILY_SLOTS.length} slots/day, ${first.time}–${last.time} IST`);
  console.log(`  ${slotConcurrencyDescription()}`);
  // One line per hour: "10h │ 10:20 Medium 1/1 · 10:30 FB Batch 1 · ..."
  const byHour = new Map<string, string[]>();
  for (const sl of DAILY_SLOTS) {
    const h = sl.time.slice(0, 2);
    if (!byHour.has(h)) byHour.set(h, []);
    byHour.get(h)!.push(`${sl.time} ${sl.label}`);
  }
  for (const [h, items] of byHour) console.log(`  ${h}h │ ${items.join(' · ')}`);
  console.log(`Now ${istHm} IST — next: ${next ? `${next.time} ${next.label}` : `tomorrow ${first.time} ${first.label}`}`);
}

export async function runCoordinatorOnce(): Promise<void> {
  console.log('Running all batches once...\n');
  await runXBatch();
  await runFbBatch();
  await runLiBatch();
  console.log('\nDone.');
}
