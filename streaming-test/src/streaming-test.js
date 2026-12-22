// Browser-side streaming prototype: native MP3 streaming, shared pause-on-buffer, and drift telemetry.
import { tracks } from './tracks.js';

const track = tracks[0];
const playButton = document.querySelector('#play');
const stopButton = document.querySelector('#stop');
const copyButton = document.querySelector('#copy');
const seek = document.querySelector('#seek');
const timeLabel = document.querySelector('#time');
const status = document.querySelector('#status');
const log = document.querySelector('#log');
const metrics = document.querySelector('#metrics');

let context;
let master;
let stems = [];
let playing = false;
let loading = false;
let position = 0;
let duration = 0;
let raf = 0;
let groupPausedForBuffer = false;
let loadStartedAt = null;
let firstPlayIssuedAt = null;
let startEventSpreadMs = null;
let maxObservedDriftMs = 0;
let bufferEvents = 0;
let latestDriftMs = 0;
let maxDriftAfterCorrectionMs = 0;
let syncTimer = 0;
let lastCorrectionAt = 0;
let correctionEnabled = true;
const correctionGain = 0.035;
const maxRateOffset = 0.015;

function say(message) { status.textContent = message; }
function stamp() { return (performance.now() / 1000).toFixed(3) + 's'; }
function writeLog(message) { log.textContent = '[' + stamp() + '] ' + message + '\n' + log.textContent; }
function formatTime(value) {
  if (!Number.isFinite(value)) return '—';
  return Math.floor(value / 60) + ':' + String(Math.floor(value % 60)).padStart(2, '0');
}
function readyLabel(state) {
  return ['nothing', 'metadata', 'current data', 'future data', 'enough data'][state] || 'unknown';
}
function bufferedAhead(audio) {
  const now = audio.currentTime;
  for (let i = 0; i < audio.buffered.length; i++) {
    const start = audio.buffered.start(i);
    const end = audio.buffered.end(i);
    if (now >= start - 0.15 && now <= end) return Math.max(0, end - now);
  }
  return 0;
}

function makeUrl(stem) {
  const file = typeof stem === 'string' ? stem : stem.file;
  const url = new URL('../../songs/' + track.folder + '/' + encodeURIComponent(file), import.meta.url);
  if (stem && typeof stem === 'object' && stem.revision) url.searchParams.set('v', stem.revision);
  return url.href;
}

function initialize() {
  if (context) return;
  context = new AudioContext();
  master = context.createGain();
  master.gain.value = 0.65;
  master.connect(context.destination);
  stems = Object.entries(track.stems).map(([channel, definition]) => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.crossOrigin = 'anonymous';
    audio.playsInline = true;
    audio.src = makeUrl(definition);
    const source = context.createMediaElementSource(audio);
    const gain = context.createGain();
    gain.gain.value = typeof definition === 'object' && definition.gain != null ? definition.gain : 1;
    source.connect(gain).connect(master);
    const stem = { channel, audio, gain, startedAt: null };
    audio.addEventListener('playing', () => { stem.startedAt = performance.now(); });
    audio.addEventListener('waiting', () => handleWaiting(channel));
    audio.addEventListener('stalled', () => handleWaiting(channel));
    audio.addEventListener('error', () => {
      writeLog(channel + ' media error: ' + (audio.error?.message || audio.error?.code || 'unknown'));
      say('Audio error in ' + channel + '. See diagnostics.');
    });
    return stem;
  });
  writeLog('Created ' + stems.length + ' native audio streams. Metadata loading begins.');
  renderMetrics();
}

function waitUntilReady(timeoutMs = 30000) {
  const pending = stems.filter(({audio}) => audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA);
  if (!pending.length) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error('Timed out waiting for every stem to become playable (30 seconds)')), timeoutMs);
    let remaining = pending.length;
    const cleanups = [];
    function finish(error) {
      clearTimeout(timer);
      cleanups.forEach(cleanup => cleanup());
      error ? reject(error) : resolve();
    }
    for (const {audio, channel} of pending) {
      let settled = false;
      const ready = () => {
        if (settled || audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) return;
        settled = true;
        remaining--;
        writeLog(channel + ' ready; ' + remaining + ' streams still waiting.');
        if (!remaining) finish();
      };
      const failed = () => {
        if (settled) return;
        settled = true;
        finish(new Error('Could not load ' + channel));
      };
      audio.addEventListener('canplay', ready);
      audio.addEventListener('error', failed);
      cleanups.push(() => audio.removeEventListener('canplay', ready));
      cleanups.push(() => audio.removeEventListener('error', failed));
      audio.preload = 'auto';
      audio.load();
    }
  });
}

