/**
 * Header-driven access to the Hermes Content Engine Master spreadsheet.
 *
 * Every active platform owns one tab. Posting code reads pending rows from
 * that tab and writes the outcome back to the same row in the same tab.
 * Saturated-blue tabs are intentionally not listed here.
 */
import { google } from 'googleapis';
import fs from 'node:fs';
import 'dotenv/config';
import { MAIN_SHEET_ID } from '../config/sheetIds.js';
import { guardSheetsClient } from '../config/tabGuard.js';
import type { SheetRow } from './sheets.js';

export type IndividualPlatformKey =
  | 'x' | 'facebook' | 'linkedin' | 'tumblr' | 'instagram'
  | 'medium' | 'linkedinPulse' | 'blogger' | 'hackmd' | 'linkmate'
  | 'googleSites' | 'notion' | 'coda' | 'note' | 'velog' | 'mataroa'
  | 'pearltrees' | 'pdfhost' | 'fourShared' | 'archiveOrg' | 'mediaFire';

type PlatformKind = 'social' | 'blog' | 'bookmark' | 'document';

interface PlatformTabConfig {
  tab: string;
  kind: PlatformKind;
  title?: string;
  description?: string;
  seoTitle?: string;
  seoDescription?: string;
  content?: string;
  generatedAt?: string;
  image?: string;
  localImage?: string;
  pdfPath?: string;
  lastPosted: string;
  batch: string;
  postedUrl: string;
  status: string;
  error: string;
}

