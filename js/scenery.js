// Voo de Papel — cenário, desenho e projeção em perspectiva.
// Tudo é desenhado em Canvas 2D, sem imagens externas: o vale inteiro nasce de código.

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const mixRgb = (a, b, t) => [
  Math.round(lerp(a[0], b[0], t)),
  Math.round(lerp(a[1], b[1], t)),
  Math.round(lerp(a[2], b[2], t)),
];
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

const ROCK_OUTLINE = [
  [-0.86, 0.74], [-1.0, 0.42], [-0.76, 0.27], [-0.88, 0.08],
  [-0.56, -0.08], [-0.62, -0.3], [-0.32, -0.44], [-0.27, -0.69],
  [-0.04, -0.98], [0.13, -0.62], [0.38, -0.53], [0.31, -0.32],
  [0.6, -0.17], [0.55, 0.12], [0.92, 0.31], [0.86, 0.74],
  [0.42, 0.86], [-0.45, 0.86],
];

const NEAR_PALETTE = {
  top: hexRgb('#806b87'),
  mid: hexRgb('#3f3f62'),
  bottom: hexRgb('#131a30'),
};
const FAR_PALETTE = {
  top: hexRgb('#c7969e'),
  mid: hexRgb('#bf919c'),
  bottom: hexRgb('#a98599'),
};

