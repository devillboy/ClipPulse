import type { MusicTrackDefinition, SfxPackOption } from '../types';

export type SfxEffectName =
  | 'boom'
  | 'whoosh'
  | 'pop'
  | 'riser'
  | 'ding'
  | 'shutter'
  | 'glitch';

export const SFX_PACKS: Array<{ id: SfxPackOption; name: string; desc: string }> = [
  { id: 'viral_hits', name: 'Viral Creator Hits', desc: 'Deep boom hook + whoosh cuts + word pops' },
  { id: 'cinematic_whoosh', name: 'Cinematic Whoosh', desc: 'Tension risers + air sweeps + shutter cuts' },
  { id: 'creator_pops', name: 'Clean Pops & Dings', desc: 'Crisp UI pops + chime hits for takeaways' },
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
    bpm: 88,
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
    bpm: 138,
    mood: 'Fast-cut Shorts & Reels',
    accentHex: '#8B5CF6',
  },
  {
    id: 'upbeat_creator',
    name: 'Upbeat Creator',
    genre: 'Pop Groove',
    bpm: 118,
    mood: 'Lifestyle & tips',
    accentHex: '#EC4899',
  },
];

interface TrackPattern {
  bpm: number;
  bassNotes: number[];
  leadNotes: number[];
  chordNotes: number[][]; // Triggered on steps 0 and 8 for warm studio harmony
  kickSteps: number[];
  snareSteps: number[];
  hatSteps: number[];
  bassWave: OscillatorType;
  leadWave: OscillatorType;
  leadCutoff: number;
}

const PATTERNS: Record<string, TrackPattern> = {
  phonk_drive: {
    bpm: 132,
    bassNotes: [55, 0, 55, 65.4, 55, 0, 73.4, 65.4, 55, 0, 55, 61.7, 49, 0, 55, 0],
    leadNotes: [440, 0, 523.25, 0, 587.33, 0, 523.25, 440, 392, 0, 440, 0, 523.25, 0, 440, 0],
    chordNotes: [
      [110, 164.8, 220],
      [98, 146.8, 196],
    ],
    kickSteps: [0, 3, 6, 8, 10, 14],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14, 15],
    bassWave: 'sawtooth',
    leadWave: 'square',
    leadCutoff: 1950,
  },
  tech_pulse: {
    bpm: 122,
    bassNotes: [65.4, 0, 65.4, 0, 73.4, 0, 82.4, 0, 65.4, 0, 65.4, 0, 55, 0, 61.7, 0],
    leadNotes: [261.6, 329.6, 392, 523.2, 293.6, 392, 440, 587.3, 261.6, 329.6, 392, 493.8, 220, 261.6, 329.6, 392],
    chordNotes: [
      [130.8, 196, 246.9],
      [110, 164.8, 220],
    ],
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    hatSteps: [2, 6, 10, 14],
    bassWave: 'triangle',
    leadWave: 'triangle',
    leadCutoff: 2400,
  },
  lofi_podcast: {
    bpm: 88,
    bassNotes: [65.4, 0, 0, 0, 55, 0, 0, 0, 73.4, 0, 0, 0, 49, 0, 0, 0],
    leadNotes: [261.6, 0, 329.6, 0, 220, 0, 261.6, 0, 293.6, 0, 349.2, 0, 246.9, 0, 293.6, 0],
    chordNotes: [
      [130.8, 164.8, 196, 246.9],
      [110, 130.8, 164.8, 196],
    ],
    kickSteps: [0, 7, 10],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    bassWave: 'sine',
    leadWave: 'triangle',
    leadCutoff: 1500,
  },
  cinematic_tension: {
    bpm: 108,
    bassNotes: [49, 49, 0, 49, 51.9, 51.9, 0, 49, 43.65, 43.65, 0, 49, 49, 0, 55, 0],
    leadNotes: [196, 0, 0, 233.1, 0, 0, 261.6, 0, 196, 0, 0, 220, 0, 0, 196, 0],
    chordNotes: [
      [98, 146.8, 196],
      [87.3, 130.8, 174.6],
    ],
    kickSteps: [0, 6, 8, 14],
    snareSteps: [12],
    hatSteps: [2, 4, 10, 14],
    bassWave: 'sawtooth',
    leadWave: 'sawtooth',
    leadCutoff: 1350,
  },
  trap_viral: {
    bpm: 138,
    bassNotes: [58.3, 0, 0, 58.3, 0, 0, 69.3, 0, 58.3, 0, 51.9, 0, 46.2, 0, 51.9, 0],
    leadNotes: [349.2, 0, 415.3, 0, 466.1, 0, 415.3, 0, 349.2, 0, 311.1, 0, 349.2, 0, 415.3, 0],
    chordNotes: [
      [116.5, 174.6, 233.1],
      [103.8, 155.6, 207.7],
    ],
    kickSteps: [0, 3, 8, 11, 14],
    snareSteps: [4, 12],
    hatSteps: [0, 1, 2, 4, 6, 7, 8, 10, 12, 13, 14, 15],
    bassWave: 'triangle',
    leadWave: 'triangle',
    leadCutoff: 2300,
  },
  upbeat_creator: {
    bpm: 118,
    bassNotes: [73.4, 0, 87.3, 0, 98, 0, 87.3, 0, 65.4, 0, 82.4, 0, 98, 0, 110, 0],
    leadNotes: [293.6, 0, 369.9, 440, 0, 369.9, 293.6, 0, 261.6, 0, 329.6, 392, 0, 329.6, 261.6, 0],
    chordNotes: [
      [146.8, 185, 220],
      [130.8, 164.8, 196],
    ],
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    bassWave: 'triangle',
    leadWave: 'triangle',
    leadCutoff: 2600,
  },
};

