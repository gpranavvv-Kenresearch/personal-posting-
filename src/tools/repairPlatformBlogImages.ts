/**
 * Ensure every individual HTML-blog tab stores its cover image as the first
 * tag in the platform Article (HTML) cell.
 *
 * Dry run: npm run repair:platform-blog-images
 * Apply:   npm run repair:platform-blog-images -- --apply
 */
import 'dotenv/config';
import { repairIndividualPlatformHtmlImages } from '../sheets/individualPlatformSheets.js';

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply');
  const summaries = await repairIndividualPlatformHtmlImages(apply);
  let totalRepaired = 0;

  for (const summary of summaries) {
    totalRepaired += summary.repaired;
    console.log(`${summary.tab.padEnd(18)} scanned=${String(summary.scanned).padStart(4)} ${apply ? 'repaired' : 'would-repair'}=${String(summary.repaired).padStart(4)}`);
  }

  console.log(`\n${apply ? 'Repaired' : 'Would repair'} ${totalRepaired} Article HTML cell(s) across ${summaries.length} HTML-blog tabs.`);
  if (!apply) console.log('Dry run only. Add -- --apply to write the changes.');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
