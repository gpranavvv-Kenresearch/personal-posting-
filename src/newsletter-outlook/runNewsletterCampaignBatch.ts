/**
 * runNewsletterCampaignBatch.ts — the lead-matched newsletter pipeline:
 *
 *   1. You add a row to the "Newsletter" sheet tab with ONE Report URL (Report URL 1),
 *      plus Sender Name / Sender Designation (and optionally Sample Report Link).
 *   2. generateStep(): ChatGPT runs the master prompt for that URL and the result is
 *      written back: Generated Subject, Generated Content (markdown draft with
 *      {{placeholders}}), Target Industries, Generated Analysis, Sample Report Link.
 *   3. You read the draft in the sheet and type "yes" in the Approved column.
 *   4. sendStep(): for each approved row, the leads in the "Sample Report Leads" tab
 *      whose Industry is one of the row's Target Industries get ONE personal email each
 *      ({{First_Name}} merged from the lead's Name). Leads with a blank or non-matching
 *      Industry are never emailed. Every send is logged to the "Newsletter Sends" tab
 *      immediately, so a crash or re-run can never email anyone twice.
 *
 * SAFETY: sendStep sends NOTHING unless NEWSLETTER_LIVE=1 is set in the environment —
 * without it, it is a dry run that prints who would be emailed and what the first
 * merged email looks like, and writes nothing to the sheet.
 *
 * Limits per run: NEWSLETTER_RECIPIENT_LIMIT (default 100), overridable per campaign
 * row with the "Recipient Limit" column. Re-running continues with the not-yet-logged
 * leads until the row's Status becomes "posted".
 */

import {
  getNewsletterCampaignRowsNeedingGeneration,
  saveNewsletterCampaignGeneratedContent,
  getNewsletterCampaignRowsReadyToSend,
  saveNewsletterCampaignSendResult,
  createNewsletterCampaignTabIfMissing,
  getSampleReportLeads,
  getNewsletterLoggedEmails,
  getAllNewsletterLoggedEmails,
  appendNewsletterSendLog,
} from '../sheets/sheets.js';
import type { NewsletterCampaignRow, SampleReportLead } from '../sheets/sheets.js';
import { generateNewsletterViaChatGpt, closeChatGptBrowser } from './chatgptGenerator.js';
import { buildExecutiveEmail, mergeTokens, findUnresolvedTokens, firstNameOf } from './contentAdapter.js';
import { sendPersonalEmail } from './sender.js';
import { NEWSLETTER_SIGNATURE, signOffText, stripDraftSignOff } from './signature.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const normIndustry = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

const DEFAULT_RECIPIENT_LIMIT = 100;
const SEND_GAP_MS = 2500; // Graph app-only sendMail is throttled (~30/min per mailbox)

// ── 1. Generate ──────────────────────────────────────────────────────────────

export interface GenerateStepSummary {
  attempted: number;
  generated: number;
  failed: number;
}

