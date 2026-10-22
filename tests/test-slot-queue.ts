/**
 * test-slot-queue.ts — checks SlotGate without touching the live ledger or any browser.
 *   npx tsx tests/test-slot-queue.ts
 */
import assert from 'node:assert/strict';
import { SlotGate, parseConcurrency } from '../src/utils/slotQueue.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Starts `durations.length` jobs at the same moment (like cron firing slots) and records how they ran. */
async function simulate(limit: number, durations: number[]): Promise<{ maxRunning: number; startOrder: number[]; endOrder: number[] }> {
  const gate = new SlotGate(limit);
  let running = 0;
  let maxRunning = 0;
  const startOrder: number[] = [];
  const endOrder: number[] = [];
  await Promise.all(
    durations.map(async (ms, i) => {
      await sleep(i); // arrival order = index order (1 ms apart, like slots a few minutes apart)
      const release = await gate.acquire();
      try {
        running++;
        maxRunning = Math.max(maxRunning, running);
        startOrder.push(i);
        await sleep(ms);
        endOrder.push(i);
      } finally {
        running--;
        release();
      }
    }),
  );
  assert.equal(gate.running, 0, 'every place was given back');
  assert.equal(gate.waiting, 0);
  return { maxRunning, startOrder, endOrder };
}

(async () => {
  // limit 1: one at a time, in arrival order, even when an earlier job is slower than a later one
  const one = await simulate(1, [40, 5, 5, 20, 5]);
  assert.equal(one.maxRunning, 1);
  assert.deepEqual(one.startOrder, [0, 1, 2, 3, 4]);
  assert.deepEqual(one.endOrder, [0, 1, 2, 3, 4]);

  // limit 2: never more than two, still starts in arrival order
  const two = await simulate(2, [30, 30, 10, 10, 10, 10]);
  assert.equal(two.maxRunning, 2);
  assert.deepEqual(two.startOrder, [0, 1, 2, 3, 4, 5]);

  // no limit (0 / unset): everything runs at once, the old behaviour
  const none = await simulate(0, [20, 20, 20, 20]);
  assert.equal(none.maxRunning, 4);

  // a release called twice must not free a second place
  const gate = new SlotGate(1);
  const release = await gate.acquire();
  release();
  release();
  const a = await gate.acquire();
  let bGotIt = false;
  const bPromise = gate.acquire().then((r) => { bGotIt = true; return r; });
  await sleep(10);
  assert.equal(bGotIt, false, 'a double release freed a place it did not own');
  a();
  (await bPromise)();

  // parsing of SLOT_CONCURRENCY
  assert.equal(parseConcurrency(undefined), 0);
  assert.equal(parseConcurrency(''), 0);
  assert.equal(parseConcurrency('abc'), 0);
  assert.equal(parseConcurrency('0'), 0);
  assert.equal(parseConcurrency('-3'), 0);
  assert.equal(parseConcurrency('1'), 1);
  assert.equal(parseConcurrency('2'), 2);

  console.log('slotQueue: all checks passed');
})().catch((e) => {
  console.error('slotQueue test FAILED:', e.message);
  process.exit(1);
});
