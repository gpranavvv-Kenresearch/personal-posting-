# Known issues and fix hints (for the daily log reviewer)

Purpose: when a failure shows up in the logs, match it here first. Each entry says what was OBSERVED, where in the code to look,
the most likely cause, a SUGGESTED fix, and how to verify. This file is guidance: the reviewer REPORTS fixes, it never applies them.
Confidence: high = seen directly in code/log; medium = consistent evidence, not proven; low = guess. Dates are IST. Update this file
by hand when an issue is fixed or a new pattern is confirmed.

IDs are stable: use them in the report ("matches KI-03").

---

## KI-01 Blog generation stalls: ChatGPT reply stuck at ~190-270 characters
- **Observed (2026-10-11):** 22 rows in `logs/console/console-2026-10-11.log` ended `STALLED: ChatGPT response stuck at N characters` with N = 188, 219, 257, 270. Same console: 181x "Prompt file attached", 180x "chip not confirmed visible".
- **Where:** `src/agents/blogGenAgent.ts` (`generateBlogViaChatGpt`, `waitForBlogCompletion`), `src/utils/chatgptComposer.ts` (`attachPromptAsTextFile`).
- **Likely cause (medium):** the blog prompt (~45-50k chars) is sent as an attached .txt file. On a Free ChatGPT account the daily file-upload limit runs out and the upload silently fails; ChatGPT then answers "The attached prompt file is not available in this conversation. Please upload the file again..." (about 190 chars). The identical message was captured on the newsletter account on 2026-10-11 (see KI-02).
- **Suggested fix:** (1) confirm: open one stalled chat and read the reply; (2) if the account is Free, use an account with upload quota or rotate accounts when the first reply contains "attached prompt file is not available" (rotation hooks: `recordChatGptFailure` in blogGenAgent.ts); (3) add that phrase as an explicit failure signature (UPLOAD_LIMIT) so the row retries on another account instead of waiting 3 checks; (4) prompts <= ~20k chars can be typed into the chat box instead (see `typePromptIntoComposer` in `src/newsletter-outlook/chatgptGenerator.ts`); the 45-50k blog prompt was NOT tested that way.
- **Verify:** run one blog row with HEADLESS=false on the suspect account; the reply must be the full article, not a short message.

## KI-02 ChatGPT answers from memory / ignores the prompt (newsletter, fixed 2026-10-11)
- **Observed:** after ~14 emails every newsletter reply was about the same report and ignored the allowed-industries list. Cause: Free-plan upload limit (KI-01) plus ChatGPT memory and chat history filling the gap.
- **Fix already in code:** `src/newsletter-outlook/chatgptGenerator.ts` types the prompt into the chat box (no file), opens a temporary chat and sets "Unpersonalized" (`ensureUnpersonalized`, throws `UNPERSONALIZED_NOT_SET` if it cannot).
- **If it comes back:** look for `PROMPT_NOT_TYPED`, `UNPERSONALIZED_NOT_SET`, or replies that contain no `REPORT USED:` line (rows marked "blocked: wrong report" in the tab "Newsletter Drafts <date>").

## KI-03 Calisthenics: "Post failed - bad URL after 3 attempts: .../spaces/9350032/feed"
- **Observed:** 2026-10-09 row for account krishi, 3 full publish attempts, each ending on the space feed; successful posts the same day have slug URLs (`/posts/<slug>`).
- **Where:** `src/browser/calisthenics/poster.ts` `attemptPost` (waits for `/\/posts\/\d+/`, ~lines 62-65 and 82) and `postToCalisthenics` (treats any URL containing `/spaces/` as failed and republishes, ~lines 113-120).
- **Likely cause (high for the code, medium for the effect):** the URL pattern only accepts numeric ids, so a successful publish that lands on the feed is judged a failure and the whole post is repeated, possibly publishing duplicates (NOT verified on the site).
- **Suggested fix:** accept `/posts/<slug>` (anything except `/posts/new`); before any retry look for the article title on the feed/profile and treat a match as success; check the platform for duplicates first.
- **Verify:** one controlled post with a clone session (see docs/REPAIR-PLAYBOOK.md), then compare the returned URL with the sheet write-back.

