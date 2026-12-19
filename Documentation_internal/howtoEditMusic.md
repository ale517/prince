# How the music system is built

This game does not use MIDI files or external audio assets. The music is generated in code using the Web Audio API.

## 1) Where the music lives

The relevant files are:
- `src/audio/songs.ts` — song data and note patterns
- `src/audio/audioManager.ts` — Web Audio sequencer and playback logic
- `src/scenes/UIScene.ts` — switches music by game state

## 2) The music data format

In `src/audio/songs.ts`, each song is a plain data object. For example, this simplified song uses the same format as the current dungeon track:

```ts
const example: Song = {
  root: 110,
  bpm: 84,
  stepsPerBeat: 4,
  loop: true,
  voices: [
    { wave: 'triangle', gain: 0.32, notes: BASS, length: 3 },
    { wave: 'square', gain: 0.05, notes: ARP, length: 1 },
    { wave: 'sine', gain: 0.16, notes: LEAD, length: 5 },
  ],
};
```

This defines:
- `root`: base frequency in Hz
- `bpm`: tempo
- `stepsPerBeat`: timing grid
- `loop`: whether it repeats
- `voices`: multiple melodic layers playing together

A voice contains `notes`, where each item is either:
- a number = semitone offset above the root
- `null` = rest

Example:

```ts
const BASS: (number | null)[] = [
  0, _, _, _, 0, _, 7, _, 0, _, _, _, 0, _, 7, _,
];
```

That means the bass line plays a sequence of notes, with rests between them.

## 3) How the sequencer works

`AudioManager` in `src/audio/audioManager.ts` creates an `AudioContext`, connects gain nodes, and schedules notes in a loop.

The scheduler steps each song forward and emits tones for its voices. Tracks fade in and out when the music changes, while brass and choir notes sustain before fading away. A song requested before the browser unlocks audio starts after the unlock completes.

## 4) SFX are also generated

The file also contains a set of synthesized sound effects:

```ts
const SFX: Record<string, Tone[]> = {
  parry: [...],
  hit: [...],
  hurt: [...],
  death: [...],
  potion: [...],
  checkpoint: [...],
  gate: [...],
  spike: [...],
  chomper: [...],
  crumble: [...],
  shadow: [...],
};
```

These are short oscillator bursts with different waveforms, pitch, length, and volume.

## 5) How the game chooses music

The music selection is controlled in `src/scenes/UIScene.ts`:

```ts
private updateMusic(gs: GameScene, fighting: boolean): void {
  const a = audio();
  if (gs.phase === 'won') {
    if (a.currentSong !== 'victory' && !this.victoryPlayed) {
      this.victoryPlayed = true;
      a.playMusic('victory');
    }
    return;
  }
  this.victoryPlayed = false;
  if (gs.phase === 'dead' || gs.phase === 'timeup') a.stopMusic();
  else a.playMusic(fighting ? 'fight' : 'dungeon');
}
```

So:
- normal exploration = `dungeon`
- active combat = `fight`
- victory = `victory`
- death/time out = stop music

## 6) How to edit or add music

To create a new track, edit `src/audio/songs.ts` and add a new song object:

```ts
export const MYSTERY: Song = {
  root: 130,
  bpm: 96,
  stepsPerBeat: 4,
  loop: true,
  voices: [
    { wave: 'triangle', gain: 0.2, notes: [0, _, 7, _, 12, _, 7, _], length: 2 },
    { wave: 'sine', gain: 0.12, notes: [12, _, 15, _, 19, _, 15, _], length: 1 },
  ],
};
```

Then add it to the export list:

```ts
export const SONGS = { dungeon: DUNGEON, fight: FIGHT, victory: VICTORY, mystery: MYSTERY } as const;
```

And select it somewhere in the game with:

```ts
audio().playMusic('mystery');
```

## 7) How to edit sound effects

If you want to change an effect like a checkpoint or hit sound, edit the `SFX` object in `src/audio/audioManager.ts`.

Example:

```ts
checkpoint: [{ wave: 'triangle', from: 660, dur: 0.1, gain: 0.3 }, { wave: 'triangle', from: 880, dur: 0.18, gain: 0.3, delay: 0.1 }],
```

Each entry is a tone definition:
- `wave`: oscillator type (`square`, `triangle`, `sawtooth`, `sine`)
- `from`: start frequency
- `to`: optional end frequency
- `dur`: duration
- `gain`: volume
- `delay`: optional offset before firing

## 8) Summary

The audio system is intentionally simple and code-driven:
- songs are just arrays of note data
- SFX are short synth tones
- music is selected by game phase
- the Web Audio API handles playback

This makes it easy to prototype and tune music without external asset files.
