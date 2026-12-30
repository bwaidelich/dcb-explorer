import { parseStoreUrl } from './api/address';

/** What `config.json` beside the page says. Whoever hosts the explorer writes it. */
export interface Config {
  /** The only store of this explorer. `null` lets everybody choose. */
  store: string | null;
}

/** @throws Error with a message for whoever hosts the explorer */
export async function loadConfig(base: string = document.baseURI): Promise<Config> {
  const response = await fetch(new URL('config.json', base), { cache: 'no-cache' }).catch(() => {
    throw new Error('config.json could not be loaded. Reload the page to try again.');
  });
  if (response.status === 404) return { store: null };
  if (!response.ok) throw new Error(`config.json could not be loaded: the server answered with status ${response.status}.`);
  let value: unknown;
  try {
    value = JSON.parse(await response.text());
  } catch {
    throw new Error('config.json does not contain valid JSON.');
  }
  return readConfig(value, base);
}

export function readConfig(value: unknown, base: string): Config {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('config.json has to contain an object.');
  const { store = null } = value as Record<string, unknown>;
  if (store === null) return { store };
  return { store: resolveStore(typeof store === 'string' ? store : '', base, '"store" in config.json') };
}

/** An address or path that somebody set up. `name` says where, for the message. */
export function resolveAddress(address: string, base: string, name: string): string {
  // "localhost:8080" would otherwise be taken for a path or a scheme.
  if (!/^(https?:\/\/|\.{0,2}\/)/.test(address) || !URL.canParse(address, base)) {
    throw new Error(`${name} has to be an address with http:// or https://, or a path that starts with "/", "./" or "../".`);
  }
  return new URL(address, base).href;
}

/** The same for a store. */
export function resolveStore(store: string, base: string, name: string): string {
  const address = resolveAddress(store, base, name);
  try {
    return parseStoreUrl(address);
  } catch (error) {
    throw new Error(`${name}: ${(error as Error).message}`);
  }
}
