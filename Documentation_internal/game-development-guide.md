# Game development guide

This guide describes the current implementation and links to practical workflows for changing it:

- [Creating levels](./level-design-guide.md)
- [Backgrounds and lighting](./background-lighting-guide.md)
- [Changing music and sound](./music-guide.md)

## Are we building without a game engine?

No. The game already uses **Phaser**, a 2D game framework, with TypeScript and Vite. Phaser supplies the browser canvas, scenes, camera, input, asset loading, and drawing APIs. The project implements its own fixed-tick movement, collision rules, combat, procedural artwork, and Web Audio music on top of it. TypeScript is the programming language; Phaser is the framework.

The distinction matters: an engine can provide visual editors, animation tools, lights, and physics, but it does not automatically create finished artwork, sound, level design, or the exact movement this game needs.

## Engine choices

| Option | Best fit | Trade-offs for this project |
| --- | --- | --- |
| **Keep Phaser** | Browser-first 2D game; keep TypeScript and current working code. | Lowest migration cost. Level authoring is currently code-based and lighting is hand-drawn, although external editors and Phaser features can be added. |
| **Godot** | An integrated visual editor for 2D levels, animation, lighting, and desktop builds. | Good candidate if visual authoring is the priority. Recreating the game would take substantial work, especially the tick-based rules and procedural art. GDScript is the straightforward web option: Godot 4 C# projects currently cannot export to the web. |
| **Unity** | A larger editor and ecosystem, particularly if broader 2D/3D or platform needs justify it. | Uses C# and requires a rewrite and learning a larger toolset. Review current licensing, platform requirements, and build size before choosing it. |

**Recommendation:** stay with Phaser for now and add better authoring tools as needed. If the main goal becomes designing rooms visually rather than writing map data, make one small Godot prototype of a room before committing to a migration. Compare editing speed, web performance, animation feel, and export size. No engine migration has been performed.

References: [Phaser overview](https://docs.phaser.io/phaser/getting-started/what-is-phaser), [Godot introduction](https://docs.godotengine.org/en/stable/about/introduction.html), [Godot web export limitations](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html), and [Unity engine](https://unity.com/products/unity-engine).

## How the current game is organized

| Responsibility | Current implementation |
| --- | --- |
| Entry point and rendering configuration | [`src/main.ts`](../src/main.ts), [`src/config.ts`](../src/config.ts) |
| Game loop, room display, background, and visual effects | [`src/scenes/GameScene.ts`](../src/scenes/GameScene.ts) |
| Menu, HUD, and music selection | [`src/scenes/MenuScene.ts`](../src/scenes/MenuScene.ts), [`src/scenes/UIScene.ts`](../src/scenes/UIScene.ts) |
| Deterministic game rules | [`src/sim/simulation.ts`](../src/sim/simulation.ts), [`src/player/`](../src/player/), [`src/combat/`](../src/combat/), [`src/objects/`](../src/objects/) |
| Maps and registration | [`src/level/`](../src/level/), [`src/scenes/levels.ts`](../src/scenes/levels.ts) |
| Procedural characters and environment | [`src/art/`](../src/art/) |
| Synthesized music and effects | [`src/audio/`](../src/audio/) |

The simulation runs at 12 ticks per second; Phaser renders separately. The world uses 32-pixel tiles and room-sized views of 12 by 3 tiles. The logical UI is 320 by 200, with a 1920 by 1200 canvas at the current render scale. The characters and environment use different procedural raster scales; avoid changing them as a substitute for designing more detailed art.

## Run and verify

In PowerShell from the repository root:

```powershell
npm run dev
npm run typecheck
npm test
npm run build
```

Run the dev server in one terminal and open its displayed URL. The menu starts the prototype; `?level=prototype`, `?level=hazard`, `?level=move`, `?level=duel`, and `?level=mirror` open specific levels. Add `&debug` to show debug information, for example `?level=duel&debug`.

The guides describe existing behavior separately from suggested improvements. The older specs contain design intentions as well as implemented details, so consult the source when they disagree.
