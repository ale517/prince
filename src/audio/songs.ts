/** Original chiptune tracks as plain data, so the sequencer can be tested without a sound card. */

export type Wave = 'square' | 'triangle' | 'sawtooth' | 'sine';
export type Timbre = 'brass' | 'choir';

export interface Voice {
  wave: Wave;
  timbre?: Timbre;
  gain: number;
  /** One entry per step: semitones above `root`, or null for a rest. */
  notes: (number | null)[];
  /** Note length in steps. */
  length: number;
}

export interface Song {
  /** Root frequency in Hz. */
  root: number;
  bpm: number;
  /** Steps per beat (4 = sixteenth notes). */
  stepsPerBeat: number;
  loop: boolean;
  voices: Voice[];
}

const _ = null;

// An original melody using a Hijaz-inspired A, Bb, C#, D, E, F, G palette.
const BASS: (number | null)[] = [
  0, _, _, _, _, _, 7, _, 0, _, _, _, _, _, 7, _,
  0, _, _, _, _, _, 5, _, 0, _, _, _, _, _, 7, _,
  0, _, _, _, _, _, 7, _, 0, _, _, _, _, _, 8, _,
  0, _, _, _, _, _, 7, _, 0, _, _, _, _, _, _, _,
];

const ARP: (number | null)[] = [
  12, _, _, 19, _, _, 24, _, 19, _, _, 17, _, _, 16, _,
  12, _, _, 17, _, _, 20, _, 17, _, _, 16, _, _, 13, _,
  12, _, _, 19, _, _, 24, _, 19, _, _, 20, _, _, 17, _,
  12, _, _, 19, _, _, 16, _, 13, _, _, 16, _, _, 12, _,
];

const LEAD: (number | null)[] = [
  12, _, _, 13, 16, _, _, 17, 19, _, _, _, 17, _, 16, _,
  13, _, _, 12, 13, _, 16, _, 17, _, _, _, 16, _, 13, _,
  12, _, _, 16, 17, _, _, 19, 20, _, 19, _, 17, _, 16, _,
  17, _, _, 16, 13, _, 16, _, 12, _, _, _, _, _, _, _,
];

export const DUNGEON: Song = {
  root: 110,
  bpm: 96,
  stepsPerBeat: 4,
  loop: true,
  voices: [
    { wave: 'triangle', gain: 0.18, notes: BASS, length: 4 },
    { wave: 'triangle', gain: 0.08, notes: ARP, length: 2 },
    { wave: 'sawtooth', timbre: 'brass', gain: 0.07, notes: LEAD, length: 3 },
    { wave: 'sine', timbre: 'choir', gain: 0.045, notes: [12, _, _, _, _, _, _, _, 19, _, _, _, _, _, _, _], length: 8 },
    { wave: 'sine', gain: 0.16, notes: [-12, _, _, _, _, _, -12, _, _, _, -12, _, _, _, _, _], length: 1 },
    { wave: 'triangle', gain: 0.035, notes: [_, _, _, _, 7, _, _, _, _, _, _, _, 7, _, 7, _], length: 1 },
  ],
};

// Faster and harder while a guard is awake.
const FIGHT_BASS: (number | null)[] = [
  0, _, _, 0, _, _, 7, _, 0, _, _, 0, _, _, 5, _,
  0, _, _, 0, _, _, 7, _, 0, _, _, 0, _, _, 1, _,
];
const FIGHT_LEAD: (number | null)[] = [
  12, _, 13, _, 16, _, 17, _, 19, _, 17, _, 16, _, 13, _,
  12, _, 13, _, 16, _, 17, _, 20, _, 19, _, 16, 13, 12, _,
];

export const FIGHT: Song = {
  root: 110,
  bpm: 132,
  stepsPerBeat: 4,
  loop: true,
  voices: [
    { wave: 'triangle', gain: 0.16, notes: FIGHT_BASS, length: 2 },
    { wave: 'sawtooth', timbre: 'brass', gain: 0.075, notes: FIGHT_LEAD, length: 2 },
    { wave: 'sine', timbre: 'choir', gain: 0.035, notes: [12, _, _, _, _, _, _, _, 19, _, _, _, _, _, _, _], length: 8 },
    { wave: 'sine', gain: 0.2, notes: [-12, _, _, _, _, _, -12, _, _, _, -12, _, _, _, _, _], length: 1 },
    { wave: 'triangle', gain: 0.04, notes: [_, _, _, _, 7, _, _, _, _, _, _, _, 7, _, 7, _], length: 1 },
  ],
};

export const VICTORY: Song = {
  root: 220,
  bpm: 120,
  stepsPerBeat: 2,
  loop: false,
  voices: [
    { wave: 'square', gain: 0.08, notes: [0, 4, 7, 12, _, 7, 12, 16, _, _, _, _], length: 2 },
    { wave: 'triangle', gain: 0.22, notes: [-12, _, _, -5, _, _, 0, _, _, _, _, _], length: 3 },
  ],
};

export const SONGS = { dungeon: DUNGEON, fight: FIGHT, victory: VICTORY } as const;
export type SongKey = keyof typeof SONGS;

export const midiRatio = (semitones: number): number => 2 ** (semitones / 12);

/** Seconds per step. */
export const stepSeconds = (s: Song): number => 60 / s.bpm / s.stepsPerBeat;

/** Total steps before the song loops or ends. */
export const songSteps = (s: Song): number => Math.max(...s.voices.map((v) => v.notes.length));
