/**
 * slotQueue.ts — lets only N daily slots run at once; the rest wait in arrival order.
 *
 * WHY: node-cron fires every slot at its own minute whether or not the previous batch has finished. Batches take
 * 8-40 minutes but the grid is 5-15 minutes apart, so on 2026-10-14 up to ~5 batches (each with its own Chrome)
 * overlapped in the morning and the machine ran out of RAM. With a limit of 1 a batch must finish before the next
 * one starts, in the same order as DAILY_SLOTS (cron fires them in schedule order and the queue is FIFO).
 *
 * The limit comes from SLOT_CONCURRENCY. 0 or unset = no limit (the old behaviour, nothing changes).
 */

export class SlotGate {
  private active = 0;
  private readonly waiters: Array<() => void> = [];

  /** limit <= 0 means "no limit". */
  constructor(readonly limit: number) {}

  get enabled(): boolean {
    return this.limit > 0;
  }

  get running(): number {
    return this.active;
  }

  get waiting(): number {
    return this.waiters.length;
  }

  /** Resolves with a release function once a place is free. The release is safe to call more than once. */
  async acquire(): Promise<() => void> {
    if (!this.enabled) return () => {};
    if (this.active < this.limit) {
      this.active++;
    } else {
      // A finishing slot hands its place straight to the next waiter (the count is not touched), so a new
      // arrival can never slip in between and push the number running above the limit.
      await new Promise<void>((resolve) => this.waiters.push(resolve));
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = this.waiters.shift();
      if (next) next();
      else this.active--;
    };
  }
}

export function parseConcurrency(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
