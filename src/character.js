import * as THREE from 'three';
import { makeWeapon, makeFist } from './weaponModels.js';
import { DEFAULT_SKIN } from './skins.js';

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - (1 - t) * (1 - t);

/** Humanoid opponent built from boxes. Faces -Z; group origin is at the feet. */
export function createCharacter(color) {
  const baseColor = color;
  const suit = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d2130, roughness: 0.7 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xff5533, emissiveIntensity: 2.5 });

  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const legL = new THREE.Group(); legL.position.set(-0.13, 0.8, 0);
  legL.add(box(0.2, 0.8, 0.22, dark, 0, -0.4, 0));
  const legR = new THREE.Group(); legR.position.set(0.13, 0.8, 0);
  legR.add(box(0.2, 0.8, 0.22, dark, 0, -0.4, 0));
  body.add(legL, legR);

  body.add(box(0.56, 0.6, 0.32, suit, 0, 1.1, 0));
  body.add(box(0.58, 0.08, 0.34, dark, 0, 0.82, 0));
  body.add(box(0.2, 0.1, 0.2, dark, 0, 1.43, 0));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 16), suit);
  head.position.y = 1.62;
  head.castShadow = true;
  body.add(head);
  body.add(box(0.34, 0.09, 0.12, visorMat, 0, 1.65, -0.17));

  function makeArm(side) {
    const arm = new THREE.Group();
    arm.position.set(0.37 * side, 1.33, 0);
    arm.add(box(0.2, 0.14, 0.24, suit, 0, 0.02, 0));
    arm.add(box(0.14, 0.58, 0.14, suit, 0, -0.3, 0));
    arm.add(box(0.12, 0.12, 0.12, dark, 0, -0.6, 0));
    const holder = new THREE.Group();
    holder.position.set(0, -0.62, 0);
    holder.rotation.x = -Math.PI / 2;
    arm.add(holder);
    body.add(arm);
    return { arm, holder };
  }
  const R = makeArm(1);
  const L = makeArm(-1);

  // weapon models are built on demand, one per (weapon, skin) pair
  const weapons = {};
  const gloves = {};
  function weaponModel(id, ws) {
    const key = `${id}:${ws || ''}`;
    if (!weapons[key]) {
      const w = id === 'none' ? new THREE.Group() : id === 'fists' ? makeFist(false, ws) : makeWeapon(id, ws);
      w.visible = false;
      R.holder.add(w);
      weapons[key] = w;
    }
    return weapons[key];
  }
  function gloveModel(ws) {
    const key = ws || '';
    if (!gloves[key]) {
      gloves[key] = makeFist(false, ws);
      gloves[key].visible = false;
      L.holder.add(gloves[key]);
    }
    return gloves[key];
  }
  let skin = DEFAULT_SKIN;
  let weaponObj = null, gloveObj = null;

  // festive outfits, built on demand
  const outfits = {};
  let outfitObj = null;

  // status effect visuals
  const bubbleMat = new THREE.MeshBasicMaterial({
    color: 0x66f0ff, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(1.05, 24, 16), bubbleMat);
  bubble.position.y = 1.0;
  bubble.visible = false;
  body.add(bubble);
  const stunRing = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 6, 24), new THREE.MeshBasicMaterial({ color: 0xffdd33 }));
  stunRing.rotation.x = Math.PI / 2;
  stunRing.position.y = 2.05;
  stunRing.visible = false;
  body.add(stunRing);
  const ghost = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.38, 1.1, 4, 12),
    new THREE.MeshBasicMaterial({ color: 0xff2244, transparent: true, opacity: 0.4, depthTest: false, depthWrite: false }),
  );
  ghost.position.y = 0.95;
  ghost.renderOrder = 999;
  ghost.visible = false;
  body.add(ghost);

  let current = 'sword';
  function showWeapon() {
    if (weaponObj) weaponObj.visible = false;
    if (gloveObj) gloveObj.visible = false;
    weaponObj = weaponModel(current, skin.weapon);
    weaponObj.visible = true;
    gloveObj = current === 'fists' ? gloveModel(skin.weapon) : null;
    if (gloveObj) gloveObj.visible = true;
  }
  let phase = 0;
  let kick = 0;
  let flashT = 0;
  let hitFlash = 0;
  let deathT = -1;
  let melee = null; // {stage, t, dur}

  const api = {
    group,
    setWeapon(id) {
      current = id;
      showWeapon();
    },
    /** Apply a skin from skins.js (body color, outfit, weapon look). */
    setSkin(s) {
      skin = s || DEFAULT_SKIN;
      suit.color.set(skin.suit ?? baseColor);
      if (outfitObj) outfitObj.visible = false;
      outfitObj = null;
      if (skin.outfit) {
        outfitObj = outfits[skin.outfit] ||= buildOutfit(skin.outfit, body);
        outfitObj.visible = true;
      }
      showWeapon();
    },
    reset() {
      body.rotation.set(0, 0, 0);
      body.position.set(0, 0, 0);
      deathT = -1;
      melee = null;
      kick = 0;
      hitFlash = 0;
      suit.emissive.setRGB(0, 0, 0);
    },
    windup(dur) { melee = { stage: 'windup', t: 0, dur }; },
    recoil() {
      kick = 1;
      flashT = 0.05;
    },
    flash() { hitFlash = 1; },
    setStatus(s) {
      bubble.visible = !!(s.shield || s.deflect);
      bubbleMat.color.set(s.deflect ? 0x66f0ff : 0xffb347);
      stunRing.visible = !!s.stun;
      ghost.visible = !!s.reveal;
      weaponObj?.userData.edge?.color.set(s.fury || s.jugg ? 0xff3322 : 0x9fe8ff);
      visorMat.emissive.set(s.ult ? 0xffd000 : 0xff5533);
    },
    die() { deathT = 0; },
    getMuzzle(out) {
      group.updateMatrixWorld(true);
      const m = weaponObj?.userData.muzzle;
      return m ? m.getWorldPosition(out) : out.set(group.position.x, group.position.y + 1.3, group.position.z);
    },
    update(dt, o) {
      const type = o.type;
      // legs
      phase += dt * o.speed * 1.7;
      const walk = Math.sin(phase) * Math.min(1, o.speed / 4) * 0.7;
      legL.rotation.x = walk;
      legR.rotation.x = -walk;

      stunRing.rotation.z += dt * 5;
      bubble.scale.setScalar(1 + Math.sin(performance.now() / 120) * 0.03);
      kick *= Math.exp(-dt * 10);
      flashT -= dt;
      const fl = weaponObj?.userData.flash;
      if (fl) fl.visible = flashT > 0;

      hitFlash = Math.max(0, hitFlash - dt * 5);
      suit.emissive.setRGB(hitFlash * 0.9, hitFlash * 0.1, hitFlash * 0.1);

      let rx, lx, rz = 0, lz = 0;
      if (type === 'gun') {
        rx = Math.PI / 2 + o.pitch + 0.35 * kick;
        if (current === 'sniper' || current === 'shotgun') { lx = Math.PI / 2 + o.pitch - 0.1; lz = 0.55; rz = -0.05; }
        else { lx = 0.15 - walk * 0.5; }
      } else {
        const isFists = current === 'fists';
        const isHammer = current === 'hammer';
        const idle = isFists ? 1.2 : isHammer ? 0.6 : 0.8;
        const up = isFists ? 0.7 : isHammer ? 3.2 : 2.9;
        const hit = isFists ? 1.7 : isHammer ? 0.9 : 0.35;
        rx = idle;
        if (melee) {
          melee.t += dt;
          if (melee.stage === 'windup') {
            rx = lerp(idle, up, easeOut(Math.min(1, melee.t / melee.dur)));
            if (melee.t >= melee.dur) melee = { stage: 'swing', t: 0, dur: isHammer ? 0.12 : 0.14 };
          } else if (melee.stage === 'swing') {
            rx = lerp(up, hit, easeOut(Math.min(1, melee.t / melee.dur)));
            if (melee.t >= melee.dur) melee = { stage: 'recover', t: 0, dur: isHammer ? 0.45 : 0.25 };
          } else {
            rx = lerp(hit, idle, Math.min(1, melee.t / melee.dur));
            if (melee.t >= melee.dur) melee = null;
          }
        }
        if (isFists) { lx = 1.2 - walk * 0.2; rz = 0.3; lz = -0.3; }
        else if (isHammer) { lx = rx * 0.85; lz = -0.35; rz = 0.2; }
        else { lx = 0.2 - walk * 0.5; }
      }
      R.arm.rotation.set(rx, 0, rz);
      L.arm.rotation.set(lx, 0, lz);

      // death fall
      if (deathT >= 0) {
        deathT += dt;
        const f = Math.min(1, deathT / 0.6);
        body.rotation.x = (Math.PI / 2) * (f * f);
      }
    },
  };
  api.setWeapon('sword');
  return api;
}

