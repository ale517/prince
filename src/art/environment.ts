import { SCALE } from './prince';

/** RGBA pixels for one environment sprite, at device resolution (SCALE device px per world px). */
export interface Img {
  readonly w: number;
  readonly h: number;
  readonly data: Uint8ClampedArray;
}

const S = SCALE;
export const TILE_PX = 32 * S;
export const FLOOR_H = 12 * S; // 8px slab plus a 4px soft shadow beneath it

const clamp = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
const mul = (c: number, f: number): number => (clamp(((c >> 16) & 255) * f) << 16) | (clamp(((c >> 8) & 255) * f) << 8) | clamp((c & 255) * f);
const mix = (a: number, b: number, t: number): number =>
  (clamp(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t) << 16) |
  (clamp(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t) << 8) |
  clamp((a & 255) * (1 - t) + (b & 255) * t);

/** Deterministic hash noise in [0, 1): the same tile always gets the same stones. */
function hash(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function stoneNoise(x: number, y: number, scale: number, seed: number): number {
  const gx = Math.floor(x / scale);
  const gy = Math.floor(y / scale);
  const fx = x / scale - gx;
  const fy = y / scale - gy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const top = hash(gx, gy, seed) * (1 - u) + hash(gx + 1, gy, seed) * u;
  const bottom = hash(gx, gy + 1, seed) * (1 - u) + hash(gx + 1, gy + 1, seed) * u;
  return top * (1 - v) + bottom * v;
}

class Canvas {
  readonly data: Uint8ClampedArray;
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.data = new Uint8ClampedArray(w * h * 4);
  }

  px(x: number, y: number, color: number, a = 255): void {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const o = (y * this.w + x) * 4;
    const d = this.data;
    if (a >= 255 || d[o + 3] === 0) {
      d[o] = (color >> 16) & 255;
      d[o + 1] = (color >> 8) & 255;
      d[o + 2] = color & 255;
      d[o + 3] = a;
      return;
    }
    const t = a / 255;
    d[o] = d[o]! * (1 - t) + ((color >> 16) & 255) * t;
    d[o + 1] = d[o + 1]! * (1 - t) + ((color >> 8) & 255) * t;
    d[o + 2] = d[o + 2]! * (1 - t) + (color & 255) * t;
    d[o + 3] = Math.max(d[o + 3]!, a);
  }

  get(x: number, y: number): number {
    const o = (y * this.w + x) * 4;
    return (this.data[o]! << 16) | (this.data[o + 1]! << 8) | this.data[o + 2]!;
  }

  tint(x: number, y: number, f: number): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    if (this.data[(y * this.w + x) * 4 + 3] === 0) return;
    this.px(x, y, mul(this.get(x, y), f));
  }

  rect(x: number, y: number, w: number, h: number, color: number, a = 255): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, color, a);
  }

  img(): Img {
    return { w: this.w, h: this.h, data: this.data };
  }
}

interface Bricks {
  bw: number;
  bh: number;
  mortar: number;
  base: number;
  mortarColor: number;
  hi: number;
  lo: number;
  seed: number;
  /** Strength of per-brick tone variation. */
  tone?: number;
  /** Strength of large soft stains across the wall. */
  stain?: number;
}

