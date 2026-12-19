import { midiRatio, SONGS, songSteps, stepSeconds, type SongKey, type Timbre, type Wave } from './songs';

const VOLUME_KEY = 'pp.audio.v1';
const LOOKAHEAD_S = 0.25;
const TICK_MS = 60;
const MUSIC_FADE_S = 0.15;

export interface Volumes {
  master: number;
  music: number;
  sfx: number;
}

interface Tone {
  wave: Wave;
  from: number;
  to?: number;
  dur: number;
  gain: number;
  delay?: number;
}

interface MusicTrack {
  gain: GainNode;
  voices: Set<OscillatorNode>;
  scheduling: boolean;
}

/** Sound effects are short synthesised blips, so no audio files are shipped. */
const SFX: Record<string, Tone[]> = {
  parry: [{ wave: 'square', from: 1600, to: 900, dur: 0.09, gain: 0.25 }, { wave: 'sawtooth', from: 2400, to: 1200, dur: 0.05, gain: 0.12 }],
  hit: [{ wave: 'sawtooth', from: 220, to: 70, dur: 0.16, gain: 0.3 }],
  hurt: [{ wave: 'square', from: 300, to: 110, dur: 0.22, gain: 0.25 }],
  death: [{ wave: 'sawtooth', from: 260, to: 40, dur: 0.9, gain: 0.3 }],
  potion: [{ wave: 'sine', from: 500, to: 900, dur: 0.12, gain: 0.25 }, { wave: 'sine', from: 700, to: 1200, dur: 0.14, gain: 0.25, delay: 0.1 }],
  checkpoint: [{ wave: 'triangle', from: 660, dur: 0.1, gain: 0.3 }, { wave: 'triangle', from: 880, dur: 0.18, gain: 0.3, delay: 0.1 }],
  gate: [{ wave: 'sawtooth', from: 90, to: 60, dur: 0.5, gain: 0.18 }],
  spike: [{ wave: 'square', from: 900, to: 300, dur: 0.07, gain: 0.2 }],
  chomper: [{ wave: 'sawtooth', from: 140, to: 50, dur: 0.18, gain: 0.3 }],
  crumble: [{ wave: 'sawtooth', from: 120, to: 40, dur: 0.35, gain: 0.25 }],
  shadow: [{ wave: 'sine', from: 180, to: 540, dur: 0.6, gain: 0.25 }],
};

function loadVolumes(storage?: Storage): Volumes {
  const fallback: Volumes = { master: 0.8, music: 0.6, sfx: 0.8 };
  try {
    const raw = storage?.getItem(VOLUME_KEY);
    if (!raw) return fallback;
    const v = JSON.parse(raw) as Partial<Volumes>;
    const ok = (n: unknown, d: number): number => (typeof n === 'number' && n >= 0 && n <= 1 ? n : d);
    return { master: ok(v.master, fallback.master), music: ok(v.music, fallback.music), sfx: ok(v.sfx, fallback.sfx) };
  } catch {
    return fallback;
  }
}

/** Web Audio synth: SFX plus a small look-ahead step sequencer for the music (spec 08). */
export class AudioManager {
  volumes: Volumes;
  muted = false;
  private ctx?: AudioContext;
  private master?: GainNode;
  private musicBus?: GainNode;
  private musicTrack?: MusicTrack;
  private sfxBus?: GainNode;
  private timer?: number;
  private song?: SongKey;
  private nextStep = 0;
  private nextTime = 0;
  private pending?: SongKey;
  private readonly timbres = new Map<Timbre, PeriodicWave>();
  private readonly storage?: Storage;

  constructor(storage?: Storage) {
    this.storage = storage;
    this.volumes = loadVolumes(storage);
    // Browsers keep audio locked until the first gesture.
    const unlock = (): void => {
      const ctx = this.ensure();
      if (!ctx) return;
      if (ctx.state === 'running') {
        if (this.pending) this.playMusic(this.pending);
        return;
      }
      void ctx.resume().then(() => {
        if (this.pending) this.playMusic(this.pending);
      }).catch((error: unknown) => console.error('Unable to resume audio:', error));
    };
    window.addEventListener('keydown', unlock);
    window.addEventListener('pointerdown', unlock);
  }

  get currentSong(): SongKey | undefined {
    return this.song ?? this.pending;
  }

  private ensure(): AudioContext | undefined {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return undefined;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.musicBus = this.ctx.createGain();
    this.sfxBus = this.ctx.createGain();
    this.musicBus.connect(this.master);
    this.sfxBus.connect(this.master);
    this.master.connect(this.ctx.destination);
    this.applyVolumes();
    return this.ctx;
  }

  private applyVolumes(): void {
    if (!this.master || !this.musicBus || !this.sfxBus) return;
    this.master.gain.value = this.muted ? 0 : this.volumes.master;
    this.musicBus.gain.value = this.volumes.music;
    this.sfxBus.gain.value = this.volumes.sfx;
  }

