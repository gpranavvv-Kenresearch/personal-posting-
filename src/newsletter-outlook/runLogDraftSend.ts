/**
 * Cron entry for the daily newsletter (the "Newsletter Log" tab flow): SEND ONLY.
 * Generation is run by hand (`npm run newsletter:all`); this slot just sends what is already generated, via
 * scripts/newsletter-send-drafts.ts in a child process (max `dailyLimit`).
 *
 *  - NEWSLETTER_LIVE=1 not set          -> dry run (nothing sent)
 *  - every Status=generated row is sent, no manual Approved=yes needed
 *  - no date logic: takes the first `dailyLimit` rows of the tab (sheet order) with Status=generated; after sending the row
 *    becomes Status=sent + "Sent At" (date/time), so it is never picked again. Nothing generated -> skips quietly.
 * Never throws into the scheduler, so posting slots carry on.
 */
import { spawn } from 'child_process';

function runScript(label: string, script: string, extra: string[] = []): Promise<void> {
  return new Promise<void>(resolve => {
    const child = spawn(process.execPath, ['--import=tsx', script, ...extra], { cwd: process.cwd(), stdio: 'inherit', env: process.env });
    child.on('error', e => { console.error(`   [newsletter:${label}] could not start: ${e.message}`); resolve(); });
    child.on('exit', code => { if (code) console.error(`   [newsletter:${label}] exited with code ${code}`); resolve(); });
  });
}

export async function runNewsletterLogSend(dailyLimit: number = 100): Promise<void> {
  const live = process.env.NEWSLETTER_LIVE === '1';
  // Generated = ready: no Approved=yes needed. The only switch is NEWSLETTER_LIVE=1 (real sending on/off).
  const args = ['--date=pending', '--no-approval'];
  if (live) args.push('--live', `--limit=${dailyLimit}`, '--yes');
  console.log(`   [newsletter:send] ${live ? 'LIVE' : 'DRY RUN (set NEWSLETTER_LIVE=1 in .env to really send)'}, up to ${dailyLimit}`);
  await runScript('send', 'scripts/newsletter-send-drafts.ts', args);
}
