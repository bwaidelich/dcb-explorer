import { load, newId, save } from '../storage';
import { parseQuery, toQuery, type QueryItem } from './query';

export interface SavedQuery {
  id: string;
  name: string;
  items: QueryItem[];
}

const FORMAT = 'dcb-explorer-queries';
const keyOf = (scope: string) => `dcb-explorer.queries:${scope}`;

const written = ({ name, items }: SavedQuery) => ({ name, query: toQuery(items) ?? { all: true } });

function readQuery(value: unknown): SavedQuery {
  const { name, query } = (value ?? {}) as Record<string, unknown>;
  if (typeof name !== 'string' || name === '') throw new Error('A query has no name.');
  try {
    return { id: newId(), name, items: parseQuery(query) };
  } catch (error) {
    throw new Error(`Query "${name}": ${(error as Error).message}`);
  }
}

/** The saved queries for the `scope` of a client, latest first. */
export function loadQueries(scope: string): SavedQuery[] {
  const saved = load(keyOf(scope));
  if (!Array.isArray(saved)) return [];
  return saved.flatMap((value) => {
    try {
      return [readQuery(value)];
    } catch {
      return [];
    }
  });
}

export const saveQueries = (scope: string, queries: readonly SavedQuery[]): boolean => save(keyOf(scope), queries.map(written));

/** A file with the queries. It names neither the store nor its address. */
export const exportQueries = (queries: readonly SavedQuery[]): string =>
  JSON.stringify({ format: FORMAT, version: 1, queries: queries.map(written) }, null, 2) + '\n';

export const isExport = (value: unknown): value is { version: unknown; queries: unknown } =>
  (value as { format?: unknown } | null)?.format === FORMAT;

/** Adds the queries of a file. Those that are there already are not added again. */
export function importQueries(file: { version: unknown; queries: unknown }, queries: readonly SavedQuery[]): SavedQuery[] {
  if (file.version !== 1 || !Array.isArray(file.queries)) throw new Error('This file is from a newer version of the explorer.');
  const known = new Set(queries.map((query) => JSON.stringify(written(query))));
  const added = file.queries.map(readQuery).filter((query) => {
    const key = JSON.stringify(written(query));
    return !known.has(key) && known.add(key);
  });
  return [...added, ...queries];
}