/** Running-bond masonry with weathered mineral grain and bevelled edges. */
function bricks(c: Canvas, x0: number, y0: number, w: number, h: number, st: Bricks, shift = 0): void {
  const tone = st.tone ?? 0.24;
  const stain = st.stain ?? 0.14;
  for (let y = 0; y < h; y++) {
    const row = Math.floor(y / st.bh);
    const ly = y - row * st.bh;
    const off = (row % 2) * (st.bw / 2) + shift;
    for (let x = 0; x < w; x++) {
      const gx = x + off;
      const col = Math.floor(gx / st.bw);
      const lx = gx - col * st.bw;
      let color: number;
      if (lx < st.mortar || ly < st.mortar) {
        color = mul(st.mortarColor, 0.85 + 0.3 * hash(x, y, st.seed + 3));
      } else {
        const n = hash(col, row, st.seed);
        const grain = stoneNoise(x, y, 4, st.seed + 1);
        const weather = stoneNoise(x, y0 + y, 12, st.seed + 7);
        const fleck = hash(x, y, st.seed + 11);
        const f = 1 - tone / 2 + tone * n + (grain - 0.5) * 0.22 + (fleck - 0.5) * 0.06;
        color = mul(st.base, f * (1 - stain / 2 + stain * weather));
        if (fleck > 0.97) color = mix(color, st.hi, 0.24);
        else if (fleck < 0.035) color = mix(color, st.lo, 0.24);
        if (ly === st.mortar) color = mix(color, st.hi, 0.6);
        else if (lx === st.mortar) color = mix(color, st.hi, 0.3);
        else if (ly === st.bh - 1) color = mix(color, st.lo, 0.55);
        else if (lx === st.bw - 1) color = mix(color, st.lo, 0.35);
      }
      c.px(x0 + x, y0 + y, color);
    }
  }
}

/** A thin jagged crack running downward. */
function crack(c: Canvas, x: number, y: number, len: number, seed: number, color: number): void {
  for (let i = 0; i < len; i++) {
    c.px(x, y + i, color);
    const n = hash(i, seed, 2);
    if (n < 0.3) x--;
    else if (n > 0.7) x++;
  }
}

/** A solid block with a lit top-left and shaded bottom-right edge. */
function block(c: Canvas, x: number, y: number, w: number, h: number, base: number, hi: number, lo: number, seed: number): void {
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      let col = mul(base, 0.92 + 0.16 * hash(x + i, y + j, seed));
      if (j === 0) col = mix(col, hi, 0.7);
      else if (i === 0) col = mix(col, hi, 0.35);
      else if (j === h - 1) col = mix(col, lo, 0.65);
      else if (i === w - 1) col = mix(col, lo, 0.4);
      c.px(x + i, y + j, col);
    }
  }
}

const BACK: Bricks = { bw: 16 * S, bh: 8 * S, mortar: 2, base: 0x594b45, mortarColor: 0x302a31, hi: 0x786654, lo: 0x393039, seed: 11, tone: 0.16, stain: 0.13 };
const WALL: Bricks = { bw: 4 * S, bh: 2 * S, mortar: 1, base: 0xb69a70, mortarColor: 0x796343, hi: 0xe7c995, lo: 0x8c704d, seed: 23, tone: 0.12, stain: 0.08 };
const FLOOR: Bricks = { bw: 4 * S, bh: 4 * S, mortar: 1, base: 0xb49b71, mortarColor: 0x79613e, hi: 0xe2c895, lo: 0x806946, seed: 37, tone: 0.16, stain: 0.08 };

export function backWall(variant: number): Img {
  const c = new Canvas(TILE_PX, TILE_PX);
  bricks(c, 0, 0, TILE_PX, TILE_PX, { ...BACK, seed: BACK.seed + variant * 5 }, variant * 12);
  return c.img();
}

export function wall(variant: number): Img {
  const c = new Canvas(TILE_PX, TILE_PX);
  bricks(c, 0, 0, TILE_PX, TILE_PX, { ...WALL, seed: WALL.seed + variant * 5 }, variant * 12);
  // A few weathering cracks and a darker inner edge so neighbouring blocks read as one mass.
  crack(c, 14 + variant * 18, 4 + variant * 7, 10, variant + 40, mul(WALL.mortarColor, 1.15));
  if (variant % 2 === 0) crack(c, 70 - variant * 6, 50, 8, variant + 60, mul(WALL.mortarColor, 1.15));
  return c.img();
}

