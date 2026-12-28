import {
  parseModelSource,
  projectionTagParams,
  projectionsOf,
  resumableFold,
  type Model,
  type ProjectionDefinition,
  type ResumableFold,
  type TypeDefinition,
} from 'virtual:playground';
import { hidePaths, showPaths, type Read } from './paths';

/** Says what is wrong with the source of a projection. */
export class ProjectionError extends Error {}

export interface Parameter {
  name: string;
  type: string;
  /** How the type is written as a tag, such as `course:{value}`. `null` until an event shows it. */
  schema: string | null;
}

/** What a projection results in. */
export interface ValueType {
  kind: 'number' | 'boolean' | 'date' | 'record' | 'text';
  /** A list of those. */
  list: boolean;
  /** The fields of a record. */
  fields: string[];
}

/** How tags of a type look, by the name of the type. */
export type Schemas = Record<string, string>;

const DEFAULT_SCHEMA = '{type}:{value}';

/**
 * A projection in the DCB notation. The last one of the source is shown, also if
 * it belongs to a group. The ones before it can be read by a derived projection.
 *
 * The notation belongs to a whole model, but here only the projection is
 * needed. What tags of a type look like is then taken from the first event that
 * has one: `course:c1` is a `CourseId`. A declaration with `@tagSchema` wins.
 */
export class Projection {
  readonly name: string;
  readonly parameters: Parameter[] = [];
  /** The types of the events it reads. */
  readonly types: string[];
  readonly value: ValueType;
  /** The properties of events it reads. */
  readonly reads: Read[];
  private readonly collections: ReturnType<typeof parseModelSource>['collections'];
  private model: Model;

  constructor(source: string, learned: Schemas = {}) {
    const { source: hidden, paths } = hidePaths(source);
    const { collections, spans, diagnostics } = parseModelSource(hidden);
    const problem = diagnostics.find(({ severity }) => severity === 'error');
    if (problem) throw new ProjectionError(`Line ${problem.line}: ${problem.message}`);
    const name = spans.findLast(({ kind }) => kind === 'projection-definition')?.name;
    if (name === undefined) throw new ProjectionError('This declares no projection.');
    const definitions = [
      ...Object.values(collections['projection-definition']),
      ...Object.values(collections['group-definition']).flatMap(({ projections }) => projections),
    ];
    this.reads = definitions.flatMap((projection) => showPaths(projection, paths));
    this.collections = collections;
    this.model = this.createModel();
    const shown = projectionsOf(this.model)[name]!;
    if ((shown.arguments ?? []).length > 0) {
      throw new ProjectionError(`“${name}” needs values besides its tags: ${shown.arguments!.map(({ name }) => name).join(', ')}.`);
    }

    this.name = name;
    const declared = collections['custom-type-definition'];
    this.parameters = projectionTagParams(shown).map(({ name, tagType }) => ({
      name,
      type: tagType,
      schema: Object.hasOwn(declared, tagType) ? (declared[tagType]!.tagSchema ?? DEFAULT_SCHEMA) : (learned[tagType] ?? null),
    }));
    this.value = valueTypeOf(shown, declared);
    this.model = this.createModel();
    try {
      const { query } = this.fold(this.parameters.map(() => ''));
      this.types = [...new Set(query.flatMap(({ types }) => types))].sort();
    } catch (error) {
      throw new ProjectionError((error as Error).message);
    }
    if (this.types.length === 0) throw new ProjectionError(`“${name}” handles no event.`);
  }

  /** Whether it has a value for each tag. */
  get grouped(): boolean {
    return this.parameters.length > 0;
  }

  /** What was learned from events. */
  get schemas(): Schemas {
    return Object.fromEntries(this.parameters.flatMap(({ type, schema }) => (schema === null ? [] : [[type, schema]])));
  }

  /** The fold for one value of each parameter. */
  fold(values: readonly string[]): ResumableFold {
    return resumableFold(this.model, this.name, Object.fromEntries(this.parameters.map(({ name }, index) => [name, values[index]!])));
  }

  /** The values an event has for the parameters. An event with two tags of a type belongs to both. */
  valuesOf(tags: readonly string[]): string[][] {
    this.learn(tags);
    let combinations: string[][] = [[]];
    for (const { type, schema } of this.parameters) {
      if (schema === null) return [];
      const [before = '', after = ''] = schema.replace('{type}', () => type).split('{value}');
      const values = tags
        .filter((tag) => tag.length > before.length + after.length && tag.startsWith(before) && tag.endsWith(after))
        .map((tag) => tag.slice(before.length, tag.length - after.length));
      combinations = combinations.flatMap((combination) => [...new Set(values)].map((value) => [...combination, value]));
    }
    return combinations;
  }

  private learn(tags: readonly string[]): void {
    for (const parameter of this.parameters) {
      if (parameter.schema !== null) continue;
      const found = tags.map((tag) => /^([^:=]+)[:=]/.exec(tag)).find((match) => match && plain(match[1]!) === plain(parameter.type));
      if (!found) continue;
      for (const same of this.parameters) if (same.type === parameter.type) same.schema = `${found[0]}{value}`;
      this.model = this.createModel();
    }
  }

  private createModel(): Model {
    const types = { ...this.collections['custom-type-definition'] };
    const model = {
      'custom-type-definitions': types,
      'event-definitions': this.collections['event-definition'],
      'group-definitions': this.collections['group-definition'],
      'projection-definitions': this.collections['projection-definition'],
      'command-definitions': {},
      'scenario-definitions': {},
    };
    for (const { tagType } of Object.values(projectionsOf(model)).flatMap(projectionTagParams)) {
      if (Object.hasOwn(types, tagType)) continue;
      const schema = this.parameters.find(({ type }) => type === tagType)?.schema;
      types[tagType] = { isTag: true, schema: { type: 'string' }, ...(schema && { tagSchema: schema }) };
    }
    return model;
  }
}

function valueTypeOf({ valueType, isList, initialValue, handlers = [] }: ProjectionDefinition, declared: Record<string, TypeDefinition>): ValueType {
  const definition = Object.hasOwn(declared, valueType) ? declared[valueType] : undefined;
  const fields = definition?.properties?.map(({ name }) => name) ?? (definition ? [] : fieldsSetBy(handlers));
  // A type that is not declared may still say something by its first value.
  const { type, format } = definition?.schema ?? {};
  const name = (format === 'date-time' ? 'datetime' : type) ?? (typeof initialValue === 'object' || definition ? valueType : typeof initialValue);
  const known = { integer: 'number', number: 'number', boolean: 'boolean', datetime: 'date' } as const;
  const kind = fields.length > 0 ? 'record' : (known[(valueType in known ? valueType : name) as keyof typeof known] ?? 'text');
  return { kind, list: isList === true, fields };
}

/** The fields of a record that is not declared, from `set { street: … }`. */
function fieldsSetBy(value: unknown): string[] {
  if (typeof value !== 'object' || value === null) return [];
  if ('record' in value) return Object.keys(value.record as object);
  return [...new Set(Object.values(value).flatMap(fieldsSetBy))];
}

/** `CourseId`, `course-id` and `course` are the same thing. */
const plain = (name: string): string => name.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase().replace(/(?<=.)id$/, '');
