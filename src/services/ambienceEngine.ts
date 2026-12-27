import type { AmbiencePreset } from '../types/audiory';

/**
 * Commercially clean procedural Web Audio API soundscape generator for
 * Audiory Immersive Narration mode. Synthesizes soft, non-distracting ambient
 * beds directly in the browser with zero external audio copyright dependencies.
 */
class AmbienceEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeNodes: AudioNode[] = [];
  private currentPreset: AmbiencePreset = 'none';
  private isPlaying = false;
  private targetVolume = 0.22;
  private customAudio: HTMLAudioElement | null = null;
  private customUrl: string | null = null;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;
      this.masterGain.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  private stopNodes(): void {
    for (const node of this.activeNodes) {
      try {
        if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
          (node as OscillatorNode).stop();
        }
        node.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeNodes = [];
  }

  private createNoiseBuffer(ctx: AudioContext, seconds = 4, type: 'pink' | 'brown' = 'pink'): AudioBuffer {
    const length = ctx.sampleRate * seconds;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    if (type === 'brown') {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 2.4;
      }
    } else {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
        b6 = white * 0.115926;
      }
    }
    return buffer;
  }

  private buildPreset(preset: AmbiencePreset): void {
    const ctx = this.ensureContext();
    if (!this.masterGain) return;
    this.stopNodes();

    if (preset === 'none') return;

    const addChord = (freqs: number[], gainVal: number, filterHz: number) => {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = filterHz;
      const g = ctx.createGain();
      g.gain.value = gainVal;
      filter.connect(g);
      g.connect(this.masterGain!);
      this.activeNodes.push(filter, g);

      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.value = f;
        osc.detune.value = (idx - 1) * 4;
        osc.connect(filter);
        osc.start();
        this.activeNodes.push(osc);
      });
    };

    if (preset === 'warm-library') {
      const noise = ctx.createBufferSource();
      noise.buffer = this.createNoiseBuffer(ctx, 5, 'brown');
      noise.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      const g = ctx.createGain();
      g.gain.value = 0.25;
      noise.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);
      noise.start();
      this.activeNodes.push(noise, filter, g);
      addChord([130.81, 196.0, 261.63], 0.07, 420);
    } else if (preset === 'soft-rain') {
      const noise = ctx.createBufferSource();
      noise.buffer = this.createNoiseBuffer(ctx, 6, 'pink');
      noise.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 950;
      band.Q.value = 0.6;
      const g = ctx.createGain();
      g.gain.value = 0.42;
      noise.connect(band);
      band.connect(g);
      g.connect(this.masterGain);
      noise.start();
      this.activeNodes.push(noise, band, g);
      addChord([146.83, 220.0], 0.04, 340);
    } else if (preset === 'deep-focus') {
      addChord([110.0, 164.81, 220.0], 0.08, 300);
    } else if (preset === 'dusk-breeze') {
      const noise = ctx.createBufferSource();
      noise.buffer = this.createNoiseBuffer(ctx, 6, 'brown');
      noise.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 260;
      const g = ctx.createGain();
      g.gain.value = 0.28;
      noise.connect(lp);
      lp.connect(g);
      g.connect(this.masterGain);
      noise.start();
      this.activeNodes.push(noise, lp, g);
      addChord([146.83, 196.0, 293.66], 0.075, 480);
    } else if (preset === 'coastal-waves') {
      const noise = ctx.createBufferSource();
      noise.buffer = this.createNoiseBuffer(ctx, 6, 'brown');
      noise.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.11;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 210;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      const g = ctx.createGain();
      g.gain.value = 0.48;
      noise.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);
      noise.start();
      lfo.start();
      this.activeNodes.push(noise, filter, lfo, lfoGain, g);
    }
  }

  private stopCustomAudio(): void {
    if (this.customAudio) {
      this.customAudio.pause();
    }
  }

  public start(preset: AmbiencePreset, volume: number): void {
    this.targetVolume = Math.max(0, Math.min(1, volume));
    if (preset === 'none' || preset === 'custom') {
      this.stop();
      return;
    }

    // Stop any custom uploaded track before starting procedural ambience
    this.stopCustomAudio();

    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => undefined);
    }

    if (this.currentPreset !== preset || !this.isPlaying) {
      this.currentPreset = preset;
      this.buildPreset(preset);
      this.isPlaying = true;
    }

    if (this.masterGain) {
      const now = ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.targetVolume * 0.45, now, 0.45);
    }
  }

  public startCustom(url: string, volume: number): void {
    this.targetVolume = Math.max(0, Math.min(1, volume));
    // Fade out procedural oscillators
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0, now, 0.2);
      this.stopNodes();
    }
    this.currentPreset = 'custom';
    this.isPlaying = true;

    if (!this.customAudio) {
      this.customAudio = new Audio();
      this.customAudio.loop = true;
      this.customAudio.preload = 'auto';
    }
    if (this.customUrl !== url) {
      this.customUrl = url;
      this.customAudio.src = url;
    }
    this.customAudio.volume = this.targetVolume;
    this.customAudio.play().catch(() => undefined);
  }

  public setVolume(volume: number): void {
    this.targetVolume = Math.max(0, Math.min(1, volume));
    if (this.currentPreset === 'custom' && this.customAudio) {
      this.customAudio.volume = this.targetVolume;
    }
    if (this.ctx && this.masterGain && this.isPlaying && this.currentPreset !== 'custom') {
      this.masterGain.gain.setTargetAtTime(this.targetVolume * 0.45, this.ctx.currentTime, 0.15);
    }
  }

  public stop(): void {
    this.isPlaying = false;
    this.stopCustomAudio();
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0, now, 0.25);
      const snapshotPreset = this.currentPreset;
      setTimeout(() => {
        if (!this.isPlaying && this.currentPreset === snapshotPreset) {
          this.stopNodes();
        }
      }, 900);
    } else {
      this.stopNodes();
    }
  }
}

export const ambienceEngine = new AmbienceEngine();
