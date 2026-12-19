# 06 - Level Format and Prototype Level

## Current format

Levels are TypeScript data, not JSON assets. The game parses an array of ASCII strings with `parseAscii()` in `src/level/ascii.ts`, plus optional object, guard, sword, and mirror definitions. Level modules are exported from `src/level/index.ts` and registered by id in `src/scenes/levels.ts`.

One character represents one tile. All rows must have the same width. Coordinates are zero-based (`tx` is the column, `ty` is the row). A screen is 12 tiles wide by 3 tiles high (`src/world/constants.ts`); maps are easiest to design when their dimensions align to these screen boundaries.

| Character | Tile type | Automatically creates an object |
| --- | --- | --- |
| `.` | empty | No |
| `#` | wall | No |
| `=` | floor | No |
| `P` | pillar | No |
| `L` | loose | loose |
| `S` | spikes | spikes |
| `G` | gate | gate |
| `_` | plate | plate |
| `C` | chomper | chomper |
| `E` | exit | exit |
| `@` | floor | No; records player start |

Include one `@` for the player start. The parser rejects rows with different widths, unknown characters, a missing start marker, and duplicate object ids. It does not reject multiple start markers; if there is more than one, the last one becomes the start, so level maps should use exactly one. The parser does not perform every gameplay validation (for example, checking that a plate's links point to existing objects); cover level-specific requirements in tests.

The optional `extra` object definitions add standalone objects or replace automatically generated objects at the same `type`, `tx`, and `ty`. Use this to assign ids and properties to map objects. Object ids must be unique. Available types and properties are defined by `src/contracts/objects.ts` and the object implementations in `src/objects/`.

```ts
import { parseAscii } from '../level';

const rows = [
  '####################',
  '#..................#',
  '#@====S==_G====E...#',
  '#..................#',
  '#..................#',
  '#==================#',
];

const objects = [
  { id: 'plate1', type: 'plate', tx: 9, ty: 2, props: { links: ['gate1'] } },
  { id: 'gate1', type: 'gate', tx: 10, ty: 2, props: { holdTicks: 150 } },
  { id: 'exit1', type: 'exit', tx: 15, ty: 2 },
  { id: 'checkpoint1', type: 'checkpoint', tx: 7, ty: 2 },
];

const level = parseAscii(rows, objects, { hasSword: true });
```

In this example, the map characters create the spike, plate, gate, and exit. The explicit plate and gate entries replace their generated definitions so the plate can reference the gate by id. Checkpoints and potions do not have map characters and are added explicitly.

`parseAscii(rows, extra, more)` returns a parsed grid, start position, object list, guards, sword state, and optional mirror:

- `more.guards` is an optional array of `GuardDef` values (`id`, `tx`, `ty`, `facing`, `hp`, `skill`).
- `more.hasSword` defaults to `false`.
- `more.mirror` is optional and specifies the mirror tile and the reflection's `shadowTx`.

See `src/level/hazardLevel.ts` for a small complete map and `src/level/prototypeLevel.ts` for examples of guards, linked plates, checkpoints, potions, and a mirror.

## Adding a playable level

1. Define the map and its extra objects in a module under `src/level/`.
2. Export the module from `src/level/index.ts`.
3. Add a string id to `LEVEL_IDS` and a matching case in `buildSim()` in `src/scenes/levels.ts`.
4. Add tests for dimensions, placement, object ids and links, and the intended exit.
5. Run `npm run typecheck` and `npm test`.
6. Play it from the dev server using `?level=<id>` (for example, `/?level=hazard`).

See `howto.md` for a walkthrough and the object property reference.

## Prototype level

The current prototype is eight screens wide and two screens high: 96 columns by 6 rows. Its playable route is mainly on row 2. The level is built in `src/level/prototypeLevel.ts`:

- Start at tile `(1, 2)` with a small potion at `(7, 2)`.
- Spike at `(12, 2)`, a plate at `(16, 2)`, and its linked gate at `(19, 2)`.
- Two chompers at `(23, 2)` and `(27, 2)`.
- Guards at `(36, 2)`, `(55, 2)`, and `(81, 2)`, with skills 1, 3, and 2.
- Mirror at `(41, 2)` with reflection position `shadowTx: 44`.
- Additional spikes at `(45, 2)`, `(66, 2)`, and `(76, 2)`.
- A plate at `(87, 2)` linked to the exit at `(94, 2)`.
- Checkpoints at `(21, 2)`, `(31, 2)`, `(47, 2)`, and `(72, 2)`.

The full map is exported as `PROTOTYPE_LEVEL`; its supporting definitions are exported alongside it. `src/scenes/levels.ts` uses `parseAscii()` to build the simulation.

## Tests and references

`tests/prototype.test.ts` checks the prototype dimensions, placements, plate links, exit, checkpoints, mirror screen placement, and safe movement through the start area. Use it as a starting point for tests of new levels.

- `specs/02-world-and-physics.md` — tile grid and movement
- `specs/04-combat-and-enemies.md` — guards and combat
- `specs/05-traps-and-objects.md` — traps and object behavior
