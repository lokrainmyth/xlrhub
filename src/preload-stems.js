const cacheName = 'dreamer-stems-v1';
const cacheLifetime = 24 * 60 * 60 * 1000;
const playbackCacheWait = 250;
const transferIdleTimeout = 20000;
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
  const delay = matchMedia('(pointer: coarse)').matches ? 1800 : 700;
  const recent = new Map();
  let recentBytes = 0;
  let cache;
  let storage;
  let selected = 0;
  let busy = false;
  let storageFailed = false;
  let timer;
  let active;

  function openCache() {
    return cache ??= Promise.resolve()
      .then(() => globalThis.caches?.open(cacheName))
      .then(opened => storage = opened)
      .catch(() => undefined);
  }

  async function cachedStem(url) {
    try {
      const response = await (await openCache())?.match(url);
      const date = Date.parse(response?.headers.get('date'));
      if (response?.ok && Date.now() - date < cacheLifetime) return response;
    } catch {
      // A blocked or unavailable cache must not block audio playback.
    }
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
        await storage.put(url, new Response(blob, { headers }));
      }
    } catch {
      storageFailed = true;
    }
  }

  async function downloadStem(url, signal, priority, onProgress) {
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted();
      const controller = new AbortController();
      const cancel = () => controller.abort(signal.reason);
      signal.addEventListener('abort', cancel, { once: true });
      let timer;
      const waitForBytes = () => {
        clearTimeout(timer);
        timer = setTimeout(() => controller.abort(
          new DOMException('No audio data received', 'TimeoutError')
        ), transferIdleTimeout);
      };
      let reader;
      try {
        onProgress(0, attempt > 0);
        waitForBytes();
        const response = await fetch(url, {
          signal: controller.signal, referrerPolicy: 'no-referrer', priority,
          cache: attempt ? 'reload' : 'default'
        });
        if (!response.ok) throw new Error(String(response.status));
        waitForBytes();
        reader = response.body?.getReader();
        if (!reader) {
          const blob = await response.blob();
          onProgress(blob.size, false);
          return blob;
        }

        const chunks = [];
        let received = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value.byteLength) continue;
          chunks.push(value);
          received += value.byteLength;
          waitForBytes();
          onProgress(received, false);
        }
        controller.signal.throwIfAborted();
        return new Blob(chunks, { type: response.headers.get('content-type') ?? '' });
      } catch (error) {
        signal.throwIfAborted();
        const failure = controller.signal.aborted ? controller.signal.reason : error;
        if (attempt || (failure.name !== 'TimeoutError' && !(failure instanceof TypeError))) throw failure;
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

    const background = active?.url === url && active.download ? active : undefined;
    if (background) {
      background.onProgress = onProgress;
      onProgress(...background.progress);
      let blob;
      try {
        blob = await background.download.catch(() => undefined);
      } finally {
        background.onProgress = undefined;
      }
      signal.throwIfAborted();
      if (blob) {
        rememberStem(url, blob);
        return blob.arrayBuffer();
      }
    }

    const fromCache = cachedStem(url).then(response => response?.blob()).catch(() => undefined);
    let deadline;
    const timeLimit = new Promise(resolve => {
      deadline = setTimeout(resolve, playbackCacheWait);
    });
    const cachedBlob = await Promise.race([fromCache, timeLimit]).finally(() => clearTimeout(deadline));
    signal.throwIfAborted();
    if (cachedBlob) {
      rememberStem(url, cachedBlob);
      return cachedBlob.arrayBuffer();
    }

    const blob = await downloadStem(url, signal, 'high', onProgress);
    signal.throwIfAborted();
    rememberStem(url, blob);
    remaining[selected].delete(url);
    void storeStem(url, blob);
    return blob.arrayBuffer();
  }

  function canPreload() {
    return !busy && !storageFailed && !document.hidden && navigator.onLine
      && !connection?.saveData && !['slow-2g', '2g', '3g'].includes(connection?.effectiveType);
  }

  function schedule() {
    if (timer !== undefined || active || !canPreload()) return;
    if (!remaining.some(stems => stems.size)) return;
    timer = setTimeout(preloadNext, delay);
  }

  async function preloadNext() {
    timer = undefined;
    if (!canPreload()) return;
    const trackIndex = remaining[selected].size ? selected : remaining.findIndex(queue => queue.size);
    if (trackIndex < 0) return;
    const stems = remaining[trackIndex];
    const url = stems.values().next().value;
    const controller = new AbortController();
    const signal = controller.signal;
    const request = active = { controller, trackIndex, url };
    try {
      if (!await openCache()) {
        storageFailed = true;
        return;
      }
      const cached = await cachedStem(url);
      signal.throwIfAborted();
      if (!cached) {
        request.download = downloadStem(url, signal, 'low', (bytes, retrying) => {
          request.progress = [bytes, retrying];
          request.onProgress?.(bytes, retrying);
        });
        const blob = await request.download;
        signal.throwIfAborted();
        await storeStem(url, blob);
      }
    } catch {
      // Play can retry a failed background download on demand.
    } finally {
      if (!signal.aborted) stems.delete(url);
      active = undefined;
      schedule();
    }
  }

  function refresh(priorityChanged = false) {
    if (!canPreload() || priorityChanged) {
      clearTimeout(timer);
      timer = undefined;
      // Once playback starts, an active download for this song can serve Play.
      if (priorityChanged || !busy || active?.trackIndex !== selected || !active?.download) {
        active?.controller.abort();
      }
    }
    schedule();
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
