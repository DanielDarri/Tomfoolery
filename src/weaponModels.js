import * as THREE from 'three';

// All weapon models point down -Z with the grip at the origin.
const MSM = (o) => new THREE.MeshStandardMaterial(o);
const M = {
  steel: MSM({ color: 0xdfe5ee, metalness: 0.9, roughness: 0.22 }),
  gold: MSM({ color: 0xd4a637, metalness: 0.85, roughness: 0.3 }),
  leather: MSM({ color: 0x4a2c1a, roughness: 0.85 }),
  gun: MSM({ color: 0x2a2d34, metalness: 0.6, roughness: 0.4 }),
  gunLight: MSM({ color: 0x555b68, metalness: 0.5, roughness: 0.45 }),
  wood: MSM({ color: 0x6b4423, roughness: 0.7 }),
  batWood: MSM({ color: 0xc8955a, roughness: 0.55 }),
  lens: MSM({ color: 0x113355, emissive: 0x2288ff, emissiveIntensity: 1.5 }),
  glove: MSM({ color: 0xb8352a, roughness: 0.6 }),
  skin: MSM({ color: 0xd9a47e, roughness: 0.7 }),
  sleeve: MSM({ color: 0x2b3a67, roughness: 0.8 }),
  edge: new THREE.MeshBasicMaterial({ color: 0x9fe8ff }),
  flash: new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
};
export const MATERIALS = M;

