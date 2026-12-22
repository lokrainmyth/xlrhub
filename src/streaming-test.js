import { tracks } from './tracks.js';

const track = tracks[0];
const playButton = document.querySelector('#play');
const stopButton = document.querySelector('#stop');
const seek = document.querySelector('#seek');
const timeLabel = document.querySelector('#time');
const status = document.querySelector('#status');
const log = document.querySelector('#log');

let context;
let master;
let stems = [];
let playing = false;
let loading = false;
let position = 0;
let duration = 0;
let raf = 0;
let groupPausedForBuffer = false;
let lastStartSkew = null;

function say(message) { status.textContent = message; }
function stamp() { return (performance.now() / 1000).toFixed(3) + 's'; }
function writeLog(message) { log.textContent = '[' + stamp() + '] ' + message + '\n' + log.textContent; }
function formatTime(value) {
  if (!Number.isFinite(value)) return '—';
  return Math.floor(value / 60) + ':' + String(Math.floor(value % 60)).padStart(2, '0');
}

function makeUrl(stem) {
  const file = typeof stem === 'string' ? stem : stem.file;
  const url = new URL('../songs/' + track.folder + '/' + encodeURIComponent(file), import.meta.url);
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
    audio.addEventListener('playing', () => {
      const stem = stems.find(item => item.audio === audio);
      if (stem) stem.startedAt = performance.now();
    });
    audio.addEventListener('waiting', () => handleWaiting(channel));
    audio.addEventListener('stalled', () => handleWaiting(channel));
    audio.addEventListener('error', () => {
      writeLog(channel + ' media error: ' + (audio.error?.message || audio.error?.code || 'unknown'));
      say('Audio error in ' + channel + '. See diagnostics.');
    });
    return { channel, audio, gain, startedAt: null };
  });
  writeLog('Created ' + stems.length + ' native audio streams. Metadata loading begins.');
}

function allReady() {
  return stems.every(({audio}) => audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA);
}

function waitUntilReady(timeoutMs = 25000) {
  const pending = stems.filter(({audio}) => audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA);
  if (!pending.length) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error('Timed out waiting for all stems to become playable')), timeoutMs);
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
        writeLog(channel + ' ready (' + remaining + ' streams still waiting)');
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
  playButton.disabled = true;
  try {
    await context.resume();
    stems.forEach(({audio}) => {
      audio.preload = 'auto';
      if (position > 0 && Number.isFinite(audio.duration)) audio.currentTime = Math.min(position, audio.duration);
    });
    say('Loading enough audio to start all stems…');
    const startedWaiting = performance.now();
    await waitUntilReady();
    writeLog('All stems can play after ' + ((performance.now() - startedWaiting) / 1000).toFixed(2) + 's of readiness wait.');
    stems.forEach(({audio}) => { audio.currentTime = Math.min(position, audio.duration || position); });
    stems.forEach(stem => { stem.startedAt = null; });
    const issuedAt = performance.now();
    const results = await Promise.all(stems.map(({audio}) => audio.play()));
    playing = true;
    groupPausedForBuffer = false;
    playButton.textContent = 'PAUSE';
    const elapsed = performance.now() - issuedAt;
    const starts = stems.map(stem => stem.startedAt).filter(Number.isFinite);
    const skew = starts.length > 1 ? Math.max(...starts) - Math.min(...starts) : 0;
    writeLog('Issued play() to all ' + results.length + ' stems in one task; promises resolved in ' + elapsed.toFixed(1) + 'ms.');
    writeLog('Observed playing-event start spread: ' + (starts.length === results.length ? skew.toFixed(1) + 'ms across ' + starts.length + ' stems' : 'not all events observed (' + starts.length + '/' + results.length + ')') + '.');
    say('Playing. Watch the diagnostics for buffering and synchronization.');
    lastStartSkew = null;
    updateLoop();
  } catch (error) {
    say(error.message || 'Could not start audio.');
    writeLog('START FAILED: ' + (error.message || error));
    stems.forEach(({audio}) => audio.pause());
  } finally {
    loading = false;
    playButton.disabled = false;
  }
}

function handleWaiting(channel) {
  if (!playing || groupPausedForBuffer) return;
  groupPausedForBuffer = true;
  const times = stems.map(({audio}) => audio.currentTime).filter(Number.isFinite);
  position = times.length ? Math.min(...times) : position;
  stems.forEach(({audio}) => audio.pause());
  playing = false;
  cancelAnimationFrame(raf);
  say('Buffering on ' + channel + ' — paused the whole group to preserve alignment.');
  writeLog(channel + ' buffered; paused all stems at about ' + position.toFixed(2) + 's.');
  playButton.textContent = 'RESUME';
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
      const offsets = stems.map(({audio}) => audio.currentTime - position);
      const maxOffset = Math.max(...offsets.map(Math.abs));
      if (maxOffset > 0.12 && lastStartSkew === null) {
        lastStartSkew = maxOffset;
        writeLog('SYNC WARNING: maximum stem offset reached ' + maxOffset.toFixed(3) + 's.');
      }
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}

function pauseGroup() {
  if (!stems.length) return;
  position = stems[0].audio.currentTime || position;
  stems.forEach(({audio}) => audio.pause());
  playing = false;
  cancelAnimationFrame(raf);
  playButton.textContent = 'RESUME';
  say('Paused at ' + formatTime(position) + '.');
}

playButton.addEventListener('click', () => {
  if (playing) pauseGroup();
  else startGroup();
});
stopButton.addEventListener('click', () => {
  pauseGroup();
  position = 0;
  stems.forEach(({audio}) => { audio.currentTime = 0; });
  seek.value = '0';
  playButton.textContent = 'PLAY';
  say('Stopped.');
});
seek.addEventListener('change', () => {
  position = Number(seek.value);
  stems.forEach(({audio}) => { audio.currentTime = Math.min(position, audio.duration || position); });
  if (playing) writeLog('Seeked every stem to ' + position.toFixed(2) + 's.');
  else say('Position set to ' + formatTime(position) + '. Press Play.');
});
window.addEventListener('pagehide', () => stems.forEach(({audio}) => audio.pause()));

initialize();
