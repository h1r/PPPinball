import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const SR = 44100;
const OUT_DIR = path.resolve('public/audio');
fs.mkdirSync(OUT_DIR, { recursive: true });

// Deterministic PRNG for consistent organic textures
let seed = 133742;
function rand() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}
function noise() {
  return rand() * 2 - 1;
}

function midiToFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

function createStereo(seconds) {
  const len = Math.max(1, Math.round(seconds * SR));
  return { L: new Float32Array(len), R: new Float32Array(len), len };
}

function addStereo(dst, src, offsetSamples, gainL = 1, gainR = gainL, wrap = false) {
  const n = src.len;
  const dLen = dst.len;
  for (let i = 0; i < n; i++) {
    let idx = offsetSamples + i;
    if (wrap) {
      idx = ((idx % dLen) + dLen) % dLen;
    } else if (idx < 0 || idx >= dLen) {
      continue;
    }
    dst.L[idx] += src.L[i] * gainL;
    dst.R[idx] += src.R[i] * gainR;
  }
}

function addMonoPanned(dst, mono, offsetSamples, gain = 1, pan = 0, wrap = false) {
  const angle = ((pan + 1) * Math.PI) / 4;
  const gL = Math.cos(angle) * gain;
  const gR = Math.sin(angle) * gain;
  const dLen = dst.len;
  for (let i = 0; i < mono.length; i++) {
    let idx = offsetSamples + i;
    if (wrap) {
      idx = ((idx % dLen) + dLen) % dLen;
    } else if (idx < 0 || idx >= dLen) {
      continue;
    }
    const v = mono[i];
    dst.L[idx] += v * gL;
    dst.R[idx] += v * gR;
  }
}

// Biquad filter (in-place on mono Float32Array)
function biquadFilter(buf, type, freq, Q = 0.707, gainDb = 0) {
  const w0 = (2 * Math.PI * Math.min(freq, SR * 0.45)) / SR;
  const cosw = Math.cos(w0);
  const sinw = Math.sin(w0);
  const alpha = sinw / (2 * Q);
  const A = Math.pow(10, gainDb / 40);
  let b0, b1, b2, a0, a1, a2;

  if (type === 'lp') {
    b0 = (1 - cosw) / 2;
    b1 = 1 - cosw;
    b2 = (1 - cosw) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cosw;
    a2 = 1 - alpha;
  } else if (type === 'hp') {
    b0 = (1 + cosw) / 2;
    b1 = -(1 + cosw);
    b2 = (1 + cosw) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cosw;
    a2 = 1 - alpha;
  } else if (type === 'bp') {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
    a0 = 1 + alpha;
    a1 = -2 * cosw;
    a2 = 1 - alpha;
  } else {
    // peaking
    b0 = 1 + alpha * A;
    b1 = -2 * cosw;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cosw;
    a2 = 1 - alpha / A;
  }

  b0 /= a0;
  b1 /= a0;
  b2 /= a0;
  a1 /= a0;
  a2 /= a0;

  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const x0 = buf[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x0;
    y2 = y1; y1 = y0;
    buf[i] = y0;
  }
  return buf;
}

// Smooth stereo Freeverb-style room reverb
function applyStereoReverb(stereo, wet = 0.22, roomSize = 0.72, damp = 0.45, wrap = false) {
  const combDelaysL = [1116, 1188, 1277, 1356];
  const combDelaysR = [1139, 1211, 1300, 1379];
  const allpassDelays = [556, 441];

  function processChannel(input, combDelays) {
    const n = input.length;
    const wetOut = new Float32Array(n);
    const passes = wrap ? 2 : 1;

    for (const d of combDelays) {
      const buf = new Float32Array(d);
      let idx = 0;
      let lp = 0;
      for (let p = 0; p < passes; p++) {
        for (let i = 0; i < n; i++) {
          const out = buf[idx];
          lp = out * (1 - damp) + lp * damp;
          buf[idx] = input[i] + lp * roomSize;
          if (p === passes - 1) wetOut[i] += out * 0.25;
          idx = (idx + 1) % d;
        }
      }
    }

    for (const d of allpassDelays) {
      const buf = new Float32Array(d);
      let idx = 0;
      for (let p = 0; p < passes; p++) {
        for (let i = 0; i < n; i++) {
          const delayed = buf[idx];
          const v = wetOut[i] + delayed * 0.5;
          buf[idx] = v;
          if (p === passes - 1) wetOut[i] = delayed - v * 0.5;
          idx = (idx + 1) % d;
        }
      }
    }
    return wetOut;
  }

  const wL = processChannel(stereo.L, combDelaysL);
  const wR = processChannel(stereo.R, combDelaysR);
  const dry = 1 - wet * 0.35;
  for (let i = 0; i < stereo.len; i++) {
    stereo.L[i] = stereo.L[i] * dry + (wL[i] * 0.8 + wR[i] * 0.2) * wet;
    stereo.R[i] = stereo.R[i] * dry + (wR[i] * 0.8 + wL[i] * 0.2) * wet;
  }
}

// Warm tape saturation + peak normalize
function masterStereo(stereo, targetPeak = 0.9, drive = 1.15) {
  let maxAbs = 0;
  for (let i = 0; i < stereo.len; i++) {
    stereo.L[i] = Math.tanh(stereo.L[i] * drive) / Math.tanh(drive);
    stereo.R[i] = Math.tanh(stereo.R[i] * drive) / Math.tanh(drive);
    const a = Math.max(Math.abs(stereo.L[i]), Math.abs(stereo.R[i]));
    if (a > maxAbs) maxAbs = a;
  }
  if (maxAbs > 1e-6) {
    const scale = targetPeak / maxAbs;
    for (let i = 0; i < stereo.len; i++) {
      stereo.L[i] *= scale;
      stereo.R[i] *= scale;
    }
  }
}

