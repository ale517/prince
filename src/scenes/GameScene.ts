import Phaser from 'phaser';
import palaceBackdrop from './generated-image-8b298579d059.png';
import { FLOOR_H, GUARD_PALETTE, ORIGIN_X, ORIGIN_Y, PALETTE, SCALE, SPRITE_SCALE, SPRITE_W, buildEnvironment, princeFrame, variantAt } from '../art';
import type { Img, PrinceFrame } from '../art';
import { guardAnimation } from '../art/princePose';
import type { Tile } from '../contracts';
import { KeyboardInput, PadEdges } from '../input';
import { RENDER_SCALE, WORLD_W } from '../config';
import { Potion, SpikePhase } from '../objects';
import { TICK_RATE } from '../player';
import { clearSave, writeSave } from '../save';
import type { KeyValueStore, SaveData } from '../save';
import type { Simulation } from '../sim';
import { SCREEN_TILES_H, SCREEN_TILES_W, TILE_SIZE } from '../world';
import { buildSim, isLevelId } from './levels';
import type { LevelId } from './levels';
import { interpolatePlayerX } from './movementInterpolation';
import { TORCH_X, lightingFromUrl, shadowOffset, silhouetteRuns, torchFlicker, torchLightHeight } from './torchLighting';

const TICK_MS = 1000 / TICK_RATE;
const DECORATIVE_ROWS = 3;
const VIEW_Y = 20 + DECORATIVE_ROWS * TILE_SIZE;
const SLAB_Y = 24; // floor slab offset inside a tile; characters stand on top of it
const ROOM_WIDTH = SCREEN_TILES_W * TILE_SIZE;
const ROOM_TOP = 20;
const ROOM_HEIGHT = VIEW_Y + (SCREEN_TILES_H - 1) * TILE_SIZE + SLAB_Y - ROOM_TOP;
const LIGHTING_HEIGHT = ROOM_HEIGHT + FLOOR_H / SCALE;
const TORCH_Y = ROOM_TOP + 72;
const LIGHT_RADIUS = 110;
const LIGHT_INTENSITY = 0.9;
const LIGHT_COLOR = 0xffffff;
const FLICKER_STRENGTH = 0.6;
const DEFAULT_LIGHTING = { radius: LIGHT_RADIUS, intensity: LIGHT_INTENSITY, color: LIGHT_COLOR, flicker: FLICKER_STRENGTH };
const GAMEPLAY_ZOOM = RENDER_SCALE * 0.9 * WORLD_W / ROOM_WIDTH;
const MIRROR_SCALE = 2.5;
const COLORS = {
  potion: { small: 0xd04050, large: 0xe05080, poison: 0x50c050 },
};