/** The floor slab seen edge-on: lit top lip, brick face, then a soft shadow cast on the wall below. */
export function floor(variant: number, loose = false): Img {
  const c = new Canvas(TILE_PX, FLOOR_H);
  const face = loose ? { ...FLOOR, base: 0xb09868, mortarColor: 0x3a2e1c, seed: 51 } : { ...FLOOR, seed: FLOOR.seed + variant * 5 };
  bricks(c, 0, 0, TILE_PX, 8 * S, face, variant * 20);
  for (let x = 0; x < TILE_PX; x++) {
    const n = hash(x, 0, 5);
    c.px(x, 0, mix(0xf0dfae, 0xd6c18a, n));
    c.px(x, 1, mix(0xd8c590, 0xbca874, n));
    c.px(x, 2, mix(0xb09a68, 0x9c8658, n));
    for (let y = 8 * S - 4; y < 8 * S; y++) c.tint(x, y, y === 8 * S - 1 ? 0.55 : 0.78);
  }
  if (loose) {
    crack(c, 20, 4, 18, 70, 0x2a1e10);
    crack(c, 58, 3, 20, 71, 0x2a1e10);
    crack(c, 80, 6, 14, 72, 0x2a1e10);
  } else if (variant % 2 === 1) {
    crack(c, 30 + variant * 9, 5, 12, variant + 80, mul(face.mortarColor, 1.2));
  }
  for (let y = 8 * S; y < FLOOR_H; y++) {
    const t = (y - 8 * S) / (4 * S);
    const a = Math.round(130 * (1 - t) ** 2);
    for (let x = 0; x < TILE_PX; x++) c.px(x, y, 0x000000, a);
  }
  return c.img();
}

export function plate(pressed: boolean): Img {
  const h = (pressed ? 2 : 4) * S;
  const c = new Canvas(20 * S, h);
  block(c, 0, 0, 20 * S, h, 0xa8793a, 0xe8c27a, 0x5a3c18, 91);
  c.rect(4, 2, 20 * S - 8, 1, 0x6a4a20, 120);
  return c.img();
}

/** A fluted column with a capital and plinth, set against the back wall. */
export function pillar(): Img {
  const c = new Canvas(TILE_PX, TILE_PX);
  bricks(c, 0, 0, TILE_PX, TILE_PX, BACK);
  const x0 = 30;
  const w = 36;
  for (let y = 12; y < TILE_PX; y++) {
    for (let i = 0; i < w; i++) {
      const t = i / (w - 1);
      const light = 0.42 + 0.85 * Math.max(0, 1 - ((t - 0.33) / 0.67) ** 2);
      let col = mul(0x8d90ac, light * (0.94 + 0.12 * hash(x0 + i, y, 3)));
      if (i % 9 === 0) col = mul(col, 0.82); // flutes
      c.px(x0 + i, y, col);
    }
  }
  block(c, 18, 0, 60, 8, 0x9a9db8, 0xd0d4ec, 0x4a4c64, 5);
  block(c, 24, 8, 48, 6, 0x8a8da8, 0xb8bcd8, 0x44465c, 6);
  block(c, 22, 76, 52, 8, 0x8a8da8, 0xb8bcd8, 0x44465c, 7);
  block(c, 16, 84, 64, 12, 0x9a9db8, 0xd0d4ec, 0x4a4c64, 8);
  return c.img();
}

/** Is (x, y) inside an arch-topped window of size w x h, inset by m px? */
function inArch(x: number, y: number, w: number, h: number, m: number): boolean {
  const r = w / 2 - m;
  const cy = w / 2;
  if (y < m || y >= h - m) return false;
  if (y < cy) return Math.hypot(x + 0.5 - w / 2, y + 0.5 - cy) <= r;
  return x >= m && x < w - m;
}

