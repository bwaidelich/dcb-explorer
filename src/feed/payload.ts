import type { SequencedEvent } from '../api/client';

/** Event data in the way it is best shown. */
export type Payload =
  | { kind: 'json'; contentType: string; text: string }
  /** `broken`: it claims to be JSON but is not. */
  | { kind: 'text'; contentType: string; text: string; broken: boolean }
  | { kind: 'binary'; contentType: string; bytes: Uint8Array<ArrayBuffer> };

export function payloadOf({ event }: SequencedEvent): Payload {
  if (event.dataBase64 !== undefined) {
    const bytes = Uint8Array.from(atob(event.dataBase64), (char) => char.charCodeAt(0));
    return { kind: 'binary', contentType: event.contentType ?? 'application/octet-stream', bytes };
  }
  const text = event.data ?? '';
  const contentType = event.contentType ?? 'application/json';
  if (!/^application\/(?:[^;]+\+)?json\s*(?:;|$)/i.test(contentType)) {
    return { kind: 'text', contentType, text, broken: false };
  }
  try {
    JSON.parse(text);
  } catch {
    // Events without data are common and nothing to warn about.
    return { kind: 'text', contentType, text, broken: text !== '' };
  }
  return { kind: 'json', contentType, text: indentJson(text) };
}

/**
 * Indents valid JSON without touching its values. JSON.stringify would round
 * large numbers, reorder members and drop repeated ones.
 */
export function indentJson(json: string): string {
  const tokens = json.match(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g) ?? [];
  let depth = 0;
  let result = '';
  const line = () => '\n' + '  '.repeat(depth);
  tokens.forEach((token, index) => {
    if (token === '{' || token === '[') {
      depth++;
      result += token;
      if (tokens[index + 1] !== '}' && tokens[index + 1] !== ']') result += line();
    } else if (token === '}' || token === ']') {
      depth--;
      if (tokens[index - 1] !== '{' && tokens[index - 1] !== '[') result += line();
      result += token;
    } else if (token === ',') {
      result += token + line();
    } else {
      result += token === ':' ? ': ' : token;
    }
  });
  return result;
}
