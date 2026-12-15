const VOICES = [
  { bass: true, ratio: 1, color: 0.35, jogAccent: -0.25 },
  { ratio: 2, color: 0.15, jogAccent: -0.4 },
  { third: true, color: 0.20, jogAccent: 1.35 },
  { ratio: 2 ** (19 / 12), color: 0.093, jogAccent: -0.9 },
  { ratio: 4, color: 0.051, jogAccent: 0.85 },
  { ratio: 6, color: 0.019, jogAccent: 0.6 },
  { ratio: 8, color: 0.008, jogAccent: 0.4 }
];
const REFLECTIONS = [0.127, 0.173, 0.229, 0.293];

function layerEnvelope(layer, time) {
  const ramp = Math.max(0, Math.min(1, (time - layer.start) / 2.4, (layer.end - time) / 3.4));
  return ramp * ramp * (3 - 2 * ramp);
}

export class AmbientProcessor {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.partials = [];
    this.chords = [];
    this.reflections = REFLECTIONS.map(seconds => ({
      samples: new Float32Array(Math.round(sampleRate * seconds)),
      cursor: 0,
      damped: 0
    }));
    this.bandwidth = 1 - Math.exp(-2 * Math.PI * 5 / sampleRate);
    this.attack = 1 - Math.exp(-1 / (sampleRate * 0.24));
    this.release = 1 - Math.exp(-1 / (sampleRate * 1.35));
    this.timbreRate = 1 - Math.exp(-1 / (sampleRate * 0.8));
    this.root = 0;
    this.layerDuration = 0;
    this.layers = [];
    this.active = false;
    this.inactiveTail = 0;
    this.playing = false;
    this.reset();
  }

  handleMessage(data) {
    const {sampleRate} = this;
    if (data.type === 'harmony') {
      this.root = data.root;
      this.layerDuration = data.duration;
      this.chords = [
        {root: data.root, third: data.third, windows: []},
        ...data.chords
      ];
      this.partials = this.chords.flatMap(chord => VOICES.map(voice => {
        const ratio = voice.third ? 2 ** ((12 + chord.third) / 12) : voice.ratio;
        return {...voice, chord, step: 2 * Math.PI * chord.root * ratio / sampleRate};
      }));
      this.layers = data.layers.map(layer => ({...layer, step: 2 * Math.PI * layer.frequency / sampleRate}));
      this.reset();
    } else if (data.type === 'active' && this.active !== data.value) {
      this.active = data.value;
      if (this.active) this.layerTime = 0;
      else this.inactiveTail = 1.6;
    } else if (data.type === 'transport') {
      this.playing = data.playing;
      if (data.reset) this.reset();
    } else if (data.type === 'jog') {
      this.jogMotion = data.motion;
    }
  }

  reset() {
    this.energy = 0;
    this.jogMotion = 0;
    this.tapeBend = 0;
    this.time = 0;
    this.layerTime = 0;
    this.rootDistance = 0;
    this.partials.forEach(partial => {
      partial.cos = 1;
      partial.sin = 0;
      partial.inPhase = 0;
      partial.quadrature = 0;
      partial.amplitude = 0;
      partial.target = 0;
    });
    for (const layer of this.layers) {
      layer.cos = 1;
      layer.sin = 0;
      layer.amplitude = 0;
      layer.target = 0;
    }
    for (const reflection of this.reflections) {
      reflection.samples.fill(0);
      reflection.cursor = 0;
      reflection.damped = 0;
    }
  }

  process(input, output) {
    if (!this.root || !output.length) return true;
    const {sampleRate} = this;
    const [outLeft, outRight] = output;
    const [inLeft, inRight = inLeft] = input;
    const elapsed = outLeft.length / sampleRate;
    if (!this.active) {
      if (this.inactiveTail <= 0) return true;
      this.inactiveTail -= elapsed;
      if (this.inactiveTail <= 0) this.reset();
    }
    if (!this.playing && !input.length && this.energy === 0 && this.jogMotion === 0) return true;
    if (this.active && this.playing && this.layerDuration) {
      this.layerTime = (this.layerTime + elapsed) % this.layerDuration;
    }
    // The fundamental recedes into the room three times per cycle.
    const phase = this.layerDuration ? this.layerTime / this.layerDuration : 0;
    const distance = this.active ? (1 - Math.cos(phase * 6 * Math.PI)) * 0.5 : 0;
    this.rootDistance += (distance - this.rootDistance) * (1 - Math.exp(-elapsed / 0.35));
    const rootDry = 0.74 - 0.44 * this.rootDistance;
    const rootSend = 0.38 + 0.26 * this.rootDistance;
    const motion = this.jogMotion;
    const slow = Math.max(0, -motion);
    const tapeTarget = motion * (motion < 0 ? 2.35 : 1.05);
    this.tapeBend += (tapeTarget - this.tapeBend) * (1 - Math.exp(-elapsed / 0.095));
    const flutter = Math.sin(this.time * 2 * Math.PI * 3.1) * Math.abs(motion) * 0.12;
    const pitch = 2 ** ((this.tapeBend + flutter) / 12);
    for (const voice of this.partials) {
      voice.stepCos = Math.cos(voice.step * pitch);
      voice.stepSin = Math.sin(voice.step * pitch);
    }
    for (const layer of this.layers) {
      layer.stepCos = Math.cos(layer.step * pitch);
      layer.stepSin = Math.sin(layer.step * pitch);
    }
    const rate = this.timbreRate * (1 + 2 * Math.abs(motion));

    for (let i = 0; i < outLeft.length; i++) {
      const left = inLeft?.[i] ?? 0;
      const right = inRight?.[i] ?? 0;
      const mid = (left + right) * 0.5;
      const power = (left * left + right * right) * 0.5;
      this.energy += (power - this.energy) * (power > this.energy ? this.attack : this.release);

      // Follow the input spectrum at the sustained chord's pitches.
      // The third and fifth have their own voices above the root.
      let root = 0;
      let tone = 0;
      for (const partial of this.partials) {
        partial.inPhase += this.bandwidth * (mid * partial.cos - partial.inPhase);
        partial.quadrature += this.bandwidth * (mid * partial.sin - partial.quadrature);
        partial.amplitude += (partial.target - partial.amplitude) * rate;
        const sample = partial.sin * partial.amplitude;
        if (partial.bass) root += sample;
        else tone += sample;
        const nextCos = partial.cos * partial.stepCos - partial.sin * partial.stepSin;
        partial.sin = partial.sin * partial.stepCos + partial.cos * partial.stepSin;
        partial.cos = nextCos;
      }

      for (const layer of this.layers) {
        layer.amplitude += (layer.target - layer.amplitude) * this.timbreRate;
        tone += layer.sin * layer.amplitude;
        const nextCos = layer.cos * layer.stepCos - layer.sin * layer.stepSin;
        layer.sin = layer.sin * layer.stepCos + layer.cos * layer.stepSin;
        layer.cos = nextCos;
      }

      const dry = tone * 0.74 + root * rootDry;
      const roomInput = tone * 0.38 + root * rootSend;
      let wetLeft = 0;
      let wetRight = 0;
      for (let index = 0; index < this.reflections.length; index++) {
        const line = this.reflections[index];
        const delayed = line.samples[line.cursor];
        line.damped += 0.12 * (delayed - line.damped);
        line.samples[line.cursor] = roomInput + line.damped * (0.75 + 0.09 * slow);
        line.cursor = (line.cursor + 1) % line.samples.length;
        if (index % 2 === 0) wetLeft += delayed;
        else wetRight += delayed;
      }
      outLeft[i] = dry + wetLeft * 0.24 + wetRight * 0.06;
      if (outRight) outRight[i] = dry + wetRight * 0.24 + wetLeft * 0.06;
    }

    this.time = (this.time + elapsed) % 70;
    this.jogMotion *= Math.exp(-elapsed / 0.54);
    const level = Math.min(0.48, Math.sqrt(this.energy) * 1.85);
    // Crossfade fixed-pitch chords so each new root replaces the previous one
    // without sliding the whole mix up or down. The wheel still bends the tape.
    const home = this.chords[0];
    let alternateGain = 0;
    for (let index = 1; index < this.chords.length; index++) {
      const chord = this.chords[index];
      chord.gain = 0;
      if (this.active) {
        for (const window of chord.windows) {
          chord.gain = Math.max(chord.gain, layerEnvelope(window, this.layerTime));
        }
      }
      alternateGain += chord.gain;
    }
    home.gain = Math.max(0, 1 - alternateGain);
    for (const layer of this.layers) {
      const envelope = this.active ? layerEnvelope(layer, this.layerTime) : 0;
      layer.target = level * layer.level * envelope * (0.3 + 0.7 * home.gain);
    }
    this.partials.forEach((partial, index) => {
      const strength = Math.hypot(partial.inPhase, partial.quadrature);
      const drift = 1 + 0.16 * Math.sin(2 * Math.PI * this.time * 3 / 70 + index);
      const accent = Math.max(0.5, 1 + motion * 0.45 * partial.jogAccent);
      const base = partial.color;
      partial.target = partial.chord.gain * level * (base + Math.min(base, strength * 0.68 / (level + 0.001))) *
        drift * accent / (1 + 0.08 * slow * index);
    });
    return true;
  }
}

if (typeof registerProcessor === 'function') {
  registerProcessor('xlr-ambient', class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.ambient = new AmbientProcessor(sampleRate);
      this.port.onmessage = ({data}) => this.ambient.handleMessage(data);
    }

    process(inputs, outputs) {
      return this.ambient.process(inputs[0], outputs[0]);
    }
  });
}
