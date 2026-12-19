import { PixelBuffer } from './pixelBuffer';
import type { Run } from './pixelBuffer';
import { normalizeFrame, spriteFor } from './princePose';
import type { Pose, V } from './princePose';
import type { PlayerState } from '../player';
import { FALL_TICKS_PER_ROW } from '../player/constants';

/** Device pixels per logical pixel for environment textures. */
export const SCALE = 3;
/** Fighters carry extra detail independently of the environment textures. */
export const SPRITE_SCALE = 6;
/** Canvas size and the point inside it that is "on the ground under the feet", in logical px. */
export const SPRITE_W = 64;
export const SPRITE_H = 64;
export const ORIGIN_X = 32;
export const ORIGIN_Y = 60;

export type Look = 'prince' | 'guard';

export const C = {
  outline: 1,
  skin: 2,
  skinShade: 3,
  tunic: 4,
  tunicShade: 5,
  sash: 6,
  shoe: 7,
  hair: 8,
  gem: 9,
  pants: 10,
  pantsShade: 11,
  blade: 12,
  hilt: 13,
  skinLight: 14,
  tunicLight: 15,
  sashShade: 16,
  eyeWhite: 17,
  bladeShade: 18,
  shoeLight: 19,
  gemLight: 20,
  hiltShade: 21,
  metal: 22,
  metalShade: 23,
  metalLight: 24,
  pantsLight: 25,
  vest: 26,
  vestShade: 27,
  vestLight: 28,
  wrap: 29,
  wrapShade: 30,
  wrapLight: 31,
} as const;

/** Original placeholder palette (not taken from the 1989 game). */
export const PALETTE: Record<number, number> = {
  [C.outline]: 0x1a1420,
  [C.skin]: 0xe3a76f,
  [C.skinShade]: 0xb97b4d,
  [C.skinLight]: 0xf6cc9c,
  [C.tunic]: 0xded8c8,
  [C.tunicShade]: 0x9f988a,
  [C.tunicLight]: 0xf0eadb,
  [C.sash]: 0xa94337,
  [C.sashShade]: 0x702e27,
  [C.shoe]: 0x6b4430,
  [C.shoeLight]: 0x94603f,
  [C.hair]: 0x2b1b16,
  [C.gem]: 0x20b5bd,
  [C.gemLight]: 0xbaf5e5,
  [C.pants]: 0xe9e5d5,
  [C.pantsShade]: 0xa39e91,
  [C.pantsLight]: 0xfffaeb,
  [C.blade]: 0xdde3ee,
  [C.bladeShade]: 0x8e98ad,
  [C.hilt]: 0xf5c542,
  [C.hiltShade]: 0xb88a22,
  [C.eyeWhite]: 0xffffff,
  [C.metal]: 0x9aa3b5,
  [C.metalShade]: 0x5d6578,
  [C.metalLight]: 0xdfe6f2,
  [C.vest]: 0xd8a54e,
  [C.vestShade]: 0x94642f,
  [C.vestLight]: 0xf2d085,
  [C.wrap]: 0x16568a,
  [C.wrapShade]: 0x173556,
  [C.wrapLight]: 0x4c9ba8,
};

/** The guard uses blue cloth, bronze armor and a red helmet. */
export const GUARD_PALETTE: Record<number, number> = {
  ...PALETTE,
  [C.tunic]: 0x315773,
  [C.tunicShade]: 0x1d394f,
  [C.tunicLight]: 0x547e92,
  [C.pants]: 0xc9bb95,
  [C.pantsShade]: 0x8e8063,
  [C.pantsLight]: 0xe5d8b6,
  [C.sash]: 0x9d3e2e,
  [C.sashShade]: 0x62271f,
  [C.metal]: 0xb78449,
  [C.metalShade]: 0x714b2d,
  [C.metalLight]: 0xdfb472,
  [C.skin]: 0xc98a58,
  [C.skinShade]: 0x9a6339,
  [C.skinLight]: 0xe0a676,
  [C.gem]: 0xd04040,
  [C.gemLight]: 0xffb0b0,
  [C.shoe]: 0x3a2a24,
  [C.shoeLight]: 0x5a443a,
  [C.hair]: 0x15100e,
};

