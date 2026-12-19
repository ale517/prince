# Creating and changing levels

## How levels work today

Levels are TypeScript data, not files edited in a visual level editor. [`parseAscii`](../src/level/ascii.ts) converts rows of characters into a tile grid and object definitions. [`levels.ts`](../src/scenes/levels.ts) registers playable level IDs. The main example is [`prototypeLevel.ts`](../src/level/prototypeLevel.ts), a 96-column, six-row map.

Each tile is 32 world pixels; each displayed room covers 12 columns by 3 rows. Coordinates start at `(0, 0)` in the upper-left corner. Make all rows the same width and use exactly one `@` start. The parser rejects missing starts, unknown characters, uneven rows, and duplicate object IDs, but it does **not** reject multiple starts or verify that plate links reach valid objects.

| Character | Meaning |
| --- | --- |
| `.` | Empty space |
| `#` | Wall |
| `=` | Floor |
| `@` | Player start on a floor |
| `P` | Pillar |
| `L` | Loose floor |
| `S` | Spikes |
| `G` | Gate |
| `_` | Pressure plate |
| `C` | Chomper |
| `E` | Exit |

## Design a room

1. Sketch the safe path, start, exit, hazards, and checkpoints. Allow room for the character's jump and combat animations.
2. Decide which plates open which gates or exit. Give linked objects stable, unique IDs.
3. Lay out equal-width character rows. Align room boundaries to multiples of 12 columns and 3 rows when convenient.
4. Put guards, potions, checkpoints, and optional mirror definitions in the level data. Guards use `tx`, `ty`, `facing`, `hp`, and `skill`; see [`prototypeLevel.ts`](../src/level/prototypeLevel.ts).
5. Test the actual route, not just whether the map parses. Check hazards, both facing directions, checkpoint recovery, gate timing, and screen transitions.

## Add a playable level

1. Create a module in [`src/level/`](../src/level/) with rows and any additional object definitions. Use [`hazardLevel.ts`](../src/level/hazardLevel.ts) as a small working example.
2. Export its values from [`src/level/index.ts`](../src/level/index.ts).
3. Add a unique ID to `LEVEL_IDS` and a matching `buildSim()` case in [`src/scenes/levels.ts`](../src/scenes/levels.ts). Pass the rows, objects, and optional guards or mirror to `parseAscii()`, then pass the result to `new Simulation(...)`.
4. Test with `npm test -- tests\prototype.test.ts` for existing prototype behavior, and add focused tests for the new level's own dimensions, placements, links, and playable route.
5. Run `npm run typecheck`, start `npm run dev`, and visit `?level=<your-id>&debug`.

### Plates and other objects

Map characters automatically create loose floors, spikes, gates, plates, chompers, and exits. Extra object definitions can replace an automatic object at the same type and coordinate, which lets a plate refer to a named gate:

```ts
import type { ObjectDef } from '../contracts';

const objects: ObjectDef[] = [
  { id: 'plate1', type: 'plate', tx: 16, ty: 2, props: { links: ['gate1'] } },
  { id: 'gate1', type: 'gate', tx: 19, ty: 2, props: { holdTicks: 150 } },
];
```

The map must also have `_` at `(16, 2)` and `G` at `(19, 2)`. Potions and checkpoints are extra definitions rather than map characters. See [`specs/06-level-format.md`](../specs/06-level-format.md) and [`howto.md`](./howto.md) for a fuller example and object properties.

## Possible improvement: a visual editor

A tile-map editor could make drawing rooms easier without changing engines. That would require a loader or conversion step from its exported format to the existing `ParsedLevel` data, plus validation for IDs, links, spawns, and playable routes. It is a proposed enhancement, not a feature already available.