/** The reflection is drawn as a dark, cold silhouette of the prince's own palette. */
const SHADOW_PALETTE: Record<number, number> = Object.fromEntries(
  Object.entries(PALETTE).map(([k, c]) => {
    const l = (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;
    return [Number(k), (Math.round(20 + l * 40) << 16) | (Math.round(20 + l * 45) << 8) | Math.round(50 + l * 80)];
  }),
);

export type GamePhase = 'playing' | 'paused' | 'dead' | 'timeup' | 'won';

export interface GameSceneData {
  levelId?: LevelId;
  /** Checkpoint to resume from. */
  save?: SaveData;
  /** Seconds left to carry over (a retry does not refund time). */
  keepTime?: number;
}

const storage = (): KeyValueStore | undefined => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

export class GameScene extends Phaser.Scene {
  sim!: Simulation;
  phase: GamePhase = 'playing';
  levelId: LevelId = 'prototype';
  private lastSave?: SaveData;
  private initData: GameSceneData = {};
  private keys!: KeyboardInput;
  private readonly padEdges = new PadEdges();
  private gfx!: Phaser.GameObjects.Graphics;
  private shadows!: Phaser.GameObjects.Graphics;
  private torchLights: Phaser.GameObjects.Light[] = [];
  private lighting = DEFAULT_LIGHTING;
  private canvasLighting?: Phaser.Textures.CanvasTexture;
  private nextCanvasLighting = 0;
  private webglLighting = false;
  private debug?: Phaser.GameObjects.Text;
  private acc = 0;
  private animationPhase = 0;
  private previousPlayerX = 0;
  private previousPlayerRow = 0;
  private pool: Phaser.GameObjects.Image[] = [];
  private poolUsed = 0;

  constructor() {
    super('GameScene');
  }

  init(data: GameSceneData): void {
    this.initData = data ?? {};
  }

  preload(): void {
    if (!this.textures.exists('palace:backdrop')) this.load.image('palace:backdrop', palaceBackdrop);
  }

  /** Uploads the procedural environment art once as nearest-filtered textures. */
  private buildTextures(): void {
    if (this.textures.exists('env:back0')) return;
    const env = buildEnvironment();
    const add = (key: string, img: Img): void => {
      const tex = this.textures.createCanvas(`env:${key}`, img.w, img.h);
      if (!tex) return;
      tex.getContext().putImageData(new ImageData(new Uint8ClampedArray(img.data), img.w, img.h), 0, 0);
      tex.refresh();
      tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    };
    env.back.forEach((im, i) => add(`back${i}`, im));
    env.wall.forEach((im, i) => add(`wall${i}`, im));
    env.floor.forEach((im, i) => add(`floor${i}`, im));
    add('loose', env.loose);
    add('plateUp', env.plateUp);
    add('plateDown', env.plateDown);
    add('pillar', env.pillar);
    add('mirror', env.mirror);
    add('mirrorActive', env.mirrorActive);
    add('exitShut', env.exitShut);
    add('exitOpen', env.exitOpen);
    add('torch', env.torch);
  }

  /** Places a pooled image; depth orders layers (back wall < tiles < props < the graphics layer). */
  private put(key: string, x: number, y: number, depth: number, scale = 1): void {
    let img = this.pool[this.poolUsed];
    if (!img) {
      img = this.add.image(0, 0, `env:${key}`).setOrigin(0, 0).setScale(1 / SCALE);
      if (this.webglLighting) img.setLighting(true);
      this.pool.push(img);
    }
    this.poolUsed++;
    img.setTexture(`env:${key}`).setPosition(x, y).setScale(scale / SCALE).setDepth(depth).setVisible(true);
  }

  create(): void {
    const q = new URLSearchParams(window.location.search);
    const lighting = lightingFromUrl(q, DEFAULT_LIGHTING);
    this.lighting = lighting.settings;
    for (const warning of lighting.warnings) console.warn(warning);
    const queryLevel = q.get('level');
    this.levelId = this.initData.levelId ?? (isLevelId(queryLevel) ? queryLevel : 'prototype');
    this.sim = buildSim(this.levelId, q);
    this.lastSave = this.initData.save;
    if (this.initData.save) this.sim.restore(this.initData.save);
    if (this.initData.keepTime !== undefined) this.sim.timer.set(this.initData.keepTime);
    this.phase = 'playing';
    this.acc = 0;
    this.animationPhase = 0;
    this.previousPlayerX = this.sim.player.x;
    this.previousPlayerRow = this.sim.player.ty;
    this.pool = [];
    this.torchLights = [];
    this.canvasLighting = undefined;
    this.nextCanvasLighting = 0;
    this.webglLighting = this.renderer.type === Phaser.WEBGL;
    this.buildTextures();
    this.textures.get('palace:backdrop').setFilter(Phaser.Textures.FilterMode.LINEAR);
    const backdrop = this.add.image(ROOM_WIDTH / 2, ROOM_TOP + ROOM_HEIGHT / 2, 'palace:backdrop').setDepth(-4);
    const backdropScale = Math.max(ROOM_WIDTH / backdrop.width, ROOM_HEIGHT / backdrop.height);
    const cropHeight = ROOM_HEIGHT / backdropScale;
    const cropWidth = ROOM_WIDTH / backdropScale;
    backdrop.setScale(backdropScale).setCrop((backdrop.width - cropWidth) / 2, (backdrop.height - cropHeight) / 2, cropWidth, cropHeight);
    if (this.webglLighting) {
      this.lights.enable().setAmbientColor(0x85838b);
      backdrop.setLighting(true);
      this.torchLights = TORCH_X.map((x) => this.lights.addLight(x, TORCH_Y, this.lighting.radius, this.lighting.color, this.lighting.intensity, torchLightHeight(this.lighting.radius)));
    } else {
      const key = 'env:canvas-lighting';
      const texture = this.textures.exists(key) ? this.textures.get(key) : this.textures.createCanvas(key, ROOM_WIDTH, LIGHTING_HEIGHT);
      if (!(texture instanceof Phaser.Textures.CanvasTexture)) throw new Error('Unable to create canvas lighting texture');
      this.canvasLighting = texture;
      this.add.image(0, ROOM_TOP, key).setOrigin(0).setDepth(-0.75);
    }

    const bus = this.sim.bus;
    bus.on('level:completed', () => {
      if (this.phase !== 'playing') return;
      this.phase = 'won';
      clearSave(storage());
    });
    bus.on('player:died', () => {
      if (this.phase === 'playing') this.phase = 'dead';
    });
    bus.on('timer:expired', () => {
      if (this.phase === 'playing') this.phase = 'timeup';
    });
    // Reaching a checkpoint records the state to resume from, and autosaves it.
    bus.on('checkpoint:reached', ({ id }) => {
      this.lastSave = this.sim.snapshot(this.levelId, id);
      writeSave(storage(), this.lastSave);
    });

    this.keys = new KeyboardInput(this);
    this.shadows = this.add.graphics().setDepth(-0.5);
    this.gfx = this.add.graphics().setDepth(0);
    this.cameras.main.setZoom(GAMEPLAY_ZOOM).centerOn(ROOM_WIDTH / 2, 130);
    if (q.has('debug')) {
      // Text is rendered at full resolution and scaled back down, otherwise the zoom would blur it.
      this.debug = this.add.text(4, 124, '', { fontSize: `${6 * RENDER_SCALE}px`, color: '#9a9ab0' }).setScale(1 / RENDER_SCALE);
    }
    const kb = this.input.keyboard;
    kb?.addKey(Phaser.Input.Keyboard.KeyCodes.R).on('down', () => this.retry());
    for (const code of [Phaser.Input.Keyboard.KeyCodes.ESC, Phaser.Input.Keyboard.KeyCodes.P]) {
      kb?.addKey(code).on('down', () => this.togglePause());
    }
    if (!this.scene.isActive('UIScene')) this.scene.launch('UIScene');
  }

  togglePause(): void {
    if (this.phase === 'playing') this.phase = 'paused';
    else if (this.phase === 'paused') this.phase = 'playing';
  }

  resume(): void {
    if (this.phase === 'paused') this.phase = 'playing';
  }

  /** Restarts at the last checkpoint (or the level start); the clock keeps running, except after time-up. */
  retry(): void {
    this.scene.restart({
      levelId: this.levelId,
      save: this.lastSave,
      keepTime: this.phase === 'timeup' ? undefined : this.sim.timer.remaining,
    } satisfies GameSceneData);
  }

  /** Starts the level over from the beginning with a full clock. */
  newGame(): void {
    clearSave(storage());
    this.scene.restart({ levelId: this.levelId } satisfies GameSceneData);
  }

  quit(): void {
    this.scene.stop('UIScene');
    this.scene.start('MenuScene');
  }

  update(_time: number, delta: number): void {
    if (this.padEdges.next().pause) this.togglePause();
    if (this.phase === 'playing') {
      this.keys.sample();
      // Fixed timestep: render every frame, advance the simulation at TICK_RATE.
      this.acc = Math.min(this.acc + delta, TICK_MS * 5);
      while (this.acc >= TICK_MS && this.phase === 'playing') {
        this.acc -= TICK_MS;
        this.previousPlayerX = this.sim.player.x;
        this.previousPlayerRow = this.sim.player.ty;
        this.sim.step(this.keys.poll());
      }
      this.animationPhase = this.phase === 'playing' ? this.acc / TICK_MS : 0;
    }
    this.draw();
  }

  private drawTile(t: Tile, x: number, y: number, wx: number, wy: number): void {
    const g = this.gfx;
    const v = variantAt(wx, wy);
    const floorImg = (key = `floor${v}`, dx = 0): void => this.put(key, x + dx, y + SLAB_Y, -2);

    if (t.type === 'wall') return this.put(`wall${v}`, x, y, -2);
    if (t.type === 'pillar') return this.put('pillar', x, y, -2);
    switch (t.type) {
      case 'loose': {
        // Shake sideways by a pixel while crumbling.
        const dx = t.state === 1 ? (this.sim.tick % 2 === 0 ? -1 : 1) : 0;
        floorImg('loose', dx);
        break;
      }
      case 'spikes': {
        floorImg();
        const h = t.state === SpikePhase.Up ? 14 : t.state === SpikePhase.Hidden ? 0 : 7;
        g.fillStyle(0x2a2a34).fillRect(x + 2, y + SLAB_Y - 1, 28, 1);
        for (let i = 0; i < 4 && h > 0; i++) {
          const bx = x + 2 + i * 7;
          g.fillStyle(0x7a7a8c).fillTriangle(bx, y + SLAB_Y - 1, bx + 3.5, y + SLAB_Y - 1 - h, bx + 7, y + SLAB_Y - 1);
          g.fillStyle(0xdcdcec).fillTriangle(bx, y + SLAB_Y - 1, bx + 3.5, y + SLAB_Y - 1 - h, bx + 3.5, y + SLAB_Y - 1);
        }
        break;
      }
      case 'gate': {
        floorImg();
        // Gate state is openness (0 closed .. 1 open); the portcullis lifts as it opens.
        const h = Math.round((1 - t.state) * SLAB_Y);
        g.fillStyle(0x23232e).fillRect(x + 8, y, 16, 3); // the housing the gate retracts into
        if (h > 0) {
          const top = y + SLAB_Y - h;
          for (let i = 0; i < 4; i++) {
            g.fillStyle(0x2a3a44).fillRect(x + 9 + i * 4, top, 2, h);
            g.fillStyle(0x8aa8b8).fillRect(x + 9 + i * 4, top, 1, h);
          }
          g.fillStyle(0x3a5060).fillRect(x + 8, top, 16, 2).fillRect(x + 8, top + Math.floor(h / 2), 16, 2);
          g.fillStyle(0xb0c8d4).fillRect(x + 8, top, 16, 1);
        }
        break;
      }
      case 'plate':
        floorImg();
        this.put(t.state ? 'plateDown' : 'plateUp', x + 6, y + SLAB_Y - (t.state ? 2 : 4), -1);
        break;
      case 'chomper': {
        floorImg();
        // 0 open, 1 closing/opening, 2 closed
        const h = t.state === 2 ? 24 : t.state === 1 ? 12 : 4;
        for (const bx of [x + 4, x + 22]) {
          g.fillStyle(0x6a1c1c).fillRect(bx, y + SLAB_Y - h, 6, h);
          g.fillStyle(0xd05050).fillRect(bx, y + SLAB_Y - h, 4, h);
          g.fillStyle(0xf09090).fillRect(bx, y + SLAB_Y - h, 1, h);
          g.fillStyle(0xe8e8f0);
          for (let ty = y + SLAB_Y - h + 2; ty < y + SLAB_Y - 2; ty += 4) {
            g.fillTriangle(bx + (bx < x + 10 ? 6 : 0), ty, bx + (bx < x + 10 ? 9 : -3), ty + 2, bx + (bx < x + 10 ? 6 : 0), ty + 4);
          }
        }
        if (t.state === 2) g.fillStyle(0x4a1414).fillRect(x + 4, y + SLAB_Y - 24, 24, 4).fillStyle(0xd05050).fillRect(x + 4, y + SLAB_Y - 24, 24, 2);
        break;
      }
      case 'exit':
        floorImg();
        this.put(t.state ? 'exitOpen' : 'exitShut', x + 3, y - 2, -1);
        break;
      case 'floor':
        floorImg();
        break;
      default:
        break;
    }
  }

  /** A flickering torch flame with a faint warm glow; purely visual, so it uses the render clock. */
  private drawFlame(x: number, y: number, seed: number): void {
    const g = this.gfx;
    const f = torchFlicker(this.time.now, seed) * this.lighting.flicker;
    const glowScale = Math.min(1, this.lighting.radius / 30);
    for (let r = 6; r >= 1; r--) g.fillStyle(this.lighting.color, 0.013).fillCircle(x, y, (4 + r * 4.2 + f * 0.8) * glowScale);
    const h = 8 + f * 1.5;
    g.fillStyle(0xb83c17).fillEllipse(x, y, 6.8, 7).fillTriangle(x - 3, y, x + 3, y, x + f * 1.5, y - h);
    g.fillStyle(0xf07820).fillEllipse(x, y + 0.5, 4.8, 5.5).fillTriangle(x - 2, y, x + 2, y, x + f, y - h * 0.78);
    g.fillStyle(0xffc65a).fillEllipse(x, y + 1, 3, 4).fillTriangle(x - 1.5, y + 1, x + 1.5, y + 1, x + f * 0.5, y - h * 0.48);
    g.fillStyle(0xffedb0).fillEllipse(x, y + 1.5, 1.3, 2.5);
  }

  private updateTorchLighting(): void {
    const { color, intensity, flicker, radius } = this.lighting;
    for (let i = 0; i < this.torchLights.length; i++) {
      this.torchLights[i]!.setIntensity(Math.max(0, intensity * (1 + torchFlicker(this.time.now, TORCH_X[i]!) * flicker * 0.1 / 0.9)));
    }
    if (!this.canvasLighting || this.time.now < this.nextCanvasLighting) return;
    this.nextCanvasLighting = this.time.now + 1000 / 15;
    const ctx = this.canvasLighting.getContext();
    ctx.clearRect(0, 0, ROOM_WIDTH, LIGHTING_HEIGHT);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(17, 18, 30, 0.48)';
    ctx.fillRect(0, 0, ROOM_WIDTH, LIGHTING_HEIGHT);
    ctx.globalCompositeOperation = 'destination-out';
    const brightness = intensity / 0.9;
    for (const x of TORCH_X) {
      const y = TORCH_Y - ROOM_TOP;
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
      const opacity = Math.max(0, Math.min(1, (0.72 + torchFlicker(this.time.now, x) * flicker * 0.1) * brightness));
      gradient.addColorStop(0, `rgba(0, 0, 0, ${opacity})`);
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
    const red = (color >> 16) & 255;
    const green = (color >> 8) & 255;
    const blue = color & 255;
    for (const x of TORCH_X) {
      const y = TORCH_Y - ROOM_TOP;
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
      const opacity = Math.max(0, Math.min(1, (0.06 + torchFlicker(this.time.now, x) * flicker * 0.01) * brightness));
      gradient.addColorStop(0, `rgba(${red}, ${green}, ${blue}, ${opacity})`);
      gradient.addColorStop(1, `rgba(${red}, ${green}, ${blue}, 0)`);
      ctx.fillStyle = gradient;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    this.canvasLighting.refresh();
  }

  private drawFighterShadow(sprite: PrinceFrame, x: number, feet: number, facing: 1 | -1): void {
    const flip = (facing === -1) !== sprite.mirror;
    const baseX = x + sprite.dx * facing - ORIGIN_X;
    const baseY = feet - sprite.dy - ORIGIN_Y;
    const width = SPRITE_W * SPRITE_SCALE;
    const offset = shadowOffset(x);
    this.shadows.fillStyle(0x10121f, 0.32);
    for (const run of silhouetteRuns(sprite.runs)) {
      const rx = flip ? width - run.x - run.len : run.x;
      const y = baseY + run.y / SPRITE_SCALE;
      const projection = Math.max(0, Math.min(1, (feet - y) / 32));
      this.shadows.fillRect(baseX + rx / SPRITE_SCALE + offset * projection, y + 2, run.len / SPRITE_SCALE, 1 / SPRITE_SCALE);
    }
  }

  private drawFighter(sprite: PrinceFrame, x: number, feet: number, facing: 1 | -1, palette: Record<number, number>, extraDx = 0): void {
    const flip = (facing === -1) !== sprite.mirror;
    // Runs are in sprite pixels; positions snap to the same grid.
    const snap = (v: number): number => Math.round(v * SPRITE_SCALE) / SPRITE_SCALE;
    const baseX = x + (sprite.dx + extraDx) * facing - ORIGIN_X;
    const baseY = feet - sprite.dy - ORIGIN_Y;
    const width = SPRITE_W * SPRITE_SCALE;
    for (const run of sprite.runs) {
      this.gfx.fillStyle(palette[run.c]!);
      const rx = flip ? width - run.x - run.len : run.x;
      this.gfx.fillRect(snap(baseX) + rx / SPRITE_SCALE, snap(baseY) + run.y / SPRITE_SCALE, run.len / SPRITE_SCALE, 1 / SPRITE_SCALE);
    }
  }

  private draw(): void {
    const { grid, player } = this.sim;
    const renderX = interpolatePlayerX(
      this.previousPlayerX,
      this.previousPlayerRow,
      player.x,
      player.ty,
      this.phase === 'playing' || this.phase === 'paused' ? this.animationPhase : 1,
    );
    const ox = Math.floor(renderX / (SCREEN_TILES_W * TILE_SIZE)) * SCREEN_TILES_W;
    const oy = Math.floor(player.ty / SCREEN_TILES_H) * SCREEN_TILES_H;

    this.gfx.clear();
    this.shadows.clear();
    this.updateTorchLighting();
    this.poolUsed = 0;
    for (const x of TORCH_X) {
      const y = ROOM_TOP + 70;
      this.put('torch', x - 3, y, -1);
      this.drawFlame(x, y + 2, x);
    }
    for (let ty = 0; ty < SCREEN_TILES_H; ty++) {
      for (let tx = 0; tx < SCREEN_TILES_W; tx++) {
        const t = grid.get(ox + tx, oy + ty);
        this.drawTile(t, tx * TILE_SIZE, VIEW_Y + ty * TILE_SIZE, ox + tx, oy + ty);
      }
    }
    for (const o of this.sim.objects) {
      if (!(o instanceof Potion) || o.consumed) continue;
      if (o.tx < ox || o.tx >= ox + SCREEN_TILES_W || o.ty < oy || o.ty >= oy + SCREEN_TILES_H) continue;
      const x = (o.tx - ox) * TILE_SIZE + 16;
      const y = VIEW_Y + (o.ty - oy) * TILE_SIZE + SLAB_Y;
      const c = COLORS.potion[o.kind];
      this.gfx.fillStyle(0x1c1c28).fillRect(x - 4, y - 9, 8, 9).fillRect(x - 2, y - 12, 4, 4);
      this.gfx.fillStyle(0x9ab8c8).fillRect(x - 3, y - 8, 6, 7);
      this.gfx.fillStyle(c).fillRect(x - 3, y - 6, 6, 5);
      this.gfx.fillStyle(0xffffff, 0.7).fillRect(x - 2, y - 7, 1, 5);
      this.gfx.fillStyle(0x8a5a30).fillRect(x - 1, y - 13, 2, 2);
    }

    const mir = this.sim.mirror;
    if (mir && mir.tx >= ox && mir.tx < ox + SCREEN_TILES_W && mir.ty >= oy && mir.ty < oy + SCREEN_TILES_H) {
      const mx = (mir.tx - ox) * TILE_SIZE + TILE_SIZE / 2 - 13 * MIRROR_SCALE;
      const my = VIEW_Y + (mir.ty - oy) * TILE_SIZE + SLAB_Y - 36 * MIRROR_SCALE;
      const lit = this.sim.shadow !== undefined;
      if (lit) this.gfx.fillStyle(0x70d8ff, 0.1).fillCircle(mx + 13 * MIRROR_SCALE, my + 18 * MIRROR_SCALE, 40);
      this.put(lit ? 'mirrorActive' : 'mirror', mx, my, -1, MIRROR_SCALE);
    }
    // Hide pooled images that this frame did not need.
    for (let i = this.poolUsed; i < this.pool.length; i++) this.pool[i]!.setVisible(false);
    const px = renderX - ox * TILE_SIZE;
    const feet = VIEW_Y + (player.ty - oy) * TILE_SIZE + SLAB_Y;
    for (const g of this.sim.guards) {
      if (g.tx < ox || g.tx >= ox + SCREEN_TILES_W || g.ty < oy || g.ty >= oy + SCREEN_TILES_H) continue;
      const animation = guardAnimation(g);
      const sprite = princeFrame(animation.state, animation.frame, 4, animation.fallPhase, 'guard');
      const x = g.x - ox * TILE_SIZE;
      const guardFeet = VIEW_Y + (g.ty - oy) * TILE_SIZE + SLAB_Y;
      this.drawFighterShadow(sprite, x, guardFeet, g.facing);
      this.drawFighter(sprite, x, guardFeet, g.facing, GUARD_PALETTE);
    }
    const sh = this.sim.shadow;
    if (sh && sh.tx >= ox && sh.tx < ox + SCREEN_TILES_W) {
      const ss = princeFrame(sh.state, sh.frame, sh.landDuration, sh.fallPhase);
      this.drawFighter(ss, sh.x - ox * TILE_SIZE, VIEW_Y + (sh.ty - oy) * TILE_SIZE + SLAB_Y, sh.facing, SHADOW_PALETTE);
    }
    const sprite = princeFrame(player.state, player.frame, player.landDuration, player.fallPhase, 'prince', this.animationPhase);
    this.drawFighterShadow(sprite, px, feet, player.facing);
    this.drawFighter(sprite, px, feet, player.facing, PALETTE);
    const g0 = this.sim.guards[0];
    this.debug?.setText(
      `${player.state}  tile ${player.tx},${player.ty}  hp ${player.hp}/${player.maxHp}  tick ${this.sim.tick}  ${this.phase}` +
        (g0 ? `  guard ${g0.state}/${g0.fightAction} hp ${g0.hp}` : ''),
    );
  }
}