function writeAudioMP3(stereo, filename, bitrate = '160k') {
  const wavPath = path.join(OUT_DIR, filename.replace(/\.mp3$/, '.tmp.wav'));
  const mp3Path = path.join(OUT_DIR, filename);

  const numFrames = stereo.len;
  const dataBytes = numFrames * 4;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  let o = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, stereo.L[i]));
    const r = Math.max(-1, Math.min(1, stereo.R[i]));
    buf.writeInt16LE(Math.round(l * 32767), o);
    buf.writeInt16LE(Math.round(r * 32767), o + 2);
    o += 4;
  }
  fs.writeFileSync(wavPath, buf);

  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-i', wavPath,
    '-c:a', 'libmp3lame',
    '-b:a', bitrate,
    '-ar', String(SR),
    mp3Path,
  ]);
  fs.unlinkSync(wavPath);
  const kb = (fs.statSync(mp3Path).size / 1024).toFixed(1);
  console.log(`  ✓ ${filename} (${kb} KB)`);
}

// Also support seamless WAV/M4A? Actually MP3 with LAME gapless tags works in WebAudio decodeAudioData!
// Let's write music loops as 160kbps MP3 (and verify zero-click seamless loop).

// ============================================================================
// INSTRUMENTS (Warm, studio-quality physical & layered synthesis)
// ============================================================================

function synthKick(vel = 1) {
  const len = Math.round(0.32 * SR);
  const out = new Float32Array(len);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = 46 + 115 * Math.exp(-t * 36);
    phase += (2 * Math.PI * f) / SR;
    const body = Math.sin(phase) * Math.exp(-t * 9.5);
    const click = (Math.sin(2 * Math.PI * 1600 * t) * 0.35 + noise() * 0.25) * Math.exp(-t * 160);
    const env = Math.min(1, t / 0.002);
    out[i] = Math.tanh((body * 1.15 + click * 0.55) * env * vel * 1.3);
  }
  return out;
}

function synthSnare(vel = 1) {
  const len = Math.round(0.28 * SR);
  const wires = new Float32Array(len);
  const body = new Float32Array(len);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = 148 + 75 * Math.exp(-t * 45);
    phase += (2 * Math.PI * f) / SR;
    body[i] = Math.sin(phase) * Math.exp(-t * 20) * 0.72;
    wires[i] = noise() * Math.exp(-t * 15) * 0.85;
  }
  biquadFilter(wires, 'hp', 900, 0.7);
  biquadFilter(wires, 'lp', 6800, 0.8);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = Math.tanh((body[i] + wires[i]) * vel * 1.1);
  }
  return out;
}

function synthClap(vel = 0.8) {
  const len = Math.round(0.24 * SR);
  const out = new Float32Array(len);
  const bursts = [0, 0.011, 0.022, 0.034];
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    let env = 0;
    for (const b of bursts) {
      if (t >= b) env += Math.exp(-(t - b) * (b === 0.034 ? 19 : 95));
    }
    out[i] = noise() * env * 0.45 * vel;
  }
  biquadFilter(out, 'bp', 1400, 1.1);
  return out;
}

function synthHiHat(open = false, vel = 0.6) {
  const dur = open ? 0.28 : 0.065;
  const len = Math.round(dur * SR);
  const out = new Float32Array(len);
  const freqs = [3180, 4490, 5810, 7420, 9120];
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    let metal = 0;
    for (let k = 0; k < freqs.length; k++) {
      metal += Math.sin(2 * Math.PI * freqs[k] * t + k);
    }
    const env = Math.exp(-t * (open ? 12 : 58));
    out[i] = (noise() * 0.7 + metal * 0.08) * env * vel;
  }
  biquadFilter(out, 'hp', 6200, 0.75);
  return out;
}

function synthCrash(vel = 0.75) {
  const len = Math.round(1.7 * SR);
  const out = new Float32Array(len);
  const freqs = [2210, 3170, 4390, 5630, 7110, 8820];
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    let m = 0;
    for (let k = 0; k < freqs.length; k++) {
      m += Math.sin(2 * Math.PI * freqs[k] * t);
    }
    const env = Math.min(1, t / 0.008) * Math.exp(-t * 2.4);
    out[i] = (noise() * 0.65 + m * 0.06) * env * vel;
  }
  biquadFilter(out, 'hp', 3400, 0.7);
  return out;
}

// Karplus-Strong physical acoustic string (sounds like real acoustic guitar / ukulele!)
function synthPluckedString(freq, dur = 0.65, brightness = 0.55, vel = 0.8) {
  const len = Math.round(dur * SR);
  const out = new Float32Array(len);
  const period = Math.max(2, Math.round(SR / freq));
  const ring = new Float32Array(period);
  // Warm filtered pluck excitation
  let prev = 0;
  for (let i = 0; i < period; i++) {
    const n = noise();
    prev = prev * (1 - brightness) + n * brightness;
    ring[i] = prev;
  }
  // Remove DC offset
  let mean = 0;
  for (let i = 0; i < period; i++) mean += ring[i];
  mean /= period;
  for (let i = 0; i < period; i++) ring[i] -= mean;

  const damp = 0.9935;
  let ptr = 0;
  for (let i = 0; i < len; i++) {
    const cur = ring[ptr];
    const next = ring[(ptr + 1) % period];
    const filtered = (cur * 0.52 + next * 0.48) * damp;
    ring[ptr] = filtered;
    ptr = (ptr + 1) % period;
    const t = i / SR;
    const env = Math.min(1, t / 0.003) * Math.exp(-t * 2.6);
    out[i] = cur * env * vel;
  }
  // Acoustic wooden body warmth boost around 260Hz & gentle top smooth
  biquadFilter(out, 'peaking', 280, 1.0, 3.0);
  biquadFilter(out, 'lp', 5600, 0.7);
  return out;
}