// ---------------------------------------------------------------- Christmas outfits
const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });
const OM = {
  red: mat(0xc4161c), white: mat(0xffffff, { roughness: 1 }), green: mat(0x1f8a3c), gold: mat(0xd4a637, { metalness: 0.8, roughness: 0.3 }),
  black: mat(0x15161a, { roughness: 0.5 }), orange: mat(0xff7a1a), brown: mat(0x5a3418), skin: mat(0xd9a47e),
  glowRed: mat(0xff2020, { emissive: 0xff1010, emissiveIntensity: 2.2 }),
  icing: mat(0xffffff, { roughness: 0.4 }),
};
function part(geo, m, x, y, z, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  o.castShadow = true;
  return o;
}
const cyl = (rt, rb, h, seg = 16) => new THREE.CylinderGeometry(rt, rb, h, seg);
const sph = (r) => new THREE.SphereGeometry(r, 14, 10);
const cone = (r, h) => new THREE.ConeGeometry(r, h, 16);
const bx = (w, h, d) => new THREE.BoxGeometry(w, h, d);

function star(r) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    i ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false });
  g.center();
  return g;
}

/** Accessories per outfit, added to the body group (character faces -Z, head center at y 1.62). */
function buildOutfit(kind, body) {
  const g = new THREE.Group();
  const add = (...o) => g.add(...o);
  switch (kind) {
    case 'elf':
      add(part(cyl(0.25, 0.25, 0.07), OM.red, 0, 1.8, 0));
      add(part(cone(0.22, 0.6), OM.green, 0, 2.1, 0.12, 0.45));
      add(part(sph(0.05), OM.gold, 0, 2.33, 0.26));
      add(part(cone(0.05, 0.16), OM.skin, 0.25, 1.66, 0, 0, 0, -1.2));
      add(part(cone(0.05, 0.16), OM.skin, -0.25, 1.66, 0, 0, 0, 1.2));
      add(part(bx(0.6, 0.1, 0.36), OM.red, 0, 0.84, 0)); // belt
      add(part(bx(0.1, 0.08, 0.02), OM.gold, 0, 0.84, -0.185));
      break;
    case 'gingerbread':
      add(part(sph(0.045), OM.red, 0, 1.28, -0.17));
      add(part(sph(0.045), OM.green, 0, 1.12, -0.17));
      add(part(sph(0.045), OM.white, 0, 0.96, -0.17));
      add(part(new THREE.TorusGeometry(0.09, 0.015, 6, 16, Math.PI), OM.icing, 0, 1.55, -0.2, 0, 0, Math.PI)); // smile
      for (const y of [1.36, 0.86]) {
        for (let i = 0; i < 6; i++) {
          add(part(bx(0.1, 0.02, 0.02), OM.icing, -0.25 + i * 0.1, y, -0.17, 0, 0, i % 2 ? 0.5 : -0.5));
        }
      }
      break;
    case 'nutcracker':
      add(part(cyl(0.21, 0.2, 0.46), OM.black, 0, 2.0, 0));
      add(part(cyl(0.215, 0.215, 0.06), OM.gold, 0, 1.82, 0));
      add(part(cyl(0.215, 0.215, 0.03), OM.gold, 0, 2.2, 0));
      add(part(sph(0.07), OM.red, 0, 2.27, -0.12));
      add(part(bx(0.3, 0.14, 0.12), OM.white, 0, 1.45, -0.15)); // beard
      add(part(bx(0.6, 0.1, 0.36), OM.gold, 0, 0.84, 0));
      add(part(bx(0.16, 0.06, 0.24), OM.gold, 0.36, 1.43, 0)); // epaulettes
      add(part(bx(0.16, 0.06, 0.24), OM.gold, -0.36, 1.43, 0));
      for (const y of [1.28, 1.14, 1.0]) add(part(sph(0.025), OM.gold, 0, y, -0.165));
      break;
    case 'snowman':
      add(part(cyl(0.32, 0.32, 0.03), OM.black, 0, 1.82, 0));
      add(part(cyl(0.18, 0.18, 0.34), OM.black, 0, 2.0, 0));
      add(part(cyl(0.185, 0.185, 0.06), OM.red, 0, 1.87, 0));
      add(part(cone(0.04, 0.22), OM.orange, 0, 1.56, -0.3, -Math.PI / 2));
      add(part(new THREE.TorusGeometry(0.16, 0.05, 8, 18), OM.red, 0, 1.43, 0, Math.PI / 2));
      add(part(bx(0.1, 0.35, 0.03), OM.red, 0.12, 1.25, -0.18, 0, 0, 0.15)); // scarf tail
      for (const y of [1.25, 1.08, 0.92]) add(part(sph(0.035), OM.black, 0, y, -0.17));
      break;
    case 'santa':
      add(part(cyl(0.26, 0.26, 0.09), OM.white, 0, 1.8, 0));
      add(part(cone(0.23, 0.45), OM.red, 0, 2.05, 0.08, 0.4));
      add(part(sph(0.07), OM.white, 0, 2.22, 0.2));
      { const beard = part(sph(0.21), OM.white, 0, 1.47, -0.1); beard.scale.set(1, 0.95, 0.7); add(beard); }
      add(part(bx(0.6, 0.1, 0.36), OM.black, 0, 0.84, 0));
      add(part(bx(0.14, 0.1, 0.02), OM.gold, 0, 0.84, -0.185));
      add(part(bx(0.08, 0.6, 0.02), OM.white, 0, 1.1, -0.165)); // fur trim down the front
      break;
    case 'reindeer':
      for (const s of [1, -1]) {
        add(part(cyl(0.025, 0.03, 0.42, 8), OM.brown, 0.13 * s, 2.0, 0.02, 0, 0, -0.35 * s));
        add(part(cyl(0.02, 0.025, 0.2, 8), OM.brown, 0.24 * s, 2.06, 0.02, 0, 0, -1.1 * s));
        add(part(cyl(0.02, 0.025, 0.18, 8), OM.brown, 0.17 * s, 2.15, -0.06, 0.6, 0, -0.2 * s));
        add(part(cone(0.06, 0.14), mat(0x7a4a26), 0.25 * s, 1.74, 0.02, 0, 0, -1.3 * s));
      }
      add(part(sph(0.065), OM.glowRed, 0, 1.56, -0.25));
      add(part(new THREE.TorusGeometry(0.17, 0.03, 8, 18), OM.red, 0, 1.43, 0, Math.PI / 2)); // collar
      add(part(sph(0.04), OM.gold, 0, 1.38, -0.18)); // sleigh bell
      break;
    case 'tree': {
      add(part(cone(0.5, 0.75, 16), OM.green, 0, 0.98, 0)); // lower boughs
      add(part(cone(0.4, 0.55, 16), OM.green, 0, 1.32, 0)); // upper boughs
      const st = part(star(0.15), OM.gold, 0, 2.02, 0);
      st.material = mat(0xffd23f, { emissive: 0xffb000, emissiveIntensity: 1.5 });
      add(st);
      const colors = [0xd6202c, 0x3a7bd5, 0xffd23f, 0xe040fb, 0xffffff];
      let k = 0;
      for (const [y, r, n] of [[0.75, 0.47, 7], [1.1, 0.33, 5], [1.42, 0.22, 4]]) {
        for (let i = 0; i < n; i++, k++) {
          const a = (i / n) * Math.PI * 2 + y;
          add(part(sph(0.045), mat(colors[k % colors.length], { emissive: colors[k % colors.length], emissiveIntensity: 0.4, roughness: 0.2 }), Math.sin(a) * r, y, Math.cos(a) * r));
        }
      }
      break;
    }
  }
  g.visible = false;
  body.add(g);
  return g;
}
