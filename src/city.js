import * as THREE from 'three';

// "Neon Block": the duel map dressed as a rainy night-time city intersection.
// Gameplay colliders keep the original duel footprints; everything else is decoration.

const NEON = ['#ff3df2', '#00e5ff', '#ffd23f', '#3dffa2', '#ff5a3d', '#b44dff'];
const SIGNS = ['RAMEN', 'HOTEL', 'BAR', '24/7', 'ARCADE', 'PIZZA', 'TATTOO', 'LAUNDRY', 'NOODLES', 'KARAOKE', 'DINER', 'PAWN', 'CLUB', 'SUSHI'];
const BLADES = ['BAR', 'HOTEL', 'SUSHI', 'CLUB', '24H', 'PAWN', 'GYM'];
const TAGS = ['TOMFOOLERY', 'GG', 'BOOM', 'ZAP', 'NO SCOPE', 'DUEL', 'OOPS', 'RIP', 'EZ'];

/** Seeded RNG so the city looks the same on every load. */
function mulberry(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tex(w, h, draw, { srgb = true, repeat = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function speckle(g, w, h, r, n, col, a) {
  g.fillStyle = col;
  for (let i = 0; i < n; i++) {
    g.globalAlpha = r() * a;
    const s = 1 + r() * 2;
    g.fillRect(r() * w, r() * h, s, s);
  }
  g.globalAlpha = 1;
}

/** Box whose UVs are in world units / (tw, th), so a repeating texture keeps its scale on any size. */
function boxGeo(w, h, d, tw = 1, th = 1) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // px nx py ny pz nz
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, (uv.getX(k) * dims[f][0]) / tw, (uv.getY(k) * dims[f][1]) / th);
    }
  }
  return g;
}

// ---------------------------------------------------------------- textures
/** One tile = 4 columns x 4 floors (12m x 14m). Returns a diffuse map and a matching lit-window emissive map. */
function facadeTextures(r, style) {
  const S = 256, C = 64;
  const lit = Array.from({ length: 16 }, () => (r() < 0.4 ? ['#ffd59a', '#ffe8c2', '#9fd8ff', '#ff9ad5', '#fff3a0'][Math.floor(r() * 5)] : null));
  const win = (i) => {
    const cx = (i % 4) * C, cy = Math.floor(i / 4) * C;
    return [[cx + 18, cy + 12, 28, 40], [cx + 8, cy + 18, 48, 28], [cx, cy + 16, C, 30]][style];
  };
  const map = tex(S, S, (g) => {
    g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, S, S);
    speckle(g, S, S, r, 3000, '#000', 0.18);
    speckle(g, S, S, r, 1500, '#fff', 0.1);
    g.fillStyle = 'rgba(0,0,0,0.3)';
    for (let y = 0; y < 4; y++) g.fillRect(0, y * C + C - 4, S, 4);
    for (let i = 0; i < 16; i++) {
      const [x, y, w, h] = win(i);
      g.fillStyle = '#2a2a2e'; g.fillRect(x - 2, y - 2, w + 4, h + 4);
      g.fillStyle = lit[i] || '#151a26'; g.fillRect(x, y, w, h);
    }
  }, { repeat: true });
  const emi = tex(S, S, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 16; i++) {
      if (!lit[i]) continue;
      const [x, y, w, h] = win(i);
      g.fillStyle = lit[i]; g.fillRect(x, y, w, h);
      if (r() < 0.45) { g.fillStyle = 'rgba(0,0,0,0.65)'; g.fillRect(x, y, w, h * (0.3 + r() * 0.5)); } // blinds
    }
  }, { repeat: true });
  return { map, emi };
}

function neonTex(text, color, vertical) {
  const W = vertical ? 128 : 512, H = vertical ? 512 : 128;
  return tex(W, H, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    g.shadowColor = color; g.shadowBlur = 16;
    g.strokeStyle = color; g.lineWidth = 5;
    g.strokeRect(10, 10, W - 20, H - 20);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const font = (fs) => `900 ${fs}px "Arial Black", Arial, sans-serif`;
    const draw = (fill) => {
      g.fillStyle = fill;
      if (vertical) {
        g.font = font(76);
        [...text].forEach((ch, i, a) => g.fillText(ch, W / 2, H * (i + 0.5) / a.length));
      } else {
        let fs = 84;
        g.font = font(fs);
        while (g.measureText(text).width > W - 60) g.font = font((fs -= 4));
        g.fillText(text, W / 2, H / 2 + 4);
      }
    };
    g.shadowBlur = 28; draw(color);
    g.shadowBlur = 0; draw('rgba(255,255,255,0.55)'); // hot core of the tube
  });
}