// Warm fingerstyle electric bass
function synthBass(midi, dur = 0.4, vel = 0.85) {
  const freq = midiToFreq(midi);
  const len = Math.round((dur + 0.06) * SR);
  const out = new Float32Array(len);
  let p = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    p += (2 * Math.PI * freq) / SR;
    const pluck = Math.exp(-t * 24);
    const wave =
      Math.sin(p) * 0.78 +
      Math.sin(p * 2) * (0.28 + 0.22 * pluck) +
      Math.sin(p * 3) * (0.09 + 0.14 * pluck) +
      Math.sin(p * 4) * (0.04 * pluck);
    const attack = Math.min(1, t / 0.006);
    const release = t > dur ? Math.max(0, 1 - (t - dur) / 0.055) : Math.exp(-t * 2.2);
    out[i] = wave * attack * release * vel;
  }
  biquadFilter(out, 'lp', 760, 0.9);
  return out;
}

// Warm wooden marimba / vibraphone (joyful bright arcade melody)
function synthMarimba(midi, dur = 0.55, vel = 0.75) {
  const freq = midiToFreq(midi);
  const len = Math.round(dur * SR);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f1 = Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 6.5);
    const f4 = Math.sin(2 * Math.PI * freq * 3.98 * t) * Math.exp(-t * 24) * 0.24;
    const f9 = Math.sin(2 * Math.PI * freq * 9.2 * t) * Math.exp(-t * 55) * 0.07;
    const mallet = noise() * Math.exp(-t * 220) * 0.18;
    const att = Math.min(1, t / 0.0025);
    out[i] = (f1 + f4 + f9 + mallet) * att * vel;
  }
  biquadFilter(out, 'lp', 6800, 0.7);
  return out;
}

// Silky Rhodes electric piano
function synthRhodes(midi, dur = 1.0, vel = 0.55) {
  const freq = midiToFreq(midi);
  const len = Math.round((dur + 0.15) * SR);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const trem = 0.92 + 0.08 * Math.sin(2 * Math.PI * 4.5 * t);
    const body = Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 1.9);
    const h2 = Math.sin(2 * Math.PI * freq * 2 * t) * Math.exp(-t * 3.8) * 0.22;
    const tine = Math.sin(2 * Math.PI * freq * 7 * t) * Math.exp(-t * 28) * 0.12;
    const att = Math.min(1, t / 0.006);
    const rel = t > dur ? Math.max(0, 1 - (t - dur) / 0.14) : 1;
    out[i] = (body + h2 + tine) * trem * att * rel * vel;
  }
  biquadFilter(out, 'lp', 3400, 0.7);
  return out;
}

// Heroic layered warm brass section
function synthBrass(midi, dur = 0.65, vel = 0.75) {
  const baseFreq = midiToFreq(midi);
  const len = Math.round((dur + 0.12) * SR);
  const out = new Float32Array(len);
  const detunes = [-0.0055, -0.0018, 0.0021, 0.0058];
  const phases = new Float64Array(detunes.length);

  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const att = Math.min(1, t / 0.042);
    const swell = 0.85 + 0.15 * Math.min(1, t / 0.16);
    const rel = t > dur ? Math.max(0, 1 - (t - dur) / 0.11) : 1;
    const vib = 1 + 0.003 * Math.sin(2 * Math.PI * 5.2 * t) * Math.min(1, t / 0.2);

    let sum = 0;
    for (let v = 0; v < detunes.length; v++) {
      const f = baseFreq * (1 + detunes[v]) * vib;
      phases[v] += (2 * Math.PI * f) / SR;
      const p = phases[v];
      // Warm brass harmonic spectrum (band-limited additive, zero harsh aliasing!)
      sum +=
        Math.sin(p) * 0.42 +
        Math.sin(p * 2) * 0.34 +
        Math.sin(p * 3) * 0.24 * swell +
        Math.sin(p * 4) * 0.15 * swell +
        Math.sin(p * 5) * 0.09 * swell +
        Math.sin(p * 6) * 0.05 * swell;
    }
    out[i] = (sum / detunes.length) * att * rel * vel;
  }
  biquadFilter(out, 'lp', 2800, 0.9);
  biquadFilter(out, 'peaking', 950, 1.2, 3.2);
  return out;
}

// Sparkling glockenspiel / rescue bell
function synthBell(midi, dur = 0.9, vel = 0.6) {
  const f = midiToFreq(midi);
  const len = Math.round(dur * SR);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const s =
      Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 3.8) * 0.65 +
      Math.sin(2 * Math.PI * f * 2.756 * t) * Math.exp(-t * 9.0) * 0.22 +
      Math.sin(2 * Math.PI * f * 5.404 * t) * Math.exp(-t * 16.0) * 0.08;
    const att = Math.min(1, t / 0.002);
    out[i] = s * att * vel;
  }
  return out;
}

// ============================================================================
// 1. ADAPTIVE STUDIO SOUNDTRACK (8 Bars @ 124 BPM = 15.48387s seamless loop)
// ============================================================================