export const INDIVIDUAL_PLATFORM_TABS: Record<IndividualPlatformKey, PlatformTabConfig> = {
  x: {
    tab: 'X', kind: 'social', content: 'X Post', image: 'Images URL', localImage: 'Social Post Image Path',
    lastPosted: 'Last Posted X', batch: 'X Batch', postedUrl: 'X Posted URL', status: 'X Post Status', error: 'X Error',
  },
  facebook: {
    tab: 'Facebook', kind: 'social', content: 'Facebook Post', generatedAt: 'Facebook Generated At', image: 'Images URL', localImage: 'Social Post Image Path',
    lastPosted: 'Last Posted Facebook', batch: 'Facebook Batch', postedUrl: 'Facebook Posted URL', status: 'Facebook Post Status', error: 'Facebook Error',
  },
  linkedin: {
    tab: 'LinkedIn Post', kind: 'social', content: 'LinkedIn Post', generatedAt: 'LinkedIn Generated At', image: 'Images URL', localImage: 'Social Post Image Path',
    lastPosted: 'Last Posted LinkedIn', batch: 'LinkedIn Batch', postedUrl: 'LinkedIn Posted URL', status: 'LinkedIn Post Status', error: 'LinkedIn Error',
  },
  tumblr: {
    tab: 'Tumblr', kind: 'social', content: 'Tumblr Post', generatedAt: 'Tumblr Generated At', image: 'Images URL', localImage: 'Social Post Image Path',
    lastPosted: 'Last Posted Tumblr', batch: 'Tumblr Batch', postedUrl: 'Tumblr Posted URL', status: 'Tumblr Post Status', error: 'Tumblr Error',
  },
  instagram: {
    tab: 'Instagram', kind: 'social', content: 'Instagram Post', generatedAt: 'Instagram Generated At', image: 'Images URL', localImage: 'Social Post Image Path',
    lastPosted: 'Last Posted Instagram', batch: 'Instagram Batch', postedUrl: 'Instagram Posted URL', status: 'Instagram Post Status', error: 'Instagram Error',
  },
  medium: {
    tab: 'Medium', kind: 'blog', title: 'Medium Title', description: 'Medium Subtitle', seoTitle: 'Medium SEO Title', seoDescription: 'Medium SEO Description', content: 'Medium Article (HTML)', generatedAt: 'Medium Generated At', image: 'Cover Image URL', localImage: 'Local Image Path',
    lastPosted: 'Last Posted Medium', batch: 'Medium Batch', postedUrl: 'Medium Posted URL', status: 'Medium Post Status', error: 'Medium Error',
  },
  linkedinPulse: {
    tab: 'LinkedIn Pulse', kind: 'blog', title: 'LinkedIn Pulse Title', description: 'LinkedIn Pulse Meta Description', seoTitle: 'LinkedIn Pulse SEO Title', seoDescription: 'LinkedIn Pulse Meta Description', content: 'LinkedIn Pulse Article (HTML)', generatedAt: 'LinkedIn Pulse Generated At', image: 'Cover Image URL', localImage: 'Local Image Path',
    lastPosted: 'Last Posted LinkedIn Pulse', batch: 'LinkedIn Pulse Batch', postedUrl: 'LinkedIn Pulse Posted URL', status: 'LinkedIn Pulse Post Status', error: 'LinkedIn Pulse Error',
  },
  blogger: {
    tab: 'Blogger', kind: 'blog', title: 'Blogger Title', description: 'Blogger Search Description', seoDescription: 'Blogger Search Description', content: 'Blogger Article (HTML)', generatedAt: 'Blogger Generated At', image: 'Cover Image URL', localImage: 'Local Image Path',
    lastPosted: 'Last Posted Blogger', batch: 'Blogger Batch', postedUrl: 'Blogger Posted URL', status: 'Blogger Post Status', error: 'Blogger Error',
  },
  hackmd: {
    tab: 'HackMD', kind: 'blog', title: 'HackMD Title', description: 'HackMD Description', seoTitle: 'HackMD SEO Title', seoDescription: 'HackMD SEO Description', content: 'HackMD Article (Markdown)', generatedAt: 'HackMD Generated At', image: 'Cover Image URL', localImage: 'Local Image Path',
    lastPosted: 'Last Posted HackMD', batch: 'HackMD Batch', postedUrl: 'HackMD Posted URL', status: 'HackMD Post Status', error: 'HackMD Error',
  },
  linkmate: {
    tab: 'Linkmate', kind: 'blog', title: 'Linkmate Title', description: 'Linkmate Description', seoTitle: 'Linkmate SEO Title', seoDescription: 'Linkmate SEO Description', content: 'Linkmate Article (HTML)', generatedAt: 'Linkmate Generated At', image: 'Cover Image URL', localImage: 'Local Image Path',
    lastPosted: 'Last Posted Linkmate', batch: 'Linkmate Batch', postedUrl: 'Linkmate Posted URL', status: 'Linkmate Post Status', error: 'Linkmate Error',
  },
  googleSites: {
    tab: 'Google Sites', kind: 'blog', title: 'Google Sites Title', description: 'Google Sites Description', seoTitle: 'Google Sites SEO Title', seoDescription: 'Google Sites SEO Description', content: 'Google Sites Article (HTML)', generatedAt: 'Google Sites Generated At', image: 'Cover Image URL', localImage: 'Local Image Path',
    lastPosted: 'Last Posted Google Sites', batch: 'Google Sites Batch', postedUrl: 'Google Sites Posted URL', status: 'Google Sites Post Status', error: 'Google Sites Error',
  },
  notion: {
    tab: 'Notion', kind: 'blog', title: 'Notion Title', description: 'Notion Description', seoTitle: 'Notion SEO Title', seoDescription: 'Notion SEO Description', content: 'Notion Article (HTML)', generatedAt: 'Notion Generated At', image: 'Cover Image URL', localImage: 'Local Image Path',
    lastPosted: 'Last Posted Notion', batch: 'Notion Batch', postedUrl: 'Notion Posted URL', status: 'Notion Post Status', error: 'Notion Error',
  },
  coda: {
    tab: 'Coda', kind: 'blog', title: 'Coda Title', description: 'Coda Description', seoTitle: 'Coda SEO Title', seoDescription: 'Coda SEO Description', content: 'Coda Article (HTML)', generatedAt: 'Coda Generated At', image: 'Cover Image URL', localImage: 'Local Image Path',
    lastPosted: 'Last Posted Coda', batch: 'Coda Batch', postedUrl: 'Coda Posted URL', status: 'Coda Post Status', error: 'Coda Error',
  },
  note: {
    tab: 'Note', kind: 'blog', title: 'Note Title', description: 'Note Description', seoTitle: 'Note SEO Title', seoDescription: 'Note SEO Description', content: 'Note Article (HTML)', generatedAt: 'Note Generated At', image: 'Cover Image URL', localImage: 'Local Image Path',
    lastPosted: 'Last Posted Note', batch: 'Note Batch', postedUrl: 'Note Posted URL', status: 'Note Post Status', error: 'Note Error',
  },
  velog: {
    tab: 'Velog', kind: 'blog', title: 'Velog Title', description: 'Velog Description', seoTitle: 'Velog SEO Title', seoDescription: 'Velog SEO Description', content: 'Velog Article (HTML)', generatedAt: 'Velog Generated At', image: 'Cover Image URL', localImage: 'Local Image Path',
    lastPosted: 'Last Posted Velog', batch: 'Velog Batch', postedUrl: 'Velog Posted URL', status: 'Velog Post Status', error: 'Velog Error',
  },
  mataroa: {
    tab: 'Mataroa Blogs', kind: 'blog', title: 'Mataroa Title', description: 'Mataroa Description', seoTitle: 'Mataroa SEO Title', seoDescription: 'Mataroa SEO Description', content: 'Mataroa Article (HTML)', generatedAt: 'Mataroa Generated At', image: 'Cover Image URL', localImage: 'Local Image Path',
    lastPosted: 'Last Posted Mataroa', batch: 'Mataroa Batch', postedUrl: 'Mataroa Posted URL', status: 'Mataroa Post Status', error: 'Mataroa Error',
  },
  pearltrees: {
    tab: 'Pearltrees', kind: 'bookmark', title: 'Pearltrees Content', description: 'Pearltrees Description', content: 'Pearltrees Content', generatedAt: 'Pearltrees Generated At',
    lastPosted: 'Last Posted Pearltrees', batch: 'Pearltrees Batch', postedUrl: 'Pearltrees Posted URL', status: 'Pearltrees Post Status', error: 'Pearltrees Error',
  },
  pdfhost: {
    tab: 'PdfHost', kind: 'document', title: 'PdfHost Document Title', description: 'PdfHost Description', content: 'Blog HTML', pdfPath: 'PDF Path', image: 'Cover Image URL', generatedAt: 'PdfHost Generated At',
    lastPosted: 'Last Posted PdfHost', batch: 'PdfHost Batch', postedUrl: 'PdfHost Posted URL', status: 'PdfHost Post Status', error: 'PdfHost Error',
  },
  fourShared: {
    tab: '4shared', kind: 'document', title: '4shared Document Title', description: '4shared Description', content: 'Blog HTML', pdfPath: 'PDF Path', image: 'Cover Image URL', generatedAt: '4shared Generated At',
    lastPosted: 'Last Posted 4shared', batch: '4shared Batch', postedUrl: '4shared Posted URL', status: '4shared Post Status', error: '4shared Error',
  },
  archiveOrg: {
    tab: 'Archive.org', kind: 'document', title: 'Archive.org Document Title', description: 'Archive.org Description', content: 'Blog HTML', pdfPath: 'PDF Path', image: 'Cover Image URL', generatedAt: 'Archive.org Generated At',
    lastPosted: 'Last Posted Archive.org', batch: 'Archive.org Batch', postedUrl: 'Archive.org Posted URL', status: 'Archive.org Post Status', error: 'Archive.org Error',
  },
  mediaFire: {
    tab: 'MediaFire', kind: 'document', title: 'MediaFire Document Title', description: 'MediaFire Description', content: 'Blog HTML', pdfPath: 'PDF Path', image: 'Cover Image URL', generatedAt: 'MediaFire Generated At',
    lastPosted: 'Last Posted MediaFire', batch: 'MediaFire Batch', postedUrl: 'MediaFire Posted URL', status: 'MediaFire Post Status', error: 'MediaFire Error',
  },
};

