import type { MusicTrackDefinition, SfxPackOption } from '../types';

export type SfxEffectName = 'boom' | 'whoosh' | 'pop' | 'riser' | 'ding';

export const SFX_PACKS: Array<{ id: SfxPackOption; name: string; desc: string }> = [
  { id: 'viral_hits', name: 'Viral Creator Hits', desc: 'Boom hook + whoosh cuts + word pops' },
  { id: 'cinematic_whoosh', name: 'Cinematic Whoosh', desc: 'Deep risers + smooth transition sweeps' },
  { id: 'creator_pops', name: 'Clean Pops & Dings', desc: 'Crisp UI pops + emphasis dings' },
  { id: 'off', name: 'No Sound Effects', desc: 'Voice & music only' },
];

export const ROYALTY_FREE_TRACKS: MusicTrackDefinition[] = [
  {
    id: 'phonk_drive',
    name: 'Phonk Drive',
    genre: 'Drift Phonk',
    bpm: 132,
    mood: 'High-energy viral hook',
    accentHex: '#E11D48',
  },
  {
    id: 'tech_pulse',
    name: 'Tech Pulse',
    genre: 'Synth Electronic',
    bpm: 122,
    mood: 'Modern explainer & AI',
    accentHex: '#3B82F6',
  },
  {
    id: 'lofi_podcast',
    name: 'Lo-Fi Podcast Bed',
    genre: 'Chill Lo-Fi',
    bpm: 86,
    mood: 'Clean voice storytelling',
    accentHex: '#10B981',
  },
  {
    id: 'cinematic_tension',
    name: 'Cinematic Tension',
    genre: 'Dark Ambient',
    bpm: 108,
    mood: 'Business & dramatic reveals',
    accentHex: '#F59E0B',
  },
  {
    id: 'trap_viral',
    name: 'Trap Viral Beat',
    genre: 'Modern Trap',
    bpm: 140,
    mood: 'Fast-cut Shorts & Reels',
    accentHex: '#8B5CF6',
  },
  {
    id: 'upbeat_creator',
    name: 'Upbeat Creator',
    genre: 'Pop Groove',
    bpm: 116,
    mood: 'Lifestyle & tips',
    accentHex: '#EC4899',
  },
];

interface TrackPattern {
  bpm: number;
  bassNotes: number[];
  leadNotes: number[];
  kickSteps: number[];
  snareSteps: number[];
  hatSteps: number[];
  bassWave: OscillatorType;
  leadWave: OscillatorType;
}

const PATTERNS: Record<string, TrackPattern> = {
  phonk_drive: {
    bpm: 132,
    bassNotes: [55, 0, 55, 65.4, 55, 0, 73.4, 65.4, 55, 0, 55, 61.7, 49, 0, 55, 0],
    leadNotes: [440, 0, 523.25, 0, 587.33, 0, 523.25, 440, 392, 0, 440, 0, 523.25, 0, 440, 0],
    kickSteps: [0, 3, 6, 8, 10, 14],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14, 15],
    bassWave: 'sawtooth',
    leadWave: 'triangle',
  },
  tech_pulse: {
    bpm: 122,
    bassNotes: [65.4, 0, 65.4, 0, 73.4, 0, 82.4, 0, 65.4, 0, 65.4, 0, 55, 0, 61.7, 0],
    leadNotes: [261.6, 329.6, 392, 523.2, 293.6, 392, 440, 587.3, 261.6, 329.6, 392, 493.8, 220, 261.6, 329.6, 392],
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    hatSteps: [2, 6, 10, 14],
    bassWave: 'triangle',
    leadWave: 'sine',
  },
  lofi_podcast: {
    bpm: 86,
    bassNotes: [65.4, 0, 0, 0, 55, 0, 0, 0, 73.4, 0, 0, 0, 49, 0, 0, 0],
    leadNotes: [261.6, 0, 329.6, 0, 220, 0, 261.6, 0, 293.6, 0, 349.2, 0, 246.9, 0, 293.6, 0],
    kickSteps: [0, 7, 10],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    bassWave: 'sine',
    leadWave: 'sine',
  },
  cinematic_tension: {
    bpm: 108,
    bassNotes: [49, 49, 0, 49, 51.9, 51.9, 0, 49, 43.65, 43.65, 0, 49, 49, 0, 55, 0],
    leadNotes: [196, 0, 0, 233.1, 0, 0, 261.6, 0, 196, 0, 0, 220, 0, 0, 196, 0],
    kickSteps: [0, 6, 8, 14],
    snareSteps: [12],
    hatSteps: [2, 4, 10, 14],
    bassWave: 'sawtooth',
    leadWave: 'sine',
  },
  trap_viral: {
    bpm: 140,
    bassNotes: [58.3, 0, 0, 58.3, 0, 0, 69.3, 0, 58.3, 0, 51.9, 0, 46.2, 0, 51.9, 0],
    leadNotes: [349.2, 0, 415.3, 0, 466.1, 0, 415.3, 0, 349.2, 0, 311.1, 0, 349.2, 0, 415.3, 0],
    kickSteps: [0, 3, 8, 11, 14],
    snareSteps: [4, 12],
    hatSteps: [0, 1, 2, 4, 6, 7, 8, 10, 12, 13, 14, 15],
    bassWave: 'triangle',
    leadWave: 'triangle',
  },
  upbeat_creator: {
    bpm: 116,
    bassNotes: [73.4, 0, 87.3, 0, 98, 0, 87.3, 0, 65.4, 0, 82.4, 0, 98, 0, 110, 0],
    leadNotes: [293.6, 0, 369.9, 440, 0, 369.9, 293.6, 0, 261.6, 0, 329.6, 392, 0, 329.6, 261.6, 0],
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    bassWave: 'triangle',
    leadWave: 'sine',
  },
};

