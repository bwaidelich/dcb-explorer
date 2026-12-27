import type { Query } from '../api/client';

/** One of the `types` and all of the `tags`. Nothing given: not finished yet, and left out of the query. */
export interface QueryItem {
  types: string[];
  tags: string[];
}

/** Items without types and tags are left out. No item is left: every event, `undefined`. */
export function toQuery(items: readonly QueryItem[]): Query | undefined {
  const finished = items
    .filter(({ types, tags }) => types.length + tags.length > 0)
    .map(({ types, tags }) => ({ ...(types.length > 0 && { types }), ...(tags.length > 0 && { tags }) }));
  return finished.length > 0 ? { items: finished } : undefined;
}

export const toJson = (items: readonly QueryItem[]): string => JSON.stringify(toQuery(items) ?? { all: true }, null, 2);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Whether it is meant as a query, which may still be wrong. */
export const isQuery = (value: unknown): boolean => isObject(value) && ('items' in value || 'all' in value);

/** Reads a query as the DCB HTTP API defines it. Throws an error that says what is wrong. */
export function parseQuery(value: unknown): QueryItem[] {
  if (!isObject(value)) throw new Error('A query is an object with "items".');
  const members = Object.keys(value);
  if (members.length === 1 && value.all === true) return [];
  if (members.length !== 1 || !Array.isArray(value.items)) {
    throw new Error('A query has either a list of "items" or "all": true, and nothing else.');
  }
  if (value.items.length === 0) throw new Error('"items" is empty. Use {"all": true} for every event.');
  return value.items.map((item, index) => parseItem(item, `Item ${index + 1}`));
}

function parseItem(item: unknown, name: string): QueryItem {
  if (!isObject(item)) throw new Error(`${name} is not an object.`);
  const unknown = Object.keys(item).find((member) => member !== 'types' && member !== 'tags');
  if (unknown !== undefined) throw new Error(`${name} has an unknown member "${unknown}".`);
  const list = (member: 'types' | 'tags'): string[] => {
    const values = item[member];
    if (values === undefined) return [];
    if (!Array.isArray(values) || values.length === 0 || !values.every((value) => typeof value === 'string' && value !== '')) {
      throw new Error(`${name}: "${member}" has to be a list with at least one text. Leave it out to match any.`);
    }
    return [...new Set<string>(values)];
  };
  const parsed = { types: list('types'), tags: list('tags') };
  if (parsed.types.length + parsed.tags.length === 0) throw new Error(`${name} needs "types", "tags" or both.`);
  return parsed;
}

export function parseJson(text: string): QueryItem[] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('This is not valid JSON.');
  }
  return parseQuery(value);
}

const phpString = (value: string): string => `'${value.replace(/[\\']/g, '\\$&')}'`;
const phpValue = (values: readonly string[]): string =>
  values.length === 1 ? phpString(values[0]!) : `[${values.map(phpString).join(', ')}]`;

/** The query for the PHP package wwwision/dcb-eventstore. */
export function toPhp(items: readonly QueryItem[]): string {
  const query = toQuery(items);
  if (!query || !('items' in query)) {
    return 'use Wwwision\\DCBEventStore\\Query\\Query;\n\n$query = Query::all();\n';
  }
  const lines = query.items.map(({ types, tags }) => {
    const parameters = [types && `eventTypes: ${phpValue(types)}`, tags && `tags: ${phpValue(tags)}`].filter(Boolean);
    return `    QueryItem::create(${parameters.join(', ')}),\n`;
  });
  return (
    'use Wwwision\\DCBEventStore\\Query\\Query;\nuse Wwwision\\DCBEventStore\\Query\\QueryItem;\n\n' +
    `$query = Query::fromItems(\n${lines.join('')});\n`
  );
}