const DISPLAY_ALIASES: Record<string, IndividualPlatformKey> = {
  x: 'x', twitter: 'x', facebook: 'facebook', fb: 'facebook', linkedin: 'linkedin', li: 'linkedin',
  'linkedin post': 'linkedin', tumblr: 'tumblr', instagram: 'instagram', medium: 'medium',
  'linkedin pulse': 'linkedinPulse', linkedinpulse: 'linkedinPulse', blogger: 'blogger', hackmd: 'hackmd',
  linkmate: 'linkmate', 'google sites': 'googleSites', googlesites: 'googleSites', googlesite: 'googleSites',
  notion: 'notion', coda: 'coda', note: 'note', velog: 'velog', mataroa: 'mataroa',
  'mataroa blogs': 'mataroa', pearltrees: 'pearltrees', pdfhost: 'pdfhost', '4shared': 'fourShared',
  fourshared: 'fourShared', archiveorg: 'archiveOrg', 'archive.org': 'archiveOrg', mediafire: 'mediaFire',
};

export function resolveIndividualPlatformKey(value: string): IndividualPlatformKey | undefined {
  return DISPLAY_ALIASES[value.trim().toLowerCase()];
}

export function isIndividualPlatformKey(value: string): value is IndividualPlatformKey {
  return Object.prototype.hasOwnProperty.call(INDIVIDUAL_PLATFORM_TABS, value);
}

