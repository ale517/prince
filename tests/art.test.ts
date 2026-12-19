import { describe, expect, it } from 'vitest';
import { C, ORIGIN_X, ORIGIN_Y, SPRITE_SCALE, SPRITE_H, SPRITE_W, princeFrame, rasterize, solveLimb } from '../src/art';
import { guardAnimation, spriteFor, STAND } from '../src/art/princePose';
import type { PlayerState } from '../src/player';

const STATES: PlayerState[] = [
  'idle', 'startRun', 'run', 'stopRun', 'turn', 'step', 'jumpStanding', 'jumpRunning',
  'jumpUp', 'hang', 'climbUp', 'fall', 'land', 'crouch', 'dead',
  'drawSword', 'sheathe', 'ready', 'advance', 'retreat', 'strike', 'parry', 'hurt',
];

describe('solveLimb', () => {
  it('keeps both bones at their length when the target is reachable', () => {
    const { joint, end } = solveLimb([0, 0], [6, 4], 7, 7, [1, 0]);
    expect(Math.hypot(joint[0], joint[1])).toBeCloseTo(7, 5);
    expect(Math.hypot(end[0] - joint[0], end[1] - joint[1])).toBeCloseTo(7, 5);
  });

  it('clamps unreachable targets to full extension', () => {
    const { end } = solveLimb([0, 0], [40, 0], 5, 5, [0, 1]);
    expect(end[0]).toBeLessThanOrEqual(10);
    expect(end[0]).toBeGreaterThan(9.9);
  });

  it('bends toward the requested side', () => {
    expect(solveLimb([0, 0], [0, 10], 7, 7, [1, 0]).joint[0]).toBeGreaterThan(0);
    expect(solveLimb([0, 0], [0, 10], 7, 7, [-1, 0]).joint[0]).toBeLessThan(0);
  });
});

