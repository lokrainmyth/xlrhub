import { tracks } from './tracks.js';
import { createStemPreloader, stemUrl } from './preload-stems.js?v=ios-blob-fallback-v2';

const track = tracks[0];
const testMode = new URL(import.meta.url).searchParams.get('mode') || 'all';
const singleStemMode = testMode === 'single';
const fourStemMode = testMode === 'four';
const requestedConcurrency = Number(new URL(import.meta.url).searchParams.get('concurrency'));
const concurrencyOverride = Number.isInteger(requestedConcurrency) && requestedConcurrency > 0 ? Math.min(requestedConcurrency, 4) : null;
const timingMode = new URL(import.meta.url).searchParams.get('timing') === '1';
const recordedStems = Object.entries(track.stems);
const selectedStems = singleStemMode ? recordedStems.slice(0, 1) : fourStemMode ? recordedStems.slice(0, 4) : recordedStems;
const get = id => document.getElementById(id);
const prepareButton = get('prepare');
const playButton = get('play');
const stopButton = get('stop');
const copyButton = get('copy');
const seek = get('seek');
const timeLabel = get('time');
const status = get('status');
const metrics = get('metrics');

const preloader = createStemPreloader(tracks);
const preloadStartedAt = performance.now();
preloader.update(0, false);

let context;
let master;
let buffers = [];
let sources = [];
let playing;
let position = 0;
let duration = 0;
let preparePromise;
let loadController;
let prepareStartedAt;
let preparedAt;
let preparationTimings = [];
let scheduledStartSpreadMs;
let startLeadMs;
let raf = 0;

function say(message) {
  status.textContent = message;
}

function formatTime(value) {
  if (!Number.isFinite(value)) return '—';
  return Math.floor(value / 60) + ':' + String(Math.floor(value % 60)).padStart(2, '0');
}

function ensureContext() {
  if (context) return;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  context = new AudioContextClass();
  master = context.createGain();
  master.gain.value = 0.65;
  master.connect(context.destination);
}

async function prepare() {
  if (buffers.length) return;
  if (preparePromise) return preparePromise;

  preparePromise = (async () => {
    prepareStartedAt = performance.now();
    prepareButton.disabled = true;
    playButton.disabled = true;
    ensureContext();
    try {
      await context.resume();
    } catch (error) {
      prepareButton.disabled = false;
      playButton.disabled = true;
      throw error;
    }
    preloader.update(0, true);

    const recorded = selectedStems;
    const entries = new Array(recorded.length);
    const mobile = matchMedia('(pointer: coarse)').matches;
    // Decode one large stem at a time on touch devices to limit iOS Safari memory spikes.
    const concurrency = concurrencyOverride ?? (mobile ? 1 : 6);
    preparationTimings = new Array(recorded.length);
    let next = 0;
    let ready = 0;

    say((singleStemMode ? 'ONE-STEM TEST · ' : '') + 'Preparing audio… 0/' + recorded.length + ' stems');

    async function worker() {
      for (;;) {
        loadController.signal.throwIfAborted();
        const index = next++;
        if (index >= recorded.length) return;
        const [channel, definition] = recorded[index];
        try {
          const loadStartedAt = performance.now();
          const data = await preloader.readStem(
            stemUrl(track, definition),
            loadController.signal,
            (bytes, retrying) => {
              const mb = (bytes / (1024 * 1024)).toFixed(2);
              say((singleStemMode ? 'ONE-STEM TEST · ' : '') + 'Downloading ' + channel + '… ' + mb + ' MB' + (retrying ? ' (retry)' : ''));
            }
          );
          loadController.signal.throwIfAborted();
          const loadMs = performance.now() - loadStartedAt;
          const decodeStartedAt = performance.now();
          const buffer = await context.decodeAudioData(data);
          const decodeMs = performance.now() - decodeStartedAt;
          loadController.signal.throwIfAborted();
          preparationTimings[index] = { channel, loadMs: Number(loadMs.toFixed(1)), decodeMs: Number(decodeMs.toFixed(1)) };
          entries[index] = {
            channel,
            buffer,
            gain: typeof definition === 'object' && definition.gain != null ? definition.gain : 1
          };
          ready++;
          say('Preparing audio… ' + ready + '/' + recorded.length + ' stems decoded');
        } catch (error) {
          throw new Error('Could not prepare ' + channel + ': ' + (error.name || 'Error') + ' — ' + (error.message || error));
        }
      }
    }

    loadController = new AbortController();
    try {
      await Promise.all(Array.from({ length: Math.min(concurrency, recorded.length) }, worker));
      loadController.signal.throwIfAborted();
      buffers = entries;
      duration = Math.max(...buffers.map(entry => entry.buffer.duration));
      preparedAt = performance.now();
      position = 0;
      seek.max = String(duration);
      seek.value = '0';
      timeLabel.textContent = formatTime(0) + ' / ' + formatTime(duration);
      seek.disabled = false;
      playButton.disabled = false;
      playButton.textContent = 'PLAY';
      say(singleStemMode ? 'SUCCESS: Bass.mp3 downloaded and decoded.' : fourStemMode ? 'SUCCESS: Four stems downloaded and decoded.' : 'Ready. All ' + buffers.length + ' stems decoded and synchronized for one shared start.');
      preloader.update(0, false);
      renderMetrics();
    } catch (error) {
      buffers = [];
      say(error.message || 'Audio preparation failed.');
      preloader.update(0, false);
      throw error;
    } finally {
      prepareButton.disabled = Boolean(buffers.length);
      loadController = undefined;
    }
  })().finally(() => {
    preparePromise = undefined;
  });

  return preparePromise;
}

