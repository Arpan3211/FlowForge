import type { Clock } from "./types";

/** For tests: time moves only when told to. */
export function fakeClock() {
  let now = 0;
  let nextId = 0;
  const timers = new Map<number, { at: number; callback: () => void }>();
  /** Lets every promise that can settle do so. */
  const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

  const clock: Clock = {
    now: () => now,
    setTimeout(callback, ms) {
      const id = nextId++;
      timers.set(id, { at: now + ms, callback });
      return () => void timers.delete(id);
    },
  };

  /** Fires timers in order until `until`, or until none are left. */
  async function advance(until = Number.POSITIVE_INFINITY) {
    for (;;) {
      await flush();
      const [next] = [...timers].sort(([i, a], [j, b]) => a.at - b.at || i - j);
      if (!next || next[1].at > until) break;
      timers.delete(next[0]);
      now = next[1].at;
      next[1].callback();
    }
    if (Number.isFinite(until)) now = until;
  }

  return { clock, advance, pending: () => timers.size };
}