async function getClient() {
  let credentials: object;
  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    credentials = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  } else {
    const fs = (await import('node:fs')).default;
    credentials = JSON.parse(fs.readFileSync('.accounts/google-service-account.json', 'utf8'));
  }
  const auth = new google.auth.GoogleAuth({ credentials, scopes: ['https://www.googleapis.com/auth/spreadsheets'] });
  return guardSheetsClient(google.sheets({ version: 'v4', auth }));
}

const normalize = (value: unknown) => String(value ?? '').trim().toLowerCase();

function quoteTab(tab: string): string {
  return `'${tab.replace(/'/g, "''")}'`;
}

function colLetter(index: number): string {
  let value = '';
  let n = index + 1;
  while (n > 0) {
    const remainder = (n - 1) % 26;
    value = String.fromCharCode(65 + remainder) + value;
    n = Math.floor((n - 1) / 26);
  }
  return value;
}

function makeColumnMap(headers: string[]): Map<string, number> {
  const result = new Map<string, number>();
  headers.forEach((header, index) => result.set(normalize(header), index));
  return result;
}

function requiredColumn(columns: Map<string, number>, header: string, tab: string): number {
  const index = columns.get(normalize(header));
  if (index === undefined) throw new Error(`[${tab}] Required column not found: "${header}"`);
  return index;
}

function optionalCell(row: string[], columns: Map<string, number>, header?: string): string {
  if (!header) return '';
  const index = columns.get(normalize(header));
  return index === undefined ? '' : String(row[index] ?? '').trim();
}

function isHtmlBlog(config: PlatformTabConfig): boolean {
  return config.kind === 'blog' && /\(html\)/i.test(config.content ?? '');
}

/**
 * Canonical HTML article shape used by every individual HTML-blog tab:
 * cover image first, followed by the article's existing H1/body. If the same
 * cover image already occurs later in the article, move it instead of
 * duplicating it.
 */
