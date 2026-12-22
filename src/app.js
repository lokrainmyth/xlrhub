import { createPopIn } from './pop-in.js?v=concert-transport';
import { albumCredits } from './credits.js';
import { lyrics } from './lyrics.js';
import { channels, tracks } from './tracks.js?v=dreamer-full-album';
import { createStemPreloader, stemUrl } from './preload-stems.js?v=transfer-progress';

import { trackSketches } from './readout-sketches.js?v=readout-idle';
import { createSailboatFrames } from './sailboat.js';

const get = id => document.getElementById(id);
const panel = document.querySelector('main');
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const ambientButton = document.querySelector('[data-mode="ambient"]');
const lampSwitch = get('lampSwitch');
const lamp = document.querySelector('.panel-lamp');
const transport = lamp.closest('.transport');

function positionLampLight() {
  const origin = panel.getBoundingClientRect();
  const fixture = lamp.getBoundingClientRect();
  panel.style.setProperty('--lamp-x', `${fixture.left + fixture.width / 2 - origin.left}px`);
  panel.style.setProperty('--lamp-y', `${fixture.bottom - origin.top}px`);
}

lampSwitch.addEventListener('click', () => {
  const on = lampSwitch.getAttribute('aria-pressed') === 'false';
  lampSwitch.setAttribute('aria-pressed', String(on));
  panel.classList.toggle('lamp-on', on);
  if (on) positionLampLight();
});

const lampLayout = new ResizeObserver(() => {
  if (panel.classList.contains('lamp-on')) positionLampLight();
});
lampLayout.observe(panel);
lampLayout.observe(transport);

const ambientChannels = new Set([
  'bass', 'guitar', 'keyboard', 'piano', 'doubleBass', 'organ', 'violins', 'cellos',
  'flute', 'bayan', 'brass', 'balalaika', 'vibraphone', 'ukulele'
]);
// Match the sustained Ambient signal to the unprocessed stems at the same Master setting.
const ambientMakeupGain = 10 ** (8 / 20);
let mode, outputModes, ambientProcessor, ambientInput, ambientLevel;
const effectInputs = new Map();
let powered = false;
let ambientUnavailable = false;
const wheelOverloadTitle = 'WHOA, BOY. EASY.';
let driveOverloaded = false;
let screenStartTimer;
const canvas = get('art');
const pixels = canvas.getContext('2d');
pixels.imageSmoothingEnabled = false;
const sample = document.createElement('canvas');
const resolution = 100;
const pixelSize = canvas.width / resolution;
sample.width = sample.height = resolution;
const sampleContext = sample.getContext('2d', { willReadFrequently: true });
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const touchScreen = matchMedia('(pointer: coarse)');
let displayedArt;
let selected = 0;
let revision = 0;
let artRevision = 0;
let context, master, buffers, playing, popInCrowd;
let strips = [];
const soloStrips = new Set();
let position = 0;
let duration = 0;
let loadingSession;
let pendingLoad;
const stemPreloader = createStemPreloader(tracks);
const jog = get('jog');
const repeat = get('repeat');
const playbackWheelRate = 2 * Math.PI / 20;
let jogRotation = 0;
let gesture;
let preview;
let nextPreviewAt = 0;

function paintArt(frame) {
  displayedArt = frame;
  sampleContext.putImageData(frame, 0, 0);
  pixels.drawImage(sample, 0, 0, canvas.width, canvas.height);
  pixels.fillStyle = 'rgba(16, 23, 33, 0.19)';
  for (let y = pixelSize - 1; y < canvas.height; y += pixelSize) {
    pixels.fillRect(0, y, canvas.width, 1);
  }
}

