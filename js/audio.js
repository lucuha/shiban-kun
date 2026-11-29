// 発音（カープラス・ストロング法の撥弦音）と、マイクからの音高検出
import { midiToFreq, freqToMidiFloat } from './theory.js';

let ctx = null;
let master = null;
const bufferCache = new Map();

export function getCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.6;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp);
    comp.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function setVolume(v) {
  getCtx();
  master.gain.value = v;
}

function pluckBuffer(midi) {
  if (bufferCache.has(midi)) return bufferCache.get(midi);
  const ac = getCtx();
  const sr = ac.sampleRate;
  const freq = midiToFreq(midi);
  const len = Math.floor(sr * 2.2);
  const buf = ac.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  const period = sr / freq;
  const n = Math.max(2, Math.floor(period));
  const frac = period - n;
  const ring = new Float32Array(n + 1);
  // 励起: 少しローパスをかけたノイズ
  let prev = 0;
  for (let i = 0; i < ring.length; i++) {
    const w = Math.random() * 2 - 1;
    prev = prev * 0.5 + w * 0.5;
    ring[i] = prev;
  }
  // 低音ほど減衰をゆっくりにする
  const decay = 0.996 + Math.min(0.0035, (60 - Math.min(60, midi - 24)) * 0.00005);
  let idx = 0;
  for (let i = 0; i < len; i++) {
    const a = ring[idx];
    const nextIdx = (idx + 1) % ring.length;
    const b = ring[nextIdx];
    const v = a * (1 - frac) + b * frac;
    out[i] = a;
    ring[idx] = decay * 0.5 * (a + v);
    idx = nextIdx;
  }
  // 頭のクリックを抑え、終わりをフェードアウト
  const fadeIn = Math.floor(sr * 0.002);
  for (let i = 0; i < fadeIn; i++) out[i] *= i / fadeIn;
  const fadeOut = Math.floor(sr * 0.3);
  for (let i = 0; i < fadeOut; i++) out[len - 1 - i] *= i / fadeOut;
  bufferCache.set(midi, buf);
  return buf;
}

export function playNote(midi, when = 0, gain = 0.8) {
  const ac = getCtx();
  const src = ac.createBufferSource();
  src.buffer = pluckBuffer(midi);
  const g = ac.createGain();
  g.gain.value = gain;
  const tone = ac.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 5000;
  src.connect(tone);
  tone.connect(g);
  g.connect(master);
  src.start(ac.currentTime + when);
}

export function playSequence(midis, step = 0.25) {
  midis.forEach((m, i) => playNote(m, i * step));
}

export function strum(midis, spread = 0.03) {
  midis.forEach((m, i) => playNote(m, i * spread, 0.6));
}

// ---- 音高検出 ----
let micStream = null;
let analyser = null;
let rafId = 0;
let pitchMinFreq = 60;

export function setPitchMinFreq(minFreq) {
  pitchMinFreq = Math.max(20, Math.min(60, minFreq));
  if (analyser) analyser.fftSize = pitchMinFreq < 45 ? 8192 : 4096;
}

// minFreq: 検出する最低周波数。多弦ギターの低音弦に合わせて下げる
export async function startPitch(onPitch, { minFreq = 60 } = {}) {
  pitchMinFreq = Math.max(20, Math.min(60, minFreq));
  const ac = getCtx();
  micStream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const src = ac.createMediaStreamSource(micStream);
  analyser = ac.createAnalyser();
  // 低い音ほど1周期が長いので、解析する窓を広げる
  analyser.fftSize = pitchMinFreq < 45 ? 8192 : 4096;
  src.connect(analyser);
  let data = new Float32Array(analyser.fftSize);
  let frame = 0;
  const loop = () => {
    rafId = requestAnimationFrame(loop);
    // 低音まで見るときは計算が重いので1フレームおきに解析する
    if (pitchMinFreq < 45 && (frame++ & 1)) return;
    if (data.length !== analyser.fftSize) data = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(data);
    const freq = detectPitch(data, ac.sampleRate);
    if (freq > 0) {
      const mf = freqToMidiFloat(freq);
      const midi = Math.round(mf);
      onPitch({ freq, midi, cents: Math.round((mf - midi) * 100) });
    } else {
      onPitch(null);
    }
  };
  loop();
}

export function stopPitch() {
  cancelAnimationFrame(rafId);
  if (micStream) micStream.getTracks().forEach((t) => t.stop());
  micStream = null;
  analyser = null;
}

export function isListening() {
  return !!micStream;
}

// 正規化した自己相関（McLeod法を簡略化）で基本周波数を求める
function detectPitch(buf, sr) {
  const size = buf.length;
  let rms = 0;
  for (let i = 0; i < size; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / size);
  if (rms < 0.01) return -1;

  const minLag = Math.floor(sr / 1200);
  const maxLag = Math.min(Math.floor(sr / pitchMinFreq), Math.floor(size / 2) - 2);
  const nsdf = new Float32Array(maxLag + 1);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let acf = 0;
    let m = 0;
    for (let i = 0; i < size - lag; i++) {
      acf += buf[i] * buf[i + lag];
      m += buf[i] * buf[i] + buf[i + lag] * buf[i + lag];
    }
    nsdf[lag] = m > 0 ? (2 * acf) / m : 0;
  }
  // 最初に閾値を超えた山を採用（オクターブ上の誤検出を防ぐ）
  let best = -1;
  let globalMax = 0;
  for (let lag = minLag; lag <= maxLag; lag++) globalMax = Math.max(globalMax, nsdf[lag]);
  if (globalMax < 0.6) return -1;
  const threshold = globalMax * 0.9;
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    if (nsdf[lag] > threshold && nsdf[lag] >= nsdf[lag - 1] && nsdf[lag] >= nsdf[lag + 1]) {
      best = lag;
      break;
    }
  }
  if (best < 0) return -1;
  // 放物線補間
  const a = nsdf[best - 1];
  const b = nsdf[best];
  const c = nsdf[best + 1];
  const denom = a - 2 * b + c;
  const shift = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
  return sr / (best + shift);
}
