/**
 * A browser lock held for as long as a run goes on. The browser releases it
 * when the tab closes, which is how an abandoned "running" record is noticed.
 */
const name = (runId: string) => `flowforge-run:${runId}`;

/** Resolves, once held, to the function that releases it. */
export function holdRunLock(runId: string): Promise<() => void> {
  if (!globalThis.navigator?.locks) return Promise.resolve(() => {});
  return new Promise((held) => {
    void navigator.locks.request(name(runId), () => new Promise<void>((release) => held(release)));
  });
}

export async function isRunLocked(runId: string): Promise<boolean> {
  if (!globalThis.navigator?.locks) return false;
  const { held = [] } = await navigator.locks.query();
  return held.some((lock) => lock.name === name(runId));
}
