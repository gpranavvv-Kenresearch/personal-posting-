/**
 * runArchiveOrgBatch.ts — Run one archive.org posting batch (New Logic slot 3).
 *
 * Usage:
 *   npx tsx src/tools/runArchiveOrgBatch.ts [batchNum]
 */
import 'dotenv/config';
import { runArchiveOrgBatch } from '../coordinator/masterCoordinator.js';

const batchNum = parseInt(process.argv[2] || '1', 10);

runArchiveOrgBatch(batchNum)
  .then(() => process.exit(0))
  .catch(err => {
    console.error('❌ archive.org batch failed:', err.message);
    process.exit(1);
  });