export function ensureCoverImageFirst(html: string, coverImageUrl: string): string {
  const article = String(html ?? '').trim();
  const imageUrl = String(coverImageUrl ?? '').trim();
  if (!article || !/^https?:\/\//i.test(imageUrl)) return article;

  const comparableUrl = (value: string) => value.trim().replace(/&amp;/gi, '&');
  const withoutExistingCover = article.replace(
    /<img\b[^>]*\bsrc\s*=\s*(["'])(.*?)\1[^>]*>\s*/gi,
    (tag, _quote, src) => comparableUrl(src) === comparableUrl(imageUrl) ? '' : tag,
  ).trim();
  const safeUrl = imageUrl.replace(/'/g, '&#39;');
  return `<img src='${safeUrl}'>\n${withoutExistingCover}`;
}

function istDate(date = new Date()): string {
  return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function istTimestamp(date = new Date()): string {
  return `${date.toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' }).replace(' ', 'T')}+05:30`;
}

function mapPlatformRow(key: IndividualPlatformKey, row: string[], columns: Map<string, number>, rowIndex: number): SheetRow {
  const config = INDIVIDUAL_PLATFORM_TABS[key];
  const reportTitle = optionalCell(row, columns, 'Report Title');
  const platformTitle = optionalCell(row, columns, config.title);
  const account = optionalCell(row, columns, 'Name');
  const rawContent = optionalCell(row, columns, config.content);
  const coverImageUrl = config.kind !== 'social' ? optionalCell(row, columns, config.image) : '';
  const content = isHtmlBlog(config)
    ? ensureCoverImageFirst(rawContent, coverImageUrl)
    : rawContent;
  const status = optionalCell(row, columns, config.status);
  const postedUrl = optionalCell(row, columns, config.postedUrl);
  const lastPosted = optionalCell(row, columns, config.lastPosted);

  const mapped = {
    rowIndex,
    sheetType: config.kind === 'social' || config.kind === 'bookmark' ? 'social' : 'blog',
    platformSheetKey: key,
    title: platformTitle || reportTitle,
    descriptionTitle: platformTitle || reportTitle,
    description: optionalCell(row, columns, config.description),
    blogSeoTitle: optionalCell(row, columns, config.seoTitle),
    blogSeoDescription: optionalCell(row, columns, config.seoDescription),
    targetUrl: optionalCell(row, columns, 'Report URL'),
    name: account,
    newName: optionalCell(row, columns, 'New Name') || account,
    marketValue: '',
    batch: 0,
    date: '',
    blogContent: config.kind === 'blog' || config.kind === 'document' ? content : '',
    coverImageUrl,
    localImagePath: config.kind !== 'social' ? optionalCell(row, columns, config.localImage) : '',
    socialPostImagePath: config.kind === 'social' ? optionalCell(row, columns, config.localImage) : '',
    imagesUrl: config.kind === 'social' ? optionalCell(row, columns, config.image) : '',
    // A PDF Path that points at a file which is not on this machine (the Hermes
    // Content Engine laptop wrote C:\Users\N8N\... paths) counts as "no PDF yet",
    // so the batch rebuilds the PDF from the Blog HTML and overwrites the cell.
    pdfPath: (() => {
      const p = optionalCell(row, columns, config.pdfPath).trim();
      // document tabs only: LinkedIn's carousel PDF path must be left untouched
      return config.kind === 'document' && p && !fs.existsSync(p) ? '' : p;
    })(),
  } as SheetRow & { platformSheetKey: IndividualPlatformKey };

  if (key === 'x') Object.assign(mapped, { xPost: content, xPostUrl: postedUrl, xStatus: status, xError: optionalCell(row, columns, config.error), lastPostedX: lastPosted });
  if (key === 'facebook') Object.assign(mapped, { fbPost: content, fbPostUrl: postedUrl, fbStatus: status, fbError: optionalCell(row, columns, config.error), lastPostedFb: lastPosted });
  if (key === 'linkedin') Object.assign(mapped, { linkedinPost: content, linkedinPostUrl: postedUrl, linkedinStatus: status, linkedinError: optionalCell(row, columns, config.error), lastPostedLi: lastPosted });
  if (key === 'tumblr') Object.assign(mapped, { tumblrPost: content, tumblrPostUrl: postedUrl, tumblrStatus: status, tumblrError: optionalCell(row, columns, config.error), lastPostedTumblr: lastPosted });
  if (key === 'instagram') Object.assign(mapped, { instagramPost: content, instagramPostUrl: postedUrl, instagramStatus: status, instagramError: optionalCell(row, columns, config.error), lastPostedInstagram: lastPosted });
  if (key === 'medium') Object.assign(mapped, { mediumPost: content, mediumPostUrl: postedUrl, mediumStatus: status, mediumError: optionalCell(row, columns, config.error), lastPostedMedium: lastPosted });
  if (key === 'linkmate') Object.assign(mapped, { linkMateContent: content, linkMatePostUrl: postedUrl, linkMateStatus: status, linkMateError: optionalCell(row, columns, config.error), lastPostedLinkmate: lastPosted });
  if (key === 'googleSites') Object.assign(mapped, { googleSitePost: content, googleSitePostUrl: postedUrl, googleSiteStatus: status, googleSiteError: optionalCell(row, columns, config.error), lastPostedGoogleSite: lastPosted });
  if (key === 'linkedinPulse') Object.assign(mapped, { linkedinPulsePostUrl: postedUrl, linkedinPulseStatus: status, linkedinPulseError: optionalCell(row, columns, config.error), lastPostedLinkedinPulse: lastPosted });
  if (key === 'blogger') Object.assign(mapped, { bloggerPostUrl: postedUrl, bloggerStatus: status, bloggerError: optionalCell(row, columns, config.error), lastPostedBlogger: lastPosted });
  if (key === 'hackmd') Object.assign(mapped, { hackmdPostUrl: postedUrl, hackmdStatus: status, hackmdError: optionalCell(row, columns, config.error), lastPostedHackmd: lastPosted });
  if (key === 'notion') Object.assign(mapped, { notionPostUrl: postedUrl, notionStatus: status, notionError: optionalCell(row, columns, config.error), lastPostedNotion: lastPosted });
  if (key === 'note') Object.assign(mapped, { notePostUrl: postedUrl, noteStatus: status, noteError: optionalCell(row, columns, config.error), lastPostedNote: lastPosted });
  if (key === 'coda') Object.assign(mapped, { codaPostUrl: postedUrl, codaStatus: status, codaError: optionalCell(row, columns, config.error), lastPostedCoda: lastPosted });
  if (key === 'velog') Object.assign(mapped, { velogPostUrl: postedUrl, velogStatus: status, velogError: optionalCell(row, columns, config.error), lastPostedVelog: lastPosted });
  if (key === 'pearltrees') Object.assign(mapped, { pearltreesUrl: postedUrl, pearltreesStatus: status, pearltreesError: optionalCell(row, columns, config.error), lastPostedPearltrees: lastPosted });
  if (key === 'pdfhost') Object.assign(mapped, { pdfhostUrl: postedUrl, pdfhostStatus: status, pdfhostError: optionalCell(row, columns, config.error), lastPostedPdfhost: lastPosted });
  if (key === 'fourShared') Object.assign(mapped, { fourSharedUrl: postedUrl, fourSharedStatus: status, fourSharedError: optionalCell(row, columns, config.error), lastPostedFourShared: lastPosted });

  return mapped;
}

export async function getIndividualPlatformRows(
  key: IndividualPlatformKey,
  limit: number,
  options: { requireImage?: boolean } = {},
): Promise<SheetRow[]> {
  const config = INDIVIDUAL_PLATFORM_TABS[key];
  const sheets = await getClient();
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: MAIN_SHEET_ID,
    range: `${quoteTab(config.tab)}!A:AZ`,
  });
  const values = (response.data.values ?? []) as string[][];
  if (values.length === 0) return [];
  const columns = makeColumnMap(values[0]);
  const titleIndex = requiredColumn(columns, 'Report Title', config.tab);
  const urlIndex = requiredColumn(columns, 'Report URL', config.tab);
  const statusIndex = requiredColumn(columns, config.status, config.tab);
  const imageIndex = options.requireImage && config.image ? requiredColumn(columns, config.image, config.tab) : undefined;
  const htmlContentIndex = isHtmlBlog(config) && config.content
    ? requiredColumn(columns, config.content, config.tab)
    : undefined;

  const rows: SheetRow[] = [];
  const htmlRepairs: { range: string; values: string[][] }[] = [];
  for (let index = 1; index < values.length && rows.length < limit; index++) {
    const row = values[index];
    if (!String(row[titleIndex] ?? '').trim() || !String(row[urlIndex] ?? '').trim()) continue;
    const status = normalize(row[statusIndex]);
    if (status && status !== 'generated') continue;
    if (imageIndex !== undefined && !String(row[imageIndex] ?? '').trim()) continue;
    const mapped = mapPlatformRow(key, row, columns, index + 1);
    if (htmlContentIndex !== undefined && mapped.blogContent !== String(row[htmlContentIndex] ?? '').trim()) {
      htmlRepairs.push({
        range: `${quoteTab(config.tab)}!${colLetter(htmlContentIndex)}${index + 1}`,
        values: [[mapped.blogContent ?? '']],
      });
    }
    rows.push(mapped);
  }
  if (htmlRepairs.length > 0) {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: MAIN_SHEET_ID,
      requestBody: { valueInputOption: 'RAW', data: htmlRepairs },
    });
    console.log(`   🖼️ [${config.tab}] repaired ${htmlRepairs.length} Article HTML image header(s)`);
  }
  console.log(`   📄 [${config.tab}] found ${rows.length} row(s) ready`);
  return rows;
}

export async function getIndividualPlatformRow(key: IndividualPlatformKey, rowIndex: number): Promise<SheetRow | null> {
  const config = INDIVIDUAL_PLATFORM_TABS[key];
  const sheets = await getClient();
  const response = await sheets.spreadsheets.values.batchGet({
    spreadsheetId: MAIN_SHEET_ID,
    ranges: [`${quoteTab(config.tab)}!1:1`, `${quoteTab(config.tab)}!${rowIndex}:${rowIndex}`],
  });
  const headers = (response.data.valueRanges?.[0]?.values?.[0] ?? []) as string[];
  const row = (response.data.valueRanges?.[1]?.values?.[0] ?? []) as string[];
  if (headers.length === 0 || row.length === 0) return null;
  const columns = makeColumnMap(headers);
  const mapped = mapPlatformRow(key, row, columns, rowIndex);
  if (isHtmlBlog(config) && config.content) {
    const contentIndex = requiredColumn(columns, config.content, config.tab);
    if (mapped.blogContent !== String(row[contentIndex] ?? '').trim()) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: MAIN_SHEET_ID,
        range: `${quoteTab(config.tab)}!${colLetter(contentIndex)}${rowIndex}`,
        valueInputOption: 'RAW',
        requestBody: { values: [[mapped.blogContent ?? '']] },
      });
      console.log(`   🖼️ [${config.tab}] row ${rowIndex}: Article HTML image header repaired`);
    }
  }
  return mapped;
}

