/**
 * signature.ts - fixed corporate sender signature appended to every newsletter email.
 * The draft's own closing lines are stripped and replaced with this block at
 * build time.
 */

export const NEWSLETTER_SIGNATURE = {
  name: 'Ken Research',
  title: '',
  website: 'www.kenresearch.com',
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Signature as HTML, styled to sit under a plain-text-style email. */
export function signatureHtml(): string {
  const s = NEWSLETTER_SIGNATURE;
  const link = 'color:#1d4ed8;text-decoration:none;';
  const primary = 'color:#111827;font-weight:700;';
  return [
    `<div style="margin-top:6px;font-size:13px;line-height:1.5;color:#374151;">`,
    `<div style="${primary}">${esc(s.name)}</div>`,
    `<div><a href="https://${esc(s.website)}" style="${link}">${esc(s.website)}</a></div>`,
    `</div>`,
  ].join('\n');
}

/** Full HTML sign-off used by every newsletter email builder. */
export function signOffHtml(): string {
  return `<p style="margin:0 0 4px 0;">Best Regards</p>\n${signatureHtml()}`;
}

/** Same signature as plain text (used in dry-run previews and logs). */
export function signatureText(): string {
  const s = NEWSLETTER_SIGNATURE;
  return [s.name, s.website].join('\n');
}

/** Full plain-text sign-off used in dry-run previews and logs. */
export function signOffText(): string {
  return `Best Regards\n${signatureText()}`;
}

/** Removes the draft's own closing ("Best," onward) so the fixed signature is the only sign-off. */
export function stripDraftSignOff(bodyMarkdown: string): string {
  const matches = [...bodyMarkdown.matchAll(/^[ \t]*Best(?:\s+Regards)?,?[ \t]*$/gim)];
  if (matches.length === 0) return bodyMarkdown.trim();
  const last = matches[matches.length - 1];
  return bodyMarkdown.slice(0, last.index).trim();
}