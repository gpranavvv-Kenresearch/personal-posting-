# Safe Merge Guide — Distribution Intelligence into x-posting-agent

Branch: `origin/abhinav/distribution-intelligence` (14+ commits, 112 files).
Rule: posting pipeline must behave EXACTLY as before until we deliberately turn features on.

## 0. Ground rules
- Do NOT run the merge while the daemon is mid-slot (ledger shows `running`). Check `npm run ledger`.
- Merge on a separate branch, never directly on master.
- All new features stay OFF (no `FEATURE_*` in `.env`) until Phase 3.
- `content-engine/` is its own git repo — not part of this merge.

## Phase 1 — Backup and isolate (5 min)
1. `npm run ledger` — confirm nothing is `running`.
2. Back up runtime state (not in git): copy `.sessions/`, `.accounts/`, `.env`, `.scheduler/` to a dated folder outside the repo.
3. Commit current work on master so nothing is lost:
   `git add -u` then `git commit -m "Snapshot before intelligence merge"`
   (untracked scratch files like `_*.mjs`, `_backup_*.json` can stay untracked; do not `git add -A`).
4. Tag a rollback point: `git tag pre-intel-merge`
5. Create merge branch: `git checkout -b merge-intel`

## Phase 2 — Merge (15-30 min)
1. `git fetch origin abhinav/distribution-intelligence`
2. `git merge origin/abhinav/distribution-intelligence`
3. Expected conflicts (only these 3 overlap with our changes):
   - `package.json` — keep BOTH sides' scripts (ours + `test`, `intel`, `dev:sandbox`, `state:*`, `employee:*`).
   - `src/scheduler-new.ts` — keep our DAILY_SLOTS / ledger / catch-up logic untouched; keep the branch's new `30 19 * * *` Intelligence Cycle cron block (it returns immediately when `FEATURE_INTELLIGENCE` is unset).
   - `logs/fixes.md` — keep both sets of entries.
4. If anything else conflicts, STOP and look — it was not expected.
5. Merge `.env.example` additions into our `.env` only as commented/absent lines. Do NOT set any `FEATURE_*` yet.

## Phase 3 — Verify with everything OFF (20 min)
1. `npm install`
2. `npx tsc --noEmit`
3. `npm test` (branch ships ~30 test files)
4. `npm run dev` for one slot window; compare against `npm run ledger` — slots must run/complete as before. Check logs for "Intelligence Cycle" at 19:30: it should return immediately (feature off).
5. Check `git diff pre-intel-merge --stat -- src/coordinator src/browser src/agents` — should show NO changes to posting code from the branch.
6. Only if all pass: `git checkout master && git merge merge-intel`.

Rollback at any point: `git merge --abort` (during merge) or `git reset --hard pre-intel-merge` (after).

## Phase 4 — Turn on intelligence gradually (days/weeks)
Order, one at a time, each for a few days:
1. `FEATURE_INTELLIGENCE=1` with `FEATURE_SHADOW_MODE` left ON (default) — computes + records, acts on nothing.
2. Manual CSV path: export CSV from GA4 / Search Console, run `npm run intel import-performance`. (GA4/GSC access stays with Abhinav; no credentials needed from us.)
3. SERP indexation check (uses existing SERP key pool — watch quota).
4. Pipedrive leads (needs API key).
5. Read scoring + platform-match reports. Decide manually. Nothing changes itself.
6. Interlinking last: proposals need human approval, `apply` is dry-run unless `--apply`, HackMD + Mataroa only. Keep shadow mode on until proposals look right.

## Phase 5 — Open items to check after merge
- Sheet tab rename: "Blogs" -> "New Logic". `src/sheets/sheets.ts` and some `src/tools/*` may still use old names. Verify before relying on intel reading those tabs.
- `ai-employee/` (observer/dashboard, Ollama, Tailscale tasks) comes with the merge. It is unrelated to intelligence. Do not run `employee:*` or install the Windows tasks unless wanted.
- Add a CLAUDE.md note for `src/intelligence/` and the 19:30 cron.
- Log the merge in `logs/fixes.md`.

## Never do
- Never set `FEATURE_SHADOW_MODE=0` or use `--apply` in the first weeks.
- Never share GA4/GSC credentials — CSV path is intentional.
- Never `git add -A` (scratch files, sessions, accounts).