describe('prince sprites', () => {
  it('uses the walking pose and the combat action clock for guards', () => {
    const guard = { state: 'approach', frame: 23, fightAction: 'none', fightFrame: 0, walking: true, fallPhase: 0 } as const;
    expect(guardAnimation(guard)).toEqual({ state: 'step', frame: 23, fallPhase: 0 });
    expect(guardAnimation({ ...guard, walking: false }).state).toBe('idle');
    expect(guardAnimation({ ...guard, state: 'idle' }).state).toBe('step');
    expect(guardAnimation({ ...guard, state: 'fight', fightAction: 'strike', fightFrame: 1, walking: false }))
      .toEqual({ state: 'strike', frame: 1, fallPhase: 0 });
    expect(guardAnimation({ ...guard, state: 'fall', fallPhase: 2 / 3 }))
      .toEqual({ state: 'fall', frame: 23, fallPhase: 2 / 3 });
  });
  it('uses the prince outfit in animated poses without changing the guard outfit', () => {
    for (const state of ['idle', 'run', 'ready'] as const) {
      const pose = spriteFor(state, 0, 4).pose;
      const princeColors = new Set(rasterize(pose).runs.map((run) => run.c));
      const guardColors = new Set(rasterize(pose, 'guard').runs.map((run) => run.c));
      expect(princeColors.has(C.wrap)).toBe(true);
      expect(princeColors.has(C.vest)).toBe(true);
      expect(princeColors.has(C.hilt)).toBe(true);
      expect(guardColors.has(C.tunic)).toBe(true);
      expect(guardColors.has(C.metal)).toBe(true);
      expect(guardColors.has(C.sash)).toBe(true);
      expect(guardColors.has(C.vest)).toBe(false);
    }
  });
  it('keeps the ivory sleeves and jeweled blue-and-gold robe in animated poses', () => {
    for (const [state, frame] of [['idle', 0], ['run', 1], ['run', 5], ['ready', 0]] as const) {
      const colors = new Set(rasterize(spriteFor(state, frame, 4).pose).runs.map((run) => run.c));
      for (const color of [C.tunic, C.vest, C.wrap, C.hilt, C.gem]) expect(colors.has(color), `${state} ${frame}`).toBe(true);
    }
  });

  it.each(['prince', 'guard'] as const)('%s frames fit inside the canvas and draw something', (look) => {
    for (const state of STATES) {
      for (let frame = 0; frame < 16; frame++) {
        for (const landTicks of [4, 8]) {
          const r = rasterize(spriteFor(state, frame, landTicks, 0.5).pose, look);
          expect(r.clipped, `${look} ${state} frame ${frame}`).toBe(0);
          expect(r.runs.length).toBeGreaterThan(0);
        }
      }
    }
  }, 15000);

  it('standing pose keeps the feet on the ground line and the head above the hip', () => {
    const r = rasterize(STAND);
    const lowest = Math.max(...r.runs.map((run) => run.y)) / SPRITE_SCALE;
    // Outline sits one device pixel below the shoes.
    expect(lowest).toBeLessThanOrEqual(ORIGIN_Y + 1);
    expect(lowest).toBeGreaterThanOrEqual(ORIGIN_Y - 1);
    const highest = Math.min(...r.runs.map((run) => run.y)) / SPRITE_SCALE;
    expect(ORIGIN_Y - highest).toBeGreaterThan(28);
    expect(ORIGIN_Y - highest).toBeLessThan(40);
  });

  it('is horizontally centred on the origin so mirroring is symmetric', () => {
    const r = rasterize(STAND);
    const xs = r.runs.flatMap((run) => [run.x / SPRITE_SCALE, (run.x + run.len - 1) / SPRITE_SCALE]);
    expect(Math.min(...xs)).toBeGreaterThan(ORIGIN_X - 14);
    expect(Math.max(...xs)).toBeLessThan(ORIGIN_X + 14);
    expect(SPRITE_W).toBeGreaterThan(ORIGIN_X);
    expect(SPRITE_H).toBeGreaterThan(ORIGIN_Y);
  });

  it('run cycle alternates feet and lifts the swinging foot', () => {
    const feet = [0, 1, 2, 3, 4, 5, 6, 7].map((f) => spriteFor('run', f, 4).pose.footF[0]);
    expect(new Set(feet.map((x) => Math.round(x))).size).toBeGreaterThan(4);
    const passing = spriteFor('run', 5, 4).pose;
    expect(Math.max(passing.footF[1], passing.footB[1])).toBeGreaterThan(4);
    expect(Math.min(passing.footF[1], passing.footB[1])).toBeLessThan(1.5);
  });

  it('climbing moves the body up a full tile and a full tile forward by the last frame', () => {
    const last = spriteFor('climbUp', 11, 4);
    expect([last.dx, last.dy]).toEqual([32, 32]);
    expect(spriteFor('climbUp', 0, 4).dy).toBeLessThan(5);
  });

  it('mirrors only the second half of a turn', () => {
    expect(spriteFor('turn', 0, 4).mirror).toBe(false);
    expect(spriteFor('turn', 1, 4).mirror).toBe(true);
  });

  it('falling lowers the sprite smoothly within a row', () => {
    expect(spriteFor('fall', 0, 4, 0).dy).toBeCloseTo(0, 5);
    expect(spriteFor('fall', 0, 4, 2 / 3).dy).toBeCloseTo(-21.33, 1);
  });

  it('caches frames and folds cyclic animations', () => {
    expect(princeFrame('run', 1, 4).runs).toBe(princeFrame('run', 9, 4).runs);
    expect(princeFrame('run', 1, 4).runs).not.toBe(princeFrame('run', 5, 4).runs);
    expect(princeFrame('idle', 0, 4).runs).toBe(princeFrame('idle', 12, 4).runs);
    expect(princeFrame('idle', 0, 4).runs).not.toBe(princeFrame('idle', 6, 4).runs);
  });

  it('adds cached intermediate animation poses without changing the simulation frame', () => {
    const first = princeFrame('run', 1, 4);
    const halfway = princeFrame('run', 1, 4, 0, 'prince', 0.5);
    expect(halfway.runs).not.toBe(first.runs);
    expect(halfway.runs).toBe(princeFrame('run', 9, 4, 0, 'prince', 0.5).runs);
    expect(princeFrame('ready', 1, 4).runs).toBe(princeFrame('ready', 1000, 4).runs);
    expect(princeFrame('step', 1, 4).runs).toBe(princeFrame('step', 1001, 4).runs);
  });

  it('interpolates falling without overshooting the next row', () => {
    expect(princeFrame('fall', 0, 4, 2 / 3, 'prince', 0.5).dy).toBeCloseTo(-32 * 5 / 6);
    expect(princeFrame('fall', 0, 4, 2 / 3, 'prince', 1).dy).toBeGreaterThan(-32);
  });
});
