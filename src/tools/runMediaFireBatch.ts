/**
 * runMediaFireBatch.ts — Run one MediaFire posting batch (New Logic slot 3).
 *
 * Usage:
 *   npx tsx src/tools/runMediaFireBatch.ts [batchNum]
 */
import 'dotenv/config';
import { runMediaFireBatch } from '../coordinator/masterCoordinator.js';

const batchNum = parseInt(process.argv[2] || '1', 10);

runMediaFireBatch(batchNum)
  .then(() => process.exit(0))
  .catch(err => {
    console.error('❌ MediaFire batch failed:', err.message);
    process.exit(1);
  });
