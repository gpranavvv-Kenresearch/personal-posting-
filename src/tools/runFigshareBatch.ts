/**
 * runFigshareBatch.ts — Run one Figshare posting batch (New Logic slot 3).
 *
 * Usage:
 *   npx tsx src/tools/runFigshareBatch.ts [batchNum]
 */
import 'dotenv/config';
import { runFigshareBatch } from '../coordinator/masterCoordinator.js';

const batchNum = parseInt(process.argv[2] || '1', 10);

runFigshareBatch(batchNum)
  .then(() => process.exit(0))
  .catch(err => {
    console.error('❌ Figshare batch failed:', err.message);
    process.exit(1);
  });
