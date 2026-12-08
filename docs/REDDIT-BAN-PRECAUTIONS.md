# Reddit: What Gets Accounts Banned, and the Precautions to Follow

Read on 2026-12-01 from Reddit's own pages (opened in a browser; the plain fetch tool was blocked). Where a point comes from blogs or forums instead, it is marked UNOFFICIAL. Reddit's enforcement is partly automated and partly by each subreddit's moderators, so no checklist guarantees safety. It lowers the risk.

Companion files: `REDDIT-POSTING-STRATEGY.md` (strategy), `REDDIT-POST-GENERATOR-PROMPT.md` (generator), `reddit-drafts/` (drafts).

## 1. Official sources read

- Reddit Rules: https://redditinc.com/policies/reddit-rules
- Spam: https://support.reddithelp.com/hc/en-us/articles/360043504051-Spam
- Impersonation: https://support.reddithelp.com/hc/en-us/articles/360043075032-Impersonation
- Manipulated Content and Misleading Behavior: https://support.reddithelp.com/hc/en-us/articles/41180423371156-Manipulated-Content-and-Misleading-Behavior
- Is it ok to create multiple accounts?: https://support.reddithelp.com/hc/en-us/articles/204535759-Is-it-ok-to-create-multiple-accounts
- What is ban evasion?: https://support.reddithelp.com/hc/en-us/articles/360043504811-What-is-ban-evasion
- Account flagged for spam or inauthentic activity: https://support.reddithelp.com/hc/en-us/articles/360045309012-My-account-was-flagged-for-spam-or-inauthentic-activity
- Reddiquette: https://support.reddithelp.com/hc/en-us/articles/205926439-Reddiquette

## 2. What can get an account actioned (official wording, trimmed)

| # | Trigger | Official source and wording | Our risk |
|---|---------|-----------------------------|----------|
| 1 | Spam | Spam is "repeated or unsolicited actions (whether automated or manual) that negatively affect users, communities, and/or Reddit itself". Examples: "Mass-posting repetitive content for the purpose of exposure or financial gain"; "Using tools (e.g., bots, generative AI tools) that may break Reddit or facilitate the proliferation of spam". | High: the plan is a repeatable post per report, and the posting is automated |
| 2 | Business-link accounts | "If your contributions to Reddit consist primarily of links to a business that you run, own, or otherwise benefit from, please be thoughtful about the frequency of posting, or consider advertising opportunities." | High if the account only posts our material |
| 3 | Not participating authentically | Rule 2: "Participate authentically in communities where you have a personal interest, and do not spam or engage in disruptive behaviors (including content manipulation)." | High for a promotion-only account |
| 4 | Hidden or false affiliation | Rule 5: "do not intentionally mislead others or impersonate an individual or entity in a deceptive manner." Impersonation policy: "you're not allowed to misrepresent your identity or affiliation to mislead or deceive others." | Highest. This is why every post carries a disclosure line |
| 5 | Ignoring community rules | Rule 2: "Abide by community rules." Spam page: moderators "adjudicate what constitutes unwanted/spammy content in their communities and may take action accordingly." | High. Subreddit rules are stricter than Reddit's |
| 6 | Vote manipulation | Multiple accounts are allowed, but "Don't use any of your accounts to vote on the same posts or comments. This is considered vote manipulation which violates the Reddit Rules." | Medium: we run two accounts (profile1 and profile2) |
| 7 | Ban evasion | Using an alternative account to keep participating in a community that banned you "could result in a sitewide suspension". | Never do it |
| 8 | Interfering with the site | Rule 8: "Don't break the site or do anything that interferes with normal use of Reddit." | Medium: browser automation that clicks fast or at volume |
| 9 | AI content that deceives | AI-generated content is "generally allowed", but not content that "presents itself as human-generated" in a misleading way; Reddit asks for a tag or indication of AI use. Many subreddits add their own AI bans. | Medium: our posts are AI-drafted |
| 10 | Mass messaging and tagging | "Mass-tagging other users or sending large amounts of unsolicited chat or private messages." | Never do it |
| 11 | Reposting removed content | Reddiquette: do not "Repost deleted/removed information." | Never do it |
| 12 | Disguised links | "Link-masking or redirecting to harmful domains." | Low (we post no links) |

