import type { EventStore } from '../api/client';
import { attempt, load, newId, save } from '../storage';
import { displayFrom, type Display } from './display';
import type { Snapshot, Widget } from './widget.svelte';

/** Has to change when older snapshots no longer fit, for example with another evaluator. */
const VERSION = 2;

const sourcesKey = (url: string) => `dcb-explorer.dashboard:${url}`;
const snapshotPrefix = (url: string) => `dcb-explorer.values:${url}#`;

const storageOf = ({ keeps }: EventStore): Storage | null =>
  keeps === 'always' ? localStorage : keeps === 'tab' ? sessionStorage : null;

/** Whether somebody had a dashboard here before, even if it is empty now. */
export const wasSaved = (url: string): boolean => load(sourcesKey(url)) !== null;

export function loadSources(url: string): { id: string; source: string; display: Display | null }[] {
  const saved = load(sourcesKey(url));
  if (!Array.isArray(saved)) return [];
  return saved.filter((entry) => typeof entry?.source === 'string').map(({ id, source, display }) => ({
    id: typeof id === 'string' ? id : newId(),
    source,
    display: displayFrom(display),
  }));
}

export const saveSources = (url: string, widgets: readonly Pick<Widget, 'id' | 'source' | 'display'>[]): boolean =>
  save(sourcesKey(url), widgets.map(({ id, source, display }) => ({ id, source, ...(display && { display }) })));

export function loadSnapshot(client: EventStore, id: string, source: string): Snapshot | undefined {
  return attempt(() => {
    const saved = JSON.parse(storageOf(client)?.getItem(snapshotPrefix(client.url) + id) ?? 'null');
    return saved?.version === VERSION && saved.source === source ? (saved as Snapshot) : undefined;
  }, undefined);
}

/** Without space the values are read again next time. An old snapshot would still be right, so it may stay. */
export function saveSnapshot(client: EventStore, widget: Widget): void {
  const snapshot = widget.snapshot();
  if (!snapshot) return;
  attempt(() => storageOf(client)?.setItem(snapshotPrefix(client.url) + widget.id, JSON.stringify({ version: VERSION, ...snapshot })), undefined);
}

export const removeSnapshot = (client: EventStore, id: string): void =>
  attempt(() => storageOf(client)?.removeItem(snapshotPrefix(client.url) + id), undefined);

export function forgetSnapshots(url: string): void {
  attempt(() => {
    for (const storage of [localStorage, sessionStorage]) {
      for (const key of Object.keys(storage)) if (key.startsWith(snapshotPrefix(url))) storage.removeItem(key);
    }
  }, undefined);
}
