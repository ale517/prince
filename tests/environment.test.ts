import { describe, expect, it } from 'vitest';
import { FLOOR_H, SCALE, TILE_PX, buildEnvironment, hasTorch, variantAt } from '../src/art';
import type { Img } from '../src/art';

const opaque = (im: Img): number => {
  let n = 0;
  for (let i = 3; i < im.data.length; i += 4) if (im.data[i]! > 0) n++;
  return n;
};

describe('environment art', () => {
  const env = buildEnvironment();

  it('builds every sprite with the right size and some pixels', () => {
    for (const im of [...env.back, ...env.wall, env.pillar]) {
      expect([im.w, im.h]).toEqual([TILE_PX, TILE_PX]);
      expect(opaque(im)).toBe(im.w * im.h);
    }
    for (const im of [...env.floor, env.loose]) {
      expect([im.w, im.h]).toEqual([TILE_PX, FLOOR_H]);
      expect(opaque(im)).toBe(im.w * im.h);
    }
    for (const im of [env.plateUp, env.plateDown, env.mirror, env.mirrorActive, env.exitShut, env.exitOpen, env.torch]) {
      expect(opaque(im)).toBeGreaterThan(0);
    }
  });

  it('is deterministic and gives the variants different stones', () => {
    const again = buildEnvironment();
    expect(Array.from(again.wall[1]!.data)).toEqual(Array.from(env.wall[1]!.data));
    expect(Array.from(env.wall[0]!.data)).not.toEqual(Array.from(env.wall[1]!.data));
  });

  it('uses smaller, regularly separated stones for solid walls', () => {
    const wall = env.wall[0]!;
    const brightness = (x: number): number => {
      const i = (SCALE * wall.w + x * SCALE) * 4;
      return wall.data[i]! + wall.data[i + 1]! + wall.data[i + 2]!;
    };
    for (const x of [0, 4, 8, 12, 16, 20, 24, 28]) expect(brightness(x)).toBeLessThan(brightness(x + 2));
  });

  it('uses smaller stone pieces across the floor face', () => {
    const floor = env.floor[0]!;
    const brightness = (x: number): number => {
      const i = ((2 * SCALE) * floor.w + x * SCALE) * 4;
      return floor.data[i]! + floor.data[i + 1]! + floor.data[i + 2]!;
    };
    for (const x of [0, 4, 8, 12, 16, 20, 24, 28]) expect(brightness(x)).toBeLessThan(brightness(x + 2));
  });

  it('gives floor stones locally coherent grain instead of independent speckles', () => {
    const floor = env.floor[0]!;
    let neighboringDifference = 0;
    let distantDifference = 0;
    for (let brick = 0; brick < 8; brick++) {
      for (let y = 3; y <= 3 * SCALE; y++) {
        for (let x = 2; x <= 4 * SCALE - 6; x++) {
          const i = (y * floor.w + brick * 4 * SCALE + x) * 4;
          for (let channel = 0; channel < 3; channel++) {
            neighboringDifference += Math.abs(floor.data[i + channel]! - floor.data[i + 4 + channel]!);
            distantDifference += Math.abs(floor.data[i + channel]! - floor.data[i + 16 + channel]!);
          }
        }
      }
    }
    expect(neighboringDifference).toBeGreaterThan(0);
    expect(neighboringDifference).toBeLessThan(distantDifference * 0.8);
    expect(Array.from(buildEnvironment().floor[0]!.data)).toEqual(Array.from(floor.data));
  });

  it('keeps the mirror lit state visibly different and variants stable per tile', () => {
    expect(Array.from(env.mirror.data)).not.toEqual(Array.from(env.mirrorActive.data));
    expect(variantAt(3, 2)).toBe(variantAt(3, 2));
    expect(typeof hasTorch(3, 2)).toBe('boolean');
  });

  it('creates a tall, transparent stained-glass window', () => {
    const window = env.window;
    expect([window.w, window.h]).toEqual([28 * SCALE, 78 * SCALE]);
    expect(opaque(window)).toBeGreaterThan(window.w * window.h / 3);
    expect(opaque(window)).toBeLessThan(window.w * window.h);
    const colors = new Set<string>();
    for (let i = 0; i < window.data.length; i += 4) {
      if (window.data[i + 3]) colors.add(`${window.data[i]},${window.data[i + 1]},${window.data[i + 2]}`);
    }
    expect(colors.size).toBeGreaterThan(10);
  });

  it('creates visible wall decorations with transparent surroundings', () => {
    for (const img of [env.carpet, env.ornament, env.mosaic, env.fountain, env.arch, env.curtains]) {
      expect(opaque(img)).toBeGreaterThan(0);
      expect(opaque(img)).toBeLessThan(img.w * img.h);
    }
  });

  it('gives torch sconces a contrasting cool metal finish', () => {
    const torch = env.torch;
    expect([torch.w, torch.h]).toEqual([6 * SCALE, 16 * SCALE]);
    let coolPixels = 0;
    for (let y = 5 * SCALE; y < 9 * SCALE; y++) {
      for (let x = 0; x < torch.w; x++) {
        const i = (y * torch.w + x) * 4;
        if (torch.data[i + 3] && torch.data[i + 1]! > torch.data[i]! + 15) coolPixels++;
      }
    }
    expect(coolPixels).toBeGreaterThan(50);
    expect(opaque(torch)).toBeLessThan(torch.w * torch.h);
  });

  it('adds gilded tilework to the fountain without changing its footprint', () => {
    const fountain = env.fountain;
    expect([fountain.w, fountain.h]).toEqual([30 * SCALE, 52 * SCALE]);
    let gold = 0;
    for (let y = 15 * SCALE; y < 35 * SCALE; y++) {
      for (let x = 5 * SCALE; x < 11 * SCALE; x++) {
        const i = (y * fountain.w + x) * 4;
        if (fountain.data[i]! > 150 && fountain.data[i + 1]! > 100 && fountain.data[i + 2]! < 160) gold++;
      }
    }
    expect(gold).toBeGreaterThan(20);
    expect(Array.from(buildEnvironment().fountain.data)).toEqual(Array.from(fountain.data));
  });

  it('creates repeatable decorative wall borders', () => {
    expect([env.frieze.w, env.frieze.h]).toEqual([TILE_PX, 10 * SCALE]);
    expect(opaque(env.frieze)).toBe(env.frieze.w * env.frieze.h);
    expect(Array.from(buildEnvironment().frieze.data)).toEqual(Array.from(env.frieze.data));
    expect(opaque(env.pilaster)).toBe(env.pilaster.w * env.pilaster.h);
    expect([env.palace.w, env.palace.h]).toEqual([TILE_PX, TILE_PX]);
    expect(opaque(env.palace)).toBe(env.palace.w * env.palace.h);
  });
});
