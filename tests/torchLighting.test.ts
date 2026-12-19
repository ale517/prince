import { describe, expect, it } from 'vitest';
import { TORCH_X, lightingFromUrl, shadowOffset, silhouetteRuns, torchFlicker, torchLightHeight } from '../src/scenes/torchLighting';

describe('torch lighting', () => {
  const defaults = { color: 0xffffff, intensity: 0.9, flicker: 0.6, radius: 110 };

  it('reads URL lighting controls, including zero and boundary values', () => {
    const params = new URLSearchParams('lightColor=80c0ff&lightIntensity=0&lightFlicker=1&lightRadius=13');
    expect(lightingFromUrl(params, defaults)).toEqual({
      settings: { color: 0x80c0ff, intensity: 0, flicker: 1, radius: 13 },
      warnings: [],
    });
    expect(lightingFromUrl(new URLSearchParams(), defaults)).toEqual({ settings: defaults, warnings: [] });
  });

  it('reports invalid URL controls and uses defaults for them', () => {
    const params = new URLSearchParams('lightColor=gold&lightIntensity=&lightFlicker=2&lightRadius=0');
    const result = lightingFromUrl(params, defaults);
    expect(result.settings).toEqual(defaults);
    expect(result.warnings).toHaveLength(4);
  });

  it('keeps the light height within a small radius', () => {
    expect(torchLightHeight(13)).toBeGreaterThan(0);
    expect(torchLightHeight(13)).toBeLessThan(13);
    expect(torchLightHeight(115)).toBe(45);
  });

  it('flickers deterministically and differently for each torch', () => {
    expect(torchFlicker(200, TORCH_X[0])).toBe(torchFlicker(200, TORCH_X[0]));
    expect(torchFlicker(200, TORCH_X[0])).not.toBe(torchFlicker(400, TORCH_X[0]));
    expect(torchFlicker(200, TORCH_X[0])).not.toBe(torchFlicker(200, TORCH_X[1]));
    for (const x of TORCH_X) expect(Math.abs(torchFlicker(400, x))).toBeLessThanOrEqual(1);
  });

  it('projects shadows away from the nearest torch with a bounded offset', () => {
    expect(shadowOffset(TORCH_X[1])).toBe(0);
    expect(shadowOffset(TORCH_X[1] - 20)).toBeLessThan(0);
    expect(shadowOffset(TORCH_X[1] + 20)).toBeGreaterThan(0);
    expect(shadowOffset(TORCH_X[0] - 500)).toBe(-10);
    expect(shadowOffset(TORCH_X[3] + 500)).toBe(10);
  });

  it('merges adjacent colored runs without filling transparent gaps', () => {
    const runs = [
      { x: 1, y: 0, len: 2, c: 1 },
      { x: 3, y: 0, len: 1, c: 2 },
      { x: 5, y: 0, len: 2, c: 1 },
      { x: 0, y: 1, len: 1, c: 2 },
    ];
    expect(silhouetteRuns(runs)).toEqual([
      { x: 1, y: 0, len: 3 },
      { x: 5, y: 0, len: 2 },
      { x: 0, y: 1, len: 1 },
    ]);
  });
});
