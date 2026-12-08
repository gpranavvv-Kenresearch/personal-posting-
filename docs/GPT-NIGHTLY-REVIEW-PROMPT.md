# Nightly GPT review prompt (v3: Guardian summary, two modes)

How to use
- Paste everything inside the fence into the GPT scheduler (11:00 PM Asia/Kolkata).
- Days 1-4: keep `MODE: OBSERVE`. GPT only reads the Guardian summary and the logs and writes you an error log (platform, error, script, cause). It changes nothing.
- After you have reviewed a few reports: edit the first line to `MODE: CLONE_TEST`. Only then may GPT test a failed platform's script inside the clone sandbox.
- `ALLOW_TEST_POST: no` means GPT may open the page and check locators but must stop before the final publish click. Change to `yes` only when you want one real test post.
- The prompt reads `guardian-reports\<date>\daily-log.md`. That file exists only after the Guardian daily-log step is built and the posting daemon has been restarted with the new code. Until then GPT will say the file is missing.

```text
MODE: OBSERVE
ALLOW_TEST_POST: no

At 11:00 PM Asia/Kolkata each day, review the Ken Research Content Distribution Agent at
C:\Users\Pranav Gupta\OneDrive - Ken Research Private Limited\Desktop\Read Me\reponse\x-posting-agent
and write me the ERROR LOG of the posting scripts for today. Read the MODE line above and follow only that mode.

START HERE - the daily log
Read the platform-wise daily log of today (IST date, YYYY-MM-DD):
C:\Users\Pranav Gupta\OneDrive - Ken Research Private Limited\Desktop\Read Me\reponse\x-posting-agent\guardian-reports\<today>\daily-log.md
It lists, per platform, posted/failed counts, the failed accounts and rows, the exact error, a short reason written by a small
local model (a HINT only: it can be wrong or "unexplained") and paths to screenshots. Open and look at every screenshot it lists.
Reading this folder is allowed. Never write inside guardian-reports\.
If daily-log.md is missing or says nothing was recorded, say that plainly. Then you may use the raw logs
(logs\console\console-<IST date>.log is IST, logs\runtime.log is UTC, logs\human-alerts.json, `npm run ledger`) read-only to
build the picture, and you must state that the Guardian log was missing. Never infer success from missing logs.

RULES FOR BOTH MODES (no exceptions)
- Never change anything in src\browser\ (production), src\ (anything outside the clone), scripts\, docs\, .env, .accounts\,
  .sessions\ or the Google Sheet. Never run npm run dev, the scheduler or any batch runner. Never send mail, never log in, never
  bypass a CAPTCHA/OTP/verification, never delete or edit a published post.
- Do not apply a fix to production. I apply fixes by hand.
- Never write that something "was fixed" or "is resolved" unless the logs themselves show recovery.
- Do not invent causes or selectors. If evidence is missing, say what evidence is needed.
- Redact credentials, API keys, cookies, tokens, passwords and personal data (lead emails, account handles beyond a nickname).
- Read docs\REPAIR-PLAYBOOK.md, docs\KNOWN-ISSUES.md and AGENTS.md first and follow "Never Do This" and "Past Mistakes".

MODE: OBSERVE (read-only; use this for the first days)
1. For every platform with failures, or with 0 posted, or with fewer posted than expected: confirm the cause against the real log
   line and the poster source (give file:line). Group by platform, then account.
2. Classify each: A) SESSION (logged out / login page / suspended / cookies expired), B) SCRIPT (logged in but the poster code breaks:
   locator, editor never appears, wrong URL, timeout), C) EXTERNAL (network, API or key limit, Sheets error, outage, CAPTCHA, plan limit).
3. For class B you may propose a locator ONLY if it comes from a screenshot, the daily log or the poster source. Say which file shows it.
   Otherwise write "locator cannot be proposed - evidence missing" and say what evidence to capture.
4. Do not run any browser or Playwright. Do not copy or test any script.

MODE: CLONE_TEST (only when the first line says CLONE_TEST)
Everything in OBSERVE still applies. In addition, for a platform whose failure is class B (SCRIPT), and only that platform:
1. Read src\browser-clone\README.md and docs\REPAIR-PLAYBOOK.md. Work ONLY inside src\browser-clone\<platform>\ and use ONLY the
   clone profile .sessions-clone\<platform>-<nickname>. Never open .sessions\ (it is the live profile and would lock or corrupt it).
   If the clone profile is logged out, report it and stop; do not log in.
2. If the clone file differs from production, copy the production poster/login over the clone file and re-apply the cloneSessionPath
   redirects exactly as the README says.
3. Use only the run commands that already exist in the README/playbook. If there is no command for this platform, write that in the
   error log and stop. Do not invent one.
4. Check the failing step and its locator on the real page, one visible browser, one account (the one that failed), with humanDelay,
   waitForSelector before CSS selectors, plain Playwright, no networkidle, no page.fill where typing is used, no Stagehand login.
5. If ALLOW_TEST_POST is no: stop before the final publish click. If yes: one single test post using test-fixtures\basic-post.json,
   no sheet write-back, and first check the platform for an earlier copy so nothing is duplicated.
6. Limits: one platform at a time, max 3 attempts per distinct error, same error twice means change approach, stop after 45 minutes
   in total. Stop immediately on CAPTCHA/OTP/verification.
7. If a clone fix works, write HANDOFF-<platform>-<YYYY-MM-DD>.md next to the clone files: error, what changed (file:line), what you
   tested and the result, how I can test it, and which clone file I should copy over which production file. I do the copy, never you.

OUTPUT (the only files you may write)
- reports\daily-bug-review\<YYYY-MM-DD>-error-log.md   - the error log, see format below. This is the one file I read.
- reports\daily-bug-review\last-successful-review.json  - REWRITE the whole file with ONLY these keys (drop every old key):
  {"reviewed_date","coverage_start_ist","coverage_end_ist","mode","platforms_seen":[...],"error_log_file"}.
- In CLONE_TEST only: files inside src\browser-clone\<platform>\ and the HANDOFF file.

ERROR LOG FORMAT (<date>-error-log.md)
I only care about the errors that happened in the posting scripts while they ran. No owner assignments, no action plans, no
risk essays. Keep it factual and short.

1. One line: date, window covered (IST), total posted/failed, number of platforms with errors, MODE used.
2. Platform table: platform | posted/total | failed | main error (5 words).
3. One section per platform that had errors, worst first. Under it, one entry per DISTINCT error:
     - Error: the exact message, redacted (no emails, tokens, passwords).
     - Count and time range: how many times, first and last time in IST.
     - Where: which accounts (nicknames) and sheet rows were hit.
     - Script: the file and line that throws or logs it (read the source), and the step it happens in.
     - Cause: what the log and the code show, class A/B/C, confidence high/medium/low. If unknown, say "cause not visible in the logs".
     - Fix idea: one or two lines, or "needs a screenshot/page evidence first". Never invent a selector.
     - Evidence: the console-log line reference, and the screenshot path if any, or "no screenshot".
4. "Fake successes": rows a batch counted as posted but where the saved URL is wrong (login page, homepage, current page) or nothing was
   clicked. List them like errors.
5. Warnings that repeat many times (model 404, clipboard unconfirmed, image fetch failures): one line each with count and where.
6. Not readable / not verified: missing logs, time gaps, errors that print no reason, anything you could not confirm.
Finish with a short chat summary: the headline line, the 3 platforms with the most failures and the error-log file path.
```
