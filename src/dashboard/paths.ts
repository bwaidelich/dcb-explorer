/**
 * `event.data.contract.type`, a property within a property. The notation only
 * has `event.data.contract`, so this is an addition of the explorer: the parser
 * gets a name instead of the path, and events get a property with the path.
 */

const COMMENT_OR_STRING = String.raw`\/\/.*|"(?:[^"\\\n]|\\.)*"?`;
const NAME = String.raw`[\p{L}_][\p{L}\p{M}\p{Nd}_]*`;
const NESTED = new RegExp(String.raw`${COMMENT_OR_STRING}|(?<![\p{L}\p{M}\p{Nd}_.])event\.data\.(${NAME}(?:\.${NAME})+)`, 'gu');
const ALIAS = 'explorerPath_';

/** What a handler reads from the events of a type. */
export interface Read {
  type: string;
  path: string;
}

export function hidePaths(source: string): { source: string; paths: string[] } {
  const paths: string[] = [];
  const hidden = source.replace(NESTED, (match, path: string | undefined) => {
    if (path === undefined) return match;
    paths.push(path);
    return `event.data.${ALIAS}${paths.length - 1}`;
  });
  return { source: hidden, paths };
}

/** Puts the paths into the parsed definition of a projection, and says what its handlers read. */
export function showPaths(definition: Record<string, unknown>, paths: readonly string[]): Read[] {
  const reads: Read[] = [];
  const visit = (value: unknown, type: string): void => {
    if (typeof value !== 'object' || value === null) return;
    const operand = value as Record<string, unknown>;
    if (typeof operand.eventProperty === 'string') {
      const { eventProperty: name } = operand;
      const path = (name.startsWith(ALIAS) && paths[Number(name.slice(ALIAS.length))]) || name;
      operand.eventProperty = path;
      reads.push({ type, path });
    } else for (const inner of Object.values(operand)) visit(inner, type);
  };
  for (const handler of (definition.handlers ?? []) as { event: string }[]) visit(handler, handler.event);
  return reads;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** Wrapped, because the value can be anything. `null` if there is no such property. */
export function valueAt(data: unknown, path: string): { value: unknown } | null {
  let value = data;
  for (const name of path.split('.')) {
    if (!isObject(value) || !Object.hasOwn(value, name)) return null;
    value = value[name];
  }
  return { value };
}

/** The data with a property for each path that leads somewhere. */
export function withPaths(data: unknown, paths: readonly string[]): unknown {
  if (!isObject(data)) return data;
  const found = paths.flatMap((path) => {
    const at = path.includes('.') && valueAt(data, path);
    return at ? [[path, at.value] as const] : [];
  });
  return found.length > 0 ? { ...data, ...Object.fromEntries(found) } : data;
}

const MAX_DEPTH = 6;

/** Where a property with the last name of the path is instead, the nearest to the top. */
export function similarPath(data: unknown, path: string): string | null {
  const name = path.split('.').at(-1)!;
  let level: [path: string, value: Record<string, unknown>][] = isObject(data) ? [['', data]] : [];
  for (let depth = 0; depth < MAX_DEPTH && level.length > 0; depth++) {
    const hit = level.find(([, value]) => Object.hasOwn(value, name));
    if (hit) return hit[0] + name;
    level = level.flatMap(([prefix, value]) =>
      Object.entries(value).flatMap(([key, inner]) =>
        isObject(inner) && !Array.isArray(inner) && new RegExp(`^${NAME}$`, 'u').test(key) ? [[`${prefix}${key}.`, inner] as [string, Record<string, unknown>]] : [],
      ),
    );
  }
  return null;
}
