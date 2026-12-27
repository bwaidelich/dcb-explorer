/** What a model of the DCB Playground says about types and tags. */
export interface ModelNames {
  name: string;
  types: string[];
  prefixes: string[];
}

export const isModel = (value: unknown): boolean =>
  typeof (value as { dcbModelVersion?: unknown } | null)?.dcbModelVersion === 'string';

/** Reads the JSON export of the playground (`*.dcb.json`). */
export function readModel(value: unknown): ModelNames {
  const { name, eventDefinitions, customTypeDefinitions } = value as Record<string, unknown>;
  const named = (list: unknown): Record<string, unknown>[] =>
    Array.isArray(list) ? list.filter((entry) => typeof entry?.name === 'string') : [];
  return {
    name: String(name),
    types: named(eventDefinitions).map((event) => event.name as string),
    prefixes: named(customTypeDefinitions)
      .filter(({ isTag }) => isTag === true)
      .map(({ name, tagSchema }) => {
        const schema = typeof tagSchema === 'string' ? tagSchema : '{type}:{value}';
        return schema.split('{value}')[0]!.replaceAll('{type}', name as string);
      })
      .filter((prefix) => prefix !== ''),
  };
}
