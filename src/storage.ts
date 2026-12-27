// Storage can be switched off, full or hold anything. The explorer then just forgets.

export function attempt<T>(action: () => T, fallback: T): T {
  try {
    return action();
  } catch {
    return fallback;
  }
}

export const load = (key: string): unknown => attempt(() => JSON.parse(localStorage.getItem(key) ?? 'null'), null);

/** Whether it was saved. */
export const save = (key: string, value: unknown): boolean =>
  attempt(() => (localStorage.setItem(key, JSON.stringify(value)), true), false);
