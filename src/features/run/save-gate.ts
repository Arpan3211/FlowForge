/**
 * Spaces out the partial writes of a run in progress by their size, so that a
 * large log is not sent over the network again every few seconds. The first and
 * the final write do not ask.
 */
export function createSaveGate(bytesPerSecond: number | undefined, now = () => Date.now()) {
  let openAt = 0;
  return {
    ready: () => now() >= openAt,
    /** Call with each log written. Measured only when there is a limit. */
    wrote(events: readonly unknown[]) {
      if (bytesPerSecond) {
        openAt = now() + (JSON.stringify(events).length / bytesPerSecond) * 1000;
      }
    },
  };
}
