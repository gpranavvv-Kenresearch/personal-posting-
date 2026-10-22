/**
 * compareBlogPrompts.ts — generate ONE blog per prompt, one after another, for the
 * same report, so the outputs can be compared side by side. Covers the master prompt
 * and all 4 Prompt B variants (including the ones disabled in normal runs).
 *
 *   npx tsx src/tools/compareBlogPrompts.ts "<report url>" "<report title>" [outDir]
 *
 * Each result is written to <outDir>/<prompt-name>.html (+ .meta.txt). Default outDir
 * is blog-prompt-compare/<timestamp>. A failure on one prompt is recorded and the next
 * prompt still runs. No images, nothing posted, no sheet writes.
 * Stop the daemon first: all prompts use the same ChatGPT profile (social-image).
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { generateBlogViaChatGpt } from '../agents/blogGenAgent.js';

const PROMPTS: { name: string; opts: { promptVersion?: 'master'; promptVariant?: string } }[] = [
  { name: 'master', opts: { promptVersion: 'master' } },
  { name: 'visionary-forecast', opts: { promptVariant: 'visionary-forecast' } },
  { name: 'industry-blind-spot', opts: { promptVariant: 'industry-blind-spot' } },
  { name: 'regulatory-policy-catalyst', opts: { promptVariant: 'regulatory-policy-catalyst' } },
  { name: 'ecosystem-map', opts: { promptVariant: 'ecosystem-map' } },
];

(async () => {
  const [url, title, outArg] = process.argv.slice(2);
  if (!url || !title) {
    console.error('Usage: npx tsx src/tools/compareBlogPrompts.ts "<report url>" "<report title>" [outDir]');
    process.exit(1);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = path.resolve(outArg || path.join('blog-prompt-compare', stamp));
  fs.mkdirSync(outDir, { recursive: true });
  console.log(`Output folder: ${outDir}\n`);

  for (const p of PROMPTS) {
    console.log(`\n=== ${p.name} ===`);
    try {
      const r = await generateBlogViaChatGpt({ title, url, ...p.opts });
      fs.writeFileSync(path.join(outDir, `${p.name}.html`), r.html, 'utf-8');
      fs.writeFileSync(
        path.join(outDir, `${p.name}.meta.txt`),
        `SEO Title: ${r.seoTitle}\nTitle: ${r.title}\nDescription: ${r.description}\nHTML length: ${r.html.length}\n`,
        'utf-8',
      );
      console.log(`✅ ${p.name}: saved (${r.html.length} chars)`);
    } catch (err: any) {
      fs.writeFileSync(path.join(outDir, `${p.name}.FAILED.txt`), String(err?.message || err), 'utf-8');
      console.error(`❌ ${p.name} failed: ${err?.message || err}`);
    }
  }
  console.log(`\nDone. Compare the files in: ${outDir}`);
})();
