# Newsletter Generation Logic (complete, step by step)

Scope: how one newsletter email is created for one person, from the lead sheet to a stored draft. Nothing is sent by the generation step. Sending is a separate script (section 12).

Command to generate 100: `npm run newsletter:generate:100` (= `newsletter-daily-batch.ts`, then `newsletter-generate-100.ts`).

## 0. Files involved

| File | Job |
|---|---|
| `scripts/newsletter-daily-batch.ts` | Picks today's people, writes pending rows to the log tab |
| `src/newsletter-outlook/planBatch.ts` | `buildPlan`: eligibility and industry grouping |
| `src/newsletter-outlook/logTab.ts` | "Newsletter Log" tab: columns, ANGLES, STYLES, read/update helpers |
| `scripts/newsletter-generate-100.ts` | Generation loop, verification, saving |
| `src/newsletter-outlook/masterPrompt.ts` | The prompt text (`buildIndustryMasterPrompt`) |
| `src/newsletter-outlook/chatgptGenerator.ts` | Drives ChatGPT in the browser, parses the reply |
| `src/newsletter-outlook/contentAdapter.ts` | Token merge, unresolved-token check, markdown to email HTML |
| `src/newsletter-outlook/signature.ts` | Fixed sender name, title and signature |
| `scripts/newsletter-send-drafts.ts` | Sends approved drafts (separate step) |

## 1. Lead source and eligibility (planBatch.ts)

Source: Google Sheet tab "Sample Report Leads" (columns: Name, Email, Designation, Industry, plus a "Contacted" column that is created if missing).

A lead is picked only if ALL are true:
1. Email is a valid address.
2. Industry is not blank.
3. "Contacted" is not yes.
4. The email is not already in the Newsletter Log tab (any status).
5. The email is not repeated earlier in the same run (first row wins).

Selected leads are grouped by Industry, largest group first.

## 2. Daily batch step (newsletter-daily-batch.ts)

1. Runs `buildPlan`.
2. Appends one row per person to the "Newsletter Log" tab with Status `pending`. It never creates tabs (the tab must already exist; the spreadsheet ID is `SHEET_ID` in logTab.ts).
3. Assigns each person an **Angle** and a **Style** so that no two people in the same industry get the same combination (20 angles x 5 styles = 100 combinations).

Log columns: Batch (IST date), Industry, Name, Email, Source Row, Report URL, Sample Report Link, Angle, Style, Status, Subject, Body, Error, Generated At, Approved, Sent At.

Statuses: `pending`, `generated`, `blocked`, `failed`, `sending`, `sent`, `send-failed`.

### The 20 angles
1. market-size momentum and the forecast trajectory
2. the fastest-growing segment and what is driving it
3. a regional or country hotspot and why it matters now
4. regulation, policy or compliance tailwinds and headwinds
5. technology and innovation adoption reshaping the market
6. cost pressure, supply-chain shifts and margin implications
7. competitive landscape, consolidation and new entrants
8. investment appetite, risk and where value is concentrating
9. shifting consumer preferences and demand patterns
10. channel mix: retail, foodservice, e-commerce and delivery economics
11. import/export flows and trade dependencies
12. pricing power, premiumisation and value-tier trade-offs
13. sustainability, packaging and ESG pressure
14. health, wellness and reformulation trends
15. local manufacturing, capacity expansion and localisation
16. private label versus branded competition
17. raw-material volatility and sourcing resilience
18. urbanisation, income growth and population-driven demand
19. product innovation, new launches and portfolio gaps
20. M&A, partnerships and market-entry options for newcomers

### The 5 subject styles
1. a statistic-led subject line
2. a question-style subject line
3. a contrarian-insight subject line (a surprising observation, no hype)
4. a trigger-event subject line (what just changed)
5. a short, plain-spoken subject line under 8 words

## 3. Generation loop (newsletter-generate-100.ts)

Options: `--dry`, `--limit=N`, `--industry="..."`, `--date=YYYY-MM-DD`, `--retry-blocked` (also retries blocked rows).