function revealArt(target, version, reverse) {
  const previous = displayedArt.data;
  const frame = sampleContext.createImageData(resolution, resolution);
  frame.data.set(target.data);
  const arrival = new Float32Array(resolution ** 2);
  const edge = 0.21;
  for (let i = 0; i < arrival.length; i++) {
    const x = (i % resolution) / (resolution - 1);
    const y = Math.floor(i / resolution) / (resolution - 1);
    const diagonal = (x + 0.72 * y) / 1.72;
    const position = reverse ? 1 - diagonal : diagonal;
    const ripple = 0.037 * Math.sin(2 * Math.PI * (y + x * 0.3));
    const grain = (Math.random() - 0.5) * 0.10;
    arrival[i] = Math.max(0, Math.min(1, position + ripple + grain)) * (1 - edge);
  }

  const start = performance.now();
  function step(now) {
    if (version !== artRevision) return;
    const elapsed = (now - start) / 1250;
    if (elapsed >= 1 || reduceMotion.matches) {
      paintArt(target);
      return;
    }
    const progress = elapsed * elapsed * (3 - 2 * elapsed);
    for (let i = 0; i < arrival.length; i++) {
      const blend = Math.max(0, Math.min(1, (progress - arrival[i]) / edge));
      const eased = blend * blend * (3 - 2 * blend);
      const offset = i * 4;
      for (let channel = offset; channel < offset + 3; channel++) {
        frame.data[channel] = previous[channel] + (target.data[channel] - previous[channel]) * eased;
      }
    }
    paintArt(frame);
    requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function drawArt(track, version, { animate = false } = {}) {
  const concert = mode === 'pop-in';
  const art = new Image();
  art.onload = () => {
    if (version !== artRevision) return;
    const side = Math.min(art.width, art.height);
    const cropLeft = (art.width - side) * (concert ? 0.97 : 0.5);
    sampleContext.clearRect(0, 0, resolution, resolution);
    sampleContext.drawImage(art, cropLeft, (art.height - side) / 2, side, side, 0, 0, resolution, resolution);
    const frame = sampleContext.getImageData(0, 0, resolution, resolution);
    if (animate && displayedArt && !reduceMotion.matches) revealArt(frame, version, !concert);
    else paintArt(frame);
  };
  canvas.setAttribute('aria-label', concert ? 'Pop In concert venue in Paris'
    : track.art ? 'Track illustration rendered on a pixel display' : 'Album cover rendered on a pixel display');
  art.src = concert ? new URL('./paris-pop-in.webp', import.meta.url).href
    : track.art ? `songs/${track.folder}/${track.art}` : 'songs/cover.jpg';
}

function button(label, name, handler) {
  const control = document.createElement('button');
  control.textContent = label;
  control.setAttribute('aria-label', name);
  control.onclick = handler;
  return control;
}

function renderAlbumCredits() {
  const list = get('albumCreditsList');
  for (const { names, roles } of albumCredits) {
    const row = document.createElement('div');
    const person = document.createElement('dt');
    const credit = document.createElement('dd');
    person.textContent = names;
    credit.textContent = roles.map(([role]) => role).join(', ');
    row.append(person, credit);
    list.append(row);
  }
}

const trackTitle = get('trackTitle');
new ResizeObserver(() => {
  const twoLines = trackTitle.getBoundingClientRect().height > parseFloat(getComputedStyle(trackTitle).lineHeight) + 1;
  trackTitle.classList.toggle('title-wraps', twoLines);
}).observe(trackTitle);

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const lyricsButton = get('lyrics');
const lyricsText = get('lyricsText');
const lyricsReadout = { button: lyricsButton, screen: get('lyricsDisplay'), content: lyricsText };
const creatorsReadout = { button: get('creators'), screen: get('creatorsDisplay'), content: get('albumCreditsList') };
let activeReadout;
let readoutRoll;
let lyricsTravel = 0;

const readoutSketch = get('readoutSketch');
const sketchPath = readoutSketch.querySelector('path');
const sailboatDisplay = get('sailboatDisplay');
const sailboatPreview = new URLSearchParams(location.search).get('sail');
const previewSailboat = sailboatPreview === 'whole' || sailboatPreview === 'separate';
const renderSailboat = createSailboatFrames(sailboatDisplay, sailboatPreview === 'whole');
const sketchDelay = 15_000;
const sketchDuration = 30_000;
let sketchPlaybackTime = 0;
let sketchFinished = false;
let sketchAnimation;
let sketchIsSailboat = false;

function clearSketch() {
  sketchAnimation?.cancel();
  sketchAnimation = undefined;
  readoutSketch.classList.remove('is-rocking');
}

function resetSketch() {
  clearSketch();
  sketchPlaybackTime = 0;
  sketchFinished = false;
}

function finishSketch() {
  clearSketch();
  sketchFinished = true;
}

function timePlayedForSketch(current) {
  return sketchPlaybackTime + (playing ? (current - playing.position) * 1000 : 0);
}

function updateTrackSketch(current) {
  if (!powered || sketchFinished) return;
  const elapsed = timePlayedForSketch(current) - sketchDelay;
  if (elapsed < 0) return;
  if (activeReadout || elapsed >= sketchDuration) {
    finishSketch();
    return;
  }
  if (!playing || document.hidden) return;

  if (!sketchAnimation) {
    const {folder} = tracks[selected];
    const drawing = trackSketches[folder];
    sketchIsSailboat = folder === 'track-13' || (previewSailboat && selected === 0);
    if (!sketchIsSailboat && !drawing) return;
    readoutSketch.setAttribute('viewBox', folder === 'track-02' ? '-3 -3 70 70' : '0 0 64 64');
    sketchAnimation = sketchIsSailboat
      ? sailboatDisplay.animate([{ opacity: 1 }, { opacity: 1 }], { duration: sketchDuration })
      : playSketch(drawing, sketchDuration);
    sketchAnimation.pause();
  }
  sketchAnimation.currentTime = elapsed;
  if (sketchIsSailboat) renderSailboat(elapsed, sketchDuration, reducedMotion.matches);
}

// The curved edge moves across the fixed LCD grid in short increments.
function sketchWave(edge, clearing = false) {
  const anchor = clearing ? 100 : 0;
  const front = [0, 4, 12, 16, 10, 4, 0].map((bend, row) =>
    `${Math.max(0, Math.min(100, edge + bend))}% ${row * 100 / 6}%`
  );
  return `polygon(${anchor}% 0%, ${front.join(', ')}, ${anchor}% 100%)`;
}

function playSketch(drawing, duration) {
  sketchPath.setAttribute('d', drawing);

  const sweepIn = 1120;
  const sweepOut = 930;
  const steps = 20;
  const motion = !reducedMotion.matches;
  readoutSketch.classList.toggle('is-rocking', motion);
  const frames = motion ? [
    ...Array.from({ length: steps + 1 }, (_, step) => ({
      opacity: 1,
      offset: sweepIn * step / steps / duration,
      clipPath: sketchWave(-16 + 116 * step / steps),
      easing: 'steps(1, end)'
    })),
    ...Array.from({ length: steps + 1 }, (_, step) => ({
      opacity: 1,
      offset: 1 - sweepOut * (steps - step) / steps / duration,
      clipPath: sketchWave(-16 + 116 * step / steps, true),
      easing: 'steps(1, end)'
    }))
  ] : [{ opacity: 1 }, { opacity: 1 }];
  return readoutSketch.animate(frames, { duration });
}

document.addEventListener('visibilitychange', requestRender);

function updateLyricsRoll() {
  if (activeReadout !== lyricsReadout) return;
  const { screen, content } = lyricsReadout;
  const overflows = content.offsetHeight > screen.clientHeight;
  const distance = screen.clientHeight + content.offsetHeight;
  const manualScroll = overflows && reducedMotion.matches;
  const shouldAnimate = overflows && !manualScroll;
  if (manualScroll) screen.tabIndex = 0;
  else screen.removeAttribute('tabindex');
  if (distance === lyricsTravel && shouldAnimate === Boolean(readoutRoll)) return;

  const elapsed = readoutRoll?.currentTime;
  readoutRoll?.cancel();
  readoutRoll = undefined;
  lyricsTravel = distance;
  if (!shouldAnimate) return;

  screen.scrollTop = 0;
  rollReadout(lyricsReadout, 13);
  if (typeof elapsed === 'number') readoutRoll.currentTime = elapsed;
}

const lyricsSize = new ResizeObserver(updateLyricsRoll);
lyricsSize.observe(lyricsReadout.screen);
lyricsSize.observe(lyricsText);
reducedMotion.addEventListener('change', updateLyricsRoll);

function closeReadout() {
  if (!activeReadout) return;
  updateTrackSketch(currentPosition());
  readoutRoll?.cancel();
  readoutRoll = undefined;
  lyricsTravel = 0;
  activeReadout.screen.hidden = true;
  activeReadout.button.setAttribute('aria-pressed', 'false');
  activeReadout = undefined;
  requestRender();
}

function showReadout(readout) {
  closeReadout();
  const { button, screen } = activeReadout = readout;
  updateTrackSketch(currentPosition());
  screen.hidden = false;
  button.setAttribute('aria-pressed', 'true');
  const scrollManually = reducedMotion.matches;
  screen.toggleAttribute('tabindex', scrollManually);
  screen.scrollTop = 0;
  if (readout === lyricsReadout) {
    updateLyricsRoll();
    return;
  }
  if (scrollManually) {
    screen.tabIndex = 0;
    return;
  }

  rollReadout(readout, 24);
}

function rollReadout({ screen, content }, pixelsPerSecond) {
  const height = screen.clientHeight;
  const distance = height + content.offsetHeight;
  readoutRoll = content.animate([
    { transform: `translateY(${height}px)` },
    { transform: `translateY(-${content.offsetHeight}px)` }
  ], { duration: 1000 * distance / pixelsPerSecond, fill: 'both' });
  readoutRoll.onfinish = closeReadout;
}

function showLyrics() {
  const words = lyrics[tracks[selected].folder];
  if (words === undefined) {
    closeReadout();
    return;
  }
  lyricsText.textContent = words ?? 'Instrumental';
  showReadout(lyricsReadout);
}

lyricsButton.onclick = () => {
  if (activeReadout === lyricsReadout) closeReadout();
  else showLyrics();
};

creatorsReadout.button.onclick = () => {
  if (activeReadout === creatorsReadout) closeReadout();
  else showReadout(creatorsReadout);
};

function createStrip(channel, name, stem) {
  const file = typeof stem === 'string' ? stem : stem?.file;
  const label = stem?.label ?? name;
  const strip = { instrument: stem?.instrument ?? channel, file, gain: stem?.gain ?? 1, revision: stem?.revision };
  const pad = document.createElement('div');
  pad.className = file ? 'pad' : 'pad pad-absent';
  pad.dataset.channel = channel;
  strip.pad = pad;
  strip.toggle = button(label, label, () => {
    strip.muted = !strip.muted;
    applyMix();
  });
  strip.toggle.className = 'pad-instrument';
  strip.solo = button('Solo', `Solo ${label}`, () => {
    if (soloStrips.has(strip)) soloStrips.delete(strip);
    else soloStrips.add(strip);
    applyMix();
  });
  strip.solo.className = 'pad-solo';
  const face = document.createElement('div');
  face.className = 'pad-face';
  face.append(strip.toggle, strip.solo);
  pad.append(face);
  if (!file) {
    pad.title = 'Not in this song';
    strip.toggle.setAttribute('aria-label', `${label} (not in this song)`);
  }
  get('channels').append(pad);
  return strip;
}

function isAudible(strip) {
  return Boolean(strip.file) && (soloStrips.size ? soloStrips.has(strip) : !strip.muted);
}

function applyMix() {
  const now = context?.currentTime ?? 0;
  const masterLevel = Number(get('master').value) / 250;
  master?.gain.setTargetAtTime(masterLevel, now, 0.02);
  ambientLevel?.gain.setTargetAtTime(masterLevel * ambientMakeupGain, now, 0.02);
  const { room = 1, crowd = 0.40, applause = 1.65 } = tracks[selected].concertSound ?? {};
  popInCrowd?.wet.gain.setTargetAtTime(room, now, 0.02);
  popInCrowd?.level.gain.setTargetAtTime(masterLevel * crowd, now, 0.02);
  popInCrowd?.applauseLevel.gain.setTargetAtTime(masterLevel * applause, now, 0.02);
  for (const strip of strips) {
    const audible = isAudible(strip);
    strip.pad.classList.toggle('pad-lit', powered && audible);
    strip.toggle.disabled = strip.solo.disabled = !powered || !strip.file;
    strip.toggle.setAttribute('aria-pressed', Boolean(strip.file && !strip.muted));
    strip.solo.setAttribute('aria-pressed', soloStrips.has(strip));
    strip.nodes?.gain.gain.setTargetAtTime(audible ? strip.gain : 0, now, 0.02);
  }
}

function buildGraph(source, strip) {
  const gain = context.createGain();
  source.connect(gain).connect(master);
  if (ambientChannels.has(strip.instrument)) gain.connect(ambientInput);
  strip.nodes = { source, gain };
}

function updateTrackTitle() {
  const title = get('trackTitle');
  const modeTitle = mode === 'ambient' ? 'AMBIENT MODE' : mode === 'pop-in' ? 'CONCERT MODE' : '';
  title.classList.toggle('mode-track-title', Boolean(modeTitle) && !driveOverloaded);
  title.textContent = driveOverloaded ? wheelOverloadTitle : modeTitle || tracks[selected].title;
}

function updateMode(next) {
  const transitioningAmbient = mode === 'ambient' || next === 'ambient';
  const concertArtChanged = (mode === 'pop-in') !== (next === 'pop-in');
  mode = next;
  if (concertArtChanged && powered && !canvas.hidden) {
    drawArt(tracks[selected], ++artRevision, { animate: true });
  }
  panel.classList.toggle('ambient-active', mode === 'ambient');
  updateTrackTitle();
  ambientButton.disabled = ambientUnavailable || tracks[selected].ambientRoot == null;
  ambientButton.title = ambientUnavailable ? 'Ambient unavailable in this browser'
    : ambientButton.disabled ? 'Ambient unavailable for this track' : '';
  modeButtons.forEach(control => control.setAttribute('aria-pressed', control.dataset.mode === mode));
  if (!outputModes) return;
  const activeRoute = mode === 'ambient' && (!ambientProcessor || tracks[selected].ambientRoot == null) ? 'clean' : (mode ?? 'clean');
  ambientProcessor?.port.postMessage({type: 'active', value: activeRoute === 'ambient'});
  const fade = transitioningAmbient ? 0.26 : 0.025;
  for (const [name, route] of Object.entries(outputModes)) {
    const active = name === activeRoute;
    route.gain.setTargetAtTime(active ? 1 : 0, context.currentTime, fade);
    const effect = effectInputs.get(name);
    if (!effect) continue;
    if (active) {
      clearTimeout(effect.timer);
      effect.timer = undefined;
      if (!effect.connected) master.connect(effect.input);
      effect.connected = true;
    } else if (effect.connected && effect.timer === undefined) {
      effect.timer = setTimeout(() => {
        master.disconnect(effect.input);
        effect.connected = false;
        effect.timer = undefined;
      }, fade * 6000);
    }
  }
  if (concertArtChanged) {
    if (activeRoute === 'pop-in' && playing) startConcert(context.currentTime, currentPosition());
    else if (activeRoute !== 'pop-in') popInCrowd.stop();
  }
}

function resumeAudio() {
  // Declare music playback before opening the output, including on iOS in Silent Mode.
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  } catch {
    // Audio Session is optional. Other browsers use their default output.
  }
  if (!context) openAudioContext();
  if (context.state === 'running') return Promise.resolve();

  return new Promise((resolve, reject) => {
    const unavailable = () => new Error('Audio paused by device. Tap Play to retry.');
    const timer = setTimeout(() => reject(unavailable()), 1800);
    context.resume().then(
      () => {
        clearTimeout(timer);
        if (context.state === 'running') resolve();
        else reject(unavailable());
      },
      () => {
        clearTimeout(timer);
        reject(unavailable());
      }
    );
  });
}

function openAudioContext() {
  context = new AudioContext();
  context.addEventListener('statechange', () => {
    if (context.state === 'running' || !playing) return;
    position = currentPosition();
    stopSources();
    status('Audio interrupted. Tap Play.');
  });
}

function initializeAudioGraph() {
  master = context.createGain();
  ambientInput = context.createGain();
  ambientLevel = context.createGain();
  outputModes = Object.fromEntries(['clean', 'ambient', 'mountain', 'castle', 'pop-in'].map(name => {
    const route = context.createGain();
    route.gain.value = 0;
    route.connect(context.destination);
    return [name, route];
  }));
  master.connect(outputModes.clean);
  popInCrowd = createPopIn(context, outputModes['pop-in']);
  effectInputs.set('pop-in', {input: popInCrowd.input});
  initializeAmbient();

  // Wide, progressively softer reflections off the mountainside.
  const mountain = outputModes.mountain;
  const mountainInput = context.createGain();
  effectInputs.set('mountain', {input: mountainInput});
  const mountainDirect = context.createGain();
  mountainDirect.gain.value = 0.74;
  mountainInput.connect(mountainDirect).connect(mountain);
  addReflection(mountainInput, mountain, 0.28, 0.26, -0.65);
  addReflection(mountainInput, mountain, 0.47, 0.19, 0.65);
  addReflection(mountainInput, mountain, 0.71, 0.12, -0.35);
  addReflection(mountainInput, mountain, 0.96, 0.08, 0.35);

  // A dark enclosed stone hall, with close reflections and a softer tail.
  const castle = outputModes.castle;
  const stone = context.createBiquadFilter();
  stone.type = 'highshelf';
  stone.frequency.value = 1600;
  stone.gain.value = -8;
  const hallDirect = context.createGain();
  hallDirect.gain.value = 0.68;
  effectInputs.set('castle', {input: stone});
  stone.connect(hallDirect).connect(castle);
  addReflection(stone, castle, 0.054, 0.15, -0.35);
  addReflection(stone, castle, 0.086, 0.13, 0.38);
  addReflection(stone, castle, 0.127, 0.1, -0.24);
  addReflection(stone, castle, 0.181, 0.09, 0.27);
  addReflection(stone, castle, 0.263, 0.07, -0.18);
  addReflection(stone, castle, 0.361, 0.04, 0.18);
  updateMode(mode);
}

async function initializeAmbient() {
  const url = new URL('./ambient-processor.js?v=ambient-compat', import.meta.url).href;

  function connectAmbient(node) {
    ambientInput.connect(node).connect(ambientLevel);
    ambientProcessor = node;
    updateAmbientHarmony();
    node.port.postMessage({type: 'transport', playing: Boolean(playing)});
    applyMix();
    updateMode(mode);
  }

  async function useCompatibleProcessor(error) {
    console.warn('Ambient AudioWorklet failed. Trying compatible audio processing.', error);
    try {
      const {AmbientProcessor} = await import(url);
      const processor = new AmbientProcessor(context.sampleRate);
      const node = context.createScriptProcessor(2048, 2, 2);
      node.port = {postMessage: data => processor.handleMessage(data)};
      node.onaudioprocess = ({inputBuffer, outputBuffer}) => {
        processor.process(
          [inputBuffer.getChannelData(0), inputBuffer.getChannelData(1)],
          [outputBuffer.getChannelData(0), outputBuffer.getChannelData(1)]
        );
      };
      connectAmbient(node);
    } catch (fallbackError) {
      console.warn('Ambient audio processing failed.', fallbackError);
      ambientUnavailable = true;
      updateMode(mode === 'ambient' ? undefined : mode);
    }
  }

  ambientLevel.connect(outputModes.ambient);
  try {
    await context.audioWorklet.addModule(url);
    const node = new AudioWorkletNode(context, 'xlr-ambient', {
      channelCount: 2,
      channelCountMode: 'explicit',
      outputChannelCount: [2]
    });
    node.addEventListener('processorerror', event => {
      ambientInput.disconnect(node);
      node.disconnect();
      ambientProcessor = undefined;
      updateMode(mode);
      void useCompatibleProcessor(event);
    }, { once: true });
    connectAmbient(node);
  } catch (error) {
    await useCompatibleProcessor(error);
  }
}

function updateAmbientHarmony() {
  const {ambientRoot, ambientThird = 3, ambientLayers} = tracks[selected];
  const frequency = offset => 440 * 2 ** ((ambientRoot + offset - 69) / 12);
  const {duration = 0, entries = [], chords = []} = ambientLayers ?? {};
  ambientProcessor?.port.postMessage({
    type: 'harmony',
    root: ambientRoot == null ? 0 : frequency(0),
    third: ambientThird,
    duration,
    chords: chords.map(({offset, third, windows}) => ({root: frequency(offset), third, windows})),
    layers: entries.map(({offset, ...layer}) => ({...layer, frequency: frequency(offset)}))
  });
}

function addReflection(input, output, seconds, level, pan) {
  const delay = context.createDelay();
  delay.delayTime.value = seconds;
  const gain = context.createGain();
  gain.gain.value = level;
  input.connect(delay).connect(gain);
  if (typeof context.createStereoPanner === 'function') {
    const panner = context.createStereoPanner();
    panner.pan.value = pan;
    gain.connect(panner).connect(output);
  } else {
    gain.connect(output);
  }
}

function playSwitchSound(fault = false) {
  const length = Math.round(context.sampleRate * (fault ? 0.12 : 0.085));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const samples = buffer.getChannelData(0);
  let filteredNoise = 0;
  for (let i = 0; i < length; i++) {
    const time = i / context.sampleRate;
    filteredNoise += 0.32 * (Math.random() * 2 - 1 - filteredNoise);
    const contact = filteredNoise * Math.exp(-time / 0.005);
    const housing = Math.sin(2 * Math.PI * 235 * time) * Math.exp(-time / 0.013);
    const attack = Math.min(1, time / 0.001);
    const snapTime = time - 0.018;
    const snap = fault && snapTime >= 0
      ? (Math.random() * 2 - 1) * Math.exp(-snapTime / 0.004) * 0.32
      : 0;
    samples[i] = attack * (0.24 * contact + 0.12 * housing) + snap;
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.onended = () => {
    source.disconnect();
    if (!powered && context.state === 'running') context.suspend().catch(() => {});
  };
  source.start();
}

function stopSources({preserveAmbient = false, preservePopIn = false} = {}) {
  stopPreview();
  if (!preserveAmbient) {
    ambientProcessor?.port.postMessage({type: 'transport', playing: false, reset: true});
  }
  if (playing) {
    const current = currentPosition();
    sketchPlaybackTime = timePlayedForSketch(current);
    jogRotation = playbackWheelAngle(current) % (2 * Math.PI);
    drawJogWheel(jogRotation);
  }
  playing = undefined;
  if (!preservePopIn) popInCrowd?.stop();
  updateTransport();
  for (const strip of strips) {
    const nodes = strip.nodes;
    if (!nodes) continue;
    try { nodes.source.stop(); } catch (error) {
      if (error.name !== 'InvalidStateError') throw error;
    }
    nodes.source.disconnect();
    nodes.gain.disconnect();
    strip.nodes = undefined;
  }
}

function startConcert(start, offset) {
  const track = tracks[selected];
  popInCrowd.start(track.concertVocalStart, track.concertApplause, start, offset);
}

function finishPlaybackIfReady() {
  if (!playing || loadingSession || currentPosition() < duration) return;
  position = duration;
  stopSources();
  finishSketch();
  status('Ended');
}

function attachStem(entry, late = false) {
  if (!entry?.buffer || buffers.some(item => item.strip === entry.strip)) return;
  buffers.push(entry);
  duration = Math.max(duration, entry.buffer.duration);
  if (!late || !playing || position >= entry.buffer.duration) return;
  const source = context.createBufferSource();
  source.buffer = entry.buffer;
  buildGraph(source, entry.strip);
  applyMix();
  const offset = currentPosition();
  if (offset < entry.buffer.duration) source.start(context.currentTime + 0.025, offset);
  source.onended = finishPlaybackIfReady;
}

function startSources(leadTime = 0.06) {
  if (!buffers?.length) return;
  buffers.forEach(({ strip, buffer }) => {
    if (position >= buffer.duration) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    buildGraph(source, strip);
    source.onended = finishPlaybackIfReady;
  });
  applyMix();
  const start = context.currentTime + leadTime;
  const playback = { start, position };
  playing = playback;
  if (mode === 'pop-in') startConcert(start, position);
  for (const strip of strips) strip.nodes?.source.start(start, position);
  ambientProcessor?.port.postMessage({type: 'transport', playing: true});
  updateTransport();
}

function status(message) {
  get('status').textContent = driveOverloaded ? 'Press Power to restart' : message;
  get('status').classList.toggle('is-playing', message === 'Playing' && !driveOverloaded);
  requestRender();
}

async function play() {
  if (playing) {
    position = currentPosition();
    stopSources();
    status('Paused');
    return;
  }
  if (pendingLoad) {
    revision++;
    pendingLoad.controller.abort();
    pendingLoad = undefined;
    loadingSession = undefined;
    updateTransport();
    status('Paused');
    return;
  }
  const version = revision;
  const request = pendingLoad = {controller: new AbortController(), play: true};
  updateTransport();
  status('Preparing audio…');
  try {
    if (!await prepareTrackAudio(request.controller.signal, version)) return;
    if (position >= duration) {
      position = 0;
      resetSketch();
    }
    startSources();
    status('Playing');
  } catch (error) {
    if (version === revision) {
      stopSources();
      status(error.message || 'Audio playback failed');
    }
  } finally {
    if (version === revision) {
      pendingLoad = undefined;
      updateTransport();
    }
  }
}

async function prepareTrackAudio(signal, version) {
  const track = tracks[selected];
  await resumeAudio();
  if (version !== revision) return false;
  if (!master) initializeAudioGraph();
  if (buffers?.length) return true;

  buffers = [];
  duration = 0;
  let resolveFirst;
  let rejectFirst;
  const firstReady = new Promise((resolve, reject) => {
    resolveFirst = resolve;
    rejectFirst = reject;
  });
  const session = {version, done: false};
  loadingSession = session;
  session.promise = loadStems(track, signal, (entry, first) => {
    if (version !== revision) return;
    attachStem(entry, !first);
    if (first) resolveFirst(true);
    if (playing && currentPosition() >= duration) finishPlaybackIfReady();
  }).then(() => {
    session.done = true;
    if (loadingSession === session) loadingSession = undefined;
    finishPlaybackIfReady();
  }).catch(error => {
    session.done = true;
    if (loadingSession === session) loadingSession = undefined;
    if (!buffers.length) rejectFirst(error);
    else status('Some audio unavailable');
    finishPlaybackIfReady();
  });
  signal.addEventListener('abort', () => {
    if (loadingSession === session) loadingSession = undefined;
  }, {once:true});
  await firstReady;
  if (version !== revision || context.state !== 'running') return false;
  return true;
}

function currentPosition() {
  return playing ? Math.min(duration, playing.position + Math.max(0, context.currentTime - playing.start)) : position;
}

function stopPreview() {
  if (!preview) return;
  preview.stop();
  preview = undefined;
}

function previewMix(from, speed, ambient = false) {
  if (context.state !== 'running' || context.currentTime < nextPreviewAt) return;
  const sampleRate = context.sampleRate;
  const length = Math.round(sampleRate * (ambient ? 0.12 : 0.080));
  const audio = context.createBuffer(2, length, sampleRate);
  for (const { strip, buffer } of buffers) {
    if (!isAudible(strip) || (ambient && !ambientChannels.has(strip.instrument))) continue;
    for (let channel = 0; channel < 2; channel++) {
      const input = buffer.getChannelData(Math.min(channel, buffer.numberOfChannels - 1));
      const output = audio.getChannelData(channel);
      for (let i = 0; i < length; i++) {
        const index = Math.round((from + i / sampleRate * speed) * buffer.sampleRate);
        if (index < 0 || index >= input.length) continue;
        const fade = Math.min(1, i / (sampleRate * 0.012), (length - 1 - i) / (sampleRate * 0.016));
        output[i] += input[index] * fade;
      }
    }
  }
  const source = context.createBufferSource();
  source.buffer = audio;
  source.connect(ambient ? ambientInput : master);
  source.onended = () => {
    source.disconnect();
    if (preview === source) preview = undefined;
  };
  preview = source;
  source.start();
  nextPreviewAt = context.currentTime + audio.duration;
}

function isAmbientActive() {
  return mode === 'ambient' && Boolean(ambientProcessor) && tracks[selected].ambientRoot != null;
}

function animateAmbientJog(turn, speed = 4) {
  const motion = Math.sign(turn) * (0.48 + 0.52 * Math.tanh(speed / 5));
  ambientProcessor.port.postMessage({type: 'jog', motion});
}

function playbackWheelAngle(current) {
  return jogRotation + (current - playing.position) * playbackWheelRate;
}

function drawJogWheel(angle) {
  jog.style.setProperty('--jog-angle', `${angle}rad`);
}

function pointerAngle(event, bounds) {
  return Math.atan2(event.clientY - bounds.y, event.clientX - bounds.x);
}

function finishJog(resume) {
  if (!gesture) return;
  const { id, wasPlaying, previousStatus } = gesture;
  gesture = undefined;
  if (jog.hasPointerCapture(id)) jog.releasePointerCapture(id);
  stopPreview();
  if (resume && wasPlaying && position < duration) {
    startSources();
    status('Playing');
  } else if (resume) {
    ambientProcessor?.port.postMessage({type: 'transport', playing: false});
    if (wasPlaying) finishSketch();
    if (!pendingLoad) status(wasPlaying ? 'Ended' : previousStatus);
  }
  updateTransport();
}

async function prepareJogAudio(drag) {
  const version = revision;
  const request = pendingLoad = {controller: new AbortController(), play: false};
  updateTransport();
  status('Preparing audio…');
  try {
    if (!await prepareTrackAudio(request.controller.signal, version)) return;
    position = Math.min(position, duration);
    if (gesture === drag && drag.lastTurn) {
      const {previous, turn, angularSpeed} = drag.lastTurn;
      previewJog(Math.min(previous, duration), turn, angularSpeed);
      status('Seeking…');
    } else {
      status(drag.previousStatus);
    }
  } catch (error) {
    if (version === revision) {
      position = Math.min(position, duration);
      finishJog(false);
      status(error.message || 'Audio unavailable');
    }
  } finally {
    if (version === revision) {
      pendingLoad = undefined;
      updateTransport();
    }
  }
}

jog.onpointerdown = event => {
  if (!powered || pendingLoad || gesture || event.button !== 0) return;
  const rect = jog.getBoundingClientRect();
  const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  position = currentPosition();
  const wasPlaying = Boolean(playing);
  stopSources({preserveAmbient: isAmbientActive()});
  gesture = { id: event.pointerId, center, angle: pointerAngle(event, center),
    lastMove: event.timeStamp, speed: 1.05, fastTurn: 0, wasPlaying,
    previousStatus: get('status').textContent };
  jog.setPointerCapture(event.pointerId);
  jog.focus({ preventScroll: true });
  nextPreviewAt = 0;
  updateTransport();
  if (!buffers || context.state !== 'running') void prepareJogAudio(gesture);
};

jog.onpointermove = event => {
  if (gesture?.id !== event.pointerId) return;
  const angle = pointerAngle(event, gesture.center);
  const difference = angle - gesture.angle;
  const turn = Math.atan2(Math.sin(difference), Math.cos(difference));
  if (Math.abs(turn) < 0.01) return;
  const step = turn * 0.8;
  const elapsed = Math.max(0.012, (event.timeStamp - gesture.lastMove) / 1000);
  const angularSpeed = Math.abs(turn) / elapsed;
  // Require sustained movement in one direction so a flick or jitter cannot trip the drive.
  if (angularSpeed < 12 || Math.sign(turn) !== Math.sign(gesture.fastTurn)) {
    gesture.fastTurn = 0;
  }
  if (angularSpeed >= 12) gesture.fastTurn += turn;
  if (Math.abs(gesture.fastTurn) >= 1.5 * Math.PI) {
    powerOff(true);
    return;
  }
  const targetSpeed = 1.05 + 0.5 * (1 - Math.exp(-angularSpeed / 5));
  const response = 1 - Math.exp(-elapsed / 0.05);
  gesture.speed += (targetSpeed - gesture.speed) * response;
  const previous = position;
  position = Math.max(0, Math.min(buffers ? duration : Infinity, position + step));
  gesture.angle = angle;
  gesture.lastMove = event.timeStamp;
  const scrubAmbient = isAmbientActive();
  if (position === previous && !scrubAmbient) return;
  jogRotation = (jogRotation + turn) % (2 * Math.PI);
  drawJogWheel(jogRotation);
  if (!buffers || pendingLoad) {
    gesture.lastTurn = {previous, turn, angularSpeed};
    return;
  }
  previewJog(previous, turn, angularSpeed);
  status('Seeking…');
};

function previewJog(previous, turn, angularSpeed) {
  if (isAmbientActive()) {
    animateAmbientJog(turn, angularSpeed);
    previewMix(Math.min(position, Math.max(0, duration - 0.12)), 1, true);
  } else {
    previewMix(previous, Math.sign(turn) * gesture.speed);
  }
}

jog.onpointerup = jog.onpointercancel = jog.onlostpointercapture = event => {
  if (gesture?.id === event.pointerId) finishJog(true);
};

jog.onkeydown = event => {
  if (!powered || !buffers || pendingLoad || gesture) return;
  const steps = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };
  if (!(event.key in steps) && !['Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const target = event.key === 'Home' ? 0 : event.key === 'End' ? duration :
    Math.max(0, Math.min(duration, currentPosition() + steps[event.key]));
  const delta = target - currentPosition();
  get('seek').value = target;
  seekPlayback(target, { jogDirection: Math.sign(delta) });
};

function format(seconds) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function updateTransport() {
  stemPreloader.update(selected, Boolean(pendingLoad));
  get('play').disabled = !powered || Boolean(gesture || pendingLoad && !pendingLoad.play);
  repeat.disabled = !powered;
  jog.setAttribute('aria-disabled', String(!powered || Boolean(pendingLoad)));
  get('play').textContent = playing || pendingLoad?.play ? 'PAUSE' : 'PLAY';
  panel.classList.toggle('transport-playing', Boolean(playing));
  requestRender();
}

const seekControl = get('seek');
const seekAssembly = seekControl.parentElement;
let seekDrag;
let pendantAngle = 0;
let pendantVelocity = 0;
let lastPendantFrame;
let drawnSeekFraction;
let drawnPendantAngle;
let renderFrame;
let lastRender;
let renderedClock;
let renderedDuration;
let renderedTime;

function requestRender() {
  renderFrame ??= requestAnimationFrame(render);
}

seekControl.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || seekControl.disabled) return;
  seekDrag = { id: event.pointerId, x: event.clientX, time: event.timeStamp, speed: 0, edge: 0 };
  if (context?.state === 'suspended') context.resume().catch(() => {});
});
window.addEventListener('pointermove', event => {
  if (event.pointerId !== seekDrag?.id) return;
  const delta = event.clientX - seekDrag.x;
  seekDrag.speed = delta / Math.max(4, event.timeStamp - seekDrag.time);
  seekDrag.x = event.clientX;
  seekDrag.time = event.timeStamp;
  pendantVelocity = Math.max(-210, Math.min(210, -seekDrag.speed * 130));
  requestRender();
}, { capture: true, passive: true });
for (const type of ['pointerup', 'pointercancel']) {
  window.addEventListener(type, event => {
    if (event.pointerId === seekDrag?.id) seekDrag = undefined;
  });
}
window.addEventListener('blur', () => { seekDrag = undefined; });

