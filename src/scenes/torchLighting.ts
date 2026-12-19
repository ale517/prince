import type { Run } from '../art/pixelBuffer';

export const TORCH_X = [27, 139, 253, 365] as const;

export interface TorchLighting {
  color: number;
  intensity: number;
  flicker: number;
  radius: number;
}

export function lightingFromUrl(params: URLSearchParams, defaults: TorchLighting): { settings: TorchLighting; warnings: string[] } {
  const warnings: string[] = [];
  const number = (key: string, fallback: number, min: number, max: number): number => {
    const raw = params.get(key);
    if (raw === null) return fallback;
    const value = Number(raw);
    if (/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw) && Number.isFinite(value) && value >= min && value <= max) return value;
    warnings.push(`${key} must be a number from ${min} to ${max}; using ${fallback}.`);
    return fallback;
  };
  const color = params.get('lightColor');
  let parsedColor = defaults.color;
  if (color !== null) {
    if (/^[0-9a-f]{6}$/i.test(color)) parsedColor = Number.parseInt(color, 16);
    else warnings.push('lightColor must be six hexadecimal digits, such as ffffff; using the default.');
  }
  return {
    settings: {
      color: parsedColor,
      intensity: number('lightIntensity', defaults.intensity, 0, 2),
      flicker: number('lightFlicker', defaults.flicker, 0, 1),
      radius: number('lightRadius', defaults.radius, 1, 250),
    },
    warnings,
  };
}

export function torchLightHeight(radius: number): number {
  return Math.min(45, radius * 0.5);
}

type SilhouetteRun = Pick<Run, 'x' | 'y' | 'len'>;
const silhouettes = new WeakMap<Run[], SilhouetteRun[]>();

export function silhouetteRuns(runs: Run[]): SilhouetteRun[] {
  const cached = silhouettes.get(runs);
  if (cached) return cached;
  const silhouette: SilhouetteRun[] = [];
  for (const run of runs) {
    const previous = silhouette[silhouette.length - 1];
    if (previous && previous.y === run.y && previous.x + previous.len === run.x) previous.len += run.len;
    else silhouette.push({ x: run.x, y: run.y, len: run.len });
  }
  silhouettes.set(runs, silhouette);
  return silhouette;
}

export function torchFlicker(time: number, x: number): number {
  return Math.sin(time / 90 + x * 1.7) * 0.5 + Math.sin(time / 47 + x) * 0.5;
}

/** Shift a wall shadow away from the nearest torch. */
export function shadowOffset(x: number): number {
  let nearest: number = TORCH_X[0];
  for (const torch of TORCH_X) {
    if (Math.abs(x - torch) < Math.abs(x - nearest)) nearest = torch;
  }
  return Math.max(-1, Math.min(1, (x - nearest) / 45)) * 10;
}
