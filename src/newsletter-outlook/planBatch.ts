/**
 * planBatch.ts — step 1 of the industry-grouped newsletter flow. READ-ONLY: sends nothing, writes nothing.
 *
 *   1. Take the first N (default 100) leads, in sheet order, that have a valid email, a non-blank
 *      Industry and are not yet Contacted (column E of the leads tab is not "yes", and not already in the log tab).
 *   2. Group them by Industry (labels compared case/space-insensitively, original label kept).
 *   3. Return the groups so one email can be written per industry and sent ONLY to that industry's leads.
 *
 * Which report URL each industry's email talks about is decided afterwards (see the plan printout).
 */

import { getSampleReportLeads, getAllNewsletterLoggedEmails } from '../sheets/sheets.js';
import type { SampleReportLead } from '../sheets/sheets.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const normIndustry = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

export const DEFAULT_PLAN_SIZE = 100;

export interface IndustryGroup {
  industry: string;          // label exactly as written in the leads sheet
  leads: SampleReportLead[]; // in sheet order
}

export interface BatchPlan {
  size: number;                    // leads actually selected (<= requested)
  scannedUntilRow: number;         // last sheet row looked at
  skipped: { badEmail: number; blankIndustry: number; alreadyContacted: number; duplicateEmail: number };
  groups: IndustryGroup[];         // largest group first
}

/** Pure selection + grouping (no I/O) so it can be unit-tested. */
export function buildPlan(leads: SampleReportLead[], logged: Set<string>, size: number = DEFAULT_PLAN_SIZE): BatchPlan {
  const skipped = { badEmail: 0, blankIndustry: 0, alreadyContacted: 0, duplicateEmail: 0 };
  const seen = new Set<string>();
  const byIndustry = new Map<string, IndustryGroup>();
  let picked = 0;
  let scannedUntilRow = 0;

  for (const lead of leads) {
    if (picked >= size) break;
    scannedUntilRow = lead.rowIndex;
    const email = lead.email.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) { skipped.badEmail++; continue; }
    if (!lead.industry.trim()) { skipped.blankIndustry++; continue; }
    if (lead.contacted || logged.has(email)) { skipped.alreadyContacted++; continue; }
    if (seen.has(email)) { skipped.duplicateEmail++; continue; }
    seen.add(email);
    const key = normIndustry(lead.industry);
    const g = byIndustry.get(key) ?? { industry: lead.industry.trim(), leads: [] };
    g.leads.push(lead);
    byIndustry.set(key, g);
    picked++;
  }

  const groups = [...byIndustry.values()].sort((a, b) => b.leads.length - a.leads.length);
  return { size: picked, scannedUntilRow, skipped, groups };
}

export async function planTopLeads(size: number = DEFAULT_PLAN_SIZE): Promise<BatchPlan> {
  const [leads, logged] = await Promise.all([getSampleReportLeads(), getAllNewsletterLoggedEmails()]);
  return buildPlan(leads, logged, size);
}

/** Prints the plan. Emails are masked, so the printout is safe to paste anywhere. */
export function printPlan(plan: BatchPlan): void {
  const mask = (e: string) => e.replace(/^(.).*(@.*)$/, '$1***$2');
  console.log(`   [newsletter:plan] ${plan.size} leads selected (scanned the sheet up to row ${plan.scannedUntilRow}).`);
  console.log(`   [newsletter:plan] skipped: ${plan.skipped.badEmail} bad email, ${plan.skipped.blankIndustry} blank industry, ${plan.skipped.alreadyContacted} already contacted, ${plan.skipped.duplicateEmail} duplicate email.`);
  console.log(`   [newsletter:plan] ${plan.groups.length} industry group(s) -> ${plan.groups.length} email(s) to write:`);
  for (const g of plan.groups) {
    const sample = g.leads.slice(0, 2).map(l => `${l.name || '(no name)'} <${mask(l.email)}>`).join(', ');
    console.log(`     ${String(g.leads.length).padStart(3)} x ${g.industry}   e.g. ${sample}`);
  }
}