/** Seamless diagonal two-color stripes (candy cane, gift wrap, bark). */
function stripeTex(a, b, rx, ry, width = 16) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = a;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = b;
  for (let i = -64; i < 128; i += 32) {
    g.beginPath();
    g.moveTo(i, 0); g.lineTo(i + width, 0); g.lineTo(i + width + 64, 64); g.lineTo(i + 64, 64);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const WHITE = 0xffffff, XRED = 0xc4161c, XGREEN = 0x1f8a3c;
// Material overrides per weapon skin (built lazily, then cached)
const SKIN_MATS = {
  candy: () => ({
    steel: MSM({ map: stripeTex('#ffffff', '#d6202c', 2, 6), roughness: 0.3, metalness: 0.05 }),
    gold: MSM({ color: XGREEN, roughness: 0.4, metalness: 0.3 }),
    leather: MSM({ color: XRED, roughness: 0.6 }),
  }),
  gingerbread: () => ({
    glove: MSM({ color: 0xa0612e, roughness: 0.95 }),
    leather: MSM({ color: WHITE, roughness: 0.7 }),
  }),
  nutcracker: () => ({
    gun: MSM({ color: 0xb3202a, metalness: 0.35, roughness: 0.3 }),
    gunLight: MSM({ color: 0xd4a637, metalness: 0.85, roughness: 0.25 }),
  }),
  frost: () => ({
    gun: MSM({ color: 0xdcecff, metalness: 0.1, roughness: 0.12 }),
    gunLight: MSM({ color: 0x9cc9ff, metalness: 0.3, roughness: 0.15 }),
    wood: MSM({ color: 0xbfe0ff, roughness: 0.2, emissive: 0x1a3a60, emissiveIntensity: 0.4 }),
    lens: MSM({ color: 0x66ddff, emissive: 0x88eeff, emissiveIntensity: 2 }),
  }),
  santa: () => ({
    gunLight: MSM({ color: XRED, roughness: 0.5, metalness: 0.2 }),
    steel: MSM({ color: WHITE, roughness: 1 }),
    wood: MSM({ map: stripeTex('#ffffff', '#c4161c', 3, 6), roughness: 0.5 }),
  }),
  present: () => ({
    gun: MSM({ color: XGREEN, metalness: 0.3, roughness: 0.35 }),
    gunLight: MSM({ color: 0xd4a637, metalness: 0.85, roughness: 0.25 }),
    wood: MSM({ map: stripeTex('#c4161c', '#f2c94c', 2, 2, 8), roughness: 0.5 }),
  }),
  yule: () => ({
    batWood: MSM({ map: stripeTex('#5a3418', '#7a4a26', 3, 4, 10), roughness: 0.95 }),
    leather: MSM({ color: XRED, roughness: 0.6 }),
  }),
};
const matCache = {};
function mats(skin) {
  if (!skin || !SKIN_MATS[skin]) return M;
  return (matCache[skin] ||= { ...M, ...SKIN_MATS[skin]() });
}
const holly = MSM({ color: 0x1b7a30, roughness: 0.6 });
const berry = MSM({ color: 0xe0161c, roughness: 0.3, emissive: 0x400000 });
const snow = MSM({ color: WHITE, roughness: 1 });

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}
const box = (w, h, d, mat, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
const ball = (r, mat, x, y, z) => mesh(new THREE.SphereGeometry(r, 10, 8), mat, x, y, z);
function cylZ(rt, rb, len, mat, x, y, z, seg = 12) {
  const m = mesh(new THREE.CylinderGeometry(rt, rb, len, seg), mat, x, y, z);
  m.rotation.x = Math.PI / 2;
  return m;
}

/** Sprig of holly: two leaves and three berries, centered at (x, y, z). */
function addHolly(g, x, y, z, s = 1) {
  const sprig = new THREE.Group();
  const l1 = box(0.07, 0.008, 0.03, holly, -0.03, 0, 0); l1.rotation.y = 0.5;
  const l2 = box(0.07, 0.008, 0.03, holly, 0.03, 0, 0); l2.rotation.y = -0.5;
  sprig.add(l1, l2, ball(0.013, berry, 0, 0.01, -0.01), ball(0.013, berry, 0.015, 0.01, 0.008), ball(0.013, berry, -0.015, 0.01, 0.008));
  sprig.position.set(x, y, z);
  sprig.scale.setScalar(s);
  g.add(sprig);
}

/** Gift bow: two loops and a knot. */
function addBow(g, x, y, z, s = 1) {
  const bow = new THREE.Group();
  const gold = M.gold;
  const a = mesh(new THREE.TorusGeometry(0.035, 0.012, 6, 12), gold, -0.035, 0, 0);
  const b = mesh(new THREE.TorusGeometry(0.035, 0.012, 6, 12), gold, 0.035, 0, 0);
  a.rotation.set(0, 0, 0.5); b.rotation.set(0, 0, -0.5);
  bow.add(a, b, ball(0.02, gold, 0, 0, 0));
  bow.position.set(x, y, z);
  bow.scale.setScalar(s);
  g.add(bow);
}

function addMuzzle(g, x, y, z, size = 0.06) {
  const muzzle = new THREE.Object3D();
  muzzle.position.set(x, y, z);
  g.add(muzzle);
  const flash = new THREE.Mesh(new THREE.OctahedronGeometry(size, 0), M.flash);
  flash.visible = false;
  muzzle.add(flash);
  g.userData.muzzle = muzzle;
  g.userData.flash = flash;
}

export function makeSword(skin) {
  const S = mats(skin);
  const g = new THREE.Group();
  g.add(cylZ(0.022, 0.026, 0.2, S.leather, 0, 0, 0));
  g.add(mesh(new THREE.SphereGeometry(0.035, 10, 8), S.gold, 0, 0, 0.11));
  g.add(box(0.26, 0.035, 0.05, S.gold, 0, 0, -0.11));
  g.add(box(0.06, 0.012, 0.85, S.steel, 0, 0, -0.56));
  const edge = M.edge.clone(); // per-instance so Blade Fury can recolor one sword
  g.add(box(0.012, 0.016, 0.8, edge, 0, 0, -0.55));
  g.userData.edge = edge;
  const tip = mesh(new THREE.ConeGeometry(0.042, 0.12, 4), S.steel, 0, 0, -1.04);
  tip.rotation.x = -Math.PI / 2;
  tip.scale.set(1, 1, 0.25);
  g.add(tip);
  if (skin === 'candy') {
    g.add(ball(0.03, M.gold, 0, -0.04, 0.12)); // jingle bell on the pommel
    addHolly(g, 0, 0.025, -0.11, 0.9);
  }
  addMuzzle(g, 0, 0, -0.9);
  return g;
}

export function makePistol(skin) {
  const S = mats(skin);
  const g = new THREE.Group();
  g.add(box(0.06, 0.065, 0.28, S.gun, 0, 0.05, -0.1));
  g.add(box(0.055, 0.035, 0.22, S.gunLight, 0, 0.005, -0.08));
  const grip = box(0.05, 0.14, 0.07, skin === 'nutcracker' ? M.gun : S.gun, 0, -0.06, 0.01);
  grip.rotation.x = -0.2;
  g.add(grip);
  g.add(cylZ(0.014, 0.014, 0.04, S.gunLight, 0, 0.05, -0.25, 8));
  g.add(box(0.012, 0.018, 0.012, S.gunLight, 0, 0.09, -0.22));
  if (skin === 'nutcracker') {
    // gold braid along the slide and a plume-style sight
    g.add(box(0.062, 0.008, 0.26, M.gold, 0, 0.07, -0.1));
    g.add(box(0.062, 0.008, 0.26, M.gold, 0, 0.03, -0.1));
  }
  addMuzzle(g, 0, 0.05, -0.28, 0.05);
  return g;
}

export function makeSniper(skin) {
  const S = mats(skin);
  const g = new THREE.Group();
  g.add(box(0.06, 0.09, 0.55, S.gun, 0, 0, -0.15));
  g.add(box(0.05, 0.12, 0.32, S.wood, 0, -0.02, 0.27));
  g.add(cylZ(0.016, 0.022, 0.75, S.gunLight, 0, 0.015, -0.8));
  g.add(cylZ(0.032, 0.032, 0.32, S.gun, 0, 0.1, -0.15));
  g.add(cylZ(0.04, 0.034, 0.05, S.gun, 0, 0.1, -0.33));
  g.add(cylZ(0.033, 0.033, 0.01, S.lens, 0, 0.1, -0.36));
  const grip = box(0.045, 0.12, 0.06, S.wood, 0, -0.09, 0.03);
  grip.rotation.x = -0.25;
  g.add(grip);
  g.add(box(0.07, 0.02, 0.05, S.gunLight, 0.04, 0.04, 0.0));
  if (skin === 'frost') {
    // icicles hanging under the barrel, snow on top of the scope
    for (let i = 0; i < 5; i++) {
      const ic = mesh(new THREE.ConeGeometry(0.008, 0.05 + (i % 2) * 0.03, 5), S.gunLight, 0, -0.02 - (i % 2) * 0.015, -0.5 - i * 0.12);
      ic.rotation.x = Math.PI;
      g.add(ic);
    }
    g.add(box(0.05, 0.015, 0.28, snow, 0, 0.135, -0.15));
  }
  addMuzzle(g, 0, 0.015, -1.2, 0.09);
  return g;
}

export function makeShotgun(skin) {
  const S = mats(skin);
  const g = new THREE.Group();
  g.add(box(0.075, 0.1, 0.34, S.gun, 0, 0, -0.08));                 // receiver
  g.add(cylZ(0.024, 0.024, 0.7, S.gunLight, 0, 0.03, -0.58));       // barrel
  g.add(cylZ(0.018, 0.018, 0.6, S.gun, 0, -0.02, -0.52, 8));        // mag tube
  const pump = cylZ(0.034, 0.034, 0.2, S.wood, 0, -0.02, -0.4);     // pump grip
  g.add(pump);
  g.userData.pump = pump;
  g.userData.pumpZ = pump.position.z;
  g.add(box(0.06, 0.13, 0.34, S.wood, 0, -0.04, 0.25));             // stock
  const grip = box(0.05, 0.12, 0.06, S.wood, 0, -0.09, 0.05);
  grip.rotation.x = -0.3;
  g.add(grip);
  g.add(box(0.012, 0.02, 0.012, M.gold, 0, 0.065, -0.9));           // bead sight
  if (skin === 'present') {
    g.add(box(0.08, 0.105, 0.02, M.gold, 0, 0, -0.08));             // ribbon around the receiver
    g.add(box(0.065, 0.135, 0.02, M.gold, 0, -0.04, 0.25));          // ribbon around the stock
    addBow(g, 0, 0.04, 0.25, 0.9);
    const bell = ball(0.022, M.gold, 0.04, -0.06, -0.3);
    g.add(bell);
  }
  addMuzzle(g, 0, 0.03, -0.95, 0.11);
  return g;
}

export function makeHammer(skin) {
  const S = mats(skin);
  const g = new THREE.Group();
  g.add(cylZ(0.026, 0.03, 0.82, S.wood, 0, 0, -0.3));          // haft
  g.add(cylZ(0.034, 0.034, 0.16, S.leather, 0, 0, 0.02));       // grip wrap
  g.add(mesh(new THREE.SphereGeometry(0.04, 10, 8), S.gold, 0, 0, 0.12));
  g.add(box(0.36, 0.2, 0.2, S.gunLight, 0, 0, -0.74));          // head
  g.add(box(0.06, 0.24, 0.24, S.steel, 0.2, 0, -0.74));         // striking faces
  g.add(box(0.06, 0.24, 0.24, S.steel, -0.2, 0, -0.74));
  g.add(box(0.38, 0.05, 0.22, S.gold, 0, 0, -0.74));            // band
  const edge = M.edge.clone(); // per-instance so Juggernaut can recolor it
  g.add(box(0.012, 0.21, 0.21, edge, 0.234, 0, -0.74));
  g.add(box(0.012, 0.21, 0.21, edge, -0.234, 0, -0.74));
  g.userData.edge = edge;
  if (skin === 'santa') {
    g.add(ball(0.05, snow, 0, 0.13, -0.74)); // pompom on top of the head
    addHolly(g, 0, 0.1, -0.62, 1.2);
  }
  addMuzzle(g, 0, 0, -0.74, 0.001);
  return g;
}

export function makeBat(skin) {
  const S = mats(skin);
  const g = new THREE.Group();
  g.add(mesh(new THREE.SphereGeometry(0.034, 10, 8), S.batWood, 0, 0, 0.13)); // knob
  g.add(cylZ(0.022, 0.024, 0.26, S.leather, 0, 0, 0));                         // taped handle
  g.add(cylZ(0.024, 0.05, 0.42, S.batWood, 0, 0, -0.33));                       // taper
  g.add(cylZ(0.05, 0.056, 0.28, S.batWood, 0, 0, -0.68));                       // barrel
  const cap = mesh(new THREE.SphereGeometry(0.056, 12, 8), S.batWood, 0, 0, -0.82);
  cap.scale.set(1, 1, 0.4);
  g.add(cap);
  if (skin === 'yule') {
    const top = mesh(new THREE.SphereGeometry(0.058, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), snow, 0, 0, -0.82);
    top.rotation.x = -Math.PI / 2;
    top.scale.set(1, 0.45, 1);
    g.add(top); // snow on the end of the log
    addHolly(g, 0, 0.055, -0.6, 1.3);
    // little stumps of cut branches
    g.add(cylZ(0.016, 0.02, 0.05, S.batWood, 0.05, 0, -0.45));
  } else {
    g.add(box(0.008, 0.106, 0.04, M.gunLight, 0, 0, -0.6)); // stripe
  }
  const edge = M.edge.clone();
  g.userData.edge = edge;
  addMuzzle(g, 0, 0, -0.7, 0.001);
  return g;
}

export function makeFist(viewmodel = false, skin = null, sleeve = 0x2b3a67, cuff = null) {
  const S = mats(skin);
  const g = new THREE.Group();
  g.add(box(0.11, 0.1, 0.12, S.glove, 0, 0, 0));
  g.add(box(0.115, 0.04, 0.03, S.glove, 0, 0.02, -0.065));
  g.add(box(0.09, 0.06, 0.03, S.glove, 0.04, -0.03, -0.03));
  g.add(box(0.1, 0.09, 0.05, S.leather, 0, 0, 0.08));
  if (skin === 'gingerbread') {
    // icing zig-zag on the knuckles and a gumdrop button
    for (let i = 0; i < 4; i++) {
      const z = box(0.03, 0.008, 0.008, snow, -0.04 + i * 0.027, 0.052, -0.04);
      z.rotation.y = i % 2 ? 0.6 : -0.6;
      g.add(z);
    }
    g.add(ball(0.014, berry, 0, 0.055, 0.02));
  }
  if (viewmodel) {
    g.add(box(0.085, 0.085, 0.4, sleeveMat(sleeve), 0, -0.01, 0.3));
    if (cuff != null) g.add(box(0.095, 0.095, 0.05, sleeveMat(cuff), 0, -0.01, 0.12));
  }
  addMuzzle(g, 0, 0, -0.08, 0.001);
  return g;
}

const sleeveCache = {};
function sleeveMat(hex) {
  return (sleeveCache[hex] ||= MSM({ color: hex, roughness: 0.85 }));
}

/** First-person hand + forearm, sleeve colored by the skin. */
export function makeHand(sleeve = 0x2b3a67, cuff = null) {
  const g = new THREE.Group();
  g.add(box(0.075, 0.09, 0.1, M.skin, 0, -0.04, 0.03));
  const arm = box(0.085, 0.085, 0.45, sleeveMat(sleeve), 0.02, -0.08, 0.28);
  arm.rotation.x = 0.25;
  g.add(arm);
  if (cuff != null) {
    const c = box(0.1, 0.1, 0.06, sleeveMat(cuff), 0.02, -0.065, 0.1);
    c.rotation.x = 0.25;
    g.add(c);
  }
  return g;
}

export function makeWeapon(id, skin = null) {
  switch (id) {
    case 'sword': return makeSword(skin);
    case 'pistol': return makePistol(skin);
    case 'sniper': return makeSniper(skin);
    case 'hammer': return makeHammer(skin);
    case 'shotgun': return makeShotgun(skin);
    case 'bat': return makeBat(skin);
    default: return makeFist(false, skin);
  }
}