function buildMusicLoops() {
  const bpm = 124;
  const beatSec = 60 / bpm;
  const totalBeats = 32; // 8 bars of 4/4
  const loopSec = totalBeats * beatSec;
  const baseMix = createStereo(loopSec);
  const heroMix = createStereo(loopSec);

  const b2s = (beat) => Math.round(beat * beatSec * SR);

  // Chords in G Major (2 beats per chord change where needed, 16 half-bars)
  const chords = [
    // Bar 1-2: G | D | Em7 | Cadd9
    { beat: 0, root: 43, notes: [55, 59, 62, 67, 71] },
    { beat: 2, root: 50, notes: [50, 57, 62, 66, 69] },
    { beat: 4, root: 40, notes: [52, 59, 62, 67, 71] },
    { beat: 6, root: 48, notes: [48, 55, 60, 62, 67] },
    // Bar 3-4: G | Cadd9 | Am7 | D7
    { beat: 8, root: 43, notes: [55, 59, 62, 67, 71] },
    { beat: 10, root: 48, notes: [48, 55, 60, 62, 67] },
    { beat: 12, root: 45, notes: [52, 57, 60, 64, 67] },
    { beat: 14, root: 50, notes: [50, 57, 60, 66, 69] },
    // Bar 5-6: Em7 | Cadd9 | G | D
    { beat: 16, root: 40, notes: [52, 59, 62, 67, 71] },
    { beat: 18, root: 48, notes: [48, 55, 60, 62, 67] },
    { beat: 20, root: 43, notes: [55, 59, 62, 67, 71] },
    { beat: 22, root: 50, notes: [50, 57, 62, 66, 69] },
    // Bar 7-8: Cadd9 | G/B | Am7 | D7 turnaround
    { beat: 24, root: 48, notes: [48, 55, 60, 62, 67] },
    { beat: 26, root: 47, notes: [55, 59, 62, 67, 71] },
    { beat: 28, root: 45, notes: [52, 57, 60, 64, 67] },
    { beat: 30, root: 50, notes: [50, 57, 60, 66, 69] },
  ];

  // Pre-render drum hits
  const kick = synthKick(0.92);
  const snare = synthSnare(0.75);
  const clap = synthClap(0.6);
  const hhClosed = synthHiHat(false, 0.42);
  const hhSoft = synthHiHat(false, 0.24);
  const hhOpen = synthHiHat(true, 0.35);
  const crash = synthCrash(0.45);

  // Drums (bouncy upbeat modern pop-rock groove)
  for (let bar = 0; bar < 8; bar++) {
    const bb = bar * 4;
    // Kick on 1, 2.5, 3 (and playful syncopation on bar 4/8)
    addMonoPanned(baseMix, kick, b2s(bb + 0), 0.72, 0, true);
    addMonoPanned(baseMix, kick, b2s(bb + 1.5), 0.48, 0, true);
    addMonoPanned(baseMix, kick, b2s(bb + 2), 0.65, 0, true);
    if (bar % 2 === 1) {
      addMonoPanned(baseMix, kick, b2s(bb + 3.5), 0.45, 0, true);
    }
    // Snare on 2 & 4
    addMonoPanned(baseMix, snare, b2s(bb + 1), 0.56, 0.05, true);
    addMonoPanned(baseMix, snare, b2s(bb + 3), 0.6, 0.05, true);
    if (bar === 7) {
      // Fun little turnaround snare fill on end of bar 8
      addMonoPanned(baseMix, snare, b2s(bb + 3.5), 0.45, -0.1, true);
      addMonoPanned(baseMix, snare, b2s(bb + 3.75), 0.52, 0.1, true);
    }

    // Hero layer adds handclaps + driving crash on bar 1 & 5
    addMonoPanned(heroMix, clap, b2s(bb + 1), 0.46, -0.25, true);
    addMonoPanned(heroMix, clap, b2s(bb + 3), 0.48, 0.25, true);
    if (bar === 0 || bar === 4) {
      addMonoPanned(heroMix, crash, b2s(bb), 0.38, 0.25, true);
    }

    // 8th-note groove hi-hats
    for (let e = 0; e < 8; e++) {
      const t = bb + e * 0.5;
      const isOpen = e === 7 && bar % 2 === 1;
      const hat = isOpen ? hhOpen : e % 2 === 0 ? hhClosed : hhSoft;
      addMonoPanned(baseMix, hat, b2s(t), 0.52, 0.28, true);
    }
  }

  // Acoustic guitar / ukulele strums + Rhodes pads + bouncy Electric Bass
  for (const ch of chords) {
    // Strum pattern over 2 beats: Down (0), Up (0.75), Down (1.0), Up (1.5)
    const strums = [
      { off: 0, dir: 1, vel: 0.48, dur: 0.55 },
      { off: 0.75, dir: -1, vel: 0.34, dur: 0.32 },
      { off: 1.0, dir: 1, vel: 0.42, dur: 0.42 },
      { off: 1.5, dir: -1, vel: 0.36, dur: 0.36 },
    ];
    for (const st of strums) {
      const notes = st.dir > 0 ? ch.notes : [...ch.notes].reverse();
      notes.forEach((m, idx) => {
        const s = synthPluckedString(midiToFreq(m), st.dur, 0.6, st.vel / 2.2);
        const strumDelay = Math.round(idx * 0.01 * SR);
        addMonoPanned(baseMix, s, b2s(ch.beat + st.off) + strumDelay, 0.48, -0.32 + idx * 0.05, true);
      });
    }

    // Warm Rhodes chord cushion
    ch.notes.slice(0, 4).forEach((m, idx) => {
      const rh = synthRhodes(m, beatSec * 1.85, 0.22);
      addMonoPanned(baseMix, rh, b2s(ch.beat), 0.46, idx % 2 === 0 ? -0.38 : 0.38, true);
    });

    // Bouncy pop-rock bassline (root, octave pop, fifth walk)
    const b1 = synthBass(ch.root, beatSec * 0.8, 0.82);
    const b2 = synthBass(ch.root + 12, beatSec * 0.35, 0.62);
    const b3 = synthBass(ch.root + 7, beatSec * 0.5, 0.72);
    addMonoPanned(baseMix, b1, b2s(ch.beat), 0.62, 0, true);
    addMonoPanned(baseMix, b2, b2s(ch.beat + 1.0), 0.48, 0, true);
    addMonoPanned(baseMix, b3, b2s(ch.beat + 1.5), 0.56, 0, true);
  }

  // Cheerful Marimba Melody on Base Mix (catchy, sunny, Adventure Bay vibe!)
  const melody = [
    // Bar 1-2
    [0, 74, 0.5], [0.5, 76, 0.5], [1.0, 79, 0.75], [2.0, 78, 0.5], [2.5, 74, 0.75],
    [4.0, 76, 0.5], [4.5, 79, 0.5], [5.0, 83, 0.75], [6.0, 79, 0.5], [6.5, 76, 0.75],
    // Bar 3-4
    [8.0, 74, 0.5], [8.5, 76, 0.5], [9.0, 79, 0.75], [10.0, 81, 0.5], [10.5, 79, 0.5], [11.0, 76, 0.5],
    [12.0, 76, 0.5], [12.5, 74, 0.5], [13.0, 72, 0.5], [14.0, 74, 1.2],
    // Bar 5-6
    [16.0, 79, 0.5], [16.5, 83, 0.5], [17.0, 86, 0.75], [18.0, 84, 0.5], [18.5, 81, 0.75],
    [20.0, 79, 0.5], [20.5, 76, 0.5], [21.0, 79, 0.75], [22.0, 78, 0.75], [23.0, 74, 0.5],
    // Bar 7-8
    [24.0, 76, 0.5], [24.5, 79, 0.5], [25.0, 84, 0.75], [26.0, 83, 0.5], [26.5, 79, 0.75],
    [28.0, 81, 0.5], [28.5, 79, 0.5], [29.0, 76, 0.5], [30.0, 78, 0.5], [30.5, 81, 0.5], [31.0, 79, 0.75],
  ];
  for (const [beat, midi, durB] of melody) {
    const m = synthMarimba(midi, durB * beatSec * 1.15, 0.52);
    addMonoPanned(baseMix, m, b2s(beat), 0.55, 0.18, true);
  }

  // Heroic Brass Hooks + Sparkling Bells on Hero Overlay Stem (for Missions & Multiball!)
  const brassHits = [
    [0, [67, 71, 74], 0.8],
    [1.5, [67, 71, 74], 0.45],
    [2.0, [66, 69, 74], 0.9],
    [4.0, [67, 71, 76], 0.8],
    [6.0, [67, 72, 76], 1.1],
    [8.0, [67, 71, 79], 0.9],
    [10.0, [67, 72, 76], 0.9],
    [12.0, [64, 69, 72], 0.8],
    [14.0, [66, 69, 74], 1.2],
    [16.0, [71, 76, 79], 0.9],
    [18.0, [72, 76, 79], 0.9],
    [20.0, [71, 74, 79], 0.8],
    [22.0, [69, 74, 78], 1.0],
    [24.0, [72, 76, 79], 0.8],
    [26.0, [71, 74, 79], 0.8],
    [28.0, [69, 72, 76], 0.7],
    [30.0, [69, 74, 78], 0.6],
    [31.0, [71, 74, 79], 0.75],
  ];
  for (const [beat, notes, durB] of brassHits) {
    notes.forEach((n, idx) => {
      const br = synthBrass(n, durB * beatSec, 0.32);
      addMonoPanned(heroMix, br, b2s(beat), 0.52, -0.35 + idx * 0.35, true);
    });
  }
  // Sparkling bell counter-arpeggio in Hero stem
  for (const [beat, midi] of melody) {
    const bell = synthBell(midi + 12, 0.45, 0.25);
    addMonoPanned(heroMix, bell, b2s(beat), 0.38, -0.22, true);
  }

  applyStereoReverb(baseMix, 0.16, 0.62, 0.48, true);
  applyStereoReverb(heroMix, 0.22, 0.68, 0.44, true);
  masterStereo(baseMix, 0.84, 1.15);
  masterStereo(heroMix, 0.82, 1.15);

  writeAudioMP3(baseMix, 'music-base.mp3', '160k');
  writeAudioMP3(heroMix, 'music-hero.mp3', '160k');
}