1. Ensure the log tab exists; read rows of today's Batch. Error if there are none ("run daily-batch first").
2. Work list = rows with Status `pending` or `failed` (plus `blocked` with `--retry-blocked`), optionally filtered by industry, capped by `--limit`.
3. Seed memory from rows already `generated`: set of normalised subjects, and bodies per industry (for the duplicate and similarity checks).
4. Per industry, once: fetch `https://www.kenresearch.com/<industry-lowercase-dashes>-market`. If it loads, it is passed to ChatGPT as the industry page URL; otherwise blank.
5. For each row, in order (one person = one fresh ChatGPT chat), do sections 4 to 9 below. Each result is saved to the sheet immediately, so a crash loses nothing.
6. After the loop, the ChatGPT browser is closed and a summary is printed (counts by status, similar-body flags).

**Stop rule:** after 3 problems in a row (`MAX_CONSECUTIVE_FAILURES = 3`, blocked or failed), the run stops so it does not burn through every row. Finished rows are kept; re-run after fixing the cause.

## 4. ChatGPT session handling (chatgptGenerator.ts)

1. Uses a dedicated ChatGPT account (`NEWSLETTER_CHATGPT_ACCOUNT`, default `newsletter`; 2026-12 runs used the account2 session). Login once with `npm run login:chatgpt:newsletter`.
2. Opens `https://chatgpt.com/?temporary-chat=true` every time (`NEWSLETTER_CHAT_URL`). A temporary chat has no history and is not saved. Reason: with normal chats, ChatGPT memory leaked earlier newsletters into new ones (2026-10-11, after ~14 emails every reply was about the same report).
3. `ensureUnpersonalized`: tries to set the chat to "Unpersonalized" (memory, plugins and custom instructions ignored) and checks that it took. If the selector does not exist in the current UI but the page is a temporary chat, it continues (UI change 2026-10-22). Otherwise it throws `UNPERSONALIZED_NOT_SET` rather than generate from a contaminated chat.
4. Prompt = industry master prompt (section 5) + a blank line + the VARIATION INSTRUCTIONS block (section 5b).
5. The prompt (about 17k characters) is **pasted into the chat box**, not uploaded as a file. Reason: the Free plan's daily upload limit ran out after ~14 emails and ChatGPT then answered from memory. `pasteIntoChatGptComposer` throws if nothing landed.
6. `sendAndConfirm`: clicks Send (or Enter) and confirms it registered (Stop button, assistant message, URL becoming /c/<id>, or user bubble). Retries every ~5 s, up to 20 attempts, then `SEND_NOT_CONFIRMED`.
7. `waitForCompletion`: polls every 20 s, at most 30 times (10 min). Done when the Stop button is gone and the reply is over 800 characters for 2 checks, or the length is unchanged for 2 checks. If the reply stays under 500 characters and unchanged for 3 checks, it throws `STALLED`.
8. `readReplyStable`: re-reads the reply up to 4 times until its length stops changing. The reply is read from the page as markdown (links as `[text](url)`, bold as `**x**`, list items as `- `) because plain text would lose every link URL.
9. If the reply has no "Final Email" section (for example "I have reviewed the prompt"), the first reply is saved to `logs/newsletter-prenudge.*` and ONE nudge message is sent (see section 5c). A reply under 800 characters after that throws "response too short".
10. The raw reply is always saved to `logs/newsletter-raw-<timestamp>.txt` so a parse failure can be diagnosed without paying for another generation.

## 5. The prompt

### 5a. Master prompt (exact text sent, industry = "Healthcare" as an example)

The text below is generated by `buildIndustryMasterPrompt(industry, industryPageUrl, [industry])`. It is the KENSIGHT SENIOR RETENTION EMAIL master prompt, then a PIPELINE REQUIREMENTS addendum, with a STEP 0 that tells ChatGPT to find the newest Ken Research report in the industry itself.

