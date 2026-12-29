/** Who is using an unsent draft right now, across tabs. */
export interface Locks {
  /** Held until the returned function is called. */
  hold(name: string): Promise<() => void>;
  /** Runs `work` only if nobody holds the lock; false otherwise. */
  ifFree(name: string, work: () => Promise<void>): Promise<boolean>;
}

/** The browser releases these when a tab closes. */
export const browserLocks: Locks = {
  hold(name) {
    if (!globalThis.navigator?.locks) return Promise.resolve(() => {});
    return new Promise((held) => {
      void navigator.locks.request(name, () => new Promise<void>((release) => held(release)));
    });
  },
  async ifFree(name, work) {
    if (!globalThis.navigator?.locks) {
      await work();
      return true;
    }
    return navigator.locks.request(name, { ifAvailable: true }, async (lock) => {
      if (lock) await work();
      return lock !== null;
    });
  },
};
