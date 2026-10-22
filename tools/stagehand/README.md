# Stagehand test (LinkedIn Pulse composer)

Self-contained: its own `package.json` and `node_modules` (Stagehand **4.2.0**, MIT, free). It does not touch the
repo's root `package.json` (the root still has the older Stagehand 1.14 that the project already used).

## What it does
`pulse-test.mjs` opens the LinkedIn article composer with a **copy** of a logged-in Chrome profile, then uses Stagehand
(with the free Gemini key `GEMINI_API_KEY_1` from the repo `.env`, model `google/gemini-2.5-flash`) to:

1. `observe()` — find the title field, body editor, Manage menu and Next button without hard-coded selectors,
2. `act()` — type a test title,
3. verify the result with the old selector and with `extract()`.

It never clicks Next or Publish. Result seen so far: all four elements found, ~1.5–3 s per lookup, test title typed.

## Run it
```
cd tools/stagehand
npm install                       # first time only
# make a COPY of a logged-in LinkedIn profile (do not point it at a live one the daemon uses):
#   copy .sessions\chrome-linkedin-<name>  ->  tools\stagehand\profile-aniket   (skip Cache / Code Cache / GPUCache)
node pulse-test.mjs
```
The profile copy holds cookies — delete `profile-aniket` when done (it is not tracked, but do not commit it).

## Notes
- Use Stagehand only after login, in the same page. Project rule: never for login flows.
- If a Chrome window is already using the profile, the copy approach avoids the lock.
- Running it leaves an autosaved draft titled "Stagehand test - do not publish" in that LinkedIn account.