export async function generateStep(limit: number = 3): Promise<GenerateStepSummary> {
  await createNewsletterCampaignTabIfMissing();
  const rows = await getNewsletterCampaignRowsNeedingGeneration(limit);
  const summary: GenerateStepSummary = { attempted: 0, generated: 0, failed: 0 };
  if (rows.length === 0) {
    console.log('   [newsletter:campaign] Generate step: nothing to generate.');
    return summary;
  }

  const leads = await getSampleReportLeads();
  const allowedIndustries = Array.from(new Set(leads.map(l => l.industry).filter(Boolean)));
  const allowedByNorm = new Map(allowedIndustries.map(i => [normIndustry(i), i]));

  try {
    for (const row of rows) {
      summary.attempted++;
      try {
        if (row.reportUrls.length > 1) {
          console.warn(`   [newsletter:campaign] row ${row.rowIndex}: only "Report URL 1" is used now (one report per email) — ignoring the other ${row.reportUrls.length - 1} URL(s).`);
        }
        // Industry-grouped row: the email is written for that one industry and targets only it.
        const rowIndustry = row.industry && allowedByNorm.get(normIndustry(row.industry));
        const parsed = await generateNewsletterViaChatGpt({ reportUrl: row.reportUrls[0], allowedIndustries: rowIndustry ? [rowIndustry] : allowedIndustries });

        // Keep only industries that really exist in the leads tab (exact match after normalising).
        const targets = rowIndustry
          ? [rowIndustry]
          : parsed.targetIndustries
            .map(t => allowedByNorm.get(normIndustry(t)))
            .filter((t): t is string => !!t);
        if (targets.length === 0) {
          throw new Error(`ChatGPT returned no valid TARGET INDUSTRIES (got: ${JSON.stringify(parsed.targetIndustries)})`);
        }

        await saveNewsletterCampaignGeneratedContent(row.rowIndex, {
          subject: parsed.subject,
          content: parsed.bodyMarkdown,
          targetIndustries: Array.from(new Set(targets)),
          analysis: parsed.analysis,
          sampleReportLink: row.sampleReportLink ? undefined : parsed.verifiedSampleLink,
        });
        console.log(`   [newsletter:campaign] row ${row.rowIndex}: draft saved — subject "${parsed.subject}" | targets: ${targets.join(' | ')}`);
        summary.generated++;
      } catch (err: any) {
        console.error(`   [newsletter:campaign] ❌ row ${row.rowIndex} generation failed: ${err.message}`);
        summary.failed++;
      }
    }
  } finally {
    // Close the ChatGPT browser once per batch, not per row.
    await closeChatGptBrowser().catch(() => {});
  }

  console.log(`   [newsletter:campaign] Generate step: ${summary.generated} generated, ${summary.failed} failed, out of ${rows.length} rows checked.`);
  return summary;
}

// ── 2. Send ──────────────────────────────────────────────────────────────────

export interface SendStepOptions {
  /** Max campaign rows processed in one run. */
  rowLimit?: number;
  /** Max recipients emailed per campaign row in one run (default 100, or NEWSLETTER_RECIPIENT_LIMIT). */
  recipientLimit?: number;
}

export interface SendStepSummary {
  live: boolean;
  rowsProcessed: number;
  rowsBlocked: number;
  sent: number;
  failed: number;
}

function mergeVarsFor(row: NewsletterCampaignRow, lead: Pick<SampleReportLead, 'name' | 'industry'>): Record<string, string> {
  return {
    First_Name: firstNameOf(lead.name),
    // The sender is fixed (signature.ts); the Sender Name / Sender Designation sheet columns are no longer used.
    Senior_Name: NEWSLETTER_SIGNATURE.name,
    Sender_Designation: NEWSLETTER_SIGNATURE.title,
    SAMPLE_REPORT_LINK: row.sampleReportLink,
    // No company data exists yet — the lead's Industry stands in for it (temporary, by the user's decision).
    Company_Name: lead.industry,
    Industry: lead.industry,
  };
}

/**
 * Decides who may receive this row's email. Pure (no I/O) so it can be tested.
 *  - Legacy row (no "Planned Lead Rows"): every lead whose Industry is in "Target Industries".
 *  - Industry-grouped row (has "Planned Lead Rows"): ONLY those planned leads, and only while their Industry
 *    still equals the row's "Industry" — an automotive email can never reach a non-automotive lead.
 * Always requires a valid email and a non-blank Industry. `pending` excludes anyone already logged.
 */
