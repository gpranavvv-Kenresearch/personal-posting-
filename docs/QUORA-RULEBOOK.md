# Quora Rulebook (v1 draft, 2026-12-02)

Status: DRAFT. Written from the one Quora page that could be read in full plus a search summary. The Platform Policies, Question and Answer Policies and Terms pages returned errors, so every item marked UNVERIFIED must be read by a human on quora.com before any activity. Where this file and Quora's own current policy differ, Quora wins.

Same operating model as `REDDIT-RULEBOOK.md`: human-paced, visible browser, no scheduler, small daily numbers, every action logged. Quora is a sensitive platform for ban risk, so it stays out of `scheduler-new.ts` and `masterCoordinator.ts`.

## 1. What Quora itself says (verified)

Source: https://business.quora.com/resources/writing-on-quora-as-a-business (read in full 2026-12-02).

- "Self-promotion in answers is permitted only in the context of a sincere, helpful, and direct response, otherwise it is considered spam."
- "Self-promotional links that do not form a direct and helpful response to the question are not allowed in answers except in specific circumstances."
- "Answers promoting products or services must be associated with a Professional Business Profile."
- "Affiliate links are not allowed."
- "An answer should be understood without having to leave Quora. Answers that cannot be understood without navigating to an external site, or appear to be doing so for promotional purposes, may be considered spam."
- Copied text must sit in block quotes with a clear source attribution.
- A company can answer as a brand (Business Profile, "we") or through an individual profile ("I"). Quora describes individual profiles as ideal for experience-based answers in your industry.
- Repurposing a blog post is fine only if it genuinely answers the question. "Do not simply link to an external page."
- You may ask and answer your own question, which Quora says "allows you to link back to your own site".

## 2. Reported but not read directly (UNVERIFIED, from a search summary of Platform Policies)

Spam is said to include: posting the same content repeatedly; irrelevant answers or comments to drive traffic off Quora; editing questions to add links; posting questions to promote a business. Confirm on https://help.quora.com/hc/en-us/articles/360000470706-Platform-Policies.

## 3. Not covered, read by hand before starting (UNVERIFIED)

Automated access and scraping (Terms of Service), multiple accounts, voting manipulation, AI-generated content, comment rules, suspension and appeal steps, any account-age or reputation limits. Until read, assume the strictest reading: no scripts that crawl or read pages, no second account for the same person, no AI text pasted as is.

## 4. Accounts

- One real person per account, who actually uses it. Account owner named in the sheet.
- Use the individual profile for expertise answers ("I", disclosed employer in the bio and credentials). Open a Professional Business Profile before any answer that promotes a product, service or report.
- Bio states who runs it, for example: "Analyst at Ken Research. I answer market and industry questions." Website link in the bio profile field only.
- Verified email, 2FA on.
- Session: `.sessions/quora/<nickname>/`, accounts in `.accounts/accounts-quora.json` (not created yet). The human creates the session by logging in once.

## 5. Cadence (our guidelines, not Quora rules)

- Warm-up first: 2 to 3 weeks of genuine answers and upvotes on questions in the account's real field, no links, no Ken Research mention.
- Daily cap after warm-up: 2 to 3 answers, 5 to 10 upvotes, 3 to 5 follows. Never in a burst; keep gaps of several minutes. Skip days at random.
- A question gets one answer from us. Never answer the same question from two of our accounts.
- Minimal automation only: the human chooses the question and reviews the text. A script may open the page and type approved text at human speed. It does not crawl feeds, bulk-follow or bulk-upvote.

## 6. Content rules (every answer)

1. The answer must stand on its own: the finding, the number with its year and unit, the reasoning. A reader never needs to click anything.
2. Affiliation visible in the bio. If the answer uses Ken Research data, say so in plain first person in the answer ("I work at Ken Research; this figure is from our report on ...").
3. Every figure traces to the report page or a named official source. No invented numbers, quotes or institutions. No competitor research firm named.
4. Own words, unique per question. Never reuse an answer. No generic text that could fit any question.
5. A link to the report only when it directly helps the asker, at most 1 link, plain URL with UTM (`src/utils/utm.ts`, Quora key to be added), and only from a Professional Business Profile if it promotes a product or report. Never an affiliate link.
6. No call to action to buy, download or visit. No hashtags, no emoji strings, no sales language.

## 7. NEVER do

- Vote on, comment on, follow or "boost" another of our accounts' answers.
- Plant a question so our other account can answer it with a link.
- Post the same answer twice, or paste one answer into many questions.
- Edit someone's question to add a link.
- Ask a question only to promote a business.
- Add affiliate links.
- Use scripts to crawl Quora pages or bulk-follow or bulk-upvote.
- Create a new account to get around a collapse, block or ban.
- Hide that we work at Ken Research.

## 8. After posting

- Open the answer logged out to confirm it is visible and not collapsed.
- Reply to every real comment the same day.
- If an answer is collapsed or removed, read the reason, do not repost it, wait, and log it. Two removals on a topic means stop there. Any warning from Quora pauses the account for 14 days.
- Log each action (date, time, account, action, question URL, result) in the sheet tab for Quora, same columns as "Reddit Activity".

## 9. How to measure

GA4 `quora / referral` sessions, answer views and upvotes, follows, answers still visible after 7 days, branded search impressions in Search Console. Review monthly. If collapses rise, cut link answers and add more pure-expertise answers.

## 10. Known limits

Numbers in section 5 are cautious guidelines, not Quora rules. Quora does not publish its spam thresholds. Expect value from reputation and search visibility, not from direct traffic. This file does not guarantee that no answer is collapsed.
