/**
 * Cosmic Sound Effects & Acoustic Interstellar Scoring-Hall Audio Engine
 * Pure procedural Web Audio API synthesis with:
 * - Physical-modeled felt piano (3 detuned unison strings, dynamic low-pass string decay, wool felt transient)
 * - Cached 2.8s stereo cathedral ConvolverNode reverb (Temple Church acoustics)
 * - Multi-rank (8' + 4') breathing sine pipe-organ swells above 135Hz HPF (zero speaker buzz)
 * - Expressive human rubato timing & dynamic phrasing curve
 * - Shared -4dB DynamicsCompressorNode + calibrated auto-ducking
 */

// --- Persistent Master Volume & Mute Preferences ---
export interface AudioPrefs {
  volume: number; // 0.0 to 1.0
  isMuted: boolean;
}

export const AUDIO_PREFS_STORAGE_KEY = 'enactus_space_audio_prefs_v1';

function readStoredPrefs(): AudioPrefs {
  if (typeof window === 'undefined') {
    return { volume: 0.85, isMuted: false };
  }
  try {
    const raw = localStorage.getItem(AUDIO_PREFS_STORAGE_KEY);
    if (!raw) return { volume: 0.85, isMuted: false };
    const parsed = JSON.parse(raw);
    const volume =
      typeof parsed?.volume === 'number' && !isNaN(parsed.volume)
        ? Math.max(0, Math.min(1, parsed.volume))
        : 0.85;
    const isMuted = Boolean(parsed?.isMuted);
    return { volume, isMuted };
  } catch {
    return { volume: 0.85, isMuted: false };
  }
}

function writeStoredPrefs(prefs: AudioPrefs) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(AUDIO_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or access errors
  }
}

let currentAudioPrefs: AudioPrefs = readStoredPrefs();
const DEFAULT_SERVER_PREFS: AudioPrefs = { volume: 0.85, isMuted: false };

type AudioPrefsListener = () => void;
const audioPrefsListeners = new Set<AudioPrefsListener>();

function notifyPrefsListeners() {
  audioPrefsListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore listener errors
    }
  });
}

function applyMasterVolumeGain(targetGain: number) {
  if (!sharedEngine) return;
  try {
    const { ctx, masterVolumeGain } = sharedEngine;
    const now = ctx.currentTime;
    masterVolumeGain.gain.cancelScheduledValues(now);
    // Smooth click-free exponential transition with 18ms time constant
    masterVolumeGain.gain.setTargetAtTime(targetGain, now, 0.018);
  } catch {
    // Ignore context errors
  }
}

export function getAudioPrefs(): AudioPrefs {
  return currentAudioPrefs;
}

export function getServerAudioPrefs(): AudioPrefs {
  return DEFAULT_SERVER_PREFS;
}

export function subscribeAudioPrefs(listener: AudioPrefsListener): () => void {
  audioPrefsListeners.add(listener);
  return () => {
    audioPrefsListeners.delete(listener);
  };
}

export function setMasterVolume(vol: number): void {
  const clamped = Math.max(0, Math.min(1, vol));
  let isMuted = currentAudioPrefs.isMuted;
  if (clamped === 0) {
    isMuted = true;
  } else if (isMuted && clamped > 0) {
    isMuted = false;
  }
  currentAudioPrefs = { volume: clamped, isMuted };
  writeStoredPrefs(currentAudioPrefs);
  const effectiveGain = currentAudioPrefs.isMuted ? 0 : currentAudioPrefs.volume;
  applyMasterVolumeGain(effectiveGain);
  notifyPrefsListeners();

  if (!currentAudioPrefs.isMuted && effectiveGain > 0) {
    const engine = getAudioEngine();
    if (engine && engine.ctx.state === "suspended") {
      engine.ctx.resume().catch(() => {});
    }
    if (!ambientInstance?.isActive && typeof window !== "undefined") {
      const isDashboard = window.location.pathname.startsWith('/dashboard');
      startSpaceAmbient(isDashboard ? 'portal' : 'login').catch(() => {});
    }
  } else if (ambientInstance?.isActive) {
    // Shut down ambient synthesis while muted/zero-volume to avoid idle Web Audio CPU usage
    stopSpaceAmbientInternal(true);
  }
}

export function setAudioMuted(muted: boolean): void {
  let volume = currentAudioPrefs.volume;
  if (!muted && volume === 0) {
    volume = 0.85;
  }
  currentAudioPrefs = { volume, isMuted: muted };
  writeStoredPrefs(currentAudioPrefs);
  const effectiveGain = currentAudioPrefs.isMuted ? 0 : currentAudioPrefs.volume;
  applyMasterVolumeGain(effectiveGain);
  notifyPrefsListeners();

  if (!muted && effectiveGain > 0) {
    const engine = getAudioEngine();
    if (engine && engine.ctx.state === "suspended") {
      engine.ctx.resume().catch(() => {});
    }
    if (!ambientInstance?.isActive && typeof window !== "undefined") {
      const isDashboard = window.location.pathname.startsWith('/dashboard');
      startSpaceAmbient(isDashboard ? 'portal' : 'login').catch(() => {});
    }
  } else if (ambientInstance?.isActive) {
    // Shut down ambient synthesis while muted to avoid idle Web Audio CPU usage
    stopSpaceAmbientInternal(true);
  }
}

export function toggleAudioMute(): boolean {
  setAudioMuted(!currentAudioPrefs.isMuted);
  return currentAudioPrefs.isMuted;
}

// --- Ambient mode: 'login' (bright, 2800Hz) | 'portal' (deep, 430Hz, quieter) ---
type AmbientMode = 'login' | 'portal';
let currentAmbientMode: AmbientMode = 'login';

function getNominalAmbientGain(mode: AmbientMode): number {
  return mode === 'portal' ? 0.105 : 0.22;
}

function getMoodFilterFreq(mode: AmbientMode): number {
  return mode === 'portal' ? 430 : 2800;
}

interface AudioEngine {
  ctx: AudioContext;
  masterCompressor: DynamicsCompressorNode;
  masterVolumeGain: GainNode;
}