function playSeekKnock() {
  if (context?.state !== 'running') return;
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * 0.06), context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const time = i / context.sampleRate;
    samples[i] = Math.min(1, time / 0.001) * (
      0.08 * (Math.random() * 2 - 1) * Math.exp(-time / 0.004) +
      0.10 * Math.sin(2 * Math.PI * 175 * time) * Math.exp(-time / 0.01)
    );
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
}

function renderSeekPendant(now) {
  const dt = Math.min(0.04, (now - (lastPendantFrame ?? now)) / 1000);
  lastPendantFrame = now;
  pendantVelocity += (-190 * pendantAngle - 13 * pendantVelocity) * dt;
  pendantAngle += pendantVelocity * dt;
  const fraction = duration ? Number(seekControl.value) / duration : 0;
  const angle = pendantAngle.toFixed(1);
  if (fraction !== drawnSeekFraction) {
    seekAssembly.style.setProperty('--seek-fraction', fraction);
    drawnSeekFraction = fraction;
  }
  if (angle !== drawnPendantAngle) {
    seekAssembly.style.setProperty('--pendant-angle', angle + 'deg');
    drawnPendantAngle = angle;
  }
}

function render(now) {
  renderFrame = undefined;
  if (playing && touchScreen.matches && lastRender !== undefined && now - lastRender < 31) {
    requestRender();
    return;
  }
  lastRender = now;
  const current = currentPosition();
  updateTrackSketch(current);
  const second = Math.floor(current);
  if (second !== renderedTime || duration !== renderedDuration) {
    const time = format(current);
    get('time').textContent = `${time} / ${duration ? format(duration) : '—'}`;
    jog.setAttribute('aria-valuenow', second);
    jog.setAttribute('aria-valuetext', time);
    renderedTime = second;
  }
  if (duration !== renderedDuration) {
    seekControl.max = duration;
    jog.setAttribute('aria-valuemax', Math.floor(duration));
    renderedDuration = duration;
    renderedClock = undefined;
  }
  if (current !== renderedClock) {
    seekControl.value = current;
    renderedClock = current;
  }
  const seekDisabled = !powered || !duration || Boolean(gesture);
  if (seekControl.disabled !== seekDisabled) seekControl.disabled = seekDisabled;
  renderSeekPendant(now);
  if (playing) drawJogWheel(playbackWheelAngle(current));
  if (playing || Math.abs(pendantAngle) >= 0.05 || Math.abs(pendantVelocity) >= 0.05) {
    requestRender();
  } else {
    lastPendantFrame = undefined;
  }
}

