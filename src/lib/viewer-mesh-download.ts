const RETRY_DELAY_MS = 500;
const RETRYABLE_STATUSES = new Set([408, 502, 503, 504]);

class MeshHttpError extends Error {
  constructor(readonly status: number) {
    super(`Failed to fetch model (${status})`);
  }
}

function waitForRetry(signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, RETRY_DELAY_MS);
    function onAbort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function downloadViewerMesh(url: string, signal: AbortSignal) {
  async function download() {
    signal.throwIfAborted();
    const response = await fetch(url, { signal });
    if (!response.ok) {
      throw new MeshHttpError(response.status);
    }
    const data = await response.arrayBuffer();
    return { data, contentType: response.headers.get('content-type') || '' };
  }

  try {
    return await download();
  } catch (error) {
    const retryable = error instanceof TypeError ||
      (error instanceof MeshHttpError && RETRYABLE_STATUSES.has(error.status));
    if (signal.aborted || !retryable) {
      throw error;
    }
  }

  await waitForRetry(signal);
  return download();
}
