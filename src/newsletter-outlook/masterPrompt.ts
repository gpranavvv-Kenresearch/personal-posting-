/**
 * masterPrompt.ts — the Ken Research "KENSIGHT SENIOR RETENTION EMAIL" master prompt
 * (provided by the user 2026-10-05), plus a PIPELINE REQUIREMENTS addendum that
 * resolves the conflicts found between that prompt and this codebase:
 *
 *  - no Company_Name / Recipient_Designation data exists  -> never use those tokens
 *  - output must be machine-parseable                     -> fixed section headings
 *  - recipients are matched by Industry                   -> TARGET INDUSTRIES line
 *  - the report page's size/forecast/CAGR may not reconcile -> use at most two
 *
 * The placeholders that DO survive into the stored draft are merged per recipient at
 * send time: {{First_Name}}, {{Senior_Name}}, {{Sender_Designation}}, {{SAMPLE_REPORT_LINK}}.
 */

const MASTER_PROMPT_BODY = `MASTER PROMPT — KENSIGHT SENIOR RETENTION EMAIL FOR NEW MARKET INTELLIGENCE REPORT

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
{{REPORT_URL}}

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
- Have all factual claims been verified?`;

/** Builds the full prompt sent to ChatGPT for one report. */
export function buildMasterPrompt(reportUrl: string, allowedIndustries: string[]): string {
  const industryList = allowedIndustries.map(i => `- ${i}`).join('\n');
  const addendum = `

PIPELINE REQUIREMENTS (these override anything above that conflicts)

1. The recipient's company name and designation are NOT available. Never use {{Company_Name}} or {{Recipient_Designation}}. Write for a senior executive in the broader industry with no designation-specific emphasis. Use the closing version without a company name.
2. The only placeholders allowed in the output are {{First_Name}}, {{Senior_Name}}, {{Sender_Designation}} and {{SAMPLE_REPORT_LINK}}. Write them exactly like that, with double curly braces.
3. Put this exact line first in your reply, before section 1:
TARGET INDUSTRIES: <one or more values separated by " | ">
Choose ONLY from the list below, copied exactly. Include the report's formal category plus any genuinely adjacent industries, and nothing else. Do not invent a value.
${industryList}
4. Use exactly these section headings, each on its own line: "1. Market Positioning", "2. Potential Market Sweet Spots", "3. Subject Line Options", "4. Final Email", "5. CTA Mapping". Write nothing after section 5.
5. In section 4, the line "Subject: ..." comes first, then the email. Use markdown only for **bold** and for links written as [anchor text](full url). The Executive Summary CTA must be [View the Executive Summary →](${reportUrl}). The Sample Report CTA must be [Download the Sample Report →](verified sample URL, or {{SAMPLE_REPORT_LINK}} if you cannot verify one).
6. If the market size, forecast value and CAGR shown on the page do not reconcile mathematically, use at most two of the three in the email. Never print numbers that contradict each other.
7. No em dashes anywhere in section 3 or section 4.
8. Do not add source citations or footnote links inside section 4.
9. End the email with the single line "Best Regards" and nothing after it. Do NOT write a name, designation, company or {{Senior_Name}} / {{Sender_Designation}} after it: the sender's corporate signature block is added automatically.`;
  return MASTER_PROMPT_BODY.replace('{{REPORT_URL}}', reportUrl) + addendum;
}

const REPORT_USED_PLACEHOLDER = '<REPORT USED URL>';

/**
 * Same master prompt, but the report is NOT supplied: only the industry is. ChatGPT first finds the newest
 * Ken Research report published in that industry (STEP 0), then runs every normal step on it, and states which
 * report it used on a "REPORT USED:" line so the pipeline can verify the choice (see parseMasterResponse).
 */
export function buildIndustryMasterPrompt(industry: string, industryPageUrl: string, allowedIndustries: string[] = [industry]): string {
  const base = buildMasterPrompt(REPORT_USED_PLACEHOLDER, allowedIndustries);

  const inputsOld = `REPORT URL:\n${REPORT_USED_PLACEHOLDER}`;
  if (!base.includes(inputsOld)) throw new Error('buildIndustryMasterPrompt: master prompt INPUTS block changed — update this builder');
  const inputsNew = [
    'REPORT URL:',
    '(Not supplied. You must find it yourself in STEP 0 below. Wherever this prompt says "REPORT URL" or "the supplied report page", it means the report you choose in STEP 0.)',
    '',
    `INDUSTRY: ${industry}`,
    ...(industryPageUrl ? [`KEN RESEARCH INDUSTRY PAGE: ${industryPageUrl}`] : []),
    'KEN RESEARCH LATEST-PUBLISHED FEED: https://www.kenresearch.com/feed/newly-published.xml',
    '',
    'STEP 0 — FIND THE NEWEST RELEVANT REPORT (do this first)',
    '',
    `Browse kenresearch.com and choose exactly ONE Market Intelligence Report that is (a) published on kenresearch.com under the industry "${industry}" (the report page's own breadcrumb shows this industry) and (b) the most recently published report in that industry that you can find. Use the industry page and the feed above; open candidate report pages to confirm the breadcrumb industry and the publication recency.`,
    'Use ONLY that one report for every later step. Ignore any earlier conversation, saved memory or previous email you may know of: base everything on the pages you open now.',
    'Do not use a report from a different industry, even if it is more recent.',
  ].join('\n');

  let prompt = base.replace(inputsOld, inputsNew);

  const ctaOld = `[View the Executive Summary →](${REPORT_USED_PLACEHOLDER})`;
  if (!prompt.includes(ctaOld)) throw new Error('buildIndustryMasterPrompt: Executive Summary CTA rule changed — update this builder');
  prompt = prompt.replace(ctaOld, '[View the Executive Summary →](the full URL of the report you chose in STEP 0)');

  const targetOld = 'TARGET INDUSTRIES: <one or more values separated by " | ">';
  if (!prompt.includes(targetOld)) throw new Error('buildIndustryMasterPrompt: TARGET INDUSTRIES rule changed — update this builder');
  prompt = prompt.replace(targetOld, `${targetOld}\nThen, on the very next line, write exactly: REPORT USED: <the full URL of the report you chose in STEP 0>`);

  if (prompt.includes(REPORT_USED_PLACEHOLDER)) throw new Error('buildIndustryMasterPrompt: an unreplaced report placeholder is left in the prompt');
  return prompt;
}