export class Scenery {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.unit = 0;
    this.cx = 0;
    this.hy = 0;
    this.baseY = 0;
    this.focal = 5.6;
    this.sun = { x: 0, y: 0, r: 24 };
    this._rockCache = new Map();
    this._clouds = [];
    this._stars = [];
    this._birds = [];
    this._ridgeLayers = [];
    this._fg = null;
    this._fogBlobs = [];
    this._buildCrumple();
  }

  resize(w, h, dpr) {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(this.w * dpr));
    this.canvas.height = Math.max(1, Math.round(this.h * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.unit = Math.min(this.w * 0.3, 150);
    this.cx = this.w / 2;
    this.hy = this.h * 0.36;
    this.baseY = this.h * 0.635;
    this.sun = {
      x: this.w * 0.7,
      y: this.hy - this.h * 0.044,
      r: Math.max(19, Math.min(this.w * 0.068, 32)),
    };
    this._rockCache.clear();
    this._build();
  }

  /* ── Construção do mundo ───────────────────────────────────────── */

  _build() {
    this._buildStars();
    this._buildClouds();
    this._buildBirds();
    this._buildRidges();
    this._buildForeground();
    this._fogBlobs = [
      { x: this.w * 0.26, y: this.hy + this.h * 0.035, rx: this.w * 0.42, ry: this.h * 0.032, alpha: 0.16, drift: 1.4 },
      { x: this.w * 0.72, y: this.hy + this.h * 0.07, rx: this.w * 0.5, ry: this.h * 0.038, alpha: 0.13, drift: -1.0 },
      { x: this.w * 0.48, y: this.hy + this.h * 0.125, rx: this.w * 0.62, ry: this.h * 0.045, alpha: 0.09, drift: 0.7 },
    ];
  }

  _buildStars() {
    const rnd = mulberry32(20261216);
    this._stars = [];
    for (let i = 0; i < 34; i++) {
      this._stars.push({
        x: rnd() * this.w,
        y: this.h * 0.008 + rnd() * this.hy * 0.69,
        r: 0.45 + rnd() * 0.95,
        alpha: 0.14 + rnd() * 0.44,
        speed: 0.55 + rnd() * 1.25,
        phase: rnd() * TAU,
      });
    }
  }

  _buildClouds() {
    const rnd = mulberry32(5150);
    this._clouds = [];
    for (let i = 0; i < 9; i++) {
      const rx = this.w * (0.18 + rnd() * 0.22);
      const ry = rx * (0.075 + rnd() * 0.045);
      const high = i < 4;
      const warm = rnd() < (high ? 0.45 : 0.8);
      this._clouds.push({
        x: rnd() * (this.w + rx * 2) - rx,
        y: high ? this.hy * (0.16 + rnd() * 0.35) : this.hy * (0.5 + rnd() * 0.32),
        rx,
        ry,
        alpha: (high ? 0.05 : 0.085) + rnd() * 0.060,
        color: warm ? [255, 206, 170] : [205, 199, 224],
        drift: (0.55 + rnd() * 1.9) * (rnd() < 0.22 ? -1 : 1),
      });
    }
  }

  _buildBirds() {
    const rnd = mulberry32(404);
    this._birds = [];
    for (let i = 0; i < 5; i++) {
      this._birds.push({
        x: this.w * (0.14 + rnd() * 0.68),
        y: this.hy * (0.22 + rnd() * 0.42),
        size: 2.0 + rnd() * 1.3,
        speed: 3 + rnd() * 4,
        phase: rnd() * TAU,
        alpha: 0.3 + rnd() * 0.26,
      });
    }
  }

  _buildRidges() {
    const defs = [
      // longe: pálido, quase da cor do céu
      { seed: 11, peaks: 7, baseOffset: 0.004, minH: 0.024, maxH: 0.095, top: [174, 132, 151], bottom: [219, 171, 158], fade: 0.085, rim: 'rgba(255,225,195,0.18)', factor: 0.012, lineW: 0.8 },
      // meio
      { seed: 29, peaks: 5, baseOffset: 0.013, minH: 0.05, maxH: 0.15, top: [110, 98, 133], bottom: [187, 141, 152], fade: 0.07, rim: 'rgba(255,210,176,0.26)', factor: 0.026, lineW: 0.95 },
      // perto: o vale escuro
      { seed: 47, peaks: 4, baseOffset: 0.023, minH: 0.014, maxH: 0.068, top: [49, 56, 86], bottom: [20, 28, 50], fade: null, rim: 'rgba(255,196,150,0.28)', factor: 0.05, lineW: 1.05 },
    ];
    this._ridgeLayers = [];

    for (const def of defs) {
      const rnd = mulberry32(def.seed);
      const margin = this.w * 0.22;
      const span = this.w + margin * 2;
      const baseY = this.hy + this.h * def.baseOffset;
      const top = [];
      let prevPeakX = -margin;
      for (let i = 0; i < def.peaks; i++) {
        const px = -margin + ((i + 0.5) / def.peaks) * span + (rnd() - 0.5) * (span / def.peaks) * 0.28;
        let hh = def.minH + (def.maxH - def.minH) * Math.pow(rnd(), 0.9);
        const dip = clamp(Math.abs(px - this.sun.x) / (this.w * 0.3), 0.4, 1);
        hh *= dip;
        if (i === 0) {
          top.push({ x: -margin, y: baseY - this.h * def.minH * 0.32 });
        } else {
          const valleyX = lerp(prevPeakX, px, 0.5 + (rnd() - 0.5) * 0.18);
          top.push({ x: valleyX, y: baseY - this.h * def.minH * (0.1 + rnd() * 0.26) });
        }
        top.push({ x: px, y: baseY - this.h * hh });
        prevPeakX = px;
      }
      top.push({ x: this.w + margin, y: baseY - this.h * def.minH * 0.28 });

      const fill = new Path2D();
      fill.moveTo(top[0].x, top[0].y);
      for (let i = 1; i < top.length; i++) fill.lineTo(top[i].x, top[i].y);
      fill.lineTo(this.w + margin, this.h + 40);
      fill.lineTo(-margin, this.h + 40);
      fill.closePath();

      const stroke = new Path2D();
      stroke.moveTo(top[0].x, top[0].y);
      for (let i = 1; i < top.length; i++) stroke.lineTo(top[i].x, top[i].y);

      this._ridgeLayers.push({ ...def, ridge: top, fill, stroke, baseY, margin });
    }
  }

  _buildForeground() {
    const w = this.w;
    const h = this.h;
    const m = w * 0.2;
    const leftTop = [
      [-m, h * 0.726], [w * 0.015, h * 0.737], [w * 0.06, h * 0.756],
      [w * 0.105, h * 0.787], [w * 0.145, h * 0.828], [w * 0.175, h * 0.878],
      [w * 0.205, h * 0.932], [w * 0.25, h * 0.979], [w * 0.31, h * 1.03],
    ];
    const rightTop = [
      [w + m, h * 0.718], [w * 0.985, h * 0.729], [w * 0.94, h * 0.751],
      [w * 0.895, h * 0.783], [w * 0.858, h * 0.828], [w * 0.825, h * 0.88],
      [w * 0.793, h * 0.932], [w * 0.75, h * 0.979], [w * 0.69, h * 1.03],
    ];

    const makeSlope = (pts) => {
      const path = new Path2D();
      path.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) path.lineTo(pts[i][0], pts[i][1]);
      path.lineTo(pts[pts.length - 1][0], h + 50);
      path.lineTo(pts[0][0], h + 50);
      path.closePath();
      const edge = new Path2D();
      edge.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) edge.lineTo(pts[i][0], pts[i][1]);
      return { path, edge };
    };
    const left = makeSlope(leftTop);
    const right = makeSlope(rightTop);

    const yOn = (pts, x) => {
      for (let i = 1; i < pts.length; i++) {
        if (x <= pts[i][0]) {
          const t = clamp((x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0] || 1), 0, 1);
          return lerp(pts[i - 1][1], pts[i][1], t);
        }
      }
      return pts[pts.length - 1][1];
    };

    const rnd = mulberry32(771);
    const pines = [];
    const leftXs = [0.035, 0.065, 0.095, 0.125, 0.155, 0.19, 0.23, 0.27];
    const rightXs = [0.965, 0.935, 0.905, 0.875, 0.845, 0.81, 0.775, 0.74];
    for (const x of leftXs) {
      if (rnd() < 0.14) continue;
      const px = x * w;
      pines.push({ x: px, y: yOn(leftTop, px) + 2, h: h * (0.026 + rnd() * 0.026), side: -1 });
    }
    for (const x of rightXs) {
      if (rnd() < 0.14) continue;
      const px = x * w;
      pines.push({ x: px, y: yOn(rightTop, px) + 2, h: h * (0.026 + rnd() * 0.026), side: 1 });
    }
    pines.sort((a, b) => a.h - b.h);

    this._fg = { left, right, pines };
  }

  _buildCrumple() {
    const rnd = mulberry32(4242);
    const n = 13;
    const points = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + (rnd() - 0.5) * 0.22;
      const r = 0.72 + rnd() * 0.5;
      points.push({ x: Math.cos(a) * r, y: Math.sin(a) * r * 0.88, r });
    }
    const facets = [];
    for (let i = 0; i < n; i++) {
      const a = points[i];
      const b = points[(i + 1) % n];
      const center = { x: (rnd() - 0.5) * 0.28, y: (rnd() - 0.5) * 0.28 };
      const light = 0.56 + rnd() * 0.4;
      facets.push({ pts: [center, a, b], light });
    }
    this._crumple = { points, facets, center: { x: (rnd() - 0.5) * 0.16, y: (rnd() - 0.5) * 0.16 } };
  }

  /* ── Projeção ───────────────────────────────────────────────────── */

  project(xWorld, z) {
    const s = this.focal / (this.focal + z);
    return {
      x: this.cx + xWorld * this.unit * s,
      y: this.hy + (this.baseY - this.hy) * s,
      s,
    };
  }

  projectOffset(xWorld, yOff, z) {
    const s = this.focal / (this.focal + z);
    return {
      x: this.cx + xWorld * this.unit * s,
      y: this.hy + (this.baseY - this.hy) * s + yOff * this.unit * s,
      s,
    };
  }

  planeScreen(plane, now) {
    return {
      x: this.cx + plane.x * this.unit,
      y: this.baseY + (plane.yShift || 0) + Math.sin(now * 1.18 + 0.4) * this.unit * 0.021,
    };
  }

  wingTip(plane, now, side) {
    const p = this.planeScreen(plane, now);
    const k = this.unit * 0.3;
    const lx = side * 1.0;
    const ly = 0.45;
    const a = plane.roll;
    return { x: p.x + (lx * Math.cos(a) - ly * Math.sin(a)) * k, y: p.y + (lx * Math.sin(a) + ly * Math.cos(a)) * k };
  }

  /* ── Desenho principal ──────────────────────────────────────────── */

  draw(now, scene) {
    const planeX = scene.plane ? scene.plane.x : 0;
    this._drawSkyAndLand(now, planeX);
    this._drawObstacles(scene.obstacles);
    this._drawParticles(scene.particles);
    this._drawForeground(planeX);
    this._drawTrail(scene.trailL, scene.trailR);
    // Durante o voo (e na pausa/contagem) o avião aparece. Depois que a folha
    // do amasso se abre, o voo já é passado: a tela fala por si.
    if (scene.plane && scene.state !== "crashed") this._drawPlane(now, scene.plane);
  }

  _drawSkyAndLand(now, planeX) {
    const { ctx, w, h, hy } = this;

    // Céu de primeira luz
    const sky = ctx.createLinearGradient(0, 0, 0, hy + h * 0.03);
    sky.addColorStop(0, '#0e1a34');
    sky.addColorStop(0.28, '#293e61');
    sky.addColorStop(0.52, '#666e93');
    sky.addColorStop(0.72, '#b48896');
    sky.addColorStop(0.88, '#e8a993');
    sky.addColorStop(1, '#f8d1a4');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, hy + h * 0.05);

    // Estrelas que ainda não apagaram
    for (const s of this._stars) {
      const fade = 1 - s.y / (hy * 0.9);
      const a = s.alpha * clamp(fade, 0, 1) * (0.72 + 0.28 * Math.sin(now * s.speed + s.phase));
      if (a <= 0.015) continue;
      ctx.fillStyle = `rgba(255,244,224,${a})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
    }

    // Sol baixo, com um halo largo e quente
    const sun = this.sun;
    const glow = ctx.createRadialGradient(sun.x, sun.y, sun.r * 0.3, sun.x, sun.y, Math.max(w, h) * 0.6);
    glow.addColorStop(0, 'rgba(255,231,190,0.68)');
    glow.addColorStop(0.17, 'rgba(255,209,160,0.36)');
    glow.addColorStop(0.45, 'rgba(255,183,141,0.12)');
    glow.addColorStop(1, 'rgba(255,170,140,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h * 0.92);

    ctx.save();
    ctx.shadowColor = 'rgba(255,207,154,0.75)';
    ctx.shadowBlur = sun.r * 1.35;
    const core = ctx.createRadialGradient(sun.x - sun.r * 0.22, sun.y - sun.r * 0.25, sun.r * 0.08, sun.x, sun.y, sun.r * 1.12);
    core.addColorStop(0, '#fff8e8');
    core.addColorStop(0.5, '#ffe5ba');
    core.addColorStop(1, '#ffc58e');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, sun.r, 0, TAU);
    ctx.fill();
    ctx.restore();

    // Nuvens altas e finas
    for (const c of this._clouds) {
      const span = w + c.rx * 2;
      let x = (c.x + now * c.drift) % span;
      if (x < 0) x += span;
      x -= c.rx;
      ctx.save();
      ctx.translate(x, c.y);
      ctx.scale(c.rx, c.ry);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, css(c.color, c.alpha));
      g.addColorStop(0.5, css(c.color, c.alpha * 0.56));
      g.addColorStop(1, css(c.color, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // Pássaros pequenos, longe
    ctx.save();
    ctx.strokeStyle = 'rgba(31,34,58,0.62)';
    ctx.lineCap = 'round';
    for (const b of this._birds) {
      const x = ((b.x + now * b.speed) % (w * 0.92)) + w * 0.04;
      const flap = Math.sin(now * 2.2 + b.phase) * 0.3;
      ctx.globalAlpha = b.alpha;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(x - b.size, b.y - b.size * (0.1 + flap));
      ctx.quadraticCurveTo(x - b.size * 0.42, b.y - b.size * (0.45 + flap), x, b.y);
      ctx.quadraticCurveTo(x + b.size * 0.4, b.y - b.size * (0.42 + flap), x + b.size, b.y - b.size * (0.17 + flap));
      ctx.stroke();
    }
    ctx.restore();

    // Serras em camadas
    for (const layer of this._ridgeLayers) {
      const off = -planeX * this.unit * layer.factor;
      ctx.save();
      ctx.translate(off, 0);
      const topY = layer.baseY - this.h * layer.maxH;
      const g = ctx.createLinearGradient(0, topY, 0, layer.baseY + this.h * (layer.fade || 0.45));
      g.addColorStop(0, css(layer.top));
      g.addColorStop(1, css(layer.bottom));
      if (layer.fade === null) {
        g.addColorStop(0.42, css(layer.top));
        g.addColorStop(1, css(layer.bottom));
      }
      ctx.fillStyle = g;
      ctx.fill(layer.fill);
      ctx.strokeStyle = layer.rim;
      ctx.lineWidth = layer.lineW;
      ctx.lineJoin = 'round';
      ctx.stroke(layer.stroke);
      ctx.restore();
    }

    // Névoa luminosa do vale
    const mTop = hy - h * 0.035;
    const mBottom = hy + h * 0.22;
    const mist = ctx.createLinearGradient(0, mTop, 0, mBottom);
    mist.addColorStop(0, 'rgba(255,221,190,0)');
    mist.addColorStop(0.25, 'rgba(255,214,180,0.22)');
    mist.addColorStop(0.52, 'rgba(255,204,170,0.32)');
    mist.addColorStop(0.8, 'rgba(235,175,155,0.14)');
    mist.addColorStop(1, 'rgba(220,165,160,0)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, mTop, w, mBottom - mTop);

    for (const f of this._fogBlobs) {
      const x = f.x + now * f.drift;
      ctx.save();
      ctx.translate(x, f.y);
      ctx.scale(f.rx, f.ry);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(255,224,194,${f.alpha})`);
      g.addColorStop(0.55, `rgba(255,216,185,${f.alpha * 0.5})`);
      g.addColorStop(1, 'rgba(255,210,180,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  /* ── Rochas ─────────────────────────────────────────────────────── */

  _rockShape(ob) {
    const key = `${ob.seed}|${ob.half}|${ob.kind}|${this.unit.toFixed(2)}`;
    const hit = this._rockCache.get(key);
    if (hit) return hit;

    const rnd = mulberry32(ob.seed * 7919 + 13);
    const halfW = ob.half * this.unit;
    const H = this.unit * (ob.kind === 'monolith' ? 1.34 : 0.99 + rnd() * 0.12);
    const lean = (rnd() * 2 - 1) * 0.2;

    const pts = ROCK_OUTLINE.map(([nx, ny], i) => ({
      x: nx * halfW * 1.12 + (rnd() - 0.5) * halfW * 0.07 + lean * halfW * Math.max(0, -ny) * 0.7,
      y: ny * H + (rnd() - 0.5) * H * (i < 10 ? 0.038 : 0.018),
    }));
    const peak = pts[8];
    const fill = new Path2D();
    fill.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) fill.lineTo(pts[i].x, pts[i].y);
    fill.closePath();

    const leftEdge = new Path2D();
    leftEdge.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i <= 8; i++) leftEdge.lineTo(pts[i].x, pts[i].y);
    const rightEdge = new Path2D();
    rightEdge.moveTo(pts[17].x, pts[17].y);
    for (let i = 16; i >= 8; i--) rightEdge.lineTo(pts[i].x, pts[i].y);

    // Facetas de sombra e de luz (a luz maior vem do sol, à direita)
    const litRight = ob.x < 0.05;
    const litEdge = litRight ? rightEdge : leftEdge;
    const darkEdge = litRight ? leftEdge : rightEdge;

    const lightFacet = new Path2D();
    lightFacet.moveTo(peak.x, peak.y);
    lightFacet.lineTo(pts[litRight ? 10 : 6].x, pts[litRight ? 10 : 6].y);
    lightFacet.lineTo((litRight ? 0.34 : -0.34) * halfW, 0.18 * H);
    lightFacet.lineTo((litRight ? 0.56 : -0.56) * halfW, 0.86 * H);
    lightFacet.lineTo((litRight ? 0.05 : -0.05) * halfW, 0.86 * H);
    lightFacet.lineTo((litRight ? 0.08 : -0.08) * halfW, -0.08 * H);
    lightFacet.closePath();

    const darkFacet = new Path2D();
    darkFacet.moveTo(peak.x, peak.y);
    darkFacet.lineTo(pts[litRight ? 6 : 10].x, pts[litRight ? 6 : 10].y);
    darkFacet.lineTo((litRight ? -0.3 : 0.3) * halfW, 0.24 * H);
    darkFacet.lineTo((litRight ? -0.54 : 0.54) * halfW, 0.86 * H);
    darkFacet.lineTo((litRight ? -0.06 : 0.06) * halfW, 0.86 * H);
    darkFacet.lineTo((litRight ? -0.1 : 0.1) * halfW, 0.0);
    darkFacet.closePath();

    const shape = { halfW, H, pts, fill, leftEdge, rightEdge, litEdge, darkEdge, lightFacet, darkFacet, peak };
    this._rockCache.set(key, shape);
    return shape;
  }

  _drawObstacles(obstacles) {
    const { ctx } = this;
    const sorted = obstacles.slice().sort((a, b) => b.z - a.z);
    for (const ob of sorted) {
      if (ob.z > 85 || ob.z < -3.2) continue;
      const s = this.focal / (this.focal + ob.z);
      if (!(s > 0)) continue;
      const px = this.cx + ob.x * this.unit * s;
      const py = this.hy + (this.baseY - this.hy) * s;
      const shape = this._rockShape(ob);
      const fog = clamp((ob.z - 7) / 31, 0, 1) * 0.82;

      ctx.save();
      ctx.translate(px, py);
      ctx.scale(s, s);

      const g = ctx.createLinearGradient(0, -shape.H, 0, shape.H * 0.86);
      g.addColorStop(0, css(mixRgb(NEAR_PALETTE.top, FAR_PALETTE.top, fog)));
      g.addColorStop(0.42, css(mixRgb(NEAR_PALETTE.mid, FAR_PALETTE.mid, fog)));
      g.addColorStop(1, css(mixRgb(NEAR_PALETTE.bottom, FAR_PALETTE.bottom, fog)));
      ctx.fillStyle = g;
      ctx.fill(shape.fill);

      ctx.save();
      ctx.clip(shape.fill);
      ctx.fillStyle = `rgba(255,203,156,${0.085 * (1 - fog)})`;
      ctx.fill(shape.lightFacet);
      ctx.fillStyle = `rgba(4,8,20,${0.3 * (1 - fog)})`;
      ctx.fill(shape.darkFacet);

      // Veio de pedra
      ctx.strokeStyle = `rgba(5,9,22,${0.2 * (1 - fog)})`;
      ctx.lineWidth = Math.max(0.8, 1.1 / s);
      ctx.beginPath();
      ctx.moveTo(shape.peak.x, shape.peak.y + shape.H * 0.09);
      ctx.lineTo(shape.halfW * 0.06, -shape.H * 0.18);
      ctx.lineTo(-shape.halfW * 0.16, shape.H * 0.13);
      ctx.lineTo(-shape.halfW * 0.05, shape.H * 0.46);
      ctx.stroke();

      // Borda iluminada pelo sol
      ctx.strokeStyle = `rgba(255,203,155,${0.5 * (1 - fog)})`;
      ctx.lineWidth = Math.max(0.9, 1.25 / s);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke(shape.litEdge);
      ctx.strokeStyle = `rgba(255,228,196,${0.16 * (1 - fog)})`;
      ctx.stroke(shape.darkEdge);
      ctx.restore();

      ctx.restore();
    }
  }

  /* ── Partículas de luz ──────────────────────────────────────────── */

  _drawParticles(particles) {
    if (!particles) return;
    const { ctx } = this;
    ctx.save();
    for (const p of particles) {
      if (p.z < 0.25) continue;
      const pr = this.projectOffset(p.x, p.yOff, p.z);
      const size = Math.max(0.45, p.size * this.unit * pr.s);
      const alpha = p.alpha * clamp(pr.s * 7, 0, 1) * (0.65 + 0.35 * Math.sin(p.phase + p.z * 0.3));
      if (alpha <= 0.01) continue;
      ctx.fillStyle = p.color.replace('ALPHA', alpha.toFixed(3));
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, size, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ── Primeiro plano ─────────────────────────────────────────────── */

  _drawForeground(planeX) {
    const { ctx, w, h } = this;
    if (!this._fg) return;
    const off = -planeX * this.unit * 0.075;
    ctx.save();
    ctx.translate(off, 0);

    const gL = ctx.createLinearGradient(0, this.h * 0.7, 0, h);
    gL.addColorStop(0, '#111a31');
    gL.addColorStop(0.55, '#0a1122');
    gL.addColorStop(1, '#060b17');
    ctx.fillStyle = gL;
    ctx.fill(this._fg.left.path);
    ctx.fill(this._fg.right.path);

    ctx.strokeStyle = 'rgba(255,196,150,0.3)';
    ctx.lineWidth = 1.1;
    ctx.lineJoin = 'round';
    ctx.stroke(this._fg.left.edge);
    ctx.stroke(this._fg.right.edge);

    for (const p of this._fg.pines) this._drawPine(p);
    ctx.restore();
  }

  _drawPine(p) {
    const { ctx } = this;
    const H = p.h;
    const x = p.x;
    const y = p.y;
    ctx.fillStyle = 'rgba(6,11,23,0.97)';
    // três camadas de folhas, como recortes de papel
    const tiers = [
      { half: 0.29, base: 0, apex: 0.56 },
      { half: 0.215, base: 0.27, apex: 0.79 },
      { half: 0.15, base: 0.53, apex: 1.0 },
    ];
    for (const t of tiers) {
      const yb = y - H * t.base;
      ctx.beginPath();
      ctx.moveTo(x - H * t.half, yb);
      ctx.lineTo(x + H * t.half, yb);
      ctx.lineTo(x + H * 0.015, yb - H * (t.apex - t.base));
      ctx.closePath();
      ctx.fill();
    }
    // brilho quente na lateral virada para o sol
    ctx.fillStyle = 'rgba(255,190,136,0.11)';
    for (const t of tiers) {
      const yb = y - H * t.base;
      ctx.beginPath();
      ctx.moveTo(x + H * 0.015, yb - H * (t.apex - t.base));
      ctx.lineTo(x + H * t.half, yb);
      ctx.lineTo(x + H * 0.025, yb);
      ctx.closePath();
      ctx.fill();
    }
  }

  /* ── Rastros e avião ────────────────────────────────────────────── */

  _drawTrail(trailL, trailR) {
    const { ctx } = this;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const trail of [trailL, trailR]) {
      if (!trail || trail.length < 2) continue;
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 1; i < trail.length; i++) {
          const t = i / (trail.length - 1);
          const a = (pass === 0 ? 0.09 : 0.4) * t * t;
          if (a < 0.006) continue;
          ctx.strokeStyle = `rgba(255,238,212,${a})`;
          ctx.lineWidth = (pass === 0 ? 5.0 : 1.4) * (0.35 + 0.65 * t);
          ctx.beginPath();
          ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
          ctx.lineTo(trail[i].x, trail[i].y);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  _drawPlane(now, plane) {
    if (plane.crash != null) {
      this._drawCrumpled(now, plane);
      return;
    }
    const { ctx } = this;
    const p = this.planeScreen(plane, now);
    const k = this.unit * 0.3;
    const tilt = plane.roll;

    // Uma sombra macia no ar, para o avião se descolar do fundo
    ctx.save();
    const halo = ctx.createRadialGradient(p.x + k * 0.15, p.y + k * 0.25, k * 0.2, p.x + k * 0.15, p.y + k * 0.25, k * 2.3);
    halo.addColorStop(0, 'rgba(3,7,18,0.34)');
    halo.addColorStop(0.55, 'rgba(3,7,18,0.16)');
    halo.addColorStop(1, 'rgba(3,7,18,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.ellipse(p.x + k * 0.15, p.y + k * 0.25, k * 2.3, k * 1.8, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(tilt);
    ctx.scale(k, k);
    ctx.lineJoin = 'round';

    // quilha, vista por baixo e por trás
    ctx.fillStyle = '#c7ab95';
    ctx.beginPath();
    ctx.moveTo(-0.075, 0.06);
    ctx.lineTo(0.0, 0.8);
    ctx.lineTo(0.075, 0.06);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(106,80,66,0.4)';
    ctx.lineWidth = 0.025;
    ctx.stroke();

    // asa esquerda
    const gl = ctx.createLinearGradient(-0.45, -0.9, -0.95, 0.42);
    gl.addColorStop(0, '#fffaf0');
    gl.addColorStop(0.55, '#f7e9d7');
    gl.addColorStop(1, '#ecd6c1');
    ctx.fillStyle = gl;
    ctx.beginPath();
    ctx.moveTo(0, -1.12);
    ctx.lineTo(-1.02, 0.46);
    ctx.lineTo(0, 0.12);
    ctx.closePath();
    ctx.fill();

    // asa direita, um pouco mais quente: é o lado do sol
    const gr = ctx.createLinearGradient(0.45, -0.9, 0.95, 0.42);
    gr.addColorStop(0, '#fff3dd');
    gr.addColorStop(0.5, '#f5dfc4');
    gr.addColorStop(1, '#e3bea2');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.moveTo(0, -1.12);
    ctx.lineTo(1.02, 0.46);
    ctx.lineTo(0, 0.12);
    ctx.closePath();
    ctx.fill();

    // vincos
    ctx.strokeStyle = 'rgba(128,93,74,0.42)';
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.moveTo(0, -1.12);
    ctx.lineTo(0, 0.12);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 0.023;
    ctx.beginPath();
    ctx.moveTo(0, -1.1);
    ctx.lineTo(-0.98, 0.43);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -1.1);
    ctx.lineTo(0.98, 0.43);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(111,82,68,0.28)';
    ctx.lineWidth = 0.026;
    ctx.beginPath();
    ctx.moveTo(-0.49, -0.35);
    ctx.lineTo(-0.04, 0.08);
    ctx.moveTo(0.49, -0.35);
    ctx.lineTo(0.04, 0.08);
    ctx.stroke();
    // aba dobrada na ponta da asa direita
    ctx.fillStyle = 'rgba(160,116,89,0.16)';
    ctx.beginPath();
    ctx.moveTo(0.74, 0.17);
    ctx.lineTo(1.02, 0.46);
    ctx.lineTo(0.52, 0.29);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawCrumpled(now, plane) {
    const { ctx } = this;
    const p = this.planeScreen(plane, now);
    const k = this.unit * 0.34;
    const t = plane.crash;
    const settle = clamp(t / 0.32, 0, 1);
    const scale = lerp(1.08, 0.76, settle) + Math.sin(t * 21) * 0.045 * (1 - settle * 0.55);
    const cr = this._crumple;

    ctx.save();
    const halo = ctx.createRadialGradient(p.x, p.y, k * 0.2, p.x, p.y, k * 2.2);
    halo.addColorStop(0, 'rgba(3,7,18,0.3)');
    halo.addColorStop(1, 'rgba(3,7,18,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(p.x, p.y, k * 2.2, 0, TAU);
    ctx.fill();

    ctx.translate(p.x, p.y + Math.sin(t * 13) * 4 * (1 - settle * 0.4));
    ctx.rotate(plane.roll + t * 4.6 * (1 - settle * 0.62));
    ctx.scale(k * scale, k * scale);
    ctx.lineJoin = 'round';

    for (let i = 0; i < cr.facets.length; i++) {
      const f = cr.facets[i];
      const shade = f.light;
      ctx.fillStyle = `rgb(${Math.round(190 + 58 * shade)},${Math.round(168 + 68 * shade)},${Math.round(143 + 76 * shade)})`;
      ctx.beginPath();
      ctx.moveTo(f.pts[0].x, f.pts[0].y);
      ctx.lineTo(f.pts[1].x, f.pts[1].y);
      ctx.lineTo(f.pts[2].x, f.pts[2].y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(84,63,55,0.3)';
      ctx.lineWidth = 0.028;
      ctx.stroke();
      // vincos internos
      ctx.strokeStyle = `rgba(82,62,56,${0.12 + 0.13 * (i % 3) / 2})`;
      ctx.lineWidth = 0.02;
      ctx.beginPath();
      ctx.moveTo(cr.center.x, cr.center.y);
      ctx.lineTo(f.pts[1].x, f.pts[1].y);
      ctx.lineTo(f.pts[2].x, f.pts[2].y);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export { clamp, lerp, TAU };
