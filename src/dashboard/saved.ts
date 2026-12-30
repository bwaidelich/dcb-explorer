import type { EventStore } from '../api/client';
import { attempt, load, newId, save } from '../storage';
import { displayFrom, type Display } from './display';
import type { Snapshot, Widget } from './widget.svelte';

/** Has to change when older snapshots no longer fit, for example with another evaluator. */
const VERSION = 4;

// `scope` is the one of the client: a store, and a user if there is one.
const sourcesKey = (scope: string) => `dcb-explorer.dashboard:${scope}`;
const SNAPSHOT = 'dcb-explorer.values:';
const snapshotKey = ({ scope }: EventStore, id: string) => `${SNAPSHOT}${scope}#${id}`;

const storageOf = ({ keeps }: EventStore): Storage | null =>
  keeps === 'always' ? localStorage : keeps === 'tab' ? sessionStorage : null;

/** Whether somebody had a dashboard here before, even if it is empty now. */
export const wasSaved = (scope: string): boolean => load(sourcesKey(scope)) !== null;

export function loadSources(scope: string): { id: string; source: string; display: Display | null }[] {
  const saved = load(sourcesKey(scope));
  if (!Array.isArray(saved)) return [];
  return saved.filter((entry) => typeof entry?.source === 'string').map(({ id, source, display }) => ({
    id: typeof id === 'string' ? id : newId(),
    source,
    display: displayFrom(display),
  }));
}

export const saveSources = (scope: string, widgets: readonly Pick<Widget, 'id' | 'source' | 'display'>[]): boolean =>
  save(sourcesKey(scope), widgets.map(({ id, source, display }) => ({ id, source, ...(display && { display }) })));

export function loadSnapshot(client: EventStore, id: string, source: string): Snapshot | undefined {
  return attempt(() => {
    const saved = JSON.parse(storageOf(client)?.getItem(snapshotKey(client, id)) ?? 'null');
    return saved?.version === VERSION && saved.source === source ? (saved as Snapshot) : undefined;
  }, undefined);
}

/** Without space the values are read again next time. An old snapshot would still be right, so it may stay. */
export function saveSnapshot(client: EventStore, widget: Widget): void {
  const snapshot = widget.snapshot();
  if (!snapshot) return;
  attempt(() => storageOf(client)?.setItem(snapshotKey(client, widget.id), JSON.stringify({ version: VERSION, ...snapshot })), undefined);
}

export const removeSnapshot = (client: EventStore, id: string): void =>
  attempt(() => storageOf(client)?.removeItem(snapshotKey(client, id)), undefined);

/** Of all users of a store, or of all but one. */
export function forgetSnapshots(url: string, except?: string): void {
  attempt(() => {
    for (const storage of [localStorage, sessionStorage]) {
      for (const key of Object.keys(storage)) {
        if (!key.startsWith(SNAPSHOT)) continue;
        const scope = key.slice(SNAPSHOT.length, key.indexOf('#'));
        if (scope !== except && (scope === url || scope.endsWith(`@${url}`))) storage.removeItem(key);
      }
    }
  }, undefined);
}
