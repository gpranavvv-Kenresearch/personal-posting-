# PRD: Posting Side — Ken Research Content Distribution Agent

Status: Draft v1 · 2026-11-16 · Owner: Pranav Gupta
Scope: everything from "a row is ready in the sheet" to "a live URL is written back". Content generation, SEO ranking and newsletter *generation* are out of scope (they appear only as inputs).

---

## 1. Problem

Ken Research needs its report/blog URLs published across many third-party platforms every day, for backlinks, brand reach and search visibility. Doing this by hand across dozens of platforms and ~15 accounts each is not possible. Posting is also fragile: sessions expire, UIs change, accounts get rate-limited or banned, and a run that stalls mid-day silently loses most of that day's posts.

## 2. Goal

Publish each eligible sheet row to every configured platform, unattended, every day, and record the live URL (or the failure reason) back to the sheet.

### Success metrics (targets to be confirmed by owner)
| Metric | Target |
|---|---|
| Daily slots completed (ledger status `done`) | ≥ 95% of the 68 slots |
| Posts with a confirmed live URL written back | ≥ 90% of attempted |
| Last posting slot started by | 18:10 IST |
| Silent failures (posted but no URL / no status) | 0 |
| Duplicate posts caused by retry | 0 |
| Human intervention per day | Only session re-logins and account issues |

## 3. Users

- **Operator (Pranav / Ken Research team):** starts the daemon, re-logs sessions, reviews the daily summary and fixes.
- **SEO / content team:** consumes the URLs for backlink and indexing work.
- **Reviewers (Codex / Guardian):** read logs daily and report failures against `docs/KNOWN-ISSUES.md`.

## 4. Current system (as built)

**Flow:** Google Sheet (Social Media / New Logic tabs) → `scheduler-new.ts` cron daemon (Asia/Kolkata) → `masterCoordinator.ts` batch runners → per-platform `browser/<platform>/login.ts + poster.ts` (or API poster) → `sheets.ts` write-back → `errorInterceptor` / `monitor` / `autoFix`.

**Schedule:** `DAILY_SLOTS` table, 68 slots, 10:00–17:50 IST plus the 18:20 summary. Browser slots run at most `SLOT_CONCURRENCY` at a time (2 today); API-only slots (HackMD, Mataroa, Group4/4b) and the newsletter send are `parallelOk`.

**Reliability layer:** `batchLedger.ts` (per-slot ledger, missed-slot catch-up sweeper, heartbeat) and `supervisor.ts` (restarts a frozen daemon). Run with `npm run dev:supervised`. `npm run ledger` shows today's status.

**Platforms in cron** (batches/day):
- Social: Facebook 5, LinkedIn 3, X 3, Instagram 2
- Blog / article: Medium 1, Blogger 2, Notion 2, WordPress 2, Tistory 2, Velog 2, Note 2, Coda 1, LinkedIn Pulse 1, Google Sites 3, Linkmate 3, Calisthenics 3, Tumblr 2, Telegraph 3
- API (no browser): HackMD 2, Mataroa 2
- PDF / bookmark / file: PdfHost 3, MediaFire 2, ArchiveOrg 2, 4shared 2, Instapaper 3, Raindrop 3, Pearltrees 3
- Newsletter: 1 send slot at 10:00 (campaign tab)
- Agents exist but not in cron: Substack, Patreon, Reddit, Paragraph, Naver, Dev.to, Behance/Figshare (pending sessions or account status)

**Accounts:** JSON files under `.accounts/` (about 15 accounts per platform; Medium and Google Sites have more). Per-account daily limits in `accountTracker.ts`. Persistent Chrome profiles in `.sessions/`.

**Media:** the sheet "Images URL" column holds Google Drive image links (`lh3.googleusercontent.com/d/<id>`); `utils/driveDownload.ts` downloads them via the service account before upload.

## 5. Requirements

### 5.1 Must have
1. **Unattended daily run.** One command (`npm run dev:supervised`) runs all slots on schedule with no manual step.
2. **Newsletter first, then posting cycle.** The newsletter send fires at 10:00 with its daily cap (100); posting follows.
3. **Hard stop for late posting.** No posting slot starts after 18:10 IST. Slots skipped by the cutoff must not block the summary.
4. **Concurrency control.** Up to `SLOT_CONCURRENCY` browser batches at once (target 3), never one browser window per platform per account beyond that.
5. **Missed-slot catch-up.** A slot that did not run is retried by the sweeper until the cutoff; ledger records `done / running / error / skipped`.
6. **Idempotent write-back.** Every attempt writes status, URL, error, batch label and the posted text to the sheet. A row is never posted twice to the same platform; before any retry, check whether the post already went live.
7. **Confirmed URL only.** "Success" requires a real post URL from the platform. Posted-without-URL is recorded as a distinct state, not success.
8. **Session health.** Detect logged-out / blank-workspace sessions before posting, mark the account, and surface it in the daily summary rather than burning the slot.
9. **Account rotation and limits.** Round-robin accounts, honour daily per-account limits, skip banned/inactive accounts.
10. **Media from Drive.** Any platform that takes an image resolves Drive links through `resolveMediaPath`; an unreadable link is a visible error, never a silent text-only post (X) or a path error (Instagram).
11. **SEO-correct URLs.** Store the URL form that search engines index (e.g. LinkedIn Pulse `/pulse/`, not `/posts/`).
12. **Content rules enforced at post time.** Facebook/LinkedIn 2,280-character cap on every generator path; no competitor research firms cited; UTM parameters injected per platform.
13. **Daily summary.** At 18:20 produce per-platform posted / failed / skipped counts and the failing accounts.