  setVolume(channel: keyof Volumes, value: number): void {
    this.volumes[channel] = Math.min(1, Math.max(0, value));
    this.applyVolumes();
    try {
      this.storage?.setItem(VOLUME_KEY, JSON.stringify(this.volumes));
    } catch {
      // Private mode: volumes just don't persist.
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.applyVolumes();
    return this.muted;
  }

  play(key: string): void {
    const ctx = this.ctx;
    const tones = SFX[key];
    if (!ctx || !this.sfxBus || ctx.state !== 'running' || !tones) return;
    for (const t of tones) this.tone(this.sfxBus, t.wave, t.from, t.to, ctx.currentTime + (t.delay ?? 0), t.dur, t.gain);
  }

  playMusic(key: SongKey): void {
    if (this.song === key && this.timer !== undefined) return;
    const ctx = this.ensure();
    if (!ctx || ctx.state !== 'running') {
      this.pending = key;
      return;
    }
    this.pending = undefined;
    this.stopMusic();
    if (!this.musicBus) throw new Error('Music bus was not initialized');
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(1, ctx.currentTime + MUSIC_FADE_S);
    gain.connect(this.musicBus);
    this.musicTrack = { gain, voices: new Set(), scheduling: true };
    this.song = key;
    this.nextStep = 0;
    this.nextTime = ctx.currentTime + 0.05;
    this.timer = window.setInterval(() => this.pump(), TICK_MS);
    this.pump();
  }

  stopMusic(): void {
    this.pending = undefined;
    if (this.timer !== undefined) window.clearInterval(this.timer);
    this.timer = undefined;
    this.song = undefined;
    const track = this.musicTrack;
    this.musicTrack = undefined;
    if (!track || !this.ctx) return;
    track.scheduling = false;
    const now = this.ctx.currentTime;
    track.gain.gain.cancelScheduledValues(now);
    track.gain.gain.setValueAtTime(track.gain.gain.value, now);
    track.gain.gain.linearRampToValueAtTime(0, now + MUSIC_FADE_S);
    for (const voice of track.voices) voice.stop(now + MUSIC_FADE_S);
    if (track.voices.size === 0) track.gain.disconnect();
  }

  private pump(): void {
    const ctx = this.ctx;
    const track = this.musicTrack;
    if (!ctx || !track || !this.song) return;
    const song = SONGS[this.song];
    const total = songSteps(song);
    const dt = stepSeconds(song);
    if (this.nextTime < ctx.currentTime) this.nextTime = ctx.currentTime + 0.01;
    while (this.nextTime < ctx.currentTime + LOOKAHEAD_S) {
      for (const v of song.voices) {
        const n = v.notes[this.nextStep % v.notes.length];
        if (n != null) {
          const f = song.root * midiRatio(n);
          const voice = this.tone(track.gain, v.wave, f, undefined, this.nextTime, v.length * dt, v.gain, v.timbre);
          if (voice) {
            track.voices.add(voice);
            voice.onended = () => {
              track.voices.delete(voice);
              if (!track.scheduling && track.voices.size === 0) {
                track.gain.disconnect();
                if (this.musicTrack === track) this.musicTrack = undefined;
              }
            };
          }
        }
      }
      this.nextStep++;
      this.nextTime += dt;
      if (this.nextStep >= total) {
        if (song.loop) this.nextStep = 0;
        else {
          if (this.timer !== undefined) window.clearInterval(this.timer);
          this.timer = undefined;
          this.song = undefined;
          track.scheduling = false;
          if (track.voices.size === 0) {
            track.gain.disconnect();
            if (this.musicTrack === track) this.musicTrack = undefined;
          }
          return;
        }
      }
    }
  }

  private tone(bus: GainNode, wave: Wave, from: number, to: number | undefined, at: number, dur: number, gain: number, timbre?: Timbre): OscillatorNode | undefined {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    if (timbre) {
      let periodic = this.timbres.get(timbre);
      if (!periodic) {
        const harmonics = timbre === 'brass'
          ? [0, 1, 0.72, 0.5, 0.32, 0.18, 0.1]
          : [0, 1, 0.28, 0.48, 0.16, 0.08, 0.03];
        periodic = ctx.createPeriodicWave(new Float32Array(harmonics.length), new Float32Array(harmonics));
        this.timbres.set(timbre, periodic);
      }
      osc.setPeriodicWave(periodic);
    } else {
      osc.type = wave;
    }
    osc.frequency.setValueAtTime(from, at);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, at + dur);
    env.gain.setValueAtTime(0.0001, at);
    const attack = timbre === 'choir' ? Math.min(0.12, dur * 0.25) : Math.min(0.01, dur * 0.25);
    env.gain.exponentialRampToValueAtTime(gain, at + attack);
    if (timbre) {
      const sustain = gain * (timbre === 'choir' ? 0.7 : 0.55);
      env.gain.exponentialRampToValueAtTime(sustain, at + Math.min(dur * 0.5, attack + 0.08));
      env.gain.setValueAtTime(sustain, at + dur * 0.8);
    }
    env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(env).connect(bus);
    osc.start(at);
    osc.stop(at + dur + 0.02);
    return osc;
  }
}

let shared: AudioManager | undefined;

/** One manager for the whole page, so music survives scene changes. */
export function audio(): AudioManager {
  if (!shared) {
    let storage: Storage | undefined;
    try {
      storage = window.localStorage;
    } catch {
      storage = undefined;
    }
    shared = new AudioManager(storage);
  }
  return shared;
}
