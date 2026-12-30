import { displayFrom, type Display } from './display';
import type { Widget } from './widget.svelte';

/** A widget of a dashboard that an application delivers. */
export type SharedWidget = Pick<Widget, 'source' | 'display'>;

const FORMAT = 'dcb-explorer-dashboard';
const PREFIX = 'shared:';

/** Its place is enough, because values are only used for the same projection. */
export const sharedId = (index: number): string => PREFIX + index;
export const isShared = ({ id }: Pick<Widget, 'id'>): boolean => id.startsWith(PREFIX);

/** A file for `loadShared`. It names neither the store nor its address. */
export const exportDashboard = (widgets: readonly SharedWidget[]): string =>
  JSON.stringify({ format: FORMAT, version: 1, widgets: widgets.map(({ source, display }) => ({ source, ...(display && { display }) })) }, null, 2) + '\n';

/** @throws Error with a message for whoever set it up */
export function readDashboard(value: unknown): { source: string; display: Display | null }[] {
  const { format, version, widgets } = (value ?? {}) as Record<string, unknown>;
  if (format !== FORMAT) throw new Error('This is not a dashboard that was exported from the explorer.');
  if (version !== 1 || !Array.isArray(widgets)) throw new Error('It is from a newer version of the explorer.');
  return widgets.map((widget, index) => {
    if (typeof widget?.source !== 'string') throw new Error(`Widget ${index + 1} has no projection.`);
    return { source: widget.source, display: displayFrom(widget.display) };
  });
}

/** @throws Error with a message for the user */
export async function loadShared(url: string, signal: AbortSignal): Promise<SharedWidget[]> {
  let response: Response;
  try {
    // Whoever changes the file expects to see it.
    response = await fetch(url, { credentials: 'same-origin', cache: 'no-cache', signal });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error('The server did not answer.');
  }
  // Some applications answer with their login page instead of an error.
  const toLogin = response.redirected && response.headers.get('content-type')?.startsWith('text/html');
  if (response.status === 401 || toLogin) throw new Error('You are not signed in, or your session has ended.');
  if (!response.ok) throw new Error(`The server answered with status ${response.status}.`);
  const text = await response.text();
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('It is not valid JSON.');
  }
  return readDashboard(value);
}