async function startGroup() {
  if (!context) initialize();
  if (loading) return;
  loading = true;
  loadStartedAt = performance.now();
  playButton.disabled = true;
  try {
    await context.resume();
    stems.forEach(({audio}) => {
      audio.preload = 'auto';
      if (position > 0 && Number.isFinite(audio.duration)) audio.currentTime = Math.min(position, audio.duration);
    });
    say('Loading enough audio for all stems to start…');
    await waitUntilReady();
    writeLog('All stems reached HAVE_FUTURE_DATA after ' + ((performance.now() - loadStartedAt) / 1000).toFixed(2) + 's.');
    stems.forEach(({audio}) => { audio.currentTime = Math.min(position, audio.duration || position); });
    stems.forEach(stem => { stem.startedAt = null; });
    firstPlayIssuedAt = performance.now();
    const results = await Promise.all(stems.map(({audio}) => audio.play()));
    await new Promise(resolve => setTimeout(resolve, 50));
    playing = true;
    groupPausedForBuffer = false;
    playButton.textContent = 'PAUSE';
    const starts = stems.map(stem => stem.startedAt).filter(Number.isFinite);
    startEventSpreadMs = starts.length === results.length && starts.length > 1
      ? Math.max(...starts) - Math.min(...starts) : null;
    const readyToPlay = firstPlayIssuedAt - loadStartedAt;
    const clickToPlay = (performance.now() - loadStartedAt);
    writeLog('All play() promises resolved; ready-to-play wait was ' + (readyToPlay / 1000).toFixed(2) + 's.');
    writeLog('Playing-event spread: ' + (startEventSpreadMs == null ? 'not fully measured' : startEventSpreadMs.toFixed(1) + 'ms across ' + starts.length + ' stems') + '.');
    writeLog('All play() promises settled ' + clickToPlay.toFixed(0) + 'ms after the start request.');
    say('Playing. Live drift is measured below; no automatic correction is applied.');
    maxObservedDriftMs = 0;
    maxDriftAfterCorrectionMs = 0;
    lastCorrectionAt = 0;
    updateLoop();
  } catch (error) {
    say(error.message || 'Could not start audio.');
    writeLog('START FAILED: ' + (error.message || error));
    stems.forEach(({audio}) => audio.pause());
    playing = false;
    playButton.textContent = 'RETRY';
  } finally {
    loading = false;
    playButton.disabled = false;
    renderMetrics();
  }
}

function handleWaiting(channel) {
  if (!playing || groupPausedForBuffer) return;
  groupPausedForBuffer = true;
  bufferEvents++;
  const times = stems.map(({audio}) => audio.currentTime).filter(Number.isFinite);
  position = times.length ? Math.min(...times) : position;
  stems.forEach(({audio}) => audio.pause());
  resetPlaybackRates();
  playing = false;
  cancelAnimationFrame(raf);
  say('Buffering on ' + channel + ' — paused the whole group.');
  writeLog(channel + ' buffered; paused all stems at about ' + position.toFixed(2) + 's.');
  playButton.textContent = 'RESUME';
  renderMetrics();
}

function renderMetrics() {
  const lines = [];
  lines.push('Track: ' + track.title + ' | Native HTML audio streams: ' + stems.length);
  lines.push('Start readiness wait: ' + (loadStartedAt == null ? 'not started' : 'recorded on each start'));
  lines.push('Start-event spread: ' + (startEventSpreadMs == null ? 'not measured yet' : startEventSpreadMs.toFixed(1) + ' ms'));
  lines.push('Current inter-stem drift: ' + latestDriftMs.toFixed(1) + ' ms');
  lines.push('Maximum observed drift: ' + maxObservedDriftMs.toFixed(1) + ' ms');
  lines.push('Sync correction: ' + (correctionEnabled ? 'ON (playback-rate trim ±1.5%)' : 'OFF'));
  lines.push('Maximum drift with correction: ' + maxDriftAfterCorrectionMs.toFixed(1) + ' ms');
  lines.push('Playback-rate trims: ' + stems.map(({channel,audio}) => channel + '=' + audio.playbackRate.toFixed(4)).join(', '));
  lines.push('Group buffering events: ' + bufferEvents);
  lines.push('');
  for (const {channel, audio} of stems) {
    const offset = stems.length ? (audio.currentTime - (stems[0]?.audio.currentTime || 0)) * 1000 : 0;
    lines.push(
      channel.padEnd(12) + ' ' +
      formatTime(audio.currentTime).padEnd(6) +
      ' | Δ ' + (Number.isFinite(offset) ? offset.toFixed(1) : '—').padStart(7) + ' ms' +
      ' | buffer +' + bufferedAhead(audio).toFixed(1) + 's' +
      ' | ' + readyLabel(audio.readyState)
    );
  }
  metrics.textContent = lines.join('\n');
}

