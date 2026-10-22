/**
 * generateBlogFromPromptFile.ts — generate ONE blog using a prompt .txt file instead of the
 * built-in prompt. {{REPORT_TITLE}} and {{REPORT_URL}} in the file are filled in.
 *
 *   npx tsx src/tools/generateBlogFromPromptFile.ts <promptFile> "<report url>" "<report title>" [outDir]
 *
 * Writes <outDir>/<promptFile name>.html + .meta.txt (default outDir: blog-prompt-compare/<timestamp>).
 * No image, nothing posted, no sheet writes. Stop the daemon first (same ChatGPT profile).
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { generateBlogViaChatGpt } from '../agents/blogGenAgent.js';

(async () => {
  const [promptFile, url, title, outArg] = process.argv.slice(2);
  if (!promptFile || !url || !title) {
    console.error('Usage: npx tsx src/tools/generateBlogFromPromptFile.ts <promptFile> "<report url>" "<report title>" [outDir]');
    process.exit(1);
  }
  if (!fs.existsSync(promptFile)) { console.error(`Prompt file not found: ${promptFile}`); process.exit(1); }
  const outDir = path.resolve(outArg || path.join('blog-prompt-compare', new Date().toISOString().replace(/[:.]/g, '-')));
  fs.mkdirSync(outDir, { recursive: true });
  const base = path.basename(promptFile, path.extname(promptFile));
  const r = await generateBlogViaChatGpt({ title, url, promptFile });
  fs.writeFileSync(path.join(outDir, `${base}.html`), r.html, 'utf-8');
  fs.writeFileSync(path.join(outDir, `${base}.meta.txt`), `SEO Title: ${r.seoTitle}\nTitle: ${r.title}\nDescription: ${r.description}\nHTML length: ${r.html.length}\n`, 'utf-8');
  console.log(`✅ Saved ${r.html.length} chars to ${path.join(outDir, `${base}.html`)}`);
})().catch((e) => { console.error('❌', e?.message || e); process.exit(1); });