## KI-04 MediaFire: `page.setContent: Timeout ... waiting until "networkidle"`
- **Observed:** 2026-10-09 and 2026-10-11, before login/upload; traced by an earlier review to shared HTML-to-PDF rendering code under `src/utils/` (contentConverter).
- **Likely cause (medium):** `networkidle` never settles on pages with trackers/fonts. AGENTS.md lists `networkidle` under "Past Mistakes".
- **Suggested fix:** replace `waitUntil: 'networkidle'` with `'domcontentloaded'` (or `'load'`) plus a `waitForSelector` on the content; this is shared code, so check every caller (MediaFire, PdfHost, others) before changing.

## KI-05 4shared: strict-mode violation "Found 2 match(es) for div.jsUploadAction...upload-share-button"
- **Observed:** 6 times on 2026-10-09 (rows 39, 40, 131, 133, 136, 137), class SCRIPT.
- **Where:** `src/browser/fourshared/poster.ts` (the share-button locator).
- **Likely cause (medium):** two matching elements after upload completes; Playwright strict mode rejects an ambiguous locator.
- **Suggested fix:** narrow the selector (scope to the active upload row) or use `.first()`/`.last()` after `waitForSelector`; confirm which element is the share button in a screenshot first.

## KI-06 ArchiveOrg: `session for "vishal" is logged out`
- **Observed:** 2026-10-09 (class SESSION). The error text itself gives the fix command.
- **Suggested fix (human):** `npx tsx src/browser/archiveorg/login.ts --nickname vishal` (log in by hand, close the window). Not a code bug.

## KI-07 HackMD: API 422 "unsupported publishType" on the publish patch
- **Observed:** 30 warnings on 2026-10-09 (Codex review). The post still reports success, so publication mode is unverified.
- **Where:** `src/browser/hackmd/apiPoster.ts` (the publish PATCH body).
- **Suggested fix:** compare the request body with the current HackMD API docs and drop/replace the unsupported `publishType`; verify the note's real visibility on the site.

## KI-08 LinkedIn social: 45 failures (closed contexts, file chooser, URL confirmation)
- **Observed:** 2026-10-09 (Codex review), `src/browser/linkedin/imagePoster.ts:467` area; some "posted" results have no confirmed URL, so duplicates are possible.
- **Suggested fix:** check for an already-published post before retrying; inspect the document-attach step (file chooser) and context lifetime. LinkedIn bot checks block cloud browsers (Browserbase Free plan was blocked on 2026-10-09); use the local persistent profile.

## KI-09 WordPress (30) / Notion (30) login or blank-workspace failures
- **Observed:** 2026-10-09 (Codex review), class SESSION / provisional SCRIPT. Notion accepts a blank workspace as "authenticated".
- **Suggested fix:** re-login the affected profiles (`npm run dev -- save-wordpress-session <nickname>` style commands exist in `src/index.ts`); for Notion tighten the "logged in" check so a blank workspace is not accepted.

## KI-10 Not fixable by code (report only)
- **Tistory:** accounts intentionally inactive after an earlier session deletion; needs manual Kakao recovery.
- **Dev.to:** earlier all-account suspension recorded; confirm account status with the owner.
- **Medium:** 24-hour rate-limit failures; wait, do not retry live.
- **Telegraph `ERR_CONNECTION_RESET`, `ERR_NAME_NOT_RESOLVED`, `getaddrinfo ENOTFOUND`, Groq model 404 (81 warnings 2026-10-09):** network/DNS blips or a retired model name; check connectivity and the configured model id.

## KI-11 Dashboard telemetry 404 at startup
- **Observed:** 2026-10-09 and 2026-10-11: automation PATCH, registration POST and execution POST return 404.
- **Where:** `src/dashboard/client.ts` (logs and swallows the response, so posting continues).
- **Suggested fix:** confirm `AUTOMATION_DASHBOARD_URL` and token and that the endpoints exist on the server (last commits: "NOT_IMPLEMENTED gate handling"). Non-blocking.

## KI-12 Cover-image generation: "Failed to fetch" (140 attempts, 47 rows without a cover, 2026-10-11)
- **Where:** `src/coordinator/blogGenLoop.ts` ~203-229 (continues without a cover on purpose).
- **Likely cause (low):** network/DNS blips or the image download URL; unknown.
- **Suggested fix:** log the failing URL and status; add retry with backoff; check connectivity at those timestamps.

## KI-13 Missing log windows
- The console log for 2026-10-11 starts 03:30 and ends 15:30:54 mid-run; there is no console file for 2026-10-10. Possible causes (unknown): PC sleep, terminal closed, daemon crash. Report the gap; never claim success for uncovered hours.
