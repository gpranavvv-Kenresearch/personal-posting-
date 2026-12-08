# Platform-wise content mapping and distribution process

Written 2026-11-26 from `npm run intel -- platforms` and `npm run intel -- content`
(intelligence DB, 198 Ken Research pages with traffic, 35+ platforms).

**Read this first.** Every number below is *observational*. Nothing here shows that a
content trait *causes* more traffic. The correlations were measured on Ken Research's own
pages, not per platform, so they cannot say what works on Medium vs HackMD. Where a
mapping rests on the nature of the platform instead of data, it says so.

## 1. What the data says (observational, not causal)

Content traits vs Ken Research page traffic (n = 198 pages, Pearson r):

| Trait | vs sessions | vs clicks |
|---|---|---|
| Word count | weak positive (0.22) | negligible (0.03) |
| Images | weak negative (-0.25) | negligible (-0.03) |
| Headings | weak negative (-0.22) | negligible (-0.01) |
| Links | weak negative (-0.18) | negligible (0.00) |
| Readability | weak negative (-0.16) | negligible (-0.02) |
| Title length | negligible (-0.04) | weak negative (-0.12) |

All effects are weak (|r| < 0.3). Read them as "worth testing", not "do this". For example
"longer pages had somewhat more sessions" may simply mean the long pages cover bigger
markets. There is no leads data yet (Pipedrive access will not be granted), so nothing
here relates to leads.

Platform results (sessions per post, indexation) so far:

| Platform | Posts | Indexed | Sessions/post | Verdict |
|---|---:|---:|---:|---|
| Dev.to | 158 | n/a | 4.44 | keep |
| Facebook | 1256 | 25% | 2.80 | keep |
| Note | 258 | 4% | 2.77 | investigate |
| Blogger | 748 | 0% | 0.85 | investigate |
| LinkedIn | 337 | 0% | 0.75 | investigate |
| Medium | 331 | 8% | 0.15 | investigate |
| LinkedIn Pulse | 299 | 6% | 0.04 | investigate |
| X | 893 | n/a | 0.03 | investigate |
| HackMD | 868 | 0% | 0.00 | investigate |
| Mataroa | 735 | 0% | no data | insufficient |
| Google Sites | 1645 | 0% | 0.00 | investigate |

Sessions come from imported GA4 CSVs and are monthly aggregates, so they are a rough
signal. "Indexed" is a SERP check on a sample.

## 2. Mapping: content type per platform

"Basis" says whether the choice rests on data or only on how the platform works.

| Platform group | Content type to send | Basis |
|---|---|---|
| Medium, LinkedIn Pulse, Blogger (long-form HTML) | Full article, 1000-1500 words, one H1, short intro, clear sections, one link to the Ken Research report | Platform nature. Word count has a weak positive link to sessions. |
| HackMD (Markdown) | Same article in Markdown, topics set (1-5, mandatory to publish) | Platform nature. 0% indexed so far, so test before scaling. |
| Facebook, LinkedIn post, X (short social) | Short post, headline stat plus link. Facebook/LinkedIn hard cap 2,280 characters, X 280 | Cap is a rule. Facebook is the only social platform with indexation (25%). |
| Dev.to | Technical or data-angle article | Best sessions/post (4.44), small sample. |
| PdfHost, 4shared, MediaFire, Archive.org, Scribd (document hosts) | PDF of the report extract | Platform nature. No traffic data yet. |
| Bookmark/aggregator sites (Pearltrees, Raindrop, Instapaper) | Title, one-line summary, link | Platform nature. |

Not mapped yet: Notion, Coda, Tumblr, Telegraph, Velog, Note and others show too little
or no outcome data to justify a content rule beyond the default article.

## 3. How distribution works end to end

1. **Source rows.** Report URLs come from the Google Sheet (Social Media, New Logic).
2. **Content.** Blogs for Medium, LinkedIn Pulse, Blogger and HackMD are generated into
   the `Platform Content` tab (one column block per platform). Other platforms read
   their content from New Logic / Social Media.
3. **Cron.** `scheduler-new.ts` runs 68 slots a day (10:30-18:20 IST), at most
   `SLOT_CONCURRENCY` browser batches at once. Each runner picks rows, posts, and writes
   the URL and status back to the same sheet row. Platform Content rows that fail are
   marked `Failed: <reason>` and are not retried until the cell is cleared.
4. **Intelligence cycle (19:30 IST).** Read-only: ingests the sheet, checks indexation,
   scores reports, analyses platforms and content, and generates interlink proposals.
   GA4/GSC data comes only from CSVs Pranav imports with `npm run intel import-performance`.
5. **Interlinking.** Proposals are generated for the audit report only. A human approves
   each one (`npm run intel approve <id> --by <name>`). `apply` is a dry run unless
   `--apply` is given. Only HackMD and Mataroa are editable. Each link carries the UTM of
   the page it is placed on. The live page must be re-fetched afterwards (see gap below).
6. **Review.** The proof dashboard (`npm run intel dashboard`) shows all of the above.

## 4. Known gaps

- Content correlation is not split by platform. It needs per-platform traffic.
- Post-apply re-check exists (`verifyApplied` in `interlink/apply.ts`) but nothing calls
  it after `apply --apply`, so a link is not re-checked automatically yet.
- The only editable platforms (HackMD, Mataroa) show 0% indexation, so links placed there
  may carry little value. Review this before applying anything.
- Interlink anchors are chosen by word overlap only and several are generic ("market").