interface AmbientInstance {
  generation: number;
  isActive: boolean;
  mode: AmbientMode;
  masterGain: GainNode;
  duckGain: GainNode;
  visibilityGain: GainNode;
  ambientMoodFilter: BiquadFilterNode;
  highpassFilter: BiquadFilterNode;
  dryBus: GainNode;
  reverbSend: GainNode;
  convolverNode: ConvolverNode;
  wetBus: GainNode;
  schedulerTimer: ReturnType<typeof setInterval> | null;
  activeSources: Set<AudioScheduledSourceNode>;
  onVisibilityChange: () => void;
}

let sharedEngine: AudioEngine | null = null;
let ambientInstance: AmbientInstance | null = null;
let ambientGeneration = 0;
let ambientSessionEpoch = 0;
let isAmbientStarting = false;

// Cached acoustic buffers keyed by AudioContext instance (computed once, zero GC overhead)
let cachedImpulseCtx: AudioContext | null = null;
let cachedCathedralImpulse: AudioBuffer | null = null;
let cachedFeltCtx: AudioContext | null = null;
let cachedFeltNoiseBuffer: AudioBuffer | null = null;
let cachedLogoutImpulseCtx: AudioContext | null = null;
let cachedLogoutImpulse: AudioBuffer | null = null;

/**
 * Generate & cache a short 0.55s stereo studio acoustic departure impulse response.
 */
function getLogoutHallImpulse(ctx: AudioContext): AudioBuffer {
  if (cachedLogoutImpulse && cachedLogoutImpulseCtx === ctx) {
    return cachedLogoutImpulse;
  }

  const duration = 0.55;
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, sampleRate);
  const left = impulse.getChannelData(0);
  const right = impulse.getChannelData(1);

  const invLength = 1 / length;
  const invSampleRate = 1 / sampleRate;
  const expStep = Math.exp(-3.5 * invSampleRate);
  let expDecay = 1.0;
  let lpLeft = 0;
  let lpRight = 0;

  for (let i = 0; i < length; i++) {
    const t = i * invSampleRate;
    const attackEnv = t < 0.015 ? t / 0.015 : 1.0;
    const decayEnv = Math.pow(1 - i * invLength, 2.2) * expDecay;
    expDecay *= expStep;
    const env = attackEnv * decayEnv;
    const airDamp = Math.max(0.08, 0.35 - t * 0.2);

    const rawLeft = (Math.random() * 2 - 1) * env;
    lpLeft = lpLeft + airDamp * (rawLeft - lpLeft);
    left[i] = lpLeft * 0.75;

    const rawRight = (Math.random() * 2 - 1) * env;
    lpRight = lpRight + airDamp * (rawRight - lpRight);
    right[i] = lpRight * 0.75;
  }

  cachedLogoutImpulseCtx = ctx;
  cachedLogoutImpulse = impulse;
  return impulse;
}

/**
 * Generate & cache a 2.8s stereo acoustic cathedral impulse response with warm HF air damping.
 */
function getCathedralImpulse(ctx: AudioContext): AudioBuffer {
  if (cachedCathedralImpulse && cachedImpulseCtx === ctx) {
    return cachedCathedralImpulse;
  }

  const duration = 2.8;
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, sampleRate);
  const left = impulse.getChannelData(0);
  const right = impulse.getChannelData(1);

  const invLength = 1 / length;
  const invSampleRate = 1 / sampleRate;
  const expStep = Math.exp(-1.15 * invSampleRate);
  let expDecay = 1.0;
  let lpLeft = 0;
  let lpRight = 0;

  for (let i = 0; i < length; i++) {
    const t = i * invSampleRate;
    // Smooth early-reflection build in first 35ms followed by natural hall decay
    const attackEnv = t < 0.035 ? t / 0.035 : 1.0;
    const decayEnv = Math.pow(1 - i * invLength, 2.8) * expDecay;
    expDecay *= expStep;
    const env = attackEnv * decayEnv;
    // Gentle low-pass air damping so cathedral tail sounds warm and silky, not bright hiss
    const airDamp = Math.max(0.06, 0.28 - t * 0.07);

    const rawLeft = (Math.random() * 2 - 1) * env;
    lpLeft = lpLeft + airDamp * (rawLeft - lpLeft);
    left[i] = lpLeft * 0.9;

    const rawRight = (Math.random() * 2 - 1) * env;
    lpRight = lpRight + airDamp * (rawRight - lpRight);
    right[i] = lpRight * 0.9;
  }

  cachedImpulseCtx = ctx;
  cachedCathedralImpulse = impulse;
  return impulse;
}

/**
 * Generate & cache a short 45ms soft wool-felt hammer noise burst buffer.
 */
function getFeltNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedFeltNoiseBuffer && cachedFeltCtx === ctx) {
    return cachedFeltNoiseBuffer;
  }

  const duration = 0.045;
  const length = Math.floor(ctx.sampleRate * duration);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  for (let i = 0; i < length; i++) {
    const window = Math.sin((Math.PI * i) / length);
    data[i] = (Math.random() * 2 - 1) * window;
  }

  cachedFeltCtx = ctx;
  cachedFeltNoiseBuffer = buffer;
  return buffer;
}

/**
 * Lazily initialize and resume the shared Web Audio graph + -4dB high-headroom limiter.
 */
function getAudioEngine(): AudioEngine | null {
  if (typeof window === "undefined") return null;
  try {
    if (!sharedEngine) {
      const AudioContextClass =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioContextClass) return null;

      const ctx = new AudioContextClass();
      const masterCompressor = ctx.createDynamicsCompressor();
      masterCompressor.threshold.setValueAtTime(-4, ctx.currentTime);
      masterCompressor.knee.setValueAtTime(8, ctx.currentTime);
      masterCompressor.ratio.setValueAtTime(3.5, ctx.currentTime);
      masterCompressor.attack.setValueAtTime(0.005, ctx.currentTime);
      masterCompressor.release.setValueAtTime(0.15, ctx.currentTime);

      const masterVolumeGain = ctx.createGain();
      const initialGain = currentAudioPrefs.isMuted ? 0 : currentAudioPrefs.volume;
      masterVolumeGain.gain.setValueAtTime(initialGain, ctx.currentTime);

      masterCompressor.connect(masterVolumeGain);
      masterVolumeGain.connect(ctx.destination);

      sharedEngine = { ctx, masterCompressor, masterVolumeGain };
    }

    if (sharedEngine.ctx.state === "suspended") {
      sharedEngine.ctx.resume().catch(() => {});
    }

    return sharedEngine;
  } catch {
    return null;
  }
}