function shopTex(r) {
  return tex(512, 192, (g, W, H) => {
    const hue = ['#ffcf8a', '#a8e6ff', '#ffb0e0', '#c8ffb0', '#fff2c0'][Math.floor(r() * 5)];
    g.fillStyle = '#121419'; g.fillRect(0, 0, W, H);
    const grd = g.createLinearGradient(0, 20, 0, H);
    grd.addColorStop(0, hue); grd.addColorStop(1, '#3a2a28');
    g.fillStyle = grd; g.fillRect(10, 18, W - 20, H - 18);
    for (let k = 0; k < 3; k++) { // shelves with stock
      const y = 62 + k * 40;
      g.fillStyle = 'rgba(25,18,30,0.6)'; g.fillRect(24, y, W - 190, 5);
      for (let x = 28; x < W - 175; x += 8 + r() * 14) {
        g.fillStyle = `hsla(${r() * 360},50%,${25 + r() * 30}%,0.85)`;
        const h = 10 + r() * 18;
        g.fillRect(x, y - h, 5 + r() * 6, h);
      }
    }
    g.fillStyle = 'rgba(20,14,24,0.55)'; // a shopper silhouette
    const sx = 60 + r() * 220;
    g.beginPath(); g.arc(sx, 92, 13, 0, Math.PI * 2); g.fill();
    g.fillRect(sx - 18, 106, 36, 90);
    g.fillStyle = '#121419';
    g.fillRect(W - 150, 18, 8, H); g.fillRect(W - 20, 18, 10, H); g.fillRect(W - 146, 18, 130, 8); // door frame
    g.fillRect(W / 3, 18, 6, H);
    if (r() < 0.6) {
      g.shadowColor = '#ff3d5a'; g.shadowBlur = 12;
      g.fillStyle = '#ff6070'; g.font = '900 22px Arial'; g.fillText('OPEN', W - 120, 60);
    }
  });
}

function shutterTex(r) {
  return tex(256, 128, (g, W, H) => {
    g.fillStyle = '#5c6068'; g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 6) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, y, W, 2); }
    speckle(g, W, H, r, 1200, '#000', 0.25);
    const word = TAGS[Math.floor(r() * TAGS.length)];
    g.save();
    g.translate(W / 2, H / 2); g.rotate((r() - 0.5) * 0.3);
    g.font = 'italic 900 34px Impact, "Arial Black", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 6; g.strokeStyle = '#111'; g.strokeText(word, 0, 0);
    g.fillStyle = NEON[Math.floor(r() * NEON.length)]; g.fillText(word, 0, 0);
    g.restore();
  });
}