function applyDriftCorrection() {
  if (!playing || !correctionEnabled || stems.length < 2) return;
  const now = performance.now();
  if (now - lastCorrectionAt < 250) return;
  lastCorrectionAt = now;
  const referenceTime = stems[0].audio.currentTime;
  for (let i = 1; i < stems.length; i++) {
    const audio = stems[i].audio;
    const error = referenceTime - audio.currentTime;
    const rate = Math.max(1 - maxRateOffset, Math.min(1 + maxRateOffset, 1 + error * correctionGain));
    audio.playbackRate = rate;
  }
}

function resetPlaybackRates() {
  stems.forEach(({audio}) => { audio.playbackRate = 1; });
}

function updateLoop() {
  cancelAnimationFrame(raf);
  const tick = () => {
    if (!playing) return;
    const reference = stems[0]?.audio;
    if (reference) {
      position = reference.currentTime;
      const finiteDurations = stems.map(({audio}) => audio.duration).filter(Number.isFinite);
      duration = finiteDurations.length ? Math.max(...finiteDurations) : 0;
      seek.max = String(duration);
      seek.value = String(position);
      seek.disabled = !duration;
      timeLabel.textContent = formatTime(position) + ' / ' + formatTime(duration);
      const times = stems.map(({audio}) => audio.currentTime).filter(Number.isFinite);
      latestDriftMs = times.length > 1 ? (Math.max(...times) - Math.min(...times)) * 1000 : 0;
      maxObservedDriftMs = Math.max(maxObservedDriftMs, latestDriftMs);
      if (correctionEnabled) maxDriftAfterCorrectionMs = Math.max(maxDriftAfterCorrectionMs, latestDriftMs);
      applyDriftCorrection();
      renderMetrics();
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}

function pauseGroup() {
  if (!stems.length) return;
  const times = stems.map(({audio}) => audio.currentTime).filter(Number.isFinite);
  position = times.length ? Math.min(...times) : position;
  stems.forEach(({audio}) => audio.pause());
  resetPlaybackRates();
  playing = false;
  cancelAnimationFrame(raf);
  playButton.textContent = 'RESUME';
  say('Paused at ' + formatTime(position) + '.');
  renderMetrics();
}

function stopGroup() {
  if (!stems.length) return;
  stems.forEach(({audio}) => { audio.pause(); audio.currentTime = 0; });
  resetPlaybackRates();
  playing = false;
  loading = false;
  position = 0;
  cancelAnimationFrame(raf);
  seek.value = '0';
  playButton.textContent = 'PLAY';
  say('Stopped. Press Play to run another measurement.');
  renderMetrics();
}

function makeReport() {
  const rows = stems.map(({channel, audio}) => ({
    channel,
    currentTime: Number(audio.currentTime.toFixed(3)),
    readyState: readyLabel(audio.readyState),
    bufferedAheadSeconds: Number(bufferedAhead(audio).toFixed(2))
  }));
  return JSON.stringify({
    track: track.title,
    browser: navigator.userAgent,
    connection: navigator.connection ? {
      effectiveType: navigator.connection.effectiveType,
      downlink: navigator.connection.downlink
    } : 'not exposed by browser',
    startEventSpreadMs: startEventSpreadMs == null ? null : Number(startEventSpreadMs.toFixed(1)),
    currentDriftMs: Number(latestDriftMs.toFixed(1)),
    maxObservedDriftMs: Number(maxObservedDriftMs.toFixed(1)),
    correctionEnabled,
    maxDriftAfterCorrectionMs: Number(maxDriftAfterCorrectionMs.toFixed(1)),
    playbackRates: Object.fromEntries(stems.map(({channel,audio}) => [channel, Number(audio.playbackRate.toFixed(4))])),
    bufferEvents,
    stems: rows
  }, null, 2);
}

const correctionToggle = document.querySelector('#correction');
correctionToggle.addEventListener('change', () => {
  correctionEnabled = correctionToggle.checked;
  if (!correctionEnabled) resetPlaybackRates();
  writeLog('Drift correction ' + (correctionEnabled ? 'enabled' : 'disabled') + '.');
  renderMetrics();
});

playButton.addEventListener('click', () => {
  if (playing) pauseGroup();
  else startGroup();
});
stopButton.addEventListener('click', stopGroup);
copyButton.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(makeReport());
    say('Test report copied to clipboard.');
  } catch {
    say('Clipboard unavailable. Select and copy the measurements manually.');
    log.textContent = makeReport() + '\n\n' + log.textContent;
  }
});
seek.addEventListener('change', () => {
  position = Number(seek.value);
  stems.forEach(({audio}) => { audio.currentTime = Math.min(position, audio.duration || position); });
  if (playing) writeLog('Seeked every stem to ' + position.toFixed(2) + 's.');
  else say('Position set to ' + formatTime(position) + '. Press Play.');
});
window.addEventListener('pagehide', () => stems.forEach(({audio}) => audio.pause()));

initialize();