/**
 * Smoothly duck the Interstellar background theme whenever a foreground HUD cue plays,
 * ensuring login, error, and click cues cut cleanly through the mix.
 */
function duckAmbient(durationSec: number, targetNominalGain = 0.012) {
  if (!ambientInstance?.isActive || !sharedEngine) return;
  try {
    const { ctx } = sharedEngine;
    const now = ctx.currentTime;
    const duckGainNode = ambientInstance.duckGain;
    const nominalGain = getNominalAmbientGain(currentAmbientMode);
    const duckRatio = Math.max(
      0.06,
      Math.min(1.0, targetNominalGain / nominalGain)
    );

    duckGainNode.gain.cancelScheduledValues(now);
    const currentVal = Math.max(0.06, duckGainNode.gain.value || 1.0);
    duckGainNode.gain.setValueAtTime(currentVal, now);
    duckGainNode.gain.exponentialRampToValueAtTime(duckRatio, now + 0.015);
    duckGainNode.gain.exponentialRampToValueAtTime(1.0, now + durationSec);
  } catch {
    // Ignore scheduling errors if context is closing
  }
}

/**
 * Physical-modeled acoustic felt-piano voice:
 * - 3 detuned unison strings (-3.5c, 0c, +4.0c) + subtle inharmonic stretch octave
 * - Dynamic low-pass string brightness decay (950 + velocity*750 Hz -> 340 Hz over 1.45s)
 * - Soft 520 Hz bandpass wool-felt hammer onset transient
 */
function playFeltPianoNote(
  ctx: AudioContext,
  instance: AmbientInstance,
  freq: number,
  startTime: number,
  velocity: number
) {
  try {
    const noteGain = ctx.createGain();
    noteGain.gain.setValueAtTime(0.0001, startTime);
    noteGain.gain.linearRampToValueAtTime(0.22 * velocity, startTime + 0.011);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 2.15);

    const stringFilter = ctx.createBiquadFilter();
    stringFilter.type = "lowpass";
    const startCutoff = 950 + velocity * 750;
    stringFilter.frequency.setValueAtTime(startCutoff, startTime);
    stringFilter.frequency.exponentialRampToValueAtTime(340, startTime + 1.45);
    stringFilter.Q.setValueAtTime(0.7, startTime);

    stringFilter.connect(noteGain);
    noteGain.connect(instance.dryBus);
    noteGain.connect(instance.reverbSend);

    const stopAt = startTime + 2.2;

    // 3 detuned unison strings for rich acoustic body
    const strings: Array<{
      type: OscillatorType;
      detune: number;
      freqMult: number;
      mix: number;
    }> = [
      { type: "triangle", detune: -3.5, freqMult: 1.0, mix: 0.34 },
      { type: "sine", detune: 0.0, freqMult: 1.0, mix: 0.56 },
      { type: "triangle", detune: 4.0, freqMult: 1.0, mix: 0.34 },
      { type: "sine", detune: 1.5, freqMult: 2.002, mix: 0.1 },
    ];

    let remainingStrings = strings.length;
    strings.forEach(({ type, detune, freqMult, mix }) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq * freqMult, startTime);
      osc.detune.setValueAtTime(detune, startTime);

      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(mix, startTime);
      osc.connect(sGain);
      sGain.connect(stringFilter);

      instance.activeSources.add(osc);
      osc.onended = () => {
        instance.activeSources.delete(osc);
        try {
          osc.disconnect();
          sGain.disconnect();
          remainingStrings -= 1;
          if (remainingStrings <= 0) {
            stringFilter.disconnect();
            noteGain.disconnect();
          }
        } catch {
          // Ignore already-disconnected nodes
        }
      };

      osc.start(startTime);
      osc.stop(stopAt);
    });

    // Subtle wool-felt hammer thump at onset (520 Hz bandpass)
    const feltSource = ctx.createBufferSource();
    feltSource.buffer = getFeltNoiseBuffer(ctx);

    const feltFilter = ctx.createBiquadFilter();
    feltFilter.type = "bandpass";
    feltFilter.frequency.setValueAtTime(520, startTime);
    feltFilter.Q.setValueAtTime(1.4, startTime);

    const feltGain = ctx.createGain();
    feltGain.gain.setValueAtTime(0.018 * velocity, startTime);
    feltGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.042);

    feltSource.connect(feltFilter);
    feltFilter.connect(feltGain);
    feltGain.connect(instance.dryBus);
    feltGain.connect(instance.reverbSend);

    instance.activeSources.add(feltSource);
    feltSource.onended = () => {
      instance.activeSources.delete(feltSource);
      try {
        feltSource.disconnect();
        feltFilter.disconnect();
        feltGain.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
    };

    feltSource.start(startTime);
    feltSource.stop(startTime + 0.045);
  } catch {
    // Ignore transient scheduling errors
  }
}

/**
 * Multi-rank (8' + 4') breathing cathedral pipe-organ chord swell.
 * Uses pure sine voices above 135 Hz HPF so speaker buzz remains zero.
 */
function playPipeOrganChord(
  ctx: AudioContext,
  instance: AmbientInstance,
  chordFreqs: readonly number[],
  barStartTime: number,
  barDuration: number
) {
  try {
    const swellDuration = barDuration + 0.45;
    const stopAt = barStartTime + swellDuration + 0.05;

    chordFreqs.forEach((freq) => {
      // 8' Principal Rank (pure fundamental sine)
      const osc8 = ctx.createOscillator();
      osc8.type = "sine";
      osc8.frequency.setValueAtTime(freq, barStartTime);

      const gain8 = ctx.createGain();
      gain8.gain.setValueAtTime(0.0001, barStartTime);
      gain8.gain.linearRampToValueAtTime(0.068, barStartTime + swellDuration * 0.48);
      gain8.gain.exponentialRampToValueAtTime(0.0001, barStartTime + swellDuration);

      osc8.connect(gain8);
      gain8.connect(instance.dryBus);
      gain8.connect(instance.reverbSend);

      // 4' Octave Flute Rank (+3c gentle organic shimmer)
      const osc4 = ctx.createOscillator();
      osc4.type = "sine";
      osc4.frequency.setValueAtTime(freq * 2, barStartTime);
      osc4.detune.setValueAtTime(3.0, barStartTime);

      const gain4 = ctx.createGain();
      gain4.gain.setValueAtTime(0.0001, barStartTime);
      gain4.gain.linearRampToValueAtTime(0.022, barStartTime + swellDuration * 0.5);
      gain4.gain.exponentialRampToValueAtTime(0.0001, barStartTime + swellDuration);

      osc4.connect(gain4);
      gain4.connect(instance.dryBus);
      gain4.connect(instance.reverbSend);

      instance.activeSources.add(osc8);
      instance.activeSources.add(osc4);
      osc8.onended = () => {
        instance.activeSources.delete(osc8);
        try {
          osc8.disconnect();
          gain8.disconnect();
        } catch {
          // Ignore already-disconnected nodes
        }
      };
      osc4.onended = () => {
        instance.activeSources.delete(osc4);
        try {
          osc4.disconnect();
          gain4.disconnect();
        } catch {
          // Ignore already-disconnected nodes
        }
      };

      osc8.start(barStartTime);
      osc4.start(barStartTime);
      osc8.stop(stopAt);
      osc4.stop(stopAt);
    });
  } catch {
    // Ignore transient scheduling errors
  }
}