function selectTrack(index, { initial = false } = {}) {
  finishJog(false);
  revision++;
  stopSources();
  selected = index;
  resetSketch();
  updateAmbientHarmony();
  updateMode(mode === 'ambient' && tracks[index].ambientRoot == null ? undefined : mode);
  pendingLoad?.controller.abort();
  pendingLoad = undefined;
  loadingSession = undefined;
  updateTransport();
  buffers = undefined;
  position = duration = 0;
  updateTransport();
  const track = tracks[index];
  lyricsButton.disabled = !(track.folder in lyrics);
  if (activeReadout === lyricsReadout) showLyrics();
  get('trackNumber').textContent = `${String(index + 1).padStart(2, '0')} / ${String(tracks.length).padStart(2, '0')}`;
  get('prev').disabled = index === 0;
  get('next').disabled = index === tracks.length - 1;
  soloStrips.clear();
  get('channels').replaceChildren();
  strips = channels.map(([key, name]) => createStrip(key, name, track.stems[key]));
  const recordedStrips = strips.filter(strip => strip.file);
  recordedStrips.forEach((strip, index) => {
    strip.pad.style.setProperty('--ambient-phase', `${-1.45 * index}s`);
  });
  get('channelCount').textContent = `${recordedStrips.length} / ${strips.length} IN THIS TRACK`;
  if (!initial) status('Ready');
  if (powered && !canvas.hidden && mode !== 'pop-in') drawArt(track, ++artRevision);
  applyMix();
}