function createNoiseBuffer(ctx: AudioContext, durationSec = 0.8): AudioBuffer {
  const length = Math.round(ctx.sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

export class StudioBeatEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private intervalId: number | null = null;
  private stepIndex = 0;
  private activeTrackId = 'tech_pulse';
  private volume = 0.28;
  private sfxVolume = 0.65;
  private duckMultiplier = 1;
  private isPlaying = false;

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.streamDest = this.ctx.createMediaStreamDestination();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume * this.duckMultiplier;
      this.masterGain.connect(this.ctx.destination);
      this.masterGain.connect(this.streamDest);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.ctx.destination);
      this.sfxGain.connect(this.streamDest);

      this.noiseBuffer = createNoiseBuffer(this.ctx, 1.0);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public getMixDestination(): MediaStreamAudioDestinationNode | null {
    this.ensureContext();
    return this.streamDest;
  }

  public getAudioStream(): MediaStream | null {
    this.ensureContext();
    return this.streamDest ? this.streamDest.stream : null;
  }

  public setDucked(ducked: boolean) {
    this.duckMultiplier = ducked ? 0.36 : 1;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume * this.duckMultiplier, this.ctx.currentTime, 0.08);
    }
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume * this.duckMultiplier, this.ctx.currentTime, 0.04);
    }
  }

  public setSfxVolume(vol: number) {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.04);
    }
  }

  /**
   * Synthesize realistic viral video editing Sound Effects (SFX) directly on the
   * unified Web Audio bus so they play live AND bake cleanly into 1080p HD exports.
   */
  public playSfx(effect: SfxEffectName, volumeOverride?: number) {
    const ctx = this.ensureContext();
    if (!this.sfxGain || !this.noiseBuffer) return;
    const now = ctx.currentTime + 0.005;
    const scale = volumeOverride !== undefined ? Math.max(0, Math.min(1, volumeOverride)) : 1;

    if (effect === 'boom') {
      // Deep Vine-boom / cinematic sub impact for opening 0.1s hook
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(118, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.55);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.75 * scale, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.68);
    } else if (effect === 'whoosh') {
      // Smooth filtered air-sweep transition for zoom cuts & hook banner exit
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.6;
      filter.frequency.setValueAtTime(220, now);
      filter.frequency.exponentialRampToValueAtTime(2400, now + 0.14);
      filter.frequency.exponentialRampToValueAtTime(320, now + 0.34);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.42 * scale, now + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.38);
    } else if (effect === 'pop') {
      // Crisp creator caption pop for emphasized keywords
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(860, now + 0.055);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.32 * scale, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.09);
    } else if (effect === 'riser') {
      // Subtle upward tension sweep before punchline
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 2.8;
      filter.frequency.setValueAtTime(280, now);
      filter.frequency.exponentialRampToValueAtTime(3400, now + 0.72);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.3 * scale, now + 0.65);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.76);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.78);
    } else if (effect === 'ding') {
      // Clean metallic highlight chime for stats / numbers
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1318.5, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.28 * scale, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.36);
    }
  }

  public start(trackId: string, volume: number, ducked = false) {
    this.stop();
    this.activeTrackId = PATTERNS[trackId] ? trackId : 'tech_pulse';
    this.volume = Math.max(0, Math.min(1, volume));
    this.duckMultiplier = ducked ? 0.36 : 1;
    const ctx = this.ensureContext();
    if (this.masterGain) {
      this.masterGain.gain.setValueAtTime(this.volume * this.duckMultiplier, ctx.currentTime);
    }

    const pattern = PATTERNS[this.activeTrackId];
    const stepMs = (60 / pattern.bpm / 4) * 1000;
    this.stepIndex = 0;
    this.isPlaying = true;

    this.triggerStep(pattern, 0);
    this.intervalId = window.setInterval(() => {
      if (!this.isPlaying) return;
      this.stepIndex = (this.stepIndex + 1) % 16;
      this.triggerStep(pattern, this.stepIndex);
    }, stepMs);
  }

  public stop() {
    this.isPlaying = false;
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  private triggerStep(pattern: TrackPattern, step: number) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    if (pattern.kickSteps.includes(step)) {
      this.playKick(now);
    }
    if (pattern.snareSteps.includes(step)) {
      this.playSnare(now);
    }
    if (pattern.hatSteps.includes(step)) {
      this.playHat(now);
    }

    const bassFreq = pattern.bassNotes[step];
    if (bassFreq > 0) {
      this.playTone(now, bassFreq, 0.22, pattern.bassWave, 0.34, 240);
    }

    const leadFreq = pattern.leadNotes[step];
    if (leadFreq > 0) {
      this.playTone(now, leadFreq, 0.16, pattern.leadWave, 0.14, 1800);
    }
  }

  private playKick(time: number) {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(38, time + 0.13);
    gain.gain.setValueAtTime(0.65, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.19);
  }

  private playSnare(time: number) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1750, time);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(time);
    src.stop(time + 0.13);
  }

  private playHat(time: number) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(6800, time);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.08, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(time);
    src.stop(time + 0.05);
  }

  private playTone(
    time: number,
    freq: number,
    dur: number,
    wave: OscillatorType,
    peakGain: number,
    cutoffHz: number
  ) {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, time);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, time);
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(peakGain, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }
}

export const studioBeatEngine = new StudioBeatEngine();