export async function saveIndividualPlatformResult(
  key: IndividualPlatformKey,
  rowIndex: number,
  result: { url?: string; status: string; error?: string; batch?: string; post?: string },
): Promise<void> {
  const config = INDIVIDUAL_PLATFORM_TABS[key];
  const sheets = await getClient();
  const headerResponse = await sheets.spreadsheets.values.get({ spreadsheetId: MAIN_SHEET_ID, range: `${quoteTab(config.tab)}!1:1` });
  const headers = (headerResponse.data.values?.[0] ?? []) as string[];
  const columns = makeColumnMap(headers);
  const updates: { range: string; values: string[][] }[] = [];
  const add = (header: string | undefined, value: string, required = true) => {
    if (!header) return;
    const index = columns.get(normalize(header));
    if (index === undefined) {
      if (required) throw new Error(`[${config.tab}] Required column not found: "${header}"`);
      return;
    }
    updates.push({ range: `${quoteTab(config.tab)}!${colLetter(index)}${rowIndex}`, values: [[value]] });
  };

  add(config.status, result.status ?? '');
  add(config.batch, result.batch ?? '');
  add(config.error, result.error ?? '');
  if (result.post !== undefined) add(config.content, result.post, false);
  if (normalize(result.status) === 'generated') add(config.generatedAt, istTimestamp(), false);
  if (normalize(result.status) === 'posted') {
    add(config.postedUrl, result.url ?? '');
    add(config.lastPosted, istDate());
  }

  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId: MAIN_SHEET_ID,
    requestBody: { valueInputOption: 'RAW', data: updates },
  });
  console.log(`   📝 [${config.tab}] row ${rowIndex}: ${result.status}`);
}