// ============================================================================
// 2. AUTHENTIC PINBALL MECHANICAL FOLEY & EXPRESSIVE THEME SFX
// ============================================================================

function buildSFX() {
  // 1. Flipper Up: crisp electromagnetic solenoid ka-THWACK + wooden cabinet resonance
  {
    const s = createStereo(0.16);
    const mono = new Float32Array(s.len);
    let p = 0;
    for (let i = 0; i < s.len; i++) {
      const t = i / SR;
      const f = 92 + 190 * Math.exp(-t * 85);
      p += (2 * Math.PI * f) / SR;
      const thump = Math.sin(p) * Math.exp(-t * 42) * 0.9;
      const clack = noise() * Math.exp(-t * 140) * 0.8;
      // Second mechanical stop-click 18ms later
      const t2 = t - 0.018;
      const stopClick = t2 > 0 ? (Math.sin(2 * Math.PI * 1450 * t2) * 0.4 + noise() * 0.5) * Math.exp(-t2 * 180) : 0;
      mono[i] = thump + clack + stopClick;
    }
    biquadFilter(mono, 'lp', 4200, 0.8);
    biquadFilter(mono, 'peaking', 220, 1.1, 4);
    addMonoPanned(s, mono, 0, 1, 0);
    applyStereoReverb(s, 0.1, 0.45, 0.6);
    masterStereo(s, 0.9, 1.25);
    writeAudioMP3(s, 'flipper-up.mp3', '128k');
  }

  // 2. Flipper Down: soft mechanical cushion return clack
  {
    const s = createStereo(0.11);
    const mono = new Float32Array(s.len);
    for (let i = 0; i < s.len; i++) {
      const t = i / SR;
      const thud = Math.sin(2 * Math.PI * 135 * t) * Math.exp(-t * 62) * 0.55;
      const tick = noise() * Math.exp(-t * 180) * 0.35;
      mono[i] = thud + tick;
    }
    biquadFilter(mono, 'lp', 2400, 0.7);
    addMonoPanned(s, mono, 0, 1, 0);
    masterStereo(s, 0.65, 1.1);
    writeAudioMP3(s, 'flipper-down.mp3', '128k');
  }

  // 3. Pop Bumpers 1..5 (G Major Pentatonic: G5, A5, B5, D6, E6)
  // Real electromagnetic thump + warm tuned marimba-bell chime!
  const bumperNotes = [79, 81, 83, 86, 88];
  bumperNotes.forEach((midi, idx) => {
    const s = createStereo(0.45);
    const thump = new Float32Array(Math.round(0.14 * SR));
    let p = 0;
    for (let i = 0; i < thump.length; i++) {
      const t = i / SR;
      p += (2 * Math.PI * (78 + 180 * Math.exp(-t * 60))) / SR;
      thump[i] = (Math.sin(p) * 0.95 + noise() * Math.exp(-t * 110) * 0.5) * Math.exp(-t * 32);
    }
    biquadFilter(thump, 'lp', 1800, 0.8);
    const chime = synthMarimba(midi, 0.38, 0.72);
    const bell = synthBell(midi, 0.42, 0.35);
    addMonoPanned(s, thump, 0, 0.95, 0);
    addMonoPanned(s, chime, 0, 0.82, -0.1);
    addMonoPanned(s, bell, 0, 0.55, 0.15);
    applyStereoReverb(s, 0.18, 0.58, 0.5);
    masterStereo(s, 0.92, 1.2);
    writeAudioMP3(s, `bumper-${idx + 1}.mp3`, '128k');
  });

  // 4. Slingshot: snappy rubber kick + quick solenoid snap
  {
    const s = createStereo(0.2);
    const mono = new Float32Array(s.len);
    let p = 0;
    for (let i = 0; i < s.len; i++) {
      const t = i / SR;
      const f = 140 + 260 * Math.exp(-t * 32);
      p += (2 * Math.PI * f) / SR;
      mono[i] = (Math.sin(p) * 0.85 + Math.sin(p * 2.1) * 0.25 + noise() * Math.exp(-t * 120) * 0.45) * Math.exp(-t * 24);
    }
    biquadFilter(mono, 'lp', 3400, 0.9);
    addMonoPanned(s, mono, 0, 1, 0);
    applyStereoReverb(s, 0.12, 0.5, 0.5);
    masterStereo(s, 0.88, 1.2);
    writeAudioMP3(s, 'slingshot.mp3', '128k');
  }

  // 5. Plunger Launch: coiled metal spring release + zippy rail launch
  {
    const s = createStereo(0.55);
    const spring = new Float32Array(s.len);
    let p = 0;
    for (let i = 0; i < s.len; i++) {
      const t = i / SR;
      const f = 185 + 220 * Math.exp(-t * 8) * Math.sin(2 * Math.PI * 19 * t);
      p += (2 * Math.PI * Math.max(80, f)) / SR;
      const coil = (Math.sin(p) * 0.5 + Math.sin(p * 2.7) * 0.25) * Math.exp(-t * 9.5);
      const whoosh = noise() * Math.sin(Math.min(Math.PI, t * Math.PI / 0.35)) * Math.exp(-t * 4.5) * 0.4;
      const strike = Math.sin(2 * Math.PI * 130 * t) * Math.exp(-t * 45) * 0.85;
      spring[i] = coil + whoosh + strike;
    }
    biquadFilter(spring, 'lp', 4600, 0.8);
    addMonoPanned(s, spring, 0, 1, 0.2);
    const sparkle = synthBell(86, 0.35, 0.3);
    addMonoPanned(s, sparkle, Math.round(0.04 * SR), 0.5, 0.2);
    applyStereoReverb(s, 0.16, 0.55, 0.5);
    masterStereo(s, 0.9, 1.15);
    writeAudioMP3(s, 'plunger-launch.mp3', '128k');
  }

  // 6. Drop Target: crisp tactile knock + bright uplifting chord chime
  {
    const s = createStereo(0.42);
    const knock = new Float32Array(Math.round(0.1 * SR));
    for (let i = 0; i < knock.length; i++) {
      const t = i / SR;
      knock[i] = (Math.sin(2 * Math.PI * 320 * t) * 0.7 + noise() * 0.5) * Math.exp(-t * 58);
    }
    biquadFilter(knock, 'lp', 2800, 0.8);
    addMonoPanned(s, knock, 0, 0.9, 0);
    addMonoPanned(s, synthMarimba(83, 0.32, 0.7), 0, 0.75, -0.2);
    addMonoPanned(s, synthBell(91, 0.38, 0.45), Math.round(0.03 * SR), 0.6, 0.2);
    applyStereoReverb(s, 0.2, 0.6, 0.45);
    masterStereo(s, 0.9, 1.15);
    writeAudioMP3(s, 'drop-target.mp3', '128k');
  }

  // 7. Lookout Tower Spiral Ramp Whoosh + Sparkling Slide Arpeggio
  {
    const s = createStereo(1.35);
    const whoosh = new Float32Array(s.len);
    for (let i = 0; i < s.len; i++) {
      const t = i / SR;
      const env = Math.sin(Math.min(Math.PI, (t / 1.2) * Math.PI)) * 0.5;
      whoosh[i] = noise() * env;
    }
    biquadFilter(whoosh, 'bp', 950, 1.4);
    addMonoPanned(s, whoosh, 0, 0.65, 0);
    // Ascending sparkling marimba/bell run as ball zips up and around the Lookout Tower!
    const run = [74, 76, 79, 81, 83, 86, 88, 91];
    run.forEach((m, i) => {
      const off = Math.round(i * 0.11 * SR);
      const pan = -0.6 + (i / (run.length - 1)) * 1.2;
      addMonoPanned(s, synthMarimba(m, 0.35, 0.55), off, 0.7, pan);
      addMonoPanned(s, synthBell(m, 0.45, 0.35), off, 0.55, pan);
    });
    applyStereoReverb(s, 0.24, 0.68, 0.4);
    masterStereo(s, 0.9, 1.15);
    writeAudioMP3(s, 'ramp-whoosh.mp3', '128k');
  }

  // 8. Helicopter Spinner Tick
  {
    const s = createStereo(0.075);
    const mono = new Float32Array(s.len);
    for (let i = 0; i < s.len; i++) {
      const t = i / SR;
      mono[i] = (Math.sin(2 * Math.PI * 1950 * t) * 0.45 + Math.sin(2 * Math.PI * 820 * t) * 0.35 + noise() * 0.2) * Math.exp(-t * 95);
    }
    biquadFilter(mono, 'hp', 400, 0.7);
    addMonoPanned(s, mono, 0, 0.85, 0);
    masterStereo(s, 0.78, 1.1);
    writeAudioMP3(s, 'spinner-tick.mp3', '128k');
  }

  // 9. Happy Puppy Double Bark ("Arf! Arf!") — warm formant vocal synthesis
  {
    const s = createStereo(0.55);
    function makeBark(startSec, pitchScale, pan) {
      const dur = 0.17;
      const len = Math.round(dur * SR);
      const raw = new Float32Array(len);
      let phase = 0;
      for (let i = 0; i < len; i++) {
        const t = i / SR;
        const u = t / dur;
        // Friendly upbeat upward-then-down pitch arch
        const f0 = (260 + 210 * Math.sin(u * Math.PI) - 90 * u) * pitchScale;
        phase += (2 * Math.PI * f0) / SR;
        // Soft glottal pulse (bandlimited)
        const glottal =
          Math.sin(phase) * 0.55 +
          Math.sin(phase * 2) * 0.38 +
          Math.sin(phase * 3) * 0.26 +
          Math.sin(phase * 4) * 0.16 +
          Math.sin(phase * 5) * 0.08 +
          noise() * 0.08;
        const env = Math.min(1, u / 0.12) * Math.pow(Math.max(0, 1 - u), 1.45);
        raw[i] = glottal * env;
      }
      // Formant shaping for warm cute puppy "arf"
      const f1 = new Float32Array(raw);
      const f2 = new Float32Array(raw);
      biquadFilter(f1, 'bp', 760 * pitchScale, 2.2);
      biquadFilter(f2, 'bp', 1480 * pitchScale, 2.8);
      const out = new Float32Array(len);
      for (let i = 0; i < len; i++) out[i] = f1[i] * 1.1 + f2[i] * 0.65;
      addMonoPanned(s, out, Math.round(startSec * SR), 1.0, pan);
    }
    makeBark(0.01, 1.0, -0.15);
    makeBark(0.21, 1.12, 0.15);
    applyStereoReverb(s, 0.16, 0.5, 0.55);
    masterStereo(s, 0.88, 1.15);
    writeAudioMP3(s, 'pup-bark.mp3', '128k');
  }

  // 10. Rescue Complete Fanfare (Heroic brass + marimba + crash cymbal!)
  {
    const s = createStereo(2.4);
    // Triumphant G major fanfare: D5 -> G5 -> A5 -> B5 -> D6!
    const notes = [
      { t: 0.0, chord: [62, 67, 74], dur: 0.18 },
      { t: 0.18, chord: [67, 71, 79], dur: 0.18 },
      { t: 0.36, chord: [69, 74, 81], dur: 0.18 },
      { t: 0.54, chord: [71, 74, 83], dur: 0.28 },
      { t: 0.84, chord: [67, 74, 79, 86], dur: 1.25 },
    ];
    for (const n of notes) {
      const off = Math.round(n.t * SR);
      n.chord.forEach((m, idx) => {
        const pan = -0.45 + (idx / Math.max(1, n.chord.length - 1)) * 0.9;
        addMonoPanned(s, synthBrass(m, n.dur, 0.45), off, 0.72, pan);
        addMonoPanned(s, synthMarimba(m, n.dur + 0.15, 0.45), off, 0.6, -pan * 0.5);
        addMonoPanned(s, synthBell(m + 12, n.dur + 0.35, 0.25), off, 0.42, pan * 0.7);
      });
    }
    addMonoPanned(s, synthKick(0.9), Math.round(0.84 * SR), 0.75, 0);
    addMonoPanned(s, synthCrash(0.65), Math.round(0.84 * SR), 0.6, 0.15);
    applyStereoReverb(s, 0.28, 0.72, 0.4);
    masterStereo(s, 0.94, 1.2);
    writeAudioMP3(s, 'rescue-fanfare.mp3', '160k');
  }

  // 11. Multiball Horn & Party Burst
  {
    const s = createStereo(1.65);
    const chords = [
      { t: 0.0, notes: [67, 71, 74, 79], dur: 0.22 },
      { t: 0.24, notes: [69, 73, 76, 81], dur: 0.22 },
      { t: 0.48, notes: [71, 74, 79, 83, 86], dur: 0.95 },
    ];
    for (const c of chords) {
      c.notes.forEach((m, i) => {
        const pan = -0.5 + (i / (c.notes.length - 1)) * 1.0;
        addMonoPanned(s, synthBrass(m, c.dur, 0.44), Math.round(c.t * SR), 0.68, pan);
        addMonoPanned(s, synthBell(m + 12, c.dur + 0.2, 0.28), Math.round(c.t * SR), 0.45, -pan);
      });
    }
    addMonoPanned(s, synthCrash(0.55), Math.round(0.48 * SR), 0.55, 0);
    applyStereoReverb(s, 0.26, 0.7, 0.42);
    masterStereo(s, 0.93, 1.2);
    writeAudioMP3(s, 'multiball-horn.mp3', '160k');
  }

  // 12. Ball Save (Skye's Helicopter Swoop + Magical Rescue Chime!)
  {
    const s = createStereo(1.3);
    const rotor = new Float32Array(s.len);
    for (let i = 0; i < s.len; i++) {
      const t = i / SR;
      const blade = 0.5 + 0.5 * Math.sin(2 * Math.PI * 16 * t);
      const env = Math.sin(Math.min(Math.PI, (t / 1.15) * Math.PI));
      rotor[i] = (noise() * 0.4 + Math.sin(2 * Math.PI * 120 * t) * 0.35) * blade * env * 0.55;
    }
    biquadFilter(rotor, 'lp', 900, 0.8);
    addMonoPanned(s, rotor, 0, 0.7, 0);
    [74, 79, 83, 86, 91].forEach((m, i) => {
      addMonoPanned(s, synthBell(m, 0.55, 0.52), Math.round((0.12 + i * 0.09) * SR), 0.75, -0.4 + i * 0.2);
    });
    applyStereoReverb(s, 0.24, 0.65, 0.42);
    masterStereo(s, 0.9, 1.15);
    writeAudioMP3(s, 'ball-save.mp3', '128k');
  }

  // 13. Gentle Drain (Playful warm marimba descend — never harsh or sad!)
  {
    const s = createStereo(0.75);
    [76, 74, 71, 67].forEach((m, i) => {
      addMonoPanned(s, synthMarimba(m, 0.34, 0.6), Math.round(i * 0.11 * SR), 0.75, 0.2 - i * 0.13);
    });
    applyStereoReverb(s, 0.2, 0.58, 0.5);
    masterStereo(s, 0.82, 1.1);
    writeAudioMP3(s, 'drain-gentle.mp3', '128k');
  }

  // 14. Badge Unlock Sparkle
  {
    const s = createStereo(1.35);
    const notes = [74, 79, 83, 86, 91, 95];
    notes.forEach((m, i) => {
      const off = Math.round(i * 0.075 * SR);
      const pan = -0.5 + (i / (notes.length - 1)) * 1.0;
      addMonoPanned(s, synthBell(m, 0.75, 0.5), off, 0.7, pan);
      addMonoPanned(s, synthMarimba(m - 12, 0.5, 0.45), off, 0.55, -pan * 0.6);
    });
    applyStereoReverb(s, 0.28, 0.72, 0.38);
    masterStereo(s, 0.9, 1.15);
    writeAudioMP3(s, 'badge-unlock.mp3', '128k');
  }

  // 15. Pup Power Activate
  {
    const s = createStereo(0.95);
    const swoosh = new Float32Array(Math.round(0.45 * SR));
    for (let i = 0; i < swoosh.length; i++) {
      const t = i / SR;
      swoosh[i] = noise() * Math.sin((t / 0.45) * Math.PI) * 0.55;
    }
    biquadFilter(swoosh, 'bp', 1400, 1.3);
    addMonoPanned(s, swoosh, 0, 0.7, 0);
    [67, 74, 79, 83].forEach((m, i) => {
      addMonoPanned(s, synthBrass(m, 0.6, 0.45), Math.round(0.08 * SR), 0.7, -0.45 + i * 0.3);
      addMonoPanned(s, synthBell(m + 12, 0.7, 0.35), Math.round((0.1 + i * 0.05) * SR), 0.55, 0.45 - i * 0.3);
    });
    applyStereoReverb(s, 0.24, 0.65, 0.42);
    masterStereo(s, 0.92, 1.18);
    writeAudioMP3(s, 'power-activate.mp3', '128k');
  }

  // 16. Wall / Rail Tap (subtle realistic steel ball tock on wood/acrylic)
  {
    const s = createStereo(0.08);
    const mono = new Float32Array(s.len);
    for (let i = 0; i < s.len; i++) {
      const t = i / SR;
      mono[i] = (Math.sin(2 * Math.PI * 680 * t) * 0.55 + Math.sin(2 * Math.PI * 1420 * t) * 0.3 + noise() * 0.25) * Math.exp(-t * 115);
    }
    biquadFilter(mono, 'lp', 2800, 0.8);
    addMonoPanned(s, mono, 0, 0.8, 0);
    masterStereo(s, 0.72, 1.1);
    writeAudioMP3(s, 'wall-tap.mp3', '128k');
  }
}

console.log('Synthesizing studio-mastered Paw Patrol Pinball audio...');
buildMusicLoops();
buildSFX();
console.log('All audio assets generated successfully!');