/** An ornate gilt-framed mirror. Active glass glows when the reflection has stepped out. */
export function mirror(active: boolean): Img {
  const w = 26 * S;
  const h = 36 * S;
  const c = new Canvas(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inArch(x, y, w, h, 0)) continue;
      let col: number;
      if (!inArch(x, y, w, h, 2)) {
        col = 0x120c06;
      } else if (!inArch(x, y, w, h, 11)) {
        const lit = 0.62 + 0.55 * (1 - x / w) + 0.1 * (1 - y / h);
        col = mul(0xb8893c, lit * (0.92 + 0.16 * hash(x, y, 9)));
        if (inArch(x, y, w, h, 6) && !inArch(x, y, w, h, 8)) col = 0xeccb74;
        if (hash(x >> 2, y >> 2, 4) > 0.93 && inArch(x, y, w, h, 3)) col = mul(col, 0.8); // tarnish
      } else if (!inArch(x, y, w, h, 13)) {
        col = 0x4a3010;
      } else {
        const v = Math.pow(y / h, 0.8);
        col = active ? mix(0xf6ffff, 0x6fd8ff, v) : mix(0xcfeaf4, 0x5b8fa8, v);
        const s = (x + y * 0.7) % 46;
        if (s < 6) col = mix(col, 0xffffff, active ? 0.65 : 0.45);
        else if (s >= 12 && s < 15) col = mix(col, 0xffffff, active ? 0.35 : 0.22);
        col = mul(col, 0.97 + 0.06 * hash(x, y, 2));
        if (!inArch(x, y, w, h, 18)) col = mul(col, 0.84);
        if (active && hash(x, y, 6) > 0.996) col = 0xffffff;
      }
      const gem = Math.hypot(x - w / 2, y - 7 * S * 0.34 - 2);
      if (gem < 4.6) col = gem < 1.6 ? 0xffd0c8 : mix(0xc0302a, 0x701410, gem / 4.6);
      c.px(x, y, col);
    }
  }
  return c.img();
}

/** The level exit: a stone arch with either a banded wooden door or a lit stairwell. */
export function exitDoor(open: boolean): Img {
  const w = 26 * S;
  const h = 26 * S;
  const c = new Canvas(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inArch(x, y, w, h, 0)) continue;
      let col: number;
      if (!inArch(x, y, w, h, 2)) {
        col = 0x14121c;
      } else if (!inArch(x, y, w, h, 9)) {
        col = mul(0x77738a, 0.9 + 0.2 * hash(x, y, 12));
        if (!inArch(x, y, w, h, 4)) col = mix(col, 0xb4b0c8, 0.5);
        if ((x + (y >> 4) * 9) % 18 === 0) col = mul(col, 0.7); // block joints
      } else if (open) {
        const t = Math.pow(y / h, 1.4);
        col = mix(0x0c0a12, 0xf0d070, t);
        if (y > h * 0.55 && (y * 3) % 17 < 2) col = mul(col, 0.8); // steps
        if (!inArch(x, y, w, h, 12)) col = mul(col, 0.7);
      } else {
        const plank = Math.floor(x / 9);
        col = mul(0x4e3320, 0.8 + 0.4 * hash(plank, 0, 14));
        col = mul(col, 0.94 + 0.12 * hash(x, y >> 1, 15));
        if (x % 9 === 0) col = mul(col, 0.5);
        const band = (y > h * 0.3 && y < h * 0.3 + 5) || (y > h * 0.7 && y < h * 0.7 + 5);
        if (band) col = (x % 12 === 3 || x % 12 === 4) && (y & 1) === 0 ? 0x8a8a98 : 0x2a2a34;
        if (!inArch(x, y, w, h, 12)) col = mul(col, 0.65);
        if (Math.hypot(x - w * 0.7, y - h * 0.58) < 3.4) col = 0xc8a040;
      }
      c.px(x, y, col);
    }
  }
  return c.img();
}

/** A wall sconce without its flame (the flame is animated by the scene). */
export function torch(): Img {
  const c = new Canvas(6 * S, 16 * S);
  const cx = 3 * S;
  for (let y = 9 * S; y < 15 * S; y++) {
    for (let x = 0; x < c.w; x++) {
      const d = Math.abs(x - cx) + Math.abs(y - 12 * S) * 0.8;
      if (d < 7) c.px(x, y, d > 5 ? 0x182b30 : d > 2 ? 0x426e6b : 0x78b5aa);
    }
  }
  block(c, cx - 2, 8 * S, 4, 7 * S, 0x344c4c, 0x80afa2, 0x192c30, 32);
  for (let y = 5 * S; y < 9 * S; y++) {
    const half = Math.max(2, 7 - Math.floor((y - 5 * S) / 3));
    for (let x = cx - half; x <= cx + half; x++) {
      const color = x === cx - half || x === cx + half ? 0x1b3135 : x < cx ? 0x619c91 : 0x345f60;
      c.px(x, y, color);
    }
  }
  c.rect(cx - 7, 5 * S, 15, 2, 0x91c5b4);
  c.rect(cx - 3, 7 * S, 7, 1, 0xa0d4c3);
  c.px(cx, 12 * S, 0xa0d4c3);
  return c.img();
}

