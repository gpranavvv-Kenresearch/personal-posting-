/**
 * leadQuality.ts — flags leads that look fake or are not a real person's mailbox, so a personal email
 * ("Hi <name>, ...") is never written for or sent to them.
 *
 * A heuristic: it FLAGS (returns a reason), a human decides. It is used when the daily batch is built
 * (planBatch.ts, so these leads never enter the top 100 or cost a ChatGPT run) and again right before
 * sending (scripts/newsletter-send-drafts.ts).
 */

const VOWEL = /[aeiouy]/i;

const ROLE_LOCALS = new Set([
  'info', 'admin', 'administrator', 'sales', 'support', 'contact', 'hello', 'office', 'mail', 'content', 'noreply', 'no-reply',
  'webmaster', 'marketing', 'enquiries', 'enquiry', 'team', 'hr', 'careers', 'jobs', 'billing', 'accounts', 'postmaster', 'abuse',
  'test', 'demo', 'example', 'service', 'services', 'help', 'press', 'media', 'newsletter', 'subscribe', 'unsubscribe',
]);

// Obvious placeholder words used instead of a real name.
const PLACEHOLDER_TOKENS = new Set([
  'test', 'tester', 'asdf', 'asdas', 'qwerty', 'abc', 'xyz', 'none', 'null', 'unknown', 'na', 'nil', 'nobody', 'user', 'demo',
  'sample', 'name', 'firstname', 'lastname', 'fname', 'lname', 'xxx', 'aaa', 'bbb', 'dummy', 'fake', 'lorem', 'ipsum',
]);

const DISPOSABLE = /(^|\.)(mailinator|guerrillamail|10minutemail|tempmail|temp-mail|yopmail|trashmail|throwawaymail|sharklasers|dispostable|getnada|maildrop)\./i;

// Typos of the big mail providers (these bounce). The correct domains are excluded below.
const TYPO_DOMAIN = /^(gmai|gmial|gamil|gmaill|gmal|gnail|gmail\.co|gmail\.con|hotmial|hotmal|hotmai|yaho|yahooo|yahoo\.con|outlok|outloook|iclod|icloud\.con)\.?(com|co|con)?$/;
const REAL_DOMAIN = /^(gmail\.com|yahoo\.com|hotmail\.com|outlook\.com|icloud\.com)$/;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Returns why the lead looks fake / not a person, or '' when it looks fine. */
export function suspectReason(name: string, email: string): string {
  const cleanName = (name ?? '').trim();
  if (!cleanName) return 'no name';
  if (/[0-9_@#$%^&*=+<>\\/|~]/.test(cleanName)) return 'name contains digits or symbols';

  const tokens = cleanName.split(/\s+/).map(t => t.replace(/[^a-z]/gi, '')).filter(Boolean);
  if (tokens.length === 0) return 'name has no letters';
  for (const t of tokens) if (PLACEHOLDER_TOKENS.has(t.toLowerCase())) return `placeholder-like name ("${t}")`;
  if (tokens.length >= 2 && tokens[0].toLowerCase() === tokens[1].toLowerCase()) return 'name repeats the same word';
  for (const t of tokens) {
    if (t.length >= 4 && !VOWEL.test(t)) return `"${t}" has no vowels`;
    if (/[bcdfghjklmnpqrstvwxz]{6,}/i.test(t)) return `"${t}" has a long run of consonants`;
    // gibberish like "Hagatatga" / "Gagabaga": long, 4+ vowels, all the same vowel
    const vowels = t.toLowerCase().match(/[aeiou]/g) ?? [];
    if (t.length >= 8 && vowels.length >= 4 && new Set(vowels).size === 1) return `"${t}" looks like gibberish`;
  }
  if (/(asd|sdf|qwe|wer|zxc|qaz|wsx|dfg|ghj|hjk|jkl|mnb)/i.test(cleanName)) return 'looks like keyboard mashing';
  if (tokens.every(t => t.length < 2)) return 'name too short';

  const mail = (email ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(mail)) return 'invalid email address';
  const [local, domain] = mail.split('@');
  if (ROLE_LOCALS.has(local)) return `"${local}@" is a shared/role mailbox, not a person`;
  if (DISPOSABLE.test(domain)) return `disposable email domain "${domain}"`;
  if (TYPO_DOMAIN.test(domain) && !REAL_DOMAIN.test(domain)) return `domain "${domain}" looks like a typo of a common mail provider`;
  const label = domain.split('.')[0];
  if (/[bcdfghjklmnpqrstvwxz]{6,}/i.test(label)) return `odd-looking domain "${label}"`;
  const letters = local.replace(/[^a-z]/g, '');
  const vowelCount = (letters.match(/[aeiouy]/g) ?? []).length;
  if (letters.length >= 10 && vowelCount / letters.length < 0.2) return 'random-looking email address';
  if (/[bcdfghjklmnpqrstvwxz]{7,}/i.test(local)) return 'random-looking email address';
  return '';
}