const THIGH = 7.5;
const SHIN = 7.5;
const UPPER_ARM = 5.5;
const FORE_ARM = 5.5;

/** Two-bone IK: returns the middle joint, and the end point clamped to what the limb can reach. */
export function solveLimb(root: V, target: V, l1: number, l2: number, bend: V): { joint: V; end: V } {
  const dx = target[0] - root[0];
  const dy = target[1] - root[1];
  const d = Math.hypot(dx, dy) || 0.0001;
  const reach = Math.min(l1 + l2 - 0.01, Math.max(Math.abs(l1 - l2) + 0.01, d));
  const ux = dx / d;
  const uy = dy / d;
  const a = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  let nx = -uy;
  let ny = ux;
  if (nx * bend[0] + ny * bend[1] < 0) {
    nx = -nx;
    ny = -ny;
  }
  return {
    joint: [root[0] + ux * a + nx * h, root[1] + uy * a + ny * h],
    end: [root[0] + ux * reach, root[1] + uy * reach],
  };
}

const toPx = (p: V): V => [ORIGIN_X + p[0], ORIGIN_Y - p[1]];
const LEG_BEND: V = [1, 0.2];
const ARM_BEND: V = [-1, -0.6];
const lerp = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

export interface Raster {
  runs: Run[];
  clipped: number;
}

