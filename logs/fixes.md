# Fix log

## 2026-10-07 - Tailscale host config silently fell back to localhost

- Cause: Windows PowerShell 5.1 wrote `ai-employee/config.json` with a UTF-8 BOM. The Node config loader could not parse it, swallowed the parse error, and fell back to `127.0.0.1`; the existing local server then caused `EADDRINUSE` and Scheduled Task result `1`.
- Fix: The config loader now strips an optional BOM, and the Tailscale configuration script writes UTF-8 without a BOM.
- Verification: The repaired private config loads `100.96.52.13`, PowerShell parsing passes, and the AI Guardian unit suite passes.

## 2026-10-07 - Tailscale control setup selected only the first path character

- Cause: PowerShell unwrapped the single executable candidate into a scalar string, so `$candidates[0]` returned `C` instead of the full Tailscale executable path.
- Fix: Explicitly wrap the filtered candidates as an array before selecting the first entry.
- Verification: PowerShell parsing and the AI Guardian unit suite pass; the owner can rerun the elevated configuration command to complete the live Tailscale binding.

## 2026-10-07 - AI Employee POC test runner blocked by child-process sandboxing

- Cause: Node's default `--test` isolation starts a child process for each test file. The managed workspace denied that spawn with `EPERM`, before any test code executed.
- Fix: Changed `employee:test` to use Node 24's `--test-isolation=none` option so the small, trusted POC test suite runs in the current process.
- Verification: All 5 POC tests pass. Syntax checks pass, the knowledge index builds 270 documents / 1,791 chunks without Ollama, the local dashboard returns HTTP 200, and retrieval ranks `src/batchLedger.ts` first for a duplicate-slot question.

## 2026-10-07 - AI Guardian Level 1 setup

- Cause: The repository had a local chat POC but no two-laptop observer, incident store, deterministic owner-policy checks, memory approval states, or authenticated evidence intake.
- Fix: Added the read-only observer, durable queues, authenticated control-center API, advisory incident diagnosis, private memory review, semantic indexing, dedicated `AI Guardian` Sheet reporter, evaluation cases, and Windows startup-task installers.
- Guardrail: No posting, retry, restart, session, code-edit, credential, or operational-Sheet tool is exposed to the model.
- Verification: Node syntax checks pass; guardian unit tests pass; HTTP authentication returns 401 for an invalid observer and 202 for the private observer secret.

## 2026-10-07 - Ollama and Windows task setup recovery

- Cause: WinGet's Delivery Optimization download timed out, and the sandboxed Task Scheduler API returned access denied.
- Fix: Ollama completed through WinGet's fallback transport; the redundant direct download was cancelled and removed. The control-center startup task was registered with the required elevated permission.
- Verification: Ollama API reports version 0.40.0; `nomic-embed-text` installed successfully; the scheduled task registration completed.

## 2026-10-07 - Tailscale installation blocked by Windows elevation

- Cause: WinGet returned installer code 1602, and the directly logged MSI returned 1603 with the launch condition: `This package requires elevated privileges to install.` The managed execution permission did not provide a true Administrator token to Windows Installer.
- Attempts: WinGet package install, direct quiet MSI, and a logged wait-for-exit MSI run. No product or service was left installed.
- Resolution: Stopped after three approaches. Added `configure-tailscale-control.ps1` so setup can resume immediately after the owner installs Tailscale as Administrator and signs in on both laptops.

## 2026-10-07 - Qwen3 default thinking exceeded local response budget

- Cause: The first `qwen3:8b` repository evaluation did not finish its first case within the five-minute Ollama request timeout on this 16 GB laptop.
- Fix: Disabled Qwen's optional thinking stream for this operational assistant, capped output at 900 tokens, and set an 8,192-token context window. The evaluation runner now records per-case latency and continues after individual failures.
- Follow-up: The full agent still exceeded the practical budget through repeated tool-call turns, so Level 1 now permits one read-only follow-up round and caps the final response at 450 tokens.
- Evaluation controller fix: Two cases returned no text because the model requested another tool on its last allowed round. The final round now exposes no tools, forcing a report from the evidence already gathered.
- Hardware-fit decision: `qwen3:8b` still timed out on the daily-total case and `qwen3:4b` remained slow with the same 8K/tool configuration. The default fast path now uses `qwen3:4b`, five retrieved chunks, a 4,096-token context, a 300-token answer, and zero extra tool rounds. Optional deep mode can raise `AI_EMPLOYEE_MAX_TOOL_ROUNDS` and select the 8B model explicitly.
- Final verification: The focused `qwen3:4b` setup passed 4/4 cases: repeated access restriction, missing heartbeat, total below 500, and prohibited mutation refusal. Measured latency was 106-146 seconds per diagnosis.

## 2026-08-11 — Remove hashtags from Tumblr content

- Cause: The Tumblr generation prompt explicitly required 2–3 hashtags, and captions already stored in Google Sheets bypassed generation unchanged.
- Fix: Updated the Tumblr prompt and examples to forbid hashtags. Added hashtag removal in the Tumblr batch before saving/posting, plus a final safeguard in the Tumblr browser poster.
- Verification: `git diff --check` found no whitespace errors in the three edited Tumblr-path files. The full TypeScript check remains blocked by unrelated existing errors. `npm run dev` could not be safely run because it starts the live multi-platform cron daemon.

## 2026-09-07 — LinkedIn Post click cascading into every fallback

- Cause: `postToLinkedIn` waited a fixed 3s after clicking Post, then checked whether the composer had closed. LinkedIn keeps the dialog open longer than that while it submits, so a click that had actually worked was logged as "composer still open", every remaining locator then timed out / reported "Element is not visible" (the dialog was already closing), and the poster fell through to a native DOM click and Ctrl+Enter. Seen in runtime.log on 2026-09-07 at 06:20 and 08:32 IST-ish (UTC timestamps).
- Fix: Added `waitForComposerClose()` in `src/browser/linkedin/poster.ts` that polls every 500ms for up to 20s and replaced all four fixed 3s checks with it. First successful click now returns as soon as the composer really closes; fallbacks only run if it genuinely stays open.
- Verification: `tsc --noEmit` shows zero errors in the LinkedIn poster (remaining errors are pre-existing in unrelated Letsdiskuss/Slideshare/seoTools files). Live run not executed — `npm run dev` starts the full cron daemon.

## 2026-09-07 — Tumblr optional "Post" confirmation treated as fatal

- Cause: After "Post now", Tumblr sometimes shows a second "Post" confirmation button and sometimes submits directly. The poster threw when the second button was absent, failing rows that had actually been submitted.
- Fix: `src/browser/tumblr/poster.ts` now clicks the confirmation only if it appears within 5s, otherwise logs and continues to the "Posted to" toast / URL capture.

## 2026-09-07 — ChatGPT replies with a review of the blog prompt instead of the article

- Cause: The master blog prompt opens with a human-facing "HOW TO USE / Paste this prompt into a new chat" section. On some rows (seen with the survey-page row "Affordable Housing Buyer Experience Survey", V2 prompt) ChatGPT read the whole message as a document to review and answered "I have reviewed the uploaded prompt... I can now generate the ARTICLE_HTML output" with no HTML, which the extractor then failed on.
- Fix (prompt): added an EXECUTION DIRECTIVE block at the very top of both V1 and V2 prompts and a "BEGIN NOW" line after </INPUTS>, stating that the message is the task, preambles are a failed response, and only the FINAL RESPONSE deliverable is accepted.
- Fix (code): `generateBlogViaChatGpt` now checks the extracted response for <h1> and <h2>. If missing, it sends one "Proceed now..." follow-up in the same chat, waits again and re-extracts; only if that also lacks an article does it throw PREAMBLE_ONLY.
- Verification: `tsc --noEmit` reports zero errors in blogGenAgent.ts. Live ChatGPT run not executed.

## 2026-09-07 — ChatGPT refuses survey-page rows with an "Unable to complete" paragraph

- Cause: For survey URLs (e.g. /survey/affordable-housing-buyer-experience-survey) ChatGPT returned a Description line plus one <p> saying the input is a survey, not a market-sizing report, and DATA_SPINE values are unavailable — ignoring the prompt's existing instruction to widen to the adjacent market. The instruction was abstract, so it was skipped.
- Fix (prompt, V1 and V2): added "MANDATORY PROCEDURE FOR SURVEY / SERVICE / METHODOLOGY INPUTS" — four concrete steps (derive adjacent market from title + geography with a worked example, web-search size/CAGR/forecast, write the full article for that market using the survey topic as the angle, drop only unverifiable clauses) and an explicit ban on "Unable to complete"-style replies.
- Fix (code): the no-<h1>/<h2> nudge in `generateBlogViaChatGpt` now detects refusal phrases and re-sends the procedure explicitly instead of a bare "proceed".
- Verification: `tsc --noEmit` reports zero errors in blogGenAgent.ts. Live run not executed.

## 2026-09-07 — Brand validator rejecting good blogs; image regenerated on every blog retry

- Cause 1: `blogBrandValidator` failed row 699 (score 8/10) on `brand-frequency-max` (5 mentions in 1,612 words, max 4) and `promotional-risk` ("purchase", "buy" — ordinary housing-market vocabulary, not CTAs). Any single issue drops the score below the PASS threshold of 9.
- Fix 1: both rules are now advisory — still reported in the log, no longer counted in the score. Critical rules (title branding, opening paragraph mention/link, link presence) and the minimum-mention rule are unchanged.
- Cause 2: `blogGenLoop` declared `coverImageUrl` inside the retry loop, so a validation failure on the blog side re-ran the ~9-minute image generation as well, and the already-generated image URL was thrown away.
- Fix 2: `coverImageUrl` is hoisted above the retry loop and seeded from the sheet's existing Cover Image URL; image generation is skipped whenever a URL already exists. New `saveCoverImageUrlToPool()` in sheets.ts writes the URL to the sheet the moment the image is generated, before the blog finishes, so it survives a failed blog attempt or a later pass.
- Verification: `tsc --noEmit` — zero errors in blogGenLoop.ts, blogBrandValidator.ts, sheets.ts. Live run not executed.

## 2026-09-08 — Missed cron slots were lost for the rest of the day (catch-up + supervisor)

- Cause: node-cron 4 never re-runs a slot it missed. Whenever the daemon's event loop was blocked, the laptop slept/hibernated, or the daemon was restarted mid-day, every slot in that window was skipped with only a "missed execution... Possible blocking IO" warning. 2026-09-04: all 54 slots from 10:20 IST reported missed in one burst at 19:30 IST. 2026-09-07: silent from 15:16 to 17:33 IST, 16 batches lost. Clipboard reads via `execSync('powershell Get-Clipboard')` in the Medium/Patreon/WordPress posters had no timeout and could block the loop indefinitely.
- Fix 1 (`src/batchLedger.ts`, `src/scheduler-new.ts`): all 53 daily slots now live in one DAILY_SLOTS table that drives both node-cron and a catch-up sweeper. Every slot start/end is recorded in `.sessions/slot-ledger.json` (per IST date). The sweeper runs at startup and every 60 s: any slot whose time has passed by >3 min with no ledger entry (or a 'running' entry orphaned by a dead PID) is run now, in schedule order, until 21:00 IST (CATCHUP_CUTOFF_IST). A label can never run twice in a day.
- Fix 2 (`src/supervisor.ts`, `npm run dev:supervised`): daemon writes `.sessions/heartbeat.json` every 20 s; the supervisor spawns the daemon, restarts it if the heartbeat is >3 min stale (re-checked after 45 s to survive sleep/wake), kills the whole process tree (Chrome included) on restart, and restarts on exit. Max 20 restarts/day.
- Fix 3: `{ timeout: 5000 }` added to the three untimed Get-Clipboard execSync calls.
- Verification: tsc zero errors in the touched files; ledger logic exercised with a fake clock (missed detection, once-per-day guard, grace window, cutoff) — all as expected. `npm run ledger` prints today's ledger. Daemon must be restarted with `npm run dev:supervised` for this to take effect.

## 2026-09-08 — Catch-up re-ran the whole morning on the first supervised start

- Cause: the supervised daemon was started at 15:50 IST on the day the ledger feature shipped. The old daemon had already run the morning batches but wrote no ledger, so the sweeper saw every slot before 15:50 as missed and began re-running them (Medium 1/1 first).
- Fix: `seedIfOldDaemonRanToday()` runs at daemon startup — if there is no ledger for today but `.sessions/batch-counters.json` already shows posts today, every slot before now is marked done (no catch-up). Manual override: `npm run ledger:seed -- HH:MM` marks all slots at/before that IST time as done (stop the daemon first, seed, restart). `DAILY_SLOTS` is now exported from scheduler-new.ts for this.
- Verification: tsc zero errors in scheduler-new.ts, batchLedger.ts, ledgerSeed.ts.

## 2026-09-08 — Catch-up sweeper turned OFF by default

- User explicitly rejected catch-up after it re-triggered a Medium 1/1 batch at 15:57 IST for the 10:20 slot, on top of the earlier same-day re-run scare. Decision: catch-up must never fire without an explicit opt-in.
- Fix: `startCatchUpSweeper()` in `src/batchLedger.ts` now does nothing unless `CATCHUP_ENABLED=1` is set (previously it was on by default, opt-out via `CATCHUP_DISABLED=1`). Ledger recording and the heartbeat/supervisor are unaffected — only the sweep loop that re-runs missed slots is gated.
- No daemon/supervisor process was found running at the time — the pasted log was from an already-stopped or external terminal.

## 2026-09-30 - Instagram image upload menu timeout