export function selectRecipients(
  row: Pick<NewsletterCampaignRow, 'targetIndustries' | 'industry' | 'plannedLeadRows'>,
  leads: SampleReportLead[],
  loggedForRow: Set<string>,
  loggedAnyRow: Set<string>,
): { matching: SampleReportLead[]; pending: SampleReportLead[] } {
  const planned = row.plannedLeadRows.length > 0 ? new Set(row.plannedLeadRows) : null;
  const allowed = new Set((planned && row.industry ? [row.industry] : row.targetIndustries).map(normIndustry));
  const seen = new Set<string>();
  const matching = leads.filter(l => {
    const email = l.email.trim().toLowerCase();
    if (!EMAIL_RE.test(email) || !l.industry || !allowed.has(normIndustry(l.industry))) return false;
    if (planned && !planned.has(l.rowIndex)) return false;
    if (seen.has(email)) return false; // same address listed twice in the leads tab
    seen.add(email);
    return true;
  });
  const pending = matching.filter(l => {
    const email = l.email.trim().toLowerCase();
    return !loggedForRow.has(email) && !(planned && loggedAnyRow.has(email)); // any-row log only applies to planned rows
  });
  return { matching, pending };
}

/** Everything that must be true before any email for this row may go out. Empty array = OK. */
function blockersFor(row: NewsletterCampaignRow): string[] {
  const problems: string[] = [];
  if (row.targetIndustries.length === 0) problems.push('"Target Industries" is empty');
  if (!row.generatedSubject) problems.push('"Generated Subject" is empty');
  const probe = mergeVarsFor(row, { name: 'Test User', industry: row.targetIndustries[0] ?? 'Industry' });
  const left = findUnresolvedTokens(`${mergeTokens(row.generatedSubject, probe)}\n${mergeTokens(row.generatedContent, probe)}`);
  if (left.length > 0) problems.push(`unresolved placeholder(s) after merge: ${left.join(', ')} (fill the matching column, e.g. "Sample Report Link")`);
  return problems;
}

