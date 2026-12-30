import type { SequencedEvent } from '../api/client';
import { load, save } from '../storage';

const MAX_TAGS = 50_000;
const MAX_SUGGESTIONS = 30;
/** So that the tags below them are found. */
const MAX_TYPES = 10;

export interface Suggestion {
  kind: 'type' | 'tag';
  value: string;
  /** Only the beginning of a tag. Its value is still to be chosen. */
  partial?: boolean;
}

/** `course:` of `course:c1`. */
const prefixOf = (tag: string): string | null => {
  const end = tag.indexOf(':');
  return end > 0 ? tag.slice(0, end + 1) : null;
};

/**
 * The event types and tags the explorer has come across. The DCB HTTP API has
 * no list of them, so this grows with every event read and is never complete.
 *
 * Types and tag prefixes are kept in the browser. Whole tags may identify
 * persons and are forgotten when the page is closed.
 */
export class Catalog {
  private readonly types = new Set<string>();
  private readonly prefixes = new Set<string>();
  private readonly tags = new Set<string>();
  /** Makes suggestions follow what is added. */
  private changes = $state(0);
  private readonly key: string;

  constructor(scope: string) {
    this.key = `dcb-explorer.catalog:${scope}`;
    const saved = (load(this.key) ?? {}) as Record<string, unknown>;
    const texts = (value: unknown) => (Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : []);
    for (const type of texts(saved.types)) this.types.add(type);
    for (const prefix of texts(saved.prefixes)) this.prefixes.add(prefix);
  }

  addEvents(events: readonly SequencedEvent[]): void {
    const tags = events.flatMap(({ event }) => event.tags);
    for (const tag of tags) if (this.tags.size < MAX_TAGS) this.tags.add(tag);
    this.add(
      events.map(({ event }) => event.type),
      tags.map(prefixOf).filter((prefix) => prefix !== null),
    );
  }

  /** Returns how many types and prefixes are new. */
  add(types: readonly string[], prefixes: readonly string[]): number {
    const before = this.types.size + this.prefixes.size;
    for (const type of types) this.types.add(type);
    for (const prefix of prefixes) this.prefixes.add(prefix);
    const added = this.types.size + this.prefixes.size - before;
    if (added > 0) save(this.key, { types: [...this.types], prefixes: [...this.prefixes] });
    this.changes++;
    return added;
  }

  get knownTypes(): string[] {
    void this.changes;
    return [...this.types].sort();
  }

  get knownPrefixes(): string[] {
    void this.changes;
    return [...this.prefixes].sort();
  }

  /** Types, then tags. Only tags if the input starts with `#`. */
  suggest(input: string, taken: readonly string[]): Suggestion[] {
    if (input.trimStart().startsWith('#')) return this.suggestTags(input.trimStart().slice(1), taken);
    return [...this.suggestTypes(input, taken).slice(0, MAX_TYPES), ...this.suggestTags(input, taken)];
  }

  private suggestTypes(input: string, taken: readonly string[]): Suggestion[] {
    void this.changes;
    return best(this.types, input, taken).map((value) => ({ kind: 'type', value }));
  }

  /** Prefixes first, then the tags with one of them. */
  private suggestTags(input: string, taken: readonly string[]): Suggestion[] {
    void this.changes;
    const kind = 'tag';
    const text = input.trim();
    const prefixes = best(this.prefixes, text, [text]).map((value) => ({ kind, value, partial: true }) as const);
    // Nobody finds one of thousands of tags without typing something.
    const loose = text === '' ? [...this.tags].filter((tag) => prefixOf(tag) === null) : this.tags;
    const tags = best(loose, text, taken).map((value) => ({ kind, value }) as const);
    return [...prefixes, ...tags].slice(0, MAX_SUGGESTIONS);
  }
}

/** What contains the text, and first what starts with it. */
function best(values: Iterable<string>, input: string, taken: readonly string[]): string[] {
  const text = input.trim().toLowerCase();
  const starting: string[] = [];
  const containing: string[] = [];
  for (const value of values) {
    if (taken.includes(value)) continue;
    const index = value.toLowerCase().indexOf(text);
    if (index === 0) starting.push(value);
    else if (index > 0) containing.push(value);
  }
  const order = new Intl.Collator(undefined, { numeric: true }).compare;
  return [...starting.sort(order), ...containing.sort(order)].slice(0, MAX_SUGGESTIONS);
}
