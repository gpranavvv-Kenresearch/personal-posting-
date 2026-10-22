// Stagehand v4 test on LinkedIn Pulse composer. NEVER publishes: stops before Next/Publish.
// Uses a COPY of the aniket profile (./profile-aniket) so the live daemon's session is untouched.
import 'dotenv/config';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { localBrowser, Stagehand } from '@browserbasehq/stagehand';
import { z } from 'zod/v4';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../../.env') });

const KEY = process.env.GEMINI_API_KEY_1;
if (!KEY) throw new Error('GEMINI_API_KEY_1 missing in ../../.env');
const MODEL = process.env.TEST_MODEL || 'google/gemini-2.5-flash';
const TEST_TITLE = 'Stagehand test - do not publish';
const out = [];
const log = (...a) => { const s = a.join(' '); console.log(s); out.push(s); };
const t0 = Date.now();
const lap = (label) => log(`   [${((Date.now() - t0) / 1000).toFixed(1)}s] ${label}`);

const browser = await localBrowser.launch({
  userDataDir: path.join(here, 'profile-aniket'),
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: false,
});
const stagehand = await Stagehand.create({ browser, model: { modelName: MODEL, apiKey: KEY } });

try {
  const [page] = await browser.context.pages();
  await page.goto('https://www.linkedin.com/article/new/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await new Promise(r => setTimeout(r, 6000));
  const url = await page.url();
  log(`URL after goto: ${url}`);
  if (/login|checkpoint|authwall/.test(url)) {
    log('RESULT: NOT LOGGED IN (copied session did not carry over). Stopping.');
    process.exitCode = 2;
  } else {
    // 1) observe: can the model locate the composer pieces without our hardcoded selectors?
    for (const q of [
      'the article title / headline input field',
      'the article body editor area where you write text',
      'the Manage menu button',
      'the Next button',
    ]) {
      const t = Date.now();
      try {
        const r = await stagehand.observe(`find ${q}`);
        const first = (r.data ?? r)[0];
        log(`OBSERVE "${q}": ${first ? first.selector : 'NOT FOUND'}  (${Date.now() - t}ms)`);
      } catch (e) { log(`OBSERVE "${q}" ERROR: ${String(e.message).split('\n')[0]}`); }
    }

    // 2) act: type a test title via natural language
    const t = Date.now();
    try {
      const r = await stagehand.act(`click the article title input and type exactly: ${TEST_TITLE}`);
      log(`ACT type title: success=${r.success ?? r.data?.success} (${Date.now() - t}ms)`);
    } catch (e) { log(`ACT ERROR: ${String(e.message).split('\n')[0]}`); }

    // 3) verify with the OLD selector (ground truth) and with extract()
    const truth = await page.evaluate(() => {
      const el = document.querySelector('#article-editor-headline__textarea');
      return el ? String(el.value ?? el.innerText ?? '') : 'FIELD NOT FOUND';
    }).catch((e) => `ERR ${String(e.message).split('\n')[0]}`);
    log(`GROUND TRUTH (old selector) title field reads: "${truth}"  -> ${truth.trim() === TEST_TITLE ? 'PASS' : 'FAIL'}`);
    try {
      const ex = await stagehand.extract('what text is currently in the article title field?', z.object({ title: z.string() }));
      log(`EXTRACT title: "${(ex.data ?? ex).title}"`);
    } catch (e) { log(`EXTRACT ERROR: ${String(e.message).split('\n')[0]}`); }

    // clear the test title so no junk stays in the autosaved draft
    await stagehand.act('select all text in the article title field and delete it').catch(() => {});
  }
  try { log('METRICS: ' + JSON.stringify(await stagehand.metrics())); } catch {}
} finally {
  lap('done');
  fs.writeFileSync(path.join(here, 'last-run.txt'), out.join('\n'));
  await stagehand.close().catch(() => {});
}
