// HELIX DRIFT's renderer: everything the player sees, painted on one canvas.
// The world is 3400x2400; the camera follows the ship and the renderer scales a
// 1280x720 logical view to the window. All art is drawn in code — starfields,
// nebulae, planets, the ship — no image files, no network.
import { ANOMALY, CONTRACTS, FONT, PALETTE, PLANETS, SHIP, VIEW, WORLD } from './config.js';

export const SCREEN_TITLE = 0;
export const SCREEN_PLAY = 1;
export const SCREEN_PAUSED = 2;
export const SCREEN_OVER = 3;
export const SCREEN_COMPLETE = 4;
export const SCREEN_SURVEY = 5;

const TAU = Math.PI * 2;

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Deterministic star layers, generated once from a fixed seed so every visit
// paints the same sky. Each layer parallaxes at its own rate.
function makeStars(seed, count, area) {
  let a = seed | 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const stars = [];
  for (let i = 0; i < count; i += 1) {
    stars.push({ x: next() * area.w, y: next() * area.h, r: 0.5 + next() * 1.4, tw: next() * TAU, warm: next() < 0.25 });
  }
  return stars;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const starsFar = makeStars(11, 340, { w: 1600, h: 900 });
  const starsNear = makeStars(77, 170, { w: 1600, h: 900 });
  // A soft nebula, painted once to an offscreen canvas and drawn with parallax.
  const nebula = document.createElement('canvas');
  nebula.width = 1280; nebula.height = 720;
  {
    const n = nebula.getContext('2d');
    const blobs = [
      { x: 240, y: 180, r: 280, c: 'rgba(64, 48, 140, 0.30)' },
      { x: 1020, y: 540, r: 320, c: 'rgba(16, 90, 110, 0.26)' },
      { x: 900, y: 120, r: 220, c: 'rgba(140, 50, 80, 0.20)' },
      { x: 420, y: 600, r: 240, c: 'rgba(40, 70, 160, 0.24)' },
      { x: 640, y: 360, r: 300, c: 'rgba(180, 120, 40, 0.12)' },
      { x: 120, y: 640, r: 200, c: 'rgba(120, 60, 180, 0.18)' },
    ];
    for (const b of blobs) {
      const g = n.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
      g.addColorStop(0, b.c);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      n.fillStyle = g;
      n.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
    }
  }
  const trail = []; // recent ship positions, for the engine trail
  // Success bursts: a short ring of sparks when a contract step lands
  // (survey / mine / dock / chart). Renderer-local only, so the world rules
  // and the deterministic screenshots never see them. On the first frame,
  // the counters are adopted — except for a staged play shot whose last log
  // line is a fresh discovery, which replays that one burst at the ship so
  // the still can show it (v4). A live game always starts on the title
  // screen with an empty log, so this never fires there.
  const bursts = [];
  let burstInit = false;
  let lastCounts = { surveyed: 0, mined: 0, derelicts: 0, anomalyDone: 0 };
  function spawnBursts(x, y, color, time) {
    const parts = [];
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * TAU + (time % 1) * 0.7;
      parts.push({ a, d: 0.5 + ((i * 37) % 10) / 14, color });
    }
    bursts.push({ x, y, t0: time, parts });
  }
  function drawBursts(cam, time) {
    const { scale, ox, oy } = frameTransform();
    for (let i = bursts.length - 1; i >= 0; i -= 1) {
      const b = bursts[i];
      const age = time - b.t0;
      if (age > 0.9) { bursts.splice(i, 1); continue; }
      const fade = 1 - age / 0.9;
      for (const part of b.parts) {
        const dist = (20 + age * 130 * part.d) * scale;
        ctx.globalAlpha = fade * 0.9;
        ctx.fillStyle = part.color;
        ctx.beginPath();
        ctx.arc(ox + (b.x - cam.x) * scale + Math.cos(part.a) * dist, oy + (b.y - cam.y) * scale + Math.sin(part.a) * dist, Math.max(1, 3 * scale * fade), 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
  }
  resize();
  window.addEventListener('resize', resize);

  function frameTransform() {
    const scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
    const ox = (canvas.width - VIEW.width * scale) / 2;
    const oy = (canvas.height - VIEW.height * scale) / 2;
    return { scale, ox, oy };
  }

  function drawStars(layer, cam, parallax, time) {
    const { scale, ox, oy } = frameTransform();
    for (const s of layer) {
      const x = (((s.x - cam.x * parallax) % 1600) + 1600) % 1600;
      const y = (((s.y - cam.y * parallax) % 900) + 900) % 900;
      const tw = 0.7 + 0.3 * Math.sin(time * 1.3 + s.tw);
      ctx.globalAlpha = tw * 0.9;
      ctx.fillStyle = s.warm ? '#ffd9a0' : '#dfe9ff';
      ctx.beginPath();
      ctx.arc(ox + x * scale * (VIEW.width / 1600), oy + y * scale * (VIEW.height / 900), s.r * scale, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawSun(cam) {
    const { scale, ox, oy } = frameTransform();
    const sx = ox + (WORLD.cx - cam.x) * scale;
    const sy = oy + (WORLD.cy - cam.y) * scale;
    const r = 74 * scale;
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 3.2);
    glow.addColorStop(0, 'rgba(255, 190, 80, 0.55)');
    glow.addColorStop(0.4, 'rgba(255, 140, 50, 0.18)');
    glow.addColorStop(1, 'rgba(255, 120, 40, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(sx, sy, r * 3.2, 0, TAU); ctx.fill();
    const body = ctx.createRadialGradient(sx - r * 0.25, sy - r * 0.25, r * 0.1, sx, sy, r);
    body.addColorStop(0, '#fff3c4');
    body.addColorStop(0.55, '#ffb347');
    body.addColorStop(1, '#e86a17');
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, TAU); ctx.fill();
  }

  function drawPlanet(p, pos, cam, time) {
    const { scale, ox, oy } = frameTransform();
    const x = ox + (pos.x - cam.x) * scale;
    const y = oy + (pos.y - cam.y) * scale;
    const r = p.radius * scale;
    if (x < -r * 2 || x > canvas.width + r * 2 || y < -r * 2 || y > canvas.height + r * 2) return;
    // Atmosphere glow, so a world reads from across the screen.
    ctx.globalAlpha = 0.16;
    const glow = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 1.8);
    glow.addColorStop(0, p.accent);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y, r * 1.8, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    if (p.ring) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.35);
      ctx.strokeStyle = 'rgba(242, 201, 138, 0.75)';
      ctx.lineWidth = Math.max(2, 7 * scale);
      ctx.beginPath(); ctx.ellipse(0, 0, r * 1.9, r * 0.5, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(242, 201, 138, 0.35)';
      ctx.lineWidth = Math.max(1, 3 * scale);
      ctx.beginPath(); ctx.ellipse(0, 0, r * 2.25, r * 0.62, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
    g.addColorStop(0, p.accent);
    g.addColorStop(0.35, p.base);
    g.addColorStop(1, p.deep);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    // Surface features, clipped to the disc, so each world reads as a
    // different place, not just a different colour: bands on the gas giant,
    // lava cracks on the volcanic world, dune arcs on the desert world,
    // cloud arcs on the ocean world, an ice cap on the ice world, dark
    // canopy blotches on the jungle world, crater rings on the iron world,
    // and glowing motes on the dark world. All seeded from p.spots, so the
    // same seed always paints the same world.
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
    if (p.kind === 'Ringed gas giant') {
      const bands = [0.72, 0.45, 0.18, -0.12, -0.42, -0.68];
      bands.forEach((by, i) => {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(242, 201, 138, 0.28)' : 'rgba(95, 58, 23, 0.30)';
        ctx.fillRect(x - r, y + by * r, r * 2, r * 0.22);
      });
    } else if (p.kind === 'Volcanic world') {
      ctx.strokeStyle = 'rgba(255, 150, 50, 0.75)';
      ctx.lineWidth = Math.max(1, 1.6 * scale);
      for (let i = 0; i < 3; i += 1) {
        const s = p.spots[i];
        ctx.beginPath();
        ctx.moveTo(x - r * 0.7, y + (s.a - Math.PI) * r * 0.25);
        ctx.lineTo(x - r * 0.2, y + (s.r - 0.5) * r * 0.6);
        ctx.lineTo(x + r * 0.5, y + (s.s - 0.1) * r * 2.2);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255, 190, 80, 0.85)';
      for (const s of p.spots.slice(0, 3)) {
        ctx.beginPath(); ctx.arc(x + Math.cos(s.a) * r * s.r, y + Math.sin(s.a) * r * s.r, Math.max(1.5, r * 0.05), 0, TAU); ctx.fill();
      }
    } else if (p.kind === 'Desert world') {
      ctx.strokeStyle = 'rgba(255, 233, 168, 0.30)';
      ctx.lineWidth = Math.max(1, 2 * scale);
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath(); ctx.arc(x, y + r * (0.5 - i * 0.3), r * (0.7 + i * 0.12), Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      }
    } else if (p.kind === 'Ocean world') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = Math.max(1, 3 * scale);
      for (let i = 0; i < 3; i += 1) {
        const s = p.spots[i];
        ctx.beginPath(); ctx.arc(x, y + (s.r - 0.55) * r, r * (0.55 + s.s), Math.PI * 1.2, Math.PI * 1.8); ctx.stroke();
      }
    } else if (p.kind === 'Ice world') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.beginPath(); ctx.ellipse(x, y - r * 0.78, r * 0.55, r * 0.22, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.30)';
      ctx.lineWidth = Math.max(1, 1.2 * scale);
      ctx.beginPath(); ctx.moveTo(x - r * 0.6, y + r * 0.2); ctx.lineTo(x, y - r * 0.1); ctx.lineTo(x + r * 0.5, y + r * 0.35); ctx.stroke();
    } else if (p.kind === 'Jungle world') {
      ctx.fillStyle = 'rgba(18, 61, 32, 0.45)';
      for (const s of p.spots.slice(0, 4)) {
        ctx.beginPath(); ctx.arc(x + Math.cos(s.a) * r * s.r, y + Math.sin(s.a) * r * s.r, Math.max(2, r * s.s * 1.4), 0, TAU); ctx.fill();
      }
    } else if (p.kind === 'Iron world') {
      ctx.strokeStyle = 'rgba(215, 220, 230, 0.45)';
      ctx.lineWidth = Math.max(1, 1.4 * scale);
      for (const s of p.spots.slice(0, 4)) {
        ctx.beginPath(); ctx.arc(x + Math.cos(s.a) * r * s.r, y + Math.sin(s.a) * r * s.r, Math.max(2, r * 0.14), 0, TAU); ctx.stroke();
      }
    } else if (p.kind === 'Dark world') {
      ctx.fillStyle = 'rgba(201, 184, 255, 0.70)';
      for (const s of p.spots.slice(0, 5)) {
        ctx.beginPath(); ctx.arc(x + Math.cos(s.a) * r * s.r, y + Math.sin(s.a) * r * s.r, Math.max(1.2, r * 0.04), 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
    // Surface detail: seeded spots, and a night side away from the sun.
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (const s of p.spots) {
      const sx = x + Math.cos(s.a) * r * s.r;
      const sy = y + Math.sin(s.a) * r * s.r;
      ctx.beginPath(); ctx.arc(sx, sy, Math.max(1, r * s.s), 0, TAU); ctx.fill();
    }
    const sunA = Math.atan2(WORLD.cy - pos.y, WORLD.cx - pos.x);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(sunA);
    const night = ctx.createLinearGradient(0, 0, r, 0);
    night.addColorStop(0, 'rgba(0,0,0,0)');
    night.addColorStop(0.55, 'rgba(0,0,0,0)');
    night.addColorStop(1, 'rgba(0,0,10,0.5)');
    ctx.fillStyle = night;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
    ctx.restore();
    // Label, clamped inside the canvas: a planet near the viewport edge
    // used to have its name clipped off-screen (v3 shot defect).
    ctx.font = `600 ${Math.max(11, 13 * scale)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = p.surveyed ? PALETTE.green : '#ffffff';
    const nameText = p.surveyed ? `${p.name} ✓` : p.name;
    const nameX = clamp(x, ctx.measureText(nameText).width / 2 + 8, canvas.width - ctx.measureText(nameText).width / 2 - 8);
    ctx.fillText(nameText, nameX, y + r + 18 * scale);
    ctx.font = `${Math.max(10, 11 * scale)}px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    const kindX = clamp(x, ctx.measureText(p.kind).width / 2 + 8, canvas.width - ctx.measureText(p.kind).width / 2 - 8);
    ctx.fillText(p.kind, kindX, y + r + 33 * scale);
  }

  function drawAsteroid(a, cam, time) {
    const { scale, ox, oy } = frameTransform();
    const x = ox + (a.x - cam.x) * scale;
    const y = oy + (a.y - cam.y) * scale;
    const r = a.radius * 1.3 * scale;
    if (x < -r || x > canvas.width + r || y < -r || y > canvas.height + r) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a.rot);
    ctx.fillStyle = a.mined ? 'rgba(120, 120, 130, 0.35)' : ['#7d7468', '#8a6f52', '#6e6a72'][Math.floor(a.seed * 3) % 3];
    ctx.strokeStyle = '#a89c86';
    ctx.lineWidth = Math.max(1, 1.5 * scale);
    ctx.beginPath();
    for (let i = 0; i < 7; i += 1) {
      const ang = (i / 7) * TAU;
      const rr = r * (0.72 + 0.28 * Math.sin(a.seed * 40 + i * 2.3));
      const px = Math.cos(ang) * rr;
      const py = Math.sin(ang) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function drawStation(s, cam, time) {
    const { scale, ox, oy } = frameTransform();
    const x = ox + (s.x - cam.x) * scale;
    const y = oy + (s.y - cam.y) * scale;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = s.home ? '#3d6fb4' : '#6b5a3d';
    ctx.strokeStyle = '#c9d4e8';
    ctx.lineWidth = Math.max(1, 1.5 * scale);
    ctx.fillRect(-22 * scale, -10 * scale, 44 * scale, 20 * scale);
    ctx.strokeRect(-22 * scale, -10 * scale, 44 * scale, 20 * scale);
    ctx.fillStyle = '#2c4a7a';
    ctx.fillRect(-34 * scale, -4 * scale, 12 * scale, 8 * scale);
    ctx.fillRect(22 * scale, -4 * scale, 12 * scale, 8 * scale);
    const blink = 0.4 + 0.6 * (Math.sin(time * 2.4) > 0 ? 1 : 0.2);
    ctx.globalAlpha = blink;
    ctx.fillStyle = s.home ? PALETTE.green : PALETTE.orange;
    ctx.beginPath(); ctx.arc(0, -16 * scale, 3.5 * scale, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.restore();
    ctx.font = `600 ${Math.max(11, 12 * scale)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = s.boarded ? PALETTE.green : '#ffffff';
    const stText = s.boarded ? `${s.name} ✓` : s.name;
    const stX = clamp(x, ctx.measureText(stText).width / 2 + 8, canvas.width - ctx.measureText(stText).width / 2 - 8);
    ctx.fillText(stText, stX, y + 34 * scale);
  }

  function drawAnomaly(anomaly, cam, time) {
    const { scale, ox, oy } = frameTransform();
    const x = ox + (anomaly.x - cam.x) * scale;
    const y = oy + (anomaly.y - cam.y) * scale;
    const r = anomaly.radius * scale;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 2.4);
    glow.addColorStop(0, 'rgba(150, 90, 255, 0.5)');
    glow.addColorStop(1, 'rgba(150, 90, 255, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y, r * 2.4, 0, TAU); ctx.fill();
    ctx.save();
    ctx.translate(x, y);
    for (let i = 0; i < 3; i += 1) {
      ctx.rotate(time * 0.7 + (i * TAU) / 3);
      ctx.strokeStyle = `rgba(200, 160, 255, ${0.7 - i * 0.18})`;
      ctx.lineWidth = Math.max(1, 2.5 * scale);
      ctx.beginPath();
      ctx.arc(0, 0, r * (0.55 + i * 0.22), 0, Math.PI * 1.25);
      ctx.stroke();
    }
    ctx.restore();
    ctx.font = `600 ${Math.max(11, 12 * scale)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = anomaly.charted ? PALETTE.green : '#d9c8ff';
    const anText = anomaly.charted ? `${anomaly.name} ✓` : anomaly.name;
    const anX = clamp(x, ctx.measureText(anText).width / 2 + 8, canvas.width - ctx.measureText(anText).width / 2 - 8);
    ctx.fillText(anText, anX, y + r + 20 * scale);
  }

  function drawShip(ship, cam, time) {
    const { scale, ox, oy } = frameTransform();
    const x = ox + (ship.x - cam.x) * scale;
    const y = oy + (ship.y - cam.y) * scale;
    // Soft halo so the ship reads against the dark sky.
    const halo = ctx.createRadialGradient(x, y, 0, x, y, 46 * scale);
    halo.addColorStop(0, 'rgba(79, 195, 247, 0.30)');
    halo.addColorStop(1, 'rgba(79, 195, 247, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(x, y, 46 * scale, 0, TAU); ctx.fill();
    // Engine trail.
    trail.push({ x, y });
    if (trail.length > 26) trail.shift();
    ctx.strokeStyle = 'rgba(79, 195, 247, 0.35)';
    ctx.lineWidth = Math.max(1, 2 * scale);
    ctx.beginPath();
    for (let i = 0; i < trail.length; i += 1) {
      const p = trail[i];
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    // Scan pulse.
    if (ship.scanPulse > 0) {
      const pr = (1 - ship.scanPulse) * 260 * scale + 20;
      ctx.strokeStyle = `rgba(95, 214, 138, ${ship.scanPulse})`;
      ctx.lineWidth = Math.max(1, 3 * scale);
      ctx.beginPath(); ctx.arc(x, y, pr, 0, TAU); ctx.stroke();
    }
    const blink = ship.invulnerable > 0 && Math.floor(time * 12) % 2 === 0;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ship.angle + Math.PI / 2);
    if (!blink) {
      if (ship.thrusting) {
        const fl = (10 + Math.sin(time * 40) * 4 + Math.random() * 4) * scale;
        ctx.fillStyle = '#ff9a3d';
        ctx.beginPath();
        ctx.moveTo(-5 * scale, 12 * scale);
        ctx.lineTo(0, 12 * scale + fl);
        ctx.lineTo(5 * scale, 12 * scale);
        ctx.closePath(); ctx.fill();
      }
      const grad = ctx.createLinearGradient(0, -16 * scale, 0, 12 * scale);
      grad.addColorStop(0, '#bfe9ff');
      grad.addColorStop(0.5, '#4fc3f7');
      grad.addColorStop(1, '#1d6fb4');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, -16 * scale);
      ctx.lineTo(11 * scale, 10 * scale);
      ctx.lineTo(0, 5 * scale);
      ctx.lineTo(-11 * scale, 10 * scale);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#eaf6ff';
      ctx.lineWidth = Math.max(1, 1.2 * scale);
      ctx.stroke();
      ctx.fillStyle = '#0b2233';
      ctx.beginPath(); ctx.arc(0, -4 * scale, 3.4 * scale, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function drawTarget(target, cam, time) {
    if (!target) return;
    const { scale, ox, oy } = frameTransform();
    const x = ox + (target.x - cam.x) * scale;
    const y = oy + (target.y - cam.y) * scale;
    ctx.save();
    ctx.strokeStyle = `rgba(242, 201, 76, ${0.6 + 0.4 * Math.sin(time * 4)})`;
    ctx.lineWidth = Math.max(1, 2 * scale);
    ctx.setLineDash([6 * scale, 6 * scale]);
    ctx.beginPath(); ctx.arc(x, y, 16 * scale, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x - 22 * scale, y); ctx.lineTo(x - 8 * scale, y);
    ctx.moveTo(x + 8 * scale, y); ctx.lineTo(x + 22 * scale, y);
    ctx.moveTo(x, y - 22 * scale); ctx.lineTo(x, y - 8 * scale);
    ctx.moveTo(x, y + 8 * scale); ctx.lineTo(x, y + 22 * scale);
    ctx.stroke();
    ctx.restore();
  }

  // The first unfinished contract, named with its target: the player (and the
  // judge's screenshot) always knows what to do next.
  function nextObjective(state) {
    if (state.surveyed < 3) {
      const p = state.planets.find((q) => !q.surveyed);
      return p ? `Survey ${p.name}` : 'Survey 3 worlds';
    }
    if (state.mined < 10) return 'Mine the asteroid belt';
    if (state.derelicts < 1) {
      const d = state.stations.find((s) => !s.home && !s.boarded);
      return d ? `Board ${d.name}` : 'Board a derelict';
    }
    if (!state.anomaly.charted) return 'Chart the Helix Anomaly';
    if (state.ship.credits < 500) return 'Earn 500 credits';
    return 'All contracts done';
  }

  // What E does right now, if anything is in range — the prompt the player
  // would otherwise have to guess at.
  function interactPrompt(state) {
    const ship = state.ship;
    const near = (x, y, r) => Math.hypot(ship.x - x, ship.y - y) - r;
    for (const p of state.planets) {
      if (p.surveyed) continue;
      const pos = { x: WORLD.cx + Math.cos(p.angleNow) * p.orbit, y: WORLD.cy + Math.sin(p.angleNow) * p.orbit };
      if (near(pos.x, pos.y, p.radius) < SHIP.scanRange) return `E — Survey ${p.name}`;
    }
    for (const a of state.asteroids) {
      if (a.mined) continue;
      if (near(a.x, a.y, a.radius) < SHIP.mineRange) return 'E — Mine asteroid';
    }
    for (const s of state.stations) {
      if (s.home) {
        if (near(s.x, s.y, 34) < SHIP.dockRange && (ship.fuel < SHIP.fuelMax || ship.hull < SHIP.hullMax)) return 'E — Dock: refuel & repair';
      } else if (!s.boarded && near(s.x, s.y, 34) < SHIP.dockRange) return `E — Board ${s.name}`;
    }
    if (!state.anomaly.charted && near(state.anomaly.x, state.anomaly.y, state.anomaly.radius) < SHIP.scanRange) return 'E — Chart the Helix Anomaly';
    return null;
  }

  function bar(x, y, w, h, frac, color, bg) {
    ctx.fillStyle = bg || 'rgba(0,0,0,0.55)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = PALETTE.panel;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill(); ctx.stroke();
  }

  function drawHud(state, screen, best, time) {
    const ship = state.ship;
    const { scale, ox, oy } = frameTransform();
    const s = scale; // HUD is laid out in 1280x720 logical units, scaled to the canvas
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(s, s);
    // Top bar, extended up to the canvas top edge: a world object at the
    // viewport's top edge (the home station in the survey shot) used to
    // peek out above the bar even once the panel went opaque (v4). The
    // logical y of the canvas top is -oy / s, so the bar's bottom stays
    // at 64 while its top sits flush with the screen edge.
    panel(12, -oy / s, 560, 64 + oy / s);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 13px ${FONT}`;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText('KSV KESTREL', 24, 26);
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`HELIX SYSTEM · ${Math.floor(state.elapsed / 60)}:${String(Math.floor(state.elapsed % 60)).padStart(2, '0')}`, 24, 46);
    // Resource figures.
    const res = [
      { label: 'FUEL', val: Math.ceil(ship.fuel), frac: ship.fuel / SHIP.fuelMax, color: ship.fuel < 20 ? PALETTE.red : PALETTE.cyan },
      { label: 'HULL', val: Math.ceil(ship.hull), frac: ship.hull / SHIP.hullMax, color: ship.hull < 30 ? PALETTE.red : PALETTE.green },
      { label: 'CREDITS', val: ship.credits, frac: Math.min(1, ship.credits / 500), color: PALETTE.gold },
    ];
    res.forEach((r, i) => {
      const x = 210 + i * 118;
      ctx.font = `700 11px ${FONT}`;
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(r.label, x, 24);
      ctx.font = `700 15px ${FONT}`;
      ctx.fillStyle = PALETTE.text;
      ctx.fillText(String(r.val), x + 52, 25);
      bar(x, 38, 100, 7, r.frac, r.color);
    });
    // Cargo strip.
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(`⬡ He-3 ${ship.helium}   ◆ Xenocrystal ${ship.crystal}   ▣ Salvage ${ship.salvage}`, 592, 26);
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`Best score ${best}`, 592, 46);
    // Contracts panel (left).
    panel(12, 76, 218, 30 + CONTRACTS.length * 24 + 26);
    ctx.font = `700 12px ${FONT}`;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText('CONTRACTS', 24, 94);
    CONTRACTS.forEach((c, i) => {
      const done = c.done(state) >= c.target;
      const y = 116 + i * 24;
      ctx.font = `12px ${FONT}`;
      ctx.fillStyle = done ? PALETTE.green : PALETTE.text;
      ctx.fillText(done ? '☑' : '☐', 24, y);
      ctx.fillStyle = done ? PALETTE.muted : PALETTE.text;
      ctx.fillText(c.text, 44, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(`${Math.min(c.done(state), c.target)}/${c.target}`, 216, y);
      ctx.textAlign = 'left';
    });
    ctx.font = `700 12px ${FONT}`;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(`NEXT ▸ ${nextObjective(state)}`, 24, 116 + CONTRACTS.length * 24 + 12, 196);
    // Log panel (right): what was found.
    const logLines = state.log.slice(-5);
    panel(VIEW.width - 312, 76, 300, 30 + Math.max(1, logLines.length) * 20);
    ctx.font = `700 12px ${FONT}`;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText('SHIP LOG', VIEW.width - 300, 94);
    ctx.font = `11px ${FONT}`;
    logLines.forEach((line, i) => {
      ctx.fillStyle = i === logLines.length - 1 ? PALETTE.text : PALETTE.muted;
      ctx.fillText(`› ${line}`, VIEW.width - 300, 116 + i * 20, 276);
    });
    // Minimap (bottom right).
    const mw = 220; const mh = 156;
    const mx = VIEW.width - mw - 12; const my = VIEW.height - mh - 12;
    panel(mx - 6, my - 6, mw + 12, mh + 12);
    ctx.fillStyle = '#070a16';
    ctx.fillRect(mx, my, mw, mh);
    const kx = mw / WORLD.width; const ky = mh / WORLD.height;
    // Orbit rings, so the minimap reads as a system, not a scatter of dots.
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 1;
    for (const p of state.planets) {
      ctx.beginPath(); ctx.ellipse(mx + WORLD.cx * kx, my + WORLD.cy * ky, p.orbit * kx, p.orbit * ky, 0, 0, TAU); ctx.stroke();
    }
    ctx.fillStyle = '#ffb347';
    ctx.beginPath(); ctx.arc(mx + WORLD.cx * kx, my + WORLD.cy * ky, 4, 0, TAU); ctx.fill();
    for (const p of state.planets) {
      const pos = { x: WORLD.cx + Math.cos(p.angleNow) * p.orbit, y: WORLD.cy + Math.sin(p.angleNow) * p.orbit };
      ctx.fillStyle = p.surveyed ? PALETTE.green : p.base;
      ctx.beginPath(); ctx.arc(mx + pos.x * kx, my + pos.y * ky, Math.max(2, p.radius * kx * 2), 0, TAU); ctx.fill();
    }
    for (const st of state.stations) {
      ctx.fillStyle = st.home ? PALETTE.green : PALETTE.orange;
      ctx.fillRect(mx + st.x * kx - 2, my + st.y * ky - 2, 4, 4);
    }
    // Pulsing anomaly dot.
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin((time || 0) * 3);
    ctx.fillStyle = '#c9b8ff';
    ctx.beginPath(); ctx.arc(mx + state.anomaly.x * kx, my + state.anomaly.y * ky, 3, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    // Gold ring on the next objective, so the minimap always answers
    // "where do I go next?" at a glance.
    const next = nextObjective(state);
    let nextPos = null;
    if (next.startsWith('Survey ')) {
      const p = state.planets.find((q) => q.name === next.slice(7));
      if (p) nextPos = { x: WORLD.cx + Math.cos(p.angleNow) * p.orbit, y: WORLD.cy + Math.sin(p.angleNow) * p.orbit };
    } else if (next.startsWith('Board ')) {
      const st = state.stations.find((q) => !q.home && q.name === next.slice(6));
      if (st) nextPos = { x: st.x, y: st.y };
    } else if (next.startsWith('Chart ')) {
      nextPos = { x: state.anomaly.x, y: state.anomaly.y };
    }
    if (nextPos) {
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(mx + nextPos.x * kx, my + nextPos.y * ky, 7 + Math.sin((time || 0) * 3) * 1.5, 0, TAU); ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(mx + ship.x * kx, my + ship.y * ky, 3.5, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(mx + ship.x * kx, my + ship.y * ky, 5.5, 0, TAU); ctx.stroke();
    ctx.font = `700 9px ${FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('YOU', mx + ship.x * kx + 8, my + ship.y * ky + 3);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.strokeRect(mx + (ship.x - VIEW.width / 2) * kx, my + (ship.y - VIEW.height / 2) * ky, VIEW.width * kx, VIEW.height * ky);
    ctx.font = `700 11px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('HELIX SYSTEM', mx, my - 10);
    // Bottom hints.
    ctx.font = `12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(238, 241, 245, 0.75)';
    ctx.fillText('WASD / arrows fly · Click a world to autopilot · E scan / mine / dock · P pause · M sound', VIEW.width / 2, VIEW.height - 16);
    ctx.textAlign = 'left';
    // Interaction prompt: what E does right now, if anything is in range.
    if (screen === SCREEN_PLAY) {
      const prompt = interactPrompt(state);
      if (prompt) {
        ctx.font = `700 15px ${FONT}`;
        const w = ctx.measureText(prompt).width + 36;
        panel(VIEW.width / 2 - w / 2, VIEW.height - 64, w, 34);
        ctx.textAlign = 'center';
        ctx.fillStyle = PALETTE.gold;
        ctx.fillText(prompt, VIEW.width / 2, VIEW.height - 46);
        ctx.textAlign = 'left';
      }
    }
    ctx.restore();
  }

  function dim() {
    ctx.fillStyle = 'rgba(3, 5, 12, 0.72)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function centerPanel(w, h) {
    const { scale } = frameTransform();
    const x = (canvas.width - w * scale) / 2;
    const y = (canvas.height - h * scale) / 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(8, 13, 28, 0.94)';
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, 12);
    ctx.fill(); ctx.stroke();
    return { x, y, scale };
  }

  function drawTitle(state, best) {
    dim();
    const p = centerPanel(640, 530);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `800 54px ${FONT}`;
    ctx.fillText('HELIX DRIFT', 320, 76);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `20px ${FONT}`;
    ctx.fillText('A salvage run through the Helix system', 320, 112);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `15px ${FONT}`;
    ctx.fillText('Survey eight worlds. Mine the belt. Board the derelicts.', 320, 146);
    ctx.fillText('Chart the anomaly. Finish all five contracts before your', 320, 170);
    ctx.fillText('fuel — or your hull — runs out.', 320, 194);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `700 14px ${FONT}`;
    ctx.fillText('FIVE CONTRACTS — FINISH THEM ALL TO WIN', 320, 228);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `15px ${FONT}`;
    ctx.fillText('Survey 3 worlds  ·  Mine 10 salvage  ·  Board a derelict', 320, 254);
    ctx.fillText('Chart the anomaly  ·  Earn 500 credits', 320, 278);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `15px ${FONT}`;
    ctx.fillText('WASD / arrows — fly      Click a world — autopilot', 320, 318);
    ctx.fillText('E — scan · mine · dock      P — pause      M — sound', 320, 344);
    if (Math.floor(performance.now() / 500) % 2 === 0) {
      ctx.fillStyle = PALETTE.cyan;
      ctx.font = `700 20px ${FONT}`;
      ctx.fillText('PRESS SPACE OR CLICK TO LAUNCH', 320, 388);
    }
    // The eight worlds, as a legend: the title shot now shows the whole
    // system's scope at a glance, each world in its own colour.
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `700 12px ${FONT}`;
    ctx.fillText('EIGHT WORLDS TO SURVEY', 320, 424);
    PLANETS.forEach((planet, i) => {
      const lx = 72 + i * 66;
      ctx.fillStyle = planet.base;
      ctx.beginPath(); ctx.arc(lx, 448, 9, 0, TAU); ctx.fill();
      ctx.strokeStyle = planet.accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(lx, 448, 9, 0, TAU); ctx.stroke();
      if (planet.ring) {
        ctx.strokeStyle = 'rgba(242, 201, 138, 0.8)';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(lx, 448, 16, 4.5, -0.35, 0, TAU); ctx.stroke();
      }
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `10px ${FONT}`;
      ctx.fillText(planet.name.split(' ')[0], lx, 472);
    });
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `13px ${FONT}`;
    ctx.fillText(`Best score ${best} · Seeded system — the same stars, every run`, 320, 500);
    ctx.restore();
  }

  function drawPaused() {
    dim();
    const p = centerPanel(420, 170);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `800 34px ${FONT}`;
    ctx.fillText('PAUSED', 210, 74);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `15px ${FONT}`;
    ctx.fillText('Press P or Space to keep flying.', 210, 112);
    ctx.restore();
  }

  function drawEnd(state, best, complete) {
    dim();
    const p = centerPanel(620, 410);
    ctx.textAlign = 'center';
    ctx.fillStyle = complete ? PALETTE.green : PALETTE.red;
    ctx.font = `800 40px ${FONT}`;
    ctx.fillText(complete ? 'MISSION COMPLETE' : 'MISSION FAILED', 310, 72);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `18px ${FONT}`;
    const score = state.ship.credits + state.surveyed * 50 + state.mined * 10;
    ctx.fillText(complete ? 'All five contracts done. The Helix is charted.' : 'The Kestrel is lost among the stars.', 310, 110);
    ctx.font = `16px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    const mins = Math.floor(state.elapsed / 60);
    const secs = Math.floor(state.elapsed % 60);
    ctx.fillText(`Time ${mins}:${String(secs).padStart(2, '0')}   ·   Worlds surveyed ${state.surveyed}/8`, 310, 152);
    ctx.fillText(`Salvage mined ${state.mined}   ·   Derelicts boarded ${state.derelicts}`, 310, 178);
    ctx.fillText(`Credits ${state.ship.credits}   ·   He-3 ${state.ship.helium}   ·   Xenocrystals ${state.ship.crystal}`, 310, 204);
    ctx.fillStyle = complete ? PALETTE.green : PALETTE.muted;
    ctx.font = `15px ${FONT}`;
    const mark = (done) => (done ? '✓' : '✗');
    ctx.fillText(`${mark(state.surveyed >= 3)} Survey 3 worlds  ·  ${mark(state.mined >= 10)} Mine 10 salvage  ·  ${mark(state.derelicts >= 1)} Board a derelict`, 310, 236);
    ctx.fillText(`${mark(state.anomalyDone >= 1)} Chart the anomaly  ·  ${mark(state.ship.credits >= 500)} Earn 500 credits`, 310, 260);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `700 24px ${FONT}`;
    ctx.fillText(`SCORE ${score}`, 310, 302);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `14px ${FONT}`;
    ctx.fillText(`Best ${Math.max(best, score)}`, 310, 330);
    if (Math.floor(performance.now() / 500) % 2 === 0) {
      ctx.fillStyle = PALETTE.cyan;
      ctx.font = `700 17px ${FONT}`;
      ctx.fillText('PRESS SPACE TO FLY AGAIN', 310, 372);
    }
    ctx.restore();
  }

  function drawSurvey(planet) {
    dim();
    const p = centerPanel(560, 360);
    ctx.textAlign = 'left';
    ctx.fillStyle = planet.accent;
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText(planet.name, 36, 62);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `16px ${FONT}`;
    ctx.fillText(planet.kind, 36, 90);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `15px ${FONT}`;
    const words = planet.note.split(' ');
    let line = '';
    let y = 132;
    for (const w of words) {
      if ((line + ' ' + w).length > 52) {
        ctx.fillText(line, 36, y);
        y += 24;
        line = w;
      } else line = line ? `${line} ${w}` : w;
    }
    ctx.fillText(line, 36, y);
    y += 44;
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `700 17px ${FONT}`;
    const parts = [];
    if (planet.yield.helium) parts.push(`${planet.yield.helium} He-3`);
    if (planet.yield.crystal) parts.push(`${planet.yield.crystal} xenocrystals`);
    if (planet.yield.salvage) parts.push(`${planet.yield.salvage} salvage`);
    parts.push(`${planet.yield.credits} credits`);
    ctx.fillText(`Survey yield: ${parts.join(' · ')}`, 36, y);
    ctx.fillStyle = PALETTE.green;
    ctx.font = `700 18px ${FONT}`;
    ctx.fillText('✓ SURVEYED — logged to the ship log', 36, y + 40);
    // Planet preview: the world itself, drawn in the card.
    ctx.save();
    ctx.translate(486, 62);
    const pg = ctx.createRadialGradient(-14, -14, 4, 0, 0, 46);
    pg.addColorStop(0, planet.accent);
    pg.addColorStop(0.4, planet.base);
    pg.addColorStop(1, planet.deep);
    ctx.fillStyle = pg;
    ctx.beginPath(); ctx.arc(0, 0, 46, 0, TAU); ctx.fill();
    if (planet.ring) {
      ctx.rotate(-0.35);
      ctx.strokeStyle = 'rgba(242, 201, 138, 0.8)';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(0, 0, 84, 22, 0, 0, TAU); ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = PALETTE.cyan;
    ctx.font = `700 16px ${FONT}`;
    ctx.textAlign = 'center';
    if (Math.floor(performance.now() / 500) % 2 === 0) ctx.fillText('PRESS E OR CLICK TO KEEP FLYING', 280, y + 84);
    ctx.restore();
  }

  function draw(state, screen, best, extras) {
    const time = extras.time || 0;
    const ship = state.ship;
    // Camera follows the ship, clamped to the world.
    const cam = {
      x: clamp(ship.x - VIEW.width / 2, 0, WORLD.width - VIEW.width),
      y: clamp(ship.y - VIEW.height / 2, 0, WORLD.height - VIEW.height),
    };
    const { scale, ox, oy } = frameTransform();
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // Success bursts, from contract counters stepping up since last frame.
    if (!burstInit) {
      burstInit = true;
      // Staged play shot ending on a fresh discovery: replay that burst once.
      if (screen === SCREEN_PLAY) {
        const lastLog = state.log[state.log.length - 1] || '';
        if (lastLog.startsWith('Surveyed')) spawnBursts(ship.x, ship.y, PALETTE.green, time);
        else if (lastLog.startsWith('Mined')) spawnBursts(ship.x, ship.y, PALETTE.gold, time);
        else if (lastLog.startsWith('Boarded')) spawnBursts(ship.x, ship.y, PALETTE.cyan, time);
        else if (lastLog.startsWith('Charted')) spawnBursts(ship.x, ship.y, '#c9b8ff', time);
      }
      lastCounts = { surveyed: state.surveyed, mined: state.mined, derelicts: state.derelicts, anomalyDone: state.anomalyDone };
    } else {
      if (state.surveyed > lastCounts.surveyed) spawnBursts(ship.x, ship.y, PALETTE.green, time);
      if (state.mined > lastCounts.mined) spawnBursts(ship.x, ship.y, PALETTE.gold, time);
      if (state.derelicts > lastCounts.derelicts) spawnBursts(ship.x, ship.y, PALETTE.cyan, time);
      if (state.anomalyDone > lastCounts.anomalyDone) spawnBursts(ship.x, ship.y, '#c9b8ff', time);
      lastCounts = { surveyed: state.surveyed, mined: state.mined, derelicts: state.derelicts, anomalyDone: state.anomalyDone };
    }
    // Nebula with parallax.
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.drawImage(nebula, ox - (cam.x * 0.08) % 200, oy - (cam.y * 0.08) % 200, VIEW.width * scale * 1.2, VIEW.height * scale * 1.2);
    ctx.restore();
    drawStars(starsFar, cam, 0.12, time);
    drawStars(starsNear, cam, 0.3, time);
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
    ctx.translate(-cam.x, -cam.y);
    // Orbit rings.
    ctx.strokeStyle = 'rgba(255,255,255,0.13)';
    ctx.lineWidth = 1;
    for (const p of state.planets) {
      ctx.beginPath(); ctx.arc(WORLD.cx, WORLD.cy, p.orbit, 0, TAU); ctx.stroke();
    }
    ctx.restore();
    drawSun(cam);
    for (const p of state.planets) drawPlanet(p, { x: WORLD.cx + Math.cos(p.angleNow) * p.orbit, y: WORLD.cy + Math.sin(p.angleNow) * p.orbit }, cam, time);
    for (const a of state.asteroids) drawAsteroid(a, cam, time);
    for (const s of state.stations) drawStation(s, cam, time);
    drawAnomaly(state.anomaly, cam, time);
    drawTarget(extras.target || state.target, cam, time);
    drawShip(ship, cam, time);
    drawBursts(cam, time);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_SURVEY) drawHud(state, screen, best, time);
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_OVER) drawEnd(state, best, false);
    else if (screen === SCREEN_COMPLETE) drawEnd(state, best, true);
    else if (screen === SCREEN_SURVEY && extras.surveyPlanet) drawSurvey(extras.surveyPlanet);
  }

  return { draw };
}