### 5.2 Should have
- Indexing check per platform: after posting, verify the page is indexable (robots meta / x-robots-tag) and flag `noindex` platforms.
- Auto-pause a platform after N consecutive failures instead of retrying all day.
- One health command listing every platform's session state.
- Failure evidence (screenshot + HTML) captured on every failed post (partly built in `failureEvidence.ts`).

### 5.3 Won't do (now)
- Paid services, paid proxies or paid captcha solvers (free tools only).
- Platforms already rejected: Hashnode, Steemit, Hive, Minds.com, Micro.blog; finance forums and reel apps.
- Posting from cloud browsers for LinkedIn/Facebook (bot checks block them; use local persistent profiles).

## 6. Non-functional

- **Runtime:** Node.js + TypeScript, Playwright with persistent Chrome profiles; API keys via rotation from config, never hardcoded.
- **Browser rules:** plain Playwright for login (no Stagehand), `waitForSelector` before any CSS selector, `humanDelay` between actions, no `networkidle`, no `page.fill()` on X.
- **Resource:** RAM-bound; browser concurrency capped via `SLOT_CONCURRENCY`.
- **Observability:** console log per day, `logs/fixes.md` for every fix, `guardian` reports, dashboard telemetry (non-blocking).
- **Time:** all scheduling in Asia/Kolkata.

## 7. Known problems and gaps (from code, logs and this week's work)

| # | Issue | Impact | Status |
|---|---|---|---|
| 1 | HackMD notes publish as `noindex, nofollow`; YAML `robots: index, follow` did not override (a second tag from HackMD remains). ~950 existing notes affected. | HackMD backlinks do not rank | Cause unknown; investigate HackMD setting. Fix in `apiPoster.ts` and `scripts/hackmd-fix-robots.ts` not effective, do not run `--live` |
| 2 | Instagram `ENOENT`: sheet links on `lh3.googleusercontent.com` not recognised as Drive | Instagram posts failed; X silently went text-only | Fixed 2026-11-12, needs daemon restart |
| 3 | Cron newsletter slot sends from the Campaign tab; the real workflow uses the Newsletter Log tab (`newsletter-send-drafts.ts`) | Cron newsletter may not send the drafts the team approved | Open, needs owner decision |
| 4 | `.env` not updated: `SLOT_CONCURRENCY=3`, `QUEUE_CUTOFF_IST=18:10`, `CATCHUP_CUTOFF_IST=18:10`, `SUMMARY_CUTOFF_IST=23:30`, `NEWSLETTER_LIVE=1` | 18:10 cutoff and 3-way concurrency not active | Pending owner approval |
| 5 | LinkedIn: closed contexts, file-chooser failures, posts without confirmed URL (KI-08) | Failures and possible duplicates | Open |
| 6 | Calisthenics treats a successful publish landing on the feed as failure and republishes (KI-03) | Possible duplicates | Open |
| 7 | HackMD publish PATCH returns 422 `unsupported publishType` (KI-07) | Real visibility unverified | Open |
| 8 | WordPress and Notion login / blank-workspace failures (KI-09) | Silent for weeks at times | Open |
| 9 | MediaFire / PdfHost `networkidle` timeout in shared HTML-to-PDF code (KI-04) | Slot failures | Open |
| 10 | 4shared ambiguous share-button locator (KI-05) | Slot failures | Open |
| 11 | Tistory inactive, Dev.to suspended, Medium 24-hour rate limits (KI-10) | Reduced coverage | Needs manual account recovery |
| 12 | Sheet "Images URL" and HackMD/other URL columns are inconsistent between tabs | Fragile column mapping | Open |

## 8. Roadmap

**Phase 0 — make today's run correct (days)**
- Apply the pending `.env` values; restart the daemon; confirm Instagram + X image posts.
- Decide newsletter source (Campaign tab vs Newsletter Log) and align the 10:00 slot.
- Remove the ineffective HackMD front matter or replace it once the real noindex cause is found.

**Phase 1 — trust the numbers (1–2 weeks)**
- Posted-without-URL state, duplicate check before every retry (LinkedIn, Calisthenics, Instagram).
- Session health check command + daily summary of dead sessions.
- Indexability check per platform; report which platforms return `noindex`.

**Phase 2 — coverage (2–4 weeks)**
- Wire Substack, Patreon, Reddit, Paragraph, Naver; add Threads; move HackMD fully to the API on the VPS.
- Recover Tistory, Dev.to, Medium accounts.

**Phase 3 — scale and resilience**
- Machine/VPS migration, auto-pause failing platforms, bulk fixes for existing noindex posts if a working method is found.

## 9. Risks

- Platform UI or policy changes break selectors without warning (mitigation: failure evidence, Codex daily review, repair playbook).
- Account bans from automation patterns (mitigation: human delays, per-account limits, rotation).
- Single PC dependency (sleep, restart, OneDrive sync) (mitigation: supervisor, catch-up sweeper, VPS migration).
- Posting to platforms that are `noindex` wastes effort for SEO goals (mitigation: indexability check, drop or deprioritise).

## 10. Open questions

1. What is the real success target per day (posts, platforms)? The 674/day figure in the project brief predates the current 68-slot table.
2. Which newsletter flow should the cron own: Campaign tab or Newsletter Log drafts?
3. Is `NEWSLETTER_LIVE=1` approved for the cron, and with what daily cap?
4. Do we keep platforms that turn out to be `noindex` (e.g. HackMD) or only post where the link can be indexed?
5. Should the 18:10 cutoff apply to API-only slots too?
