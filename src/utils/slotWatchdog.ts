import { AsyncLocalStorage } from 'async_hooks';
import { chromium, type BrowserContext } from 'playwright';
import { killChromeForProfile } from './killChrome.js';

/**
 * slotWatchdog.ts — no daily slot may stay "running" forever.
 *
 * WHY: 2026-10-07 "Blogger 1/2" sat in the ledger as `running` for 6+ hours.
 * The log stops at "Launching Blogger browser..." — chromium.launchPersistentContext()
 * never settled (Playwright's own 30s timeout does not fire when Chrome hangs on
 * the pipe), so the batch's promise stayed pending: no error, no retry, and the
 * same-PID `running` entry was never treated as orphaned.
 *
 * Two layers, both process-wide so every platform gets them without edits:
 *   1. launchPersistentContext is wrapped: hard 90s race; on timeout the profile's
 *      Chrome is force-killed and the call throws, so the batch's per-row try/catch
 *      moves on instead of hanging.
 *   2. runWithWatchdog() wraps a whole slot. If the slot produces no console output
 *      for SLOT_IDLE_MIN (default 20) minutes, or runs longer than SLOT_MAX_MIN
 *      (default 120), it is declared dead: its Chrome profiles are killed, it is
 *      flagged aborted (any further browser launch from it parks forever instead
 *      of failing — a failing launch would make the batch mark every remaining
 *      row "Error" and burn the cursor), and the caller gets WatchdogTimeout.
 *
 * Per-slot attribution uses AsyncLocalStorage, so concurrent slots are tracked
 * independently.
 */

export class WatchdogTimeout extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WatchdogTimeout';
  }
}

interface SlotCtx {
  label: string;
  startedAt: number;
  lastActivity: number;
  /** Time the event loop itself was blocked — not the slot's fault, excluded from limits. */
  pausedMs: number;
  aborted: boolean;
  profileDirs: Set<string>;
  contexts: Set<BrowserContext>;
}

const als = new AsyncLocalStorage<SlotCtx>();

const LAUNCH_HARD_TIMEOUT_MS = 90_000;
const CHECK_EVERY_MS = 30_000;
const BLOCKED_LOOP_MS = 90_000; // a 30s tick arriving this late means the loop was blocked

let installed = false;

function install(): void {
  if (installed) return;
  installed = true;

  // Any console output from inside a slot counts as proof of life.
  for (const m of ['log', 'info', 'warn', 'error'] as const) {
    const orig = console[m].bind(console);
    console[m] = (...args: any[]) => {
      const sc = als.getStore();
      if (sc) sc.lastActivity = Date.now();
      orig(...args);
    };
  }

  const origLaunch = chromium.launchPersistentContext.bind(chromium) as (dir: string, opts?: any) => Promise<BrowserContext>;
  (chromium as any).launchPersistentContext = async (userDataDir: string, options?: any): Promise<BrowserContext> => {
    const sc = als.getStore();
    if (sc?.aborted) return new Promise<BrowserContext>(() => { /* parked: slot was killed by the watchdog */ });
    sc?.profileDirs.add(userDataDir);

    const launch = origLaunch(userDataDir, options);
    let timer: NodeJS.Timeout | undefined;
    try {
      const ctx = await Promise.race([
        launch,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`launchPersistentContext did not return within ${LAUNCH_HARD_TIMEOUT_MS / 1000}s (${userDataDir})`)),
            LAUNCH_HARD_TIMEOUT_MS,
          );
        }),
      ]);
      if (sc) {
        sc.contexts.add(ctx);
        ctx.on('close', () => sc.contexts.delete(ctx));
      }
      return ctx;
    } catch (err) {
      // If the launch eventually completes after we gave up, don't leak the browser.
      launch.then((c) => c.close().catch(() => {}), () => {});
      await killChromeForProfile(userDataDir).catch(() => {});
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
}

async function killSlotBrowsers(sc: SlotCtx): Promise<void> {
  sc.aborted = true;
  for (const ctx of Array.from(sc.contexts)) {
    await Promise.race([ctx.close().catch(() => {}), new Promise((r) => setTimeout(r, 8_000))]);
  }
  for (const dir of sc.profileDirs) {
    await killChromeForProfile(dir).catch(() => {});
  }
}

export interface WatchdogOpts {
  idleMs?: number;
  maxMs?: number;
}

function envMs(name: string, defMin: number): number {
  const n = Number(process.env[name]);
  return (Number.isFinite(n) && n > 0 ? n : defMin) * 60_000;
}

export const SLOT_MAX_MS = envMs('SLOT_MAX_MIN', 120);

/** Run `fn` as slot `label`; reject with WatchdogTimeout if it goes silent or overruns. */
export async function runWithWatchdog<T>(label: string, fn: () => Promise<T>, opts: WatchdogOpts = {}): Promise<T> {
  install();
  const idleMs = opts.idleMs ?? envMs('SLOT_IDLE_MIN', 20);
  const maxMs = opts.maxMs ?? SLOT_MAX_MS;
  const now = Date.now();
  const sc: SlotCtx = {
    label, startedAt: now, lastActivity: now, pausedMs: 0, aborted: false,
    profileDirs: new Set(), contexts: new Set(),
  };

  let timer: NodeJS.Timeout | undefined;
  let lastTick = now;
  const guard = new Promise<never>((_, reject) => {
    timer = setInterval(() => {
      const t = Date.now();
      const drift = t - lastTick - CHECK_EVERY_MS;
      lastTick = t;
      if (drift > BLOCKED_LOOP_MS - CHECK_EVERY_MS) {
        // Event loop was blocked (or the machine slept): give the slot that time back.
        sc.pausedMs += drift;
        sc.lastActivity = t;
        return;
      }
      if (t - sc.startedAt - sc.pausedMs > maxMs) {
        reject(new WatchdogTimeout(`ran longer than ${Math.round(maxMs / 60_000)} min`));
      } else if (t - sc.lastActivity > idleMs) {
        reject(new WatchdogTimeout(`no output for ${Math.round((t - sc.lastActivity) / 60_000)} min (limit ${Math.round(idleMs / 60_000)})`));
      }
    }, CHECK_EVERY_MS);
  });

  try {
    return await Promise.race([als.run(sc, fn), guard]);
  } catch (err) {
    if (err instanceof WatchdogTimeout) await killSlotBrowsers(sc);
    throw err;
  } finally {
    if (timer) clearInterval(timer);
  }
}
