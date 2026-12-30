import assert from 'node:assert/strict';
import test from 'node:test';
import { downloadViewerMesh } from './viewer-mesh-download';

const meshUrl = '/api/design-jobs/example/mesh-file';

test('retries when the response body download is interrupted', async (t) => {
  const signal = new AbortController().signal;
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    if (++requests === 1) {
      return new Response(new ReadableStream({
        start(controller) {
          controller.error(new TypeError('Connection dropped'));
        },
      }));
    }
    return new Response(new Uint8Array([1, 2, 3]), {
      headers: { 'content-type': 'model/3mf' },
    });
  });

  const { data, contentType } = await downloadViewerMesh(meshUrl, signal);
  assert.deepEqual(new Uint8Array(data), new Uint8Array([1, 2, 3]));
  assert.equal(contentType, 'model/3mf');
  assert.equal(requests, 2);
});

test('retries a transient HTTP error only once and surfaces the second failure', async (t) => {
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async () => new Response(null, {
    status: ++requests === 1 ? 503 : 504,
  }));
  await assert.rejects(downloadViewerMesh(meshUrl, new AbortController().signal), /\(504\)/);
  assert.equal(requests, 2);
});

test('does not retry a missing or unauthorized mesh', async (t) => {
  for (const status of [401, 403, 404]) {
    const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status }));
    await assert.rejects(downloadViewerMesh(meshUrl, new AbortController().signal), new RegExp(`\\(${status}\\)`));
    assert.equal(fetchMock.mock.callCount(), 1);
    fetchMock.mock.restore();
  }
});

test('cancels the retry wait when the viewer aborts', async (t) => {
  const controller = new AbortController();
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
    setTimeout(() => controller.abort(), 0);
    throw new TypeError('Network error');
  });
  await assert.rejects(downloadViewerMesh(meshUrl, controller.signal), { name: 'AbortError' });
  assert.equal(fetchMock.mock.callCount(), 1);
});