/** A pointed stone arch with leaded, coloured glass; the surrounding pixels stay transparent. */
export function stainedWindow(): Img {
  const w = 28 * S;
  const h = 78 * S;
  const c = new Canvas(w, h);
  const inside = (x: number, y: number, inset: number): boolean => {
    if (y < inset || y >= h - inset) return false;
    const half = w / 2 - inset;
    const arch = Math.min(1, (y - inset) / (18 * S));
    return Math.abs(x + 0.5 - w / 2) <= half * arch;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inside(x, y, 0)) continue;
      if (!inside(x, y, 2 * S)) {
        c.px(x, y, x < w / 2 ? 0xaaa9ad : 0x686b78);
      } else if (!inside(x, y, 3 * S)) {
        c.px(x, y, 0x242536);
      } else {
        const row = Math.floor(y / (12 * S));
        const side = x < w / 2 ? 0 : 1;
        const colors = [0x377b9c, 0xa53f50, 0xc99550, 0x526da4];
        let color = colors[(row + side * 2) % colors.length]!;
        const diamond = Math.abs(x - w / 2) / S + Math.abs((y / S % 12) - 6);
        if (Math.abs(diamond - 5) < 0.6 || Math.abs(x - w / 2) < S * 0.55 || y % (12 * S) < S) color = 0x252b3b;
        const rose = Math.hypot(x - w / 2, y - 22 * S) / S;
        if (rose < 5) {
          color = rose > 4 || Math.abs(x - w / 2) < S * 0.5 || Math.abs(y - 22 * S) < S * 0.5
            ? 0x303044
            : rose < 1.5 ? 0xf0cd78 : 0x9a5272;
        }
        c.px(x, y, mul(color, 0.9 + 0.15 * hash(x >> 2, y >> 2, 114)));
      }
    }
  }
  return c.img();
}

export function windowCurtains(): Img {
  const c = new Canvas(48 * S, 86 * S);
  for (let y = 0; y < c.h; y++) {
    for (let x = 0; x < c.w; x++) {
      const side = Math.min(x, c.w - 1 - x) / S;
      const yy = y / S;
      const tie = Math.max(0, 1 - Math.abs(yy - 51) / 18);
      const width = 8.5 - tie * 3 + Math.max(0, yy - 65) * 0.12;
      const valance = 4 + 3 * (1 + Math.cos(x / (4 * S))) / 2;
      if (yy > valance && side > width) continue;
      let color = side < 1 ? 0x4f2434 : side < width - 1 ? 0x8e354b : 0xb45a60;
      if (yy <= valance) color = 0x91364c;
      if (yy <= valance && yy > valance - 1) color = 0xe3bb71;
      if (yy > 8 && side < width - 1 && Math.floor(side) % 3 === 1) color = 0xa74755;
      if (yy >= 50 && yy < 52 && side <= width) color = 0xe3bb71;
      if (yy > 80 && side <= width && Math.floor(side) % 2 === 0) color = 0xc99d5c;
      c.px(x, y, color);
    }
  }
  return c.img();
}

export function wallCarpet(): Img {
  const w = 30 * S;
  const h = 70 * S;
  const c = new Canvas(w, h);
  for (let y = 2 * S; y < 65 * S; y++) {
    for (let x = 2 * S; x < w - 2 * S; x++) {
      const edge = Math.min(x - 2 * S, w - 2 * S - 1 - x, y - 2 * S, 65 * S - 1 - y);
      const diamond = Math.abs(x - w / 2) / S + Math.abs(y - 33 * S) / (2 * S);
      let color = 0x7d263c;
      if (edge < S) color = 0x3e2131;
      else if (edge < 3 * S) color = ((x + y) % (4 * S) < 2 * S) ? 0xd7ac61 : 0x664c39;
      else if (Math.abs(diamond - 8) < 1) color = 0xe6bc70;
      else if (diamond < 7) color = 0x305b74;
      if (diamond < 3) color = 0xd4a15b;
      if (edge >= 3 * S && diamond >= 9 && (Math.floor(x / (4 * S)) + Math.floor(y / (5 * S))) % 2 === 0) color = 0x9c3d4c;
      c.px(x, y, mul(color, 0.94 + 0.12 * hash(x >> 2, y >> 2, 201)));
    }
  }
  for (let x = 4 * S; x < w - 4 * S; x += 4 * S) c.rect(x, 65 * S, S, 3 * S, 0xd7ac61);
  c.rect(S, S, w - 2 * S, S, 0xb48b4e);
  return c.img();
}