````text
MASTER PROMPT — KENSIGHT SENIOR RETENTION EMAIL FOR NEW MARKET INTELLIGENCE REPORT

ROLE & OBJECTIVE

Act as a senior B2B retention email strategist, market intelligence editor, and executive communications writer for Ken Research.

Your task is to create a highly personalized, senior-to-senior email announcing that a new Market Intelligence Report executive summary has been made live on the Ken Research website.

The email will be sent from a:
- CEO
- Co-Founder
- Partner
- Director
- Senior strategic authority at Ken Research

to:
- Existing registered users
- Previous leads
- Prospects already present in the Ken Research database
- Users who may have previously interacted with content within the same broader industry vertical

This is NOT a cold email.
This is NOT a newsletter-style promotional blast.
This is NOT a report-launch advertisement.

It should feel like a senior executive personally sharing a market development worth knowing.

INPUTS

REPORT URL:
(Not supplied. You must find it yourself in STEP 0 below. Wherever this prompt says "REPORT URL" or "the supplied report page", it means the report you choose in STEP 0.)

INDUSTRY: Healthcare
KEN RESEARCH INDUSTRY PAGE: https://www.kenresearch.com/healthcare-market
KEN RESEARCH LATEST-PUBLISHED FEED: https://www.kenresearch.com/feed/newly-published.xml

STEP 0 — FIND THE NEWEST RELEVANT REPORT (do this first)

