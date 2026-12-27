/** Where a host is, as far as its name tells. */
export type AddressSpace = 'loopback' | 'local' | 'public';

export function addressSpace({ hostname }: URL): AddressSpace {
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(host)) {
    return 'loopback';
  }
  if (
    host.endsWith('.local') ||
    /^10\.\d+\.\d+\.\d+$/.test(host) ||
    /^192\.168\.\d+\.\d+$/.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(host) ||
    /^\[f[cd][0-9a-f]{2}:/.test(host)
  ) {
    return 'local';
  }
  return 'public';
}

/**
 * The base URL of a store from what somebody typed, without a trailing slash.
 * Without a scheme it is http for the own machine and network, https otherwise.
 *
 * @throws Error with a message for the user
 */
export function parseStoreUrl(input: string): string {
  const text = input.trim();
  if (text === '') throw new Error('Enter the address of an event store.');
  const typed = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`;
  if (!URL.canParse(typed)) throw new Error('This is not a valid address.');
  const url = new URL(typed);
  if (typed !== text && addressSpace(url) === 'public') url.protocol = 'https:';
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('The address has to start with http:// or https://.');
  }
  if (url.username || url.password) throw new Error('Enter credentials as a token, not in the address.');
  if (url.search || url.hash) throw new Error('The address must not contain "?" or "#".');
  return url.href.replace(/\/+$/, '');
}