get('prev').onclick = () => selectTrack(selected - 1);
get('next').onclick = () => selectTrack(selected + 1);
get('play').onclick = play;
repeat.onclick = () => {
  repeat.setAttribute('aria-pressed', String(repeat.getAttribute('aria-pressed') === 'false'));
};
get('stop').onclick = () => {
  finishJog(false);
  if (pendingLoad) revision++;
  pendingLoad?.controller.abort();
  pendingLoad = undefined;
  stopSources();
  position = 0;
  resetSketch();
  status('Stopped');
};
function seekPlayback(target, {trusted = false, jogDirection = 0} = {}) {
  const wasPlaying = Boolean(playing);
  const scrubAmbient = jogDirection !== 0 && isAmbientActive();
  stopSources({preserveAmbient: scrubAmbient});
  position = target;
  if (scrubAmbient) {
    animateAmbientJog(jogDirection);
    if (!wasPlaying) previewMix(Math.min(position, Math.max(0, duration - 0.12)), 1, true);
  }
  if (trusted && seekDrag) {
    const edge = position <= 0 ? -1 : position >= duration - 0.1 ? 1 : 0;
    if (edge && edge !== seekDrag.edge && seekDrag.speed * edge >= 0.55) playSeekKnock();
    seekDrag.edge = edge;
  }
  if (wasPlaying && position < duration) startSources();
  else if (wasPlaying) {
    ambientProcessor?.port.postMessage({type: 'transport', playing: false});
    finishSketch();
    status('Ended');
  }
  requestRender();
}
get('seek').oninput = event => seekPlayback(Number(event.target.value), {trusted: event.isTrusted});
get('master').oninput = applyMix;
get('reset').onclick = () => {
  get('master').value = 80;
  updateMode(undefined);
  soloStrips.clear();
  for (const strip of strips) strip.muted = false;
  applyMix();
};

