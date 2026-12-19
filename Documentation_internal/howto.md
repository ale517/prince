# How to build more levels

Levels are defined in TypeScript as ASCII tile maps, object definitions, and optional guard or mirror definitions. There is no JSON level loader or level editor in the current game.

## 1. Understand the map format

The parser is [`src/level/ascii.ts`](../src/level/ascii.ts). Each character is one tile, and every row in a map must have the same width.

| Character | Meaning |
| --- | --- |
| `.` | Empty space |
| `#` | Wall |
| `=` | Floor |
| `P` | Pillar |
| `L` | Loose floor |
| `S` | Spikes |
| `G` | Gate |
| `_` | Pressure plate |
| `C` | Chomper |
| `E` | Exit |
| `@` | Player start; the tile is converted to floor |

Maps are arranged in screens of 12 tiles wide by 3 tiles high ([`src/world/constants.ts`](../src/world/constants.ts)). Keep rows the same width and preferably use widths divisible by 12 and heights divisible by 3 so screen boundaries align with the map. Coordinates are zero-based: `tx` is the column and `ty` is the row.

The map defines the layout. Characters for hazards and mechanisms (`L`, `S`, `G`, `_`, `C`, `E`) also create their corresponding objects automatically. Add explicit objects for free-standing items such as potions and checkpoints, or to give an automatically created object a custom id or properties.

## 2. Create a level module

Use [`src/level/hazardLevel.ts`](../src/level/hazardLevel.ts) for a compact example and [`src/level/prototypeLevel.ts`](../src/level/prototypeLevel.ts) for a larger one. Create a module under `src/level/` and export its definitions from [`src/level/index.ts`](../src/level/index.ts).

For example, `src/level/myLevel.ts`:

```ts
import type { GuardDef, ObjectDef } from '../contracts';

export const MY_LEVEL: readonly string[] = [
  '####################',
  '#..................#',
  '#@====S==_G====E...#',
  '#..................#',
  '#..................#',
  '#==================#',
];

export const MY_OBJECTS: readonly ObjectDef[] = [
  { id: 'plate1', type: 'plate', tx: 9, ty: 2, props: { links: ['gate1'] } },
  { id: 'gate1', type: 'gate', tx: 10, ty: 2, props: { holdTicks: 150 } },
  { id: 'exit1', type: 'exit', tx: 15, ty: 2 },
  { id: 'checkpoint1', type: 'checkpoint', tx: 7, ty: 2 },
  { id: 'potion1', type: 'potion', tx: 4, ty: 2, props: { kind: 'small' } },
];

export const MY_GUARDS: readonly GuardDef[] = [
  { id: 'guard1', tx: 13, ty: 2, facing: -1, hp: 3, skill: 2 },
];
```

In this example, the `S`, `_`, `G`, and `E` map characters create the spike, plate, gate, and exit objects. The explicit plate and gate definitions replace the automatically generated objects at those same type-and-coordinate pairs, letting the plate link to the gate. The exit definition gives the automatically created exit a stable id.

Export the module from `src/level/index.ts`:

```ts
export * from './myLevel';
```

## 3. Register the level

Edit [`src/scenes/levels.ts`](../src/scenes/levels.ts). Import the level definitions, add the id to `LEVEL_IDS`, then add a matching `buildSim` case:

```ts
import { MY_GUARDS, MY_LEVEL, MY_OBJECTS } from '../level';

export const LEVEL_IDS = ['prototype', 'hazard', 'move', 'duel', 'mirror', 'my-level'] as const;
```

Add this case to the `buildSim` switch:

```ts
case 'my-level':
  return new Simulation(parseAscii(MY_LEVEL, MY_OBJECTS, { guards: MY_GUARDS }));
```

If the level should start with a sword or include a mirror, pass the corresponding options to `parseAscii`:

```ts
parseAscii(MY_LEVEL, MY_OBJECTS, {
  hasSword: true,
  guards: MY_GUARDS,
  mirror: { tx: 4, ty: 2, shadowTx: 7 },
});
```

The mirror and its reflection should be on the same screen. `hasSword` controls whether the player starts with a sword; it does not place a sword pickup in the map.

## 4. Add guards and objects

Guard definitions use zero-based tile positions. `facing` is `1` or `-1`, `hp` is health, and `skill` is between `1` and `5`. See [`src/contracts/combat.ts`](../src/contracts/combat.ts) and the existing guard definitions in [`src/level/prototypeLevel.ts`](../src/level/prototypeLevel.ts).

Object definitions have this shape:

```ts
{ id: 'unique-id', type: 'potion', tx: 4, ty: 2, props: { kind: 'small' } }
```

Supported `type` values are `spikes`, `loose`, `gate`, `plate`, `chomper`, `potion`, `exit`, and `checkpoint` ([`src/contracts/objects.ts`](../src/contracts/objects.ts)). Useful properties currently implemented are:

| Type | Property | Purpose |
| --- | --- | --- |
| `gate` | `holdTicks: number` | How long the gate remains activated |
| `plate` | `links: string[]` | IDs of objects activated while the plate is pressed |
| `potion` | `kind: 'small' \| 'large' \| 'poison'` | Healing, max-health increase, or poison |
| `chomper` | `phase: number` | Offsets its timing cycle from other chompers |

Every object id must be unique. Plate links must match ids in the same level. To configure a map-generated object, provide an explicit definition with the same `type`, `tx`, and `ty`; it replaces the generated definition. Avoid adding a second object of the same type at the same coordinate.

Factories for supported objects are registered in [`src/objects/registry.ts`](../src/objects/registry.ts). Adding a new object type is a code change, not just a map edit: update the object type contract, implement the object, register its factory, and add tests.

## 5. Validate and play the level

Add a test in `tests/` based on [`tests/prototype.test.ts`](../tests/prototype.test.ts). At minimum, check that:

- The map parses and has the expected dimensions.
- It has exactly the intended start marker and all objects have unique ids.
- Guards, checkpoints, and other placed entities are at intentional coordinates.
- Every plate link points to an existing object, and an exit exists if the level is meant to be completable.

Run the type check and tests:

```sh
npm run typecheck
npm test
```

Start the game with `npm run dev`, then open the Vite URL with the level id as a query parameter, for example `http://localhost:5173/?level=my-level`. The id must appear in `LEVEL_IDS`; otherwise the game falls back to the menu/default level. The menu's New Game action still starts `prototype`.

## References

- [`specs/06-level-format.md`](../specs/06-level-format.md) — current level data and parser behavior
- [`specs/05-traps-and-objects.md`](../specs/05-traps-and-objects.md) — traps and object behavior
- [`specs/04-combat-and-enemies.md`](../specs/04-combat-and-enemies.md) — guards and combat
- [`specs/02-world-and-physics.md`](../specs/02-world-and-physics.md) — tiles and movement
