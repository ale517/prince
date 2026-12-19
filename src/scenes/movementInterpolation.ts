import { RUN_SPEED } from '../player/constants';

export function interpolatePlayerX(
  previousX: number,
  previousRow: number,
  currentX: number,
  currentRow: number,
  phase: number,
): number {
  if (previousRow !== currentRow || Math.abs(currentX - previousX) > RUN_SPEED) return currentX;
  const progress = Math.max(0, Math.min(1, phase));
  return previousX + (currentX - previousX) * progress;
}
