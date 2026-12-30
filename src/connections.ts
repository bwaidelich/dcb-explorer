import { forgetSnapshots } from './dashboard/saved';
import { attempt, load } from './storage';

/** Stores somebody has connected to, latest first. Tokens are kept for the browser tab only. */
export interface Connection {
  url: string;
  store: string;
}

const RECENT = 'dcb-explorer.connections';
const CURRENT = 'dcb-explorer.current';
const TOKEN = 'dcb-explorer.token:';
const MAX = 8;

export function recentConnections(): Connection[] {
  const saved = load(RECENT);
  if (!Array.isArray(saved)) return [];
  return saved.filter((entry) => typeof entry?.url === 'string' && typeof entry.store === 'string');
}

/** Lets a reload return to the store. */
export const rememberCurrent = (url: string): void => attempt(() => sessionStorage.setItem(CURRENT, url), undefined);

export function rememberConnection(connection: Connection, token: string | null): void {
  rememberCurrent(connection.url);
  // Another token may be allowed to see less.
  if (token !== tokenOf(connection.url)) forgetSnapshots(connection.url);
  const others = recentConnections().filter(({ url }) => url !== connection.url);
  attempt(() => {
    localStorage.setItem(RECENT, JSON.stringify([connection, ...others].slice(0, MAX)));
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
  forgetSnapshots(url);
}

export const tokenOf = (url: string): string | null => attempt(() => sessionStorage.getItem(TOKEN + url), null);

/** The store this tab is connected to, so that a reload returns to it. */
export const currentUrl = (): string | null => attempt(() => sessionStorage.getItem(CURRENT), null);

export const disconnect = (): void => attempt(() => sessionStorage.removeItem(CURRENT), undefined);