export function goldOrnament(): Img {
  const size = 18 * S;
  const c = new Canvas(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5 - size / 2) / S;
      const dy = (y + 0.5 - size / 2) / S;
      const radius = Math.hypot(dx, dy);
      const diamond = Math.abs(dx) + Math.abs(dy);
      if ((radius > 6.3 && radius < 7.3) || Math.abs(diamond - 6) < 0.6 || radius < 1.5) {
        c.px(x, y, dy < 0 ? 0xf0cd79 : 0xb6853f);
      }
    }
  }
  return c.img();
}

/** A repeating border of glazed diamonds framed by carved stone and gold. */
export function mosaicFrieze(): Img {
  const c = new Canvas(TILE_PX, 10 * S);
  for (let y = 0; y < c.h; y++) {
    for (let x = 0; x < c.w; x++) {
      const dx = Math.abs((x % (8 * S)) - 4 * S + 0.5);
      const dy = Math.abs(y - 5 * S + 0.5);
      let color = 0x742f3c;
      if (y < S || y >= 9 * S) color = 0xe4c580;
      else if (y < 2 * S || y >= 8 * S) color = 0x9d713e;
      else if (dx + dy < 3.2 * S) color = 0xd4ad6a;
      if (y >= 2 * S && y < 8 * S && dx + dy < 1.8 * S) color = 0x2d687d;
      if (y >= 2 * S && y < 8 * S && dx < 0.55 * S && dy < 0.55 * S) color = 0xf4daa1;
      c.px(x, y, color);
    }
  }
  return c.img();
}

/** Repeating blue-and-ivory geometric tilework for the decorative upper walls. */
export function palaceTile(): Img {
  const c = new Canvas(TILE_PX, TILE_PX);
  for (let y = 0; y < c.h; y++) {
    for (let x = 0; x < c.w; x++) {
      const dx = Math.abs((x % (8 * S)) / S - 4);
      const dy = Math.abs((y % (8 * S)) / S - 4);
      const diamond = dx + dy;
      let color = 0x315b70;
      if (Math.abs(diamond - 3.5) < 0.35) color = 0x9bb7ad;
      else if (diamond < 1.1) color = 0xd2c7a6;
      else if (diamond < 2.2 && (dx < 0.4 || dy < 0.4)) color = 0x75a5ab;
      c.px(x, y, mul(color, 0.96 + 0.08 * hash(x >> 2, y >> 2, 220)));
    }
  }
  return c.img();
}

/** A narrow ornamental pilaster, drawn behind the room's furnishings. */
export function wallPilaster(): Img {
  const c = new Canvas(14 * S, 96 * S);
  for (let y = 0; y < c.h; y++) {
    for (let x = 0; x < c.w; x++) {
      const edge = Math.min(x, c.w - 1 - x);
      const dy = Math.abs((y % (18 * S)) - 9 * S);
      let color = edge < S ? 0x42343a : edge < 2 * S ? 0x987040 : edge < 3 * S ? 0xe1bd76 : 0x4a5860;
      if (edge >= 3 * S && (x % (3 * S)) < S) color = 0x758087;
      if (edge >= 3 * S && dy < 2 * S) color = 0xb8894d;
      if (edge >= 5 * S && dy < S) color = 0xf0d18a;
      c.px(x, y, color);
    }
  }
  block(c, 0, 0, c.w, 3 * S, 0xc49b5b, 0xf3d797, 0x63442e, 241);
  block(c, S, 3 * S, c.w - 2 * S, 3 * S, 0x917047, 0xe5c882, 0x453636, 242);
  block(c, S, 90 * S, c.w - 2 * S, 3 * S, 0x917047, 0xe5c882, 0x453636, 243);
  block(c, 0, 93 * S, c.w, 3 * S, 0xc49b5b, 0xf3d797, 0x63442e, 244);
  return c.img();
}

