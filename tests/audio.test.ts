import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '../src/audio/audioManager';
import { SONGS, midiRatio, songSteps, stepSeconds } from '../src/audio/songs';

describe('songs', () => {
  it('midiRatio doubles per octave', () => {
    expect(midiRatio(12)).toBeCloseTo(2);
    expect(midiRatio(0)).toBe(1);
  });

  class FakeParam {
    value = 1;
    events: { kind: string; value: number; time: number }[] = [];

    setValueAtTime(value: number, time: number): void {
      this.value = value;
      this.events.push({ kind: 'set', value, time });
    }

    linearRampToValueAtTime(value: number, time: number): void {
      this.events.push({ kind: 'linear', value, time });
    }

    exponentialRampToValueAtTime(value: number, time: number): void {
      this.events.push({ kind: 'exponential', value, time });
    }

    cancelScheduledValues(time: number): void {
      this.events.push({ kind: 'cancel', value: 0, time });
    }
  }

  class FakeGain {
    gain = new FakeParam();
    disconnected = false;
    connect<T>(destination: T): T { return destination; }
    disconnect(): void { this.disconnected = true; }
  }

  class FakeOscillator {
    type = '';
    frequency = new FakeParam();
    onended: (() => void) | null = null;
    stops: number[] = [];
    connect<T>(destination: T): T { return destination; }
    setPeriodicWave(): void {}
    start(): void {}
    stop(time: number): void { this.stops.push(time); }
  }

  class FakeAudioContext {
    static initialState: 'running' | 'suspended' = 'running';
    static last: FakeAudioContext;
    state = FakeAudioContext.initialState;
    currentTime = 0;
    destination = {};
    gains: FakeGain[] = [];
    oscillators: FakeOscillator[] = [];
    private finishResume?: () => void;

    constructor() { FakeAudioContext.last = this; }
    createGain(): FakeGain {
      const node = new FakeGain();
      this.gains.push(node);
      return node;
    }
    createOscillator(): FakeOscillator {
      const node = new FakeOscillator();
      this.oscillators.push(node);
      return node;
    }
    createPeriodicWave(): object { return {}; }
    resume(): Promise<void> {
      return new Promise((resolve) => {
        this.finishResume = () => {
          this.state = 'running';
          resolve();
        };
      });
    }
    completeResume(): void { this.finishResume?.(); }
  }

  function installFakeAudio(): Map<string, () => void> {
    const listeners = new Map<string, () => void>();
    vi.useFakeTimers();
    vi.stubGlobal('window', {
      AudioContext: FakeAudioContext,
      addEventListener: (name: string, listener: () => void) => listeners.set(name, listener),
      setInterval: globalThis.setInterval,
      clearInterval: globalThis.clearInterval,
    });
    return listeners;
  }

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    FakeAudioContext.initialState = 'running';
  });

  describe('music playback', () => {
    it('starts pending music after audio unlock and cancels a stopped request', async () => {
      FakeAudioContext.initialState = 'suspended';
      const listeners = installFakeAudio();
      const audio = new AudioManager();
      audio.playMusic('dungeon');
      listeners.get('keydown')?.();
      FakeAudioContext.last.completeResume();
      await Promise.resolve();
      expect(audio.currentSong).toBe('dungeon');
      expect(FakeAudioContext.last.oscillators.length).toBeGreaterThan(0);
      audio.stopMusic();

      FakeAudioContext.initialState = 'suspended';
      const stopped = new AudioManager();
      stopped.playMusic('fight');
      listeners.get('keydown')?.();
      stopped.stopMusic();
      FakeAudioContext.last.completeResume();
      await Promise.resolve();
      expect(stopped.currentSong).toBeUndefined();
      expect(FakeAudioContext.last.oscillators).toHaveLength(0);
    });

    it('fades between songs and sustains the synthesized instruments', () => {
      installFakeAudio();
      const audio = new AudioManager();
      audio.playMusic('dungeon');
      const ctx = FakeAudioContext.last;
      const oldVoices = [...ctx.oscillators];
      expect(ctx.gains.some((node) => node.gain.events.filter((event) => event.kind === 'set').length > 1)).toBe(true);

      ctx.currentTime = 1;
      audio.playMusic('fight');
      expect(audio.currentSong).toBe('fight');
      expect(oldVoices.every((voice) => voice.stops.at(-1) === 1.15)).toBe(true);
      for (const voice of oldVoices) voice.onended?.();
      expect(ctx.gains.some((node) => node.disconnected)).toBe(true);
      audio.stopMusic();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('lets the last notes of a non-looping song finish', () => {
      installFakeAudio();
      const audio = new AudioManager();
      audio.playMusic('victory');
      const ctx = FakeAudioContext.last;
      for (let i = 0; i < 40; i++) {
        ctx.currentTime += 0.1;
        vi.advanceTimersByTime(100);
      }
      expect(audio.currentSong).toBeUndefined();
      expect(ctx.oscillators.every((voice) => voice.stops.length === 1)).toBe(true);
      for (const voice of ctx.oscillators) voice.onended?.();
      expect(ctx.gains.some((node) => node.disconnected)).toBe(true);
    });

    it('does not replay a backlog of notes after the scheduler is delayed', () => {
      installFakeAudio();
      const audio = new AudioManager();
      audio.playMusic('dungeon');
      const ctx = FakeAudioContext.last;
      const before = ctx.oscillators.length;
      ctx.currentTime = 100;
      vi.advanceTimersByTime(60);
      const newVoices = ctx.oscillators.slice(before);
      expect(newVoices.length).toBeLessThan(20);
      expect(newVoices.every((voice) => voice.frequency.events[0]!.time >= 100)).toBe(true);
      audio.stopMusic();
    });
  });

  it.each(Object.entries(SONGS))('%s has sane timing and notes', (_name, song) => {
    expect(stepSeconds(song)).toBeGreaterThan(0.05);
    expect(songSteps(song)).toBeGreaterThan(0);
    for (const v of song.voices) {
      expect(v.length).toBeGreaterThan(0);
      expect(v.notes.some((n) => n !== null)).toBe(true);
      // Looping voices must divide the loop length or they drift out of phase.
      if (song.loop) expect(songSteps(song) % v.notes.length).toBe(0);
    }
  });
});