function powerOff(overloaded = false) {
  clearTimeout(screenStartTimer);
  screenStartTimer = undefined;
  finishJog(false);
  powered = false;
  if (context?.state === 'running') playSwitchSound(overloaded);
  driveOverloaded = overloaded;
  closeReadout();
  revision++;
  artRevision++;
  pendingLoad?.controller.abort();
  pendingLoad = undefined;
  loadingSession = undefined;
  position = 0;
  stopSources();
  resetSketch();
  applyMix();
  canvas.hidden = true;
  displayedArt = undefined;
  pixels.clearRect(0, 0, canvas.width, canvas.height);
  get('bootScreen').hidden = true;
  get('power').setAttribute('aria-pressed', 'false');
  updateTrackTitle();
  status('Press Power');
}

get('power').onclick = () => {
  if (powered) {
    powerOff();
    return;
  }

  // Schedule the click in the gesture, even if the device is still waking its output.
  try {
    const resumed = resumeAudio();
    resumed.catch(() => {
      // Play can retry opening the audio output.
    });
    playSwitchSound();
  } catch {
    // The display can start even when audio is unavailable.
  }

  const power = get('power');
  const bootScreen = get('bootScreen');
  driveOverloaded = false;
  updateTrackTitle();
  powered = true;
  resetSketch();
  power.setAttribute('aria-pressed', 'true');
  applyMix();
  status('Ready');
  updateTransport();

  bootScreen.hidden = false;
  bootScreen.classList.add('starting');
  screenStartTimer = setTimeout(() => {
    bootScreen.hidden = true;
    canvas.hidden = false;
    drawArt(tracks[selected], ++artRevision);
  }, 310);
};
modeButtons.forEach(control => {
  control.onclick = () => updateMode(mode === control.dataset.mode ? undefined : control.dataset.mode);
});

renderAlbumCredits();
selectTrack(0, { initial: true });async function loadStems(track, signal, onReady) {
  const recorded = strips.filter(strip => strip.file);
  let ready = 0;
  let previousStatus;
  const transfers = new Map();
  function showProgress() {
    const count = `${ready}/${recorded.length}`;
    let message = `Preparing audio… ${count}`;
    if (transfers.size) {
      const downloads = [...transfers.values()];
      const megabytes = downloads.reduce((total, transfer) => total + transfer.bytes, 0) / 1000000;
      message = downloads.some(transfer => transfer.retrying)
        ? `Retrying… ${megabytes.toFixed(1)} MB · ${count}`
        : `${megabytes.toFixed(1)} MB · ${count}`;
    }
    if (message !== previousStatus) {
      previousStatus = message;
      status(message);
    }
  }
  const loadStrip = async strip => {
    try {
      const audio = await stemPreloader.readStem(stemUrl(track, strip), signal, (bytes, retrying) => {
        if (signal.aborted) return;
        transfers.set(strip, { bytes, retrying });
        showProgress();
      });
      signal.throwIfAborted();
      const buffer = await context.decodeAudioData(audio);
      signal.throwIfAborted();
      return { strip, buffer };
    } catch (error) {
      signal.throwIfAborted();
      return { strip, error };
    }
  };
  const entries = [];
  let next = 0;
  showProgress();
  async function loadQueue() {
    while (next < recorded.length) {
      signal.throwIfAborted();
      const strip = recorded[next++];
      const entry = await loadStrip(strip);
      signal.throwIfAborted();
      if (entry.buffer) {
        entries.push(entry);
        ready++;
        onReady(entry, ready === 1);
      }
      showProgress();
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, recorded.length) }, loadQueue));
  const failed = recorded.filter(strip => !entries.some(entry => entry.strip === strip));
  if (failed.length) {
    const reason = 'Audio unavailable';
    throw new Error(`${reason}: ${failed.map(strip => strip.file).join(', ')}`);
  }
  if (!entries.length) throw new Error('This track has no audio files');
  return entries;
}

function status(message) {
  get('status').textContent = driveOverloaded ? 'Press Power to restart' : message;
  get('status').classList.toggle('is-playing', message === 'Playing' && !driveOverloaded);
  requestRender();
}

async function play() {
  if (playing) {
    position = currentPosition();
    stopSources();
    status('Paused');
    return;
  }
  if (pendingLoad) {
    revision++;
    pendingLoad.controller.abort();
    pendingLoad = undefined;
    updateTransport();
    status('Paused');
    return;
  }
  const version = revision;
  const request = pendingLoad = {controller: new AbortController(), play: true};
  updateTransport();
  status('Preparing audio…');
  try {
    if (!await prepareTrackAudio(request.controller.signal, version)) return;
    if (position >= duration) {
      position = 0;
      resetSketch();
    }
    startSources();
    status('Playing');
  } catch (error) {
    if (version === revision) {
      stopSources();
      status(error.message || 'Audio playback failed');
    }
  } finally {
    if (version === revision) {
      pendingLoad = undefined;
      updateTransport();
    }
  }
}

