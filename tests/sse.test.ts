import { expect, test } from 'vitest';
import { serverSentEvents } from '../src/api/sse';

async function parse(...chunks: (string | Uint8Array)[]) {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
      controller.close();
    },
  });
  return Array.fromAsync(serverSentEvents(body));
}

test('reads events, comments and fields it does not know', async () => {
  expect(await parse(': hi\n\nevent: event\nid: 1\nretry: 5\ndata: {"a":1}\n\ndata: x\ndata: y\n\n')).toEqual([
    { event: 'event', data: '{"a":1}' },
    { event: 'message', data: 'x\ny' },
  ]);
});

test('does not depend on where chunks end', async () => {
  const text = 'event: event\r\ndata: "ü: 1"\r\n\r\nevent: event\rdata: 2\r\r';
  const bytes = new TextEncoder().encode(text);
  const expected = [
    { event: 'event', data: '"ü: 1"' },
    { event: 'event', data: '2' },
  ];
  expect(await parse(...Array.from(bytes, (byte) => Uint8Array.of(byte)), '\n')).toEqual(expected);
});

test('ignores an event that was cut off', async () => {
  expect(await parse('data: 1\n\ndata: 2\n')).toEqual([{ event: 'message', data: '1' }]);
});