function isAudioSilenced(): boolean {
  return currentAudioPrefs.isMuted || currentAudioPrefs.volume <= 0;
}

/**
 * Start acoustic physical-modeled Interstellar 3/4 performance:
 * - Physical-modeled felt piano (3 unison strings, dynamic filter decay, felt hammer onset)
 * - 2.8s stereo cathedral ConvolverNode reverb (Temple Church acoustics)
 * - Expressive human rubato timing offsets & dynamic phrasing curve
 * - Multi-rank (8' + 4') pipe-organ swells filtered cleanly above 135 Hz
 */
export const startSpaceAmbient = async (mode: AmbientMode = 'login'): Promise<boolean> => {
  try {
    currentAmbientMode = mode;
    if (isAudioSilenced()) {
      return false;
    }
    if (ambientInstance?.isActive) {
      // Already running — just morph to the requested mode without restarting
      setAmbientMode(mode);
      return true;
    }
    if (isAmbientStarting) {
      // If a follow-up gesture (e.g. click/touchend right after pointerdown) arrives while an
      // earlier resume attempt is still awaiting, invoke resume() synchronously in this gesture.
      if (sharedEngine?.ctx.state === "suspended") {
        sharedEngine.ctx.resume().catch(() => {});
      }
      return false;
    }

    isAmbientStarting = true;
    const startEpoch = ambientSessionEpoch;
    let engine: AudioEngine | null = null;
    try {
      engine = getAudioEngine();
      if (!engine) {
        return false;
      }

      const { ctx } = engine;
      if (ctx.state === "suspended") {
        // Bound resume() wait so autoplay-blocked browsers never deadlock subsequent gestures
        await Promise.race([
          ctx.resume().catch(() => {}),
          new Promise<void>((resolve) => setTimeout(resolve, 120)),
        ]);
      }
    } finally {
      isAmbientStarting = false;
    }

    if (!engine) {
      return false;
    }
    const { ctx, masterCompressor } = engine;

    // Never latch active if stopSpaceAmbient() occurred during await, user muted, or ctx stayed suspended
    if (ambientSessionEpoch !== startEpoch || isAudioSilenced() || ctx.state !== "running") {
      return false;
    }

    if (ambientInstance?.isActive) {
      // Double-check after the await; if already running just morph mode
      setAmbientMode(currentAmbientMode);
      return true;
    }

    const activeMode = currentAmbientMode;
    const now = ctx.currentTime;
    const gen = ++ambientGeneration;

    // 135 Hz high-pass filter eliminates speaker rattle / low hum
    const highpassFilter = ctx.createBiquadFilter();
    highpassFilter.type = "highpass";
    highpassFilter.frequency.setValueAtTime(135, now);
    highpassFilter.Q.setValueAtTime(0.707, now);

    // Ambient mood low-pass filter: bright for login (2800 Hz), deep for portal (430 Hz)
    const ambientMoodFilter = ctx.createBiquadFilter();
    ambientMoodFilter.type = "lowpass";
    ambientMoodFilter.frequency.setValueAtTime(getMoodFilterFreq(activeMode), now);
    ambientMoodFilter.Q.setValueAtTime(0.7, now);

    const duckGain = ctx.createGain();
    duckGain.gain.setValueAtTime(1.0, now);

    const visibilityGain = ctx.createGain();
    const initialVis =
      typeof document !== "undefined" && document.hidden ? 0.0001 : 1.0;
    visibilityGain.gain.setValueAtTime(initialVis, now);

    const targetNominalGain = getNominalAmbientGain(activeMode);
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(targetNominalGain, now + 0.85);

    highpassFilter.connect(ambientMoodFilter);
    ambientMoodFilter.connect(duckGain);
    duckGain.connect(visibilityGain);
    visibilityGain.connect(masterGain);
    masterGain.connect(masterCompressor);

    // Dry bus + 2.8s Stereo Cathedral Convolver Reverb
    const dryBus = ctx.createGain();
    dryBus.gain.setValueAtTime(0.68, now);
    dryBus.connect(highpassFilter);

    const reverbSend = ctx.createGain();
    reverbSend.gain.setValueAtTime(0.62, now);

    const convolverNode = ctx.createConvolver();
    convolverNode.buffer = getCathedralImpulse(ctx);

    const wetBus = ctx.createGain();
    wetBus.gain.setValueAtTime(0.55, now);

    reverbSend.connect(convolverNode);
    convolverNode.connect(wetBus);
    wetBus.connect(highpassFilter);

    const instance: AmbientInstance = {
      generation: gen,
      isActive: true,
      mode: activeMode,
      masterGain,
      duckGain,
      visibilityGain,
      ambientMoodFilter,
      highpassFilter,
      dryBus,
      reverbSend,
      convolverNode,
      wetBus,
      schedulerTimer: null,
      activeSources: new Set<AudioScheduledSourceNode>(),
      onVisibilityChange: () => {},
    };

    // Authentic 24-step 3/4 Interstellar motif
    const A4 = 440.0;
    const B4 = 493.88;
    const C5 = 523.25;
    const D5 = 587.33;
    const E5 = 659.25;

    const motif24: readonly number[] = [
      A4, E5, A4, E5, A4, E5, // Bar 1 (Fmaj7): A4-E5 x3
      B4, E5, B4, E5, B4, E5, // Bar 2 (Em/G):  B4-E5 x3
      C5, E5, C5, E5, C5, E5, // Bar 3 (Am):    C5-E5 x3
      D5, E5, D5, E5, C5, B4, // Bar 4 (G5):    D5-E5 x2 + C5-B4
    ];

    // Expressive human rubato micro-timing offsets (seconds, subtle push-pull + phrase-end ritard)
    const rubatoOffsets: readonly number[] = [
      +0.022, -0.008, +0.006, -0.012, -0.004, +0.014,
      +0.018, -0.010, +0.004, -0.010, -0.005, +0.012,
      +0.020, -0.006, +0.008, -0.012, +0.000, +0.016,
      +0.024, -0.006, +0.014, +0.026, +0.044, +0.068,
    ];

    // Expressive dynamic velocity phrasing curve (0.45 -> 1.00 lyrical arc)
    const velocityCurve: readonly number[] = [
      0.56, 0.45, 0.58, 0.48, 0.62, 0.52,
      0.68, 0.55, 0.72, 0.58, 0.76, 0.62,
      0.86, 0.70, 0.92, 0.76, 1.00, 0.82,
      0.96, 0.78, 0.88, 0.72, 0.60, 0.48,
    ];

    // Multi-rank organ chord progression (>= 174.61 Hz, cleanly above 135 Hz HPF)
    const barChords: readonly (readonly number[])[] = [
      [174.61, 220.0, 261.63, 329.63], // Bar 1: Fmaj7
      [196.0, 246.94, 329.63],         // Bar 2: Em/G
      [220.0, 261.63, 329.63],         // Bar 3: Am
      [196.0, 293.66, 392.0],          // Bar 4: G5
    ];

    const baseStepDuration = 0.35;
    // 360ms lookahead with 100ms cadence preserves identical rubato timing while absorbing CPU jitter
    const scheduleAheadTime = 0.36;
    let stepIndex = 0;
    let nextNoteTime = ctx.currentTime + 0.05;

    const runScheduler = () => {
      if (!instance.isActive || instance.generation !== gen) return;
      if (typeof document !== "undefined" && document.hidden) return;
      if (ctx.state !== "running") return;

      if (nextNoteTime < ctx.currentTime - 0.25) {
        nextNoteTime = ctx.currentTime + 0.08;
      }

      while (nextNoteTime < ctx.currentTime + scheduleAheadTime) {
        const currentStep = stepIndex % 24;
        const barIndex = Math.floor(currentStep / 6);
        const stepInBar = currentStep % 6;

        // Calculate natural bar duration incorporating rubato offsets
        if (stepInBar === 0) {
          let barDur = 0;
          for (let k = 0; k < 6; k++) {
            barDur += baseStepDuration + rubatoOffsets[barIndex * 6 + k];
          }
          playPipeOrganChord(
            ctx,
            instance,
            barChords[barIndex],
            nextNoteTime,
            barDur
          );
        }

        playFeltPianoNote(
          ctx,
          instance,
          motif24[currentStep],
          nextNoteTime,
          velocityCurve[currentStep]
        );

        nextNoteTime += baseStepDuration + rubatoOffsets[currentStep];
        stepIndex = (stepIndex + 1) % 24;
      }
    };

    const onVisibilityChange = () => {
      if (!instance.isActive || instance.generation !== gen) return;
      const t = ctx.currentTime;
      visibilityGain.gain.cancelScheduledValues(t);
      const cur = Math.max(0.0001, visibilityGain.gain.value || 1.0);
      visibilityGain.gain.setValueAtTime(cur, t);
      if (document.hidden) {
        visibilityGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      } else {
        if (ctx.state === "suspended") {
          ctx.resume().catch(() => {});
        }
        nextNoteTime = ctx.currentTime + 0.1;
        visibilityGain.gain.exponentialRampToValueAtTime(1.0, t + 0.4);
      }
    };

    instance.onVisibilityChange = onVisibilityChange;
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }

    ambientInstance = instance;

    runScheduler();
    instance.schedulerTimer = setInterval(runScheduler, 100);

    return true;
  } catch {
    isAmbientStarting = false;
    return false;
  }
};

