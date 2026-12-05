import { LEVELS, type GameState } from './game-engine';

interface SceneOptions {
  game: GameState;
  time: number;
  worldTime: number;
  menu: boolean;
  reducedMotion: boolean;
  impact: number;
}

interface Mote {
  x: number;
  y: number;
  size: number;
  phase: number;
}

function seededRandom(seed: number): () => number {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

const random = seededRandom(4217);
const stars: Mote[] = Array.from({ length: 70 }, () => ({
  x: random(),
  y: random() * 0.55,
  size: 0.4 + random() * 1.4,
  phase: random() * Math.PI * 2,
}));
const fireflies: Mote[] = Array.from({ length: 18 }, () => ({
  x: random(),
  y: 0.35 + random() * 0.55,
  size: 1 + random() * 1.8,
  phase: random() * Math.PI * 2,
}));
const grass = Array.from({ length: 65 }, () => ({
  side: random() > 0.5 ? 1 : -1,
  x: random(),
  y: random(),
  size: 0.5 + random(),
}));

export class SceneRenderer {
  private width = 0;
  private height = 0;
  private dpr = 1;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  resize(): void {
    const bounds = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, bounds.width);
    this.height = Math.max(1, bounds.height);
    const pixelWidth = Math.round(this.width * this.dpr);
    const pixelHeight = Math.round(this.height * this.dpr);
    if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
      this.canvas.width = pixelWidth;
      this.canvas.height = pixelHeight;
    }
  }

  render(options: SceneOptions): void {
    const { game, time, menu, reducedMotion, impact } = options;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    if (this.width === 0) this.resize();

    const w = this.width;
    const h = this.height;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();

    if (!reducedMotion && impact > 0) {
      ctx.translate(Math.sin(time * 83) * impact * 7, Math.cos(time * 67) * impact * 4);
    }

    const wideMenu = menu && w >= 800;
    const focusX = wideMenu ? w * 0.74 : w * 0.5;
    const horizon = menu ? h * (wideMenu ? 0.52 : 0.37) : h * 0.43;
    const level = LEVELS[game.levelIndex];
    const phase = menu ? 'roam' : game.phase;
    const worldTime = reducedMotion && menu ? 0 : options.worldTime;

    this.drawSky(ctx, w, h, horizon, focusX, time, game.levelIndex, reducedMotion);
    this.drawHills(ctx, w, h, horizon, focusX, game.levelIndex);
    this.drawGround(ctx, w, h, horizon, focusX, worldTime, game.levelIndex);
    if (game.mode !== 'endless') {
      this.drawGate(ctx, focusX, horizon, Math.min(w, h), game.distance / level.distance, phase);
    }
    this.drawWatcher(ctx, focusX, horizon, Math.min(w, h) * (menu && !wideMenu ? 0.21 : 0.25), phase, time, reducedMotion);
    this.drawGrass(ctx, w, h, horizon, focusX);
    this.drawMotes(ctx, w, h, time, reducedMotion);

    if (menu) {
      const menuPlayerY = wideMenu ? h * 0.79 : h * 0.59;
      this.drawTraveler(ctx, focusX + Math.min(w * 0.09, 80), menuPlayerY, Math.min(w, h) * 0.09, worldTime, true, '#b8f5ce');
      this.drawTraveler(ctx, focusX - Math.min(w * 0.13, 105), menuPlayerY + 35, Math.min(w, h) * 0.065, worldTime + 1, true, '#7d9e91');
    } else {
      if (game.mode === 'journey') this.drawRivals(ctx, w, h, horizon, game, worldTime);
      const progress = game.mode === 'endless' ? 0.3 : game.distance / level.distance;
      const playerY = h * (0.75 - progress * 0.27);
      const playerSize = Math.min(w, h) * (0.088 + progress * 0.016);
      const moving = game.holding && (phase === 'roam' || phase === 'turning');
      this.drawTraveler(ctx, w * 0.5, playerY, playerSize, worldTime, moving && !reducedMotion, '#c4f8d7', true);
    }

    if (phase === 'watch') this.drawGaze(ctx, w, h, focusX, horizon, time, reducedMotion);
    if (impact > 0) {
      ctx.fillStyle = `rgba(255, 111, 96, ${impact * 0.16})`;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  private drawSky(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    horizon: number,
    focusX: number,
    time: number,
    levelIndex: number,
    reducedMotion: boolean,
  ): void {
    const palettes = [
      ['#071612', '#18372d', '#48634d'],
      ['#0a1219', '#1a3035', '#4c5d54'],
      ['#100f1d', '#29253d', '#62556b'],
    ];
    const palette = palettes[levelIndex];
    const gradient = ctx.createLinearGradient(0, 0, 0, horizon * 1.5);
    gradient.addColorStop(0, palette[0]);
    gradient.addColorStop(0.62, palette[1]);
    gradient.addColorStop(1, palette[2]);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);

    const moonX = focusX + Math.min(w, h) * 0.16;
    const moonY = horizon * 0.36;
    const moonRadius = Math.max(28, Math.min(w, h) * 0.063);
    const glow = ctx.createRadialGradient(moonX, moonY, 0, moonX, moonY, moonRadius * 3.4);
    glow.addColorStop(0, 'rgba(222, 246, 213, .17)');
    glow.addColorStop(1, 'rgba(222, 246, 213, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(moonX - moonRadius * 4, moonY - moonRadius * 4, moonRadius * 8, moonRadius * 8);
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonRadius, 0, Math.PI * 2);
    ctx.fillStyle = '#e1edce';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(moonX - moonRadius * 0.25, moonY - moonRadius * 0.16, moonRadius * 0.91, 0, Math.PI * 2);
    ctx.fillStyle = palette[0];
    ctx.globalAlpha = 0.16;
    ctx.fill();
    ctx.globalAlpha = 1;

    for (const star of stars) {
      const alpha = reducedMotion ? 0.42 : 0.28 + Math.sin(time * 0.8 + star.phase) * 0.18;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#e5f6dc';
      ctx.beginPath();
      ctx.arc(star.x * w, star.y * h, star.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawHills(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    horizon: number,
    focusX: number,
    levelIndex: number,
  ): void {
    ctx.fillStyle = levelIndex === 2 ? '#171c29' : '#10271f';
    ctx.beginPath();
    ctx.moveTo(0, horizon + 20);
    ctx.lineTo(0, horizon * 0.74);
    ctx.lineTo(w * 0.15, horizon * 0.58);
    ctx.lineTo(w * 0.28, horizon * 0.8);
    ctx.lineTo(w * 0.42, horizon * 0.55);
    ctx.lineTo(w * 0.57, horizon * 0.76);
    ctx.lineTo(w * 0.73, horizon * 0.52);
    ctx.lineTo(w, horizon * 0.78);
    ctx.lineTo(w, horizon + 20);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = levelIndex === 1 ? '#142725' : '#142d24';
    ctx.beginPath();
    ctx.moveTo(0, horizon + 30);
    for (let x = 0; x <= w + 40; x += 40) {
      const y = horizon - 16 - Math.sin(x * 0.021) * 16;
      ctx.lineTo(x, y);
      ctx.lineTo(x + 12, y - 32 - (x % 3) * 5);
      ctx.lineTo(x + 24, y);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    if (levelIndex > 0) {
      ctx.fillStyle = 'rgba(8, 20, 20, .65)';
      const ruinX = focusX - Math.min(w * 0.34, 270);
      ctx.fillRect(ruinX, horizon - 68, 22, 90);
      ctx.fillRect(ruinX + 55, horizon - 105, 27, 127);
      ctx.fillRect(ruinX - 8, horizon - 73, 42, 9);
      ctx.fillRect(ruinX + 47, horizon - 110, 43, 10);
    }
  }

  private drawGround(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    horizon: number,
    focusX: number,
    worldTime: number,
    levelIndex: number,
  ): void {
    const ground = ctx.createLinearGradient(0, horizon, 0, h);
    ground.addColorStop(0, levelIndex === 2 ? '#252a32' : '#1c392c');
    ground.addColorStop(1, levelIndex === 1 ? '#0b1b1a' : '#0b2018');
    ctx.fillStyle = ground;
    ctx.fillRect(0, horizon, w, h - horizon);

    const path = ctx.createLinearGradient(0, horizon, 0, h);
    path.addColorStop(0, '#5c6850');
    path.addColorStop(0.55, levelIndex === 2 ? '#4d4c4c' : '#46543d');
    path.addColorStop(1, '#2d382b');
    ctx.fillStyle = path;
    ctx.beginPath();
    ctx.moveTo(focusX - w * 0.025, horizon);
    ctx.lineTo(focusX + w * 0.025, horizon);
    ctx.lineTo(w * 0.88, h);
    ctx.lineTo(w * 0.12, h);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(213, 229, 188, .1)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 20; i += 1) {
      const z = ((i / 20 + worldTime * 0.1) % 1 + 1) % 1;
      const y = horizon + (h - horizon) * z * z;
      const halfWidth = w * (0.025 + z * 0.35);
      ctx.beginPath();
      ctx.moveTo(focusX - halfWidth, y);
      ctx.quadraticCurveTo(focusX, y + 5 * z, focusX + halfWidth, y);
      ctx.stroke();
    }

    const mist = ctx.createLinearGradient(0, horizon - 35, 0, horizon + 90);
    mist.addColorStop(0, 'rgba(182, 207, 175, 0)');
    mist.addColorStop(0.45, 'rgba(182, 207, 175, .09)');
    mist.addColorStop(1, 'rgba(182, 207, 175, 0)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, horizon - 35, w, 125);
  }

  private drawGate(
    ctx: CanvasRenderingContext2D,
    x: number,
    horizon: number,
    viewport: number,
    progress: number,
    phase: string,
  ): void {
    const height = viewport * 0.25;
    const width = height * 0.95;
    ctx.save();
    ctx.strokeStyle = phase === 'watch' ? 'rgba(255, 143, 125, .38)' : 'rgba(190, 235, 201, .36)';
    ctx.lineWidth = Math.max(2, viewport * 0.006);
    ctx.beginPath();
    ctx.moveTo(x - width / 2, horizon + height * 0.24);
    ctx.lineTo(x - width / 2, horizon - height * 0.58);
    ctx.quadraticCurveTo(x, horizon - height * 1.08, x + width / 2, horizon - height * 0.58);
    ctx.lineTo(x + width / 2, horizon + height * 0.24);
    ctx.stroke();
    if (progress > 0.75) {
      ctx.globalAlpha = (progress - 0.75) * 2.4;
      ctx.strokeStyle = '#c4f8d7';
      ctx.lineWidth += 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawWatcher(
    ctx: CanvasRenderingContext2D,
    x: number,
    baseY: number,
    size: number,
    phase: string,
    time: number,
    reducedMotion: boolean,
  ): void {
    const watching = phase === 'watch';
    const turning = phase === 'turning';
    const breathe = reducedMotion ? 0 : Math.sin(time * 1.5) * size * 0.012;
    ctx.save();
    ctx.translate(x, baseY + breathe);

    ctx.strokeStyle = '#17231e';
    ctx.lineWidth = size * 0.045;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-size * 0.22, -size * 0.47);
    ctx.lineTo(-size * 0.42, -size * 0.78);
    ctx.lineTo(-size * 0.52, -size * 0.67);
    ctx.moveTo(-size * 0.4, -size * 0.74);
    ctx.lineTo(-size * 0.35, -size * 0.94);
    ctx.moveTo(size * 0.22, -size * 0.47);
    ctx.lineTo(size * 0.42, -size * 0.78);
    ctx.lineTo(size * 0.52, -size * 0.67);
    ctx.moveTo(size * 0.4, -size * 0.74);
    ctx.lineTo(size * 0.35, -size * 0.94);
    ctx.stroke();

    ctx.fillStyle = '#111c18';
    ctx.beginPath();
    ctx.moveTo(-size * 0.3, -size * 0.26);
    ctx.quadraticCurveTo(-size * 0.48, size * 0.1, -size * 0.38, size * 0.35);
    ctx.lineTo(size * 0.38, size * 0.35);
    ctx.quadraticCurveTo(size * 0.48, size * 0.1, size * 0.3, -size * 0.26);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = watching ? '#3b2825' : '#26352b';
    ctx.beginPath();
    ctx.ellipse(0, -size * 0.29, size * 0.32, size * 0.29, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = watching ? '#b86154' : '#536a55';
    ctx.lineWidth = size * 0.018;
    ctx.stroke();

    const eyeColor = watching ? '#ff9a82' : turning ? '#f3cd7b' : '#a8c5a7';
    ctx.strokeStyle = eyeColor;
    ctx.fillStyle = eyeColor;
    ctx.lineWidth = size * 0.026;
    ctx.shadowColor = eyeColor;
    ctx.shadowBlur = watching ? size * 0.14 : size * 0.04;
    for (const direction of [-1, 1]) {
      const eyeX = direction * size * 0.125;
      const eyeY = -size * 0.3;
      ctx.beginPath();
      if (watching) {
        ctx.ellipse(eyeX, eyeY, size * 0.052, size * 0.075, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3b2825';
        ctx.beginPath();
        ctx.arc(eyeX, eyeY, size * 0.018, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = eyeColor;
      } else if (turning) {
        ctx.moveTo(eyeX - size * 0.05, eyeY);
        ctx.lineTo(eyeX + size * 0.05, eyeY);
        ctx.stroke();
      } else {
        ctx.arc(eyeX, eyeY - size * 0.01, size * 0.055, 0.15, Math.PI - 0.15);
        ctx.stroke();
      }
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#91a485';
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.22);
    ctx.lineTo(-size * 0.035, -size * 0.14);
    ctx.lineTo(size * 0.035, -size * 0.14);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawGrass(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    horizon: number,
    focusX: number,
  ): void {
    ctx.strokeStyle = 'rgba(100, 139, 99, .36)';
    ctx.lineWidth = 1.2;
    for (const blade of grass) {
      const z = blade.y;
      const y = horizon + (h - horizon) * z * z;
      const pathHalf = w * (0.03 + z * 0.38);
      const x = focusX + blade.side * (pathHalf + blade.x * w * 0.22);
      const length = (4 + z * 18) * blade.size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + blade.side * 3, y - length * 0.7, x + blade.side * 6, y - length);
      ctx.stroke();
    }
  }

  private drawMotes(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    time: number,
    reducedMotion: boolean,
  ): void {
    ctx.fillStyle = '#d5edac';
    for (const mote of fireflies) {
      const drift = reducedMotion ? 0 : Math.sin(time * 0.65 + mote.phase) * 9;
      const x = mote.x * w + drift;
      const y = mote.y * h + (reducedMotion ? 0 : Math.cos(time * 0.45 + mote.phase) * 6);
      ctx.globalAlpha = reducedMotion ? 0.36 : 0.2 + (Math.sin(time * 1.4 + mote.phase) + 1) * 0.22;
      ctx.beginPath();
      ctx.arc(x, y, mote.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawRivals(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    horizon: number,
    game: GameState,
    worldTime: number,
  ): void {
    const level = LEVELS[game.levelIndex];
    const playerProgress = game.mode === 'endless' ? 0.3 : game.distance / level.distance;
    const playerY = h * (0.75 - playerProgress * 0.27);
    const rivals = [
      { lane: -0.2, offset: 17, speed: 4.6, color: '#9bafa0' },
      { lane: 0.19, offset: 34, speed: 5.3, color: '#bbab91' },
      { lane: -0.1, offset: 48, speed: 4.1, color: '#788f91' },
      { lane: 0.27, offset: 8, speed: 4.9, color: '#9a8794' },
    ];
    for (const rival of rivals) {
      const distance = (worldTime * rival.speed + rival.offset) % (level.distance + 25);
      const relative = distance - game.distance;
      const y = playerY - relative * Math.min(4.5, h / 160);
      if (y < horizon + 25 || y > h * 0.91) continue;
      const perspective = Math.max(0.34, (y - horizon) / (h - horizon));
      const x = w * 0.5 + rival.lane * w * perspective;
      this.drawTraveler(ctx, x, y, Math.min(w, h) * 0.07 * perspective, worldTime + rival.offset, game.phase !== 'watch', rival.color);
    }
  }

  private drawTraveler(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    worldTime: number,
    moving: boolean,
    color: string,
    isPlayer = false,
  ): void {
    const step = moving ? Math.sin(worldTime * 12) : 0;
    const bob = moving ? Math.abs(Math.sin(worldTime * 12)) * size * 0.035 : 0;
    ctx.save();
    ctx.translate(x, y - bob);

    ctx.globalAlpha = 0.25;
    ctx.fillStyle = '#020a07';
    ctx.beginPath();
    ctx.ellipse(0, size * 0.39 + bob, size * 0.3, size * 0.085, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.strokeStyle = '#14221b';
    ctx.lineWidth = size * 0.075;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-size * 0.08, size * 0.19);
    ctx.lineTo(-size * 0.1 + step * size * 0.06, size * 0.4);
    ctx.moveTo(size * 0.08, size * 0.19);
    ctx.lineTo(size * 0.1 - step * size * 0.06, size * 0.4);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.23);
    ctx.quadraticCurveTo(-size * 0.28, -size * 0.04, -size * 0.25, size * 0.25);
    ctx.quadraticCurveTo(0, size * 0.34, size * 0.25, size * 0.25);
    ctx.quadraticCurveTo(size * 0.28, -size * 0.04, 0, -size * 0.23);
    ctx.fill();

    ctx.fillStyle = '#17271f';
    ctx.beginPath();
    ctx.arc(0, -size * 0.26, size * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d7bda1';
    ctx.beginPath();
    ctx.arc(0, -size * 0.24, size * 0.105, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2c342c';
    ctx.beginPath();
    ctx.arc(0, -size * 0.29, size * 0.108, Math.PI, Math.PI * 2);
    ctx.fill();

    if (isPlayer) {
      ctx.strokeStyle = '#ffab82';
      ctx.lineWidth = size * 0.045;
      ctx.beginPath();
      ctx.moveTo(size * 0.09, -size * 0.08);
      ctx.quadraticCurveTo(size * 0.31, -size * 0.02, size * 0.37 + step * size * 0.03, size * 0.08);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawGaze(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    x: number,
    horizon: number,
    time: number,
    reducedMotion: boolean,
  ): void {
    const beam = ctx.createLinearGradient(x, horizon, x, h);
    beam.addColorStop(0, 'rgba(255, 132, 111, .12)');
    beam.addColorStop(1, 'rgba(255, 132, 111, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(x - 15, horizon - 30);
    ctx.lineTo(x + 15, horizon - 30);
    ctx.lineTo(w * 0.86, h);
    ctx.lineTo(w * 0.14, h);
    ctx.closePath();
    ctx.fill();

    const vignette = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.72);
    vignette.addColorStop(0, 'rgba(67, 14, 13, 0)');
    vignette.addColorStop(1, `rgba(67, 14, 13, ${reducedMotion ? 0.26 : 0.25 + Math.sin(time * 3) * 0.04})`);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
  }
}
