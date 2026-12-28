import { runWorkflow, type RunOptions } from "@/domain/simulator/engine";
import type { RunEvent, RunStatus } from "@/domain/simulator/types";

type Options = Omit<RunOptions, "clock" | "emit" | "signal">;

/**
 * Runs without waiting. Time jumps to the next timer whenever the run has
 * nothing else to do, so the recorded times still show the delays.
 */
export async function runInstantly(
  options: Options,
  startedAt: number,
): Promise<{ status: RunStatus; events: RunEvent[] }> {
  let now = startedAt;
  const timers = new Set<{ at: number; fire: () => void }>();
  const events: RunEvent[] = [];
  const finished = runWorkflow({
    ...options,
    signal: new AbortController().signal,
    emit: (event) => events.push(event),
    clock: {
      now: () => now,
      setTimeout(fire, ms) {
        const timer = { at: now + ms, fire };
        timers.add(timer);
        return () => timers.delete(timer);
      },
    },
  });

  let done = false;
  void finished.finally(() => (done = true));
  for (;;) {
    // A macrotask, so every pending promise has had its turn.
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (done) return { status: await finished, events };
    const [next] = [...timers].sort((a, b) => a.at - b.at);
    if (next) {
      timers.delete(next);
      now = next.at;
      next.fire();
    }
  }
}