function createNoiseBuffer(ctx: AudioContext, durationSec = 1.0): AudioBuffer {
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
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private intervalId: number | null = null;
  private stepIndex = 0;
  private activeTrackId = 'tech_pulse';
  private volume = 0.42;
  private sfxVolume = 0.72;
  private duckMultiplier = 1;
  private isPlaying = false;
  private auditioningTrackId: string | null = null;

  public ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.streamDest = this.ctx.createMediaStreamDestination();

      // Studio Master Bus Compressor for punchy, broadcast-ready loudness without clipping
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.14;

      const makeupGain = this.ctx.createGain();
      makeupGain.gain.value = 1.45;

      this.compressor.connect(makeupGain);
      makeupGain.connect(this.ctx.destination);
      makeupGain.connect(this.streamDest);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume * this.duckMultiplier;
      this.masterGain.connect(this.compressor);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.compressor);

      this.noiseBuffer = createNoiseBuffer(this.ctx, 1.0);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public async unlockAndResume(): Promise<AudioContext> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Browser may require a direct click gesture; will resume on next interaction
      }
    }
    return ctx;
  }

  public getMixDestination(): MediaStreamAudioDestinationNode | null {
    this.ensureContext();
    return this.streamDest;
  }

  public getAudioStream(): MediaStream | null {
    this.ensureContext();
    return this.streamDest ? this.streamDest.stream : null;
  }

  public getAuditioningTrackId(): string | null {
    return this.auditioningTrackId;
  }

  public setDucked(ducked: boolean) {
    // Keep music clearly audible beneath speech (0.58 instead of burying at 0.36)
    this.duckMultiplier = ducked ? 0.58 : 1;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.volume * this.duckMultiplier,
        this.ctx.currentTime,
        0.06
      );
    }
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.volume * this.duckMultiplier,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  public setSfxVolume(vol: number) {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.04);
    }
  }

  /**
   * Synthesize punchy viral video editing Sound Effects (SFX) on the unified
   * Web Audio master bus so they play cleanly live AND bake into HD exports.
   */
  public playSfx(effect: SfxEffectName, volumeOverride?: number) {
    const ctx = this.ensureContext();
    const fire = () => {
      if (!this.sfxGain || !this.noiseBuffer || !this.ctx) return;
      const now = this.ctx.currentTime + 0.008;
      const scale =
        volumeOverride !== undefined ? Math.max(0, Math.min(1.2, volumeOverride)) : 1;

      if (effect === 'boom') {
        // Deep cinematic sub-drop + punch transient for frame-1 viral hook
        const osc = this.ctx.createOscillator();
        const subGain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(132, now);
        osc.frequency.exponentialRampToValueAtTime(34, now + 0.58);
        subGain.gain.setValueAtTime(0.001, now);
        subGain.gain.linearRampToValueAtTime(0.95 * scale, now + 0.012);
        subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
        osc.connect(subGain);
        subGain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.72);

        // Crisp low-mid impact crack
        const hit = this.ctx.createBufferSource();
        hit.buffer = this.noiseBuffer;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(650, now);
        const hGain = this.ctx.createGain();
        hGain.gain.setValueAtTime(0.45 * scale, now);
        hGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        hit.connect(lp);
        lp.connect(hGain);
        hGain.connect(this.sfxGain);
        hit.start(now);
        hit.stop(now + 0.16);
      } else if (effect === 'whoosh') {
        // Wide filtered air-sweep transition for zoom cuts & transitions
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.value = 1.4;
        filter.frequency.setValueAtTime(240, now);
        filter.frequency.exponentialRampToValueAtTime(2800, now + 0.14);
        filter.frequency.exponentialRampToValueAtTime(360, now + 0.36);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.62 * scale, now + 0.12);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        src.start(now);
        src.stop(now + 0.4);
      } else if (effect === 'pop') {
        // Crisp creator bubble pop for emphasized caption words
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(980, now + 0.055);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.5 * scale, now + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.1);
      } else if (effect === 'riser') {
        // Dramatic upward tension sweep before punchline
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.value = 2.4;
        filter.frequency.setValueAtTime(300, now);
        filter.frequency.exponentialRampToValueAtTime(3800, now + 0.72);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.48 * scale, now + 0.65);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.76);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        src.start(now);
        src.stop(now + 0.78);
      } else if (effect === 'ding') {
        // Clean harmonic bell chime for stats / key numbers
        const osc = this.ctx.createOscillator();
        const overtone = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        overtone.type = 'sine';
        osc.frequency.setValueAtTime(1318.5, now);
        overtone.frequency.setValueAtTime(2637, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.44 * scale, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
        osc.connect(gain);
        overtone.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        overtone.start(now);
        osc.stop(now + 0.45);
        overtone.stop(now + 0.45);
      } else if (effect === 'shutter') {
        // Double-click camera shutter snap for B-roll / zoom cut transitions
        [0, 0.055].forEach((offset) => {
          if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
          const src = this.ctx.createBufferSource();
          src.buffer = this.noiseBuffer;
          const hp = this.ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.setValueAtTime(2200, now + offset);
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.55 * scale, now + offset);
          g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.04);
          src.connect(hp);
          hp.connect(g);
          g.connect(this.sfxGain);
          src.start(now + offset);
          src.stop(now + offset + 0.045);
        });
      } else if (effect === 'glitch') {
        // Fast digital stutter bass zap for hook reveals
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(180, now);
        osc.frequency.setValueAtTime(340, now + 0.04);
        osc.frequency.setValueAtTime(95, now + 0.09);
        gain.gain.setValueAtTime(0.42 * scale, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.18);
      }
    };

    if (ctx.state === 'suspended') {
      void ctx.resume().then(fire).catch(() => {});
    } else {
      fire();
    }
  }

  public start(trackId: string, volume: number, ducked = false, isAudition = false) {
    this.stop();
    this.activeTrackId = PATTERNS[trackId] ? trackId : 'tech_pulse';
    this.volume = Math.max(0, Math.min(1, volume));
    this.duckMultiplier = ducked ? 0.58 : 1;
    this.auditioningTrackId = isAudition ? this.activeTrackId : null;

    const ctx = this.ensureContext();
    const beginLoop = () => {
      if (!this.isPlaying || !this.ctx || !this.masterGain) return;
      this.masterGain.gain.setValueAtTime(this.volume * this.duckMultiplier, this.ctx.currentTime);
      const pattern = PATTERNS[this.activeTrackId];
      const stepMs = (60 / pattern.bpm / 4) * 1000;
      this.stepIndex = 0;

      this.triggerStep(pattern, 0);
      this.intervalId = window.setInterval(() => {
        if (!this.isPlaying) return;
        this.stepIndex = (this.stepIndex + 1) % 16;
        this.triggerStep(pattern, this.stepIndex);
      }, stepMs);
    };

    this.isPlaying = true;
    if (ctx.state === 'suspended') {
      void ctx.resume().then(beginLoop).catch(() => {});
    } else {
      beginLoop();
    }
  }

  public stop() {
    this.isPlaying = false;
    this.auditioningTrackId = null;
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  private triggerStep(pattern: TrackPattern, step: number) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime + 0.005;

    // Warm chord pad on bar downbeat (step 0) and mid-bar turnaround (step 8)
    if (step === 0 || step === 8) {
      const chord = pattern.chordNotes[step === 0 ? 0 : 1];
      if (chord) {
        const chordDur = (60 / pattern.bpm) * 1.9;
        this.playChordPad(now, chord, chordDur, 0.14);
      }
    }

    if (pattern.kickSteps.includes(step)) {
      this.playKick(now);
    }
    if (pattern.snareSteps.includes(step)) {
      this.playSnare(now);
    }
    if (pattern.hatSteps.includes(step)) {
      this.playHat(now, step % 2 === 1 ? 0.11 : 0.16);
    }

    const bassFreq = pattern.bassNotes[step];
    if (bassFreq > 0) {
      this.playTone(now, bassFreq, 0.26, pattern.bassWave, 0.48, 320);
    }

    const leadFreq = pattern.leadNotes[step];
    if (leadFreq > 0) {
      this.playTone(now, leadFreq, 0.18, pattern.leadWave, 0.24, pattern.leadCutoff);
    }
  }

  private playChordPad(time: number, freqs: number[], dur: number, peakPerVoice: number) {
    if (!this.ctx || !this.masterGain) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(920, time);

    const padGain = this.ctx.createGain();
    padGain.gain.setValueAtTime(0.001, time);
    padGain.gain.linearRampToValueAtTime(peakPerVoice, time + 0.08);
    padGain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    filter.connect(padGain);
    padGain.connect(this.masterGain);

    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.04);
    }
  }

  private playKick(time: number) {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(155, time);
    osc.frequency.exponentialRampToValueAtTime(38, time + 0.14);
    gain.gain.setValueAtTime(0.82, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.24);
  }

  private playSnare(time: number) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1850, time);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.36, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.13);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(time);
    src.stop(time + 0.15);

    // Tight snare body tone
    const body = this.ctx.createOscillator();
    const bGain = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(190, time);
    body.frequency.exponentialRampToValueAtTime(110, time + 0.07);
    bGain.gain.setValueAtTime(0.24, time);
    bGain.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
    body.connect(bGain);
    bGain.connect(this.masterGain);
    body.start(time);
    body.stop(time + 0.09);
  }

  private playHat(time: number, level = 0.15) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(6600, time);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(time);
    src.stop(time + 0.06);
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
    gain.gain.linearRampToValueAtTime(peakGain, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }
}

export const studioBeatEngine = new StudioBeatEngine();