export async function sendStep(opts: SendStepOptions = {}): Promise<SendStepSummary> {
  await createNewsletterCampaignTabIfMissing();
  const live = process.env.NEWSLETTER_LIVE === '1';
  const summary: SendStepSummary = { live, rowsProcessed: 0, rowsBlocked: 0, sent: 0, failed: 0 };
  console.log(`   [newsletter:campaign] Send step — ${live ? '🔴 LIVE (emails WILL be sent)' : '🟢 DRY RUN (nothing is sent or written; set NEWSLETTER_LIVE=1 to send)'}`);

  const rows = await getNewsletterCampaignRowsReadyToSend(opts.rowLimit ?? 5);
  if (rows.length === 0) {
    console.log('   [newsletter:campaign] No approved, generated rows waiting (Approved = yes, Status blank/partial).');
    return summary;
  }
  const leads = await getSampleReportLeads();
  const optOut = process.env.NEWSLETTER_OPT_OUT_LINE ?? '';

  for (const row of rows) {
    const problems = blockersFor(row);
    if (problems.length > 0) {
      summary.rowsBlocked++;
      console.error(`   [newsletter:campaign] ⛔ row ${row.rowIndex} blocked: ${problems.join('; ')}`);
      if (live) await saveNewsletterCampaignSendResult(row.rowIndex, { status: 'failed', error: `Blocked: ${problems.join('; ')}`, recipientsSent: row.sentCount });
      continue;
    }

    const logged = await getNewsletterLoggedEmails(row.rowIndex);
    // Industry-grouped rows (planned leads) also skip anyone contacted under ANY other campaign row.
    const loggedAnyRow = row.plannedLeadRows.length > 0 ? await getAllNewsletterLoggedEmails() : new Set<string>();
    const { matching, pending } = selectRecipients(row, leads, logged, loggedAnyRow);
    const limit = row.recipientLimit > 0
      ? row.recipientLimit
      : (opts.recipientLimit ?? (parseInt(process.env.NEWSLETTER_RECIPIENT_LIMIT ?? '', 10) || DEFAULT_RECIPIENT_LIMIT));
    const batch = pending.slice(0, limit);

    console.log(`   [newsletter:campaign] row ${row.rowIndex}: targets [${row.targetIndustries.join(' | ')}] — ${matching.length} matching leads, ${logged.size} already logged, ${pending.length} pending, this run: ${batch.length} (limit ${limit}).`);
    summary.rowsProcessed++;
    if (batch.length === 0) {
      if (live) await saveNewsletterCampaignSendResult(row.rowIndex, { status: 'posted', batch: `Batch ${new Date().toISOString().split('T')[0]}`, recipientsSent: row.sentCount });
      continue;
    }

    if (!live) {
      const first = batch[0];
      const vars = mergeVarsFor(row, first);
      console.log(`\n   ── DRY RUN preview for the first recipient (${first.name} <${first.email}>, ${first.industry}) ──`);
      console.log(`   Subject: ${mergeTokens(row.generatedSubject, vars)}\n`);
      const previewText = `${stripDraftSignOff(mergeTokens(row.generatedContent, vars))}\n\n${signOffText()}`;
      console.log(previewText.split('\n').map(l => `   ${l}`).join('\n'));
      console.log('   ── end preview ──\n');
      continue;
    }

    let sentThisRun = 0;
    for (const lead of batch) {
      const vars = mergeVarsFor(row, lead);
      const subject = mergeTokens(row.generatedSubject, vars);
      const body = mergeTokens(row.generatedContent, vars);
      try {
        if (findUnresolvedTokens(`${subject}\n${body}`).length > 0) throw new Error('unresolved placeholder after merge');
        await sendPersonalEmail(buildExecutiveEmail(subject, body, optOut), { email: lead.email, name: lead.name });
        await appendNewsletterSendLog(row.rowIndex, lead, { status: 'sent' });
        sentThisRun++;
        summary.sent++;
      } catch (err: any) {
        console.error(`   [newsletter:campaign] ❌ ${lead.email}: ${err.message}`);
        await appendNewsletterSendLog(row.rowIndex, lead, { status: 'failed', error: err.message }).catch(() => {});
        summary.failed++;
        if (/\b429\b|throttl|ApplicationThrottled|MailboxConcurrency/i.test(err.message)) {
          console.error('   [newsletter:campaign] Outlook is throttling — stopping this run; re-run later to continue.');
          break;
        }
      }
      await sleep(SEND_GAP_MS);
    }

    const loggedAfter = await getNewsletterLoggedEmails(row.rowIndex);
    const remaining = matching.filter(l => !loggedAfter.has(l.email.toLowerCase())).length;
    await saveNewsletterCampaignSendResult(row.rowIndex, {
      status: remaining === 0 ? 'posted' : 'partial',
      batch: `Batch ${new Date().toISOString().split('T')[0]}`,
      recipientsSent: row.sentCount + sentThisRun,
    });
    console.log(`   [newsletter:campaign] row ${row.rowIndex}: ${sentThisRun} sent this run, ${remaining} matching leads still pending.`);
  }

  console.log(`   [newsletter:campaign] Send step done (${live ? 'LIVE' : 'dry run'}): ${summary.sent} sent, ${summary.failed} failed, ${summary.rowsBlocked} row(s) blocked.`);
  return summary;
}

/**
 * Cron entry point: sends to up to `dailyLimit` leads in total (default 100 per run, one run per day),
 * spread across approved rows. Uses sendStep one row at a time with the remaining budget so the total
 * can never exceed the daily cap. Same safety gates as sendStep: only rows with Approved = yes, and
 * nothing is sent unless NEWSLETTER_LIVE=1 (otherwise a dry run).
 */
export async function runNewsletterDailySend(dailyLimit: number = DEFAULT_RECIPIENT_LIMIT): Promise<void> {
  let remaining = dailyLimit;
  for (let i = 0; i < 20 && remaining > 0; i++) {
    const s = await sendStep({ rowLimit: 1, recipientLimit: remaining });
    remaining -= s.sent;
    if (s.sent === 0) break; // dry run, nothing approved, row blocked, or Outlook throttling
  }
  console.log(`   [newsletter:campaign] Daily send finished: ${dailyLimit - remaining}/${dailyLimit} emails.`);
}

export async function runNewsletterCampaignBatch(): Promise<{ generate: GenerateStepSummary; send: SendStepSummary }> {
  const generate = await generateStep();
  const send = await sendStep();
  return { generate, send };
}
