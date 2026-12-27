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

/** `crypto.randomUUID` is missing on pages without https, and the explorer may run beside a store. */
export const newId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, '0')).join('');
