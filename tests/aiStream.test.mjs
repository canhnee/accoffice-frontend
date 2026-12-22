import test from 'node:test';
import assert from 'node:assert/strict';
import { AiStreamError, readAiEventStream } from '../src/features/ai/sseClient.ts';

const encoder = new TextEncoder();
function streamFrom(chunks) {
  return new ReadableStream({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk instanceof Uint8Array ? chunk : encoder.encode(chunk)));
      controller.close();
    },
  });
}

function splitBytes(text, indexes) {
  const bytes = encoder.encode(text);
  const cuts = [0, ...new Set(indexes)].sort((a, b) => a - b);
  cuts.push(bytes.length);
  return cuts.slice(0, -1).map((start, i) => bytes.slice(start, cuts[i + 1]));
}

test('parses UTF-8 split inside Vietnamese characters, CRLF split, and several events in one read', async () => {
  const wire = 'event:delta\r\ndata:"Xin chào tiếng Việt"\r\n\r\nevent:delta\r\ndata:" nhé"\r\n\r\nevent:done\r\ndata:{"status":"COMPLETED","messageId":"m1"}\r\n\r\n';
  const bytes = encoder.encode(wire);
  const vietnamese = encoder.encode('ế');
  const index = bytes.findIndex((_, i) => i + 1 < bytes.length && bytes[i] === vietnamese[0] && bytes[i + 1] === vietnamese[1]);
  assert.ok(index > 0);
  const chunks = splitBytes(wire, [index + 1, wire.indexOf('\r\n') + 1, 8, 42]);
  const deltas = [];
  let terminalCount = 0;
  const terminal = await readAiEventStream(streamFrom(chunks), {
    delta: (value) => deltas.push(value),
    terminal: () => { terminalCount += 1; },
  });
  assert.deepEqual(deltas, ['Xin chào tiếng Việt', ' nhé']);
  assert.equal(terminal.type, 'done');
  assert.equal(terminal.payload.status, 'COMPLETED');
  assert.equal(terminalCount, 1);
});

test('terminal done resolves and releases a stream even while its connection stays open', async () => {
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode('event:done\ndata:{"status":"STOPPED"}\n\n'));
    },
    cancel() { cancelled = true; },
  });
  const result = await Promise.race([
    readAiEventStream(body, { delta() {}, terminal() {} }),
    new Promise((_, reject) => setTimeout(() => reject(new Error('waited for EOF')), 200)),
  ]);
  assert.equal(result.payload.status, 'STOPPED');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(cancelled, true);
});

test('duplicate is a terminal event and does not wait for EOF', async () => {
  const body = new ReadableStream({
    start(controller) { controller.enqueue(encoder.encode('event:duplicate\ndata:{"messageId":"m2"}\n\n')); },
  });
  const result = await readAiEventStream(body, { delta() {}, terminal() {} });
  assert.equal(result.type, 'duplicate');
  assert.equal(result.payload.messageId, 'm2');
});

test('source invalidation is terminal and is delivered to the UI contract', async () => {
  const result = await readAiEventStream(streamFrom(['event:source_invalidated\ndata:{"status":"FAILED","messageId":"m3"}\n\n']), { delta() {}, terminal() {} });
  assert.equal(result.type, 'source_invalidated');
  assert.equal(result.payload.status, 'FAILED');
});

test('error event is terminal and reports a safe error', async () => {
  await assert.rejects(
    readAiEventStream(streamFrom(['event:error\ndata:{"code":"UPSTREAM","message":"Gateway unavailable"}\n\n']), { delta() {}, terminal() {} }),
    (error) => error instanceof AiStreamError && error.message === 'Gateway unavailable' && error.code === 'UPSTREAM',
  );
});

test('disconnect before a terminal event fails instead of marking success', async () => {
  await assert.rejects(
    readAiEventStream(streamFrom(['event:delta\ndata:"partial"\n\n']), { delta() {}, terminal() {} }),
    /Kết nối bị ngắt trước khi câu trả lời hoàn tất/,
  );
});

test('transport failure after done cannot replace the completed result', async () => {
  let sent = false;
  const body = new ReadableStream({
    pull(controller) {
      if (!sent) {
        sent = true;
        controller.enqueue(encoder.encode('event:done\ndata:{"status":"COMPLETED"}\n\n'));
      } else {
        controller.error(new Error('late socket failure'));
      }
    },
  });
  const result = await readAiEventStream(body, { delta() {}, terminal() {} });
  assert.equal(result.payload.status, 'COMPLETED');
});

test('supports multiple data lines according to SSE framing', async () => {
  const deltas = [];
  await readAiEventStream(streamFrom(['event:delta\ndata:"first"\ndata:"second"\n\nevent:done\ndata:{}\n\n']), {
    delta: (value) => deltas.push(value),
    terminal() {},
  });
  assert.deepEqual(deltas, ['"first"\n"second"']);
});

test('reports the selected tool separately from answer content', async () => {
  const labels = [];
  const deltas = [];
  const wire = 'event:route\ndata:{"kind":"DOCUMENTS"}\n\nevent:delta\ndata:"OK"\n\nevent:done\ndata:{}\n\n';
  await readAiEventStream(streamFrom([wire]), {
    progress: label => labels.push(label), delta: text => deltas.push(text), terminal: () => {},
  });
  assert.deepEqual(labels, ['Đang tìm tài liệu được phép đọc…']);
  assert.deepEqual(deltas, ['OK']);
});

test('shows account tools as progress without adding them to the answer', async () => {
  const labels = [];
  const wire = ['MY_USAGE', 'PERSONAL_FILES', 'FEATURE_NAVIGATION']
    .map(kind => 'event:route\ndata:' + JSON.stringify({kind}) + '\n\n').join('');
  await readAiEventStream(streamFrom([wire + 'event:done\ndata:{}\n\n']), {
    progress: label => labels.push(label), delta: () => assert.fail('unexpected answer'), terminal: () => {},
  });
  assert.deepEqual(labels, ['Đang kiểm tra hạn mức hôm nay…', 'Đang đếm tệp của bạn…', 'Đang kiểm tra danh mục chức năng AccOffice…']);
});