function currentPosition() {
  if (!playing) return position;
  return Math.min(duration, playing.position + Math.max(0, context.currentTime - playing.start));
}

function stopSources() {
  for (const source of sources) {
    try { source.stop(); } catch {}
    source.disconnect();
  }
  sources = [];
  playing = undefined;
  playButton.textContent = 'PLAY';
  cancelAnimationFrame(raf);
}

function startSources() {
  if (!buffers.length || !context || context.state !== 'running') return;
  if (position >= duration) position = 0;

  const startAt = context.currentTime + 0.12;
  const starts = [];

  for (const entry of buffers) {
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = entry.buffer;
    gain.gain.value = entry.gain;
    source.connect(gain).connect(master);
    source.start(startAt, Math.min(position, entry.buffer.duration));
    sources.push(source);
    starts.push(startAt);
  }

  playing = { start: startAt, position };
  playButton.textContent = 'PAUSE';
  scheduledStartSpreadMs = starts.length > 1
    ? (Math.max(...starts) - Math.min(...starts)) * 1000
    : 0;
  startLeadMs = 120;
  say('Playing. Every stem was scheduled on the same AudioContext clock.');
  updateLoop();
  renderMetrics();
}

async function playGroup() {
  if (playing) {
    position = currentPosition();
    stopSources();
    timeLabel.textContent = formatTime(position) + ' / ' + formatTime(duration);
    say('Paused at ' + formatTime(position) + '.');
    renderMetrics();
    return;
  }
  if (!buffers.length) {
    say('Press PREPARE AUDIO first.');
    return;
  }
  try {
    await context.resume();
    startSources();
  } catch (error) {
    say(error.message || 'Could not start audio.');
  }
}

function stopGroup() {
  if (playing) position = currentPosition();
  stopSources();
  position = 0;
  seek.value = '0';
  timeLabel.textContent = formatTime(0) + ' / ' + formatTime(duration);
  say(buffers.length ? 'Stopped.' : 'Not prepared yet.');
  renderMetrics();
}