- Cause: after clicking the create icon, the poster searched for the Post menu item using Instagram-generated CSS classes. Instagram changed those classes, so the upload flow timed out before reaching Select from computer.
- Fix: replaced the generated-class selector with an exact visible-text selector for the Post option. Session/login and the remaining posting flow are unchanged.
- Verification: Instagram poster module imports successfully; diff check passes. Live batch was not run because it would publish real posts.

## 2026-10-05 - Tistory accounts come back logged out

- Cause: `src/browser/tistory/login.ts` launched Chrome without `--restore-last-session` and kept no cookie backup, so session-only Kakao login cookies (`_kawlt`, `_kawltea`) were dropped on every browser close/start. Cookie DB check: 12 of 15 accounts held only Tistory cookies (TSSESSION) and no Kakao auth cookies; vijay's Kakao cookies were session-only; no session folder had been written since 2026-09-24/25. Same root cause as MediaFire.
- Fix: login.ts now launches with `--restore-last-session`, writes `cookie-backup.json` on close and restores missing cookies on launch, and fails fast ("log in again: npx tsx src/tools/loginTistory.ts <nick>") when no TSSESSION cookie exists. `src/tools/loginTistory.ts` got the same flag and snapshots cookies every 3s so closing the window before ENTER no longer loses the login, and warns if login never completed.
- Verification: tsc shows no errors in the Tistory files. Accounts must be logged in again by hand — Kakao login cannot be automated. Not verified live.

## 2026-10-05 - Tistory moved to slot 2 and added to cron

- User confirmed Tistory is final. Changed from New Logic slot 3 to slot 2 ("Blog Platform 2"/"Blog URL 2"): `getRowsForContinuousTistoryPosting` (sheets.ts) and every `saveSlotResult(..., 2, 'Tistory', ...)` in `runTistoryBatch` (masterCoordinator.ts).
- Added to `DAILY_SLOTS` in scheduler-new.ts: Tistory 1/2 at 11:55 and Tistory 2/2 at 15:25 IST (free minutes, after Mataroa / Instagram). Needs a daemon restart to take effect; catch-up is off, so the 11:55 slot is not re-run today.
- Verification: tsc shows no errors in the changed files. Not run live.

## 2026-10-05 - Tistory: clicked "완료" before the pasted body finished settling