Enforcement ladder (official): a warning, restrictions on the account, removal of content, temporary suspension, permanent suspension. An account that is "flagged for spam or inauthentic activity" may find its posts and comments not showing; the appeal route is Reddit's appeals form (link in the flagged-account help article).

## 3. Unofficial signals (UNOFFICIAL, from blogs and forums; treat as likely, not proven)

- New or low-karma accounts that post links early are filtered automatically.
- The same text posted to several subreddits looks like spam to moderators and filters.
- Accounts that never comment, only post, are removed by moderators faster.
- Shadow-filtered posts look normal to you and invisible to others. Check by opening the post while logged out.
- Behaviour signals matter (same IP or device across many accounts, bursts of identical actions). These are unconfirmed; Reddit does not publish them.

## 4. Precautions: where to apply each in our pipeline

### A. Before an account posts anything
- [ ] Each account belongs to one real person who uses it. No shared logins, no throwaway accounts made to get around a removal or ban.
- [ ] Bio says who runs it, for example: "Analyst at Ken Research. I share market data and questions, I am not selling anything."
- [ ] Warm-up: 2 to 4 weeks of genuine comments (no links, no Ken Research mentions) in the target subreddits. Replace the numbers with the subreddit's own minimum karma and age if stated.
- [ ] `profile1` and `profile2` never vote on, comment on or reply to each other or to the same threads.
- [ ] Both accounts keep 2FA on and a verified email (Reddit help pages recommend it, and it protects against lock-outs).

### B. When choosing a subreddit
- [ ] Read the sidebar rules, the wiki and the pinned posts today, not last week.
- [ ] Self-promotion or vendor content allowed? Links allowed? Disclosure or flair required? Minimum karma or age? AI-writing rule?
- [ ] If the subreddit bans promotion, skip it. Do not look for a workaround.
- [ ] Record the date and the answer in `docs/reddit-subreddits.md` (to be created).

### C. When generating the post (the generator prompt)
- [ ] Disclosure line first. No Ken Research finding appears before it.
- [ ] No links, hashtags, emojis, sales language or call to action in the post body.
- [ ] Every figure traces to the Ken Research page or a named official source. No invented numbers, quotes or institutions.
- [ ] Neutral, balanced, with one limitation and a real question at the end.
- [ ] No competitor research firm named.
- [ ] Output must pass the validator (disclosure present, no link, no promo phrases, no duplicate text, word limits).

### D. Human review before posting (do not skip)
- [ ] Re-read the post as the subreddit's moderator would. Does it add something even if you ignore the company?
- [ ] Rewrite it in your own words so it does not read as machine text. Fix anything you would not say yourself.
- [ ] Check each number against the report page once more.
- [ ] Decide on AI disclosure: if the subreddit requires it or bans AI text, follow that rule.
- [ ] Text is unique: not posted anywhere else, not reused across accounts.

### E. Posting
- [ ] Post by hand, or with at most the lightest automation, at a human pace. Avoid fast scripted clicking and any bulk run.
- [ ] Max 1 post per account per day, and fewer in a new account. At most 1 post per subreddit per week.
- [ ] Keep the 9:1 ratio: about 9 non-promotional comments or posts for every promotional one (Reddiquette calls it "a widely used rule of thumb").
- [ ] Never post the same or near-identical text to a second subreddit.
- [ ] Put no link in the post. Use the First Comment only if someone asks for the source and the subreddit allows it.

### F. After posting
- [ ] Open the post in a private window to confirm it is visible (not shadow-filtered).
- [ ] Stay 60 to 90 minutes and answer every comment honestly. Admit it when the data has gaps.
- [ ] Do not ask anyone to upvote. Do not upvote from our own accounts.
- [ ] If removed: read the reason, message the moderators politely, wait for an answer. Never delete and repost, never argue in public.
- [ ] Stop rule: two removals in one subreddit means stop there. Any warning from Reddit admins pauses that account for 14 days.
- [ ] Log each post: date, account, subreddit, outcome, removal reason.

## 5. Known gaps in this document

- Reddit does not publish its spam thresholds, so the 9:1 figure, warm-up length and posting limits are cautious guesses from Reddiquette and community practice, not Reddit rules.
- Two help pages (vote manipulation and bot/automation labelling) were not found as separate pages. The vote-manipulation rule above comes from the multiple-accounts article.
- Each subreddit's rules override everything here. They must be checked by a human every time.