async function prepareTrackAudio(signal, version) {
  const track = tracks[selected];
  await resumeAudio();
  if (version !== revision) return false;
  if (!master) initializeAudioGraph();
  const loaded = buffers ?? await loadStems(track, signal);
  if (version !== revision) return false;
  buffers = loaded;
  duration = Math.max(...buffers.map(entry => entry.buffer.duration));
  if (context.state !== 'running') throw new Error('Audio interrupted. Tap Play.');
  return true;
}

function currentPosition() {
  return playing ? Math.min(duration, playing.position + Math.max(0, context.currentTime - playing.start)) : position;
}

function stopPreview() {
  if (!preview) return;
  preview.stop();
  preview = undefined;
}

function previewMix(from, speed, ambient = false) {
  if (context.state !== 'running' || context.currentTime < nextPreviewAt) return;
  const sampleRate = context.sampleRate;
  const length = Math.round(sampleRate * (ambient ? 0.12 : 0.080));
  const audio = context.createBuffer(2, length, sampleRate);
  for (const { strip, buffer } of buffers) {
    if (!isAudible(strip) || (ambient && !ambientChannels.has(strip.instrument))) continue;
    for (let channel = 0; channel < 2; channel++) {
      const input = buffer.getChannelData(Math.min(channel, buffer.numberOfChannels - 1));
      const output = audio.getChannelData(channel);
      for (let i = 0; i < length; i++) {
        const index = Math.round((from + i / sampleRate * speed) * buffer.sampleRate);
        if (index < 0 || index >= input.length) continue;
        const fade = Math.min(1, i / (sampleRate * 0.012), (length - 1 - i) / (sampleRate * 0.016));
        output[i] += input[index] * fade;
      }
    }
  }
  const source = context.createBufferSource();
  source.buffer = audio;
  source.connect(ambient ? ambientInput : master);
  source.onended = () => {
    source.disconnect();
    if (preview === source) preview = undefined;
  };
  preview = source;
  source.start();
  nextPreviewAt = context.currentTime + audio.duration;
}

function isAmbientActive() {
  return mode === 'ambient' && Boolean(ambientProcessor) && tracks[selected].ambientRoot != null;
}

function animateAmbientJog(turn, speed = 4) {
  const motion = Math.sign(turn) * (0.48 + 0.52 * Math.tanh(speed / 5));
  ambientProcessor.port.postMessage({type: 'jog', motion});
}

function playbackWheelAngle(current) {
  return jogRotation + (current - playing.position) * playbackWheelRate;
}

function drawJogWheel(angle) {
  jog.style.setProperty('--jog-angle', `${angle}rad`);
}

function pointerAngle(event, bounds) {
  return Math.atan2(event.clientY - bounds.y, event.clientX - bounds.x);
}

function finishJog(resume) {
  if (!gesture) return;
  const { id, wasPlaying, previousStatus } = gesture;
  gesture = undefined;
  if (jog.hasPointerCapture(id)) jog.releasePointerCapture(id);
  stopPreview();
  if (resume && wasPlaying && position < duration) {
    startSources();
    status('Playing');
  } else if (resume) {
    ambientProcessor?.port.postMessage({type: 'transport', playing: false});
    if (wasPlaying) finishSketch();
    if (!pendingLoad) status(wasPlaying ? 'Ended' : previousStatus);
  }
  updateTransport();
}

async function prepareJogAudio(drag) {
  const version = revision;
  const request = pendingLoad = {controller: new AbortController(), play: false};
  updateTransport();
  status('Preparing audio…');
  try {
    if (!await prepareTrackAudio(request.controller.signal, version)) return;
    position = Math.min(position, duration);
    if (gesture === drag && drag.lastTurn) {
      const {previous, turn, angularSpeed} = drag.lastTurn;
      previewJog(Math.min(previous, duration), turn, angularSpeed);
      status('Seeking…');
    } else {
      status(drag.previousStatus);
    }
  } catch (error) {
    if (version === revision) {
      position = Math.min(position, duration);
      finishJog(false);
      status(error.message || 'Audio unavailable');
    }
  } finally {
    if (version === revision) {
      pendingLoad = undefined;
      updateTransport();
    }
  }
}

jog.onpointerdown = event => {
  if (!powered || pendingLoad || gesture || event.button !== 0) return;
  const rect = jog.getBoundingClientRect();
  const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  position = currentPosition();
  const wasPlaying = Boolean(playing);
  stopSources({preserveAmbient: isAmbientActive()});
  gesture = { id: event.pointerId, center, angle: pointerAngle(event, center),
    lastMove: event.timeStamp, speed: 1.05, fastTurn: 0, wasPlaying,
    previousStatus: get('status').textContent };
  jog.setPointerCapture(event.pointerId);
  jog.focus({ preventScroll: true });
  nextPreviewAt = 0;
  updateTransport();
  if (!buffers || context.state !== 'running') void prepareJogAudio(gesture);
};

jog.onpointermove = event => {
  if (gesture?.id !== event.pointerId) return;
  const angle = pointerAngle(event, gesture.center);
  const difference = angle - gesture.angle;
  const turn = Math.atan2(Math.sin(difference), Math.cos(difference));
  if (Math.abs(turn) < 0.01) return;
  const step = turn * 0.8;
  const elapsed = Math.max(0.012, (event.timeStamp - gesture.lastMove) / 1000);
  const angularSpeed = Math.abs(turn) / elapsed;
  // Require sustained movement in one direction so a flick or jitter cannot trip the drive.
  if (angularSpeed < 12 || Math.sign(turn) !== Math.sign(gesture.fastTurn)) {
    gesture.fastTurn = 0;
  }
  if (angularSpeed >= 12) gesture.fastTurn += turn;
  if (Math.abs(gesture.fastTurn) >= 1.5 * Math.PI) {
    powerOff(true);
    return;
  }
  const targetSpeed = 1.05 + 0.5 * (1 - Math.exp(-angularSpeed / 5));
  const response = 1 - Math.exp(-elapsed / 0.05);
  gesture.speed += (targetSpeed - gesture.speed) * response;
  const previous = position;
  position = Math.max(0, Math.min(buffers ? duration : Infinity, position + step));
  gesture.angle = angle;
  gesture.lastMove = event.timeStamp;
  const scrubAmbient = isAmbientActive();
  if (position === previous && !scrubAmbient) return;
  jogRotation = (jogRotation + turn) % (2 * Math.PI);
  drawJogWheel(jogRotation);
  if (!buffers || pendingLoad) {
    gesture.lastTurn = {previous, turn, angularSpeed};
    return;
  }
  previewJog(previous, turn, angularSpeed);
  status('Seeking…');
};

function previewJog(previous, turn, angularSpeed) {
  if (isAmbientActive()) {
    animateAmbientJog(turn, angularSpeed);
    previewMix(Math.min(position, Math.max(0, duration - 0.12)), 1, true);
  } else {
    previewMix(previous, Math.sign(turn) * gesture.speed);
  }
}

jog.onpointerup = jog.onpointercancel = jog.onlostpointercapture = event => {
  if (gesture?.id === event.pointerId) finishJog(true);
};

jog.onkeydown = event => {
  if (!powered || !buffers || pendingLoad || gesture) return;
  const steps = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };
  if (!(event.key in steps) && !['Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const target = event.key === 'Home' ? 0 : event.key === 'End' ? duration :
    Math.max(0, Math.min(duration, currentPosition() + steps[event.key]));
  const delta = target - currentPosition();
  get('seek').value = target;
  seekPlayback(target, { jogDirection: Math.sign(delta) });
};

function format(seconds) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function updateTransport() {
  stemPreloader.update(selected, Boolean(pendingLoad));
  get('play').disabled = !powered || Boolean(gesture || pendingLoad && !pendingLoad.play);
  repeat.disabled = !powered;
  jog.setAttribute('aria-disabled', String(!powered || Boolean(pendingLoad)));
  get('play').textContent = playing || pendingLoad?.play ? 'PAUSE' : 'PLAY';
  panel.classList.toggle('transport-playing', Boolean(playing));
  requestRender();
}

const seekControl = get('seek');
const seekAssembly = seekControl.parentElement;
let seekDrag;
let pendantAngle = 0;
let pendantVelocity = 0;
let lastPendantFrame;
let drawnSeekFraction;
let drawnPendantAngle;
let renderFrame;
let lastRender;
let renderedClock;
let renderedDuration;
let renderedTime;

function requestRender() {
  renderFrame ??= requestAnimationFrame(render);
}

seekControl.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || seekControl.disabled) return;
  seekDrag = { id: event.pointerId, x: event.clientX, time: event.timeStamp, speed: 0, edge: 0 };
  if (context?.state === 'suspended') context.resume().catch(() => {});
});
window.addEventListener('pointermove', event => {
  if (event.pointerId !== seekDrag?.id) return;
  const delta = event.clientX - seekDrag.x;
  seekDrag.speed = delta / Math.max(4, event.timeStamp - seekDrag.time);
  seekDrag.x = event.clientX;
  seekDrag.time = event.timeStamp;
  pendantVelocity = Math.max(-210, Math.min(210, -seekDrag.speed * 130));
  requestRender();
}, { capture: true, passive: true });
for (const type of ['pointerup', 'pointercancel']) {
  window.addEventListener(type, event => {
    if (event.pointerId === seekDrag?.id) seekDrag = undefined;
  });
}
window.addEventListener('blur', () => { seekDrag = undefined; });