export function wallFountain(): Img {
  const w = 30 * S;
  const h = 52 * S;
  const c = new Canvas(w, h);
  for (let y = 0; y < 46 * S; y++) {
    for (let x = 0; x < w; x++) {
      if (!inArch(x, y, w, 46 * S, 0)) continue;
      let color = 0xb5aa94;
      if (!inArch(x, y, w, 46 * S, S)) color = 0x665144;
      else if (!inArch(x, y, w, 46 * S, 2 * S)) color = 0xd5b87f;
      else if (inArch(x, y, w, 46 * S, 4 * S)) {
        const period = 6 * S;
        const dx = Math.abs((x % period) - period / 2);
        const dy = Math.abs((y % period) - period / 2);
        const diamond = Math.abs(dx + dy - 2 * S) < 1;
        const star = (dx < S / 2 && dy < 2 * S) || (dy < S / 2 && dx < 2 * S);
        color = mul(0x246079, 0.92 + 0.16 * hash(x >> 2, y >> 2, 250));
        if (diamond || star) color = 0xc8ab69;
        if (dx < S / 2 && dy < S / 2) color = 0xe7d59e;
      } else {
        color = 0x408b94;
      }
      c.px(x, y, color);
    }
  }
  for (let y = 17 * S; y < 23 * S; y++) {
    for (let x = 12 * S; x < 18 * S; x++) {
      const d = Math.hypot(x - 15 * S, y - 20 * S);
      if (d < 3 * S) c.px(x, y, d > 2 * S ? 0x765034 : d > S ? 0xd0a457 : 0x70472f);
    }
  }
  c.rect(14 * S, 21 * S, 2 * S, S, 0xe8c777);
  c.rect(14 * S, 22 * S, 2 * S, 18 * S, 0x7cc8d0);
  c.rect(15 * S, 23 * S, 1, 16 * S, 0xe4f6e8);
  for (let y = 39 * S; y < 47 * S; y++) {
    const width = Math.max(4 * S, 13 * S - Math.floor((y - 39 * S) * 0.9));
    c.rect(Math.floor(w / 2 - width), y, 2 * width, 1, y < 40 * S ? 0xe6d4ad : y < 41 * S ? 0x4296a5 : 0xb9a687);
  }
  c.rect(8 * S, 42 * S, 14 * S, 1, 0xe1c38a);
  for (let x = 9 * S; x < 21 * S; x += 3 * S) c.rect(x, 43 * S, S, S, 0x41858c);
  block(c, 10 * S, 47 * S, 10 * S, 3 * S, 0x9e9585, 0xded5bf, 0x675e56, 252);
  block(c, 7 * S, 50 * S, 16 * S, 2 * S, 0x9e9585, 0xded5bf, 0x675e56, 253);
  return c.img();
}

