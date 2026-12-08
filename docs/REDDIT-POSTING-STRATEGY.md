# Reddit Posting Strategy and Generator Instructions (DRAFT v1)

Status: draft. The user's Reddit generator prompt is now in `docs/REDDIT-POST-GENERATOR-PROMPT.md`; section 7 below describes the code changes still needed to use it.
Accounts: `profile1` = u/g_Pranavv, `profile2` = u/spidy-pranavvvv (sessions in `.sessions/reddit/`).

## 1. Principle: neutral tone, disclosed affiliation

Reddit does not ban for citing a company. It removes and bans for **undisclosed promotion**, **repetitive link dropping**, **new accounts that only post their own material**, and **coordinated or duplicate accounts**. Moderators and Reddit's spam filters look for exactly those patterns.

So "neutral" must mean:
- Neutral **tone and content**: informative, balanced, no sales language, no CTA, no pitch.
- **Not** a hidden source. Do not pose as an independent practitioner when the data is the company's own. If a moderator or user finds out, the account is banned and the domain can be site-wide blacklisted. That is the single biggest suspension risk.

Rule: every post that uses Ken Research data carries a one-line, plain disclosure (see 5.3). Posts that use only government or regulatory data need no disclosure, but the account bio should still say who runs it.

## 2. Reddit rules that decide whether a post survives