function playSeekKnock() {
  if (context?.state !== 'running') return;
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * 0.06), context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const time = i / context.sampleRate;
    samples[i] = Math.min(1, time / 0.001) * (
      0.08 * (Math.random() * 2 - 1) * Math.exp(-time / 0.004) +
      0.10 * Math.sin(2 * Math.PI * 175 * time) * Math.exp(-time / 0.01)
    );
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
}

function renderSeekPendant(now) {
  const dt = Math.min(0.04, (now - (lastPendantFrame ?? now)) / 1000);
  lastPendantFrame = now;
  pendantVelocity += (-190 * pendantAngle - 13 * pendantVelocity) * dt;
  pendantAngle += pendantVelocity * dt;
  const fraction = duration ? Number(seekControl.value) / duration : 0;
  const angle = pendantAngle.toFixed(1);
  if (fraction !== drawnSeekFraction) {
    seekAssembly.style.setProperty('--seek-fraction', fraction);
    drawnSeekFraction = fraction;
  }
  if (angle !== drawnPendantAngle) {
    seekAssembly.style.setProperty('--pendant-angle', angle + 'deg');
    drawnPendantAngle = angle;
  }
}

function render(now) {
  renderFrame = undefined;
  if (playing && touchScreen.matches && lastRender !== undefined && now - lastRender < 31) {
    requestRender();
    return;
  }
  lastRender = now;
  const current = currentPosition();
  updateTrackSketch(current);
  const second = Math.floor(current);
  if (second !== renderedTime || duration !== renderedDuration) {
    const time = format(current);
    get('time').textContent = `${time} / ${duration ? format(duration) : '—'}`;
    jog.setAttribute('aria-valuenow', second);
    jog.setAttribute('aria-valuetext', time);
    renderedTime = second;
  }
  if (duration !== renderedDuration) {
    seekControl.max = duration;
    jog.setAttribute('aria-valuemax', Math.floor(duration));
    renderedDuration = duration;
    renderedClock = undefined;
  }
  if (current !== renderedClock) {
    seekControl.value = current;
    renderedClock = current;
  }
  const seekDisabled = !powered || !duration || Boolean(gesture);
  if (seekControl.disabled !== seekDisabled) seekControl.disabled = seekDisabled;
  renderSeekPendant(now);
  if (playing) drawJogWheel(playbackWheelAngle(current));
  if (playing || Math.abs(pendantAngle) >= 0.05 || Math.abs(pendantVelocity) >= 0.05) {
    requestRender();
  } else {
    lastPendantFrame = undefined;
  }
}

function selectTrack(index, { initial = false } = {}) {
  finishJog(false);
  revision++;
  stopSources();
  selected = index;
  resetSketch();
  updateAmbientHarmony();
  updateMode(mode === 'ambient' && tracks[index].ambientRoot == null ? undefined : mode);
  pendingLoad?.controller.abort();
  pendingLoad = undefined;
  updateTransport();
  buffers = undefined;
  position = duration = 0;
  updateTransport();
  const track = tracks[index];
  lyricsButton.disabled = !(track.folder in lyrics);
  if (activeReadout === lyricsReadout) showLyrics();
  get('trackNumber').textContent = `${String(index + 1).padStart(2, '0')} / ${String(tracks.length).padStart(2, '0')}`;
  get('prev').disabled = index === 0;
  get('next').disabled = index === tracks.length - 1;
  soloStrips.clear();
  get('channels').replaceChildren();
  strips = channels.map(([key, name]) => createStrip(key, name, track.stems[key]));
  const recordedStrips = strips.filter(strip => strip.file);
  recordedStrips.forEach((strip, index) => {
    strip.pad.style.setProperty('--ambient-phase', `${-1.45 * index}s`);
  });
  get('channelCount').textContent = `${recordedStrips.length} / ${strips.length} IN THIS TRACK`;
  if (!initial) status('Ready');
  if (powered && !canvas.hidden && mode !== 'pop-in') drawArt(track, ++artRevision);
  applyMix();
}

get('prev').onclick = () => selectTrack(selected - 1);
get('next').onclick = () => selectTrack(selected + 1);
get('play').onclick = play;
repeat.onclick = () => {
  repeat.setAttribute('aria-pressed', String(repeat.getAttribute('aria-pressed') === 'false'));
};
get('stop').onclick = () => {
  finishJog(false);
  if (pendingLoad) revision++;
  pendingLoad?.controller.abort();
  pendingLoad = undefined;
  stopSources();
  position = 0;
  resetSketch();
  status('Stopped');
};
function seekPlayback(target, {trusted = false, jogDirection = 0} = {}) {
  const wasPlaying = Boolean(playing);
  const scrubAmbient = jogDirection !== 0 && isAmbientActive();
  stopSources({preserveAmbient: scrubAmbient});
  position = target;
  if (scrubAmbient) {
    animateAmbientJog(jogDirection);
    if (!wasPlaying) previewMix(Math.min(position, Math.max(0, duration - 0.12)), 1, true);
  }
  if (trusted && seekDrag) {
    const edge = position <= 0 ? -1 : position >= duration - 0.1 ? 1 : 0;
    if (edge && edge !== seekDrag.edge && seekDrag.speed * edge >= 0.55) playSeekKnock();
    seekDrag.edge = edge;
  }
  if (wasPlaying && position < duration) startSources();
  else if (wasPlaying) {
    ambientProcessor?.port.postMessage({type: 'transport', playing: false});
    finishSketch();
    status('Ended');
  }
  requestRender();
}
get('seek').oninput = event => seekPlayback(Number(event.target.value), {trusted: event.isTrusted});
get('master').oninput = applyMix;
get('reset').onclick = () => {
  get('master').value = 80;
  updateMode(undefined);
  soloStrips.clear();
  for (const strip of strips) strip.muted = false;
  applyMix();
};

function powerOff(overloaded = false) {
  clearTimeout(screenStartTimer);
  screenStartTimer = undefined;
  finishJog(false);
  powered = false;
  if (context?.state === 'running') playSwitchSound(overloaded);
  driveOverloaded = overloaded;
  closeReadout();
  revision++;
  artRevision++;
  pendingLoad?.controller.abort();
  pendingLoad = undefined;
  position = 0;
  stopSources();
  resetSketch();
  applyMix();
  canvas.hidden = true;
  displayedArt = undefined;
  pixels.clearRect(0, 0, canvas.width, canvas.height);
  get('bootScreen').hidden = true;
  get('power').setAttribute('aria-pressed', 'false');
  updateTrackTitle();
  status('Press Power');
}

get('power').onclick = () => {
  if (powered) {
    powerOff();
    return;
  }

  // Schedule the click in the gesture, even if the device is still waking its output.
  try {
    const resumed = resumeAudio();
    resumed.catch(() => {
      // Play can retry opening the audio output.
    });
    playSwitchSound();
  } catch {
    // The display can start even when audio is unavailable.
  }

  const power = get('power');
  const bootScreen = get('bootScreen');
  driveOverloaded = false;
  updateTrackTitle();
  powered = true;
  resetSketch();
  power.setAttribute('aria-pressed', 'true');
  applyMix();
  status('Ready');
  updateTransport();

  bootScreen.hidden = false;
  bootScreen.classList.add('starting');
  screenStartTimer = setTimeout(() => {
    bootScreen.hidden = true;
    canvas.hidden = false;
    drawArt(tracks[selected], ++artRevision);
  }, 310);
};
modeButtons.forEach(control => {
  control.onclick = () => updateMode(mode === control.dataset.mode ? undefined : control.dataset.mode);
});

renderAlbumCredits();
selectTrack(0, { initial: true });
