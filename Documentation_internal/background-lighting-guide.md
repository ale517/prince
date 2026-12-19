# Backgrounds, scenery, and lighting

## What exists

[`GameScene.ts`](../src/scenes/GameScene.ts) loads [`palace-arches.jpg`](../src/assets/palace-arches.jpg) and crops/scales it to fill the displayed room. The same background is currently used across levels and rooms. The user's permission for this image is recorded in [`src/license.txt`](../src/license.txt); verify permission and attribution for every replacement image independently.

[`environment.ts`](../src/art/environment.ts) generates stone walls, floors, pillars, torches, fountains, mirrors, and other textures. The scene pools these textures and draws them at different depths. The static background sits behind the tiles and gameplay graphics. The fountain is decorative and does not change collisions.

Torch flames and their glow are drawn by `drawFlame()` in `GameScene.ts`. They are translucent circles and triangles animated with the render clock, **not** a dynamic lighting system with shadows. The four torch positions are currently fixed in room coordinates and repeated in every room.

## Change the background

1. Obtain an image you have permission to use and record its source and license. Place the asset in [`src/assets/`](../src/assets/).
2. Update the image import and `preload()` in `GameScene.ts`. The image is added in `create()` as `palace:backdrop`.
3. Review the `backdropScale` and `setCrop()` calculation. It fills the room by cropping the image, so details near the edges may disappear. Choose an aspect ratio and focal point that keep arches and columns visible.
4. Launch at least `?level=prototype` and `?level=mirror`; move between rooms and check that fighters, traps, the mirror, and HUD remain readable in front of the background.
5. Run `npm run build` and inspect the browser at both small and large viewport sizes.

The current image is screen-relative, not a different background per room. To add distinct rooms, define and validate room-to-background metadata and update the displayed texture when the player changes rooms. That behavior is not implemented today.

## Refine walls and floor

Change the relevant procedural texture functions in [`environment.ts`](../src/art/environment.ts), not collision rules. Wall and floor variants are selected by `variantAt()` and uploaded by `buildTextures()`. Keep the logical tile size and the separate environment scale in mind. Run `npm test -- tests\environment.test.ts`, and visually check stone seams, contrast, and room boundaries.

## Adjust torchlight

1. Change the fixed torch placements in `GameScene.draw()` if needed; keep the torch image and `drawFlame()` coordinates aligned.
2. In `drawFlame()`, tune circle radii, alpha, color, and the two sine-wave timings. Keep effects subtle enough that hazards and fighters remain visible.
3. Check animation at room transitions and on a low-performance device. The glow is visual only, so it must not affect simulation or collision results.

For richer lights, consider separate layered glow images or Phaser's lighting features after a small prototype. True shadows, light occlusion, per-room light placement, and persistent light configuration would require additional implementation and performance testing.

## Visual checklist

- Player, guard, weapons, hazards, and exits remain easy to distinguish.
- Decorative layers do not hide the floor edge or interactive objects.
- Backdrop cropping and repeated torches look intentional in each room.
- New images and audio have explicit usage rights; do not assume an online reference is reusable.
