# Repair Playbook — for the AI reviewer (Codex) that diagnoses and fixes failing platform scripts

Read AGENTS.md first. This file only says WHERE things are and HOW to reproduce one failure safely.

## 1. Where the evidence is
| What | Where | Notes |
|---|---|---|
| Condensed daily failures | `node scripts/failure-digest.mjs [YYYY-MM-DD]` → `reports/failure-digest/<date>.json` | Read-only. Groups runtime.log ERROR/FATAL by platform + normalized message, with a heuristic class (SESSION / SCRIPT / EXTERNAL). A hint, not a verdict. |
| Raw errors | `logs/runtime.log` | JSON lines, timestamps are **UTC**. |
| Batch results ("14/15 posted, 1 failed") | `logs/console/console-<IST date>.log` | Local time (IST). Step-by-step trace of each post. |
| Error history / alerts | `logs/error-kb.json`, `logs/human-alerts.json` | |
| Slot state | `npm run ledger` | A slot "done" does not mean its posts succeeded. |
| Past fixes | `logs/fixes.md` | Read before changing anything; append after. |

## 2. Classify before touching code
- **SESSION** — site shows login page / "logged out" / suspended. Fix = re-login (below). Not a code bug.
- **SCRIPT** — logged in, but the poster breaks (selector, editor never appears, wrong URL, timeout). Fix = poster/login code.
- **EXTERNAL** — network reset, API quota, Sheets error, CAPTCHA/bot check. Report only; never bypass.

## 3. Map for one platform `<p>`
| Thing | Path / command |
|---|---|
| Code to read and fix | `src/browser/<p>/login.ts`, `src/browser/<p>/poster.ts` (shared: `src/browser/mnco.ts` for Calisthenics) |
| Batch runner | `src/coordinator/masterCoordinator.ts` (search `run<P>Batch`) |
| Accounts file | `.accounts/accounts-<p>.json` (never print its contents) |
| Browser profile | `.sessions/<p>-<nickname>` |
| Re-login (saves cookies) | `npm run dev -- save-<p>-session <nickname>` (exists for many platforms; check `src/index.ts` header) |
| ONE controlled post | `npm run dev -- run-<p>-batch` — verified options: `--account=<nickname>` (Calisthenics: that account's first pending row only), `--row=N` (platforms that support it; check `src/index.ts`) |

Check the exact flags in `src/index.ts` for the platform before running. Never run the cron daemon, and never run more than one batch.

## 4. Fix loop (per platform, max 3 attempts per distinct error)
1. Read the failing step in the console log, then the poster code for that step.
2. Check the platform for **duplicates before any retry** (a failed run may have published). Report duplicates; never delete posts.
3. Run ONE single post (section 3), one visible browser, watch the failing step, screenshot it.
4. Smallest fix in that platform's own files. Rerun the single post.
5. Done = a real published URL AND correct sheet write-back. Same error twice → change approach. Third failure → stop and report.
6. Append to `logs/fixes.md` (date, platform, symptom, class, cause, fix, files).

## 5. Keep the project's style
`humanDelay` between browser actions, `waitForSelector` before CSS selectors, plain Playwright `launchPersistentContext` (`channel:'chrome'`), no Stagehand login, **no `networkidle`**, no `page.fill()` where typing is used, one browser window, no hardcoded API keys, keep function signatures and the sheet write-back shape. No unrelated refactors. Run the TypeScript typecheck after edits.

## 6. Skip and stop rules
- Skip a session repair if the account has no ID/password in `.accounts/`, or the site shows CAPTCHA / OTP / verification.
- Skip if the batch ledger shows a slot `running`, or another Chrome uses the same `.sessions` profile.
- Never touch: `li-carousel/run_single_image_test.js`, `.env`, other platforms, or sessions other than the one being re-logged-in.

## 7. Fixed test post for clone-session runs
`test-fixtures/basic-post.json` holds a neutral sample post (title, h1, description, HTML `content`, plain `text`, `seedKeyword`). When a repair test needs content and the task does not say otherwise, read it instead of pulling a sheet row:
`const post = JSON.parse(fs.readFileSync('test-fixtures/basic-post.json','utf8'))` → pass `post.title` and `post.content` (HTML platforms) or `post.text` (plain-text platforms) to the clone's poster. Run it only with the clone's own session, one post per attempt, and check the platform for an earlier copy before reposting.