const AUTOPLAY_UNLOCK_EVENTS: ReadonlyArray<keyof WindowEventMap> = [
  "pointerdown",
  "click",
  "keydown",
  "touchstart",
  "touchend",
];

/**
 * Earliest browser-permitted ambient playback lifecycle:
 * 1. If ambient is already active, smoothly morph to `mode` without restarting.
 * 2. Otherwise attempt immediate playback on mount (succeeds automatically where browser permits).
 * 3. If browser autoplay policy suspends playback, attach passive gesture listeners and only
 *    detach them once playback genuinely starts (or when the caller unmounts).
 */
export const ensureSpaceAmbient = (mode: AmbientMode): (() => void) => {
  if (typeof window === "undefined") {
    return () => {};
  }

  let disposed = false;
  let listenersAttached = false;
  let observedCtx: AudioContext | null = null;

  const detachListeners = () => {
    if (listenersAttached) {
      AUTOPLAY_UNLOCK_EVENTS.forEach((evt) =>
        window.removeEventListener(evt, handleUnlockGesture)
      );
      listenersAttached = false;
    }
    if (observedCtx) {
      observedCtx.removeEventListener("statechange", handleContextStateChange);
      observedCtx = null;
    }
  };

  const attemptStart = () => {
    if (disposed) return;
    if (isAudioSilenced()) {
      currentAmbientMode = mode;
      return;
    }
    void startSpaceAmbient(mode).then((running) => {
      if (disposed) return;
      if (running) {
        detachListeners();
        return;
      }
      // Also watch AudioContext statechange so unlock from any button/slider starts immediately
      if (!observedCtx && sharedEngine?.ctx && sharedEngine.ctx.state === "suspended") {
        observedCtx = sharedEngine.ctx;
        observedCtx.addEventListener("statechange", handleContextStateChange);
      }
    });
  };

  const handleUnlockGesture = () => {
    if (disposed || isAudioSilenced()) return;
    // Call resume() synchronously in the trusted gesture call stack (needed by Safari/WebKit
    // and when click/touchend arrives while pointerdown is still awaiting its 120ms race).
    if (sharedEngine?.ctx.state === "suspended") {
      sharedEngine.ctx
        .resume()
        .then(() => {
          if (!disposed && !ambientInstance?.isActive && sharedEngine?.ctx.state === "running") {
            attemptStart();
          }
        })
        .catch(() => {});
    }
    attemptStart();
  };

  const handleContextStateChange = () => {
    if (observedCtx?.state === "running") {
      queueMicrotask(() => attemptStart());
    }
  };

  if (ambientInstance?.isActive) {
    setAmbientMode(mode);
    return () => {};
  }

  AUTOPLAY_UNLOCK_EVENTS.forEach((evt) =>
    window.addEventListener(evt, handleUnlockGesture, { passive: true })
  );
  listenersAttached = true;

  // Attempt immediate automatic start whenever browser autoplay policy permits it
  attemptStart();

  return () => {
    disposed = true;
    detachListeners();
  };
};

