# Reddit warm-up kit for profile1 (u/g_Pranavv)

Start date: 2026-12-01. Earliest first Ken Research post: about 2026-12-29, only if the go/no-go list in `REDDIT-RULEBOOK.md` passes.
Everything here is done by a human, by hand. No bots, no scripts, no AI-generated comments pasted as is.

## Why the warm-up is not optional (r/saudiarabia, read 2026-12-01)

- Rule 9: "Your post will be automatically removed if you don't have enough karma points." The composer also shows AutoMod's note that a post deleted right after posting means too little karma or a new account. The threshold is not published.
- Rule 4 bans low-effort content "including ... AI generated content". Write by hand.
- Rule 2: content must relate to Saudi Arabia. Rule 7: include key information (city, nationality, and so on) so posts are not vague.
- A flair is required on every post (News, Discussion, Media, plus city and other flairs).

## Daily routine (10 to 20 minutes, 5 to 6 days a week)

1. Open r/saudiarabia (https://www.reddit.com/r/saudiarabia/) and sort by New and by Hot.
2. Read the weekly or general discussion thread. The rules say general discussion belongs there.
3. Leave 2 to 3 comments a day that add something: an answer to a question, a correction with a reason, a local detail from experience. Only write what you actually know.
4. Reply to anyone who answers you.
5. Log it in the Reddit sheet tab, row for the account, in Notes: date, comments made, karma now.

## What a good comment looks like

- Answers the question that was asked, in your own words, 2 to 5 sentences.
- Specific: a number with its year, a place, a process, a reason.
- Honest about what you do not know ("I am not sure, but ...").
- No links, no company name, no report mentions during warm-up.

## What to avoid

- "Great post", "Thanks for sharing", single-word replies. They count as low effort.
- Copying a comment between threads or subreddits.
- Asking for karma or upvotes (rule 12 bans it).
- Any activity on r/saudiarabia posts from another of our accounts.
- Politics, religion or marriage-search topics (rules 1 and 11; high ban risk for a company account).

## Milestones (guidelines, not Reddit rules)

| Week | Target | Check |
|---|---|---|
| 1 (from 2026-12-01) | 5 to 8 genuine comments, read rules of 3 subreddits | Karma above 1; no removals |
| 2 | 15 to 20 comments in total | Comments still visible when logged out |
| 3 | 30 comments in total, 1 short discussion post (no report, no link) with the Discussion flair | The post stays up for 7 days |
| 4 | Re-read the rules; run the dry run (below); decide | Go/no-go list passes |

## Tools prepared

- Open a visible window for manual use: `npx tsx src/scripts/openRedditProfile.ts profile1 https://www.reddit.com/r/saudiarabia/`
- Dry run of the Ken Research post (types the draft, selects flair, switches on Reddit's "Brand affiliate" tag, checks the text, and submits NOTHING): `DRY_RUN=1 npx tsx src/scripts/postRedditText.ts profile1 saudiarabia <titleFile> <bodyFile>`
- Real submit: the same command without `DRY_RUN=1`. Do not run it before the go/no-go list passes.
- Draft for r/saudiarabia: `docs/reddit-drafts/saudi-arabia-perfume-market-C-r-saudiarabia.md`. Rewrite it in your own words first (rule 4 bans AI-generated content).
- The sheet row R-0001 on the `Reddit` tab holds the draft; set Status to Posted and fill Posted At and Reddit Post URL after a real post.