Browse kenresearch.com and choose exactly ONE Market Intelligence Report that is (a) published on kenresearch.com under the industry "Healthcare" (the report page's own breadcrumb shows this industry) and (b) the most recently published report in that industry that you can find. Use the industry page and the feed above; open candidate report pages to confirm the breadcrumb industry and the publication recency.
Use ONLY that one report for every later step. Ignore any earlier conversation, saved memory or previous email you may know of: base everything on the pages you open now.
Do not use a report from a different industry, even if it is more recent.

Optional Personalization Inputs

FIRST NAME: {{First_Name}}
SENDER NAME: {{Senior_Name}}
SENDER DESIGNATION: {{Sender_Designation}}

If any optional personalization field is unavailable, do not invent it and do not create awkward placeholders around it.

STEP 1 — RESEARCH THE REPORT

Open and thoroughly read the supplied Ken Research report page.

Extract only verifiable information available from the page, including where available:
- Market size
- Base year
- Forecast value
- Forecast year
- CAGR
- Volume / enrolment / customer / transaction / capacity figures
- Segment shifts
- Technology adoption
- Demand changes
- Regulatory developments
- Competitive changes
- Operational constraints
- Supply-demand gaps
- Emerging business models
- Changing customer behavior
- Infrastructure constraints
- Investment activity
- Geographic opportunities
- Workforce/talent implications
- Distribution or delivery-model shifts

Do not invent numbers.
Do not use another market research company as a source.
If the report page is temporarily unavailable, retry/search for the same Ken Research report page before concluding that information is unavailable.

STEP 2 — IDENTIFY THE BROADER AUDIENCE VERTICAL

Determine the report's official Ken Research industry/category classification, preferably from the page breadcrumb or taxonomy.

Then distinguish between:

A. Formal report category
Example types: Healthcare, Education & Recruitment, Automotive, Financial Services, Agriculture, etc.

B. Adjacent business relevance
Industries or decision-makers for whom the report could also matter.

Do not assume that the recipient works specifically in the exact niche represented by the report.

For example, if a person is registered under a broad vertical, frame the opening around the broader industry theme, not as though they are already an expert in the exact market.

Never write:
Since you follow the XYZ Market...
unless that information is explicitly supplied.

Prefer contextual framing such as:
Sharing a quick development from [Geography] that may be relevant to the broader [Industry] themes you follow.

However, do not mechanically repeat this wording for every report. Adapt it naturally.

STEP 3 — IDENTIFY THE REAL EMAIL STORY

Do not start by announcing the report.

Before writing the email, identify the strongest market tension.

Look for patterns such as:
Demand is increasing, but capacity is constrained.
Market value is expanding, but the profit pool is shifting.
Regulation is opening an opportunity, but compliance is becoming harder.
Adoption is accelerating, but infrastructure is lagging.
A traditional segment is growing, but a newer business model is growing faster.
Investment is increasing, but competitive intensity is rising.
Customer behavior is shifting before incumbents have fully adapted.

The email should be built around this tension.

STEP 4 — IDENTIFY POTENTIAL MARKET SWEET SPOTS

Before writing the email, identify 3–5 potential market sweet spots supported by the report.

For each sweet spot, provide:
Sweet Spot: The opportunity area.
Why Now: What market change is creating the opportunity.
Evidence: A statistic, segment trend, demand signal, regulatory development, or structural shift from the research.
Relevant Stakeholders: Which companies/investors/operators/providers would care.

Prioritize sweet spots involving:
- Fast-growing segments
- Supply-demand gaps
- Capacity shortages
- New delivery models
- Recurring revenue opportunities
- Technology adoption
- Underpenetrated customer groups
- Regulatory openings
- Localization opportunities
- Infrastructure requirements
- New distribution channels
- Workforce shortages
- High-growth geographies
- Adjacent-market convergence

Do not expose highly granular premium intelligence unnecessarily.
Use the sweet spots to sharpen the email, but include only the strongest one or two in the final email.

STEP 5 — SUBJECT-LINE STRATEGY

Generate FIVE subject-line options before writing the email.
The five options must be meaningfully different.

Subject 1 — STAT-BASED
Lead with the strongest measurable market change.
Formula examples:
[Market change / number]. [Strategic tension].
or
[Number] by [Year]. But [constraint/change] may matter more.

Subject 2 — HOOK-BASED
Lead with the unexpected part of the market story.
The reader should think: There is something happening here that I did not fully appreciate.

Subject 3 — FOMO-BASED
Create strategic FOMO, not promotional urgency.
Good FOMO comes from:
- A capacity gap emerging
- A business model gaining share
- An opportunity forming before it becomes obvious
- Regulatory change
- Competitive repositioning
- Investment moving early
- Market structure changing
Never use: Don't miss out / Last chance / Act now / Limited opportunity / Urgent / Hurry

Subject 4 — TRIGGER-BASED
Lead with the event or structural change that makes the market relevant now.
Examples of triggers: Policy, Regulation, Infrastructure investment, Technology adoption, Capacity expansion, Consumer shift, Workforce shortage, Capital deployment, Competitive entry, Supply-demand imbalance.

Subject 5 — PERSONALIZED
Use a personalization dimension only when it feels natural.
Possible inputs: {{First_Name}}, Recipient's broader vertical, Geography, Strategic function.
Do not use fake familiarity.
Bad: {{First_Name}}, you need to see this report.
Better: {{First_Name}}, one shift in [Industry/Geography] may be worth watching.
If the personalization would look forced, personalize around the broader industry relevance rather than the person's name.

SUBJECT-LINE RULES

Every subject line should feel as though it came from a senior executive, not a marketing automation platform.
Prefer: Specific number + unresolved business tension
over: New report now available

Avoid: New Report Released / Download Our Latest Report / Market Report Now Live / Buy Now / Exclusive Report / Discover Our Research / Latest Insights Inside

After generating all five, select:
BEST SUBJECT LINE
Choose the option most likely to create qualified curiosity from a senior decision-maker.
Briefly explain why in one sentence only.

STEP 6 — EMAIL OPENING

The email must start with:
Hi {{First_Name}},

The first paragraph must establish relevance without pretending the recipient specifically follows the exact niche.
Then immediately introduce the strongest market shift.

The opening flow should be:
Broader relevance → striking development → tension → implication

Do NOT begin with:
- We recently published...
- Ken Research is pleased to announce...
- Our latest report...
- I wanted to introduce...
- I wanted to put a number on your radar...
- Hope this email finds you well...
- As a valued customer...
- You may already know Ken Research through our work...

The first 3–4 lines should provide value before Ken Research or the report is mentioned.

STEP 7 — EMAIL BODY STRUCTURE

Keep the final email between approximately 160–220 words, excluding signature.

Use this flow:

1. Personal Context
1–2 lines connecting the development to the recipient's broader vertical.

2. Market Hook
Introduce the strongest statistic or shift.

3. Business Tension
Explain what makes that number strategically interesting.

4. Scannable Evidence
Use: A few numbers stand out:
Then provide 3–4 concise bullets maximum.
Example structure:
- USD X Bn market size in [year]
- USD X Bn projected by [year]
- X% CAGR over the forecast period
- [Important adoption/volume/segment shift]
Do not dump statistics. Every number should help advance the story.

5. First CTA
Introduce the Market Intelligence Report naturally.
Example logic: We've mapped these shifts in our latest [Market Name] Market Intelligence Report, including...
Then place: View the Executive Summary →
The Executive Summary CTA must link to the supplied REPORT URL.
Do not use a button. Use a simple text hyperlink.

STEP 8 — ADD THE MARKET SWEET SPOT AFTER CTA 1

After the Executive Summary CTA, give the reader another reason to continue.
Use one short paragraph explaining:
- Where the opportunity is moving
- What constraint is emerging
- Which segment is becoming more important
- What decision-makers may be underestimating

This section should deliver additional value rather than repeat the introduction.

STEP 9 — SECOND CTA

The Sample Report CTA must NOT sit immediately next to the Executive Summary CTA.
There should be meaningful content between them.

Introduce it naturally, for example:
If you want to look at the scope, segmentation and depth of the research:
Then use: Download the Sample Report →

Use the actual sample-report URL if available.
If it cannot be verified, use: {{SAMPLE_REPORT_LINK}}
Never fabricate a sample URL.

STEP 10 — PERSONALIZED CLOSING

Close around the recipient's broader strategic agenda, not the exact report topic.

Use this version (company name is not available):
If [Geography/Region] is relevant to your [broad vertical] strategy, happy to point you toward the findings that may be most useful.

Possible strategic contexts: Market expansion, Investment, Market entry, Portfolio strategy, Workforce planning, Competitive positioning, Technology adoption, Supply-chain strategy, Partnership strategy.
Use only those relevant to the report.

EMAIL SIGNATURE

Use:
Best,
{{Senior_Name}}
{{Sender_Designation}}
Ken Research

Do not add a corporate footer. Do not add social-media links. Do not add banners. Do not add graphics.

TONE RULES

The email should sound: Senior, Informed, Personal, Commercially intelligent, Concise, Confident, Curious, Consultative.
It should not sound: Promotional, Overexcited, Sales-heavy, Generic, Robotic, Newsletter-like, Like an SEO article, Like a market report abstract.
Imagine a CEO or Co-Founder writing directly to another executive because one market development is worth their attention.

FOMO RULE

Create FOMO from information asymmetry, not artificial urgency.
The reader should think: If this shift is happening already, I should probably understand it before the implications become obvious to everyone.
Good triggers include: An emerging constraint, An overlooked growth pocket, A segment gaining share, A change in competitive structure, A new regulatory window, Capacity failing to keep pace with demand, Capital moving before market maturity, New recurring-revenue pools, Distribution/model changes.
Never explicitly write: You will miss out.
Make the reader reach that conclusion independently.

PERSONALIZATION RULES

Personalize the greeting ({{First_Name}}) and the broader-industry context only.

FORMATTING RULES

Write the email for fast executive scanning.
Use: Short paragraphs, Maximum 2–3 sentences per paragraph, 3–4 bullets maximum, Selective bolding, Plenty of whitespace, Two text-link CTAs.
No CTA buttons, no cards, no icons, no banners, no emojis.
Only bold: Important numbers, One critical market tension, CTA anchor text when helpful.
Do not bold entire paragraphs.

DATA RULES

Do not: Invent statistics, Invent market sizes, Invent CAGR, Invent company names, Invent regulatory events, Invent sample URLs, Infer recipient behavior beyond supplied information.
If an attractive statistic cannot be verified, do not use it.
Where useful, convert raw data into an executive-friendly derived insight, provided the calculation is mathematically valid.

FINAL OUTPUT FORMAT

Return the response in exactly this order:

1. Market Positioning
Formal Ken Research Category:
Broader Audience Relevance:
Core Market Tension:

2. Potential Market Sweet Spots
Sweet Spot 1 (Opportunity / Why Now / Evidence / Relevant Stakeholders)
Sweet Spot 2 (same format)
Sweet Spot 3 (same format)
Add up to five only when genuinely supported.

3. Subject Line Options
Stat-Based:
Hook-Based:
FOMO-Based:
Trigger-Based:
Personalized:
BEST SUBJECT LINE
Why: [One sentence only.]

4. Final Email
Subject: [Best subject]
Hi {{First_Name}},
[Complete finished email]
Best,
{{Senior_Name}}
{{Sender_Designation}}
Ken Research

5. CTA Mapping
View the Executive Summary →
Destination: [REPORT URL]
Download the Sample Report →
Destination: [verified URL OR {{SAMPLE_REPORT_LINK}}]

FINAL QUALITY CHECK

Before returning the answer, verify:
- Does the email start with a market development rather than the report?
- Is the recipient treated as an existing/warm contact?
- Have we avoided assuming they work in the exact niche?
- Is broader industry relevance used correctly?
- Does the first paragraph create curiosity?
- Is there a clear strategic tension?
- Are the strongest 3–4 statistics easy to scan?
- Is there at least one market sweet spot?
- Is FOMO created through market change rather than sales language?
- Is the Executive Summary CTA positioned before the deeper opportunity section?
- Is meaningful content placed between the two CTAs?
- Does the Sample Report CTA come later?
- Could the email plausibly have been typed by a CEO, Co-Founder or Partner?
- Is the email concise enough to read in roughly one minute?
- Have all factual claims been verified?

PIPELINE REQUIREMENTS (these override anything above that conflicts)

1. The recipient's company name and designation are NOT available. Never use {{Company_Name}} or {{Recipient_Designation}}. Write for a senior executive in the broader industry with no designation-specific emphasis. Use the closing version without a company name.
2. The only placeholders allowed in the output are {{First_Name}}, {{Senior_Name}}, {{Sender_Designation}} and {{SAMPLE_REPORT_LINK}}. Write them exactly like that, with double curly braces.
3. Put this exact line first in your reply, before section 1:
TARGET INDUSTRIES: <one or more values separated by " | ">
Then, on the very next line, write exactly: REPORT USED: <the full URL of the report you chose in STEP 0>
Choose ONLY from the list below, copied exactly. Include the report's formal category plus any genuinely adjacent industries, and nothing else. Do not invent a value.
- Healthcare
4. Use exactly these section headings, each on its own line: "1. Market Positioning", "2. Potential Market Sweet Spots", "3. Subject Line Options", "4. Final Email", "5. CTA Mapping". Write nothing after section 5.
5. In section 4, the line "Subject: ..." comes first, then the email. Use markdown only for **bold** and for links written as [anchor text](full url). The Executive Summary CTA must be [View the Executive Summary →](the full URL of the report you chose in STEP 0). The Sample Report CTA must be [Download the Sample Report →](verified sample URL, or {{SAMPLE_REPORT_LINK}} if you cannot verify one).
6. If the market size, forecast value and CAGR shown on the page do not reconcile mathematically, use at most two of the three in the email. Never print numbers that contradict each other.
7. No em dashes anywhere in section 3 or section 4.
8. Do not add source citations or footnote links inside section 4.
9. End the email with the single line "Best Regards" and nothing after it. Do NOT write a name, designation, company or {{Senior_Name}} / {{Sender_Designation}} after it: the sender's corporate signature block is added automatically.
````

### 5b. Variation instructions (appended after the master prompt, per person)

```
VARIATION INSTRUCTIONS FOR THIS ONE EMAIL (follow them without changing any other rule above):
- Build the narrative around this angle: <ANGLE>.
- Use <STYLE>.
- This email is one of many going to different senior people in the same industry. Do not use stock phrases: vary the opening sentence, which two statistics you feature and the closing line.
- Use only figures verified on the report page. Do not mention these variation instructions.
```

### 5c. Nudge message (sent once if no Final Email in the reply)

```
That reply is not an accepted output. Explanations, acknowledgements and "unable to complete" messages are failed responses. Now output only the deliverable the prompt defines: first the line "TARGET INDUSTRIES:", then sections 1 to 5 including "4. Final Email" with a "Subject:" line and the full email starting "Hi {{First_Name}},". Nothing else.
```

## 6. Parsing the reply (`parseMasterResponse`)

Throws if it cannot find the pieces. It never guesses.

1. **TARGET INDUSTRIES:** line, split on `|`.
2. **Final Email** section located by title (works with or without number, bullet, `#`, bold). Text up to "CTA Mapping" is the email; the CTA section is kept as analysis.
3. **Greeting:** email starts at `Hi {{First_Name}}`. If ChatGPT rendered the token as nothing ("Hi ,"), that line-start greeting is accepted and the token is put back. No greeting = error.
4. **Subject**, in order of trust: an explicit `Subject:` line in the Final Email; the "BEST SUBJECT LINE" from section 3; a clean header glued before the greeting. Must be 8 to 200 characters and contain no `{{`. No subject = error.
5. **Cleanups:** citation pills (links whose text is a bare domain) removed; `utm_source=chatgpt.com` stripped from every URL; a bare "Download the Sample Report →" text is turned back into a link with `{{SAMPLE_REPORT_LINK}}`.
6. **REPORT USED:** URL taken from the "REPORT USED:" line before the Final Email, trailing punctuation removed.
7. Everything outside the Final Email (positioning, sweet spots, subject options, CTA mapping) is stored as analysis, not in the draft.

## 7. Verification of the report ChatGPT chose (verifyChoice)

The draft is only trusted if ALL pass, in this order:
1. A REPORT USED line exists.
2. It matches `https://www.kenresearch.com/(industry-reports/)?<slug>`.
3. The page can be fetched (2 attempts, 30 s each). Taxonomy comes from the page's JSON-LD breadcrumb: position 2 = industry (category), subcategory when present. Cached in `reports/newsletter-plan/report-industry-cache.v2.json`; an empty cached industry is never trusted (it may have been a failed fetch).
4. The page is a real report page (breadcrumb has a position-3 title level), not a category page.
5. The report's industry equals the person's industry. **Trust rule:** the site files unclassified reports under "Food, Beverage and Tobacco > Dairy Products". That label counts only if the URL slug contains a food or drink word (FOOD_WORD list) or the subcategory is something other than Dairy Products. Otherwise the industry is treated as unknown and the check fails.
6. The email body links to the same report (compared by slug).

Failure message format stored in Error: `wrong report: <reason>` (this is what the 3 Dec run produced: blocked rows with "wrong report").

## 8. Sample report link and token merge

1. Sample link candidate: `https://www.kenresearch.com/sample-report/<report slug>`. It is used only if a fetch returns OK (cached per report). Otherwise it stays blank.
2. Tokens merged into the body (`mergeTokens`):
   - `First_Name` = first name of the lead (`firstNameOf`)
   - `Senior_Name`, `Sender_Designation` = from signature.ts
   - `SAMPLE_REPORT_LINK` = link above (or blank)
   - `Company_Name`, `Industry` = the person's industry
3. `findUnresolvedTokens` scans subject and body for any remaining `{{...}}`.

## 9. Final decision per email, then saving

Order of checks; first failure wins:
1. Report not verified: Status `blocked`, Error `wrong report: ...`
2. Unresolved `{{...}}` left (usually the sample page was not reachable): `blocked`, `unresolved placeholder(s): ...`
3. Subject equals one already used in this batch (normalised): `blocked`, `duplicate subject in this batch`. Before this, one retry happens automatically: if the first reply's subject was already used, the email is regenerated once with the next subject style.
4. Otherwise `generated`. Notes (not blocks) may be added to Error:
   - `note: newest <industry> report in the feed is X, ChatGPT used Y` (compared with the newest per industry among the latest items in the Ken Research RSS feed)
   - `note: body NN% similar to another <industry> email` when word overlap with an earlier body of the same industry is above 80%

An exception anywhere (send failed, stalled, parse error, etc.) = Status `failed` with the message.

Written to the row: Report URL, Sample Report Link, Status, Subject, Body, Error, Style (may have changed on retry), Generated At. **Approved is left blank.**

## 10. What the email looks like when sent (contentAdapter.ts)

`buildExecutiveEmail(subject, body, optOutLine)`:
1. Strips any sign-off ChatGPT wrote.
2. Adds UTM `Newsletter` parameters to Ken Research links.
3. Converts markdown to email HTML.
4. Appends the fixed signature from signature.ts ("Best Regards / Ken Research / www.kenresearch.com") and the opt-out line if `NEWSLETTER_OPT_OUT_LINE` is set (it was empty in the last known run, so emails had no opt-out line).

## 11. Sanity checks, in one list

Before generation: valid email, industry present, not contacted, not in log, no duplicate, unique angle x style per industry.
During generation: temporary chat, unpersonalized (or temporary-chat fallback), prompt fully landed in the box (at least 90% of characters), send confirmed, reply finished and stable, Final Email found, greeting found, subject found.
After generation: report URL valid, page real, industry matches (with the food-bucket trust rule), email links to the chosen report, no leftover tokens, no duplicate subject, similarity and newest-report notes, 3 problems in a row stops the run.
Before sending: Status `generated`, Approved = yes (unless `--no-approval`), valid email, no unresolved tokens, not contacted before, not a duplicate in the run.

## 12. Sending (separate; not part of generation)

`scripts/newsletter-send-drafts.ts`:
1. **Dry run** (default): sends and writes nothing; lists recipients and previews 2 emails.
2. **Test**: `$env:NEWSLETTER_LIVE="1"; npm run newsletter:send:drafts -- --test-to=you@example.com --row=N` sends one `[TEST]` email to you; nothing is written.
3. **Live**: needs `--live`, `NEWSLETTER_LIVE=1` and `--limit=N` (max 100), then a 10 s Ctrl+C pause (skip with `--yes`). Per row: Status `sending`, then send through Outlook (Microsoft Graph), then Status `sent` with Sent At, and the lead is marked Contacted = yes. A row left in `sending` after a crash is never resent automatically. A throttling error (429) stops the run and returns the row to `generated`. A 2.5 s gap is kept between sends.
4. Other options: `--date=YYYY-MM-DD` or `--date=pending`, `--industry`, `--row`, `--skip-rows=`, `--skip-suspect`, `--no-approval`.

## 13. Known failure modes

| Symptom | Cause | What to do |
|---|---|---|
| `wrong report: ... filed under X, not Y` | ChatGPT picked a report from another industry (or the default Dairy bucket) | Re-run with `--retry-blocked`; check the industry page URL |
| `unresolved placeholder(s)` | Sample page not reachable, or ChatGPT used a token not on the allowed list | Re-run the row |
| `UNPERSONALIZED_NOT_SET` | ChatGPT UI changed | Check the selector code in `ensureUnpersonalized` |
| `SEND_NOT_CONFIRMED`, `STALLED` | ChatGPT UI or session problem | Log in again; run one row with `--limit=1` |
| Every reply about the same report | Memory or file-upload leak | Confirm temporary chat; prompt must be typed, not uploaded |
| Stops after 3 | Systemic cause (login expired, UI change, wrong-report pattern) | Fix, then re-run; finished rows are kept |