function stopSpaceAmbientInternal(preserveMode: boolean) {
  ambientSessionEpoch++;
  isAmbientStarting = false;
  if (!preserveMode) {
    currentAmbientMode = 'login'; // Reset to login mode so next startSpaceAmbient begins bright
  }
  const current = ambientInstance;
  if (!current || !current.isActive) return;

  current.isActive = false;
  ambientInstance = null;

  if (current.schedulerTimer !== null) {
    clearInterval(current.schedulerTimer);
    current.schedulerTimer = null;
  }

  if (typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", current.onVisibilityChange);
  }

  try {
    const engine = sharedEngine;
    if (!engine) return;
    const { ctx } = engine;
    const now = ctx.currentTime;

    current.masterGain.gain.cancelScheduledValues(now);
    const curVal = Math.max(0.0001, current.masterGain.gain.value);
    current.masterGain.gain.setValueAtTime(curVal, now);
    current.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);

    const stopTime = now + 0.42;
    current.activeSources.forEach((src) => {
      try {
        src.stop(stopTime);
      } catch {
        // Ignore already-stopped sources
      }
    });

    setTimeout(() => {
      try {
        current.activeSources.forEach((src) => {
          try {
            src.disconnect();
          } catch {
            // Ignore
          }
        });
        current.activeSources.clear();
        current.dryBus.disconnect();
        current.reverbSend.disconnect();
        current.convolverNode.disconnect();
        current.wetBus.disconnect();
        current.highpassFilter.disconnect();
        current.ambientMoodFilter.disconnect();
        current.duckGain.disconnect();
        current.visibilityGain.disconnect();
        current.masterGain.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
    }, 500);
  } catch {
    // Ignore cleanup errors
  }
}

/**
 * Smoothly fade out, clear scheduler, stop active acoustic sources, and disconnect reverb bus.
 */
export const stopSpaceAmbient = () => {
  stopSpaceAmbientInternal(false);
};

/**
 * Smoothly morph the running ambient engine between 'login' (bright, 2800Hz, 0.22 gain)
 * and 'portal' (deep, 430Hz, 0.105 gain) modes without restarting the Interstellar motif.
 * Safe to call even when ambient is not yet running (no-op in that case).
 */
export const setAmbientMode = (mode: AmbientMode, transitionSec = 1.4) => {
  currentAmbientMode = mode;
  if (!ambientInstance?.isActive || !sharedEngine) return;
  if (ambientInstance.mode === mode) return;
  ambientInstance.mode = mode;
  try {
    const { ctx } = sharedEngine;
    const now = ctx.currentTime;
    const targetGain = getNominalAmbientGain(mode);
    const targetFreq = getMoodFilterFreq(mode);

    // Morph the mood low-pass cutoff
    ambientInstance.ambientMoodFilter.frequency.cancelScheduledValues(now);
    const curFreq = Math.max(100, ambientInstance.ambientMoodFilter.frequency.value || getMoodFilterFreq(currentAmbientMode));
    ambientInstance.ambientMoodFilter.frequency.setValueAtTime(curFreq, now);
    ambientInstance.ambientMoodFilter.frequency.exponentialRampToValueAtTime(targetFreq, now + transitionSec);

    // Morph the master gain
    const curGain = Math.max(0.0001, ambientInstance.masterGain.gain.value || getNominalAmbientGain(currentAmbientMode));
    ambientInstance.masterGain.gain.cancelScheduledValues(now);
    ambientInstance.masterGain.gain.setValueAtTime(curGain, now);
    ambientInstance.masterGain.gain.exponentialRampToValueAtTime(Math.max(targetGain, 0.0001), now + transitionSec);
  } catch {
    // Ignore scheduling errors if context is closing
  }
};

/**
 * Cosmic Space Login Sound Effect 🚀
 * Exact existing ascending harmonic chord (E4-A4-C#5-E5-A5) boosted to 0.68 peak gain
 * through -4dB compressor, with smooth background ducking.
 */
export const playSpaceLoginSound = () => {
  if (isAudioSilenced()) return;
  try {
    const engine = getAudioEngine();
    if (!engine) return;
    const { ctx, masterCompressor } = engine;
    const now = ctx.currentTime;

    duckAmbient(0.75, 0.012);

    // Resonant sweeping filter for futuristic space warp texture
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.exponentialRampToValueAtTime(3400, now + 0.28);
    filter.frequency.exponentialRampToValueAtTime(850, now + 0.7);
    filter.Q.setValueAtTime(2.6, now);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.68, now);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);

    filter.connect(masterGain);
    masterGain.connect(masterCompressor);

    // Ascending harmonic chord (E4, A4, C#5, E5, A5)
    const frequencies = [329.63, 440, 554.37, 659.25, 880];

    frequencies.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const noteGain = ctx.createGain();

      osc.type = idx % 2 === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(freq * 0.9, now);
      osc.frequency.exponentialRampToValueAtTime(freq, now + 0.09 + idx * 0.03);

      const noteStart = now + idx * 0.045;
      const noteDuration = 0.55 - idx * 0.04;

      noteGain.gain.setValueAtTime(0.0001, noteStart);
      noteGain.gain.linearRampToValueAtTime(0.42, noteStart + 0.035);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, noteStart + noteDuration);

      osc.connect(noteGain);
      noteGain.connect(filter);

      osc.start(noteStart);
      osc.stop(noteStart + noteDuration);
    });
  } catch {
    // Silent fail if audio context is blocked by browser policy
  }
};