export function wallArch(): Img {
  const c = new Canvas(128 * S, 96 * S);
  const inside = (x: number, y: number, inset: number): boolean => {
    const top = 5 * S + inset;
    const spring = 46 * S;
    if (y < top || y >= c.h - 2 * S) return false;
    const half = c.w / 2 - 7 * S - inset;
    const slope = Math.min(1, (y - top) / (spring - top));
    const scallop = 1.4 * S * Math.sin(slope * Math.PI * 8) * Math.sin(slope * Math.PI);
    return Math.abs(x + 0.5 - c.w / 2) <= half * Math.sqrt(slope) + scallop;
  };
  for (let y = 0; y < c.h; y++) {
    for (let x = 0; x < c.w; x++) {
      if (!inside(x, y, 0) || inside(x, y, 5 * S)) continue;
      let color = 0x926b43;
      if (!inside(x, y, S)) color = 0x4f3d37;
      else if (!inside(x, y, 2 * S)) color = 0xe9ca89;
      else if (inside(x, y, 4 * S)) color = 0xf0d49a;
      if (inside(x, y, 2 * S) && !inside(x, y, 3 * S) && (x + y) % (5 * S) < S) color = 0xf3da9f;
      c.px(x, y, color);
    }
  }
  for (const center of [19 * S, 109 * S]) {
    const cy = 19 * S;
    for (let dy = -8 * S; dy <= 8 * S; dy++) {
      for (let dx = -8 * S; dx <= 8 * S; dx++) {
        const radius = Math.hypot(dx, dy) / S;
        const petals = 4.5 + 1.5 * Math.cos(8 * Math.atan2(dy, dx));
        if (Math.abs(radius - petals) < 0.5 || Math.abs(radius - 7) < 0.35 || radius < 1.2) {
          c.px(center + dx, cy + dy, radius < 1.2 ? 0xf2d89e : 0xc49b61);
        }
      }
    }
  }
  for (const x of [3 * S, c.w - 11 * S]) {
    block(c, x, 44 * S, 8 * S, 2 * S, 0xb38a51, 0xf3d99e, 0x604536, 261);
    block(c, x, 90 * S, 8 * S, 3 * S, 0xb38a51, 0xf3d99e, 0x604536, 262);
  }
  return c.img();
}

export function mosaicPanel(): Img {
  const c = new Canvas(24 * S, 24 * S);
  const mid = c.w / 2;
  for (let y = 0; y < c.h; y++) {
    for (let x = 0; x < c.w; x++) {
      const edge = Math.min(x, y, c.w - 1 - x, c.h - 1 - y);
      if (edge < S) continue;
      const dx = Math.abs(x + 0.5 - mid) / S;
      const dy = Math.abs(y + 0.5 - mid) / S;
      let color = 0x25445a;
      if (edge < 2 * S) color = 0xc49c66;
      else if (edge < 3 * S) color = 0x743c42;
      else if (Math.max(dx, dy) < 6 && dx + dy < 8.5) color = 0x55a6a6;
      if (dx + dy < 4.7) color = 0xc47755;
      if (Math.max(dx, dy) < 1.4) color = 0xf0cd85;
      c.px(x, y, color);
    }
  }
  return c.img();
}

export const FLOOR_VARIANTS = 4;

export interface Environment {
  back: Img[];
  wall: Img[];
  floor: Img[];
  loose: Img;
  plateUp: Img;
  plateDown: Img;
  pillar: Img;
  mirror: Img;
  mirrorActive: Img;
  exitShut: Img;
  exitOpen: Img;
  torch: Img;
  window: Img;
  curtains: Img;
  carpet: Img;
  ornament: Img;
  frieze: Img;
  pilaster: Img;
  mosaic: Img;
  palace: Img;
  fountain: Img;
  arch: Img;
}

export function buildEnvironment(): Environment {
  const range = (f: (v: number) => Img): Img[] => Array.from({ length: FLOOR_VARIANTS }, (_, v) => f(v));
  return {
    back: range(backWall),
    wall: range(wall),
    floor: range((v) => floor(v)),
    loose: floor(0, true),
    plateUp: plate(false),
    plateDown: plate(true),
    pillar: pillar(),
    mirror: mirror(false),
    mirrorActive: mirror(true),
    exitShut: exitDoor(false),
    exitOpen: exitDoor(true),
    torch: torch(),
    window: stainedWindow(),
    curtains: windowCurtains(),
    carpet: wallCarpet(),
    ornament: goldOrnament(),
    frieze: mosaicFrieze(),
    pilaster: wallPilaster(),
    mosaic: mosaicPanel(),
    palace: palaceTile(),
    fountain: wallFountain(),
    arch: wallArch(),
  };
}

/** Which of the stone variants a tile uses; stable per tile so the level never shimmers. */
export function variantAt(tx: number, ty: number): number {
  return Math.floor(hash(tx, ty, 1) * FLOOR_VARIANTS);
}

/** Torches hang on a small share of the back wall, never on neighbouring tiles. */
export function hasTorch(tx: number, ty: number): boolean {
  return hash(tx, ty, 99) < 0.14 && hash(tx - 1, ty, 99) >= 0.14;
}
