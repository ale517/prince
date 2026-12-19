# Changing music and sound

## Current audio system

The game synthesizes music and effects with the browser's Web Audio API; it does not currently load music files. Song data lives in [`songs.ts`](../src/audio/songs.ts), playback and synthesized effects in [`audioManager.ts`](../src/audio/audioManager.ts), and music selection in [`UIScene.ts`](../src/scenes/UIScene.ts).

| Situation | Current song |
| --- | --- |
| Menu or exploration | `dungeon` |
| A living, awake guard is on the current screen | `fight` |
| Level completed | `victory`, once |
| Death or time expired | Music stops |

The normal and fight tracks use synthesized brass-like and wordless choir-like timbres; these are oscillators, not recordings of real instruments or singers. Browsers require a user gesture before audio can start. Press a key or click the game; `M` or the speaker icon toggles mute, and the pause menu has master, music, and effects volume controls.

## Edit an existing song

In `songs.ts`, each song has a root frequency, BPM, steps per beat, loop flag, and voices. A voice contains a waveform, optional `brass` or `choir` timbre, gain, note length in steps, and an array of notes. A number is a semitone offset from the root, including negative values; `null` is a rest.

For example, change a phrase in `LEAD`, adjust `DUNGEON.bpm`, or adjust a voice's gain or length. Keep gains modest to avoid distortion when voices overlap. For looping songs, each voice's note-array length must divide the overall loop length; [`audio.test.ts`](../tests/audio.test.ts) checks this.

## Add a new synthesized song

1. Define a `Song` in `songs.ts` and add it to the exported `SONGS` object. `SongKey` is derived from that object.
2. Decide when it should play. Update the relevant selection logic in `UIScene.updateMusic()` or `MenuScene`, rather than calling `playMusic()` once and expecting it to persist: the HUD selects music repeatedly during gameplay.
3. Preserve the existing exploration, fight, victory, and stop behavior unless intentionally changing it. Check transitions and avoid restarting the same song on every frame.
4. Run `npm test -- tests\audio.test.ts` and `npm run typecheck`; listen to the loop and all transitions after a browser gesture.

`AudioManager` uses a short look-ahead scheduler and fades between tracks. Brass and choir voices use sustained envelopes; a non-looping song's final notes finish naturally. Stopping music fades out scheduled notes, and playback begins after the browser finishes unlocking audio.

## Change sound effects

Edit the `SFX` tone definitions in `audioManager.ts`. Tones specify oscillator waveform, starting and optional ending frequency, duration, gain, and optional delay. [`UIScene.ts`](../src/scenes/UIScene.ts) maps simulation events to effects. Test both the event and the sound, including volume and mute.

## Using recorded music later

Real instruments, vocals, or an imported soundtrack would need a new asset-loading and playback path, along with loop/transition handling and tests; adding a file alone does not make the sequencer play it. Use recordings with verified rights and keep attribution and license information with the project.