export async function saveIndividualPlatformPdfPath(key: IndividualPlatformKey, rowIndex: number, pdfPath: string): Promise<void> {
  const config = INDIVIDUAL_PLATFORM_TABS[key];
  if (!config.pdfPath) throw new Error(`[${config.tab}] This platform has no PDF Path column`);
  const sheets = await getClient();
  const headerResponse = await sheets.spreadsheets.values.get({ spreadsheetId: MAIN_SHEET_ID, range: `${quoteTab(config.tab)}!1:1` });
  const columns = makeColumnMap((headerResponse.data.values?.[0] ?? []) as string[]);
  const index = requiredColumn(columns, config.pdfPath, config.tab);
  await sheets.spreadsheets.values.update({
    spreadsheetId: MAIN_SHEET_ID,
    range: `${quoteTab(config.tab)}!${colLetter(index)}${rowIndex}`,
    valueInputOption: 'RAW',
    requestBody: { values: [[pdfPath]] },
  });
}

/** Store the approved single-image asset in the platform tab used by its poster. */
export async function saveIndividualPlatformSocialImage(key: 'x' | 'facebook' | 'instagram' | 'linkedin', rowIndex: number, publicUrl: string, localPath: string): Promise<void> {
  const config = INDIVIDUAL_PLATFORM_TABS[key];
  if (!config.image || !config.localImage) throw new Error(`[${config.tab}] Missing social image columns`);
  const sheets = await getClient();
  const headerResponse = await sheets.spreadsheets.values.get({ spreadsheetId: MAIN_SHEET_ID, range: `${quoteTab(config.tab)}!1:1` });
  const columns = makeColumnMap((headerResponse.data.values?.[0] ?? []) as string[]);
  const imageIndex = requiredColumn(columns, config.image, config.tab);
  const localIndex = requiredColumn(columns, config.localImage, config.tab);
  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId: MAIN_SHEET_ID,
    requestBody: {
      valueInputOption: 'RAW',
      data: [
        { range: `${quoteTab(config.tab)}!${colLetter(imageIndex)}${rowIndex}`, values: [[publicUrl]] },
        { range: `${quoteTab(config.tab)}!${colLetter(localIndex)}${rowIndex}`, values: [[localPath]] },
      ],
    },
  });
  console.log(`   🖼️ [${config.tab}] row ${rowIndex}: approved social image saved`);
}

