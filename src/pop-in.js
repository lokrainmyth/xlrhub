export function createPopIn(context, output) {
  const bassCut = context.createBiquadFilter();
  bassCut.type = 'highpass';
  bassCut.frequency.value = 105;
  bassCut.Q.value = 0.707;
  const upperCut = context.createBiquadFilter();
  upperCut.type = 'lowpass';
  upperCut.frequency.value = 3800;
  upperCut.Q.value = 0.707;
  const midrange = context.createBiquadFilter();
  midrange.type = 'peaking';
  midrange.frequency.value = 1050;
  midrange.Q.value = 0.85;
  midrange.gain.value = 2;
  const drive = context.createWaveShaper();
  drive.curve = Float32Array.from({ length: 1025 }, (_, index) => {
    const sample = index / 512 - 1;
    return 1.12 * sample / (1 + 0.48 * Math.abs(sample));
  });
  drive.oversample = '2x';
  const direct = context.createGain();
  direct.gain.value = 0.66;
  bassCut.connect(midrange).connect(drive).connect(upperCut);
  upperCut.connect(direct).connect(output);

  const reflections = context.createConvolver();
  reflections.buffer = roomResponse(context);
  const wet = context.createGain();
  wet.gain.value = 1.00;
  upperCut.connect(reflections).connect(wet).connect(output);

  const level = context.createGain();
  const transport = context.createGain();
  level.gain.value = 0;
  transport.gain.value = 0;
  const attention = context.createGain();
  const crowdInput = context.createGain();
  crowdInput.connect(attention).connect(level).connect(transport).connect(output);
  let crowdBuffer;
  let crowdSource;
  let crowdRun;

  function startCrowd() {
    if (crowdSource || crowdRun) return;
    const run = crowdRun = {};
    crowdBuffer ??= loadCrowd(context);
    crowdBuffer.then(buffer => {
      if (crowdRun !== run) return;
      crowdRun = undefined;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const fade = context.createGain();
      fade.gain.value = 0;
      fade.gain.setTargetAtTime(1, context.currentTime, 0.11);
      source.connect(fade).connect(crowdInput);
      source.onended = () => {
        source.disconnect();
        fade.disconnect();
      };
      crowdSource = { source, fade };
      source.start();
    }).catch(() => {
      crowdBuffer = undefined;
      if (crowdRun === run) crowdRun = undefined;
    });
  }

  const applauseLevel = context.createGain();
  applauseLevel.gain.value = 0;
  applauseLevel.connect(transport);
  const applauseSources = new Set();
  let applauseBuffer;
  let applauseRun;

  function stopApplause() {
    applauseRun = undefined;
    for (const source of applauseSources) {
      source.stop();
      source.disconnect();
    }
    applauseSources.clear();
  }

  async function scheduleApplause(cues, start, position) {
    stopApplause();
    if (!cues?.length) return;
    const run = applauseRun = {};
    applauseBuffer ??= loadApplause(context);
    const buffer = await applauseBuffer;
    if (!buffer) {
      applauseBuffer = undefined;
      return;
    }
    if (applauseRun !== run) return;

    for (const cue of cues) {
      const cueTime = start + cue - position;
      const when = Math.max(start, cueTime, context.currentTime);
      const offset = when - cueTime;
      if (offset >= buffer.duration) continue;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(applauseLevel);
      source.onended = () => {
        if (applauseSources.delete(source)) source.disconnect();
      };
      applauseSources.add(source);
      source.start(when, offset);
    }
  }

  function start(vocalStart, cues, when, position) {
    const now = context.currentTime;
    const cue = when + vocalStart - position;
    const quieter = 0.66;
    attention.gain.cancelScheduledValues(now);
    attention.gain.setValueAtTime(position >= vocalStart ? quieter : 1, now);
    if (cue > now) attention.gain.setTargetAtTime(quieter, cue, 0.32);
    transport.gain.cancelScheduledValues(now);
    transport.gain.setTargetAtTime(1, when, 0.11);
    startCrowd();
    void scheduleApplause(cues, when, position);
  }

  function stop() {
    const now = context.currentTime;
    crowdRun = undefined;
    if (crowdSource) {
      crowdSource.fade.gain.setTargetAtTime(0, now, 0.035);
      crowdSource.source.stop(now + 0.18);
      crowdSource = undefined;
    }
    transport.gain.cancelScheduledValues(now);
    transport.gain.setTargetAtTime(0, now, 0.05);
    stopApplause();
  }

  return { input: bassCut, level, applauseLevel, wet, start, stop };
}

async function loadApplause(context) {
  // Applause, small audience by nervousneal (CC0).
  // https://freesound.org/people/nervousneal/sounds/500977/
  try {
    const response = await fetch(new URL('./concert-applause.mp3', import.meta.url));
    if (response.ok) return await context.decodeAudioData(await response.arrayBuffer());
  } catch {
    // The music and crowd loop can keep playing if the applause is unavailable.
  }
}

async function loadCrowd(context) {
  // Bar scene, lots of people chatting indistinctly by ProdMultimediasHQI (CC0).
  // https://freesound.org/people/ProdMultimediasHQI/sounds/652207/
  try {
    const response = await fetch(new URL('./concert-crowd.mp3', import.meta.url));
    if (!response.ok) return crowdBed(context);
    return await context.decodeAudioData(await response.arrayBuffer());
  } catch {
    return crowdBed(context);
  }
}

function roomResponse(context) {
  const { sampleRate } = context;
  const impulse = context.createBuffer(2, Math.ceil(sampleRate * 1.32), sampleRate);
  const reflections = [[0.021, 0.032], [0.043, 0.056], [0.068, 0.082], [0.101, 0.113]];

  for (let channel = 0; channel < 2; channel++) {
    const samples = impulse.getChannelData(channel);
    const tailStart = Math.round(0.038 * sampleRate);
    let filteredNoise = 0;
    for (let i = tailStart; i < samples.length; i++) {
      filteredNoise += 0.32 * (2 * Math.random() - 1 - filteredNoise);
      const time = (i - tailStart) / sampleRate;
      samples[i] = filteredNoise * Math.min(1, time * 90) * Math.exp(-time * 5.6);
    }
    reflections.forEach((delays, index) => {
      const start = Math.round(delays[channel] * sampleRate);
      for (let i = 0; i < 12; i++) {
        samples[start + i] += (1 - i / 12) * Math.cos(i * 0.56) / (index + 1);
      }
    });
  }
  return impulse;
}

// Overlapping, speech-shaped noise creates a low murmur without intelligible voices.
function crowdBed(context) {
  const seconds = 8;
  const sampleRate = 22050;
  const buffer = context.createBuffer(2, seconds * sampleRate, sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel);
    let low = 0;
    let mid = 0;
    let upper = 0;
    for (let i = 0; i < samples.length; i++) {
      const noise = 2 * Math.random() - 1;
      low += 0.048 * (noise - low);
      mid += 0.16 * (noise - mid);
      upper += 0.33 * (noise - upper);
      const phase = 2 * Math.PI * i / samples.length;
      const swell = Math.sin(phase * 3 + channel) + 0.5 * Math.sin(phase * 11);
      const syllables = Math.sin(phase * 21 + channel) * Math.sin(phase * 33 + channel * 2);
      const seam = Math.min(1, i / 220, (samples.length - 1 - i) / 220);
      samples[i] = seam * ((mid - low) * (0.72 + 0.19 * swell)
        + (upper - mid) * (0.32 + 0.15 * syllables));
    }
  }
  return buffer;
}
