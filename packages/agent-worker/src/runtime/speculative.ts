/**
 * A turn started before it was taken: a live call's speculative turn
 * (ADR-0352 §3.8), sent when the call service thought the person had finished,
 * before it was sure.
 *
 * The model runs at once, so the reply is ready the moment the turn is taken.
 * Until then nothing of the turn leaves the worker but its own answer to the
 * call service (the event stream, which the call service holds itself): its
 * room events, its stored messages and the host's records of it wait here, in
 * the order the turn produced them, and a tool that is not free of side effects
 * waits before it runs (`isReadOnlyTool`). Taken, everything held goes out in
 * that order and the turn carries on as any other. Cancelled (the person spoke
 * on), everything held is dropped, and a tool still waiting never runs.
 */

/** Where a speculative turn stands. */
export type SpeculativeTurnState = 'held' | 'taken' | 'cancelled';

export interface SpeculativeTurn {
  readonly turnId: string;
  state(): SpeculativeTurnState;
  /**
   * Resolves true once the turn is taken (at once when it already is), and
   * false once it is cancelled or `signal` aborts.
   */
  whenTaken(signal?: AbortSignal): Promise<boolean>;
  /**
   * Runs `work` in the turn's order. While the turn is held, `work` is kept
   * and the promise resolves at once, so the turn does not wait for it. Once
   * taken, it runs after everything held before it, and the promise settles
   * with it. Cancelled, it never runs.
   */
  defer(work: () => unknown): Promise<void>;
  /** Takes the turn: everything held runs, in order. Resolves when it has. Again, or once cancelled, does nothing. */
  take(): Promise<void>;
  /** Cancels a held turn: what it held is dropped. True the first time; false once taken or already cancelled. */
  cancel(): boolean;
}

interface Held {
  work: () => unknown;
  /** Set for work deferred once the turn was taken: its caller waits for it, and hears how it went. */
  settle?: { resolve: () => void; reject: (error: unknown) => void };
}

/**
 * A speculative turn's gate. `onError` hears what held work threw when it ran
 * after the turn was taken: nobody waits on held work, so its failure is
 * reported there and the rest still runs.
 */
export function createSpeculativeTurn(turnId: string, onError: (error: unknown) => void): SpeculativeTurn {
  let state: SpeculativeTurnState = 'held';
  let queue: Held[] = [];
  /** The run of what was held, once taken, until the queue is empty. */
  let draining: Promise<void> | null = null;
  const waiters = new Set<(taken: boolean) => void>();

  const settleWaiters = (taken: boolean) => {
    for (const wake of [...waiters]) wake(taken);
    waiters.clear();
  };

  const drain = async () => {
    // Started once `draining` is set, so work deferred meanwhile queues behind what was held.
    await Promise.resolve();
    while (queue.length > 0) {
      const next = queue.shift()!;
      try {
        await next.work();
        next.settle?.resolve();
      } catch (error) {
        if (next.settle) next.settle.reject(error);
        else onError(error);
      }
    }
    draining = null;
  };

  return {
    turnId,
    state: () => state,
    whenTaken(signal) {
      if (state === 'taken') return Promise.resolve(true);
      if (state === 'cancelled' || signal?.aborted) return Promise.resolve(false);
      return new Promise<boolean>((resolve) => {
        const wake = (taken: boolean) => {
          signal?.removeEventListener('abort', onAbort);
          resolve(taken);
        };
        const onAbort = () => {
          waiters.delete(wake);
          resolve(false);
        };
        waiters.add(wake);
        signal?.addEventListener('abort', onAbort, { once: true });
      });
    },
    defer(work) {
      if (state === 'cancelled') return Promise.resolve();
      if (state === 'held') {
        queue.push({ work });
        return Promise.resolve();
      }
      // Taken: after anything held that is still going out, else now.
      if (draining) {
        return new Promise<void>((resolve, reject) => {
          queue.push({ work, settle: { resolve, reject } });
        });
      }
      // As if there were no gate: run now, and the caller hears how it went.
      try {
        return Promise.resolve(work()).then(() => undefined);
      } catch (error) {
        return Promise.reject(error);
      }
    },
    take() {
      if (state !== 'held') return draining ?? Promise.resolve();
      state = 'taken';
      settleWaiters(true);
      draining = drain();
      return draining;
    },
    cancel() {
      if (state !== 'held') return false;
      state = 'cancelled';
      queue = [];
      settleWaiters(false);
      return true;
    },
  };
}
