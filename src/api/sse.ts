export interface ServerSentEvent {
  event: string;
  data: string;
}

/**
 * Parses Server-Sent Events. The browser's EventSource cannot send a request
 * body, so the stream is read with fetch.
 *
 * `onActivity` is called for everything that arrives, including comments.
 */
export async function* serverSentEvents(
  body: ReadableStream<Uint8Array>,
  onActivity: () => void = () => {},
): AsyncGenerator<ServerSentEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let event = '';
  let data: string[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      onActivity();
      buffer += decoder.decode(value, { stream: true });
      // A line break at the very end may be the first half of CRLF.
      const lines = buffer.split(/\r\n|\n|\r(?!$)/);
      buffer = lines.pop()!;
      for (const line of lines) {
        if (line === '') {
          if (data.length > 0) yield { event: event || 'message', data: data.join('\n') };
          event = '';
          data = [];
          continue;
        }
        const [, field, content] = /^([^:]*)(?:: ?(.*))?$/s.exec(line)!;
        if (field === 'event') event = content ?? '';
        else if (field === 'data') data.push(content ?? '');
      }
    }
  } finally {
    // Also closes the connection if the consumer stops early.
    await reader.cancel().catch(() => {});
  }
}
