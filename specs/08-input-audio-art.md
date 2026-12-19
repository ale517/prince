# 08 - Input, Audio, Art

## Input
`InputManager.poll(): InputState` merges keyboard + gamepad each tick.

| Logical | Keyboard | Gamepad (standard mapping) |
|---|---|---|
| left/right/up/down | Arrows / WASD | D-pad or left stick (deadzone 0.3) |
| shift | Shift | Right trigger / LB |
| action | Space / Z | A / X |
| pause | Esc / P | Start |
- Connect/disconnect handled at runtime with a message-strip notice.
- Rebindable keys stored in `localStorage` (stretch goal).
- Input is sampled at logic tick rate and recorded for replay tests.

## Audio
- `AudioManager.play(key, opts)` and `playMusic(key)`; listens to `sfx:play`.
- SFX list: footstep, land, jump, sword draw, clash, hit, hurt, death, spike, gate loop, chomper, loose floor crumble, potion drink, checkpoint, level complete.
- Music: 1 looping dungeon track, a fight sting, a victory jingle.
- The original dungeon and fight tracks use a Hijaz-inspired melodic palette, synthesized brass and wordless choir tones, and rhythmic accompaniment.
- Placeholders: generate with jsfxr / sfxr-style synthesis (CC0) and simple chiptune loops made in a free tool (BeepBox). Document all sources in `public/assets/CREDITS.md`.
- Autoplay policy: audio unlocks on first user input. Master/music/SFX volume sliders persisted.

## Art pipeline
- Original placeholder pixel art, 32px tile grid, characters ~ 32x64 per frame. Style: limited 16-color palette, dungeon stone, warm torch light.
- The palace backdrop uses the approved AI-generated `src/scenes/generated-image-8b298579d059.png`, based on the user-supplied backdrop `src/assets/palace-arches.jpg` (see `src/license.txt`). Its wall-mounted fountain is part of the background and does not affect collisions. The backdrop uses linear filtering; procedural stone retains crisp pixel-art filtering and adds deterministic mineral grain and weathering.
- Torches use dark patinated-metal and turquoise sconces with flickering flames; the fountain and HUD use Persian-inspired geometric tilework, gilded jewel life markers and an hourglass. HUD values and timer visibility retain their existing rules.
- Sprite sheets with Phaser atlas JSON (Aseprite export or `free-tex-packer`).
- Naming: `player_run_01`, `guard_strike_03`, `tile_floor`, `obj_spikes_up`...
- Animation table lives in `src/anim/animations.ts` (key, frames, frameRate 12, repeat).
- Rendering: `pixelArt: true`, base resolution 320x200 (scaled x6 = 1920x1200); fighters use six sprite pixels per world pixel. The gameplay camera fits a 12-tile room at 90% of the viewport width; menus and HUD remain at full scale.
- The prince wears a gold Persian-inspired robe with ivory sleeves, blue embroidered trim and turquoise jewels; the guard wears blue sleeves, bronze scale armor, a red helmet and a decorative shield. The shield does not change combat mechanics.
- The prince's procedural poses use cached subframes and his horizontal position is interpolated between 12 Hz simulation ticks; pausing freezes both without changing gameplay timing.
- Guards use the prince's walking and combat poses, with animation frames driven by their own movement and combat actions.
- Torches flicker and illuminate the environment using Phaser WebGL lights, with a Canvas darkness-overlay fallback. Prince and guard silhouettes cast stylized wall shadows away from the nearest torch; these are visual effects, not collision-aware shadows.
- To experiment, add `?level=prototype&lightColor=ffffff&lightIntensity=0.9&lightFlicker=0.6&lightRadius=110` to the game URL. Colors use six hexadecimal digits; intensity is 0–2, flicker 0–1, and radius 1–250. Invalid values log a warning and use the default.
- Legal: all assets original or CC0; do not use or trace assets from the 1989 game.
