import type { Catalog } from '../queries/catalog.svelte';

/** The notation has no quotes, so events with other names cannot be handled. */
export const isName = (type: string): boolean => /^[\p{L}_][\p{L}\p{M}\p{Nd}_]*$/u.test(type);

export type Template = 'count' | 'per-tag' | 'latest';

/** Something to start from, so that nobody has to know the notation. */
export function sourceOf(template: Template, type: string, catalog: Pick<Catalog, 'knownPrefixes'>): string {
  const name = type.replace(/^./u, (letter) => letter.toUpperCase());
  if (template === 'count') return `untagged projection ${name}Count: integer = 0 {\n  on ${type} => increment 1\n}`;
  if (template === 'latest') return `untagged projection Latest${name}: string = null {\n  on ${type} => set event.data.name\n}`;
  const words = (catalog.knownPrefixes.at(0) ?? 'course').match(/[\p{L}\p{N}]+/gu) ?? ['course'];
  const joined = words.map((word) => word.replace(/^./u, (letter) => letter.toUpperCase())).join('');
  const tag = (isName(joined) ? joined : 'Course').replace(/(?:Id)?$/, 'Id');
  const parameter = tag.replace(/^./u, (letter) => letter.toLowerCase());
  return `projection ${name}CountPer${tag.slice(0, -2)} (tag ${parameter}: ${tag}): integer = 0 {\n  on ${type} => increment 1\n}`;
}