function graffitiTex(r) {
  return tex(512, 256, (g, W, H) => {
    g.fillStyle = '#6a6b70'; g.fillRect(0, 0, W, H);
    speckle(g, W, H, r, 5000, '#000', 0.2);
    speckle(g, W, H, r, 2000, '#fff', 0.12);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (let x = 128; x < W; x += 128) g.fillRect(x, 0, 3, H);
    for (let i = 0; i < 3; i++) { // pasted posters
      g.save();
      g.translate(40 + r() * (W - 80), 50 + r() * (H - 100)); g.rotate((r() - 0.5) * 0.15);
      g.fillStyle = ['#e9d8a6', '#ee9b00', '#94d2bd', '#f4f1de'][Math.floor(r() * 4)]; g.fillRect(-32, -45, 64, 90);
      g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(-24, -36, 48, 22);
      for (let k = 0; k < 4; k++) g.fillRect(-24, -6 + k * 10, 20 + r() * 28, 4);
      g.restore();
    }
    const tags = 1 + Math.floor(r() * 2);
    for (let i = 0; i < tags; i++) {
      const word = TAGS[Math.floor(r() * TAGS.length)], col = NEON[Math.floor(r() * NEON.length)];
      g.save();
      g.translate(tags === 1 ? W / 2 : W * (0.27 + 0.46 * i), H * (0.42 + r() * 0.2));
      g.rotate((r() - 0.5) * 0.3);
      let fs = 80;
      g.font = `italic 900 ${fs}px Impact, "Arial Black", sans-serif`;
      while (g.measureText(word).width > (W / tags) * 0.85) g.font = `italic 900 ${(fs -= 4)}px Impact, "Arial Black", sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      g.lineWidth = 12; g.strokeStyle = '#111'; g.strokeText(word, 0, 0);
      g.fillStyle = col; g.fillText(word, 0, 0);
      g.lineWidth = 2; g.strokeStyle = '#fff'; g.strokeText(word, 0, 0);
      const tw = g.measureText(word).width;
      for (let k = 0; k < 6; k++) g.fillRect(-tw / 2 + r() * tw, fs * 0.3, 3, 8 + r() * 36); // paint drips
      g.restore();
    }
    const grime = g.createLinearGradient(0, H * 0.6, 0, H);
    grime.addColorStop(0, 'rgba(0,0,0,0)'); grime.addColorStop(1, 'rgba(0,0,0,0.45)');
    g.fillStyle = grime; g.fillRect(0, 0, W, H);
  });
}

function brickTex(r) {
  return tex(256, 256, (g, W, H) => {
    g.fillStyle = '#3a3230'; g.fillRect(0, 0, W, H);
    for (let row = 0; row < H / 24; row++) {
      for (let x = (row % 2) * -32; x < W; x += 64) {
        g.fillStyle = `hsl(${8 + r() * 14},${35 + r() * 20}%,${24 + r() * 14}%)`;
        g.fillRect(x + 2, row * 24 + 2, 60, 20);
      }
    }
    speckle(g, W, H, r, 2500, '#000', 0.3);
  }, { repeat: true });
}

function crateTex(r) {
  return tex(128, 128, (g, W, H) => {
    g.fillStyle = '#8a5a30'; g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 21) { g.fillStyle = `rgba(0,0,0,${0.15 + r() * 0.2})`; g.fillRect(0, y, W, 2); }
    speckle(g, W, H, r, 600, '#2a1608', 0.4);
    g.strokeStyle = '#5a3418'; g.lineWidth = 12;
    g.strokeRect(6, 6, W - 12, H - 12);
    g.beginPath(); g.moveTo(10, H - 10); g.lineTo(W - 10, 10); g.stroke();
  });
}

function stripeTex(a, b) {
  return tex(128, 16, (g) => {
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? a : b; g.fillRect(i * 16, 0, 16, 16); }
  });
}

function billboardTex() {
  return tex(512, 256, (g, W, H) => {
    const grd = g.createLinearGradient(0, 0, W, H);
    grd.addColorStop(0, '#3a0ca3'); grd.addColorStop(0.6, '#b5179e'); grd.addColorStop(1, '#f72585');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.08)';
    for (let i = 0; i < 12; i++) { g.beginPath(); g.arc(W * 0.85, H * 0.2, 20 + i * 26, 0, Math.PI * 2); g.fill(); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = '#00e5ff'; g.shadowBlur = 20;
    g.fillStyle = '#fff'; g.font = 'italic 900 64px Impact, "Arial Black", sans-serif';
    g.fillText('TOMFOOLERY', W / 2, H * 0.42);
    g.shadowBlur = 0; g.fillStyle = '#ffd23f'; g.font = '900 26px Arial';
    g.fillText('ARENA DUEL  •  TONIGHT', W / 2, H * 0.72);
  });
}

/** Street surface: plazas, a crossroads with markings, sidewalks, cracks, stains and puddles (+ matching roughness). */
function streetTextures(r, HALF) {
  const S = 2048, ppm = S / (HALF * 2);
  const P = (v) => (v + HALF) * ppm, M = (v) => v * ppm;
  const ROAD = 5, SW = HALF - 3;
  const puddles = Array.from({ length: 16 }, () => ({
    x: (r() * 2 - 1) * 16, z: (r() * 2 - 1) * 16,
    parts: Array.from({ length: 3 }, () => [(r() - 0.5) * 1.4, (r() - 0.5) * 0.9, 0.4 + r() * 1.2, 0.3 + r() * 0.7, r() * Math.PI]),
  }));
  const drawPuddles = (g, fill) => {
    g.fillStyle = fill;
    for (const p of puddles) for (const [dx, dz, rx, rz, rot] of p.parts) {
      g.beginPath(); g.ellipse(P(p.x + dx), P(p.z + dz), M(rx), M(rz), rot, 0, Math.PI * 2); g.fill();
    }
  };
  const map = tex(S, S, (g) => {
    g.fillStyle = '#3b3940'; g.fillRect(0, 0, S, S); // plaza pavers
    g.fillStyle = '#2c2a31';
    for (let v = -HALF; v <= HALF; v += 1) { g.fillRect(P(v), 0, 2, S); g.fillRect(0, P(v), S, 2); }
    g.fillStyle = '#25272d'; // asphalt crossroads
    g.fillRect(P(-ROAD), 0, M(ROAD * 2), S);
    g.fillRect(0, P(-ROAD), S, M(ROAD * 2));
    speckle(g, S, S, r, 60000, '#000', 0.35);
    speckle(g, S, S, r, 30000, '#9aa', 0.12);
    g.fillStyle = '#56565e'; // sidewalks
    g.fillRect(0, 0, S, M(3)); g.fillRect(0, P(SW), S, M(3)); g.fillRect(0, 0, M(3), S); g.fillRect(P(SW), 0, M(3), S);
    g.fillStyle = '#45454c';
    for (let v = -HALF; v <= HALF; v += 1.5) {
      g.fillRect(P(v), 0, 3, M(3)); g.fillRect(P(v), P(SW), 3, M(3));
      g.fillRect(0, P(v), M(3), 3); g.fillRect(P(SW), P(v), M(3), 3);
    }
    g.strokeStyle = '#80808a'; g.lineWidth = M(0.22); // curbs
    g.strokeRect(P(-SW), P(-SW), M(SW * 2), M(SW * 2));
    g.strokeStyle = '#5c5c66'; g.lineWidth = M(0.15);
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      g.strokeRect(Math.min(P(a * ROAD), P(a * SW)), Math.min(P(b * ROAD), P(b * SW)), M(SW - ROAD), M(SW - ROAD));
    }
    // markings: centre lines, lane dashes, stop lines, zebra crossings
    g.fillStyle = '#e8b923';
    for (const s of [-1, 1]) {
      const z0 = s > 0 ? P(9) : P(-SW), len = M(SW - 9);
      for (const o of [-0.14, 0.08]) { g.fillRect(P(o), z0, M(0.07), len); g.fillRect(z0, P(o), len, M(0.07)); }
    }
    g.fillStyle = 'rgba(235,235,235,0.85)';
    for (const s of [-1, 1]) {
      for (let v = 9.5; v < SW - 1; v += 3) {
        for (const lane of [-2.5, 2.5]) {
          g.fillRect(P(lane), P(s * v) - (s < 0 ? M(1.5) : 0), M(0.12), M(1.5));
          g.fillRect(P(s * v) - (s < 0 ? M(1.5) : 0), P(lane), M(1.5), M(0.12));
        }
      }
      g.fillRect(s > 0 ? P(-ROAD) : P(0), P(s * 9), M(ROAD), M(0.35));
      g.fillRect(P(s * 9), s > 0 ? P(0) : P(-ROAD), M(0.35), M(ROAD));
      for (let v = -ROAD + 0.3; v < ROAD - 0.3; v += 0.9) {
        g.fillRect(P(v), P(s * 7) - M(1.3), M(0.45), M(2.6));
        g.fillRect(P(s * 7) - M(1.3), P(v), M(2.6), M(0.45));
      }
    }
    for (const [x, z] of [[2.5, -12.5], [-2.5, 12.5], [12, -2.5], [-12, 2.5]]) { // manholes
      g.fillStyle = '#1c1c21'; g.beginPath(); g.arc(P(x), P(z), M(0.5), 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#4a4a52'; g.lineWidth = 3; g.stroke();
      g.save(); g.clip();
      for (let k = -0.5; k <= 0.5; k += 0.12) { g.fillStyle = '#34343b'; g.fillRect(P(x + k), P(z - 0.5), 3, M(1)); }
      g.restore();
    }
    g.fillStyle = '#121216'; // storm drains at the curbs
    for (const s of [-1, 1]) { g.fillRect(P(s * 4.2) - M(0.4), P(s * -SW) - M(0.2), M(0.8), M(0.35)); g.fillRect(P(s * SW) - M(0.15), P(s * 4.2) - M(0.4), M(0.35), M(0.8)); }
    g.strokeStyle = 'rgba(8,8,10,0.6)'; // cracks
    for (let i = 0; i < 45; i++) {
      let x = r() * S, y = r() * S, a = r() * Math.PI * 2;
      g.lineWidth = 1 + r() * 2;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 8; k++) { a += (r() - 0.5) * 1.2; x += Math.cos(a) * 14; y += Math.sin(a) * 14; g.lineTo(x, y); }
      g.stroke();
    }
    for (let i = 0; i < 24; i++) { // oil stains
      const x = r() * S, y = r() * S, rad = M(0.4 + r() * 1.2);
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      grd.addColorStop(0, 'rgba(5,5,8,0.45)'); grd.addColorStop(1, 'rgba(5,5,8,0)');
      g.fillStyle = grd; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    g.strokeStyle = 'rgba(8,8,8,0.35)'; g.lineWidth = M(0.2); // skid marks
    for (let i = 0; i < 3; i++) {
      const cx = P((r() - 0.5) * 8), cy = P((r() - 0.5) * 8), rad = M(4 + r() * 6), a0 = r() * 6;
      for (const o of [0, M(1.5)]) { g.beginPath(); g.arc(cx, cy, rad + o, a0, a0 + 1.2); g.stroke(); }
    }
    g.globalAlpha = 0.75; drawPuddles(g, '#191b24'); g.globalAlpha = 1;
  });
  const rough = tex(S, S, (g) => {
    g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, S, S);
    speckle(g, S, S, r, 20000, '#888', 0.5);
    drawPuddles(g, '#1a1a1a');
  }, { srgb: false });
  return { map, rough };
}

// ---------------------------------------------------------------- the map
export function buildNeonCity({ group, colliders, meshes, floor, HALF, trimBlue, trimPink }) {
  const r = mulberry(1337);
  const flick = [], blink = [], steam = [];
  let time = 0;

  const add = (m, { block = false, shadow = true, parent = group } = {}) => {
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    if (block) meshes.push(m);
    return m;
  };
  const at = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };
  const solid = (x, z, w, h, d, y0 = 0) => colliders.push(new THREE.Box3(new THREE.Vector3(x - w / 2, y0, z - d / 2), new THREE.Vector3(x + w / 2, y0 + h, z + d / 2)));
  const pick = (a) => a[Math.floor(r() * a.length)];
  const sym = (fn) => { fn(1); fn(-1); };

  const std = (o) => new THREE.MeshStandardMaterial(o);
  const iron = std({ color: 0x1d1f24, roughness: 0.6, metalness: 0.6 });
  const concrete = std({ color: 0x8a8a90, roughness: 0.95 });
  const roofMat = std({ color: 0x24242a, roughness: 1 });
  const glass = std({ color: 0x0d1420, roughness: 0.08, metalness: 0.8 });
  const rubber = std({ color: 0x111114, roughness: 0.9 });
  const neonMat = (text, color, vertical) => new THREE.MeshBasicMaterial({
    map: neonTex(text, color, vertical), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });

  // ---- street
  const street = streetTextures(r, HALF);
  floor.material = std({ map: street.map, roughnessMap: street.rough, roughness: 1, metalness: 0.05 });

  // ---- shared textures
  const facades = [0, 1, 2].map((s) => facadeTextures(r, s));
  const shops = Array.from({ length: 5 }, () => shopTex(r));
  const shutters = Array.from({ length: 3 }, () => shutterTex(r));
  const awnings = [['#c4161c', '#f2f2f2'], ['#1f8a3c', '#f2f2f2'], ['#1d3557', '#e9c46a'], ['#6a0dad', '#ff9ad5']].map(([a, b]) => stripeTex(a, b));
  const tints = [0x8a5a4a, 0x6d7280, 0x5a6b78, 0x6b5a78, 0x7a6e5e, 0x4f5d58, 0x9a8a78];
  const facadeMat = (tint, style) => std({ color: tint, map: facades[style].map, emissive: 0xffffff, emissiveMap: facades[style].emi, emissiveIntensity: 1.1, roughness: 0.85 });

  // ---- perimeter buildings: facade on the boundary line, facing into the arena (local +Z)
  function building(parent, w, h, d) {
    const style = Math.floor(r() * 3), mat = facadeMat(pick(tints), style);
    const mats = [mat, mat, roofMat, roofMat, mat, mat];
    add(at(boxGeo(w, h, d, 12, 14), mats, 0, h / 2, -d / 2), { block: true, parent });
    add(at(new THREE.BoxGeometry(w + 0.3, 0.4, d + 0.3), concrete, 0, h + 0.2, -d / 2), { parent }); // cornice
    if (h > 18 && r() < 0.5) { // set-back tower on top
      const tw = w * (0.5 + r() * 0.3), th = 4 + r() * 10, td = d * 0.6;
      add(at(boxGeo(tw, th, td, 12, 14), mats, (r() - 0.5) * (w - tw), h + th / 2, -d / 2 - 0.5), { parent });
    }
    add(at(new THREE.BoxGeometry(w, 0.3, 0.3), concrete, 0, 3.75, 0.1), { parent }); // ledge over the shops

    if (r() < 0.85) { // shopfront
      const sw = w - 0.8;
      const open = r() < 0.72;
      const m = open
        ? new THREE.MeshBasicMaterial({ map: pick(shops), color: 0xc8c8c8 })
        : std({ map: pick(shutters), roughness: 0.6, metalness: 0.4 });
      add(at(new THREE.BoxGeometry(sw, 3.4, 0.08), m, 0, 1.7, 0.02), { block: true, parent, shadow: false });
      if (open && r() < 0.6) {
        const aw = add(at(new THREE.BoxGeometry(sw, 0.08, 1.3), std({ map: pick(awnings), roughness: 0.8 }), 0, 3.45, 0.62), { parent });
        aw.rotation.x = 0.32;
      }
      if (r() < 0.55) {
        const sm = neonMat(pick(SIGNS), pick(NEON), false);
        add(at(new THREE.PlaneGeometry(Math.min(3.4, sw), 0.85), sm, 0, 4.4, 0.27), { parent, shadow: false });
        if (r() < 0.4) flick.push({ mat: sm, t: r() * 3, on: true });
      }
    }
    if (h > 11 && r() < 0.45) { // blade sign sticking out over the sidewalk
      const sm = neonMat(pick(BLADES), pick(NEON), true);
      const x = (r() < 0.5 ? -1 : 1) * (w / 2 - 0.7);
      const s = add(at(new THREE.PlaneGeometry(0.8, 3.2), sm, x, 6.8, 0.75), { parent, shadow: false });
      s.rotation.y = Math.PI / 2;
      add(at(new THREE.BoxGeometry(0.06, 3.3, 0.9), iron, x, 6.8, 0.75), { parent });
      if (r() < 0.35) flick.push({ mat: sm, t: r() * 3, on: true });
    }
    for (let i = Math.floor(r() * 4); i > 0; i--) { // window AC units
      const y = 5.2 + Math.floor(r() * Math.max(1, (h - 7) / 3.5)) * 3.5;
      add(at(new THREE.BoxGeometry(0.9, 0.55, 0.5), std({ color: 0xb8bcc2, roughness: 0.7 }), (r() - 0.5) * (w - 1.5), y, 0.25), { parent });
    }
    if (w > 6 && h > 12 && r() < 0.4) { // fire escape
      const x = (r() - 0.5) * (w - 3);
      for (let y = 4.6; y < h - 2; y += 3.5) {
        add(at(new THREE.BoxGeometry(2.6, 0.08, 1.0), iron, x, y, 0.5), { parent });
        add(at(new THREE.BoxGeometry(2.6, 0.05, 0.05), iron, x, y + 0.9, 1.0), { parent, shadow: false });
        for (const px of [-1.28, 0, 1.28]) add(at(new THREE.BoxGeometry(0.04, 0.9, 0.04), iron, x + px, y + 0.45, 1.0), { parent, shadow: false });
        const lad = add(at(new THREE.BoxGeometry(0.5, 3.9, 0.05), iron, x + 0.7, y + 1.75, 0.8), { parent, shadow: false });
        lad.rotation.z = 0.35;
      }
    }
    for (let i = 1 + Math.floor(r() * 3); i > 0; i--) { // rooftop clutter
      add(at(new THREE.BoxGeometry(1 + r(), 0.7 + r() * 0.6, 1 + r()), std({ color: 0x9a9ea6, roughness: 0.6, metalness: 0.3 }), (r() - 0.5) * (w - 2), h + 0.5, -1.5 - r() * (d - 3)), { parent });
    }
    if (r() < 0.22) waterTower(parent, (r() - 0.5) * (w - 3), h, -d / 2);
    if (r() < 0.3) antenna(parent, (r() - 0.5) * (w - 1), h, -d / 2 - 1);
  }

  const woodMat = std({ color: 0x6b4426, roughness: 0.9 });
  function waterTower(parent, x, y, z) {
    for (const [lx, lz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) add(at(new THREE.CylinderGeometry(0.07, 0.07, 1.6, 6), iron, x + lx, y + 0.8, z + lz), { parent });
    add(at(new THREE.CylinderGeometry(1.2, 1.2, 2.4, 16), woodMat, x, y + 2.8, z), { parent });
    add(at(new THREE.ConeGeometry(1.35, 0.9, 16), roofMat, x, y + 4.45, z), { parent });
  }
  function antenna(parent, x, y, z, hgt = 3) {
    add(at(new THREE.CylinderGeometry(0.04, 0.06, hgt, 6), iron, x, y + hgt / 2, z), { parent, shadow: false });
    const m = new THREE.MeshBasicMaterial({ color: 0xff2030 });
    parent.add(at(new THREE.SphereGeometry(0.12, 8, 6), m, x, y + hgt, z));
    blink.push({ mat: m, base: m.color.clone(), phase: r() * 2 });
  }

  const F = HALF; // inner face of the perimeter
  const sides = [
    { yaw: 0, pos: (u) => [u, -F], span: [-F - 8, F + 8] },
    { yaw: Math.PI, pos: (u) => [u, F], span: [-F - 8, F + 8] },
    { yaw: -Math.PI / 2, pos: (u) => [F, u], span: [-F, F] },
    { yaw: Math.PI / 2, pos: (u) => [-F, u], span: [-F, F] },
  ];
  for (const side of sides) {
    for (let u = side.span[0]; u < side.span[1] - 1;) {
      const w = Math.min(5 + r() * 6, side.span[1] - u);
      const b = new THREE.Group();
      const [x, z] = side.pos(u + w / 2);
      b.position.set(x, 0, z);
      b.rotation.y = side.yaw;
      group.add(b);
      building(b, w, 12 + r() * 14, 8 + r() * 4);
      u += w;
    }
  }

  // ---- distant skyline (no shadows, shared materials)
  const skyMats = [0, 1, 2].map((s) => { const m = facadeMat(0x4a4e5a, s); return [m, m, roofMat, roofMat, m, m]; });
  for (let i = 0; i < 70; i++) {
    const a = r() * Math.PI * 2, dist = 36 + r() * 44;
    const x = Math.cos(a) * dist, z = Math.sin(a) * dist;
    const w = 8 + r() * 10, d = 8 + r() * 10, h = 20 + r() * 50;
    if (Math.max(Math.abs(x), Math.abs(z)) - Math.max(w, d) / 2 < F + 13) continue;
    const m = at(boxGeo(w, h, d, 12, 14), pick(skyMats), x, h / 2, z);
    group.add(m);
    if (h > 50) antenna(group, x, h, z, 6);
  }

  // ---- moon
  const moon = at(new THREE.SphereGeometry(7, 24, 16), new THREE.MeshBasicMaterial({ color: 0xe8eeff, fog: false }), -90, 75, -150);
  group.add(moon);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex(128, 128, (g) => {
      const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grd.addColorStop(0, 'rgba(190,200,255,0.5)'); grd.addColorStop(1, 'rgba(190,200,255,0)');
      g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    }),
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  }));
  halo.position.copy(moon.position); halo.scale.setScalar(60);
  group.add(halo);

  // ---- overhead cables, some with string lights
  const cableMat = new THREE.LineBasicMaterial({ color: 0x0a0a0c });
  const bulbGeo = new THREE.SphereGeometry(0.09, 6, 4), bulbMat = new THREE.MeshBasicMaterial();
  for (let i = 0; i < 6; i++) {
    const alongZ = i % 2 === 0, o = (r() * 2 - 1) * 16, o2 = o + (r() - 0.5) * 8;
    const a = alongZ ? new THREE.Vector3(o, 9 + r() * 2, -F) : new THREE.Vector3(-F, 9 + r() * 2, o);
    const b = alongZ ? new THREE.Vector3(o2, 9 + r() * 2, F) : new THREE.Vector3(F, 9 + r() * 2, o2);
    const sag = 1.2 + r() * 1.2;
    const pts = Array.from({ length: 25 }, (_, k) => { const t = k / 24; return a.clone().lerp(b, t).setY(a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t)); });
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), cableMat));
    if (i < 4) {
      const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, 23);
      const col = new THREE.Color();
      for (let k = 1; k < 24; k++) {
        bulbs.setMatrixAt(k - 1, new THREE.Matrix4().makeTranslation(pts[k].x, pts[k].y - 0.12, pts[k].z));
        bulbs.setColorAt(k - 1, col.set(['#ffcf6b', '#ff5ad1', '#6be4ff', '#9bff8a'][k % 4]));
      }
      group.add(bulbs);
    }
  }

  // ---------------------------------------------------------------- gameplay props (same footprints as the old duel map)
  const brick = brickTex(r);
  const brickMat = std({ map: brick, roughness: 0.9 });
  const crateMat = std({ map: crateTex(r), roughness: 0.85 });
  const graffiti = [0, 1, 2, 3].map(() => std({ map: graffitiTex(r), roughness: 0.9 }));
  let gi = 0;

  // centre: brick kiosk with a lit billboard on top
  add(at(boxGeo(3, 4, 3, 1.4, 1.4), brickMat, 0, 2, 0), { block: true });
  solid(0, 0, 3, 4, 3);
  add(at(new THREE.BoxGeometry(3.02, 0.06, 3.02), trimBlue, 0, 3.97, 0), { shadow: false });
  for (const x of [-1.8, 1.8]) add(at(new THREE.CylinderGeometry(0.1, 0.1, 2.4, 8), iron, x, 5.2, 0));
  const board = add(at(new THREE.BoxGeometry(5.2, 2.5, 0.25), [iron, iron, iron, iron, new THREE.MeshBasicMaterial({ map: billboardTex() }), new THREE.MeshBasicMaterial({ map: billboardTex() })], 0, 7.2, 0), { block: true });
  board.castShadow = true;
  add(at(new THREE.BoxGeometry(5.3, 0.08, 0.5), new THREE.MeshBasicMaterial({ color: 0xffe9c0 }), 0, 5.92, 0), { shadow: false });

  function graffitiWall(x, z, w, h, d, trim) {
    add(at(new THREE.BoxGeometry(w, h, d), graffiti[gi++ % graffiti.length], x, h / 2, z), { block: true });
    solid(x, z, w, h, d);
    add(at(new THREE.BoxGeometry(w + 0.12, 0.12, d + 0.12), concrete, x, h - 0.06, z));
    add(at(new THREE.BoxGeometry(w + 0.14, 0.05, d + 0.14), trim, x, h + 0.02, z), { shadow: false });
  }
  function lampPillar(x, z) {
    add(at(boxGeo(1.4, 4, 1.4, 1.4, 1.4), brickMat, x, 2, z), { block: true });
    solid(x, z, 1.4, 4, 1.4);
    add(at(new THREE.BoxGeometry(1.6, 0.2, 1.6), concrete, x, 3.9, z));
    add(at(new THREE.BoxGeometry(0.45, 0.55, 0.45), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), x, 4.3, z), { shadow: false });
    const cap = add(at(new THREE.ConeGeometry(0.45, 0.35, 4), iron, x, 4.75, z));
    cap.rotation.y = Math.PI / 4;
    const l = new THREE.PointLight(0xffb470, 20, 14, 1.8);
    l.position.set(x, 4.9, z);
    group.add(l);
  }
  function dumpster(x, z, w, h, d) {
    const body = std({ color: pick([0x2f5d3a, 0x2a4a7a]), roughness: 0.55, metalness: 0.45 });
    add(at(new THREE.BoxGeometry(w, h - 0.15, d), body, x, h / 2 + 0.07, z), { block: true });
    solid(x, z, w, h, d);
    const lid = add(at(new THREE.BoxGeometry(w + 0.06, 0.06, d + 0.04), rubber, x, h + 0.02, z));
    lid.rotation.x = 0.07;
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(at(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 8), rubber, x + dx * (w / 2 - 0.15), 0.08, z + dz * (d / 2 - 0.15)), { shadow: false });
  }
  function crate(x, z, w, h, d, y0 = 0) {
    const m = add(at(new THREE.BoxGeometry(w, h, d), crateMat, x, y0 + h / 2, z), { block: true });
    m.rotation.y = (r() - 0.5) * 0.25; // a bit askew; the collider stays axis-aligned
    solid(x, z, w, h, d, y0);
  }
  const paints = [0xd23b3b, 0x2d6cdf, 0xf2c230, 0xdedede, 0x1e1e24, 0x3fa34d];
  function car(x, z, alongX) {
    const c = new THREE.Group();
    c.position.set(x, 0, z);
    c.rotation.y = (alongX ? Math.PI / 2 : 0) + (r() < 0.5 ? Math.PI : 0);
    group.add(c);
    const color = pick(paints);
    const paint = std({ color, roughness: 0.3, metalness: 0.5 });
    add(at(new THREE.BoxGeometry(1.9, 0.62, 4.2), paint, 0, 0.55, 0), { block: true, parent: c });
    add(at(new THREE.BoxGeometry(1.7, 0.58, 2.2), glass, 0, 1.15, 0), { block: true, parent: c });
    add(at(new THREE.BoxGeometry(1.74, 0.07, 2.0), paint, 0, 1.47, 0), { parent: c });
    if (color === 0xf2c230) add(at(new THREE.BoxGeometry(0.6, 0.2, 0.3), new THREE.MeshBasicMaterial({ color: 0xfff6c0 }), 0, 1.6, 0), { parent: c }); // taxi light
    const wheel = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 14);
    for (const [wx, wz] of [[-0.85, -1.35], [0.85, -1.35], [-0.85, 1.35], [0.85, 1.35]]) {
      const w = add(at(wheel, rubber, wx, 0.34, wz), { parent: c });
      w.rotation.z = Math.PI / 2;
    }
    for (const s of [-1, 1]) {
      add(at(new THREE.BoxGeometry(0.42, 0.13, 0.04), new THREE.MeshBasicMaterial({ color: 0xfff4d0 }), s * 0.6, 0.68, 2.11), { parent: c, shadow: false });
      const hz = new THREE.MeshBasicMaterial({ color: 0xff8a1c });
      add(at(new THREE.BoxGeometry(0.42, 0.13, 0.04), new THREE.MeshBasicMaterial({ color: 0xc0101a }), s * 0.6, 0.68, -2.11), { parent: c, shadow: false });
      add(at(new THREE.BoxGeometry(0.12, 0.1, 0.05), hz, s * 0.92, 0.68, 2.1), { parent: c, shadow: false });
      blink.push({ mat: hz, base: hz.color.clone(), phase: 0, period: 1, duty: 0.5 }); // hazard lights
    }
    const [fw, fd] = alongX ? [4.2, 1.9] : [1.9, 4.2];
    const [cw, cd] = alongX ? [2.2, 1.7] : [1.7, 2.2];
    solid(x, z, fw, 0.86, fd);
    solid(x, z, cw, 0.58, cd, 0.86);
  }
  function hydrant(x, z) {
    const red = std({ color: 0xc4161c, roughness: 0.5 });
    add(at(new THREE.CylinderGeometry(0.16, 0.2, 0.65, 10), red, x, 0.33, z));
    add(at(new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), red, x, 0.65, z));
    add(at(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 8), red, x, 0.45, z)).rotation.z = Math.PI / 2;
    solid(x, z, 0.4, 0.8, 0.4);
  }
  const bagMat = std({ color: 0x0e0e12, roughness: 0.25, metalness: 0.2 });
  function trashBags(x, z) {
    for (let i = 0; i < 3 + Math.floor(r() * 3); i++) {
      const b = add(at(new THREE.SphereGeometry(0.35, 10, 8), bagMat, x + (r() - 0.5) * 1.2, 0.25, z + (r() - 0.5) * 0.8));
      b.scale.set(1, 0.75 + r() * 0.3, 0.9);
    }
  }
  const coneMat = std({ color: 0xff6a1a, roughness: 0.6 });
  function cone(x, z) {
    add(at(new THREE.ConeGeometry(0.17, 0.55, 12), coneMat, x, 0.3, z));
    add(at(new THREE.BoxGeometry(0.4, 0.04, 0.4), coneMat, x, 0.02, z));
  }
  const puffTex = tex(64, 64, (g) => {
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,0.9)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  });
  function steamVent(x, z) {
    for (let i = 0; i < 10; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, color: 0xc8d0e0, transparent: true, depthWrite: false }));
      s.userData = { x, z, t: i / 10, dx: (r() - 0.5) * 0.8 };
      group.add(s);
      steam.push(s);
    }
  }

  // point-symmetric, exactly where the old cover was
  sym((s) => {
    graffitiWall(-7 * s, -8 * s, 5, 2.2, 0.7, s > 0 ? trimBlue : trimPink);
    graffitiWall(9 * s, -4 * s, 0.7, 2.2, 4, s > 0 ? trimBlue : trimPink);
    lampPillar(-13 * s, -3 * s);
    lampPillar(6 * s, -14 * s);
    dumpster(-3 * s, -11 * s, 1.6, 1, 1.6);
    crate(4 * s, -5 * s, 1.4, 1, 1.4);
    crate(13 * s, -13 * s, 1.8, 1, 1.8);
    crate(13.3 * s, -13.3 * s, 1.1, 0.8, 1.1, 1);
    // new edge dressing, kept out of the main lanes
    car(-16.3 * s, -7 * s, false);
    car(7.5 * s, 16.4 * s, true);
    hydrant(-18.3 * s, 11 * s);
    trashBags(17.5 * s, -18.8 * s);
    trashBags(-10 * s, -19 * s);
    steamVent(2.5 * s, -12.5 * s);
  });
  cone(2.9, -11.7); cone(2.0, -11.6); cone(-2.9, 11.7);

  // ---- rain
  const N = 1400, RAIN_H = 22, W = HALF + 4;
  const rain = new Float32Array(N * 6);
  const wind = [0.9, -24, 0.4], LEN = 0.035;
  for (let i = 0; i < N; i++) {
    const x = (r() * 2 - 1) * W, y = r() * RAIN_H, z = (r() * 2 - 1) * W;
    rain.set([x, y, z, x - wind[0] * LEN, y - wind[1] * LEN, z - wind[2] * LEN], i * 6);
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rain, 3));
  const rainLines = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0x9fb4d8, transparent: true, opacity: 0.3, depthWrite: false }));
  rainLines.frustumCulled = false;
  group.add(rainLines);

  function update(dt) {
    time += dt;
    for (let i = 0; i < N * 6; i += 6) {
      for (let k = 0; k < 3; k++) { rain[i + k] += wind[k] * dt; rain[i + 3 + k] += wind[k] * dt; }
      if (rain[i + 4] < 0) {
        const x = (Math.random() * 2 - 1) * W, z = (Math.random() * 2 - 1) * W;
        rain.set([x, RAIN_H, z, x - wind[0] * LEN, RAIN_H - wind[1] * LEN, z - wind[2] * LEN], i);
      }
    }
    rainGeo.attributes.position.needsUpdate = true;
    for (const f of flick) { // neon: mostly on, with stuttering dropouts
      f.t -= dt;
      if (f.t <= 0) {
        f.on = !f.on;
        f.t = f.on ? (Math.random() < 0.35 ? 0.04 + Math.random() * 0.1 : 1 + Math.random() * 5) : 0.03 + Math.random() * 0.12;
      }
      f.mat.color.setScalar(f.on ? 1 : 0.12);
    }
    for (const b of blink) b.mat.color.copy(b.base).multiplyScalar(((time + b.phase) % (b.period || 1.8)) < (b.duty || 0.25) ? 1 : 0.12);
    for (const s of steam) {
      const u = s.userData;
      u.t = (u.t + dt * 0.35) % 1;
      s.position.set(u.x + u.dx * u.t, 0.1 + u.t * 3.2, u.z + u.dx * 0.5 * u.t);
      s.scale.setScalar(0.4 + u.t * 2.2);
      s.material.opacity = Math.sin(u.t * Math.PI) * 0.22;
    }
  }

  return update;
}