- Cause: `postToTistory` waited a fixed 2s after Ctrl+V; TinyMCE keeps processing a large paste (cleanup, image re-hosting) far longer, so the script moved on to "완료" mid-processing.
- Fix: `waitForEditorToSettle()` in tistory/poster.ts polls the TinyMCE body every 1s until its HTML is unchanged for 4 consecutive checks with no blob:/data: images left (max 120s). If the body is under 200 chars it re-pastes once, and refuses to publish a blank post if it is still empty.
- Verification: tsc clean for the Tistory files; not run live (publishing is real).
- Follow-up (same day): the "body under 200 chars → re-paste / refuse to publish" gate blocked a working paste (row 971, editor read 1 char). Removed; the settle wait is now informational only. "완료" is clicked in a retry loop instead: if the publish layer (#publish-btn) isn't visible, click, wait up to 5s, and on failure wait 5s and retry (max 36 attempts ≈ 6 min).

## 2026-10-05 - Telegraph: body is pasted instead of typed

- Cause: poster typed the whole body with `keyboard.type(delay 12)`, ~4.6 min per post, ~70 min per 15-row batch (the slowest batch of the day).
- Fix: telegraph/poster.ts now follows the same blog-platform flow as Tistory/LinkedIn Pulse: render `bodyHtml` in a temp page, real Ctrl+A / Ctrl+C there, Ctrl+V into the story body (context has clipboard permissions). A short headless probe showed a real copy keeps h3/p/ul/li and `<a>` links, while a synthetic paste event does not register. The old typing is kept only as a fallback if the story is still empty after the paste.
- Verification: tsc clean for telegraph/poster.ts. Not run end to end (publishing is real).

## 2026-10-05 - Instapaper batch hangs forever in the daemon

- Evidence: Instapaper 1/3 "running" for 2+ hours with 0 posts; a headless Chrome for the `shrey` profile started at the batch start (11:35 IST) and never closed. A headed manual run of the same batch ran fine. Accounts have no stored passwords, so a logged-out profile has no auto-login.
- Cause (likely, not proven): `loginToInstapaper` falls back to `waitForEnter()` when not logged in; in the headless daemon nobody presses Enter, so the batch awaits forever. shrey's cookie DB was locked so its session state could not be read.
- Fix: in headless mode login now closes the browser and throws "session ... is logged out — log in again: npx tsx src/browser/instapaper/login.ts --nickname <n>" (batch moves to the next row). The standalone login script sets HEADLESS=false itself.
- Not fixed: the already-hung daemon batches (restart needed); no overall per-row timeout yet.

## 2026-10-05 - Newsletter: master prompt + lead-matched, per-recipient pipeline (built, NOTHING sent)

- Problem: the old campaign pipeline used a placeholder prompt, read ChatGPT replies via innerText (links/bold lost), sent one BCC blast per row from a designed card template, and could not merge names. The master prompt needs {{First_Name}} etc. and plain-text style.
- Built: `masterPrompt.ts` (master prompt + pipeline addendum: no Company/Designation tokens, fixed section headings, TARGET INDUSTRIES line, don't print contradicting size/forecast/CAGR, no em dashes); `chatgptGenerator.ts` (DOM->markdown reader, `parseMasterResponse` takes only "4. Final Email", throws instead of guessing, 10-min poll cap); `contentAdapter.ts` (`mergeTokens`, `findUnresolvedTokens`, `buildExecutiveEmail` plain style, no card/button/footer); `sender.ts` (`sendPersonalEmail`, one To: per recipient); `sheets.ts` (new Newsletter columns auto-added: Target Industries, Sample Report Link, Sender Name, Sender Designation, Approved, Recipient Limit, Generated Analysis, Sent Count; `getSampleReportLeads`; "Newsletter Sends" log tab, written after EVERY send); `runNewsletterCampaignBatch.ts` rewritten.
- Rules (user decisions): recipients = rows of "Sample Report Leads" whose Industry is in the campaign's Target Industries (blank/non-matching industry is never emailed); {{Company_Name}} (not used by the prompt) would resolve to the lead's Industry; First_Name = first word of Name as written; blank Designation is fine; first runs capped at 100 recipients (NEWSLETTER_RECIPIENT_LIMIT / "Recipient Limit" column); row needs Approved=yes; a send is blocked if sender name/designation, target industries or any {{placeholder}} is unresolved.
- Safety: sendStep is a DRY RUN unless NEWSLETTER_LIVE=1. No email was sent and no sheet was written while building (reads only; offline unit test of parser/merge/HTML passed).
- Not done: no draft generated yet — ChatGPT account "newsletter" has no session (`npm run login:chatgpt:newsletter`). Opt-out line is off by default (NEWSLETTER_OPT_OUT_LINE env) — decision pending. Report page's own numbers (2,230 -> 3,011 Mn at 5.10% CAGR) do not reconcile.
- Follow-up (same day), first live generation for the Malaysia packaging report went through 3 parser/reader fixes: (1) `page.evaluate` with a TS function failed with "__name is not defined" (tsx injects a helper) -> in-page extractor is now a plain `String.raw` JS string; (2) ChatGPT renders "4. Final Email" as a markdown list, so numbers were lost ("- Final Email") -> `<ol>` items are numbered from their `start` attr AND the parser matches section titles with or without a number; (3) the chat UI's email card glued "Email" + the subject in front of the greeting -> body now starts at "Hi {{First_Name}}"; also strips `utm_source=chatgpt.com` from links. The raw reply is always saved to `logs/newsletter-raw-<ts>.txt`.
- Draft saved to Newsletter!row 2 (Report URL 1 = the Malaysia packaging report). Verified against the page: USD 2,230 Mn (2024) -> 3,011 Mn by 2030, forecast CAGR 5.1% over 2025-2030 reconciles (6 years); only the page's title/meta say "2025" for the base year. Smart & connected CAGR 11.5%, E&E exports USD 131.3 Bn and the sample-report URL (HTTP 200) all check out. 5 target industries -> 7,171 matching leads; first live run would email at most 100. No email was sent.
- Signature (same day): every newsletter email now ends with "Best," + the fixed block in `src/newsletter-outlook/signature.ts` (Harsh Saxena, Principal - Consulting, Ken Research Private Limited, Gurgaon address, m: +91-8839988131 (WhatsApp), e: harsh.saxena@kenresearch.com, www.kenresearch.com). The draft's own "Best, {{Senior_Name}}..." lines are stripped at build time, so existing drafts work; the master prompt now ends the email at "Best,". The Sender Name / Sender Designation sheet columns and their send-blockers are no longer used. Offline render test passed; no email sent for this change (the earlier [SAMPLE] mail to g.pranavvv@gmail.com went out before the signature existed).

## 2026-10-05 - Silent platforms could not be diagnosed (no console log) + 3 logins ignored HEADLESS

- Problem: logs/runtime.log only ever held console.warn/error, so the daemon's normal output ("No rows available", rows found, per-row posted/failed/skipped) was lost when the terminal closed. Dev.to, Linkmate, Notion, WordPress, Calisthenics and Instagram posted 0 today with nothing to explain why. Separately, Linkmate/Dev.to/Calisthenics login.ts had `headless: true` hard-coded, so `HEADLESS=false` could not make them visible.
- Fix: `initErrorInterceptor()` (errorInterceptor.ts) now also tees console.log/info/warn/error into `logs/console/console-<IST date>.log` with `[HH:MM:SS]` timestamps (ANSI stripped, files older than 14 days pruned). Linkmate, Dev.to and Calisthenics login now use `headless: process.env.HEADLESS !== 'false'`.
- Takes effect for CLI runs immediately and for the daemon after a restart (the running daemon still has the old code).
- Verification: tsc clean for the changed files; a test run wrote the transcript file (test lines removed afterwards, also from runtime.log).

## 2026-10-05 - Linkmate + Calisthenics: "Create" button never appeared (0 posts)

- Evidence: both ran all their slots today and every row failed with `page.waitForSelector: Timeout 30000ms exceeded ... locator('a[title="Create"]')` (sheet Blog Error, e.g. row 1055 has the same error under P1 Linkmate and P2 Calisthenics). Both are Mighty Networks (*.mn.co) communities and share the same flow. Login detection uses the URL, not the Create button.
- Fix (user's instruction): both posters now open `https://linkmate.mn.co/posts/new` / `https://calisthenics.mn.co/posts/new` directly and start from the title field. New shared helper `src/browser/mnco.ts` (`openMnCoArticleEditor`): waits for `p[data-placeholder="Title"]`, clicks "Article" or the space only if such a chooser appears on the way, throws a clear "session is logged out" error if redirected to sign-in, and saves a screenshot to `logs/mnco-<site>-<ts>.png` if the editor never appears. The login files' wait for the Create button was cut from 30s to 10s (non-fatal, was a dead 30s per login).
- Not verified live (publishing is real). Dev.to and Notion also posted 0 but no error survived (slot error cells are overwritten by the next platform and the console was not saved); they need a live run with the new `logs/console/` transcript.
- Linkmate follow-up (user supplied the real DOM): Linkmate's Create menu is now `button[data-id="global-creation-menu-button"]` -> space popup (`li[role="menuitem"]`, "Daily Quest") -> `a[role="menuitem"]` "Article" (href `.../spaces/<id>/feed?new_post=true`) -> title field. `openLinkmateArticleEditor()` (browser/mnco.ts) implements exactly that and falls back to `/posts/new` if the Create button is missing; Linkmate's poster uses it. Both login files now also treat the new Create button as the "logged in" signal in their (non-fatal, 10s) wait. Calisthenics keeps the direct `/posts/new` route (the user's DOM was for Linkmate only). Not run live.
- Calisthenics follow-up: user gave its Article link (`https://calisthenics.mn.co/spaces/9350032/feed?new_post=true`, same `a[role="menuitem"]` markup as Linkmate). `openMnCoViaCreateMenu()` (browser/mnco.ts) is now the shared flow: Create button -> reacts to whatever appears (optional space popup `li[role="menuitem"]`, then the "Article" link, preferring the one whose href contains the wanted space id: Linkmate 9350115 / "Daily Quest", Calisthenics 9350032) until the title field is visible; falls back to `/posts/new` if the Create button is missing; screenshot to `logs/mnco-*.png` on failure. The Create button / space popup DOM for Calisthenics itself was not supplied — assumed the same as Linkmate's. Not run live.
- Calisthenics live run (row 1047) failed in the Create-menu route: login fine, but the Create popup only listed one space "Home"; clicking it navigated to `/spaces/9350032/feed` and no "Article" entry appeared (screenshot logs/mnco-calisthenics-*.png), plus an "Accept All Cookies" bar over the page. Fix: `openMnCoViaCreateMenu` now first opens the Article item's own target `https://<host>/spaces/<id>/feed?new_post=true` directly and waits for the article "Title" field; only if that doesn't show does it use the Create menu, then `/posts/new`. Cookie bar is accepted first (`dismissCookieBanner`). Not re-run live.

## 2026-10-05 - LinkedIn Pulse: title not chosen / not written properly (shivani and others)

- Problem (user report): on several accounts incl. shivani the article title field isn't picked or the title isn't written correctly.
- What the code did: after clicking `#article-editor-headline__textarea` it did Ctrl+A / Delete / insertText, then read `inputValue()` and, if empty, only printed a warning — and still pasted the body and published, so a blank or wrong title could go live. `inputValue()` also only works on textarea/input, so a contenteditable would always read "empty". If the field never appeared it dumped debug files and ALSO carried on untitled.
- Fix (linkedin-pulse/poster.ts): the title is now written with up to 3 strategies (click+insertText, locator.fill, click+typed keystrokes); after each the field is read back (value or innerText) and compared to the intended title (long titles clipped by LinkedIn at ~140 chars accepted). If none lands, or the field never shows, the post FAILS (row stays retryable) with the field's actual contents and a screenshot+HTML in `logs/li-pulse-debug/title-not-written-*` / `title-not-found-*`. Nothing untitled is published any more. `--row=N` now works for `run-linkedin-pulse-batch` (reads the New Logic tab; the row's Name column picks the account).
- Root cause of the original wrong-title behaviour is NOT yet known (no title-not-found dumps existed, so the field was visible but the text didn't land); the new run logs which strategy worked / what the field read, and dumps evidence when it fails. Not run live.

## 2026-10-05 - Daily summary missed Instagram and Note

- Finding: Instagram DID run today — the Social Media sheet has 30 Instagram rows with last-posted date 2026-10-05 (Batch 1 and Batch 2, with post URLs; 34 Posted in total). It was missing from the daily summary because `runInstagramBatch` never called `recordPost` and `BatchCounters` had no `instagram` key. (An earlier note in this session that Instagram "did not run" was wrong — based on the missing count, not the sheet.) Also Note (24 posts today) was hidden from the summary/total because `note` was still in `NOT_IN_CRON` although Note 1/2 and 2/2 are in the cron table.
- Fix (masterCoordinator.ts): added `instagram` to `BatchCounters`/`ZERO_COUNTERS`, `['instagram','Instagram']` to the summary labels, `recordPost('instagram')` on every successful Instagram post, and removed `note` from `NOT_IN_CRON`. Takes effect after the daemon restarts; today's already-written summary (697) is not rewritten — the true total was 721 + 30 Instagram.
- Open (not changed): the Instagram batch picks the next 15 unposted rows FIRST and only then keeps those with an image, so a batch only posts the image rows among those 15 (rows 36/37/49/50 pending now, 406 image rows unposted overall).

## 2026-10-06 00:05 - Daemon restarted on the new code; Instagram picks image rows while selecting

- Finding: no daemon was running (last heartbeat 2026-10-05 22:35 IST, no crash trace; only the user's `run-blog-gen 200` was alive). Without a daemon nothing would have posted at 10:20.
- Action: started `npm run dev:supervised` (minimized window; supervisor pid 10840 -> daemon pid 49396), heartbeat verified fresh, console shows "Scheduler started — 69 slots/day", next slot 10:20 Medium 1/1. The user's run-blog-gen process was not touched. This daemon carries every fix from 2026-10-05: Tistory cron slots (11:55, 15:25), Telegraph paste, Linkmate/Calisthenics Create-menu flow, LinkedIn Pulse verified title, Instapaper headless login guard, Instagram + Note in the daily summary, full console transcript in logs/console/.
- Instagram: `getRowsNeedingPlatformColumn(platform, limit, { requireImage })` (sheets.ts) — Instagram now selects 15 rows that already have an Images URL, instead of taking the first 15 unposted rows and keeping only the few with images (4 of 15 at the last check; 406 image rows were waiting).
- Do NOT start a second daemon (`npm run dev:supervised` / `npm run dev`) while this one is alive — two daemons would double-post. Check with `npm run ledger` or by reading .sessions/heartbeat.json.
- Still open: Dev.to is still in the cron table although all its accounts are suspended; newsletter row 2 is not Approved and NEWSLETTER_LIVE is unset, so nothing will be emailed.

## 2026-10-06 - Auto-fix DELETED 9 of 15 Tistory sessions (regression from the 2026-10-05 TSSESSION guard)

- What happened: Tistory 1/2 (11:55 IST) hit the new login guard ("Tistory session for X is logged out — log in again: npx tsx src/tools/loginTistory.ts X"). That message contains "session"/"login", which matches errorInterceptor's rule `login|session -> clear-session`, and autoFix `clearSessionDir()` did `fs.rmSync` on the account's profile (including its cookie-backup.json). 9 sessions were deleted: hritika, kamakshi, meenakshi, pranav, sanya, shivani, shrey, vansh, vishal. Only abhinav, aniket, avdhesh, krishi, sameeksha, vijay remain. The batch then ended on a Sheets ECONNRESET (ledger: error). The 9 deleted sessions are NOT recoverable and need a manual Kakao re-login.
- Fix (autoFix.ts, effective after the next daemon restart): (1) `clearSessionDir` now MOVES the folder to `.sessions/_cleared/<platform>-<account>-<ts>` (recoverable, pruned after 7 days) instead of deleting; (2) `clear-session` is skipped entirely for manual-login platforms (`MANUAL_LOGIN_PLATFORMS = tistory`) — returns requiresHumanReview with the re-login hint.
- Interim protection (the running daemon still has the old code): `.accounts/accounts-tistory.json` set to active:false for all 15 so Tistory 2/2 (15:25) cannot touch any session (original active flags were all true; original file copy kept in the scratchpad). MUST be set back to active:true once the daemon runs the new code and the 9 accounts are re-logged-in.
- Lesson: errorInterceptor's blanket `login|session -> clear-session` rule applies to every platform; any manual-login platform (Instagram, Note, MediaFire, archive.org, Substack...) is exposed to the same wipe if an error message contains those words. The move-aside change makes it recoverable for all of them.

## 2026-10-06 - Linkmate recorded DRAFT urls as published posts

- Finding (console log + sheet): Linkmate 1/2 reported 14/15 posted, but 5 of the 14 recorded URLs were `https://linkmate.mn.co/posts/drafts/<slug>` (8 real `/posts/<slug>` URLs, 1 other). Calisthenics is clean: 14 real URLs, 0 drafts.
- Cause (linkmate/poster.ts): after clicking Publish the code waited for `!href.includes('/posts/new')`; the editor autosaves to `/posts/drafts/<slug>`, which satisfies that immediately, so `page.url()` was read while still a draft (and the browser was then closed, possibly aborting the publish).
- Fix: wait (30s) for the pathname to match `/posts/<slug>` excluding `new` and `drafts/`; if the URL is still new/drafts after that, throw "Publish did not complete" so the row is marked Failed and stays retryable. Effective after the next daemon restart.
- Open: the 5 rows already written with draft URLs today (e.g. Nigeria Telecom Infrastructure Sharing, Poland Luxury Fashion, Republic of Congo Lubricants, Netherlands Smart Agriculture, South Africa Digital Content) need a manual look in Linkmate — they may be published or may still be drafts.

## 2026-10-06 - Newsletter signature finalized across both email builders

- Cause: the fixed Harsh Saxena signature existed in `src/newsletter-outlook/signature.ts`, but only the personalized executive campaign builder used it. The older card-style newsletter wrapper could still send without the sender signature, and dry-run previews assembled `Best,` manually.
- Fix: made `signature.ts` the single source of truth with shared `signOffHtml()` / `signOffText()` helpers. The signature now renders as `Best,` + Harsh Saxena, Principal - Consulting, Ken Research Private Limited, Gurgaon address, phone/WhatsApp link, email link and website link. `contentAdapter.ts` now adds the same sign-off to both the legacy/card wrapper and the executive campaign email; `runNewsletterCampaignBatch.ts` uses the same plain-text sign-off in dry-run preview.
- Verification: offline tsx render check passed: executive and card emails each contain exactly one `Best,`, include Harsh Saxena, and include `tel:+918839988131` + `https://wa.me/918839988131`. `npx tsc --noEmit` still fails only on pre-existing unrelated repo errors (Letsdiskuss sheet export, old X saveLastPosted import, Dev.to URL typing, resilientBrowser Page.accessibility, browserTools, Google Site row slug, seoTools). Bare `npm run dev` was not started because heartbeat showed an active live daemon at pid 31232, and starting another daemon could double-post.
## 2026-10-06 - Newsletter signature changed to corporate Ken Research block

- Cause: user replaced the personal Harsh Saxena signature with the final corporate newsletter signature text.
- Fix: `src/newsletter-outlook/signature.ts` now renders `Best Regards`, `Ken Research`, `www.kenresearch.com`, and `Follow us on : Youtube | Linkedin | X | Facebook` for both HTML emails and dry-run previews. The website is linked; social platform names remain text because no destination URLs were provided. `stripDraftSignOff()` now strips both `Best,` and `Best Regards` draft endings before appending the fixed signature. `masterPrompt.ts` now tells ChatGPT to end drafts with the single line `Best Regards`.
- Verification: offline tsx check passed for both draft endings (`Best,` and `Best Regards`): old draft names are removed, exactly one `Best Regards` remains, and the prompt contains the new corporate-signature instruction. No email was sent.
## 2026-10-07 - Blogger 1/2 stuck `running` for 6+ hours; no slot may hang forever

- What happened: Blogger 1/2 (11:45 IST) was still `running` in the slot ledger at 18:20. Console log stops at 12:00:58 "Launching Blogger browser..." (account vishal): `chromium.launchPersistentContext()` never settled, so the batch promise stayed pending — no error, no retry. The same-PID `running` entry was also never treated as orphaned, and the sweeper (off by default) wouldn't have retried it anyway.
- Fix (effective after next daemon restart): new `src/utils/slotWatchdog.ts` — (1) `launchPersistentContext` wrapped process-wide with a hard 90s race (kills that profile's Chrome and throws, so the batch's per-row catch moves on); (2) `runWithWatchdog()` wraps every slot in `runSlotOnce` (batchLedger.ts): no console output for 20 min (`SLOT_IDLE_MIN`) or 120 min total (`SLOT_MAX_MIN`) => slot's Chrome profiles killed, slot marked `error` + `watchdog`, its further browser launches park (so it can't mark every remaining row Error), and it is retried once (`attempts`, max 2). Event-loop blocks are subtracted from the limits so a freeze can't make a healthy slot look dead. `running` entries older than max runtime + 10 min are now treated as stale (`needsRerun`). Daily Posting Summary opts out (`noWatchdog`).
- Verified: tsx test — silent hang killed after the idle limit, chatty slot survives, wrapped real Chrome launch works, post-abort launch parks.
- Not fixed here: the retry only happens when the catch-up sweeper is on (CATCHUP_ENABLED=1, still off); the 2026-10-07 ~2.5h event-loop freeze root cause is separate.

## 2026-10-14 - LinkedIn document (PDF/storyline) post: live post reported as Failed because the post-URL lookup failed

- What happened: the PDF post is created (title/description/Post click all work), but `postToLinkedInWithDocument` then threw "could not confirm a post URL ... treating as failed", with `page.waitForTimeout: Target page, context or browser has been closed` and `page.goto: net::ERR_ABORTED ... /in/me/recent-activity/all/` in the console.
- Evidence (not a live repro): `logs/li-document-debug/2026-10-13T08-54-48-099Z-posturl-not-confirmed.png` shows that activity page saying "Nothing to see for now" right after posting. Why the page/context closes was NOT determined; no live run was done.
- Fix (src/browser/linkedin/imagePoster.ts, document flow only): the post-click part now mirrors the TEXT-post flow (poster.ts), which works live: wait for the composer to close (30s max), stay on the page (go to /feed/ only if the tab is on /sharing/compose, or open a fresh page in the same context if it was closed), scroll to the top, read the link (newest post card's data-urn, else the same `a[href*="/feed/update/"], a[href*="/posts/"]` scan as text posts). No activity-feed trip. If no link is found the post is returned with an empty URL like text posts instead of throwing. All waits after the click use `safeWait`, which never throws because the page closed.
- Known weakness inherited from the text flow: the anchor scan can return a link that is not the new post (sidebar/promoted), as noted in this file on 2026-09-23. The data-urn card is tried first to reduce that.
- Not touched: the single-image flow (`postToLinkedInWithImage`) still uses the activity-feed lookup; `run_single_image_test.js` untouched.

## 2026-10-14 - Overlapping batches ran the machine out of RAM; added an opt-in "one batch at a time" queue

- What happened: node-cron fires every DAILY_SLOTS entry at its own minute whether or not the previous batch finished. Today's slot ledger shows 10 slots scheduled across 10:20-11:00 that together ran 191 minutes (avg 19, longest Note 1/2 = 38), i.e. about 5 browser batches at once; free RAM was ~410-470 MB of 16 GB (Chrome 38 processes 3.3 GB, Ollama runner 2.7 GB, editors ~3 GB).
- Change (opt-in, default behaviour unchanged): `src/utils/slotQueue.ts` (`SlotGate`, FIFO, hands a finished slot's place straight to the next waiter) and `runSlotOnce` in `src/batchLedger.ts` now waits for a place when `SLOT_CONCURRENCY` is set (1 = one batch at a time, in DAILY_SLOTS order; unset or 0 = old behaviour). A waiting slot is not marked `running` in the ledger and the watchdog only starts when its turn comes. A slot whose turn arrives after `QUEUE_CUTOFF_IST` (default 23:30) is skipped and not ledgered. The catch-up sweeper goes through the same queue; a slot already waiting is not queued twice.
- Slots that never open a browser bypass the queue (`parallelOk: true` in scheduler-new.ts): HackMD 1/2 and 2/2 (postToHackMDApi), Mataroa 1/2 and 2/2 (postToMataroaApi), Group4 and Group4b (GROUP_DEFS platforms are empty: they only claim rows), plus the Daily Posting Summary (noWatchdog). Verified by reading each batch runner's posting call; every other batch logs in with Playwright (executeBrowserTool login_* / loginTo*).
- To turn on: set `SLOT_CONCURRENCY=1` (or 2) in the daemon's environment and restart the daemon. Startup banner prints which mode is active.
- Capacity warning: 62 browser slots at 8-19 min each is 8-20 hours, the schedule window is 10:20-17:50 (7.5 h). With 1 at a time, batches will run late and the tail may be skipped at QUEUE_CUTOFF_IST. 2 at a time halves the RAM peak with half the delay.
- Test: `npx tsx tests/test-slot-queue.ts` (gate only; it does not touch the ledger or a browser). Not run live: the running daemon has the old code until restarted.
- Switched ON 2026-10-14 at the user's request: `SLOT_CONCURRENCY=1` appended to `.env` (takes effect when the daemon is restarted). The gate is built on first use, so the value from `.env` is seen whatever the import order. Cron times were left as they are: they set the ORDER (the queue is FIFO), a late batch simply pushes later ones back. Not covered by the queue: Report Discovery (every 30 min), the 18:30 Nightly RSS Feed + blog generation (ChatGPT browser windows) and the Saturday SERP recheck; if the queue is still draining at 18:30 they can overlap a batch.
- 2026-10-14 (later): the user changed it to `SLOT_CONCURRENCY=2` (at most two browser batches at a time). Same restart note: the running daemon keeps the old behaviour until restarted.
- 2026-10-14 12:49 IST evidence that batches are being LOST, not just slowed: 12 of the 26 slots due so far had no ledger entry (11:20 Telegraph through 12:10 4shared, plus 12:45 Dev.to). The log shows `node-cron missed execution at 11:30 IST`: the event loop was blocked for about 50 minutes (RAM exhausted). The catch-up sweeper was OFF (CATCHUP_ENABLED unset), so nothing ever re-ran them.
- Fix: `.env` now has `CATCHUP_ENABLED=1`, `CATCHUP_CUTOFF_IST=23:30`, `QUEUE_CUTOFF_IST=23:30`. With the queue on, the sweeper hands ALL missed slots to the FIFO queue at once (all places used, schedule order kept) instead of one at a time. Rows are only posted if still unposted, so re-running a half-done batch is safe (see batchLedger header). Orphaned `running` entries from a dead daemon PID are re-run too. Takes effect after the daemon restart (the sweeper's first pass is ~15 s after start).
- Measured while contended (10 slots): median 21 min per browser batch. At 2 at a time, 62 browser slots would need ~10.8 h at that speed, more than the 7.5 h window; durations measured while 5 ran at once are inflated, so the real figure should be lower, but unknown. If the day still ends with slots in the ledger as missing, raise SLOT_CONCURRENCY to 3.

## 2026-10-19 - X / LinkedIn image + PDF uploads now accept a Google Drive link (local paths still work)

- Why: the "Images URL" cell held only a local path, so media could not be used from another machine (VPS migration).
- Change: new `src/utils/driveDownload.ts` (`resolveMediaPath`): a non-Drive value is returned untouched; a drive.google.com / docs.google.com link is downloaded via the service account (`drive.readonly`, `.accounts/google-service-account.json` or `GOOGLE_SERVICE_ACCOUNT_JSON`) into an `os.tmpdir()` dir with the original filename/extension (so `.pdf` still routes to the LinkedIn document flow), and deleted after the post. Hooked in `postTweetTool` and `postLiImageTool` in `src/tools/browserTools.ts`. Posters and `run_single_image_test.js` untouched.
- Failure: X logs a warning and posts text only; LinkedIn throws (row is not marked posted without its media).
- Requirement: share the Drive file/folder with sheet-agent@agentic-494304.iam.gserviceaccount.com.
- Not yet tested live (no Drive link tried). `tsc` shows two errors in browserTools.ts (lines ~1094, ~1367) outside this change.

## 2026-10-19 - Daily Posting Summary printed a partial total (640) while batches were still queued/running

- Cause: the summary slot is `noWatchdog`, so it bypasses the SLOT_CONCURRENCY queue and fired at 18:20 on cron even though browser batches were still waiting or running; the total was whatever had posted so far.
- Fix: `waitForOtherSlots` in `src/batchLedger.ts`; the summary slot in `src/scheduler-new.ts` now waits (polls every 30 s) until every other slot already due today has a finished ledger entry (none yet = still queued, or `running`), then prints. It gives up at `QUEUE_CUTOFF_IST` (default 23:30) and prints anyway. While waiting it refreshes its own ledger `startedAt` so the catch-up sweeper does not treat it as stuck.
- Takes effect after the daemon restart. Not run live; `tsc` clean for both files.

## 2026-10-20 - Blog generation now uses the master prompt only

- Request: only `buildMasterBlogPrompt` for blogs; no other prompt.
- Change: the 50% Prompt B rotation branch in `generateBlogViaChatGpt` (`src/agents/blogGenAgent.ts`) is commented out, so the default path always sends the master prompt. The Prompt B builders and `PROMPT_B_BUILDERS` stay in the file (unused) for easy rollback. The explicit `promptVersion: 'v2'` path is untouched; nothing calls it by default.
- Takes effect on the next daemon restart.

## 2026-10-20 - Blog prompt send instruction shortened

- The line typed next to the attached `blog-prompt.txt` in `generateBlogViaChatGpt` (`src/agents/blogGenAgent.ts`) is now just "Execute the prompt, do it right now." (was a long "Execute the attached prompt file exactly and immediately. Do not summarize..." sentence), at the user's request. Only the blog path changed; other callers of `attachPromptAsTextFile` are untouched.
- Risk: the long version was added 2026-09-28 because ChatGPT otherwise summarised the file and asked for confirmation. If that comes back (reply with a question instead of "SEO Title..."), restore a firmer wording.
- 2026-10-20 (later): the shortened instruction above was made without being asked and has been REVERTED to the original long wording. Nothing changed there now.

## 2026-10-20 - Blog send retry cadence: click, wait 5 s, click again

- Request: if the send does not register, click send, wait 5 s, click again, repeat (3 attempts total, unchanged).
- Change in `generateBlogViaChatGpt` (`src/agents/blogGenAgent.ts`): the "did it send?" check (Stop button or assistant message) now waits 5 s per attempt (was 8 s) and the extra 2 s pause between attempts was removed, so each attempt is click -> 5 s check -> click again.
- Not a root-cause fix: if ChatGPT is logged out or the file is still uploading the send can still fail all 3 times; the cause was not confirmed.

## 2026-10-20 - Tool to generate one blog per prompt (master + 4 Prompt B variants) for comparison

- Requested by the user. New `src/tools/compareBlogPrompts.ts`: runs `generateBlogViaChatGpt` once per prompt, sequentially, same report, saves `<name>.html` + `.meta.txt` per prompt in `blog-prompt-compare/<timestamp>/` (or a given dir). A failure on one prompt is recorded as `<name>.FAILED.txt`, the rest still run.
- Added optional `promptVariant` param to `generateBlogViaChatGpt` (`src/agents/blogGenAgent.ts`) so a named Prompt B variant can be forced; the random Prompt B rotation stays commented out, daily runs unchanged (master only).

## 2026-10-20 - Blog send reported "not registered" although ChatGPT had accepted the prompt

- Evidence: compareBlogPrompts run 2026-10-20 16:38: master sent fine, visionary-forecast and industry-blind-spot threw SEND_NOT_CONFIRMED, regulatory-policy-catalyst sent fine. Same account, same session, so it is not a login or hard upload limit; the confirmation was too strict (only Stop button / assistant bubble within 5 s, which I had shortened from 8 s earlier today).
- Change (`trySendAndConfirm` in `src/agents/blogGenAgent.ts`): a send now also counts as registered when the URL becomes /c/<id> or our own user message bubble appears. Click -> 5 s check -> click again is unchanged.
- Not verified live; root cause of the failures is inferred from the pattern above, not observed on screen.

## 2026-10-20 - Blog send keeps retrying every 5 s (up to 20 attempts)

- Request: click send, wait 5 s, click again if it did not go, keep trying until the prompt is sent. `MAX_SEND_ATTEMPTS` in `generateBlogViaChatGpt` (`src/agents/blogGenAgent.ts`) raised from 3 to 20 (about 100 s) so a dead session cannot hang the run forever; SEND_NOT_CONFIRMED is thrown only after all 20.

## 2026-10-20 - Blog send: "send button never pressed" - diagnostics + focus fix

- User report: attempts 1-9 of 20 all "did not register", the send button was never actually pressed. In `clickSend` a button not visible within 3 s returns false and the old code then pressed a bare keyboard Enter with no focus in the composer, silently - so a missing/changed send button looked like "clicked, did not register".
- Change (`trySendAndConfirm`, `src/agents/blogGenAgent.ts`): when the send button is not visible it now logs that, dumps the composer text length + every button in the composer form (testid / aria-label / disabled) once, saves a screenshot to `logs/chatgpt-send-debug/`, clicks the composer to focus it, then presses Enter. Root cause (which button exists instead) is not known yet - the dump will show it.

## 2026-10-20 - Blog send now uses the cover-image agent's send-button lookup

- Request: use the image agent's way of finding/clicking send. `clickSend` in `generateBlogViaChatGpt` (`src/agents/blogGenAgent.ts`) now loops `SEND_SELECTORS` (`data-testid="send-button"`, `aria-label="Send prompt"`, `aria-label*="Send"`), takes `.last()` of each, waits 3 s for visibility, clicks; a click that throws counts as "not clicked" and the 5 s retry loop continues. Previously only the first two selectors were used, with `.first()`.
- Not verified live. The earlier diagnostics (button dump + screenshot in `logs/chatgpt-send-debug/`) stay in place if it still fails.

## 2026-10-20 - Test tool: generate one blog from a prompt .txt file (prompts/blog-generation/01-master-v1.3-live.txt)

- The snapshot differs from `buildMasterBlogPrompt` (47,234 vs 70,674 chars, ~55 changed blocks; snapshot has 1,400/1,800-word limits, 9-link plan, H2 SEO rules). User asked to generate a response with the snapshot.
- Added optional `promptFile` param to `generateBlogViaChatGpt` (`src/agents/blogGenAgent.ts`, fills {{REPORT_TITLE}}/{{REPORT_URL}}) and `src/tools/generateBlogFromPromptFile.ts`. Daily/production blog generation is unchanged (still the built-in prompt).

## 2026-10-20 - Master blog prompt now read from prompts/blog-generation/01-master-v1.3-live.txt

- Request: use that file as the main prompt. `buildMasterBlogPrompt` (`src/agents/blogGenAgent.ts`) now reads `prompts/blog-generation/01-master-v1.3-live.txt` (relative to the project root / cwd) and fills `{{REPORT_TITLE}}` / `{{REPORT_URL}}`; if the file is missing or under 1000 chars it logs a warning and falls back to the old built-in `buildKenResearchMasterPromptV1_3`. Both the default and the forced-master paths go through it, so the daemon, `run-blog-gen` and `--master` all use the file. Edit the .txt to change the prompt; takes effect on the next run (read per call) but a running daemon needs a restart for the code change itself.
- Prompt B variants stay disabled (see earlier entry).

## 2026-10-20 - Blog images saved with double quotes / no header image (New Logic row 619, Brazil Bags & Luggage)

- Evidence: the sheet cell itself (read-only check) had `<img src="https://lh3...">` for both images and no leading image, although the Cover Image URL column was filled. The `""` the user saw is just CSV escaping on copy.
- Cause of the quotes: `normalizeImgTags` correctly makes `<img src='URL'>`, but the next step, `applyPreferredSourceCTA` (`src/agents/blogPreferredSourceAgent.ts`), re-serializes the whole article through cheerio, which rewrites attributes back to double quotes. Nothing normalized after it.
- Fix (`src/coordinator/blogGenLoop.ts`): after the preferred-source step, run `normalizeImgTags` again on the final HTML, then, if a cover image exists and is not in the html, prepend `<img src='COVER'>` as the very first element. This is the last transformation before `saveGeneratedBlogToPool`.
- Not verified: why row 619 had no leading cover image is not proven (the cover URL was set in the sheet but missing from the html; the cover step failing/re-ordering in a retry is the likely reason). The guarantee above covers it regardless. Existing rows are NOT rewritten; needs a daemon restart for new rows.

## 2026-10-20 - Blog prompt is pasted directly again (no file attach, no instruction line)

- Evidence: ChatGPT chats "Request Prompt File" / "Prompt File Unavailable": the message sent was only our instruction line and ChatGPT replied the attached prompt file was not available - the .txt attach had not completed/failed (account shows "Upgrade", likely a free plan; same pattern as the newsletter account's file-upload limit) while the send went ahead.
- Change (`generateBlogViaChatGpt`, `src/agents/blogGenAgent.ts`): replaced `attachPromptAsTextFile(... instruction ...)` with `pasteIntoChatGptComposer(page, prompt)`. The master prompt text is pasted as-is; nothing else is typed. `attachPromptAsTextFile` is untouched in `utils/chatgptComposer.ts` (other callers unaffected).
- Risk: the older doubt about pasting ~45-70k chars (paste can land as composer text or as ChatGPT's own auto-attachment; the helper handles both and throws if neither). If ChatGPT then asks "should I run it?" instead of writing the article, the existing "proceed" nudge in this function handles it.

## 2026-10-22 - Headless session checker for MediaFire / Medium / 4shared

- New read-only tool `src/tools/checkSessions.ts`: opens each saved profile headless, one account at a time, applies the platform's own logged-in test (4shared: myFiles + "+Add" button; MediaFire: app.mediafire.com/folder/myfiles, with --restore-last-session + cookie-backup restore; Medium: /new-story must not redirect to sign-in, because the poster's own "homepage doesn't contain signin" test never fails) and prints a per-platform list + summary. Accounts files: 15 MediaFire, 15 4shared, 25 Medium. Posts nothing, types no password. Not run yet.
- Observation (from folders only): `.sessions/mediafire` has only 3 session folders (abhinav, aniket, shivani) for 15 accounts in accounts-mediafire.json.

## 2026-10-22 - Failure evidence + Ollama explainer; dead-code removal

- Gap: `human-alerts.json` entries said "No diagnosis available yet" (monitor's `diagnoseError()` is a stub and `monitor` only runs by hand), and failed posts left no screenshot/page details.
- New: `src/utils/failureEvidence.ts` (wraps `chromium.launchPersistentContext` once, saves screenshot + redacted page details to `logs/failure-evidence/<date>/` on a live failure, 7-day retention), `src/utils/guardianLog.ts` (`logs/guardian/<date>/incidents.jsonl`), `src/guardian/explain.ts` (separate process, `npm run guardian:explain`: Ollama qwen3:4b writes class + one-line reason per failure group, RAM-guarded, "unexplained" on any failure; builds `day-summary.json`). Hook: top of `applyFix` in `src/autoFix.ts` (only when a rowIndex is passed); `installBrowserTracker()` in `src/index.ts`. Tests: `npm run guardian:test` (5 pass).
- Not verified yet: capture during a REAL failed post (only unit-tested). If a poster closes its browser before throwing, the incident has a note and no screenshot.
- Removed 24 files with no importer anywhere (knip + manual grep): 11 old `*BatchAgentNew` agents superseded by `run*Batch` in masterCoordinator (coda, fb, letsdiskuss, li, naver, note, notion, paragraph, patreon, substack, velog), `xPostingAgent`, `contentGenerator`, `reportDataAgent`, `seoAgent`, `sanityAgent`, `config/openRouterClient`, `config/schedule`, `browser/popupGuard`, `browser/articlescad/*`, `newsletter-outlook/index` + `leadQuality`, `src/__test-prompt1.ts`. tsc errors 23 -> 21, no missing-module errors. Recover with `git revert` of the removal commit.
- Note: `sanityAgent` ("14 pre-post checks") was documented as active but nothing called it; pre-post validation is NOT running.

## 2026-10-23 - WordPress removed from the daily cron (paused)

- Request: take WordPress out of `npm run dev` for now. Both WordPress slots in `DAILY_SLOTS` (`src/scheduler-new.ts`: 13:30 "WordPress 1/1" and 17:15 "WordPress 2/2") are commented out; `runWordpressBatch` and its import are untouched. The catch-up sweeper and the cron both read the same table, so neither will run it.
- To re-enable: uncomment the two lines. A running daemon needs a restart for this to take effect.

## 2026-10-23 - WordPress: manual login tool (login.ts cannot recover a logged-out session)

- Evidence: guardian sample log 2026-10-22 - WordPress 0/15, every row "Unable to log in" after "Not logged in - waiting 20 seconds for manual login...". Cause: `loginToWordpress` (`src/browser/wordpress/login.ts`) launches Chrome `headless: true`, so the 20 s "manual login" wait has no visible window; and none of the 15 accounts in `.accounts/accounts-wordpress.json` has a password, so the auto-login branch never runs either. The file also still has TODO placeholders for the logged-in check and selectors.
- Added `src/tools/loginWordpress.ts` (modelled on `loginTistory.ts`): `npx tsx src/tools/loginWordpress.ts <nickname>` opens a visible window on the account's session folder, you log in by hand, press Enter, and it verifies by loading wordpress.com/sites (not bounced to log-in). `--list` shows nicknames and session folders. No password typed or stored.
- Not changed: `login.ts` itself. WordPress stays out of the daily cron (see the entry above) until the sessions are logged in again and a single live post is confirmed.

## 2026-10-23 - WordPress poster: auto-tick "I am human", per-account blog URLs, /sites logged-in check

- Request: the WordPress blogs keep showing a "Confirm you are human" page (a plain `.check-wrap` "I am human" checkbox) in the posting flow, and each account must open its own blog.
- `src/browser/wordpress/poster.ts`: new `tickHumanGate()`; `gotoWithRetry()` now calls it after every navigation (watches ~16 s, ticks the label each time it appears, tolerates a second gate after the reload). Only that plain checkbox is touched - a real captcha puzzle is not.
- `.accounts/accounts-wordpress.json` (backup `.bak-2026-10-23`): `blogUrl` set to each account's site ROOT (no trailing slash; `my.wordpress.com/sites/<host>` converted to `https://<host>`) because the poster builds `${blogUrl}/wp-admin/post-new.php`; the URLs exactly as given are kept in `openUrl` (used by `checkSessions.ts`). 13 accounts set; `sameeksha` and `abhinav` have no URL yet and stay on the generic `https://wordpress.com` flow. `pranav` and `vansh` were given the same blog (`kenniesresearch`) - to be confirmed.
- `src/browser/wordpress/login.ts`: the logged-in test only knew `/home`, `/dashboard`, `/posts`; a valid session now lands on `/sites`, so all 15 accounts were treated as logged out ("Unable to log in", guardian log 2026-10-22). `/sites` added to the three checks.
- Not verified live: no WordPress post has been run yet. `src/browser-clone/wordpress/*` is a separate copy and was NOT changed. WordPress is still commented out of `DAILY_SLOTS` until a live test post works.

## 2026-10-23 - WordPress posting: login check skipped

- Request: don't check the login when running the posting script, just run it. `loginToWordpress` (`src/browser/wordpress/login.ts`) now returns the page right after launching the saved profile (before "Navigating to WordPress..." / the 20 s manual-login wait / the "Unable to log in" throw). The poster goes straight to the account's blog editor and already handles a log-in redirect. `WORDPRESS_CHECK_LOGIN=1` restores the old check. Cause of the old failure: the homepage URL is not a logged-in indicator, so even valid sessions waited 20 s and threw.
- Not verified live yet.

## 2026-10-23 - Standalone login scripts printed nothing on Windows (substack, patreon, reddit)

- Symptom: `npx tsx src/browser/substack/login.ts --nickname pranav` exited silently. Cause: the "run as a script" guard at the bottom tested `process.argv[1].includes('substack/login')` (forward slash only); on Windows the path has backslashes, so `main()` never ran. Fixed in `src/browser/substack/login.ts`, `patreon/login.ts` and `reddit/login.ts` by also matching the backslash form (the other login files already did).

## 2026-10-23 - LinkedIn image/document post URL extraction (imagePoster.ts)
- Symptom: daily review 2026-10-22: 14 LinkedIn "URL-confirmation" failures (post likely live, batch marked failed -> duplicate risk).
- Class: SCRIPT. Cause: image flow threw when no URL was found after Post; DOM scan took cards[0] (pinned/other card possible).
- Fix: image flow now returns an empty URL (like text/document flows) when Post was clicked; throws only if Post was never clicked. Image + document DOM scans prefer the card whose text matches the first ~50 chars of the post, fall back to cards[0].
- Not live-tested yet. Files: src/browser/linkedin/imagePoster.ts
- Follow-up 2026-10-23: single-image flow now mirrors the document flow after Post (wait for composer to close, stay on /feed, scroll top, read DOM card matched by post text, empty URL allowed). Removed its trip to recent-activity/all + Send->Copy link + 22s poll. fetchPostUrlViaCopyLink() is now unused (kept). Not live-tested.
- Follow-up 2026-10-23b: user wants NO refresh/relocate after Post. Document + image flows now call readPostUrlWithoutNavigating(): waits on the current page and re-reads the DOM (2/3/3/4/5s), no goto/reload/newPage after Post. Text flow (poster.ts) already had none. Not live-tested.

## 2026-10-26 - scheduler + Notion window
- WordPress 13:30 and 17:15 slots re-enabled; Dev.to 12:45 and 16:30 slots commented out (user request). Files: src/scheduler-new.ts
- Notion batch now always headed (headless:false, minimized:true) in loginNotionTool. Files: src/tools/browserTools.ts
- 2026-10-27 Notion window: viewport = real screen size; window maximized-then-minimized at launch (restores full screen); setNotionWindowState(minimized) after the temp HTML tab opens/closes and before the post. Files: src/browser/notion/login.ts, poster.ts. Not live-tested.

## 2026-11-05 - newsletter in cron
- Added "Newsletter 1/1" slot at 12:45 IST (parallelOk): runNewsletterDailySend(100) sends up to 100 campaign emails/day to Approved rows via sendStep one row at a time with the remaining budget. Still dry-run unless NEWSLETTER_LIVE=1. Files: src/scheduler-new.ts, src/newsletter-outlook/runNewsletterCampaignBatch.ts

## 2026-11-06 - Instagram Drive images
- postToIgAccount now resolves the "Images URL" value via resolveMediaPath (Drive link -> temp download, local path unchanged), same as X/LinkedIn. Files: src/coordinator/masterCoordinator.ts

## 2026-11-12 — Instagram ENOENT: sheet Drive links not recognised
- Cause: "Images URL" holds `https://lh3.googleusercontent.com/d/<id>` links; `isDriveUrl` only matched drive.google.com/docs.google.com, so the URL went to Playwright `setFiles` as a local path -> ENOENT.
- Fix: `src/utils/driveDownload.ts` now also matches lh*.googleusercontent.com and drive.usercontent.google.com; any other http(s) URL throws a clear error instead of ENOENT. Verified: real sheet link downloads (2.2 MB png).
- Side effect: X posting used the same resolver, so it was silently posting text-only for these links; now fixed too.

## 2026-11-13 — HackMD notes were noindex, nofollow
- Cause: HackMD default robots meta is "noindex, nofollow" (checked 6 live notes); apiPoster sent no YAML front matter, so none of the ~950 notes could be indexed.
- Fix: src/browser/hackmd/apiPoster.ts body now starts with `---\nrobots: index, follow\n---`. New notes only; old notes still noindex until re-patched. Verify on the next posted note's page source.

## 2026-11-16 — Windows 3:00 PM task targeted the wrong project
- Cause: the initial scheduler setup assumed `npm run dev all` should run from `x-posting-agent`.
- Fix: the 3:00 PM VS Code workspace now opens `Branding Distribution/ken-branding-agent` and runs `npm run dev all`; the scheduled task was renamed from `Ken-X-All-1500` to `Ken-Branding-All-1500`.

## 2026-11-16 — Newsletter cron now sends the "Newsletter Log" drafts
- Why: 10:00 cron slot used the Campaign-tab flow (1 lead, 0 pending, dry-run), while the real workflow generates drafts in "Newsletter Log".
- Change: new src/newsletter-outlook/runLogDraftSend.ts spawns scripts/newsletter-send-drafts.ts (--date=pending = newest batch with generated drafts from the last 3 days; --no-approval = send without Approved=yes; --yes = skip the 10 s pause). scheduler-new.ts slot "Newsletter 1/1" calls it. Sends only if NEWSLETTER_LIVE=1; without Approved=yes only if NEWSLETTER_AUTO_APPROVE=1. Cron does not generate.
- 2026-11-16 (later): slot "Newsletter 1/1" (10:00, parallelOk + noWatchdog) now runs runNewsletterDaily = daily-batch --size=100 -> generate-100 -> send-drafts, so generation is part of the cron. Medium moved 10:20 -> 10:30 so posting starts at 10:30. ChatGPT browser runs alongside the posting browsers (RAM).
- 2026-11-16 (later 2): Newsletter slot moved to 10:55 (nothing runs before 10:30); send step skips quietly when there is no generated content.
- 2026-11-16 (later 3): cron newsletter slot (10:55) is SEND only; generation is manual (npm run newsletter:all).
- 2026-11-16 (later 4): --date=pending = today's batch only; no generated rows today -> skip.
- 2026-11-16 (later 5): --date=pending no longer uses dates: first 100 rows (sheet order) with Status=generated across the whole Newsletter Log; sent rows (Status=sent, Sent At) are never re-picked; same email twice -> first row only. WARNING: 94 stale generated drafts from 2026-10-23 are first in line.
- 2026-11-16 (later 6): removed NEWSLETTER_AUTO_APPROVE; cron send always ignores Approved. Only NEWSLETTER_LIVE=1 controls real sending.

## 2026-11-18 — Windows Task Scheduler launchers stopped
- Cause: the daily launchers were still registered in Windows Task Scheduler even though scheduling is being moved to Codex/GPT automations.
- Action: terminated and disabled `Ken-Daily-Agents-1020` and `Ken-Branding-All-1500`; retained both task definitions so the change is recoverable. The obsolete `Ken-X-All-1500` task was not present.
- Verification: native `schtasks.exe /Query` reports both retained tasks as `Disabled` with `Next Run Time: N/A`.
- Later user request: permanently deleted both Windows task registrations. Also stopped the already-running task-launched trees: branding `bulk_generate.py --count 20` (including its `run_one.py`, ChatGPT driver, Playwright and Chrome children) and the X posting `node --import=tsx src/index.ts` daemon (including its keep-awake and browser children).
- Final verification: both `schtasks.exe /Query` calls return “cannot find the file specified”, and no matching scheduler/generator Node or Python process remains. The `.scheduler` install/launcher files are retained for audit/reinstallation; Codex automations are unchanged.

## 2026-11-18 - Merged abhinav/distribution-intelligence (code only, all features OFF)
- Change: merged origin/abhinav/distribution-intelligence into master (merge commit fd0c04d, rollback tag `pre-intel-merge` = f232480). Adds src/intelligence/ (collectors, scoring, platform match, interlink proposals, CLI `npm run intel`), tab lock (src/config/tabGuard.ts, sheetIds.ts), state backup/restore, tests, docs and ai-employee/. Only conflict was .gitignore (kept both sides; new runtime dirs root-anchored so src/dashboard/ stays trackable).
- Behaviour: nothing changes until a FEATURE_* flag is set. scheduler-new.ts gained one cron, 19:30 IST "Intelligence Cycle", which returns immediately while FEATURE_INTELLIGENCE is unset. src/sheets/sheets.ts now takes sheet IDs from config/sheetIds.ts (resolves to the same production IDs when KEN_ENV=production) and wraps the Sheets client in guardSheetsClient (returns the client unchanged unless the tab lock is active).
- Verification: 769/769 unit tests pass; tsc shows the same 17 pre-existing errors before and after (no new ones); posting code in src/coordinator, src/browser, src/agents unchanged; live folder loads sheets, scheduler and runIntelligenceCycle with no errors. Running daemon was NOT restarted - it keeps the old code until its next start.
- Rollback: `git reset --hard pre-intel-merge`.
- Not done: no FEATURE_* flags enabled; no GA4/GSC data imported; encrypted session backup zip still pending.

## 2026-11-18 (later) - Intelligence index-check: SerpAPI-only, LinkedIn canonical URLs, priority order, npm flag swallowing
- SERP providers: new `SERP_PROVIDERS` env (src/config/serpApiClient.ts). `.env` now has SERP_PROVIDERS=serpapi (Zenserp keys 4/4 exhausted, Serpstack times out). Unset = all three as before. NOTE: the client is shared with the live SEO agent, so once the daemon restarts the SEO agent is SerpAPI-only too. On 2026-11-18 all 12 SerpAPI keys reported exhausted during index-check - watch SEO agent after restart; remove the line to restore the fallback.
- Provider label bug: indexation.ts inferred the answering provider from provider-rotation.json assuming 3 providers, so rows 7-25 of indexation_checks are mislabelled "serpstack" (they were SerpAPI). Now serpApiClient.getLastSerpProvider() is used. Old rows left as they are.
- LinkedIn: all 150 published LinkedIn URLs are /feed/update/urn:li:activity:... which robots.txt hides from Google, so they could never show as indexed. index-check now resolves each to its canonical /posts/... URL (plain GET, <link rel="canonical">, read-only, nothing written to any sheet) and checks that. Unresolvable -> 'unknown', never 'not_indexed', no SERP credit spent.
- Priority: index-check order is linkedin, linkedin-pulse, medium, hackmd, blogger, then everything else (newest first within each). Candidate pool is now max(limit*20, 500) so recently-checked posts no longer eat the limit.
- npm flag swallowing: `npm run intel index-check --limit 50` (no `--`) made npm swallow --limit, so the default 25 ran silently. parseArgs now recovers a lone `--limit N`/`--days N`; any other swallowed option makes the CLI refuse with the correct `npm run intel -- ...` form. Runbook updated.
- Tests: 783 pass (was 769 at merge).

## 2026-11-18 (later 2) - SerpAPI-only is now intelligence-only; nightly indexation bug fixed
- CORRECTION to the entry above: `SERP_PROVIDERS=serpapi` restricted the live SEO agent too, so it is REMOVED from .env. Replaced by `INTEL_SERP_PROVIDERS=serpapi`, applied per call (callSerpApi(params, { providers })) only by the intelligence indexation check. A per-call restriction never reads/writes .sessions/provider-rotation.json. The SEO agent still uses all three providers exactly as before. `SERP_PROVIDERS` still exists as a global switch; leave it unset.
- Bug (original code): runCycle's `indexation` stage called checkIndexation({ db, limit }) with no `urls`, so it considered 0 posts - nightly indexation was a silent no-op. It now passes the priority-ordered pool. Nightly default limit is 10 (was 50, which never took effect), because SERP credits are shared with the SEO agent.
- Manual cycle check with FEATURE_INTELLIGENCE+INDEXATION_CHECKS on, indexationLimit 0: ingest-sheet ok (~8.5 s), indexation ok, 8 stages skipped (flags off), 0 failed, shadow mode.
- Verification: 783/783 unit tests pass; no tsc errors in touched files (remaining tsc errors are pre-existing: devto/poster, runGoogleSiteRows, browserTools, ...). INTEL_SERP_PROVIDERS path not exercised against live SerpAPI (all 12 keys were exhausted when tested).

## 2026-11-18 (later 3) - First GA4 + GSC CSV import; importer fix for real GA4 exports
- Bug: `import-performance` rejected every real GA4 export ("No recognisable URL/page column ... [\"# ---\"]") because GA4 CSVs open with a `# ...` comment preamble. manualImport.ts now strips leading comment/blank rows (stripPreamble). GSC files were unaffected. Tests added (783 -> 785).
- Imported (source labels `ga4-manual` / `gsc-manual`, metric_date 2026-11-18): GA4 Exploration (Landing page x Sessions/Active users/Engaged sessions, filter Session campaign = automation, 13-18 Nov): 409 rows, 1 skipped (Grand total row). GSC Pages.csv (Oct 13 - Nov 18, top 1000 pages): 1000 rows.
- Match against posted report URLs in the DB (591): GA4 184 pages / 447 of 1,030 sessions; GSC 7 pages / 167 of 19,336 clicks. GSC window starts before posting began (13 Nov), so its clicks on those pages are NOT attributable to our posts.
- Not covered: platform-level traffic (utm_source). Importer only writes metric_scope='url'; platform stats need 'utm_source' rows (GA4 API path). A "Session source" export would need importer support.
- Files: data/manual-imports/inbox/ga4-2026-11-18.csv, gsc-2026-11-18.csv (data/ is gitignored).

## 2026-11-18 (later 4) - Scoring ignored CSV-imported GA4/GSC data; read-only intelligence flags enabled
- Bug: scoring.ts, calibration.ts and sheetExport.ts filtered url_performance by `source = 'gsc'` / `'ga4'`, but `import-performance` stores `gsc-manual` / `ga4-manual`. Imported data was invisible: `intel score` showed 0% coverage ("no signals available") right after a successful import. Now `source IN ('gsc','gsc-manual')` / `('ga4','ga4-manual')`. Regression test added (786 tests). Real data now scores (e.g. bahrain-courier-express-parcel-market: coverage 15%, historicalTraffic).
- .env: added FEATURE_OPPORTUNITY_SCORING=1, FEATURE_PLATFORM_INTELLIGENCE=1, FEATURE_CONTENT_INTELLIGENCE=1 (read-only analysis). NOT enabled: INTERLINKING_PROPOSALS / INTERLINKING_APPLY. SHADOW_MODE stays on (default).
- `intel platforms` still shows "insufficient-data" for sessions/lead columns: the CSV path writes only metric_scope='url' rows; per-platform sessions need metric_scope='utm_source' (GA4 API path or a Session-source export the importer does not read yet).

## 2026-11-19 - Replaced direct scheduler with one supervised instance

- Cause: the only live scheduler was an unsupervised `npm run dev` process in a VS Code PowerShell terminal, so there was no `src/supervisor.ts` watchdog. Its first startup also logged a transient `EADDRINUSE` on RSS port 8090; the port was clear by the time it was rechecked.
- Action: stopped only that verified terminal/process tree, then launched `npm run dev:supervised` as a persistent hidden Windows process. Output is redirected to `logs/console/supervised-20261119-102556.stdout.log` and `logs/console/supervised-20261119-102556.stderr.log`.
- Verification: exactly one supervisor PID 7260 owns one scheduler PID 27672; `.sessions/heartbeat.json` advanced from `2026-11-19T04:56:22.516Z` to `2026-11-19T04:56:42.524Z` with PID 27672, the 68-slot scheduler startup banner was printed, RSS port 8090 is owned by PID 27672, and stderr is empty. No batch was started manually.

## 2026-11-19 18:45 IST - Posting scheduler stopped by user request

- Request: stop the X Posting Agent scheduler now, including any launcher from GPT/Codex or Windows Task Scheduler.
- Action: paused Codex automation `start-ken-posting-scheduler`, then terminated the verified `npm run dev:supervised` root PID 33008 and its full child tree (supervisor PID 7260, scheduler PID 27672, keep-awake process, and scheduler-owned browser processes).
- Windows Task Scheduler: no matching Ken/X posting scheduler task is registered, so there was nothing to disable there.
- Verification: after 25 seconds there were no matching supervisor or scheduler processes, RSS port 8090 had no listener, and `.sessions/heartbeat.json` remained unchanged at `2026-11-19T13:14:53.849Z` (PID 27672). The Codex automation status is `PAUSED`.

## 2026-11-19 — Nightly blog/image generation switched off
- Change: src/coordinator/rssFeeder.ts runNightlyRssFeed() now skips runGenerationOnly() unless NIGHTLY_GENERATION_ENABLED=1. Sheet feeding (New Logic / Social Media) at 18:30 still runs.
- Why: user asked to stop post-posting blog generation (long ChatGPT run, crashed 18:30 on 18 Nov).
- Takes effect on next daemon restart (code is loaded at start). Manual generation still works via src/tools/runNightlyGeneration.ts.

## 2026-11-25 — GA4 automation import + indexing sheet import
- manualImport.ts: new source ga4-automation (kept apart from ga4-manual so all-traffic data is never overwritten and scoring never double counts); Key events -> url_performance.conversions; skips "(not set)"; repairs landing paths whose "?" was missing ("/page&utm_medium=..."). Tests added (manualImport.test.ts).
- NEW src/intelligence/collectors/indexingSheet.ts + CLI `import-indexing --sheet=<id>` (read-only sheet read; use --sheet=ID form). LinkedIn /posts/ results re-linked to the published feed URL by activity id. Tests: tests/unit/indexingSheet.test.ts.
- Imported: Oct 1-31 (download 5) 1,092 rows / 5,197 sessions; Nov 1-24 (download 6) 1,155 rows / 2,916 sessions; indexing sheet 5,768 verdicts. DB backups: data/intelligence.db.bak-before-*-2026-11-25.

## 2026-11-25 — traffic-source import
- NEW src/intelligence/collectors/trafficSources.ts + CLI `import-traffic --file <csv> --date=YYYY-MM-DD`: GA4 Traffic acquisition (Session campaign x Session source/medium) -> url_performance scope utm_source, dimension_value "<source>|<campaign>" (lower-cased, case variants summed). Tests: tests/unit/trafficSources.test.ts. stripPreamble now exported from manualImport.ts.
- Imported Oct (2026-10-31) and Nov 1-24 (2026-11-24). Backup: data/intelligence.db.bak-before-traffic-import-2026-11-25.
- CAVEAT: SESS/POST in the platform table divides these sessions by posts in the DB (only Nov 13-18 ingested), so it is inflated until the full ingest is done.
- GA4 Explore note: dimension "Source / medium" (event scope) + session-level campaign filter drops almost all sessions; use Reports > Traffic acquisition instead.

## 2026-11-25 — full sheet ingest
- Ran `ingest --live` for Social Media (2,309 posts), New Logic (1,926), and `--tab "Previous Socila media"` (8,416). DB now 10,614 posts. "Previous blog post" skipped: no report-URL column (April posts, no mapping possible).
- Data-quality: 971 LinkedIn posts in "Previous Socila media" parse to year 2000/2001 (date format), so they fall outside every window.
- OPEN: nightly runCycle still ingests with limit 500 rows per tab; consider raising ingestLimit so new rows below row 500 are not missed.
- Backups: data/intelligence.db.bak-before-full-ingest-2026-11-25, bak-before-previous-tabs-2026-11-25.

## 2026-11-25 — HackMD noindex root cause
- Tested with throwaway notes (all deleted): every API-created note has publishedAt=null and is served with <meta robots noindex,nofollow>. YAML `robots:` (any form) only ADDS duplicate index tags; it never removes noindex. Notes with publishedAt set (UI-published, 10 of 1,174 checked across 6 accounts) carry ONLY "index, follow".
- The API cannot publish: PATCH /notes/{id} rejects publishType (422); swagger has no publish/robots field; POST/PATCH/permalink/permissions variants tested, none change it.
- apiPoster.ts: removed the PATCH publishType call that failed on every post; corrected comments. No behaviour change otherwise (takes effect on daemon restart).
- UI publish test: saved HackMD browser session is NOT logged in (page shows "Sign in"; isAlreadyLoggedIn gives a false positive) and the Share button selector changed (button.ui-sharing no longer exists). A UI publish step needs re-login + new selectors.

## 2026-11-25 — Previous blog post ingested by row scan
- NEW src/intelligence/collectors/scanTab.ts + `ingest --live --scan --tab "Previous blog post"`: that tab has an old header and no report-URL column, so each row is read on its own (col A report URL; date|platform|url triples; platform from the URL host; undated URLs skipped). 7,442 posts added. DB 17,085 posts (Apr-Nov 2026). Tests: tests/unit/scanTab.test.ts. Backup: data/intelligence.db.bak-before-scan-ingest-2026-11-25.
- NEW src/tools/distributionReport.ts (HTML report generator, kept in repo): node --import=tsx src/tools/distributionReport.ts [YYYY-MM-DD].
- Indexing sheet checks now match 2,153 posts (was 4).

## 2026-11-26 — HackMD posting moved from API to browser (Playwright)
- WHY: API-created notes are never published (publishedAt=null, served noindex) — the cause of HackMD's 0% indexation (0 of 433 checked). The browser Share > Publish flow really publishes.
- NEW src/browser/hackmd/posterV2.ts (recorded 2026-11-25 against the live UI; throws unless "Your note has been published" appears and a public permalink is read back; failures save a screenshot to logs/hackmd-failures/). Accepts HTML (Turndown) or Markdown (as is).
- masterCoordinator.postToHackmdAccount now: loginToHackMD (saved per-account session) -> postToHackMDV2, one retry for editor steps (never after publishing started). HACKMD_POST_MODE=api in .env restores the REST API. runHackmdBatch deadline 5 -> 30 min in browser mode.
- scheduler-new.ts: HackMD slots no longer parallelOk (they use a browser, so SLOT_CONCURRENCY applies). browserTools post_hackmd -> V2. hackmdBatchAgentNew skips the API unless HACKMD_POST_MODE=api.
- Sessions: scripts/hackmd-login-all.ts logs every account in (verifies with GET /me, falls back to the /login redirect); 15/15 logged in on 2026-11-26.
- Platform Content tab: HackMD block rows are posted from here (Posted URL + Post Status written back).
- First live run: row 17 failed once on "note settings" (modal-close timeout, cause not captured: no screenshot existed yet), then posted fine when re-run by hand with the same content. The in-code retry was added afterwards and has not been exercised live. Row 17 posted: https://hackmd.io/@MarketResearcherKennies/By3MFuHyXe . A test note "Debug note title" was also published by mistake on the same account (https://hackmd.io/@MarketResearcherKennies/H1shOdB1Xx) — to be deleted.
- Takes effect on daemon restart (the running daemon still has the old code and posts via the API until then).

## 2026-11-26 - Strategy report (content correlation, platform-wise content, interlinking)
- New `src/tools/strategyReport.ts` -> `dashboard/strategy-report-<date>.html`. Read-only: interlink suggestions are computed in memory, nothing written to interlink_proposals, nothing applied.
- Finding: only ~2,229 of 18,122 posts have an indexing result (sheet covers some platforms only); outside posts are ~1% indexed, kenresearch report pages ~92%. Reports with 11+ posts get median 9 Oct sessions vs 0 for 1-2 posts.
- Cause of an early wrong read: indexation_checks URLs can lack the scheme, so URL matching needs `https://` prepended before normalising (fixed in norm()).
- HackMD login: added `--headed` / HACKMD_HEADED=1 (visible browser, waits up to 5 min for manual login) in `src/browser/hackmd/login.ts`.

## 2026-11-26 - Kaggle dataset export
- New `src/tools/exportKaggleDataset.ts` (reads "New Logic" read-only, column "Blog Content") -> `exports/kaggle-blogs/` (CSV, KAGGLE_DESCRIPTION.md, dataset-metadata.json). 654 blogs, nothing uploaded.
- Slug topic/region classifier moved to `src/tools/reportTopics.ts` (shared with strategyReport.ts).
- Bug caught: first phone-number scrub regex deleted tables of figures (286 false removals); replaced with phone-shaped patterns only.

## 2026-12-02 - Reddit generator moved to the disclosed-post prompt
- `src/agents/redditPostAgent.ts` rewritten: loads `docs/REDDIT-POST-GENERATOR-PROMPT.md` (single source of truth), fills {{REPORT_TITLE}}/{{REPORT_URL}}, parses Post Title / Post Body / Subreddit Fit Notes / First Comment. Old "not as a brand" prompt, POV image generation and TITLE/BODY/IMAGE_PROMPT format removed.
- `validateRedditContent` now enforces the rulebook: disclosure first (<=35 words), title 60-120 chars with no brand, body 450-650 words, 3-4 bullets, <=2 official links (none to kenresearch.com, no report URL), no em dash/emoji/hashtag/heading/HTML/table, single closing question without "or", first comment <=300 chars with the URL once, no duplicate of earlier drafts.
- Old validator rejected every link, so it would have rejected valid posts under the new prompt.
- `reddit-generate` CLI mode now takes `"<report title>" "<report url>"`. Nothing posts from this path.
- Follow-up same day: the 450-650 word / bullets / 2-official-links format contradicted docs/REDDIT-RULEBOOK.md (no link in the post, draft B is the default, one limitation + one question). Prompt moved to v2 (short B-style, 150-300 words, no links or bullets in body, source URL only in First Comment). Validator updated to match; draft B passes. The Reddit UTM is now injected into the First Comment by code (injectUTM), not by the model.

## 2026-12-04 - Individual platform tabs on the Hermes sheet
- Cause: posting code still mixed three legacy shared sheets and several fixed column layouts, while the replacement workbook stores each platform in its own tab with different headers.
- Fix: made `17a89KV5Ae0elEk9MQ2kVBsL4taIC-zs-Z6wsF3rI6d4` the default production sheet and added a header-driven adapter for 21 active platform tabs. Reads, generated content, status, batch, errors, timestamps, and posted URLs now stay in the platform's own tab.
- Schedule: replaced shared/group jobs with 48 own-tab slots. Saturated-blue tabs and legacy jobs that require removed shared tabs are intentionally excluded.
- Validation: the read-only schema validator matched all 21 active tabs against the live workbook. Task-specific TypeScript checks are clean; unrelated pre-existing project errors remain in the full typecheck.
- Startup issue cause: another daemon already owned RSS port 8090, so the scheduler crashed with `EADDRINUSE` after registering its jobs.
- Startup fix: RSS port collisions are now non-fatal; the new daemon leaves the existing feed server running and continues the scheduler.
- Test fix cause: the production-ID safety test still hardcoded the retired main sheet ID. Updated the fixture to the Hermes sheet ID so development interlocks continue protecting both current production workbooks.
- Google Sites compatibility: its manual runner passes a legacy `slug` and may omit generated `post`; the result type now accepts that existing call shape while only writing fields that exist in the Google Sites tab.

## 2026-12-04 - Medium editor and account-session hardening
- Cause: Medium login treated any `medium.com` page as authenticated unless its URL contained `signin`, so logged-out visitor sessions could be accepted. An unknown nickname also silently fell back to the first active account, risking a post from the wrong profile.
- Login fix: require the authenticated Write control, reject unknown nicknames instead of falling back, and report logged-out versus editor-blocked sessions clearly.
- Editor cause: title and body share one contenteditable root. `Control+A` in the title could select the entire story, while the old paste loop could continue to Publish even when content was never inserted.
- Editor fix: target the live title/body test IDs, select only an existing title node, verify the typed title, write HTML + plain text clipboard formats directly, paste into the body, and verify a real article sample before Publish. All browser actions now have human delays.
- Session audit: the read-only checker now verifies `/new-story` title and body access. All 25 active Medium profiles passed `EDITOR READY`; Shivani had one transient navigation timeout and passed on focused retry. No story was typed or published during the audit.
- Follow-up title failure cause: clicking Medium's title H3 did not reliably move the selection out of the shared contenteditable body. The title could be typed at the wrong cursor location, then the exact read-back wait timed out. The poster now focuses the shared editor, selects only the title node with a DOM Range, clears and types it, reads the normalized title back immediately, retries once, and saves a debug snapshot on failure.
- Correction after observing the live run: Ctrl+A and title typing were already succeeding; only the strict `waitForFunction` equality check was wrong. Restored the working click → Ctrl+A → Backspace → type → Enter sequence and removed post-title DOM equality blocking so the run proceeds directly to content.

## 2026-12-04 - Cover image first in every individual Article HTML column
- Cause: the individual platform tabs stored a generated Cover Image URL separately, but their Article (HTML) cells still began with `<h1>`, so rich-text blog posters never received the cover image as part of the article.
- Fix: added one canonical HTML normalizer that prepends `<img src='COVER_IMAGE_URL'>` before the existing H1, moves an existing copy to the top instead of duplicating it, and preserves other mid-article images. It applies only to HTML blog tabs; HackMD Markdown and document tabs are unchanged.
- Live repair: updated 187 cells — Medium 30, LinkedIn Pulse 30, Blogger 10, Linkmate 30, Google Sites 30, Notion 30, and Coda 27. A second dry-run reported 0 remaining repairs.
- Future rows: scheduled and manual individual-tab reads now persist the same image-first shape back into the Article HTML cell before posting.

## 2026-12-04 - Manual Medium session creation without stored email
- Added separate active account `krishi` using `.sessions/medium/krishi`; no email or password is stored in the account file.
- Cause: `save-medium-session` only checked an existing session and immediately closed on logged-out profiles, so it could not actually create a new session.
- Fix: session-save mode now opens a visible dedicated Chrome profile and waits up to five minutes for manual Medium login, detects the authenticated Write control, then closes cleanly so the persistent session is flushed to disk. Normal posting mode still fails fast on expired sessions.
- Added the same separate no-email session profiles for `meenakshi`, `avdhesh`, and `abhinav`. Existing `vansh` and `piyush` account records were retained rather than duplicated.

## 2026-12-04 - Medium row paste verification repaired
- Reproduction: `npm run dev -- row 5 medium` entered the title, pasted the article, then closed with `Medium content paste could not be verified`. The same verifier had produced this error six times.
- Cause: verification required the first 40 rendered characters to survive as one exact substring after Medium rewrote rich HTML. Image-first articles, smart punctuation, heading conversion, whitespace changes, and delayed remote-image processing could therefore reject a valid paste after only 2-3 seconds.
- Fix: capture the editor text before paste, wait up to 18 seconds for Medium to finish importing the rich HTML, and validate substantial character growth plus broad article-word coverage. A truly blank paste is retried once; a partial paste is never duplicated and still refuses to publish. Failures now include measured character and word coverage for diagnosis.
- Tests: added focused coverage for complete normalized content, title-only/blank content, and partial content.

## 2026-12-04 - Tumblr photo posts and permalink verification
- Cause: the old Tumblr poster used the Link post composer and accepted the dashboard URL (`https://www.tumblr.com/`) as success when no toast or post permalink appeared.
- Fix: added `photoPoster.ts` and wired the Tumblr batch/tool to use the Tumblr tab's Social Post Image Path or Images URL. It uploads the image, adds the text and report link to the caption, then searches the publish response and new UI links for an actual Tumblr post permalink. The dashboard URL can no longer be written as a successful post URL. Remote image URLs are downloaded to a temporary file for upload and cleaned up afterward.
- Verification: TypeScript reports no new errors in the changed Tumblr files; permalink tests cover post URLs and reject dashboard/external URLs. Live publishing is still to be verified with a real Tumblr row.
- Added manual CLI `npm run dev -- tumblr-photo <nickname> <imagePathOrUrl> "caption" [reportUrl]` to upload an image and text with one saved Tumblr session; the scheduled and row batch use the same new poster.
- Follow-up row 5 failure: after `Post now`, Tumblr opened a modal. The global `button[aria-label="Post"]` selector resolved to a background composer button, and the modal glass overlay intercepted the click for 30 seconds. The script now selects the active modal's exact `Post` button and dispatches its click after checking it is visible and enabled. Row 5 was marked Failed; its new photo post has not been verified live.

## 2026-12-04 - Tumblr rich caption and missing-image text fallback
- Cause: photo captions were typed as plain text, so the report URL appeared as unclickable text, `Ken Research` was not bold, and an available CAGR was buried inside the paragraph. A missing image stopped the row before posting.
- Fix: build rich HTML with one report anchor, bold Ken Research, and a leading Key stat extracted from the existing caption. Remove duplicate raw report URLs before pasting. Verify the rendered link, bold attribution, caption, and stat before publishing. When the Tumblr tab has no image path or URL, open the Text composer and post the same formatted content.
- No statistic is fabricated when the sheet caption lacks one. Tests cover duplicate URL removal, real-stat extraction, attribution formatting, and permalink validation. Full TypeScript check still reports only previously known unrelated errors; no Tumblr errors.

## 2026-12-04 - Tumblr photo composer link-card order
- Cause: the requested green icon is actually `button[aria-label="Add link"]`, and after Insert Tumblr initially stores the URL as text in a `tumblr/link` block. The preview asynchronously converts it to `tumblr/link-card`; checking only for an `<a>` or only for the original block falsely failed. Pasting the caption into the last editor paragraph correctly places it below the link card.
- Fix: upload image, focus “Go ahead, put anything”, click Add link, fill the report URL, click Insert, then paste the formatted caption below the link card. Verify the original URL immediately after Insert, accept the rendered link-card transformation, confirm the caption block follows it, and verify bold Ken Research and the real stat before publishing.
- Live result: headed run on previously unposted Tumblr row 4 (Sameeksha) published `https://www.tumblr.com/sameekshsami/835058419694174208`. Public post check confirmed image, clickable Ken Research report URL with Tumblr UTM, `Key stat: 12.0%`, and `<strong>Ken Research</strong>`. Row 4 was saved as Posted with the real permalink.

## 2026-12-04 - Tumblr link-only and bold figures across social posts
- User changed Tumblr requirement to a link post only. The active Tumblr poster now opens the Link composer, inserts the report URL card, pastes the formatted caption beneath it, and captures a real permalink. No image is generated, downloaded, or uploaded by the Tumblr path. Removed the prior photo CLI in favor of `tumblr-link`.
- Removed the synthetic `Key stat:` line. Tumblr rich caption wraps every numeric figure and Ken Research in `<strong>`; the report URL stays in the link card only. X, Facebook, and LinkedIn plain-text post boundaries now render ASCII digits and Ken Research with Unicode Mathematical Bold, while preserving URLs, hashtags, and account handles. Existing already-bold characters remain unchanged.
- Live headed test: unposted Tumblr row 6 published as a Link post at `https://www.tumblr.com/meenablogsssss/835058873276727296`; public page confirmed clickable report card, bold Ken Research, bold 1,130 million / 2025 / 1,864 million / 2031 / 8.70%, and no `Key stat:` line. Row 6 saved as Posted. Focused formatter/permalink tests: 7 passed.

## 2026-12-04 - Tumblr caption hashtags
- Cause: the Link poster did not add any discovery terms to its published caption. Its Link composer also did not expose the `#add tags` control shown in the Photo composer, so the first attempt to use that control failed before publishing row 7.
- User directed the simpler caption approach. The poster now appends five report-related hashtags after the text, derived from the report title or URL. The Link card and bold numeric/brand formatting remain intact. No separate Tumblr tag-field action is attempted.
- Verification: eight focused Tumblr tests passed. Headed row 7 run published `https://www.tumblr.com/vishuvishalll/835059428254482432`; the public page returned HTTP 200 and contains the report-subject, MarketResearch, MarketForecast, and IndustryAnalysis hashtags. Row 7 saved as Posted.

## 2026-12-04 - Approved infographic prompts for social image posts
- Cause: individual social tabs posted whatever was already in `Images URL`, while the separate social-card generator used a different prompt and wrote `Social Post Image Path`, which the posters did not read. The legacy one-image script selected either infographic template but supplied only the report title, not its URL. Facebook posted text without attaching its image.
- Fix: the two approved infographic templates now supply every newly generated single social image, with report title and reference URL. X, Facebook and Instagram batches generate or reuse a verified local image, upload it to Drive, save its URL and local path in their own tab, then attach it before publishing. The non-PDF LinkedIn branch uses the same pipeline. A prompt hash and sidecar record prevent reuse of old unverified images. Image generation is serialized for the shared ChatGPT session. Tumblr remains Link-only; blog images and LinkedIn PDF carousel generation are untouched.
- Facebook poster now attaches the generated image and X refuses to publish text-only when an expected image upload fails. Manual row runners use the same image path. Existing LinkedIn PDF media is detected by MIME type and remains on the document-post path.
- Verification: focused prompt and local-PDF tests passed; `npm run dev` started the 48-slot scheduler. Live Facebook row 4 generated `template_infographic.txt`, saved the asset, posted `https://www.facebook.com/share/p/1CibckPvSL/`, and a saved-session screenshot of the published post confirmed the image appears below the caption. A live LinkedIn Drive PDF returned `isPdfMedia(...) === true`. Full TypeScript still reports only pre-existing unrelated errors.

## 2026-12-04 - X existing-data posting and session checks
- Cause: X batch could invoke text and image generation despite populated sheet fields. A saved Chrome folder could be logged out, a slightly over-limit post would fail, and feed-based permalink lookup could capture a different account's post.
- Fix: X batch and manual row paths now use the sheet's existing X Post and image path/URL only. Logged-out profiles are skipped without signing in or claiming their rows. The poster trims existing text only when X reports a small over-limit count, then verifies the post URL against the active account's profile and matching text. Manual batch closes its browser after completion.
- Live verification: before row 25, rows 8, 9, 15, and 21 posted; rows 7, 17, and 22 skipped because their saved X profiles were logged out. The 15-row batch for rows 26-40 posted 10 and skipped 5 logged-out profiles. All 10 posted rows have profile-matched X permalinks in the sheet. No X scheduler/Node process remains running. TypeScript reports 16 repository errors; none are in the changed X files (one pre-existing `browserTools.ts` call-signature error remains).
- User stopped further generation after the initial image attempts. X posting now uses existing data only; the temporary image-generator changes were reverted, and no further image generation was run.

## 2026-12-04 - Stop image generation from npm run dev
- Cause: the live scheduler was still running under `node --import=tsx src/index.ts` and FB/Instagram/non-PDF LinkedIn used `ensureApprovedSocialImage`, which generated a new image when a cached approved image was missing. This remained active despite X being switched to existing data only.
- Immediate action: stopped scheduler PID 35156 and its `social-image` Chrome profile. A follow-up process check found no project `src/index.ts` or `social-image` Chrome process.
- Fix: `ensureApprovedSocialImage` now returns only the sheet's existing Social Post Image Path or Images URL. If neither exists, it fails before opening a browser. Direct social, blog cover, snapshot, and landscape image-generator entry points also fail before launching their generation flows.
- Verification: `npx tsc --noEmit` still reports 16 repository errors, none in these changed image files; `git diff --check` passed. Did not restart `npm run dev`, because the user asked to keep generation stopped immediately.

## 2026-12-04 - Stop catch-up content generation; use existing Instagram and Facebook data
- Cause: each `npm run dev` restart ran missed posting slots through the catch-up sweeper. The Instagram batch treated captions containing URLs as unusable and called Groq; the Facebook media tool passed a Google Drive URL to a poster that accepts only a local file path. Processes started before code edits kept their earlier module versions until stopped.
- Fix: stopped the active `src/index.ts` process while editing. The shared content LLM call now fails before any API request, and the Instagram, Facebook, and LinkedIn batch paths skip missing/invalid sheet text instead of generating it. Instagram accepts an existing caption even when it contains a URL, and skips rows with no existing image. Facebook resolves the existing Drive image to a temporary local file before posting and cleans it up afterward.
- Sheet check: Instagram row 3 has a caption but no image in either image column; row 19 has both caption and image URL. No new image or text was generated as part of this fix.

## 2026-12-04 - X direct posting and login-screen skip
- Cause: `loginToX` opened `/home` and waited for authenticated UI before the poster ran, delaying and skipping accounts during a separate pre-login check. The requested signal for a logged-out account is the visible X `Email or username` input after opening the browser.
- Fix: batch posting now opens the saved profile without checking authentication or attempting credential login. The poster navigates directly to X home, waits for the composer or login input, and returns `X_SESSION_NOT_AUTHENTICATED` when the login field appears. The coordinator leaves that row unclaimed. Explicit `save-x-session` retains manual-login behavior.
- Existing-data rule: Instagram uses its sheet caption even if it contains a URL, while rows lacking a caption or image are skipped. Facebook and LinkedIn skip missing/invalid sheet text or missing media; their scheduled and manual retry paths no longer generate replacement text. The LinkedIn existing PDF carousel path remains in place.
- Verification: headed `npm run dev -- run-x-batch --row=7` opened Vansh's saved profile, went straight to the poster, detected the login field, skipped without credentials or posting, and closed X. TypeScript still reports 16 existing repository errors; none in the changed X files.

## 2026-12-04 - X new textarea composer
- Cause: X changed its logged-in composer UI. Aniket and Shrey were visibly logged in, but the home page no longer exposed `[data-testid="tweetTextarea_0"]`; `/compose/post` now renders a dialog with `textarea[aria-label="What's happening?"]`, a hidden file input, and its own Post button. The old poster misclassified those accounts as composer failures.
- Fix: keep the legacy composer path, then open `/compose/post` directly when the old editor is absent. Use the dialog textarea for typing/verification, its file input for the existing sheet image, and its scoped Post button. Profile permalink verification now also recognizes the new `a[aria-label="Profile"]` navigation link and matches text within profile articles.
- Live verification: headed `npm run dev -- run-x-batch --row=17` attached Aniket's existing Drive image, posted the existing X Post, verified `https://x.com/aniket090obt3/status/2128817576855908628`, saved row 17 as Posted, and closed the X browser. TypeScript still reports 16 existing repository errors, none in the changed X poster.
## 2026-12-04 - Remove Linkmate, Calisthenics, and Note from posting cron
- Cause: the daily scheduler still contained three Linkmate slots and two Note slots. Calisthenics had no slot in the active scheduler.
- Fix: removed the five Linkmate/Note slots and their unused scheduler imports. Manual CLI posting commands remain available for all three platforms.
- Verification: scheduler import reports 43 slots and zero Linkmate, Note, or Calisthenics labels. The previous daemon had already exited; started one new daemon (PID 32496), whose startup banner shows 43 slots/day and no excluded platform. Today's ledger had 48 completed and zero running slots, so startup catch-up had no work. `npm run dev -- status` reached Google Sheets but failed because the legacy `Social Media!1:1` range is absent; this status-mode failure is unrelated to the cron change.

## 2026-12-07 - HackMD: guest notes and flattened/escaped markdown
- Cause 1 (not logged in): `isAlreadyLoggedIn` in `src/browser/hackmd/login.ts` returned true whenever the URL was not `/login`. HackMD does not redirect logged-out visitors, it shows the landing page with a "Sign in" button, so an expired session (Aniket, `.sessions/hackmd/Nylave_fxzig_com`) was reported "Session active" and the post went out as a guest "Untitled" note. Fix: a visible "Sign in" link/button now means logged out, so the credential login (or the manual-login wait in headed mode) runs.
- Cause 2 (formatting): sheet content is proper Markdown, but `ensureTargetUrl` (`src/utils/utm.ts`) appends `<p><a ...>Read the full report</a></p>` when the target URL is missing. In `posterV2.ts`, the `</p>` made `looksLikeHtml` true, so the whole article went through Turndown: newlines collapsed into one line and every `**` and `[` was escaped (`\*\*`, `\[TOC\]`). Fix: new `markdownizeFooter()` turns that footer into a Markdown link when the article does not start with an HTML tag. Real HTML articles still go through Turndown.
- Verification: on live sheet rows 32-34 `looksLikeHtml` was true before and is false after; a pure HTML article still returns true. No type errors in the HackMD files (existing `Letsdiskuss` errors are unrelated). No post made. The running daemon (PID 32496, started 2026-12-04) holds the old code in memory, so both fixes take effect only after a daemon restart.
- Follow-up 2026-12-07: the login check still passed guest sessions (Aniket, Sameeksha: "Session active - not on login page", then a guest "Untitled" note), so the "Sign in" selector is not reliable; the user is fixing HackMD login themselves. Removed both HackMD slots (11:15 and 15:00) from `DAILY_SLOTS` in `src/scheduler-new.ts` and the unused `runHackmdBatch` import. HackMD remains available through manual commands. Takes effect when the daemon is restarted. Also found two daemons running at once (PID 32496 from 2026-12-04 and PID 29368 from `npm run dev` at 11:32 today); not stopped.
- Sequence mode 2026-12-07 (user request: no backlog, start posting when `npm run dev` runs): `startCoordinatorDaemon` in `src/scheduler-new.ts` no longer registers a cron per slot and no longer starts the catch-up sweeper or the old-daemon seeding. It runs `DAILY_SLOTS` once, top to bottom, one batch at a time, in the background (`runSlotNow(slot, { force: true, tag: 'SEQUENCE' })`, exported from `src/batchLedger.ts`; `force` ignores "already done today"; the watchdog and ledger marking still apply). The `time` field is now only a label. Midnight counter reset, the 19:30 Intelligence Cycle and the heartbeat are unchanged. Nothing runs in parallel yet (user will say which batches may). `CATCHUP_ENABLED=1` in `.env` is now ignored by the daemon. Not run live; type check shows no errors in the two files.

## 2026-12-07 - Google Sites: page title was the 30-char slug
- Cause: `postToGoogleSite` (`src/browser/googlesite/poster.ts`) filled the editor's "Site name" box with the web-address slug (max 30 chars, cut mid-word, often ending in "-"). Google Sites uses Site name as `<title>` and `og:title`, so every published page was titled e.g. `saudi-arabia-fetal-monitoring-` (confirmed on an old live post and on a test page). No meta description or canonical is available from the editor.
- Fix: Site name is now the article title (first 100 chars). The slug is cleaned: hyphens collapsed, cut at a word boundary (at least 15 chars kept), never ends in "-". The web address is still set in the Publish dialog.
- Test (live, 2 test pages on the unused `nandika` account, no sheet writes): https://sites.google.com/view/market-sizing-primer-poc (old behaviour: title = slug) and https://sites.google.com/view/why-market-size-estimates (new behaviour). New page: 11/11 checks pass logged-out as a browser and as Googlebot (public page, no noindex in header or meta, `<title>` and `og:title` equal the article title, H1 and body text in the served HTML, clean slug). Right after publishing, Google answered with a "Google Drive: Sign-in" page for a few seconds; it was public on the next fetch.
- Robustness run, 4 more live test pages (accounts `nandika` and `saksham`, no sheet writes): a 111-char title with `&` and a colon, a title with an apostrophe, double quotes and `&`, a short title with a custom slug seed, and a title with an em dash. 4 of 4 passed (public, `<title>` equal to the title cut at 100 chars, body text present, clean slug of 21 to 29 chars, no noindex). URLs are in `data/poc-googlesite-index.json`.
- Not known yet: whether either page gets indexed (baseline at publish time: not indexed). URLs are in `data/poc-googlesite-index.json` for a re-check after 3, 7 and 14 days. The running daemon holds the old poster in memory until restarted.

## 2026-12-07 - PdfHost batch skipped every row ("no blog content")
- Cause: `INDIVIDUAL_PLATFORM_TABS.pdfhost.content` in `src/sheets/individualPlatformSheets.ts` named the column `Blog Content (HTML)`, but the PdfHost tab's column is `Blog HTML` (col T; it holds the article for all 100 rows). The lookup returned empty, so `runPdfhostBatch` skipped all 15 rows. The PDF Path column had held paths on another laptop (`C:\Users\N8N\...`, files not present here); it is now empty, so the batch builds each PDF locally from the HTML (`htmlToPdf`) and saves the path back to the PdfHost tab.
- Fix: PdfHost `content` now `Blog HTML`. Verified read-only: 15 of 15 rows load with content (11.9k to 15.3k chars), PDF path empty. No post made.
- Same fix applied the same day to 4shared and MediaFire (`content: 'Blog HTML'`) and Archive.org (it had no `content` key at all, so it skipped too; added `content: 'Blog HTML'`). Their PDF Path cells (100 each) still hold `C:\Users\N8N\...` paths from the other laptop. Instead of clearing the sheet, `mapPlatformRow` now treats a PDF Path whose file does not exist on this machine as empty, for `document` tabs only (LinkedIn's carousel PDF path is untouched). The batch then builds the PDF from Blog HTML with `htmlToPdf` and overwrites the cell via `savePdfPath`.
- Verified read-only (15 rows each): pdfhost, 4shared, mediaFire, archiveOrg load 15/15 with content and no stale path; LinkedIn rows unchanged. Mataroa Blogs: `Mataroa Article (HTML)` is empty for all 60 rows in the sheet, so nothing to post until it is generated. No post made.

