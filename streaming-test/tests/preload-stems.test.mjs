import assert from 'node:assert/strict';
const cacheEntries = new Map();
const cache = {
  async match(url) {
    return cacheEntries.get(url)?.clone();
  },
  async put(url, response) {
    cacheEntries.set(url, response.clone());
  }
};

Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { onLine: true, connection: null }
});
let coarsePointer = false;
globalThis.matchMedia = () => ({ matches: coarsePointer });
globalThis.document = { hidden: false, baseURI: 'https://example.test/', addEventListener() {} };
globalThis.window = { addEventListener() {} };
globalThis.caches = { async open() { return cache; } };

const { createStemPreloader, stemUrl } = await import('../../src/preload-stems.js');

let inFlight = 0;
let maxInFlight = 0;
let fetchCount = 0;
globalThis.fetch = async () => {
  fetchCount++;
  inFlight++;
  maxInFlight = Math.max(maxInFlight, inFlight);
  await new Promise(resolve => setTimeout(resolve, 40));
  inFlight--;
  return new Response(new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/mpeg' }));
};

const track = {
  folder: 'test-track',
  stems: {
    bass: 'bass.mp3',
    drums: 'drums.mp3',
    guitar: 'guitar.mp3',
    vocal: 'vocal.mp3'
  }
};
const preloader = createStemPreloader([track]);
preloader.update(0, false);

// The selected track should be prefetched in parallel after the short startup delay.
await new Promise(resolve => setTimeout(resolve, 450));
assert.equal(fetchCount, 4, 'all selected-track stems should be prefetched');
assert.ok(maxInFlight > 1, 'selected-track preloads should overlap');
assert.ok(maxInFlight <= 6, 'desktop preload concurrency must stay within its limit');

preloader.update(0, true);
const urls = Object.values(track.stems).map(file => stemUrl(track, file));
const decodedBytes = await Promise.all(urls.map(url =>
  preloader.readStem(url, new AbortController().signal, () => {})
));
assert.ok(decodedBytes.every(buffer => buffer.byteLength === 4), 'cached stems should be readable');
assert.equal(fetchCount, 4, 'playback should reuse the prefetched files without duplicate downloads');

assert.equal(fetchCount, 4, 'desktop prefetch should not redownload cached stems');

coarsePointer = true;
cacheEntries.clear();
fetchCount = 0;
maxInFlight = 0;
const mobilePreloader = createStemPreloader([track]);
mobilePreloader.update(0, false);
await new Promise(resolve => setTimeout(resolve, 800));
assert.equal(fetchCount, 0, 'mobile Safari should not start background prefetches');

mobilePreloader.update(0, true);
const mobileResults = [];
for (const file of Object.values(track.stems)) {
  mobileResults.push(await mobilePreloader.readStem(
    stemUrl(track, file), new AbortController().signal, () => {}
  ));
}
assert.ok(mobileResults.every(buffer => buffer.byteLength === 4), 'mobile Blob downloads should return valid audio data');
assert.equal(fetchCount, 4, 'mobile should fetch each stem directly once');
assert.equal(maxInFlight, 1, 'mobile preparation should remain sequential in the test harness');
assert.equal(cacheEntries.size, 4, 'mobile downloads should be persisted in Cache Storage');

// A fresh page session should reuse the persistent mobile cache without fetching.
const reopenedMobilePreloader = createStemPreloader([track]);
for (const file of Object.values(track.stems)) {
  const bytes = await reopenedMobilePreloader.readStem(
    stemUrl(track, file), new AbortController().signal, () => {}
  );
  assert.equal(bytes.byteLength, 4, 'persisted mobile stems should remain readable');
}
assert.equal(fetchCount, 4, 'a fresh mobile session should reuse Cache Storage without network downloads');

// A transient server-side delivery error should be retried automatically.
const retryTrack = {folder: 'retry-track', stems: {vocal: 'vocal.mp3'}};
const retryPreloader = createStemPreloader([retryTrack]);
let retryFetchCount = 0;
globalThis.fetch = async () => {
  retryFetchCount++;
  if (retryFetchCount === 1) return new Response('Temporary overload', {status: 503});
  return new Response(new Blob([new Uint8Array([5, 6, 7, 8])], {type: 'audio/mpeg'}));
};
const retryBytes = await retryPreloader.readStem(
  stemUrl(retryTrack, 'vocal.mp3'), new AbortController().signal, () => {}
);
assert.equal(retryBytes.byteLength, 4, 'audio should load after a transient server error');
assert.equal(retryFetchCount, 2, 'HTTP 503 should trigger one retry');

// A stalled Cache Storage open must fall back to a direct network download.
globalThis.caches = { async open() { return new Promise(() => {}); } };
let fallbackFetchCount = 0;
globalThis.fetch = async () => {
  fallbackFetchCount++;
  return new Response(new Blob([new Uint8Array([9, 8, 7, 6])], {type: 'audio/mpeg'}));
};
const fallbackTrack = {folder: 'cache-timeout-track', stems: {vocal: 'vocal.mp3'}};
const fallbackPreloader = createStemPreloader([fallbackTrack]);
const fallbackBytes = await fallbackPreloader.readStem(
  stemUrl(fallbackTrack, 'vocal.mp3'), new AbortController().signal, () => {}
);
assert.equal(fallbackBytes.byteLength, 4, 'network download should proceed when Cache Storage hangs');
assert.equal(fallbackFetchCount, 1, 'a stalled cache must not prevent the network request');

// Large Cache Storage writes must not delay the initial audio preparation.
const slowCacheEntries = new Map();
const slowCache = {
  async match(url) { return slowCacheEntries.get(url)?.clone(); },
  async put(url, response) {
    await new Promise(resolve => setTimeout(resolve, 1800));
    slowCacheEntries.set(url, response.clone());
  }
};
globalThis.caches = { async open() { return slowCache; } };
globalThis.fetch = async () => new Response(
  new Blob([new Uint8Array([1, 2, 3, 4])], {type: 'audio/mpeg'})
);
const slowWriteTrack = {folder: 'slow-cache-write-track', stems: {vocal: 'vocal.mp3'}};
const slowWritePreloader = createStemPreloader([slowWriteTrack]);
const slowWriteStarted = Date.now();
const slowWriteBytes = await slowWritePreloader.readStem(
  stemUrl(slowWriteTrack, 'vocal.mp3'), new AbortController().signal, () => {}
);
const slowWriteElapsed = Date.now() - slowWriteStarted;
assert.equal(slowWriteBytes.byteLength, 4, 'audio data should be returned immediately');
assert.ok(slowWriteElapsed < 1200, 'initial audio preparation must not wait for a slow cache write');
await new Promise(resolve => setTimeout(resolve, 1900));
assert.equal(slowCacheEntries.size, 1, 'the file should still be persisted after the background write completes');

process.stdout.write('PASS: persistent cache, retry, cache timeout fallback, and non-blocking cache writes.\\n');
