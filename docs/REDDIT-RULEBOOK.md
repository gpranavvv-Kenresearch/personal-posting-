# Reddit Rulebook (the one file to follow)

Status: v1, 2026-12-01. This is the short operating version. Details and sources are in:
- `REDDIT-BAN-PRECAUTIONS.md` (what gets accounts banned, with Reddit's own wording)
- `REDDIT-POSTING-STRATEGY.md` (strategy)
- `REDDIT-POST-GENERATOR-PROMPT.md` (generator prompt)
- `reddit-drafts/` (sample posts A and B)

If a subreddit's own rules say something different, the subreddit's rules win.

## 1. Accounts

- Each account is run by one real person who actually uses it. Active account: `profile1` (u/g_Pranavv) only. `profile2` (u/spidy-pranavvvv) was removed on 2026-12-01: its public profile shows "This account has been banned". Never try to replace a banned account with a new one for the same person (suspension evasion). More accounts may be added only for different real people, each with a named owner.
- Single-account mode (current): `profile1` warm-up started 2026-12-01 (karma 1, 0 comments, bio set, email verified). First Ken Research post not before 4 weeks of genuine comments (about 2026-12-29), and only if the go/no-go list in section 7 passes.
- Each bio says who runs it, for example: "Analyst at Ken Research. I share market data and questions."
- 2FA and a verified email on every account.
- New account: 2 to 4 weeks of genuine comments (no links, no Ken Research mentions) before its first post.
- Sessions live in `.sessions/reddit/<nickname>/` and accounts in `.accounts/accounts-reddit.json`.

## 2. Posting cadence

- Multi-account target pattern (later, when several real people have warmed accounts): 2 posting days in a row from two different accounts, 1 gap day, then each day random (post or skip). Never more than 1 post per day across the whole programme.
- Single-account mode (now, `profile1` only): after warm-up, 1 post in the first 2 weeks, then at most 2 to 3 posts a week, never on consecutive days, and only the 10-post mix below. The "2 days in a row" pattern is not used until more accounts exist.
- Rotate the posting account when there is more than one. No account posts twice in a row.
- One account posts at most once per subreddit per week.
- Post times vary; do not post on the exact minute or on a fixed clock.
- Post by hand or with minimal, human-paced automation. No bulk runs.

## 3. The 10-post mix (per account, repeating)

| Posts out of 10 | Type | Link in a comment? |
|---|---|---|
| 3 | Ken Research data post (disclosure line first) | Only where the subreddit allows links, about 1 in 3 of these |
| 4 | Official-data post (ministry, regulator, statistics office), no Ken Research data | Official source link where allowed |
| 3 | Pure discussion or question post, no report | No |

Plus comments: about 9 genuine, link-free comments for every promotional post. Never 10 out of 10 Ken Research posts.

## 4. Content rules (every post)

1. Disclosure line is the first line when Ken Research data is used.
2. No link, hashtag, emoji, sales phrase or call to action in the post. No bold branding.
3. Every figure traces to the report page or a named official source. No invented numbers, quotes or institutions. No competitor research firm named.
4. Neutral and balanced: one limitation, one real question at the end.
5. Rewrite the generated text in your own words before posting. Unique text: never reused on another account or subreddit.
6. Subreddit rules read on the day: self-promotion, links, disclosure, flair, minimum karma and age, AI-writing rule.
7. Sample posts are in `reddit-drafts/`. Use B (short, conversational) as the default; A (prompt-structured) is the reference format.

## 5. Source links

- The report URL never goes in the post.
- The posting account may add its own first comment with the source, only where links are allowed, about 1 post in 3: "Source for the figures: <URL with UTM>. Disclosure: this is Ken Research's own report page."
- It may also answer a real reader's question with the same URL.
- UTM (from `src/utils/utm.ts`): `?utm_source=reddit&utm_medium=referral&utm_campaign=automation`. All lowercase. Do not change it.
- Each account's bio carries the website with the same UTM. This is how unlinked posts still send traffic.

## 6. NEVER do (these cause bans, per Reddit's own policy)

- Upvote, comment on, reply to or "boost" a post from another of our accounts. Reddit: "Don't use any of your accounts to vote on the same posts or comments. This is considered vote manipulation."
- Ask a planted "what is the source?" question from one of our accounts so another can answer with a link. That is staged engagement.
- Use extra accounts as a comment or upvote group, at random or on a schedule.
- Hide who we are, or say the link was "found from search" when it was not.
- Post the same or near-identical text twice, or cross-post it.
- Repost a removed post, argue with moderators in public, or message users in bulk.
- Create a new account to get around a removal or ban.
- Colleagues may comment only as themselves, with a genuine view, affiliation visible, and never in an arranged pattern.

## 7. After posting

- Open the post in a private window to confirm it is visible.
- Stay 60 to 90 minutes and answer every comment honestly.
- If removed: read the reason, message moderators politely, wait. Do not delete and repost.
- Stop rule: two removals in one subreddit means stop there. Any warning from Reddit admins pauses that account for 14 days.
- Log every post: date, account, subreddit, type (Ken data, official data, discussion), outcome, removal reason.

## 8. How to measure (clicks alone are not the goal)

- GA4: `reddit / referral` sessions (bio-link and comment-link clicks).
- Search Console: branded impressions for "Ken Research" and the report names.
- On Reddit: comments, upvotes, people asking for the source, posts still live after 7 days.
- Review monthly. If removals rise, cut the Ken Research share and add more discussion posts.

## 9. Known limits

- The 9:1 ratio, warm-up length and posting limits are cautious guidelines (from Reddiquette and community practice), not Reddit rules. Reddit does not publish its spam thresholds.
- Reddit will send much less direct traffic than other platforms. Expect value from reputation, brand mentions and search visibility.
- This rulebook does not guarantee that no post is removed.
