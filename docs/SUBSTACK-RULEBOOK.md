# Substack Rulebook (v1 draft, 2026-12-02)

Status: DRAFT. Quotes below come from Substack's own pages read on 2026-12-02: Content Guidelines (last updated 2026-09-29), Terms of Use (last updated 2026-10-06) and the moderation-approach post. The help center returned 403, so Notes best practices and suspension steps are UNVERIFIED. Substack can change these pages "at our discretion and without notice": re-read them before each new activity round. Where this file and Substack's current policy differ, Substack wins.

Same operating model as `REDDIT-RULEBOOK.md`: human-paced, visible browser, no scheduler, small daily numbers, every action logged. Substack is a sensitive platform for suspension, so it stays out of the cron (`scheduler-new.ts`) and out of unattended `masterCoordinator.ts` batches. The existing agent and poster in `src/browser/substack/` are not to be run unattended.

## 1. What Substack itself says (verified)

Content Guidelines, https://substack.com/content:
- "We are vehemently anti-spam and anti-phishing."
- "Don't post spam when interacting with others on Substack, such as in comments, discussion threads, or email replies."
- "Substack is intended for high quality editorial content, not conventional email marketing."
- "We don't permit publications whose primary purpose is to advertise external products or services, drive traffic to third party sites, distribute offers and promotions, enhance search engine optimization, or similar activities."
- "Brands and commercial organizations publishing on Substack may be subject to additional verification."
- "We don't allow impersonation, which includes posing as another person, brand, or organization."
- "These guidelines also apply to Substack comments, notes, and other community surfaces."
- "Don't create accounts for the sole purpose of circumventing boundaries like blocks and bans imposed by other users."
- "We may intervene to remove accounts engaged in artificial or inauthentic activity on community surfaces."
- "Do not publish any material that was written or created by someone else and claim it as your own."
- "Don't add people to your mailing list without their consent, and don't import your contacts list or social graphs." Purchased, scraped or harvested email lists are not allowed.

Terms of Use, https://substack.com/tos (Acceptable Use Policy) forbids anything that:
- "Runs Maillist, Listserv, any form of auto-responder or "spam" on Substack, or any processes that run or are activated while you are not logged into Substack".
- ""Crawls," "scrapes," or "spiders" any page, data, or portion of Substack (through use of manual or automated means)".
- "Copies or stores any significant portion of the content on Substack".
- Involves sharing your account or password with someone else.

Other Terms points:
- Accounts are for "your own personal or organizational use, and not on behalf of or for the benefit of any third party".
- Enforcement: "we may remove it, restrict its visibility, suspend or terminate the account responsible". Termination may be immediate for a breach, and Substack may terminate "for any reason at our discretion". Where practical Substack notifies you with a reason; appeals go to tos@substackinc.com with a reply promised within 3 business days.
- Substack uses automated spam detection plus human review.
- AI: you are responsible for outputs complying with the Terms and Content Guidelines. The Terms mention AI-detection labels. No page read states a rule that AI-written text must be disclosed.

## 2. Not covered by the pages read (UNVERIFIED, read by hand)

Limits on links or self-promotion inside comments and Notes, a rule on multiple accounts (only the block-circumvention line above), whether Notes automation is tolerated, a penalty ladder for Notes or comments, and the help-center articles on spam and suspension. Each publication also sets its own comment rules, usually stricter. Read the target publication's comment policy before commenting.

## 3. Accounts

- One real person per account. Account owner named in the sheet. Never share the login or password (Terms).
- A publication (the Ken Research one) is an editorial publication, not an ad channel. Posts must be real analysis, not offers.
- Profile and "About" say who runs it and that it is Ken Research's analyst publication. Be ready for brand verification.
- Verified email, 2FA on.
- Session: `.sessions/substack/<nickname>/`. The human creates the session by logging in once.

## 4. Cadence (our guidelines, not Substack rules)

- Warm-up: 2 to 3 weeks of reading and genuine comments and Notes on publications in the same field, no links, no Ken Research mentions.
- After warm-up: 1 publication post or 3 to 5 Notes a day at most, 2 to 3 genuine comments a day, restacks only for pieces we would endorse. Gaps of several minutes, random skip days.
- Minimal automation only: the human picks the target and reviews the text. A script may type approved text at human speed in a logged-in, visible window. No crawling or scraping, no unattended or scheduled runs, nothing that runs while logged out.
- Do not post the same Note or comment twice, or on several publications.

## 5. Content rules (every post, Note and comment)

1. Real analysis with a point of view: finding, number with year and unit, caveat, a real question. Own words, unique per post.
2. Affiliation visible: profile states Ken Research. When Ken Research data is used say so in plain first person.
3. Every figure traces to the report page or a named official source. No invented numbers, quotes or institutions. No competitor research firm named.
4. No link in a comment or Note unless it directly supports the point and the publication allows it. A link to our own report only where it helps the reader, at most one, plain URL with UTM (`src/utils/utm.ts`, Substack key to be confirmed).
5. No call to action, no sales language, no "link in bio" patterns, no mass tagging.
6. Do not copy other people's text. Quote with attribution only.
7. Never mass-add or import emails. Subscribers join by choice.

## 6. NEVER do

- Like, restack, comment on or subscribe to our own accounts' posts to boost them.
- Create extra accounts to get around a block, ban or suspension.
- Use a script to crawl, scrape or bulk-follow, bulk-like or bulk-comment.
- Run anything unattended or on a timer, including `masterCoordinator.ts` Substack batches.
- Import, buy or scrape email lists, or add people without consent.
- Impersonate another person, brand or organization, or use Substack's name or logo to imply endorsement.
- Share the login with a colleague.
- Argue with a publication's author in their comments, or repost something removed.

## 7. After acting

- Check the post or comment is visible logged out or in a private window.
- Reply to real responses the same day.
- If a comment is removed or an account is limited, stop, read the notice, and appeal only through tos@substackinc.com. Two removals on one publication means stop there. Any warning from Substack pauses the account for 14 days.
- Log each action (date, time, account, action, URL, result) in the sheet tab for Substack, same columns as "Reddit Activity".

## 8. How to measure

GA4 `substack / referral` sessions, subscribers gained, Note and comment engagement, posts still live after 7 days, branded search impressions. Review monthly. If removals or limits appear, cut link content and add more pure-analysis posts.

## 9. Known limits

Numbers in section 4 are cautious guidelines, not Substack rules. Substack does not publish its spam thresholds. This file does not guarantee that no account is limited.