export function rasterize(pose: Pose, look: Look = 'prince'): Raster {
  const guard = look === 'guard';
  const pb = new PixelBuffer(SPRITE_W, SPRITE_H, SPRITE_SCALE);
  const hip = toPx(pose.hip);
  const chest = toPx(pose.chest);
  const head = toPx(pose.head);
  const shoulder: V = guard ? [chest[0], chest[1] + 1.5] : [chest[0] - 1.3, chest[1] - 0.7];
  const bulk = guard ? 1.18 : 1;

  /** A limb segment lit from the front-top: the shade colour shows as a crescent underneath. */
  const seg = (a: V, b: V, w: number, base: number, shade: number, light?: number): void => {
    pb.line(a[0], a[1], b[0], b[1], w, shade);
    pb.line(a[0] + 0.3, a[1] - 0.3, b[0] + 0.3, b[1] - 0.3, Math.max(0.5, w - 0.8), base);
    if (light !== undefined) pb.line(a[0] + 0.75, a[1] - 0.75, b[0] + 0.75, b[1] - 0.75, Math.max(0.3, w * 0.22), light);
  };

  const leg = (foot: V, base: number, shade: number, light: number, front: boolean): void => {
    const f = toPx(foot);
    const target: V = [f[0], f[1] - 1.5];
    // Let loose cloth straighten when standing, while retaining full reach during a stride.
    const length = Math.min(THIGH, Math.max(6.5, Math.hypot(target[0] - hip[0], target[1] - hip[1]) * 0.505));
    const { joint: rawJoint, end } = solveLimb(hip, target, guard ? THIGH : length, guard ? SHIN : length, [LEG_BEND[0], -LEG_BEND[1]]);
    const joint: V = [rawJoint[0], Math.min(rawJoint[1], ORIGIN_Y - 2)]; // knees never sink into the floor
    if (guard) {
      seg(hip, joint, 4.5 * bulk, base, shade, front ? light : undefined);
      seg(joint, end, 3.1 * bulk, base, shade, front ? light : undefined);
    } else {
      const hem = lerp(joint, end, 0.7);
      seg(hip, joint, 5.5, base, shade, front ? light : undefined);
      seg(joint, hem, 4.8, base, shade, front ? light : undefined);
    }
    if (guard && front) {
      pb.line(joint[0] - 1.6, joint[1] + 0.2, joint[0] + 1.2, joint[1] + 0.9, 0.35, shade);
    }
    if (guard) {
      // Tall leather boots instead of cuffs.
      const top = lerp(joint, end, 0.4);
      seg(top, end, 3.5, C.shoe, C.outline, front ? C.shoeLight : undefined);
      pb.line(top[0] - 1.6, top[1], top[0] + 1.6, top[1] - 0.3, 0.6, C.shoeLight);
    } else if (front) {
      const upperFold = lerp(hip, joint, 0.45);
      const lowerFold = lerp(joint, end, 0.55);
      pb.line(upperFold[0] - 1.2, upperFold[1] - 0.5, joint[0] - 1.0, joint[1] + 0.4, 0.35, shade);
      pb.line(joint[0] + 0.3, joint[1] + 0.5, lowerFold[0] + 0.8, lowerFold[1], 0.3, shade);
      pb.line(lowerFold[0] - 0.8, lowerFold[1] - 0.7, lowerFold[0] - 0.2, lowerFold[1] + 0.4, 0.35, light);
    }
    if (guard && front) {
      // Boot strap with a small buckle, and a stripe on the trousers.
      const strap = lerp(lerp(joint, end, 0.4), end, 0.45);
      pb.line(strap[0] - 1.7, strap[1], strap[0] + 1.7, strap[1] - 0.3, 0.45, C.outline);
      pb.disc(strap[0] + 0.9, strap[1] - 0.2, 0.5, C.hilt);
      pb.line(lerp(hip, joint, 0.2)[0] - 1.5, lerp(hip, joint, 0.2)[1] + 0.5, joint[0] - 1.3, joint[1] + 0.7, 0.35, C.pantsLight);
    }
    // Planted shoes stay flat. A raised foot points the toe down instead of hovering level.
    const toeDrop = Math.min(2.2, Math.max(0, ORIGIN_Y - f[1]) * 0.4);
    if (guard) {
      pb.line(f[0] - 1.3, f[1] - 0.9, f[0] + 3, f[1] - 0.9 + toeDrop, 2.3, C.shoe);
      pb.disc(f[0] + 3.4, f[1] - 1.1 + toeDrop, 0.85, C.shoe);
      pb.line(f[0] - 0.7, f[1] - 1.5, f[0] + 2.4, f[1] - 1.5 + toeDrop * 0.65, 0.4, C.shoeLight);
    } else {
      pb.line(f[0] - 1, f[1] - 0.6, f[0] + 2.3, f[1] - 0.6 + toeDrop, 1.2, C.shoe);
    }
  };

  const arm = (hand: V, front: boolean): void => {
    const h = toPx(hand);
    const { joint: rawJoint, end } = solveLimb(shoulder, h, UPPER_ARM, FORE_ARM, [ARM_BEND[0], -ARM_BEND[1]]);
    const joint: V = [rawJoint[0], Math.min(rawJoint[1], ORIGIN_Y - 2)];
    const skin = front ? C.skin : C.skinShade;
    const skinShade = C.skinShade;
    if (guard) {
      seg(shoulder, joint, 3.7, C.tunic, C.tunicShade, front ? C.tunicLight : undefined);
      seg(joint, end, 2.8, C.tunic, C.tunicShade, front ? C.tunicLight : undefined);
      pb.disc(shoulder[0], shoulder[1] - 0.4, 2.2, C.metalShade);
      pb.disc(shoulder[0] + 0.2, shoulder[1] - 0.7, 1.6, C.metal);
      const wrist = lerp(joint, end, 0.62);
      seg(lerp(joint, end, 0.55), wrist, 3.0, C.sash, C.sashShade, front ? C.metal : undefined);
    } else {
      seg(shoulder, joint, 4.0, front ? C.tunic : C.tunicShade, C.tunicShade, front ? C.tunicLight : undefined);
      seg(joint, end, 3.4, front ? C.tunic : C.tunicShade, C.tunicShade, front ? C.tunicLight : undefined);
      const mantle = lerp(shoulder, joint, 0.38);
      seg(shoulder, mantle, 4.2, C.vest, C.vestShade, front ? C.vestLight : undefined);
      pb.line(mantle[0] - 1.5, mantle[1], mantle[0] + 1.5, mantle[1] - 0.4, 0.55, C.wrap);
      const cuff = lerp(joint, end, 0.86);
      pb.disc(cuff[0], cuff[1], 1.7, C.wrapShade);
      pb.disc(cuff[0] + 0.2, cuff[1] - 0.2, 1.3, C.wrap);
      pb.line(cuff[0] - 1.1, cuff[1], cuff[0] + 1.1, cuff[1] - 0.25, 0.35, C.hilt);
      if (front) {
        pb.line(mantle[0] - 0.4, mantle[1] + 0.7, joint[0] - 0.5, joint[1] + 0.4, 0.3, C.tunicShade);
      }
    }
    // Hand: a fist with a thumb ridge.
    pb.disc(end[0], end[1], guard ? 1.5 : 1.15, skin);
    pb.disc(end[0] + 0.3, end[1] - 0.35, guard ? 1.0 : 0.65, front ? C.skinLight : skin);
    pb.line(end[0] - 0.2, end[1] + 0.2, end[0] + (guard ? 1.0 : 0.6), end[1] + 0.2, 0.3, skinShade);
  };

  // Back to front so the near limbs overlap the far ones.
  arm(pose.handB, false);
  leg(pose.footB, guard ? C.pantsShade : C.vestShade, guard ? C.pantsShade : C.vestShade, C.vestShade, false);

  // Torso: shaded back, lit front, with a collar opening.
  const tw = guard ? 8.0 : 6.4;
  const torso = guard ? C.tunic : C.vest;
  const torsoShade = guard ? C.tunicShade : C.vestShade;
  const torsoLight = guard ? C.tunicLight : C.vestLight;
  const torsoBase = guard ? hip : lerp(hip, chest, 0.2);
  pb.line(torsoBase[0], torsoBase[1], chest[0], chest[1], tw, torsoShade);
  pb.line(torsoBase[0] + 0.5, torsoBase[1] - 0.2, chest[0] + 0.5, chest[1] - 0.2, tw - 1.2, torso);
  pb.line(torsoBase[0] + tw * 0.32, torsoBase[1] - 0.5, chest[0] + tw * 0.32, chest[1] - 0.5, 1.2, torsoLight);
  if (guard) {
    pb.disc(hip[0], hip[1] + 1.2, tw * 0.62, torsoShade);
    pb.disc(hip[0] + 0.4, hip[1] + 0.9, tw * 0.56, torso);
  }
  if (guard) {
    pb.line(chest[0], chest[1] - 1.1, hip[0], hip[1] - 0.8, 6.3, C.metalShade);
    pb.line(chest[0] + 0.3, chest[1] - 1.0, hip[0] + 0.3, hip[1] - 0.8, 5.2, C.metal);
    for (const t of [0.15, 0.32, 0.49, 0.66, 0.83]) {
      const p = lerp(chest, hip, t);
      for (const dx of [-1.8, -0.6, 0.6, 1.8]) {
        pb.line(p[0] + dx - 0.4, p[1], p[0] + dx + 0.3, p[1] + 0.2, 0.3, C.metalShade);
        pb.set(p[0] + dx, p[1] - 0.25, C.metalLight);
      }
    }
    pb.line(chest[0] - 3, chest[1] - 1.8, chest[0] + 3, chest[1] - 1.8, 0.6, C.metalLight);
  } else {
    pb.line(chest[0] - 0.3, chest[1] - 2.0, chest[0] + 2.0, chest[1] + 0.6, 1.5, C.wrapShade);
    pb.line(chest[0] + 2.0, chest[1] + 0.6, hip[0] + 2.2, hip[1] - 1.2, 1.1, C.wrap);
    pb.line(chest[0] + 1.6, chest[1] + 0.4, hip[0] + 1.8, hip[1] - 1.2, 0.3, C.hilt);
    for (const t of [0.2, 0.4, 0.6, 0.8]) {
      const p = lerp(chest, torsoBase, t);
      for (const dx of [-1.8, -0.8, 0.2, 1.2]) pb.disc(p[0] + dx, p[1], 0.14, C.vestShade);
    }
  }

  // Sash or a wide belt with a buckle (guard).
  const waist: V = lerp(hip, chest, 0.2);
  if (guard) {
    pb.line(waist[0] - 4.2, waist[1] + 0.2, waist[0] + 4.2, waist[1] - 0.2, 3.2, C.sashShade);
    pb.line(waist[0] - 4.1, waist[1], waist[0] + 4.1, waist[1] - 0.4, 2.4, C.sash);
    pb.disc(waist[0] + 1.6, waist[1] - 0.3, 1.1, C.hilt);
    pb.disc(waist[0] + 1.8, waist[1] - 0.5, 0.5, C.tunicLight);
    for (const dx of [-3.2, -1.8, 3.2]) pb.disc(waist[0] + dx, waist[1] - 0.2, 0.35, C.hiltShade);
  } else {
    pb.line(waist[0] - 3.2, waist[1], waist[0] + 3.2, waist[1] - 0.3, 1.6, C.wrapShade);
    pb.line(waist[0] - 3.0, waist[1] - 0.3, waist[0] + 3.0, waist[1] - 0.6, 0.7, C.wrap);
    pb.disc(waist[0] + 1.8, waist[1] - 0.4, 0.9, C.hilt);
    pb.disc(waist[0] + 1.8, waist[1] - 0.4, 0.5, C.gem);
  }

  leg(pose.footF, guard ? C.pants : C.vest, guard ? C.pantsShade : C.vestShade, guard ? C.pantsLight : C.vestLight, true);

  if (!guard) {
    const feet = lerp(toPx(pose.footF), toPx(pose.footB), 0.5);
    const hem = lerp(hip, feet, 0.78);
    const dx = hem[0] - hip[0];
    const dy = hem[1] - hip[1];
    const length = Math.hypot(dx, dy) || 1;
    const nx = dy / length;
    const ny = -dx / length;
    pb.polygon([
      [hip[0] - nx * 3.1, hip[1] - ny * 3.1],
      [hip[0] + nx * 3.1, hip[1] + ny * 3.1],
      [hem[0] + nx * 3.5, hem[1] + ny * 3.5],
      [hem[0] - nx * 3.5, hem[1] - ny * 3.5],
    ], C.vest);
    pb.polygon([
      [hip[0] + nx * 1.4, hip[1] + ny * 1.4],
      [hip[0] + nx * 2.8, hip[1] + ny * 2.8],
      [hem[0] + nx * 3.0, hem[1] + ny * 3.0],
      [hem[0] + nx * 1.4, hem[1] + ny * 1.4],
    ], C.tunic);
    pb.line(hip[0] + nx * 1.2, hip[1] + ny * 1.2, hem[0] + nx * 1.2, hem[1] + ny * 1.2, 1.1, C.wrap);
    pb.line(hip[0] + nx * 0.8, hip[1] + ny * 0.8, hem[0] + nx * 0.8, hem[1] + ny * 0.8, 0.3, C.hilt);
    pb.line(hem[0] - nx * 3.4, hem[1] - ny * 3.4, hem[0] + nx * 3.4, hem[1] + ny * 3.4, 1.3, C.wrapShade);
    pb.line(hem[0] - nx * 3.2, hem[1] - ny * 3.2, hem[0] + nx * 3.2, hem[1] + ny * 3.2, 0.6, C.wrap);
    for (const t of [0.2, 0.4, 0.6, 0.8]) {
      const p = lerp(hip, hem, t);
      for (const offset of [-2.2, -1.2, -0.2]) pb.disc(p[0] + nx * offset, p[1] + ny * offset, 0.14, C.vestLight);
      pb.disc(p[0] + nx * 1.2, p[1] + ny * 1.2, 0.22, C.hilt);
    }
    for (const offset of [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5]) pb.disc(hem[0] + nx * offset, hem[1] + ny * offset, 0.2, C.hilt);
  }

  // Neck and hair.
  pb.line(chest[0], chest[1], head[0], head[1] + 1, 2.7 * bulk, C.skinShade);
  if (!guard) {
    pb.disc(head[0] - 3.1, head[1] + 0.8, 2.0, C.hair);
    pb.disc(head[0] - 3.6, head[1] + 2.4, 1.4, C.hair);
    pb.disc(head[0] - 3.0, head[1] + 3.6, 0.9, C.hair);
  }

  const hx = head[0];
  const hy = head[1];
  if (guard) {
    pb.ellipse(hx - 0.3, hy - 0.2, 2.55, 3.35, C.skinShade);
    pb.ellipse(hx + 0.1, hy - 0.5, 1.95, 2.7, C.skin);
    pb.line(hx - 1.05, hy + 1.05, hx + 1.4, hy + 3.2, 2.35, C.skinShade);
    pb.line(hx - 0.25, hy + 0.75, hx + 1.65, hy + 2.75, 1.55, C.skin);
    pb.line(hx + 1.4, hy + 3.2, hx + 2.35, hy + 0.95, 1.35, C.skin);
    pb.line(hx + 0.25, hy - 2.65, hx + 1.7, hy - 1.9, 0.5, C.skinLight);
    pb.disc(hx + 0.7, hy - 0.45, 0.35, C.skinLight);
    pb.disc(hx - 2.05, hy + 0.2, 0.55, C.skinShade);
    pb.line(hx + 1.2, hy - 0.45, hx + 3.05, hy + 0.7, 0.55, C.skin);
    pb.line(hx + 2.05, hy + 0.1, hx + 3.2, hy + 0.82, 0.38, C.skinShade);
    pb.set(hx + 3.25, hy + 0.95, C.skinShade);
    pb.line(hx + 0.55, hy - 1.2, hx + 2.55, hy - 0.15, 0.72, C.hair);
    pb.set(hx + 1.7, hy + 0.15, C.eyeWhite);
    pb.set(hx + 2.0, hy + 0.28, C.outline);
    // Beard tapers to the chin instead of padding the face back into a circle.
    pb.line(hx - 0.15, hy + 1.55, hx + 1.45, hy + 3.65, 2.05, C.hair);
    pb.line(hx + 0.95, hy + 1.1, hx + 1.6, hy + 3.7, 1.45, C.hair);
    pb.line(hx + 2.1, hy + 1.15, hx + 1.5, hy + 3.4, 1.0, C.hair);
    pb.line(hx + 1.15, hy + 1.3, hx + 2.95, hy + 1.12, 0.7, C.hair);
  } else {
    pb.ellipse(hx - 0.2, hy, 2.45, 3.0, C.skinShade);
    pb.ellipse(hx + 0.1, hy - 0.25, 2.05, 2.6, C.skin);
    pb.line(hx - 0.4, hy + 1.5, hx + 1.2, hy + 2.35, 1.2, C.skin);
    pb.line(hx + 1.6, hy, hx + 2.6, hy + 0.45, 0.75, C.skin);
    pb.disc(hx - 1.8, hy + 0.25, 0.55, C.skinShade);
    pb.set(hx + 1.3, hy - 0.55, C.hair);
    pb.line(hx + 0.3, hy + 1.4, hx + 1.1, hy + 4.5, 1.8, C.hair);
    pb.line(hx + 1.4, hy + 1.1, hx + 2.1, hy + 1.2, 0.5, C.hair);
  }

  if (guard) {
    pb.disc(hx - 2.3, hy + 1.6, 1.7, C.hair);
    pb.ellipse(hx - 0.2, hy - 4.0, 3.4, 3.8, C.sashShade);
    pb.ellipse(hx + 0.1, hy - 4.1, 2.9, 3.4, C.sash);
    pb.line(hx - 0.2, hy - 7.5, hx - 0.2, hy - 8.5, 0.7, C.metal);
    pb.disc(hx - 0.2, hy - 8.7, 0.45, C.metalLight);
    pb.line(hx - 3.2, hy - 2.1, hx + 3.2, hy - 2.1, 0.8, C.metalShade);
    pb.line(hx - 2.8, hy - 2.3, hx + 2.8, hy - 2.3, 0.35, C.metalLight);
  } else {
    pb.polygon([[hx - 2.6, hy - 2.4], [hx + 2.6, hy - 2.4], [hx + 3.5, hy - 7.5], [hx - 3.5, hy - 7.5]], C.hiltShade);
    pb.polygon([[hx - 2.1, hy - 2.8], [hx + 2.2, hy - 2.8], [hx + 3.0, hy - 7.1], [hx - 2.8, hy - 7.1]], C.hilt);
    pb.line(hx - 2.7, hy - 2.5, hx + 2.7, hy - 2.5, 0.8, C.wrapShade);
    pb.line(hx - 3.5, hy - 7.5, hx + 3.5, hy - 7.5, 0.7, C.hiltShade);
    for (const dx of [-2, -1, 0, 1, 2]) {
      pb.disc(hx + dx, hy - 4.3, 0.3, C.wrap);
      pb.disc(hx + dx, hy - 6.0, 0.25, C.gem);
    }
    pb.disc(hx, hy - 5.2, 0.65, C.wrapShade);
    pb.disc(hx, hy - 5.2, 0.4, C.gem);
    pb.disc(hx - 0.1, hy - 5.35, 0.14, C.gemLight);
  }

  arm(pose.handF, true);

  if (guard) {
    const sx = chest[0] - 4.7;
    const sy = Math.min(chest[1] + 2.0, SPRITE_H - 7.5);
    pb.ellipse(sx, sy, 3.6, 6.4, C.sashShade);
    pb.ellipse(sx, sy, 3.2, 6.0, C.metal);
    pb.ellipse(sx, sy, 2.8, 5.5, C.tunicShade);
    pb.ellipse(sx - 0.2, sy - 0.1, 2.3, 5.0, C.tunic);
    pb.line(sx, sy - 4.8, sx, sy + 4.8, 0.3, C.metalLight);
    pb.ellipse(sx, sy, 1.1, 1.6, C.metalShade);
    pb.ellipse(sx + 0.1, sy - 0.2, 0.75, 1.1, C.metalLight);
  }

  if (pose.sword) {
    const h = toPx(pose.handF);
    const tip = toPx(pose.sword);
    const ang = Math.atan2(tip[1] - h[1], tip[0] - h[0]);
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);
    const along = (d: number): V => [h[0] + ux * d, h[1] + uy * d];
    const len = Math.hypot(tip[0] - h[0], tip[1] - h[1]);
    // Grip and pommel behind the fist, then crossguard and blade.
    const pommel = along(-2.2);
    pb.line(h[0], h[1], pommel[0], pommel[1], 1.0, C.shoe);
    pb.disc(pommel[0], pommel[1], 0.8, C.hilt);
    const g = along(1.8);
    pb.line(g[0] - uy * 2.6, g[1] + ux * 2.6, g[0] + uy * 2.6, g[1] - ux * 2.6, 1.0, C.hiltShade);
    pb.line(g[0] - uy * 2.5, g[1] + ux * 2.5 - 0.2, g[0] + uy * 2.5, g[1] - ux * 2.5 - 0.2, 0.6, C.hilt);
    // The guard's scimitar bows away from its edge and widens toward the tip; the prince's blade is straight.
    const bow = guard ? 1.7 : 0;
    const bladeLen = Math.max(1, len - 1.8);
    const steps = 14;
    let prev: V = along(1.8);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const off = -bow * Math.sin(Math.PI * t * 0.85);
      const p: V = [h[0] + ux * (1.8 + bladeLen * t) - uy * off, h[1] + uy * (1.8 + bladeLen * t) + ux * off];
      const w = guard ? 1.5 + 0.9 * Math.sin(Math.PI * Math.min(1, t * 1.1)) * (1 - t * 0.6) : 1.4 * (1 - t * 0.45);
      pb.line(prev[0], prev[1], p[0], p[1], w, C.bladeShade);
      pb.line(prev[0], prev[1] - 0.25, p[0], p[1] - 0.25, Math.max(0.35, w * 0.55), C.blade);
      if (i % 3 === 0) pb.set(p[0], p[1] - 0.5, C.metalLight);
      prev = p;
    }
    pb.set(prev[0], prev[1], C.tunicLight);
  }
  pb.outline(C.outline);
  return { runs: pb.runs(), clipped: pb.clipped };
}

export interface PrinceFrame {
  runs: Run[];
  dx: number;
  dy: number;
  mirror: boolean;
}

const cache = new Map<string, Raster>();

/** Rasterized sprite for a fighter's current animation frame; cached per distinct look and pose. */
export function princeFrame(state: PlayerState, frame: number, landTicks: number, fallPhase = 0, look: Look = 'prince', phase = 0): PrinceFrame {
  const subframe = Math.floor(Math.max(0, Math.min(phase, 0.999)) * 4) / 4;
  const sample = state === 'fall' ? frame : state === 'land' ? Math.min(frame + subframe, landTicks) : frame + subframe;
  const drop = state === 'fall' ? Math.min(1, fallPhase + subframe / FALL_TICKS_PER_ROW) : fallPhase;
  const s = spriteFor(state, sample, landTicks, drop);
  // Land depends on the raw frame, so it must be keyed raw; every other state is already folded.
  const key = `${look}:${state}:${state === 'land' ? `${sample}/${landTicks}` : normalizeFrame(state, sample)}`;
  let r = cache.get(key);
  if (!r) {
    r = rasterize(s.pose, look);
    cache.set(key, r);
  }
  return { runs: r.runs, dx: s.dx, dy: s.dy, mirror: s.mirror };
}
