const cacheName = 'dreamer-stems-v2';
const cacheLifetime = 30 * 24 * 60 * 60 * 1000;
const playbackCacheWait = 250;
const cacheOperationTimeout = 1500;
const cacheWriteTimeout = 30000;
const transferIdleTimeout = 45000;
const touchDownloadTimeout = 180000;
const maxDownloadRetries = 2;
const isTouchDevice = () => matchMedia('(pointer: coarse)').matches;
// Keep the in-memory Blob cache modest on touch devices.
const recentByteLimit = matchMedia('(pointer: coarse)').matches
  ? 24 * 1024 * 1024
  : 96 * 1024 * 1024;

export function stemUrl(track, stem) {
  const file = typeof stem === 'string' ? stem : stem.file;
  const url = new URL(`songs/${track.folder}/${encodeURIComponent(file)}`, document.baseURI);
  if (stem.revision) url.searchParams.set('v', stem.revision);
  return url.href;
}

export function createStemPreloader(tracks) {
  const remaining = tracks.map(track => new Set(
    Object.values(track.stems).filter(Boolean).map(stem => stemUrl(track, stem))
  ));
  const connection = navigator.connection;
  const mobile = matchMedia('(pointer: coarse)').matches;
  const delay = mobile ? 650 : 250;
  const concurrency = mobile ? 4 : 6;
  const recent = new Map();
  let recentBytes = 0;
  let cache;
  let storage;
  let selected = 0;
  let busy = false;
  let storageFailed = false;
  let timer;
  const pendingWrites = new Map();
  const active = new Map();
  const trackForUrl = new Map();
  remaining.forEach((queue, index) => queue.forEach(url => trackForUrl.set(url, index)));

  function openCache() {
    return cache ??= Promise.resolve()
      .then(() => globalThis.caches?.open(cacheName))
      .then(opened => storage = opened)
      .catch(() => undefined);
  }

  async function cachedStem(url) {
    if (storageFailed) return undefined;
    let timer;
    try {
      const lookup = (async () => (await openCache())?.match(url))();
      const response = await Promise.race([
        lookup,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new DOMException('Cache lookup timed out', 'TimeoutError')), cacheOperationTimeout);
        })
      ]);
      const date = Date.parse(response?.headers.get('date'));
      if (response?.ok && Date.now() - date < cacheLifetime) return response;
    } catch {
      // A blocked or unavailable cache must never block network playback.
      storageFailed = true;
    } finally {
      clearTimeout(timer);
    }
    return undefined;
  }

  function rememberStem(url, blob) {
    recentBytes -= recent.get(url)?.size ?? 0;
    recent.delete(url);
    recent.set(url, blob);
    recentBytes += blob.size;
    while (recentBytes > recentByteLimit) {
      const oldest = recent.keys().next().value;
      recentBytes -= recent.get(oldest).size;
      recent.delete(oldest);
    }
  }

  async function storeStem(url, blob) {
    try {
      if (storage && !storageFailed) {
        const headers = { date: new Date().toUTCString(), 'content-type': blob.type };
        let timer;
        try {
          await Promise.race([
            storage.put(url, new Response(blob, { headers })),
            new Promise((_, reject) => {
              timer = setTimeout(() => reject(new DOMException('Cache write timed out', 'TimeoutError')), cacheWriteTimeout);
            })
          ]);
        } finally {
          clearTimeout(timer);
        }
      }
    } catch {
      storageFailed = true;
    }
  }

  function persistStem(url, blob) {
    const write = storeStem(url, blob);
    pendingWrites.set(url, write);
    void write.finally(() => {
      if (pendingWrites.get(url) === write) pendingWrites.delete(url);
    });
    return write;
  }

  async function downloadStem(url, signal, priority, onProgress) {
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted();
      const controller = new AbortController();
      const cancel = () => controller.abort(signal.reason);
      signal.addEventListener('abort', cancel, { once: true });
      let timer;
      const waitForBytes = (timeout = transferIdleTimeout) => {
        clearTimeout(timer);
        timer = setTimeout(() => controller.abort(
          new DOMException('No audio data received', 'TimeoutError')
        ), timeout);
      };
      let reader;
      try {
        onProgress(0, attempt > 0);
        waitForBytes();
        const requestOptions = {
          signal: controller.signal,
          referrerPolicy: 'no-referrer',
          cache: attempt ? 'reload' : 'default'
        };
        if (!isTouchDevice()) requestOptions.priority = priority;
        const response = await fetch(url, requestOptions);
        if (!response.ok) {
          const error = new Error('HTTP ' + response.status + ' ' + response.statusText);
          error.status = response.status;
          throw error;
        }
        // iOS Safari is more reliable consuming a complete Blob than a streamed
        // ReadableStream for several large audio files in parallel. Blob reads do
        // not expose incremental progress, so use a generous total-read deadline
        // instead of the shorter streaming idle timeout.
        if (isTouchDevice()) {
          waitForBytes(touchDownloadTimeout);
          const blob = await response.blob();
          controller.signal.throwIfAborted();
          onProgress(blob.size, false, blob.size);
          return blob;
        }
        waitForBytes();
        reader = response.body?.getReader();
        if (!reader) {
          const blob = await response.blob();
          onProgress(blob.size, false);
          return blob;
        }

        const chunks = [];
        let received = 0;
        const total = Number(response.headers.get('content-length')) || 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value.byteLength) continue;
          chunks.push(value);
          received += value.byteLength;
          waitForBytes();
          onProgress(received, false, total);
        }
        controller.signal.throwIfAborted();
        return new Blob(chunks, { type: response.headers.get('content-type') ?? '' });
      } catch (error) {
        signal.throwIfAborted();
        const failure = controller.signal.aborted ? controller.signal.reason : error;
        const retryableStatus = [408, 425, 429].includes(failure.status)
          || (failure.status >= 500 && failure.status <= 599);
        const retryable = failure.name === 'TimeoutError' || failure instanceof TypeError || retryableStatus;
        if (!retryable || attempt >= maxDownloadRetries) throw failure;
        await new Promise((resolve, reject) => {
          const retryTimer = setTimeout(resolve, 500 * (2 ** attempt));
          const abortRetry = () => {
            clearTimeout(retryTimer);
            reject(signal.reason);
          };
          signal.addEventListener('abort', abortRetry, { once: true });
          if (signal.aborted) abortRetry();
        });
      } finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        reader?.releaseLock();
      }
    }
  }

  async function readStem(url, signal, onProgress) {
    signal.throwIfAborted();
    const recentBlob = recent.get(url);
    if (recentBlob) {
      rememberStem(url, recentBlob);
      return recentBlob.arrayBuffer();
    }

    // If this URL was just downloaded and its disk write is still in flight,
    // wait only when requesting that same file again (not during initial playback).
    await pendingWrites.get(url);
    signal.throwIfAborted();

    const background = active.get(url);
    if (background) {
      background.onProgress = onProgress;
      onProgress(...background.progress);
      const blob = await background.promise.catch(() => undefined);
      background.onProgress = undefined;
      signal.throwIfAborted();
      if (blob) {
        rememberStem(url, blob);
        return blob.arrayBuffer();
      }
    }

    const fromCache = cachedStem(url).then(response => response?.blob()).catch(() => undefined);
    let cachedBlob;
    if (isTouchDevice()) {
      // On touch devices, wait for the persistent cache lookup before fetching.
      // This avoids downloading a second copy while Cache Storage is opening.
      cachedBlob = await fromCache;
    } else {
      let deadline;
      const timeLimit = new Promise(resolve => {
        deadline = setTimeout(resolve, playbackCacheWait);
      });
      cachedBlob = await Promise.race([fromCache, timeLimit]).finally(() => clearTimeout(deadline));
    }
    signal.throwIfAborted();
    if (cachedBlob) {
      rememberStem(url, cachedBlob);
      remaining[trackForUrl.get(url)]?.delete(url);
      return cachedBlob.arrayBuffer();
    }

    const blob = await downloadStem(url, signal, 'high', onProgress);
    signal.throwIfAborted();
    rememberStem(url, blob);
    remaining[trackForUrl.get(url)]?.delete(url);
    // Persist in the background: decoding and playback should not wait for
    // Safari to finish writing a large Blob to Cache Storage.
    void persistStem(url, blob);
    return blob.arrayBuffer();
  }

  function canPreload() {
    return !isTouchDevice() && !busy && !storageFailed && !document.hidden && navigator.onLine
      && !connection?.saveData && !['slow-2g', '2g', '3g'].includes(connection?.effectiveType);
  }

  function nextPending() {
    for (const url of remaining[selected]) {
      if (!active.has(url)) return {trackIndex: selected, url};
    }
    if (remaining[selected].size) return undefined;
    for (let trackIndex = 0; trackIndex < remaining.length; trackIndex++) {
      if (trackIndex === selected) continue;
      for (const url of remaining[trackIndex]) {
        if (!active.has(url)) return {trackIndex, url};
      }
    }
    return undefined;
  }

  function startPreload(trackIndex, url) {
    const controller = new AbortController();
    const signal = controller.signal;
    const request = {
      controller, trackIndex, url, progress: [0, false], onProgress: undefined
    };
    active.set(url, request);
    request.promise = (async () => {
      if (!await openCache()) {
        storageFailed = true;
        return undefined;
      }
      const cached = await cachedStem(url);
      signal.throwIfAborted();
      if (cached) return cached.blob();

      const blob = await downloadStem(url, signal, 'low', (bytes, retrying) => {
        request.progress = [bytes, retrying];
        request.onProgress?.(bytes, retrying);
      });
      signal.throwIfAborted();
      await storeStem(url, blob);
      return blob;
    })();

    let failed = false;
    request.promise.then(blob => {
      if (blob && !signal.aborted) remaining[trackIndex].delete(url);
    }).catch(() => {
      failed = true;
      // Play can retry a failed background download on demand.
    }).finally(() => {
      if (active.get(url) === request) active.delete(url);
      if (failed) schedule();
      else fillQueue();
    });
  }

  function fillQueue() {
    if (!canPreload()) return;
    while (active.size < concurrency) {
      const next = nextPending();
      if (!next) return;
      startPreload(next.trackIndex, next.url);
    }
  }

  function schedule() {
    if (timer !== undefined || !canPreload() || active.size >= concurrency) return;
    if (!remaining.some(stems => stems.size)) return;
    timer = setTimeout(() => {
      timer = undefined;
      fillQueue();
    }, delay);
  }

  function refresh(priorityChanged = false) {
    if (!canPreload() || priorityChanged) {
      clearTimeout(timer);
      timer = undefined;
      // Keep selected-track downloads alive so Play can join them.
      for (const request of active.values()) {
        if (priorityChanged || !busy || request.trackIndex !== selected) {
          request.controller.abort();
        }
      }
    }
    if (canPreload()) {
      if (active.size) fillQueue();
      else schedule();
    }
  }

  document.addEventListener('visibilitychange', () => refresh());
  window.addEventListener('online', () => refresh());
  window.addEventListener('offline', () => refresh());
  connection?.addEventListener('change', () => refresh());

  return {
    readStem,
    update(trackIndex, loading) {
      const priorityChanged = selected !== trackIndex;
      selected = trackIndex;
      busy = loading;
      refresh(priorityChanged);
    }
  };
}
