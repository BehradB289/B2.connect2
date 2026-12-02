/**
 * Procedural Web Audio API Ambient Rain Synthesizer & Soft Classroom Chimes.
 * Zero external audio assets required; handles iOS/Safari AudioContext unlock cleanly.
 */
export class RainAudioEngine {
  private ctx: AudioContext | null = null;
  private rainGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private isPlaying = false;
  private volume = 0.28;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock(): void {
    this.ensureContext();
  }

  setVolume(vol0to100: number): void {
    this.volume = Math.max(0, Math.min(1, vol0to100 / 100));
    if (this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(this.volume * 0.22, this.ctx.currentTime, 0.08);
    }
  }

  startRain(vol0to100: number): void {
    this.volume = Math.max(0, Math.min(1, vol0to100 / 100));
    if (this.isPlaying) {
      this.setVolume(vol0to100);
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Synthesize soft brown/pink-filtered rain noise buffer (4 seconds looping)
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 4;
    const buffer = ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
        b6 = white * 0.115926;
      }
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 1150;

    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 180;

    const gain = ctx.createGain();
    gain.gain.value = 0.001;
    gain.gain.setTargetAtTime(this.volume * 0.22, ctx.currentTime, 0.25);

    source.connect(highpass);
    highpass.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(ctx.destination);

    source.start();
    this.rainSource = source;
    this.rainGain = gain;
    this.isPlaying = true;
  }

  stopRain(): void {
    if (!this.isPlaying) return;
    try {
      this.rainSource?.stop();
      this.rainSource?.disconnect();
      this.rainGain?.disconnect();
    } catch {
      // Ignore already stopped
    }
    this.rainSource = null;
    this.rainGain = null;
    this.isPlaying = false;
  }

  playChime(kind: 'join' | 'chat' | 'hand' | 'timer'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;

    const freqMap = {
      join: [440, 554.37],
      chat: [523.25, 659.25],
      hand: [587.33, 783.99],
      timer: [440, 587.33, 880],
    };
    const notes = freqMap[kind];
    osc.type = 'sine';
    osc.frequency.setValueAtTime(notes[0], now);
    if (notes[1]) osc.frequency.setValueAtTime(notes[1], now + 0.09);
    if (notes[2]) osc.frequency.setValueAtTime(notes[2], now + 0.18);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.055, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (notes.length === 3 ? 0.45 : 0.24));

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.5);
  }
}

export const rainAudioEngine = new RainAudioEngine();