export interface HtmlImageRepairSummary {
  key: IndividualPlatformKey;
  tab: string;
  scanned: number;
  repaired: number;
}

/** Scan every active HTML-blog tab and optionally persist the canonical
 * `<img ...>` then `<h1 ...>` article order. Markdown and document tabs are
 * deliberately excluded. */
export async function repairIndividualPlatformHtmlImages(
  apply: boolean,
): Promise<HtmlImageRepairSummary[]> {
  const sheets = await getClient();
  const summaries: HtmlImageRepairSummary[] = [];

  for (const [key, config] of Object.entries(INDIVIDUAL_PLATFORM_TABS) as [IndividualPlatformKey, PlatformTabConfig][]) {
    if (!isHtmlBlog(config) || !config.content || !config.image) continue;

    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: MAIN_SHEET_ID,
      range: `${quoteTab(config.tab)}!A:AZ`,
    });
    const values = (response.data.values ?? []) as string[][];
    if (values.length === 0) {
      summaries.push({ key, tab: config.tab, scanned: 0, repaired: 0 });
      continue;
    }

    const columns = makeColumnMap(values[0]);
    const contentIndex = requiredColumn(columns, config.content, config.tab);
    const imageIndex = requiredColumn(columns, config.image, config.tab);
    const updates: { range: string; values: string[][] }[] = [];
    let scanned = 0;

    for (let index = 1; index < values.length; index++) {
      const html = String(values[index][contentIndex] ?? '').trim();
      const coverImageUrl = String(values[index][imageIndex] ?? '').trim();
      if (!html || !coverImageUrl) continue;
      scanned++;
      const repairedHtml = ensureCoverImageFirst(html, coverImageUrl);
      if (repairedHtml === html) continue;
      updates.push({
        range: `${quoteTab(config.tab)}!${colLetter(contentIndex)}${index + 1}`,
        values: [[repairedHtml]],
      });
    }

    if (apply && updates.length > 0) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: MAIN_SHEET_ID,
        requestBody: { valueInputOption: 'RAW', data: updates },
      });
    }
    summaries.push({ key, tab: config.tab, scanned, repaired: updates.length });
  }

  return summaries;
}