/** Alias for playSpaceLoginSound */
export const playLoginSound = playSpaceLoginSound;

/**
 * Procedural Cinema Departure & Soft Air-Release Sound Effect 🎬
 * Short (0.38s), studio-grade organic departure tone:
 * - Two-step pure sine glide (E5->A4 lead + E4->A3 warm body)
 * - Smooth non-resonant lowpass filter (1950Hz -> 520Hz, Q = 0.7)
 * - Cached 0.55s stereo studio ConvolverNode tail for genuine acoustic space
 * - Subtle 0.24s pneumatic air-cushion release (780Hz -> 240Hz, Q = 0.65)
 * Routed through 135Hz highpass speaker protection + +3.5dB @ 1600Hz clarity peaking EQ.
 */
export const playSpaceLogoutSound = () => {
  if (isAudioSilenced()) return;
  try {
    const engine = getAudioEngine();
    if (!engine) return;
    const { ctx, masterCompressor } = engine;
    const now = ctx.currentTime;

    duckAmbient(0.45, 0.02);

    // Master Clarity EQ & Protection Chain
    // 1) Peaking EQ at 1600Hz (+3.5dB) for crystal-clear studio acoustic presence
    const clarityEq = ctx.createBiquadFilter();
    clarityEq.type = "peaking";
    clarityEq.frequency.setValueAtTime(1600, now);
    clarityEq.Q.setValueAtTime(1.0, now);
    clarityEq.gain.setValueAtTime(3.5, now);

    // 2) Highpass guard at 135Hz for clean speaker protection (zero rumble/buzz)
    const speakerGuard = ctx.createBiquadFilter();
    speakerGuard.type = "highpass";
    speakerGuard.frequency.setValueAtTime(135, now);

    // 3) Master gain (0.74 peak, decaying to silence by 0.38s)
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.74, now);
    masterGain.gain.setValueAtTime(0.74, now + 0.22);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

    clarityEq.connect(speakerGuard);
    speakerGuard.connect(masterGain);
    masterGain.connect(masterCompressor);

    // =========================================================================
    // LAYER 1: Pure Sine Studio Cinema Departure Glide (0.00s -> 0.38s)
    // =========================================================================
    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = "lowpass";
    toneFilter.frequency.setValueAtTime(1950, now);
    toneFilter.frequency.exponentialRampToValueAtTime(520, now + 0.36);
    toneFilter.Q.setValueAtTime(0.7, now); // Gentle, zero laser/synth resonance

    const toneGain = ctx.createGain();
    toneGain.gain.setValueAtTime(0.0001, now);
    toneGain.gain.linearRampToValueAtTime(0.58, now + 0.016);
    toneGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

    // Dry / Wet Reverb split for studio depth
    const dryGain = ctx.createGain();
    dryGain.gain.setValueAtTime(0.72, now);

    const wetGain = ctx.createGain();
    wetGain.gain.setValueAtTime(0.28, now);

    const convolver = ctx.createConvolver();
    convolver.buffer = getLogoutHallImpulse(ctx);

    toneFilter.connect(toneGain);
    toneGain.connect(dryGain);
    toneGain.connect(convolver);
    convolver.connect(wetGain);

    dryGain.connect(clarityEq);
    wetGain.connect(clarityEq);

    // Lead sine: E5 (659.25Hz) gliding down to A4 (440Hz)
    const oscLead = ctx.createOscillator();
    oscLead.type = "sine";
    oscLead.frequency.setValueAtTime(659.25, now);
    oscLead.frequency.exponentialRampToValueAtTime(440, now + 0.22);
    oscLead.connect(toneFilter);
    oscLead.start(now);
    oscLead.stop(now + 0.38);

    // Warm body sine: E4 (329.63Hz) gliding down to A3 (220Hz)
    const oscBody = ctx.createOscillator();
    oscBody.type = "sine";
    oscBody.frequency.setValueAtTime(329.63, now);
    oscBody.frequency.exponentialRampToValueAtTime(220, now + 0.24);
    oscBody.connect(toneFilter);
    oscBody.start(now);
    oscBody.stop(now + 0.38);

    // =========================================================================
    // LAYER 2: Subtle Pneumatic Air-Cushion Release (0.00s -> 0.24s)
    // =========================================================================
    const airBandpass = ctx.createBiquadFilter();
    airBandpass.type = "bandpass";
    airBandpass.frequency.setValueAtTime(780, now);
    airBandpass.frequency.exponentialRampToValueAtTime(240, now + 0.24);
    airBandpass.Q.setValueAtTime(0.65, now);

    const airGain = ctx.createGain();
    airGain.gain.setValueAtTime(0.0001, now);
    airGain.gain.linearRampToValueAtTime(0.26, now + 0.025);
    airGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    const noiseBufferLength = Math.floor(ctx.sampleRate * 0.24);
    const noiseBuffer = ctx.createBuffer(1, noiseBufferLength, ctx.sampleRate);
    const noiseData = noiseBuffer.getChannelData(0);
    for (let i = 0; i < noiseBufferLength; i++) {
      noiseData[i] = Math.random() * 2 - 1;
    }

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.connect(airBandpass);
    airBandpass.connect(airGain);
    airGain.connect(clarityEq);
    noiseSource.start(now);
    noiseSource.stop(now + 0.24);

  } catch {
    // Silent fail if audio context is blocked by browser policy
  }
};

/** Alias for playSpaceLogoutSound */
export const playLogoutSound = playSpaceLogoutSound;

/**
 * Space HUD Telemetry Click Sound 🛰️
 * Subtle, gentle sci-fi cockpit tactile micro-blip (~0.11 peak gain, 45ms)
 * with calibrated background ducking.
 */
export const playClick = () => {
  if (isAudioSilenced()) return;
  try {
    const engine = getAudioEngine();
    if (!engine) return;
    const { ctx, masterCompressor } = engine;
    const now = ctx.currentTime;

    duckAmbient(0.16, 0.018);

    // Resonant bandpass filter for subtle HUD telemetry presence
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1800, now);
    filter.Q.setValueAtTime(2.0, now);

    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(0.11, now);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

    filter.connect(gainNode);
    gainNode.connect(masterCompressor);

    const osc1 = ctx.createOscillator();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(2400, now);
    osc1.frequency.exponentialRampToValueAtTime(800, now + 0.04);
    osc1.connect(filter);

    const osc2 = ctx.createOscillator();
    osc2.type = "triangle";
    osc2.frequency.setValueAtTime(1200, now);
    osc2.frequency.exponentialRampToValueAtTime(600, now + 0.045);
    osc2.connect(filter);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.045);
    osc2.stop(now + 0.045);
  } catch {
    // Silent fail if audio context is blocked
  }
};

