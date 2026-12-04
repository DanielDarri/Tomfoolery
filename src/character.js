import * as THREE from 'three';
import { makeWeapon, makeFist } from './weaponModels.js';
import { DEFAULT_SKIN, LOOKS } from './skins.js';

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
  // separate materials so every fighter can have its own shirt, sleeves, pants and skin tone
  const suit = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1 });    // shirt / torso
  const sleeveM = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1 }); // arms
  const pantsM = new THREE.MeshStandardMaterial({ color: 0x1d2130, roughness: 0.75 });
  const headM = new THREE.MeshStandardMaterial({ color, roughness: 0.55 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d2130, roughness: 0.7 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xff5533, emissiveIntensity: 2.5 });
  let visorColor = 0xff5533;
  let markerOn = false;

  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const legL = new THREE.Group(); legL.position.set(-0.13, 0.8, 0);
  legL.add(box(0.2, 0.8, 0.22, pantsM, 0, -0.4, 0), box(0.21, 0.12, 0.27, dark, 0, -0.74, -0.025));
  const legR = new THREE.Group(); legR.position.set(0.13, 0.8, 0);
  legR.add(box(0.2, 0.8, 0.22, pantsM, 0, -0.4, 0), box(0.21, 0.12, 0.27, dark, 0, -0.74, -0.025));
  body.add(legL, legR);

  body.add(box(0.56, 0.6, 0.32, suit, 0, 1.1, 0));
  body.add(box(0.58, 0.08, 0.34, dark, 0, 0.82, 0));
  body.add(box(0.2, 0.1, 0.2, headM, 0, 1.43, 0));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 16), headM);
  head.position.y = 1.62;
  head.castShadow = true;
  body.add(head);
  body.add(box(0.34, 0.09, 0.12, visorMat, 0, 1.65, -0.17));

  function makeArm(side) {
    const arm = new THREE.Group();
    arm.position.set(0.37 * side, 1.33, 0);
    arm.add(box(0.2, 0.14, 0.24, sleeveM, 0, 0.02, 0));
    arm.add(box(0.14, 0.58, 0.14, sleeveM, 0, -0.3, 0));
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

  // festive outfits and per-fighter looks (hair + clothing), built on demand
  const outfits = {};
  let outfitObj = null;
  const looks = {};
  let lookObj = null;
  let lookId = null;

  // team marker: a small floating diamond above the head (Team Deathmatch)
  const markerMat = new THREE.MeshBasicMaterial({ color: 0x3da5ff, depthTest: true });
  const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), markerMat);
  marker.scale.set(1, 1.5, 1);
  marker.position.y = 2.45;
  marker.renderOrder = 997;
  marker.visible = false;
  group.add(marker);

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
    /** Apply a skin from skins.js: the fighter's own look, or a festive outfit. */
    setSkin(s) {
      skin = s || DEFAULT_SKIN;
      const look = skin.look ? LOOKS[skin.look] : null;
      if (outfitObj) outfitObj.visible = false;
      if (lookObj) lookObj.visible = false;
      outfitObj = lookObj = null;
      lookId = skin.look || null;
      if (skin.outfit) {
        // festive skin: its own colors and accessories, no hair
        suit.color.set(skin.suit ?? baseColor);
        sleeveM.color.set(skin.suit ?? baseColor);
        pantsM.color.set(0x1d2130);
        const tone = lookId ? LOOKS[lookId]?.skin : null;
        headM.color.set(skin.head ?? (skin.outfit === 'snowman' ? 0xf8fbff : tone ?? 0xe0ac7e));
        outfitObj = outfits[skin.outfit] ||= buildOutfit(skin.outfit, body);
        outfitObj.visible = true;
      } else if (look) {
        suit.color.set(look.shirt);
        sleeveM.color.set(look.sleeves ?? look.shirt);
        pantsM.color.set(look.pants);
        headM.color.set(look.skin);
        lookObj = looks[skin.look] ||= buildLook(look, body);
        lookObj.visible = true;
      } else {
        suit.color.set(baseColor);
        sleeveM.color.set(baseColor);
        pantsM.color.set(0x1d2130);
        headM.color.set(baseColor);
      }
      showWeapon();
    },
    /** Team colors: visor glow + floating marker. team: null | { color, marker: 'ally' | 'enemy' | null } */
    setTeam(t) {
      visorColor = t ? t.color : 0xff5533;
      markerOn = !!(t && t.marker);
      if (markerOn) {
        markerMat.color.set(t.color);
        markerMat.depthTest = t.marker !== 'ally'; // allies are visible through walls
        markerMat.needsUpdate = true;
      }
    },
    reset() {
      body.rotation.set(0, 0, 0);
      body.position.set(0, 0, 0);
      deathT = -1;
      melee = null;
      kick = 0;
      hitFlash = 0;
      suit.emissive.setRGB(0, 0, 0);
      sleeveM.emissive.setRGB(0, 0, 0);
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
      visorMat.emissive.set(s.ult ? 0xffd000 : visorColor);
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
      sleeveM.emissive.setRGB(hitFlash * 0.9, hitFlash * 0.1, hitFlash * 0.1);
      marker.position.y = 2.45 + Math.sin(performance.now() / 300) * 0.05;
      marker.rotation.y += dt * 2;
      marker.visible = markerOn && deathT < 0;

      let rx, lx, rz = 0, lz = 0;
      if (type === 'gun') {
        rx = Math.PI / 2 + o.pitch + 0.35 * kick;
        if (current === 'sniper' || current === 'shotgun' || current === 'staff') { lx = Math.PI / 2 + o.pitch - 0.1; lz = 0.55; rz = -0.05; }
        else if (current === 'laptop') { rx = 1.2 + 0.2 * kick; lx = 1.2; lz = 0.5; rz = -0.5; }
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
const cone = (r, h, seg = 16) => new THREE.ConeGeometry(r, h, seg);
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
    case 'sweater': { // ugly Christmas sweater + antler headband
      for (const y of [1.3, 0.92]) {
        add(part(bx(0.58, 0.07, 0.34), OM.white, 0, y, 0));
        for (let i = 0; i < 5; i++) add(part(bx(0.06, 0.06, 0.02), i % 2 ? OM.green : OM.gold, -0.22 + i * 0.11, y, -0.175, 0, 0, Math.PI / 4));
      }
      add(part(bx(0.14, 0.03, 0.02), OM.white, 0, 1.11, -0.17)); // snowflake
      add(part(bx(0.03, 0.14, 0.02), OM.white, 0, 1.11, -0.17));
      add(part(bx(0.1, 0.03, 0.02), OM.white, 0, 1.11, -0.172, 0, 0, Math.PI / 4));
      add(part(bx(0.1, 0.03, 0.02), OM.white, 0, 1.11, -0.172, 0, 0, -Math.PI / 4));
      add(part(new THREE.TorusGeometry(0.25, 0.02, 6, 20, Math.PI), OM.black, 0, 1.66, 0));
      for (const s of [1, -1]) {
        add(part(cyl(0.02, 0.025, 0.22, 6), OM.brown, 0.17 * s, 1.95, 0, 0, 0, -0.4 * s));
        add(part(cyl(0.015, 0.02, 0.1, 6), OM.brown, 0.24 * s, 2.0, 0, 0, 0, -1.2 * s));
      }
      add(part(sph(0.035), OM.gold, 0, 1.42, -0.15)); // jingle bell
      break;
    }
    case 'frostfather': { // Ded Moroz: tall fur-trimmed hat, long beard, long robe
      add(part(cyl(0.2, 0.25, 0.38), mat(0x2c5fb3), 0, 1.96, 0));
      add(part(cyl(0.27, 0.27, 0.09), OM.white, 0, 1.8, 0));
      add(part(sph(0.2), mat(0x2c5fb3), 0, 2.12, 0));
      { const beard = part(bx(0.3, 0.55, 0.12), OM.white, 0, 1.25, -0.17); add(beard); }
      add(part(sph(0.16), OM.white, 0, 1.5, -0.12));
      add(part(cyl(0.3, 0.46, 0.8, 14), mat(0x2c5fb3), 0, 0.44, 0));
      add(part(cyl(0.47, 0.47, 0.08, 14), OM.white, 0, 0.06, 0)); // fur hem
      for (let i = 0; i < 5; i++) add(part(sph(0.03), mat(0xbff4ff, { emissive: 0x6fdcff, emissiveIntensity: 1 }), -0.2 + i * 0.1, 0.55, -0.4 + Math.abs(i - 2) * 0.02)); // snowflakes on the robe
      break;
    }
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

// ---------------------------------------------------------------- per-fighter looks
/** Hairstyle + clothing for one fighter (see LOOKS in skins.js). Faces -Z, head center at y 1.62. */
function buildLook(look, body) {
  const g = new THREE.Group();
  const add = (...o) => g.add(...o);
  const hair = mat(look.hairColor, { roughness: 0.9 });
  const acc = mat(look.accent, { roughness: 0.5 });
  const skinM = mat(look.skin, { roughness: 0.55 });

  // ---- hair / headwear
  switch (look.hair) {
    case 'spiky': // swept-back silver spikes
      add(part(sph(0.245), hair, 0, 1.66, 0.03));
      for (const [x, y, z, rx, rz] of [[0, 1.9, -0.02, -0.5, 0], [0.12, 1.86, 0.04, -0.2, -0.6], [-0.12, 1.86, 0.04, -0.2, 0.6],
        [0.05, 1.84, 0.17, 0.6, -0.3], [-0.05, 1.84, 0.17, 0.6, 0.3], [0, 1.72, 0.24, 1.2, 0], [0.18, 1.74, 0.12, 0.6, -1.0], [-0.18, 1.74, 0.12, 0.6, 1.0]]) {
        add(part(cone(0.07, 0.24), hair, x, y, z, rx, 0, rz));
      }
      break;
    case 'mohawk':
      add(part(bx(0.07, 0.2, 0.46), hair, 0, 1.86, 0.02));
      add(part(new THREE.TorusGeometry(0.245, 0.03, 6, 20), acc, 0, 1.7, 0, Math.PI / 2 + 0.12)); // headband
      add(part(bx(0.05, 0.16, 0.03), acc, 0.05, 1.66, 0.25, 0.3, 0, 0.3)); // headband tails
      add(part(bx(0.05, 0.14, 0.03), acc, -0.04, 1.65, 0.25, 0.3, 0, -0.2));
      break;
    case 'tophat': { // tall black top hat with a gold band, plus a curled mustache
      add(part(sph(0.245), hair, 0, 1.63, 0.04));
      const felt = mat(0x111114, { roughness: 0.6 });
      add(part(cyl(0.34, 0.34, 0.025, 20), felt, 0, 1.84, 0));
      add(part(cyl(0.2, 0.19, 0.42, 20), felt, 0, 2.06, 0));
      add(part(cyl(0.205, 0.2, 0.07, 20), acc, 0, 1.9, 0));
      for (const s of [1, -1]) add(part(new THREE.TorusGeometry(0.045, 0.014, 6, 12, Math.PI * 1.3), hair, 0.05 * s, 1.55, -0.235, 0, 0, s > 0 ? -0.3 : Math.PI + 0.3));
      break;
    }
    case 'cowboy': {
      add(part(sph(0.245), hair, 0, 1.62, 0.04));
      add(part(cyl(0.4, 0.4, 0.03, 20), hair, 0, 1.82, 0));
      add(part(cyl(0.19, 0.22, 0.22), hair, 0, 1.94, 0));
      add(part(cyl(0.225, 0.225, 0.05), mat(0x1a1a1a), 0, 1.86, 0));
      add(part(cone(0.16, 0.16, 4), acc, 0, 1.4, -0.14, Math.PI, Math.PI / 4)); // bandana
      break;
    }
    case 'ponytail':
      add(part(sph(0.25), mat(0x2b1d55, { roughness: 0.95 }), 0, 1.72, 0.01)); // beanie
      add(part(cyl(0.255, 0.255, 0.07), mat(0x3d2c78, { roughness: 0.95 }), 0, 1.71, 0));
      add(part(sph(0.06), mat(0xe6e0ff), 0, 1.97, 0.02)); // pompom
      add(part(sph(0.07), hair, 0, 1.6, 0.24));
      add(part(cyl(0.05, 0.025, 0.42, 8), hair, 0, 1.36, 0.27, 0.15)); // ponytail
      add(part(bx(0.42, 0.14, 0.1), hair, 0, 1.6, 0.17)); // hair at the back of the neck
      break;
    case 'beard': { // bald with a big braided beard
      const beard = part(sph(0.2), hair, 0, 1.47, -0.12);
      beard.scale.set(1.05, 1, 0.75);
      add(beard);
      add(part(cyl(0.05, 0.03, 0.22, 8), hair, 0, 1.26, -0.17));
      add(part(sph(0.035), acc, 0, 1.16, -0.17)); // beard ring
      add(part(bx(0.28, 0.05, 0.06), hair, 0, 1.58, -0.21)); // moustache
      break;
    }
    case 'afro': {
      const fro = part(sph(0.36), hair, 0, 1.78, 0.06);
      fro.scale.set(1, 0.85, 1);
      add(fro);
      break;
    }
    case 'headphones': { // messy hair + big headphones
      add(part(sph(0.25), hair, 0, 1.67, 0.03));
      for (const [x, z] of [[0.1, -0.16], [-0.06, -0.18], [0.02, -0.2]]) add(part(bx(0.1, 0.06, 0.08), hair, x, 1.83, z, 0.4, 0, 0.3));
      add(part(new THREE.TorusGeometry(0.27, 0.025, 6, 20, Math.PI), mat(0x222222), 0, 1.66, 0));
      for (const s of [1, -1]) add(part(cyl(0.1, 0.1, 0.07, 14), acc, 0.27 * s, 1.64, 0, 0, 0, Math.PI / 2));
      break;
    }
    case 'leafcrown': // long white hair under a crown of leaves
      add(part(sph(0.25), hair, 0, 1.66, 0.04));
      add(part(bx(0.46, 0.5, 0.12), hair, 0, 1.45, 0.17)); // hair down the back
      add(part(new THREE.TorusGeometry(0.25, 0.03, 6, 20), mat(0x2f8a3c), 0, 1.8, 0, Math.PI / 2 + 0.1));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        add(part(bx(0.08, 0.02, 0.05), mat(i % 2 ? 0x3ea65a : 0x6fbf40), Math.sin(a) * 0.25, 1.83, Math.cos(a) * 0.25, 0.5, a, 0));
      }
      add(part(cone(0.03, 0.12), mat(0x5a3418), 0.1, 1.92, -0.05, 0, 0, -0.4)); // little antler twigs
      add(part(cone(0.03, 0.12), mat(0x5a3418), -0.1, 1.92, -0.05, 0, 0, 0.4));
      break;
    case 'cap': // backwards baseball cap over teal hair
      add(part(new THREE.SphereGeometry(0.255, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xe8508e), 0, 1.66, 0));
      add(part(bx(0.26, 0.025, 0.2), mat(0xe8508e), 0, 1.68, 0.3)); // brim, pointing back
      add(part(sph(0.03), mat(0xffffff), 0, 1.91, 0));
      for (const s of [1, -1]) add(part(bx(0.06, 0.12, 0.16), hair, 0.23 * s, 1.62, 0.04, 0, 0, -0.2 * s));
      add(part(bx(0.2, 0.06, 0.06), hair, 0.03, 1.73, -0.22, 0, 0, 0.2)); // fringe under the cap
      break;
  }

  // ---- clothing
  switch (look.gear) {
    case 'coat': // long duelist coat: tails, collar, sash
      add(part(bx(0.58, 0.5, 0.05), acc, 0, 0.6, 0.15));
      for (const s of [1, -1]) add(part(bx(0.2, 0.5, 0.05), acc, 0.18 * s, 0.6, -0.15));
      add(part(bx(0.5, 0.16, 0.36), acc, 0, 1.42, 0.02)); // high collar
      add(part(bx(0.6, 0.07, 0.35), mat(0xe6ebf5), 0, 0.88, 0, 0, 0, 0.12)); // sash
      break;
    case 'tailcoat': { // swallowtail coat, white shirt front, gold buttons
      add(part(bx(0.22, 0.12, 0.34), mat(0xf2ede0), 0, 1.3, -0.02)); // shirt front / cravat
      for (const s of [1, -1]) add(part(bx(0.17, 0.62, 0.05), mat(look.shirt), 0.13 * s, 0.6, 0.16, -0.12, 0, 0.08 * s)); // tails
      for (const s of [1, -1]) add(part(bx(0.06, 0.4, 0.37), acc, 0.26 * s, 1.15, 0)); // gold trim
      for (let i = 0; i < 3; i++) for (const s of [1, -1]) add(part(sph(0.025), mat(0xd4a637, { metalness: 0.8, roughness: 0.3 }), 0.08 * s, 1.18 - i * 0.12, -0.175));
      add(part(bx(0.58, 0.07, 0.35), mat(0x1a1a1a), 0, 0.86, 0)); // belt
      break;
    }
    case 'tank': // tank top straps + wrist tape
      for (const s of [1, -1]) add(part(bx(0.09, 0.05, 0.33), mat(look.shirt), 0.16 * s, 1.41, 0));
      add(part(bx(0.58, 0.08, 0.34), mat(0x1a1a1a), 0, 0.82, 0)); // belt
      add(part(bx(0.12, 0.1, 0.02), mat(0xd4a637, { metalness: 0.8, roughness: 0.3 }), 0, 0.82, -0.18)); // title belt buckle
      break;
    case 'vest': // mustard duster vest + gunbelt
      for (const s of [1, -1]) add(part(bx(0.2, 0.62, 0.34), acc, 0.19 * s, 1.08, 0));
      add(part(bx(0.58, 0.62, 0.05), acc, 0, 1.08, 0.165));
      add(part(bx(0.6, 0.08, 0.36), mat(0x4a2c1a), 0, 0.84, 0, 0, 0, -0.1));
      add(part(bx(0.1, 0.18, 0.12), mat(0x4a2c1a), 0.32, 0.72, 0)); // holster
      add(part(sph(0.03), mat(0xd4a637, { metalness: 0.8 }), -0.12, 1.24, -0.18)); // sheriff star
      break;
    case 'cape':
      add(part(bx(0.58, 0.85, 0.04), acc, 0, 0.98, 0.2, 0.12));
      add(part(bx(0.62, 0.1, 0.38), acc, 0, 1.38, 0)); // shoulder mantle
      add(part(bx(0.58, 0.07, 0.34), mat(0x1a1530), 0, 0.84, 0));
      add(part(bx(0.12, 0.3, 0.12), mat(0x3a3550), 0.2, 1.1, 0.2, 0, 0, 0.4)); // quiver-style rifle case
      break;
    case 'armor': {
      const plate = mat(look.accent, { metalness: 0.75, roughness: 0.35 });
      for (const s of [1, -1]) {
        add(part(bx(0.3, 0.12, 0.34), plate, 0.4 * s, 1.47, 0, 0, 0, -0.25 * s)); // pauldrons
        add(part(bx(0.26, 0.06, 0.3), plate, 0.42 * s, 1.39, 0, 0, 0, -0.25 * s));
      }
      add(part(bx(0.5, 0.42, 0.06), plate, 0, 1.15, -0.165)); // chest plate
      add(part(bx(0.6, 0.1, 0.36), mat(0x3a2a1a), 0, 0.84, 0));
      add(part(sph(0.05), mat(0xd4a637, { metalness: 0.9, roughness: 0.25 }), 0, 1.18, -0.2));
      break;
    }
    case 'bandolier': {
      const strap = part(bx(0.1, 0.85, 0.36), mat(0x3a2a1a), 0, 1.1, 0, 0, 0, 0.75);
      add(strap);
      for (let i = 0; i < 6; i++) {
        add(part(cyl(0.022, 0.022, 0.07, 6), mat(look.accent, { metalness: 0.8, roughness: 0.3 }),
          -0.2 + i * 0.08, 0.92 + i * 0.075, -0.19, Math.PI / 2, 0, 0.75));
      }
      add(part(bx(0.58, 0.08, 0.34), mat(0x2a2f1a), 0, 0.82, 0));
      add(part(bx(0.05, 0.08, 0.02), mat(0xc0c8d8, { metalness: 0.9 }), 0.08, 1.32, -0.17)); // dog tag
      break;
    }
    case 'hoodie': // hood down at the back, kangaroo pocket, drawstrings
      add(part(sph(0.22), mat(look.shirt), 0, 1.45, 0.2));
      add(part(bx(0.36, 0.16, 0.03), mat(0x4a4e5a), 0, 0.95, -0.165));
      for (const s of [1, -1]) add(part(bx(0.02, 0.18, 0.02), mat(0xffffff), 0.06 * s, 1.3, -0.17));
      add(part(bx(0.1, 0.1, 0.02), acc, -0.15, 1.24, -0.165)); // terminal-green patch
      break;
    case 'robe': { // long robe skirt + rope belt + satchel
      add(part(cyl(0.3, 0.44, 0.78, 14), mat(look.shirt), 0, 0.45, 0));
      add(part(new THREE.TorusGeometry(0.3, 0.035, 6, 18), acc, 0, 0.84, 0, Math.PI / 2));
      add(part(bx(0.04, 0.3, 0.04), acc, 0.12, 0.66, -0.3));
      add(part(bx(0.16, 0.16, 0.08), mat(0x6b4a2b), -0.33, 0.8, 0.05)); // satchel
      break;
    }
    case 'varsity': // letter jacket: white trim, big letter, gold chain
      add(part(bx(0.58, 0.06, 0.34), mat(0xffffff), 0, 0.83, 0));
      add(part(bx(0.36, 0.06, 0.34), mat(0xffffff), 0, 1.4, 0));
      add(part(bx(0.12, 0.14, 0.02), mat(0xffffff), -0.14, 1.22, -0.165)); // letter patch
      add(part(new THREE.TorusGeometry(0.12, 0.012, 6, 16, Math.PI), mat(0xd4a637, { metalness: 0.9, roughness: 0.25 }), 0, 1.36, -0.165, 0, 0, Math.PI));
      break;
  }
  g.visible = false;
  body.add(g);
  return g;
}
