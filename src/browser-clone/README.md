# browser-clone — sandbox copy of src/browser (created 2026-10-09)

Exact copy of every poster/login in `src/browser/`, used by the AI reviewer (Codex) to reproduce and fix failures
WITHOUT touching production.

- **Edit and test only here.** Never edit `src/browser/` from a repair task.
- **Sessions:** all browser profiles resolve to `.sessions-clone/<platform>-<nick>` (never `.sessions/`), via
  `cloneSessionPath()` in `cloneSession.ts`. `.sessions-clone/` is gitignored (it holds cookies).
- A clone profile is empty until someone logs in once (or login-only files are copied in). A logged-out clone must
  be reported, not worked around.
- Imports are unchanged (`../../utils`, `../../config`, `../stagehand.js` ...) so clones share the app's utils/sheets code.
  Keep it that way unless a fix needs otherwise, and say so in the handoff.
- **Handoff:** when a clone posts successfully, write `HANDOFF-<platform>-<date>.md` next to the clone files:
  error, what changed (file:line), test result (published URL, sheet write-back), how to test, which file to copy over
  which production file. The human replaces production; the AI never does.
- Test content: `test-fixtures/basic-post.json`.
- To refresh a clone from production later, copy the production file over the clone file and re-apply the
  `cloneSessionPath(...)` redirects (check with: `grep -rn "sessionDir" src/browser-clone`).