/** Alias for playClick */
export const playClickSound = playClick;

/**
 * Play a hover sound (subtle sci-fi telemetry tick)
 */
export const playHover = () => {
  if (isAudioSilenced()) return;
  try {
    const engine = getAudioEngine();
    if (!engine) return;
    const { ctx, masterCompressor } = engine;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(2600, now);
    osc.frequency.exponentialRampToValueAtTime(1400, now + 0.02);

    gainNode.gain.setValueAtTime(0.035, now);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);

    osc.connect(gainNode);
    gainNode.connect(masterCompressor);

    osc.start(now);
    osc.stop(now + 0.022);
  } catch {
    // Silent fail
  }
};

/**
 * Play a success sound
 */
export const playSuccess = () => {
  if (isAudioSilenced()) return;
  try {
    const engine = getAudioEngine();
    if (!engine) return;
    const { ctx, masterCompressor } = engine;
    const now = ctx.currentTime;

    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(masterCompressor);

    oscillator.frequency.setValueAtTime(600, now);
    oscillator.frequency.setValueAtTime(800, now + 0.1);
    oscillator.type = "sine";

    gainNode.gain.setValueAtTime(0.2, now);
    gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.3);

    oscillator.start(now);
    oscillator.stop(now + 0.3);
  } catch {
    // Silent fail
  }
};

/**
 * Spacecraft Console Error Alert 🚨
 * Exact existing descending dual-oscillator low-mid alert boosted to 0.72 peak gain
 * through -4dB compressor, with smooth background ducking.
 */
export const playError = () => {
  if (isAudioSilenced()) return;
  try {
    const engine = getAudioEngine();
    if (!engine) return;
    const { ctx, masterCompressor } = engine;
    const now = ctx.currentTime;

    duckAmbient(0.5, 0.012);

    // Resonant lowpass filter centered in low-mid band
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(920, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.26);
    filter.Q.setValueAtTime(2.8, now);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.72, now);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.27);

    filter.connect(masterGain);
    masterGain.connect(masterCompressor);

    // Dual descending space hull alert pulses
    const pulses = [
      { start: now, end: now + 0.11, startFreq: 260, endFreq: 165 },
      { start: now + 0.13, end: now + 0.26, startFreq: 225, endFreq: 135 },
    ];

    pulses.forEach(({ start, end, startFreq, endFreq }) => {
      const oscA = ctx.createOscillator();
      oscA.type = "sine";
      oscA.frequency.setValueAtTime(startFreq, start);
      oscA.frequency.exponentialRampToValueAtTime(endFreq, end);

      const oscB = ctx.createOscillator();
      oscB.type = "triangle";
      oscB.frequency.setValueAtTime(startFreq * 1.03, start);
      oscB.frequency.exponentialRampToValueAtTime(endFreq * 1.03, end);

      const pulseGain = ctx.createGain();
      pulseGain.gain.setValueAtTime(0.001, start);
      pulseGain.gain.linearRampToValueAtTime(0.45, start + 0.015);
      pulseGain.gain.exponentialRampToValueAtTime(0.0001, end);

      oscA.connect(pulseGain);
      oscB.connect(pulseGain);
      pulseGain.connect(filter);

      oscA.start(start);
      oscB.start(start);
      oscA.stop(end + 0.005);
      oscB.stop(end + 0.005);
    });
  } catch {
    // Silent fail if audio context is blocked
  }
};

/** Aliases for playError */
export const playErrorSound = playError;
export const playSpaceErrorSound = playError;

/**
 * Play a notification sound
 */
export const playNotification = () => {
  if (isAudioSilenced()) return;
  try {
    const engine = getAudioEngine();
    if (!engine) return;
    const { ctx, masterCompressor } = engine;
    const now = ctx.currentTime;

    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(masterCompressor);

    oscillator.frequency.setValueAtTime(1200, now);
    oscillator.frequency.setValueAtTime(1000, now + 0.05);
    oscillator.frequency.setValueAtTime(1200, now + 0.1);
    oscillator.type = "sine";

    gainNode.gain.setValueAtTime(0.15, now);
    gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.15);

    oscillator.start(now);
    oscillator.stop(now + 0.15);
  } catch {
    // Silent fail
  }
};

/**
 * Play a victory/win sound 🏆
 */
export const playWin = () => {
  if (isAudioSilenced()) return;
  try {
    const engine = getAudioEngine();
    if (!engine) return;
    const { ctx, masterCompressor } = engine;
    const now = ctx.currentTime;

    const notes = [
      { freq: 523, time: 0 },
      { freq: 659, time: 0.15 },
      { freq: 784, time: 0.3 },
      { freq: 1047, time: 0.45 },
    ];

    notes.forEach((note) => {
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(masterCompressor);

      oscillator.frequency.value = note.freq;
      oscillator.type = "triangle";

      const startTime = now + note.time;
      gainNode.gain.setValueAtTime(0.24, startTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, startTime + 0.2);

      oscillator.start(startTime);
      oscillator.stop(startTime + 0.2);
    });
  } catch {
    // Silent fail
  }
};

/**
 * Play a loss/game over sound 💀
 */
export const playLoss = () => {
  if (isAudioSilenced()) return;
  try {
    const engine = getAudioEngine();
    if (!engine) return;
    const { ctx, masterCompressor } = engine;
    const now = ctx.currentTime;

    const notes = [
      { freq: 523, time: 0 },
      { freq: 392, time: 0.15 },
      { freq: 330, time: 0.3 },
      { freq: 262, time: 0.5 },
    ];

    notes.forEach((note) => {
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(masterCompressor);

      oscillator.frequency.value = note.freq;
      oscillator.type = "sawtooth";

      const startTime = now + note.time;
      gainNode.gain.setValueAtTime(0.2, startTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, startTime + 0.25);

      oscillator.start(startTime);
      oscillator.stop(startTime + 0.25);
    });
  } catch {
    // Silent fail
  }
};