function updateLoop() {
  cancelAnimationFrame(raf);
  const tick = () => {
    if (!playing) return;
    position = currentPosition();
    seek.value = String(position);
    timeLabel.textContent = formatTime(position) + ' / ' + formatTime(duration);
    renderMetrics();
    if (position >= duration) {
      stopSources();
      position = duration;
      timeLabel.textContent = formatTime(position) + ' / ' + formatTime(duration);
      say('Ended.');
      renderMetrics();
      return;
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}

function makeReport() {
  return JSON.stringify({
    track: track.title,
    browser: navigator.userAgent,
    engine: 'Web Audio AudioBufferSourceNode',
    sampleRate: context?.sampleRate ?? null,
    stemCount: buffers.length,
    concurrencyUsed: concurrencyOverride ?? (matchMedia('(pointer: coarse)').matches ? 1 : 6),
    preparationTimings,
    prepareDurationMs: prepareStartedAt != null && preparedAt != null
      ? Number((preparedAt - prepareStartedAt).toFixed(1)) : null,
    scheduledStartSpreadMs,
    startLeadMs,
    currentPositionSeconds: Number(currentPosition().toFixed(3)),
    durationSeconds: Number(duration.toFixed(3)),
    stems: buffers.map(({ channel, buffer, gain }) => ({
      channel,
      durationSeconds: Number(buffer.duration.toFixed(3)),
      channels: buffer.numberOfChannels,
      gain
    }))
  }, null, 2);
}

function renderMetrics() {
  metrics.textContent = [
    'Track: ' + track.title,
    'Engine: Web Audio / AudioBufferSourceNode',
    'Mode: ' + (singleStemMode ? 'ONE STEM ONLY' : fourStemMode ? 'FOUR STEMS' : 'ALL STEMS') + (concurrencyOverride ? ' · concurrency ' + concurrencyOverride : ''),
    'Preparation concurrency: ' + (concurrencyOverride ?? (matchMedia('(pointer: coarse)').matches ? 1 : 6)),
    'Decoded stems: ' + buffers.length + ' / ' + selectedStems.length,
    'Preparation time: ' + (preparedAt == null ? 'not ready' : ((preparedAt - prepareStartedAt) / 1000).toFixed(2) + 's'),
    'Shared-clock start spread: ' + (scheduledStartSpreadMs == null ? 'not played yet' : scheduledStartSpreadMs.toFixed(3) + 'ms'),
    'AudioContext sample rate: ' + (context?.sampleRate ?? 'not initialized'),
    'Position: ' + formatTime(currentPosition()) + ' / ' + formatTime(duration),
    '',
    ...buffers.map(({ channel, buffer }, index) => {
      const timing = preparationTimings[index];
      return channel.padEnd(12) + ' ' + buffer.duration.toFixed(3) + 's | ' + buffer.numberOfChannels + ' channels' + (timingMode && timing ? ' | load ' + (timing.loadMs / 1000).toFixed(2) + 's | decode ' + (timing.decodeMs / 1000).toFixed(2) + 's' : '');
    })
  ].join('\n');
}

prepareButton.addEventListener('click', () => {
  prepare().catch(() => {});
});
playButton.addEventListener('click', playGroup);
stopButton.addEventListener('click', stopGroup);
copyButton.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(makeReport());
    say('Report copied.');
  } catch {
    say('Clipboard unavailable. Copy the report below.');
    metrics.textContent = makeReport();
  }
});
seek.addEventListener('change', () => {
  position = Number(seek.value);
  if (playing) {
    stopSources();
    startSources();
  } else {
    timeLabel.textContent = formatTime(position) + ' / ' + formatTime(duration);
    renderMetrics();
  }
});
window.addEventListener('pagehide', () => {
  loadController?.abort();
  stopSources();
});

say(singleStemMode ? 'One-stem diagnostic ready. Only Bass.mp3 will be requested.' : fourStemMode ? 'Four-stem diagnostic ready. Bass, Drums, FX and Guitar will be requested.' : 'Warming the selected track files in the background. Press PREPARE AUDIO to decode them.');
renderMetrics();
