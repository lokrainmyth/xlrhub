const cacheName = 'dreamer-stems-v1';
const cacheLifetime = 24 * 60 * 60 * 1000;
const playbackCacheWait = 250;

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
  let cache;
  let selected = 0;
  let busy = false;
  let storageFailed = false;
  let timer;
  let active;

  function openCache() {
    return cache ??= Promise.resolve()
      .then(() => globalThis.caches?.open(cacheName))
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

  async function readStem(url, signal) {
    signal.throwIfAborted();
    const fromCache = cachedStem(url)
      .then(response => response?.arrayBuffer())
      .catch(() => undefined);
    let deadline;
    const timeLimit = new Promise(resolve => {
      deadline = setTimeout(resolve, playbackCacheWait);
    });
    const cachedBytes = await Promise.race([fromCache, timeLimit]).finally(() => clearTimeout(deadline));
    signal.throwIfAborted();
    if (cachedBytes) return cachedBytes;

    // The browser can cache this request normally. Only background requests
    // write to Cache Storage, so Play does not wait on that extra copy.
    const response = await fetch(url, { signal, referrerPolicy: 'no-referrer' });
    if (!response.ok) throw new Error(String(response.status));
    return response.arrayBuffer();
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
    const stems = remaining[selected].size ? remaining[selected] : remaining.find(queue => queue.size);
    const url = stems?.values().next().value;
    if (!url) return;

    const controller = active = new AbortController();
    const signal = controller.signal;
    try {
      const storage = await openCache();
      if (!storage) {
        storageFailed = true;
        return;
      }
      const cached = await cachedStem(url);
      signal.throwIfAborted();
      if (!cached) {
        const response = await fetch(url, { signal, referrerPolicy: 'no-referrer', priority: 'low' });
        if (!response.ok) throw new Error(String(response.status));
        try {
          await storage.put(url, response);
        } catch {
          if (!signal.aborted) storageFailed = true;
        }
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
      active?.abort();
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
