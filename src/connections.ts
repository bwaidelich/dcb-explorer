/** Stores somebody has connected to, latest first. Tokens are kept for the browser tab only. */
export interface Connection {
  url: string;
  store: string;
}

const RECENT = 'dcb-explorer.connections';
const CURRENT = 'dcb-explorer.current';
const TOKEN = 'dcb-explorer.token:';
const MAX = 8;

// Storage can be switched off or full. The explorer then just forgets.
function attempt<T>(action: () => T, fallback: T): T {
  try {
    return action();
  } catch {
    return fallback;
  }
}

export function recentConnections(): Connection[] {
  const saved: unknown = attempt(() => JSON.parse(localStorage.getItem(RECENT) ?? '[]'), []);
  if (!Array.isArray(saved)) return [];
  return saved.filter((entry) => typeof entry?.url === 'string' && typeof entry.store === 'string');
}

export function rememberConnection(connection: Connection, token: string | null): void {
  const others = recentConnections().filter(({ url }) => url !== connection.url);
  attempt(() => {
    localStorage.setItem(RECENT, JSON.stringify([connection, ...others].slice(0, MAX)));
    sessionStorage.setItem(CURRENT, connection.url);
    if (token) sessionStorage.setItem(TOKEN + connection.url, token);
    else sessionStorage.removeItem(TOKEN + connection.url);
  }, undefined);
}

export function forgetConnection(url: string): void {
  const others = recentConnections().filter((entry) => entry.url !== url);
  attempt(() => {
    localStorage.setItem(RECENT, JSON.stringify(others));
    sessionStorage.removeItem(TOKEN + url);
  }, undefined);
}

export const tokenOf = (url: string): string | null => attempt(() => sessionStorage.getItem(TOKEN + url), null);

/** The store this tab is connected to, so that a reload returns to it. */
export const currentUrl = (): string | null => attempt(() => sessionStorage.getItem(CURRENT), null);

export const disconnect = (): void => attempt(() => sessionStorage.removeItem(CURRENT), undefined);