1. Reddit Content Policy: no spam, which includes unsolicited or undisclosed promotion and repeated posting of the same link or text.
2. Reddiquette self-promotion guideline: roughly 90% of activity should be non-promotional (comments, answers, other people's content). Treat 9:1 as the minimum.
3. Each subreddit has its own rules (sidebar, "Rules" tab, pinned posts, wiki). Many ban all self-promotion, links, or require flair and a minimum account age or karma. Subreddit rules override everything here.
4. Vote manipulation: never upvote, comment on, or coordinate with our own accounts. `profile1` and `profile2` must never interact with each other or with colleagues' posts.
5. AutoModerator and sitewide filters: new accounts, low karma, links to low-reputation domains, and posts that look machine-written are auto-removed or shadow-filtered.
6. One account per real person, operated by that person. Do not create extra accounts to get around a removal or ban.

## 3. Account readiness (do this before the first post)

- Weeks 1-3: comments only. 10-20 genuinely useful comments per week in the target subreddits (answer questions, add context). No links, no Ken Research mentions.
- Fill the profile: avatar, bio that states the affiliation (for example "Market research analyst at Ken Research. Sharing data, not selling.").
- Target before first post: roughly 100+ comment karma and 2-4 weeks of age. Many subreddits require more. Check each one.
- Browse and comment like a normal user. Do not run bulk automation on comments.

## 4. Subreddit selection

Per subreddit, record in a table (`docs/reddit-subreddits.md`, to be created):
- Rules read on date X, self-promo allowed? Links allowed? Flair required? Min karma or age?
- Allowed post types (text analysis, data, discussion).
- Weekly or monthly self-promotion thread, if any.

Tiers:
- **Tier A (preferred)**: industry or topic subs that welcome analysis and data (sector, trade, economics, supply chain, region subs). Native text posts.
- **Tier B**: subs that only allow promotion in a dedicated thread. Use only that thread.
- **Tier C (skip)**: subs that ban commercial accounts or any self-promotion.

Never post the same text to several subreddits. Cross-posting the same title and body is a spam signal. Each post gets its own angle for its own audience.

## 5. Post design

### 5.1 Format
- Native text post. Optional single image. No link in the post body or title.
- Title: specific, factual, not clickbait, under 250 characters. State the finding, not the source.
- Body: 120-220 words, short paragraphs, plain language, no headings, bold, hashtags, or emojis.
- End with a genuine open question that the subreddit can actually answer.

### 5.2 Content rules
- Lead with one concrete, verifiable insight, then explain why it matters to the subreddit's audience.
- Balanced: include a caveat or limitation, not only a bullish claim.
- Never fabricate or round a number into something false. If it cannot be verified, state the trend qualitatively.
- Sources allowed: Ken Research (disclosed, see 5.3), and government or regulatory bodies named in plain text (ministries, central banks, statistics offices).
- Sources forbidden: any competitor research or consulting firm (project rule).
- No links, domains, "link in comments", "DM me", "check our website", or "we offer".

### 5.3 Disclosure line
Add as the last line of the body when Ken Research data is used. Vary the wording naturally, never the meaning:
- "Disclosure: I work at Ken Research. The figures above come from our market research."
- "Full disclosure, I'm with Ken Research, which compiled this data."

### 5.4 Links
- Posts: no links.
- Comments: add a source link only if a user asks for it, or if the subreddit rules explicitly allow it. Say it is our own site.
- Profile bio may carry the website. That is the safe place for the URL.

## 6. Cadence and behaviour after posting

- Max 1 post per account per day, and ideally 2-3 posts per week per account while the account is young.
- Max 1 post per subreddit per week per account. Respect each sub's own limit if stricter.
- Keep the 9:1 ratio: for every promotional post, 9 non-promotional comments or replies.
- Stay for the first 60-90 minutes after posting and answer every comment honestly. Posts with real discussion survive far longer.
- Never delete and repost a removed post. Never argue with a moderator in public.
- If removed: read the removal reason, send a polite modmail asking what to change, do not repost until answered.
- Stop rule: two removals in the same subreddit means stop posting there. Any warning from Reddit admins means pause the account for 14 days and review this document.
- No automation of voting, commenting in bulk, or posting from several accounts at the same minute. Stagger post times (not on the minute, human gaps).

## 7. Generator instruction (merge the user's prompt here)

Replace or extend `buildRedditTextPrompt` in `src/agents/redditPostAgent.ts` with the user's prompt plus the rules below. The prompt must tell the model:

1. Write as an analyst at Ken Research sharing data, in a plain Reddit voice. Do not pretend to be an unrelated practitioner.
2. Follow the target subreddit's rules (pass the rules summary in as `SUBREDDIT_RULES`).
3. Output `TITLE:`, `BODY:`, `IMAGE_PROMPT:` as today. The disclosure line (5.3) goes at the end of BODY when Ken Research data is used.
4. Apply every content rule in 5.2, including no links, no hashtags, no emojis, no competitor firms, no invented numbers.
5. End with one real question for the community.

Validator changes (`validateRedditContent`) to add:
- Fail if Ken Research is mentioned and no "disclos" or "I work at" or "I'm with" line is present.
- Fail on promotional phrases ("our report", "we offer", "contact us", "buy", "download", "subscribe").
- Fail if the same title or first 80 characters of the body was already used on any account or subreddit (store hashes in `generated_images/reddit-posts/`).

Note: the current prompt tells the model to write "not as a brand" and to cite Ken Research "as where the data was picked up from". That reads as an independent third party and is the undisclosed-promotion pattern described in section 1. It should change to the disclosed version above.

## 8. Pre-post checklist (all must be yes)

- [ ] Subreddit rules read today and this post type is allowed.
- [ ] Account meets the sub's karma and age requirement and has done its warm-up.
- [ ] Body has no link, hashtag, emoji, or sales phrase.
- [ ] Disclosure line present if Ken Research data is used.
- [ ] Every number is verifiable and sourced to Ken Research or a government body.
- [ ] No competitor firm named.
- [ ] Text is not reused anywhere else.
- [ ] 9:1 ratio holds for this account this week.
- [ ] It ends in a real question.

## 10. Source-link flow (how the report URL reaches readers)

The report URL never goes in the post. It reaches readers in one of these allowed ways, always from the account that made the post, always disclosed:

1. **Own source comment (about 1 post in 3, only where links are allowed):** the posting account adds a first comment itself: "Source for the figures: <Primary Report URL with UTM>. Disclosure: this is Ken Research's own report page." Check the subreddit's link and self-promotion rules first. If links are banned, skip it.
2. **Reply to a real question:** if a reader asks where the figures come from, the posting account answers with the same URL. Reply only to real, unprompted questions.
3. **Profile bio:** the website (with UTM) lives in the bio of each account.

Not allowed in this flow (breaks Reddit Rule 2 "content manipulation", Rule 5 "do not intentionally mislead", and the Spam policy):
- A second or third Ken Research account that asks "what is the source?" on a post so the first account can answer with the link. A question planted by our own accounts is staged engagement, not a reader question.
- Extra accounts that comment, reply or boost our posts in any scripted pattern ("comment accounts", upvotes, agreement).
- Replies that pretend the link was found "from search" or that hide who is behind the account.

Colleagues may comment on a post only as themselves, only if they have a genuine view, with their affiliation visible in their bio, and never in a pattern we arranged ahead of time. Do not count on this for reach.

UTM: use the existing Reddit tag from `src/utils/utm.ts`, identical to every other platform: `?utm_source=reddit&utm_medium=referral&utm_campaign=automation` (all lowercase). Do not invent a different medium or campaign value, or Reddit traffic will split from the rest of the reporting.

## 9. What this cannot guarantee

No strategy makes removal impossible. Moderators decide per subreddit, and filters change. This approach lowers the risk to its practical minimum by being honest, useful, and rule-compliant. Track removals per subreddit and adjust.
