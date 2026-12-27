import type { QueryItem } from './query';

/**
 * Queries as somebody types them:
 *
 *     CourseDefined | CourseArchived #course:c1
 *     or #student:s1
 *
 * `|` stands between types, `#` before a tag and `or` between items. A name with
 * other characters is quoted as in JSON: `"Course defined"`, `#"room:B 12"`.
 */
export interface Token {
  kind: 'type' | 'tag' | 'pipe' | 'or' | 'space' | 'open';
  start: number;
  end: number;
  /** The name of a type or tag. */
  value: string;
}

const TOKEN = /(\s+)|(\|)|#(?![^\s|])|(#?)(?:("(?:[^"\\\n]|\\.)*")|("[^\n]*)|([^\s|"]+))/gy;

/** Covers the whole text, also if it is not a query. `open` is a quote without an end. */
export function tokenize(text: string): Token[] {
  return [...text.matchAll(TOKEN)].map((match) => {
    const [all, space, pipe, hash, quoted, open, word] = match;
    const named = (value: string): Pick<Token, 'kind' | 'value'> => ({ kind: hash ? 'tag' : 'type', value });
    const token = (): Pick<Token, 'kind' | 'value'> => {
      if (space) return { kind: 'space', value: '' };
      if (pipe) return { kind: 'pipe', value: '' };
      if (quoted) {
        try {
          return named(JSON.parse(quoted) as string);
        } catch {
          return { kind: 'open', value: quoted.slice(1) };
        }
      }
      if (open) return { kind: 'open', value: open.slice(1) };
      if (word === undefined) return { kind: 'tag', value: '' };
      return word === 'or' && !hash ? { kind: 'or', value: '' } : named(word);
    };
    return { ...token(), start: match.index, end: match.index + all.length };
  });
}

/** Throws an error that says what is wrong. No text is every event. */
export function parseText(text: string): QueryItem[] {
  const tokens = tokenize(text).filter(({ kind }) => kind !== 'space');
  if (tokens.length === 0) return [];
  const items: QueryItem[] = [{ types: [], tags: [] }];
  let previous: Token['kind'] = 'or';
  for (const { kind, value, start, end } of [...tokens, { kind: 'or', value: '', start: text.length, end: text.length } as const]) {
    const item = items.at(-1)!;
    const source = text.slice(start, end);
    if (kind === 'open') throw new Error(`${source} has no closing quote, or an invalid \\.`);
    if ((kind === 'type' || kind === 'tag') && value === '') throw new Error(`${source} needs a name.`);
    if (previous === 'pipe' && kind !== 'type') throw new Error('An event type has to follow “|”.');
    if (kind === 'pipe' && previous !== 'type') throw new Error('“|” stands only between event types.');
    if (kind === 'type') {
      if (item.types.length > 0 && previous !== 'pipe') {
        throw new Error(`An event has only one type. Put “|” or “or” before ${source}.`);
      }
      if (!item.types.includes(value)) item.types.push(value);
    }
    if (kind === 'tag' && !item.tags.includes(value)) item.tags.push(value);
    if (kind === 'or') {
      if (previous === 'or') throw new Error('Types or tags have to stand on both sides of “or”.');
      items.push({ types: [], tags: [] });
    }
    previous = kind;
  }
  return items.slice(0, -1);
}

const written = (value: string): string => (/^[^\s|"#][^\s|"]*$/.test(value) && value !== 'or' ? value : JSON.stringify(value));
export const typeText = written;
export const tagText = (tag: string): string => `#${tag === 'or' ? tag : written(tag)}`;

export const toText = (items: readonly QueryItem[]): string =>
  items
    .filter(({ types, tags }) => types.length + tags.length > 0)
    .map(({ types, tags }) => [types.map(typeText).join(' | '), ...tags.map(tagText)].filter(Boolean).join(' '))
    .join('\nor ');

/** The type or tag that ends at the caret, or an empty one there. `input` is what to look for. */
export function wordAt(text: string, caret: number): { start: number; input: string } {
  const token = tokenize(text.slice(0, caret)).at(-1);
  if (!token || !['type', 'tag', 'open', 'or'].includes(token.kind)) return { start: caret, input: '' };
  const source = text.slice(token.start, caret);
  return { start: token.start, input: token.kind === 'or' ? source : (source.startsWith('#') ? '#' : '') + token.value };
}
