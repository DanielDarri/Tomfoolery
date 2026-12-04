import * as THREE from 'three';
import { EYE, rayVsEntity, sizeOf } from './physics.js';
import { GRAVITY, ULT_RATE } from './config.js';
import { sfx } from './audio.js';

export const SLOTS = ['shift', 'e', 'q'];

/** Reset per-round ability state. Ultimate charge carries over between rounds. */
export function resetAbilities(ent, keepUlt = true) {
  ent.cd = { shift: 0, e: 0 };
  if (!keepUlt || ent.ult == null) ent.ult = 0;
  ent.stunT = 0;
  ent.shield = 0;
  ent.shieldT = 0;
  ent.deflectT = 0;
  ent.furyT = 0;
  ent.stormT = 0;
  ent.railT = 0;
  ent.reconT = 0;
  ent.juggT = 0;
  ent.breathT = 0;
  ent.burnT = 0;
  ent.burnTick = 0;
  ent.burnSrc = null;
  ent.doubleUsed = false;
  ent.dumpLeft = 0;
  ent.force = null;
  ent.lastHurtT = 99;
  ent.dashHit = false;
  ent.hist = [];   // Bat: recent positions + health for Rewind
  ent.histT = 0;
  ent.overclockT = 0; // Laptop ult: faster attacks
  ent.dmgBy = new Map(); // attacker -> game time of their last hit this life (for assists)
  ent.lifeId = (ent.lifeId || 0) + 1;
  ent.stillT = 0;     // Staff passive: time spent standing still
  ent.beamTarget = null;
  ent.beamTick = 0;
}

/** Attack-speed multiplier (Overclock). Divide cooldowns / reload times by it. */
export function atkSpeed(ent) {
  return ent.overclockT > 0 ? 1.4 : 1;
}

/** Staff passive: rooted after standing still for 1s. */
export function isRooted(ent) {
  return ent.weapon.id === 'staff' && ent.stillT >= 1;
}

export function ultActive(ent) {
  return ent.furyT > 0 || ent.stormT > 0 || ent.railT > 0 || ent.juggT > 0 || ent.breathT > 0 || (ent.force && (ent.force.type === 'leap' || ent.force.type === 'rewind')) ||
    (ent.weapon.id === 'laptop' && ent.overclockT > 0);
}

const fwd = (ent) => [-Math.sin(ent.yaw), -Math.cos(ent.yaw)];
/**
 * 3D dash direction: a forward dash follows the look pitch (aim up to dash up),
 * sideways/backward dashes stay flat. Tiny pitches are ignored so normal dashes stay level.
 */
function dashDir(ent, opt) {
  const [dx, dz] = opt.dir || fwd(ent);
  const [fx, fz] = fwd(ent);
  const p = Math.abs(ent.pitch) < 0.12 ? 0 : ent.pitch;
  if (p === 0 || dx * fx + dz * fz < 0.7) return [dx, 0, dz];
  const c = Math.cos(p);
  return [dx * c, Math.sin(p), dz * c];
}
const FLASH_RADIUS = 5.5;
const SLAM_RADIUS = 5.5;
const SHOCK_RADIUS = 5.5;

const projGeo = new THREE.SphereGeometry(0.09, 10, 8);
const projMat = new THREE.MeshBasicMaterial({ color: 0xfff2a8 });
const ropeGeo = new THREE.BoxGeometry(1, 1, 1);

/**
 * Ability logic shared by the player and the AI.
 * G is the game context: { scene, effects, player, enemy, opponents(ent) -> [], entities() -> [], ultMult(), applyDamage, worldHit,
 *   clearLine(a,b), aimRay(ent, o, d), ropeOrigin(ent, out), flash(amount), shake(amount),
 *   heal(target, amount, healer, quiet), allies(ent) -> [], addBlocker(mesh), removeBlocker(mesh),
 *   feed(text, cls), feedFor(actor, target, text, cls) (only shown when the player is involved in Team Deathmatch), vmAttack() }
 */
export class Abilities {
  constructor(G) {
    this.G = G;
    this.projectiles = [];
    this.ropes = new Map();
    this.zones = []; // totems, barriers and sanctuaries: { kind, owner, pos, t, mesh, ... }
  }

  clear() {
    for (const p of this.projectiles) this.G.scene.remove(p.mesh);
    this.projectiles.length = 0;
    for (const z of this.zones) this.removeZone(z);
    this.zones.length = 0;
    for (const r of this.ropes.values()) r.visible = false;
  }

  vol(ent) {
    if (ent === this.G.player) return 1;
    return Math.max(0.3, 1 - ent.pos.distanceTo(this.G.player.pos) / 40);
  }

  cooldownFor(ent, slot) {
    if (slot === 'shift' && ent.furyT > 0) return 1;
    return ent.weapon.abilities[slot].cd;
  }

  canUse(ent, slot) {
    if (!ent.alive || ent.stunT > 0 || ent.force) return false;
    if (slot === 'q') return ent.ult >= 100 && !ultActive(ent);
    return ent.cd[slot] <= 0;
  }

  use(ent, slot, opt = {}) {
    const isPlayer = ent === this.G.player;
    if (!this.canUse(ent, slot)) { if (isPlayer) sfx.denied(); return false; }
    const ok = this[`${ent.weapon.id}_${slot}`](ent, opt);
    if (ok === false) { if (isPlayer) sfx.denied(); return false; }
    if (slot === 'q') {
      ent.ult = 0;
      const name = ent.weapon.abilities.q.name.toUpperCase();
      this.G.feedFor(ent, null, isPlayer ? `${name}!` : `⚠ AI ULTIMATE: ${name}`, isPlayer ? 'good' : 'bad');
    } else {
      ent.cd[slot] = this.cooldownFor(ent, slot);
    }
    return true;
  }

  // ------------------------------------------------------------ Sword
  sword_shift(ent, opt) {
    const [dx, dy, dz] = dashDir(ent, opt);
    ent.force = { type: 'dash', vx: dx * 28, vy: dy * 28, vz: dz * 28, t: 0.2 };
    if (dy > 0) ent.grounded = false;
    ent.dashHit = false;
    sfx.dash(this.vol(ent));
  }
  sword_e(ent) {
    ent.deflectT = 1.2;
    sfx.deflectOn(this.vol(ent));
  }
  sword_q(ent) {
    ent.furyT = 7;
    ent.cd.shift = 0;
    sfx.ult(this.vol(ent));
  }

  // ------------------------------------------------------------ Fists
  fists_shift(ent, opt) {
    const [dx, dy, dz] = dashDir(ent, opt);
    ent.force = { type: 'charge', vx: dx * 22, vy: dy * 22, vz: dz * 22, t: 0.42 };
    if (dy > 0) ent.grounded = false;
    ent.dashHit = false;
    sfx.dash(this.vol(ent));
    if (ent === this.G.player) this.G.vmAttack();
  }
  fists_e(ent) {
    ent.shield = 120;
    ent.shieldT = 4;
    sfx.shield(this.vol(ent));
  }
  fists_q(ent, opt) {
    let px, pz;
    if (opt.point) {
      px = opt.point.x; pz = opt.point.z;
    } else {
      const o = new THREE.Vector3(), d = new THREE.Vector3();
      this.G.aimRay(ent, o, d);
      const hit = this.G.worldHit(o, d, 16);
      const p = hit ? hit.point : o.addScaledVector(d, 12);
      px = p.x; pz = p.z;
    }
    let dx = px - ent.pos.x, dz = pz - ent.pos.z;
    let dist = Math.hypot(dx, dz);
    if (dist < 0.01) { [dx, dz] = fwd(ent); dist = 2; } else { dx /= dist; dz /= dist; }
    dist = Math.min(14, Math.max(2, dist));
    const vy = 10;
    const T = (2 * vy) / GRAVITY;
    ent.vel.y = vy;
    ent.grounded = false;
    ent.force = { type: 'leap', vx: (dx * dist) / T, vz: (dz * dist) / T, t: 3, air: false, onLand: () => this.slam(ent) };
    sfx.ult(this.vol(ent));
  }
  slam(ent) {
    const G = this.G;
    G.effects.ring(ent.pos, 0xffaa33, SLAM_RADIUS, 0.6);
    G.effects.burst(ent.pos.clone().setY(ent.pos.y + 0.2), 0xffaa33, 24, 7);
    sfx.explode(this.vol(ent));
    const dPlayer = ent.pos.distanceTo(G.player.pos);
    G.shake(Math.max(0, 1 - dPlayer / 14) * 0.6);
    for (const opp of G.opponents(ent)) {
      if (!opp.alive) continue;
      const d = Math.hypot(opp.pos.x - ent.pos.x, opp.pos.z - ent.pos.z);
      if (d < SLAM_RADIUS && Math.abs(opp.pos.y - ent.pos.y) < 2.5) {
        opp.stunT = Math.max(opp.stunT, 1.2);
        if (!(opp.juggT > 0)) opp.vel.y = 6;
        opp.grounded = false;
        G.feedFor(ent, opp, opp === G.player ? 'STUNNED!' : 'SLAM HIT!', opp === G.player ? 'bad' : 'good');
        G.applyDamage(opp, 70, ent, false);
      }
    }
  }

  // ------------------------------------------------------------ Pistol
  pistol_shift(ent, opt) {
    const [dx, dz] = opt.dir || fwd(ent);
    ent.force = { type: 'roll', vx: dx * 17, vz: dz * 17, t: 0.3 };
    ent.ammo = ent.weapon.mag;
    ent.reloadT = 0;
    sfx.dash(this.vol(ent) * 0.7);
    sfx.reload();
  }
  pistol_e(ent, opt) {
    const pos = new THREE.Vector3(ent.pos.x, ent.pos.y + EYE - 0.1, ent.pos.z);
    const vel = new THREE.Vector3();
    if (opt.target) {
      // ballistic throw at a target position with ~15 m/s horizontal speed
      const t = opt.target;
      const dx = t.x - pos.x, dz = t.z - pos.z;
      const dist = Math.max(1, Math.hypot(dx, dz));
      const time = dist / 15;
      vel.set((dx / dist) * 15, (t.y + 1 - pos.y) / time + 0.5 * 18 * time, (dz / dist) * 15);
    } else {
      const o = new THREE.Vector3(), d = new THREE.Vector3();
      this.G.aimRay(ent, o, d);
      vel.copy(d).multiplyScalar(17);
      vel.y += 3;
    }
    pos.addScaledVector(vel.clone().normalize(), 0.5);
    const mesh = new THREE.Mesh(projGeo, projMat);
    mesh.position.copy(pos);
    this.G.scene.add(mesh);
    this.projectiles.push({ owner: ent, pos, vel, t: 1.2, mesh });
    sfx.throw(this.vol(ent));
  }
  pistol_q(ent) {
    ent.stormT = 5;
    ent.ammo = ent.weapon.mag;
    ent.reloadT = 0;
    sfx.ult(this.vol(ent));
  }

  // ------------------------------------------------------------ Sniper
  sniper_shift(ent, opt) {
    const dirs = opt.dirs || [null];
    const o = new THREE.Vector3(), d = new THREE.Vector3();
    for (const dd of dirs) {
      if (dd) { o.set(ent.pos.x, ent.pos.y + EYE, ent.pos.z); d.copy(dd).normalize(); }
      else this.G.aimRay(ent, o, d);
      const hit = this.G.worldHit(o, d, 30);
      if (hit && hit.distance > 2.5) {
        const p = hit.point.clone().addScaledVector(d, -0.6);
        p.y = Math.max(0, p.y - 0.8);
        ent.force = { type: 'grapple', point: p, t: 1.3 };
        ent.grounded = false;
        sfx.grapple(this.vol(ent));
        return;
      }
    }
    return false;
  }
  sniper_e(ent) {
    ent.reconT = 6;
    sfx.recon(this.vol(ent));
    if (this.G.opponents(ent).includes(this.G.player)) this.G.feed('⚠ YOU ARE REVEALED', 'bad');
  }
  sniper_q(ent) {
    ent.railT = 8;
    ent.ammo = ent.weapon.mag;
    ent.reloadT = 0;
    ent.cooldown = 0;
    sfx.ult(this.vol(ent));
  }

  // ------------------------------------------------------------ Hammer
  hammer_shift(ent) {
    const G = this.G;
    const [fx, fz] = fwd(ent);
    const c = new THREE.Vector3(ent.pos.x + fx * 1.6, ent.pos.y + 0.05, ent.pos.z + fz * 1.6);
    G.effects.ring(c, 0xff6a3d, SHOCK_RADIUS * 0.8, 0.5);
    G.effects.burst(c.clone().setY(c.y + 0.2), 0xff8a3d, 22, 6);
    sfx.explode(this.vol(ent) * 0.8);
    G.shake(Math.max(0, 1 - ent.pos.distanceTo(G.player.pos) / 14) * 0.5);
    if (ent === G.player) G.vmAttack();
    const a = new THREE.Vector3(ent.pos.x, ent.pos.y + 1, ent.pos.z);
    const b = new THREE.Vector3();
    for (const opp of G.opponents(ent)) {
      if (!opp.alive) continue;
      const dx = opp.pos.x - ent.pos.x, dz = opp.pos.z - ent.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > SHOCK_RADIUS || Math.abs(opp.pos.y - ent.pos.y) > 1.8) continue;
      if (d > 1 && (dx * fx + dz * fz) / d < 0.3) continue;
      if (!G.clearLine(a, b.set(opp.pos.x, opp.pos.y + 1, opp.pos.z))) continue;
      if (!(opp.juggT > 0)) {
        const nx = dx / (d || 1), nz = dz / (d || 1);
        opp.force = { type: 'knock', vx: nx * 13, vz: nz * 13, t: 0.25 };
        opp.vel.y = 5;
        opp.grounded = false;
        opp.stunT = Math.max(opp.stunT, 0.6);
      }
      G.feedFor(ent, opp, opp === G.player ? 'SHOCKWAVED!' : 'SHOCKWAVE HIT!', opp === G.player ? 'bad' : 'good');
      G.applyDamage(opp, 40, ent, false);
    }
  }
  hammer_e(ent) {
    const G = this.G;
    const [fx, fz] = fwd(ent);
    const pos = new THREE.Vector3(ent.pos.x + fx * 1.2, ent.pos.y, ent.pos.z + fz * 1.2);
    const mesh = makeFireWall();
    mesh.position.copy(pos);
    mesh.rotation.y = ent.yaw;
    G.scene.add(mesh);
    this.projectiles.push({
      kind: 'fire', owner: ent, pos, vel: new THREE.Vector3(fx * FIRE_SPEED, 0, fz * FIRE_SPEED),
      t: FIRE_RANGE / FIRE_SPEED, mesh, hits: new Set(), emberT: 0, age: 0,
    });
    G.effects.ring(pos, 0xff7a1a, 2.5, 0.35);
    sfx.explode(this.vol(ent) * 0.6);
    sfx.throw(this.vol(ent));
    if (ent === G.player) G.vmAttack();
  }
  hammer_q(ent) {
    ent.juggT = 7;
    ent.stunT = 0;
    sfx.ult(this.vol(ent));
  }

  // ------------------------------------------------------------ Shotgun
  shotgun_shift(ent) {
    const G = this.G;
    const o = new THREE.Vector3(), dir = new THREE.Vector3();
    G.aimRay(ent, o, dir);
    const pos = G.ropeOrigin(ent, new THREE.Vector3());
    const head = new THREE.Mesh(hookGeo, hookMat);
    head.position.copy(pos);
    const rope = new THREE.Mesh(ropeGeo, chainMat);
    const mesh = new THREE.Group();
    mesh.add(head, rope);
    G.scene.add(mesh);
    this.projectiles.push({
      kind: 'hook', owner: ent, pos, aimO: o, dir, travelled: 0, phase: 'out', t: 3, mesh, head, rope, target: null,
    });
    sfx.grapple(this.vol(ent));
  }
  shotgun_e(ent) {
    if (ent.health >= ent.maxHealth) return false;
    const healed = Math.min(PATCH_HEAL, ent.maxHealth - ent.health);
    ent.health += healed;
    const G = this.G;
    G.effects.ring(ent.pos, 0x3dffa2, 2.2, 0.5);
    G.effects.burst(new THREE.Vector3(ent.pos.x, ent.pos.y + 1.2, ent.pos.z), 0x3dffa2, 24, 3);
    sfx.shield(this.vol(ent));
    G.feedFor(ent, null, ent === G.player ? `PATCHED UP +${Math.round(healed)}` : `⚠ AI HEALED +${Math.round(healed)}`, ent === G.player ? 'good' : 'bad');
  }
  shotgun_q(ent) {
    ent.breathT = 6;
    ent.ammo = ent.weapon.mag;
    ent.reloadT = 0;
    sfx.ult(this.vol(ent));
  }

  // ------------------------------------------------------------ Laptop (support)
  /** Alt+Tab: short teleport in the move direction, stopping before walls. */
  laptop_shift(ent, opt) {
    const G = this.G;
    const [dx, dz] = opt.dir || fwd(ent);
    const from = new THREE.Vector3(ent.pos.x, ent.pos.y + 1.0, ent.pos.z);
    const dir = new THREE.Vector3(dx, 0, dz).normalize();
    const hit = G.worldHit(from, dir, BLINK_DIST);
    const dist = hit ? Math.max(0, hit.distance - 0.7) : BLINK_DIST;
    if (dist < 1) return false;
    G.effects.burst(from, 0x76ff03, 18, 3);
    ent.pos.x += dir.x * dist;
    ent.pos.z += dir.z * dist;
    ent.vel.x *= 0.3; ent.vel.z *= 0.3;
    G.effects.burst(new THREE.Vector3(ent.pos.x, ent.pos.y + 1.0, ent.pos.z), 0x76ff03, 18, 3);
    G.effects.ring(ent.pos, 0x76ff03, 1.4, 0.3);
    sfx.dash(this.vol(ent));
  }
  /** Hotfix: big heal for everyone on the team nearby, plus cleanse. */
  laptop_e(ent) {
    const G = this.G;
    G.effects.ring(ent.pos, 0x76ff03, HOTFIX_RADIUS, 0.6);
    G.effects.burst(new THREE.Vector3(ent.pos.x, ent.pos.y + 1.2, ent.pos.z), 0x76ff03, 30, 5);
    sfx.shield(this.vol(ent));
    for (const a of G.allies(ent)) {
      if (!a.alive || a.pos.distanceTo(ent.pos) > HOTFIX_RADIUS) continue;
      a.burnT = 0;
      a.stunT = 0;
      G.heal(a, HOTFIX_HEAL, ent);
      if (a !== ent) G.effects.burst(new THREE.Vector3(a.pos.x, a.pos.y + 1.2, a.pos.z), 0x76ff03, 12, 2.5);
    }
  }
  /** Overclock: the whole team attacks 40% faster. */
  laptop_q(ent) {
    const G = this.G;
    for (const a of G.allies(ent)) if (a.alive) a.overclockT = OVERCLOCK_TIME;
    sfx.ult(this.vol(ent));
    if (G.allies(ent).includes(G.player) && ent !== G.player) G.feed('⚡ OVERCLOCKED BY ' + (ent.name || 'ALLY').toUpperCase(), 'good');
  }
  /** Primary fire: a keycap that flies along the aim ray. */
  fireKey(ent, origin, dir, muzzle) {
    if (ent.weapon.proj && ent.weapon.proj.ball) return this.fireBall(ent, origin, dir, muzzle);
    const mesh = makeKeycap();
    mesh.position.copy(muzzle);
    this.G.scene.add(mesh);
    this.projectiles.push({ kind: 'key', owner: ent, pos: origin.clone(), dir: dir.clone(), drawPos: muzzle.clone(), t: KEY_LIFE, mesh, age: 0 });
  }
  updateKey(p, dt, playing) {
    const G = this.G;
    const w = p.owner.weapon.proj || { speed: 50, damage: 12, heal: 34 };
    const len = w.speed * dt;
    p.age += dt;
    // healing keycaps home in on a teammate near their path, so healing doesn't need pixel aim
    const chest = new THREE.Vector3(), to = new THREE.Vector3();
    let homeOn = null, homeD = KEY_HOME_RANGE;
    for (const a of G.allies(p.owner)) {
      if (a === p.owner || !a.alive || a.dummy || a.health >= a.maxHealth) continue;
      to.set(a.pos.x, a.pos.y + 1.1 * sizeOf(a), a.pos.z).sub(p.pos);
      const d = to.length();
      if (d < homeD && to.dot(p.dir) / d > KEY_HOME_COS) { homeD = d; homeOn = a; }
    }
    if (homeOn) {
      to.set(homeOn.pos.x, homeOn.pos.y + 1.1 * sizeOf(homeOn), homeOn.pos.z).sub(p.pos).normalize();
      p.dir.lerp(to, Math.min(1, KEY_TURN * dt)).normalize();
    }
    // check people first, then walls. Teammates have a generous hit radius, enemies use real hitboxes.
    let hitEnt = null, hitD = len;
    for (const e of G.entities()) {
      if (e === p.owner || !e.alive) continue;
      if (e.team === p.owner.team && !e.dummy) {
        chest.set(e.pos.x, e.pos.y + 1.0 * sizeOf(e), e.pos.z);
        const along = Math.max(0, Math.min(len, to.subVectors(chest, p.pos).dot(p.dir)));
        const miss = to.copy(p.pos).addScaledVector(p.dir, along).distanceTo(chest);
        if (miss < KEY_ALLY_RADIUS * sizeOf(e) && along <= hitD) { hitD = along; hitEnt = e; }
        continue;
      }
      const h = rayVsEntity(p.pos, p.dir, e);
      if (h && h.dist <= hitD) { hitD = h.dist; hitEnt = e; }
    }
    const wall = G.worldHit(p.pos, p.dir, len);
    if (wall && (!hitEnt || wall.distance < hitD)) {
      G.effects.burst(wall.point, 0x76ff03, 4, 1.5);
      return true;
    }
    if (hitEnt) {
      const at = p.pos.clone().addScaledVector(p.dir, hitD);
      if (playing) {
        if (hitEnt.team === p.owner.team && !hitEnt.dummy) {
          G.heal(hitEnt, w.heal, p.owner);
          G.effects.burst(at, 0x76ff03, 8, 2);
        } else {
          G.effects.burst(at, 0xff2a3a, 6, 2);
          G.applyDamage(hitEnt, w.damage, p.owner, false);
        }
      }
      return true;
    }
    p.pos.addScaledVector(p.dir, len);
    // draw it flying out of the laptop, converging onto the aim ray
    p.drawPos.lerp(p.pos, Math.min(1, p.age * 6));
    p.drawPos.addScaledVector(p.dir, len);
    p.mesh.position.copy(p.drawPos);
    p.mesh.rotation.x += dt * 14;
    p.mesh.rotation.y += dt * 9;
    return p.t <= 0;
  }

  // ------------------------------------------------------------ Spinner
  /** Spin Step: a pistol-style roll that also catches both balls. */
  spinner_shift(ent, opt) {
    const [dx, dz] = opt.dir || fwd(ent);
    ent.force = { type: 'roll', vx: dx * 20, vz: dz * 20, t: 0.35 };
    ent.ammo = ent.weapon.mag;
    ent.reloadT = 0;
    this.G.effects.ring(ent.pos, 0xe0b040, 1.2, 0.3);
    sfx.dash(this.vol(ent) * 0.7);
    if (ent === this.G.player) sfx.reload();
  }
  /** Vortex Ball: lobbed like the flashbang, becomes a pulling zone where it lands. */
  spinner_e(ent, opt) {
    const pos = new THREE.Vector3(ent.pos.x, ent.pos.y + EYE - 0.1, ent.pos.z);
    const vel = new THREE.Vector3();
    if (opt.target) {
      const t = opt.target;
      const dx = t.x - pos.x, dz = t.z - pos.z;
      const dist = Math.max(1, Math.hypot(dx, dz));
      const time = dist / 18;
      vel.set((dx / dist) * 18, (t.y + 0.5 - pos.y) / time + 0.5 * 18 * time, (dz / dist) * 18);
    } else {
      const o = new THREE.Vector3(), d = new THREE.Vector3();
      this.G.aimRay(ent, o, d);
      vel.copy(d).multiplyScalar(20);
      vel.y += 3;
    }
    pos.addScaledVector(vel.clone().normalize(), 0.5);
    const mesh = makeSteelBall(false);
    mesh.position.copy(pos);
    this.G.scene.add(mesh);
    this.projectiles.push({ kind: 'vortexBall', owner: ent, pos, vel, t: 1.5, mesh });
    sfx.throw(this.vol(ent));
    if (ent === this.G.player) this.G.vmAttack();
  }
  spinner_q(ent) {
    ent.stormT = PERFECT_SPIN_TIME; // shares Deadeye's timer: no ammo use, faster throws (see gunCooldown)
    ent.ammo = ent.weapon.mag;
    ent.reloadT = 0;
    sfx.ult(this.vol(ent));
  }
  fireBall(ent, origin, dir, muzzle) {
    const gold = ent.stormT > 0;
    const mesh = makeSteelBall(gold);
    mesh.position.copy(muzzle);
    this.G.scene.add(mesh);
    const w = ent.weapon.proj;
    this.projectiles.push({
      kind: 'ball', owner: ent, pos: origin.clone(), dir: dir.clone(), drawPos: muzzle.clone(),
      speed: w.speed, damage: w.damage, gold, bounces: 1, t: BALL_LIFE, mesh, age: 0,
    });
    sfx.throw(this.vol(ent));
  }
  updateBall(p, dt, playing) {
    const G = this.G;
    p.age += dt;
    p.dir.y -= BALL_DROP * dt; // a slight arc
    p.dir.normalize();
    if (p.gold) { // Perfect Spin: curve toward the enemy closest to the flight path
      const to = new THREE.Vector3();
      let best = null, bestDot = Math.cos(0.6);
      for (const opp of G.opponents(p.owner)) {
        if (!opp.alive) continue;
        to.set(opp.pos.x, opp.pos.y + 1.1 * sizeOf(opp), opp.pos.z).sub(p.pos);
        const d = to.length();
        if (d > 30) continue;
        const dot = to.dot(p.dir) / d;
        if (dot > bestDot) { bestDot = dot; best = to.clone().divideScalar(d); }
      }
      if (best) p.dir.lerp(best, Math.min(1, 7 * dt)).normalize();
    }
    const len = p.speed * dt;
    let hitEnt = null, hitD = len, head = false;
    for (const opp of G.opponents(p.owner)) {
      if (!opp.alive) continue;
      const h = rayVsEntity(p.pos, p.dir, opp);
      if (h && h.dist <= hitD) { hitD = h.dist; hitEnt = opp; head = h.part === 'head'; }
    }
    const wall = G.worldHit(p.pos, p.dir, len);
    if (wall && (!hitEnt || wall.distance < hitD)) {
      G.effects.burst(wall.point, p.gold ? 0xffd23f : 0xdfe5ee, 6, 2);
      if (p.bounces <= 0 || !wall.face) return true;
      p.bounces--;
      const n = wall.face.normal.clone().transformDirection(wall.object.matrixWorld);
      p.dir.reflect(n);
      p.pos.copy(wall.point).addScaledVector(n, 0.05);
      p.drawPos.copy(p.pos);
      sfx.parry(this.vol(p.owner) * 0.35); // metallic clink
      p.mesh.position.copy(p.pos);
      return p.t <= 0;
    }
    if (hitEnt) {
      const at = p.pos.clone().addScaledVector(p.dir, hitD);
      if (!playing) return true;
      if (hitEnt.deflectT > 0) { // sword Deflect: the ball flies back at its thrower
        G.effects.burst(at, 0x66f0ff, 12, 3);
        sfx.deflect();
        p.owner = hitEnt;
        p.dir.negate();
        p.pos.copy(at).addScaledVector(p.dir, 0.3);
        p.drawPos.copy(p.pos);
        p.bounces = 0;
        return false;
      }
      G.effects.burst(at, p.gold ? 0xffd23f : 0xff2a3a, 10, 3);
      sfx.thud(this.vol(p.owner));
      const jolt = p.gold ? GOLD_STUN : BALL_JOLT;
      if (!hitEnt.dummy) hitEnt.stunT = Math.max(hitEnt.stunT, jolt);
      G.applyDamage(hitEnt, p.damage * (head ? p.owner.weapon.headMult || 1 : 1), p.owner, head);
      return true;
    }
    p.pos.addScaledVector(p.dir, len);
    // draw it leaving the hand, converging onto the aim ray (like keycaps)
    p.drawPos.lerp(p.pos, Math.min(1, p.age * 6));
    p.drawPos.addScaledVector(p.dir, len);
    p.mesh.position.copy(p.drawPos);
    p.mesh.rotation.y += dt * 40;
    return p.t <= 0;
  }
  updateVortexBall(p, dt) {
    const G = this.G;
    p.vel.y -= 18 * dt;
    const step = p.vel.clone().multiplyScalar(dt);
    const len = step.length();
    let land = p.t <= 0;
    if (len > 0) {
      const hit = G.worldHit(p.pos, step.clone().divideScalar(len), len);
      if (hit) { p.pos.copy(hit.point).addScaledVector(step, -0.15 / len); land = true; }
      else p.pos.add(step);
    }
    if (p.pos.y <= 0.3) { p.pos.y = 0.3; land = true; }
    p.mesh.position.copy(p.pos);
    p.mesh.rotation.y += dt * 30;
    if (!land) return false;
    const mesh = makeVortex();
    mesh.position.copy(p.pos);
    G.scene.add(mesh);
    this.zones.push({ kind: 'vortex', owner: p.owner, pos: p.pos.clone(), t: VORTEX_TIME, mesh, tick: VORTEX_TICK, age: 0 });
    G.effects.ring(p.pos.clone().setY(Math.max(0.05, p.pos.y - 0.25)), 0xe0b040, VORTEX_RADIUS, 0.5);
    sfx.explode(this.vol(p.owner) * 0.5);
    return true;
  }

  // ------------------------------------------------------------ Staff (healer)
  staff_shift(ent) {
    const G = this.G;
    for (const z of this.zones) if (z.kind === 'totem' && z.owner === ent) z.t = 0; // one at a time
    const pos = new THREE.Vector3(ent.pos.x, ent.pos.y, ent.pos.z);
    const mesh = makeTotem();
    mesh.position.copy(pos);
    G.scene.add(mesh);
    this.zones.push({ kind: 'totem', owner: ent, pos, t: TOTEM_TIME, mesh, tick: 0 });
    G.effects.ring(pos, 0x7dffb0, TOTEM_RADIUS, 0.6);
    sfx.shield(this.vol(ent));
  }
  staff_e(ent) {
    const G = this.G;
    const [fx, fz] = fwd(ent);
    const pos = new THREE.Vector3(ent.pos.x + fx * 2.6, ent.pos.y, ent.pos.z + fz * 2.6);
    const mesh = makeBarrier();
    mesh.position.copy(pos);
    mesh.rotation.y = ent.yaw;
    G.scene.add(mesh);
    mesh.updateMatrixWorld(true);
    G.addBlocker(mesh.userData.blocker);
    this.zones.push({ kind: 'barrier', owner: ent, pos, t: BARRIER_TIME, mesh, age: 0 });
    G.effects.burst(pos.clone().setY(pos.y + 1), 0x7dffb0, 20, 4);
    sfx.shield(this.vol(ent));
  }
  staff_q(ent) {
    const G = this.G;
    const pos = new THREE.Vector3(ent.pos.x, ent.pos.y, ent.pos.z);
    const mesh = makeGrove();
    mesh.position.copy(pos);
    G.scene.add(mesh);
    this.zones.push({ kind: 'sanctuary', owner: ent, pos, t: SANCTUARY_TIME, mesh, tick: 0, age: 0 });
    G.effects.ring(pos, 0x7dffb0, SANCTUARY_RADIUS, 0.8);
    sfx.ult(this.vol(ent));
  }
  /** Is this fighter standing in a friendly Sanctuary? (30% damage reduction) */
  inSanctuary(ent) {
    for (const z of this.zones) {
      if (z.kind === 'sanctuary' && z.owner.team === ent.team && z.pos.distanceTo(ent.pos) < SANCTUARY_RADIUS) return true;
    }
    return false;
  }
  removeZone(z) {
    this.G.scene.remove(z.mesh);
    if (z.kind === 'barrier') this.G.removeBlocker(z.mesh.userData.blocker);
  }
  updateZones(dt, playing) {
    const G = this.G;
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.t -= dt;
      if (z.t <= 0 || !z.owner) { this.removeZone(z); this.zones.splice(i, 1); continue; }
      const fade = Math.min(1, z.t / 0.4);
      if (z.kind === 'totem' || z.kind === 'sanctuary') {
        const tickLen = z.kind === 'totem' ? 0.5 : 0.25;
        const amount = z.kind === 'totem' ? TOTEM_HPS * tickLen : SANCTUARY_HPS * tickLen;
        const radius = z.kind === 'totem' ? TOTEM_RADIUS : SANCTUARY_RADIUS;
        z.tick -= dt;
        if (z.tick <= 0) {
          z.tick += tickLen;
          if (playing) {
            for (const a of G.allies(z.owner)) {
              if (a.alive && a.pos.distanceTo(z.pos) < radius && a.health < a.maxHealth) G.heal(a, amount * (isRooted(z.owner) ? ROOT_BONUS : 1), z.owner, true);
            }
          }
          G.effects.ring(z.pos, 0x7dffb0, radius * (z.kind === 'totem' ? 1 : 0.98), 0.4);
        }
        z.mesh.rotation.y += dt * (z.kind === 'totem' ? 1.5 : 0.2);
        if (z.kind === 'sanctuary') {
          z.age += dt;
          z.mesh.scale.setScalar(Math.min(1, z.age / 0.5) * fade);
          if (Math.random() < dt * 30) {
            const a = Math.random() * Math.PI * 2, r = Math.random() * SANCTUARY_RADIUS;
            G.effects.burst(new THREE.Vector3(z.pos.x + Math.cos(a) * r, z.pos.y + 0.2, z.pos.z + Math.sin(a) * r), 0x7dffb0, 1, 1.5);
          }
        } else {
          z.mesh.userData.orb.position.y = 1.55 + Math.sin(z.t * 4) * 0.06;
        }
      } else if (z.kind === 'vortex') {
        z.age += dt;
        z.mesh.rotation.y += dt * 9;
        z.mesh.scale.setScalar(Math.min(1, z.age / 0.2) * fade);
        z.tick -= dt;
        const tick = z.tick <= 0;
        if (tick) z.tick += VORTEX_TICK;
        for (const opp of G.opponents(z.owner)) {
          if (!opp.alive) continue;
          const dx = z.pos.x - opp.pos.x, dz = z.pos.z - opp.pos.z, d = Math.hypot(dx, dz);
          if (d > VORTEX_RADIUS || Math.abs(opp.pos.y - z.pos.y) > 2.5) continue;
          if (!(opp.juggT > 0) && !opp.dummy && d > 0.6) { // drag toward the centre; walls are resolved by the normal collision pass
            const pull = Math.min(d - 0.6, VORTEX_PULL * dt);
            opp.pos.x += (dx / d) * pull;
            opp.pos.z += (dz / d) * pull;
          }
          if (tick && playing) {
            G.effects.burst(new THREE.Vector3(opp.pos.x, opp.pos.y + 1, opp.pos.z), 0xe0b040, 4, 2);
            G.applyDamage(opp, VORTEX_DMG, z.owner, false);
          }
        }
        if (Math.random() < dt * 25) {
          const a = Math.random() * Math.PI * 2, r = VORTEX_RADIUS * (0.4 + Math.random() * 0.6);
          G.effects.burst(new THREE.Vector3(z.pos.x + Math.cos(a) * r, z.pos.y, z.pos.z + Math.sin(a) * r), 0xe0b040, 1, 1);
        }
      } else if (z.kind === 'barrier') {
        z.age += dt;
        z.mesh.scale.y = Math.min(1, z.age / 0.25) * fade;
        z.mesh.updateMatrixWorld(true);
      }
    }
  }
  /** Boomerang: flies out along the aim, then homes back to the thrower. */
  bat_shift(ent) {
    const G = this.G;
    const o = new THREE.Vector3(), dir = new THREE.Vector3();
    G.aimRay(ent, o, dir);
    const pos = o.clone().addScaledVector(dir, 0.6);
    pos.y -= 0.15;
    const mesh = makeBoomerang();
    mesh.position.copy(pos);
    G.scene.add(mesh);
    this.projectiles.push({ kind: 'boomerang', owner: ent, pos, dir, phase: 'out', travelled: 0, t: 4, mesh, hits: new Set() });
    sfx.throw(this.vol(ent));
    if (ent === G.player) G.vmAttack();
  }
  /** Home Run: dash to the nearest enemy within range and crit them. */
  bat_e(ent) {
    const G = this.G;
    const eye = new THREE.Vector3(ent.pos.x, ent.pos.y + 1.2, ent.pos.z), chest = new THREE.Vector3();
    let best = null, bestD = HOMERUN_RANGE;
    for (const opp of G.opponents(ent)) {
      if (!opp.alive) continue;
      const d = opp.pos.distanceTo(ent.pos);
      if (d < bestD && G.clearLine(eye, chest.set(opp.pos.x, opp.pos.y + 1.2, opp.pos.z))) { best = opp; bestD = d; }
    }
    if (!best) {
      if (ent === G.player) G.feed(`NO TARGET WITHIN ${HOMERUN_RANGE}m`, 'bad');
      return false;
    }
    ent.yaw = Math.atan2(-(best.pos.x - ent.pos.x), -(best.pos.z - ent.pos.z));
    ent.force = { type: 'lunge', target: best, t: 0.6, onArrive: (ok) => this.homeRun(ent, best, ok) };
    sfx.dash(this.vol(ent));
    if (ent === G.player) G.vmAttack();
  }
  homeRun(ent, opp, ok) {
    const G = this.G;
    if (!ok || !opp.alive || !ent.alive) return;
    const hitPos = new THREE.Vector3(opp.pos.x, opp.pos.y + 1.2, opp.pos.z);
    if (opp.deflectT > 0) {
      ent.stunT = Math.max(ent.stunT, 1);
      G.effects.burst(hitPos, 0x66f0ff, 14, 3);
      sfx.parry();
      G.feedFor(ent, opp, ent === G.player ? 'PARRIED — STUNNED!' : 'PARRY!', ent === G.player ? 'bad' : 'good');
      return;
    }
    if (!(opp.juggT > 0) && !opp.dummy) {
      const dx = opp.pos.x - ent.pos.x, dz = opp.pos.z - ent.pos.z, d = Math.hypot(dx, dz) || 1;
      opp.force = { type: 'knock', vx: (dx / d) * 15, vz: (dz / d) * 15, t: 0.25 };
      opp.vel.y = 5;
      opp.grounded = false;
      opp.stunT = Math.max(opp.stunT, 0.5);
    }
    G.effects.burst(hitPos, 0xffd23f, 26, 6);
    G.effects.ring(hitPos.clone().setY(opp.pos.y + 0.05), 0xffd23f, 2.2, 0.35);
    G.shake(opp === G.player ? 0.5 : 0.3);
    sfx.thud();
    G.feedFor(ent, opp, opp === G.player ? 'CRITICALLY HIT!' : 'HOME RUN — CRIT!', opp === G.player ? 'bad' : 'good');
    G.applyDamage(opp, HOMERUN_DMG, ent, false, true);
  }
  /** Rewind: fly back along the last 4 seconds of your path and restore the health you had then. */
  bat_q(ent) {
    const G = this.G;
    const path = [{ x: ent.pos.x, y: ent.pos.y, z: ent.pos.z, h: ent.health }, ...ent.hist.slice().reverse()];
    const oldest = path[path.length - 1];
    ent.hist = [];
    ent.stunT = 0;
    ent.vel.set(0, 0, 0);
    G.effects.ring(ent.pos, 0x66f0ff, 2, 0.4);
    ent.force = {
      type: 'rewind', path, t: REWIND_TIME, dur: REWIND_TIME,
      onEnd: () => {
        const gained = Math.max(0, oldest.h - ent.health);
        ent.health = Math.min(ent.maxHealth, Math.max(ent.health, oldest.h));
        ent.burnT = 0;
        G.effects.ring(ent.pos, 0x66f0ff, 2.4, 0.5);
        G.effects.burst(new THREE.Vector3(ent.pos.x, ent.pos.y + 1.1, ent.pos.z), 0x66f0ff, 24, 4);
        if (gained > 0) G.feedFor(ent, null, ent === G.player ? `REWOUND +${Math.round(gained)} HP` : `⚠ AI REWOUND +${Math.round(gained)} HP`, ent === G.player ? 'good' : 'bad');
      },
    };
    sfx.recon(this.vol(ent));
  }

  updateBoomerang(p, dt, playing) {
    const G = this.G;
    const o = p.owner;
    p.mesh.rotation.y += dt * 22;
    if (p.phase === 'out') {
      const len = BOOMERANG_SPEED * dt;
      const wall = G.worldHit(p.pos, p.dir, len);
      if (wall) {
        p.pos.copy(wall.point).addScaledVector(p.dir, -0.1);
        G.effects.burst(p.pos, 0xc8955a, 5, 2);
        p.phase = 'back';
        p.hits.clear();
      } else {
        p.pos.addScaledVector(p.dir, len);
        p.travelled += len;
        if (p.travelled >= BOOMERANG_RANGE) { p.phase = 'back'; p.hits.clear(); }
      }
    } else {
      // home back to the thrower (passes through walls on the way back)
      const to = new THREE.Vector3(o.pos.x, o.pos.y + 1.1 * sizeOf(o), o.pos.z).sub(p.pos);
      const d = to.length();
      if (d < 0.9 && o.alive) {
        if (o === G.player) sfx.reload();
        return true;
      }
      p.pos.addScaledVector(to.divideScalar(d || 1), Math.min(d, BOOMERANG_SPEED * 1.1 * dt));
    }
    p.mesh.position.copy(p.pos);
    if (playing) {
      const chest = new THREE.Vector3();
      for (const opp of G.opponents(o)) {
        if (!opp.alive || p.hits.has(opp)) continue;
        const s = sizeOf(opp);
        if (p.pos.distanceTo(chest.set(opp.pos.x, opp.pos.y + 1.0 * s, opp.pos.z)) > 0.75 * s + 0.2) continue;
        p.hits.add(opp);
        if (opp.deflectT > 0) {
          G.effects.burst(p.pos, 0x66f0ff, 12, 3);
          sfx.parry();
          if (p.phase === 'out') { p.phase = 'back'; p.hits.clear(); p.hits.add(opp); }
          continue;
        }
        G.effects.burst(p.pos, 0xff2a3a, 10, 3);
        sfx.thud();
        G.applyDamage(opp, BOOMERANG_DMG, o, false);
      }
    }
    return p.t <= 0;
  }

  /** Chain hook: flies out along the aim ray, yanks the first enemy it touches. Returns true when done. */
  updateHook(p, dt, playing) {
    const G = this.G;
    const from = G.ropeOrigin(p.owner, new THREE.Vector3());
    if (!p.owner.alive) p.phase = 'back';
    if (p.phase === 'out') {
      const len = HOOK_SPEED * dt;
      // the hook travels along the owner's aim ray (from the eye), so it lands where the crosshair is
      const tip = p.aimO.clone().addScaledVector(p.dir, p.travelled);
      let hitT = null, hitD = len;
      for (const opp of G.opponents(p.owner)) {
        if (!opp.alive) continue;
        const h = rayVsEntity(tip, p.dir, opp);
        if (h && h.dist <= hitD + 0.4) { hitD = h.dist; hitT = opp; }
      }
      const wall = G.worldHit(tip, p.dir, len);
      if (hitT && (!wall || hitD < wall.distance)) {
        p.travelled += hitD;
        p.pos.copy(tip).addScaledVector(p.dir, hitD);
        this.hookHit(p, hitT, playing);
      } else if (wall || p.travelled + len >= HOOK_RANGE) {
        p.travelled = Math.min(HOOK_RANGE, p.travelled + (wall ? wall.distance : len));
        p.pos.copy(p.aimO).addScaledVector(p.dir, p.travelled);
        if (wall) G.effects.burst(p.pos, 0xc0c8d8, 6, 2);
        p.phase = 'back';
      } else {
        p.travelled += len;
        p.pos.copy(tip).addScaledVector(p.dir, len);
      }
    } else if (p.phase === 'pull') {
      const t = p.target;
      p.pos.set(t.pos.x, t.pos.y + 1.1 * sizeOf(t), t.pos.z);
      if (!t.force || t.force.type !== 'pull' || !t.alive) p.phase = 'back';
    } else { // reel back in
      const d = from.distanceTo(p.pos);
      if (d < 0.8) return true;
      p.pos.lerp(from, Math.min(1, (HOOK_SPEED * 1.4 * dt) / d));
    }
    p.head.position.copy(p.pos);
    const len = from.distanceTo(p.pos);
    p.rope.visible = len > 0.1;
    p.rope.position.copy(from).lerp(p.pos, 0.5);
    p.rope.lookAt(p.pos);
    p.rope.scale.set(0.03, 0.03, len);
    return p.t <= 0;
  }

  hookHit(p, opp, playing) {
    const G = this.G;
    const hitPos = p.pos.clone();
    if (!playing) { p.phase = 'back'; return; }
    if (opp.deflectT > 0) {
      G.effects.burst(hitPos, 0x66f0ff, 14, 3);
      sfx.parry();
      G.feedFor(p.owner, opp, opp === G.player ? 'HOOK DEFLECTED!' : 'HOOK DEFLECTED', opp === G.player ? 'good' : 'bad');
      p.phase = 'back';
      return;
    }
    G.effects.burst(hitPos, 0xff2a3a, 12, 3);
    sfx.thud();
    G.feedFor(p.owner, opp, opp === G.player ? 'HOOKED!' : 'GOT HIM!', opp === G.player ? 'bad' : 'good');
    if (!(opp.juggT > 0)) {
      opp.force = { type: 'pull', owner: p.owner, t: 1.2 };
      opp.stunT = Math.max(opp.stunT, 0.5);
      opp.grounded = false;
      opp.vel.y = 3;
      p.target = opp;
      p.phase = 'pull';
    } else {
      p.phase = 'back';
    }
    G.applyDamage(opp, 20, p.owner, false);
  }

  /** Set someone on fire: BURN_TICKS ticks of BURN_DMG, refreshed (not stacked) on re-hit. */
  ignite(target, source) {
    target.burnT = BURN_TICKS * 0.5;
    target.burnTick = 0.5;
    target.burnSrc = source;
  }

  // ------------------------------------------------------------ per-frame
  update(dt, playing) {
    const G = this.G;
    for (const ent of G.entities()) {
      ent.cd.shift = Math.max(0, ent.cd.shift - dt);
      ent.cd.e = Math.max(0, ent.cd.e - dt);
      ent.stunT = Math.max(0, ent.stunT - dt);
      ent.deflectT = Math.max(0, ent.deflectT - dt);
      ent.furyT = Math.max(0, ent.furyT - dt);
      ent.stormT = Math.max(0, ent.stormT - dt);
      ent.railT = Math.max(0, ent.railT - dt);
      ent.reconT = Math.max(0, ent.reconT - dt);
      ent.juggT = Math.max(0, ent.juggT - dt);
      ent.breathT = Math.max(0, ent.breathT - dt);
      ent.overclockT = Math.max(0, ent.overclockT - dt);
      // Staff passive: rooted after 1s standing still -> regenerate
      if (ent.weapon.id === 'staff') {
        const moving = Math.hypot(ent.vel.x, ent.vel.z) > 0.6 || !ent.grounded || ent.force;
        ent.stillT = moving ? 0 : ent.stillT + dt;
        if (playing && ent.alive && isRooted(ent) && ent.health < ent.maxHealth) G.heal(ent, ROOT_REGEN * dt, ent, true);
      }
      if (ent.shieldT > 0) { ent.shieldT -= dt; if (ent.shieldT <= 0) ent.shield = 0; }
      ent.lastHurtT += dt;
      // Bat: remember the last 4s for Rewind (10 samples a second)
      if (ent.weapon.id === 'bat' && !(ent.force && ent.force.type === 'rewind')) {
        ent.histT += dt;
        if (ent.histT >= 0.1 && ent.alive) {
          ent.histT = 0;
          ent.hist.push({ x: ent.pos.x, y: ent.pos.y, z: ent.pos.z, h: ent.health });
          if (ent.hist.length > REWIND_SAMPLES) ent.hist.shift();
        }
      }
      if (ent.force && ent.force.type === 'rewind' && Math.random() < dt * 40) {
        G.effects.burst(new THREE.Vector3(ent.pos.x, ent.pos.y + 0.3 + Math.random() * 1.4, ent.pos.z), 0x66f0ff, 2, 1);
      }
      if (ent.burnT > 0) {
        ent.burnT -= dt;
        ent.burnTick -= dt;
        if (ent.alive && Math.random() < dt * 25) {
          G.effects.burst(new THREE.Vector3(ent.pos.x + (Math.random() - 0.5) * 0.5, ent.pos.y + 0.4 + Math.random() * 1.2, ent.pos.z + (Math.random() - 0.5) * 0.5), 0xff7a1a, 2, 1.5);
        }
        if (ent.burnTick <= 0) {
          ent.burnTick += 0.5;
          if (playing && ent.alive) G.applyDamage(ent, BURN_DMG, ent.burnSrc, false);
        }
        if (!ent.alive) ent.burnT = 0;
      }
      if (playing && ent.alive && !ent.dummy && !ultActive(ent)) ent.ult = Math.min(100, ent.ult + ULT_RATE.passive * G.ultMult() * dt);
      if (playing) this.checkContact(ent);
      this.updateRope(ent);
    }
    this.updateProjectiles(dt, playing);
    this.updateZones(dt, playing);
    // Juggernaut: shrug off any stun applied this frame
    for (const ent of G.entities()) if (ent.juggT > 0) ent.stunT = 0;
  }

  /** Sword dash / rocket punch hitting an opponent (one hit per dash). */
  checkContact(ent) {
    const f = ent.force;
    if (!f || ent.dashHit || (f.type !== 'dash' && f.type !== 'charge')) return;
    const G = this.G;
    if (!ent.alive) return;
    for (const opp of G.opponents(ent)) {
      if (!opp.alive) continue;
      const dx = opp.pos.x - ent.pos.x, dz = opp.pos.z - ent.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 1.4 || Math.abs(opp.pos.y - ent.pos.y) > 1.6) continue;
      ent.dashHit = true;
      const hitPos = new THREE.Vector3(opp.pos.x, opp.pos.y + 1.2, opp.pos.z);

      if (opp.deflectT > 0) { // parried
        ent.force = null;
        ent.stunT = Math.max(ent.stunT, 1);
        G.effects.burst(hitPos, 0x66f0ff, 14, 3);
        sfx.parry();
        G.feedFor(ent, opp, ent === G.player ? 'PARRIED — STUNNED!' : 'PARRY!', ent === G.player ? 'bad' : 'good');
        return;
      }
      if (f.type === 'dash' || opp.juggT > 0) {
        G.effects.burst(hitPos, 0xff2a3a, 14, 4);
        sfx.slash();
        G.applyDamage(opp, f.type === 'dash' ? 40 : 45, ent, false);
        if (f.type !== 'dash') ent.force = null;
      } else {
        const nx = dx / (d || 1), nz = dz / (d || 1);
        opp.force = { type: 'knock', vx: nx * 14, vz: nz * 14, t: 0.25 };
        opp.stunT = Math.max(opp.stunT, 0.6);
        ent.force = null;
        ent.vel.x *= 0.2; ent.vel.z *= 0.2; ent.vel.y *= 0.2;
        G.effects.burst(hitPos, 0xffaa33, 16, 4);
        G.shake(0.25);
        sfx.thud();
        G.applyDamage(opp, 45, ent, false);
      }
      return;
    }
  }

  updateRope(ent) {
    let rope = this.ropes.get(ent);
    const active = ent.force && ent.force.type === 'grapple';
    if (!active) { if (rope) rope.visible = false; return; }
    if (!rope) {
      rope = new THREE.Mesh(ropeGeo, new THREE.MeshBasicMaterial({ color: 0x9fe8ff }));
      this.G.scene.add(rope);
      this.ropes.set(ent, rope);
    }
    const from = this.G.ropeOrigin(ent, new THREE.Vector3());
    const to = ent.force.point.clone().setY(ent.force.point.y + 0.8);
    const len = from.distanceTo(to);
    rope.visible = len > 0.1;
    rope.position.copy(from).lerp(to, 0.5);
    rope.lookAt(to);
    rope.scale.set(0.02, 0.02, len);
  }

  updateProjectiles(dt, playing) {
    const G = this.G;
    const step = new THREE.Vector3();
    const chest = new THREE.Vector3();
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t -= dt;
      if (p.kind === 'hook') {
        if (this.updateHook(p, dt, playing)) { this.projectiles.splice(i, 1); G.scene.remove(p.mesh); }
        continue;
      }
      if (p.kind === 'key') {
        if (this.updateKey(p, dt, playing)) { this.projectiles.splice(i, 1); G.scene.remove(p.mesh); }
        continue;
      }
      if (p.kind === 'ball') {
        if (this.updateBall(p, dt, playing)) { this.projectiles.splice(i, 1); G.scene.remove(p.mesh); }
        continue;
      }
      if (p.kind === 'vortexBall') {
        if (this.updateVortexBall(p, dt)) { this.projectiles.splice(i, 1); G.scene.remove(p.mesh); }
        continue;
      }
      if (p.kind === 'boomerang') {
        if (this.updateBoomerang(p, dt, playing)) { this.projectiles.splice(i, 1); G.scene.remove(p.mesh); }
        continue;
      }
      if (p.kind === 'fire') {
        if (this.updateFire(p, dt, playing)) { this.projectiles.splice(i, 1); G.scene.remove(p.mesh); }
        continue;
      }
      p.vel.y -= 18 * dt;
      step.copy(p.vel).multiplyScalar(dt);
      const len = step.length();
      let explode = p.t <= 0;
      if (len > 0) {
        const hit = G.worldHit(p.pos, step.clone().divideScalar(len), len);
        if (hit) { p.pos.copy(hit.point).addScaledVector(step, -0.05 / len); explode = true; }
        else p.pos.add(step);
      }
      for (const opp of G.opponents(p.owner)) {
        if (opp.alive && p.pos.distanceTo(chest.set(opp.pos.x, opp.pos.y + 1, opp.pos.z)) < 1) explode = true;
      }
      p.mesh.position.copy(p.pos);
      if (explode) {
        this.projectiles.splice(i, 1);
        G.scene.remove(p.mesh);
        this.explodeFlash(p, playing);
      }
    }
  }

  /** Rolling wall of fire. Returns true when it's finished. */
  updateFire(p, dt, playing) {
    const G = this.G;
    p.age += dt;
    const speed = p.vel.length();
    if (speed > 0) {
      const dir = p.vel.clone().divideScalar(speed);
      const len = speed * dt;
      const from = p.pos.clone().setY(p.pos.y + 0.5);
      if (G.worldHit(from, dir, len + 0.3)) { p.vel.set(0, 0, 0); p.t = Math.min(p.t, 0.2); }
      else p.pos.addScaledVector(dir, len);
    }
    const m = p.mesh;
    m.position.copy(p.pos);
    const fade = Math.min(1, p.t / 0.2, p.age / 0.08);
    m.children.forEach((c, k) => { c.scale.y = (0.75 + 0.45 * Math.abs(Math.sin(p.age * 18 + k * 1.7))) * fade; });
    m.userData.mats.forEach((mat) => { mat.opacity = mat.userData.base * fade; });
    p.emberT -= dt;
    if (p.emberT <= 0) {
      p.emberT = 0.035;
      const side = (Math.random() - 0.5) * FIRE_WIDTH;
      const c = Math.cos(m.rotation.y), s = Math.sin(m.rotation.y);
      G.effects.burst(new THREE.Vector3(p.pos.x + c * side, p.pos.y + 0.3 + Math.random() * 0.8, p.pos.z - s * side), Math.random() < 0.5 ? 0xff7a1a : 0xffd23f, 2, 2.5);
    }
    if (playing && p.vel.lengthSq() > 0) {
      const fx = p.vel.x / speed, fz = p.vel.z / speed;
      for (const opp of G.opponents(p.owner)) {
        if (!opp.alive || p.hits.has(opp)) continue;
        const rx = opp.pos.x - p.pos.x, rz = opp.pos.z - p.pos.z;
        const along = rx * fx + rz * fz, lateral = Math.abs(rx * fz - rz * fx);
        if (Math.abs(along) > 1.1 || lateral > FIRE_WIDTH / 2 + 0.3 || Math.abs(opp.pos.y - p.pos.y) > 1.6) continue;
        p.hits.add(opp);
        const hitPos = new THREE.Vector3(opp.pos.x, opp.pos.y + 1, opp.pos.z);
        if (opp.deflectT > 0) {
          G.effects.burst(hitPos, 0x66f0ff, 14, 3);
          sfx.parry();
          G.feedFor(p.owner, opp, opp === G.player ? 'FIRE BLOCKED!' : 'FIRE BLOCKED', opp === G.player ? 'good' : 'bad');
          continue;
        }
        G.effects.burst(hitPos, 0xff7a1a, 16, 4);
        sfx.thud();
        this.ignite(opp, p.owner);
        G.feedFor(p.owner, opp, opp === G.player ? 'YOU ARE BURNING!' : 'ENEMY BURNING!', opp === G.player ? 'bad' : 'good');
        G.applyDamage(opp, FIRE_DMG, p.owner, false);
      }
    }
    return p.t <= 0;
  }

  explodeFlash(p, playing) {
    const G = this.G;
    G.effects.burst(p.pos, 0xffffff, 22, 6);
    G.effects.ring(p.pos.clone().setY(Math.max(0.05, p.pos.y - 0.3)), 0xffffff, FLASH_RADIUS, 0.45);
    sfx.explode(this.vol(p.owner) * 0.7);
    if (!playing) return;
    for (const opp of G.opponents(p.owner)) {
      if (!opp.alive) continue;
      const chest = new THREE.Vector3(opp.pos.x, opp.pos.y + 1.2, opp.pos.z);
      const d = p.pos.distanceTo(chest);
      if (d < FLASH_RADIUS && G.clearLine(p.pos, chest)) {
        opp.stunT = Math.max(opp.stunT, 1.0);
        if (opp === G.player) { G.flash(1); sfx.stun(); }
        G.feedFor(p.owner, opp, opp === G.player ? 'FLASHED!' : 'ENEMY FLASHED!', opp === G.player ? 'bad' : 'good');
        G.applyDamage(opp, 35, p.owner, false);
      }
    }
  }
}

const HOOK_SPEED = 55, HOOK_RANGE = 22;
const PATCH_HEAL = 120;
const BLINK_DIST = 9, HOTFIX_RADIUS = 12, HOTFIX_HEAL = 110, OVERCLOCK_TIME = 7, KEY_LIFE = 1.4;
// keycap healing assist: home on teammates within 7m and ~30° of the flight path; big hit radius on teammates
const KEY_HOME_RANGE = 7, KEY_HOME_COS = Math.cos(0.5), KEY_TURN = 9, KEY_ALLY_RADIUS = 0.75;
const TOTEM_TIME = 10, TOTEM_RADIUS = 8, TOTEM_HPS = 20;
const BARRIER_TIME = 5, SANCTUARY_TIME = 7, SANCTUARY_RADIUS = 9, SANCTUARY_HPS = 40;
const ROOT_REGEN = 8, ROOT_BONUS = 1.5;
export const ROOT_HEAL_BONUS = ROOT_BONUS;

const keyMats = [0xe8ffe0, 0xb8ff8a, 0x76ff03].map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: 0x2a6000, emissiveIntensity: 0.6, roughness: 0.4 }));
const keyGeo = new THREE.BoxGeometry(0.11, 0.06, 0.11);
function makeKeycap() {
  const m = new THREE.Mesh(keyGeo, keyMats[Math.floor(Math.random() * keyMats.length)]);
  return m;
}
function makeTotem() {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.9 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 1.4, 8), wood);
  pole.position.y = 0.7;
  pole.castShadow = true;
  const face = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.05), new THREE.MeshStandardMaterial({ color: 0x3d8b5a }));
  face.position.set(0, 1.0, 0.15);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), new THREE.MeshBasicMaterial({ color: 0x7dffb0 }));
  orb.position.y = 1.55;
  const leaves = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.05, 6, 12), new THREE.MeshStandardMaterial({ color: 0x2f8a3c }));
  leaves.rotation.x = Math.PI / 2;
  leaves.position.y = 1.38;
  g.add(pole, face, orb, leaves); // no lights here: adding lights at runtime recompiles every shader
  g.userData.orb = orb;
  return g;
}
function makeBarrier() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x2f8a5a, emissive: 0x1d6b44, emissiveIntensity: 0.6, transparent: true, opacity: 0.75, roughness: 0.6 });
  const wall = new THREE.Mesh(new THREE.BoxGeometry(5, 2.6, 0.25), mat);
  wall.position.y = 1.3;
  g.add(wall);
  const vine = new THREE.MeshStandardMaterial({ color: 0x1b5e20, roughness: 0.8 });
  for (let i = 0; i < 7; i++) {
    const v = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 2.7, 6), vine);
    v.position.set(-2.25 + i * 0.75, 1.3, 0);
    v.rotation.z = (i % 2 ? 1 : -1) * 0.12;
    g.add(v);
  }
  g.userData.blocker = wall; // shots raycast against this
  return g;
}
function makeGrove() {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(SANCTUARY_RADIUS, 40),
    new THREE.MeshBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0.16, depthWrite: false }));
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.03;
  const edge = new THREE.Mesh(new THREE.TorusGeometry(SANCTUARY_RADIUS, 0.06, 6, 64), new THREE.MeshBasicMaterial({ color: 0x7dffb0 }));
  edge.rotation.x = Math.PI / 2;
  edge.position.y = 0.05;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 2.4, 8), new THREE.MeshStandardMaterial({ color: 0x6b4a2b }));
  trunk.position.y = 1.2;
  const crown = new THREE.Mesh(new THREE.SphereGeometry(1.4, 12, 10), new THREE.MeshStandardMaterial({ color: 0x3ea65a, emissive: 0x1b5e20, emissiveIntensity: 0.5 }));
  crown.position.y = 3.0;
  g.add(disc, edge, trunk, crown);
  return g;
}
const BOOMERANG_SPEED = 28, BOOMERANG_RANGE = 18, BOOMERANG_DMG = 35;
const HOMERUN_RANGE = 10, HOMERUN_DMG = 110;
const REWIND_SAMPLES = 40, REWIND_TIME = 0.6; // 40 samples x 0.1s = 4 seconds
const boomMat = new THREE.MeshStandardMaterial({ color: 0xc8955a, roughness: 0.6 });
const boomTipMat = new THREE.MeshStandardMaterial({ color: 0xf48fb1, roughness: 0.5 });
function makeBoomerang() {
  const g = new THREE.Group();
  for (const s of [1, -1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.03, 0.09), boomMat);
    arm.position.set(0.14 * s, 0, 0.08);
    arm.rotation.y = 0.6 * s;
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.035, 0.095), boomTipMat);
    tip.position.set(0.17 * s, 0, 0);
    arm.add(tip);
    g.add(arm);
  }
  return g;
}
const hookGeo = new THREE.TetrahedronGeometry(0.14);
const hookMat = new THREE.MeshStandardMaterial({ color: 0xc0c8d8, metalness: 0.9, roughness: 0.3 });
const chainMat = new THREE.MeshStandardMaterial({ color: 0x8a919e, metalness: 0.8, roughness: 0.4 });
const FIRE_SPEED = 20, FIRE_RANGE = 20, FIRE_WIDTH = 3, FIRE_DMG = 30, BURN_DMG = 4, BURN_TICKS = 6;
const flameGeo = new THREE.ConeGeometry(0.32, 1.4, 8, 1, true);
flameGeo.translate(0, 0.7, 0);
const coreGeo = new THREE.ConeGeometry(0.18, 0.9, 8, 1, true);
coreGeo.translate(0, 0.45, 0);
function makeFireWall() {
  const g = new THREE.Group();
  const outer = new THREE.MeshBasicMaterial({ color: 0xff5a1a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const inner = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  outer.userData.base = 0.85;
  inner.userData.base = 0.9;
  const n = 7;
  for (let k = 0; k < n; k++) {
    const x = (k / (n - 1) - 0.5) * FIRE_WIDTH;
    const f = new THREE.Mesh(flameGeo, outer);
    f.position.set(x, 0, 0);
    g.add(f);
    const c = new THREE.Mesh(coreGeo, inner);
    c.position.set(x + 0.12, 0, -0.05);
    g.add(c);
  }
  g.userData.mats = [outer, inner];
  return g;
}

const BALL_LIFE = 2, BALL_DROP = 0.12, BALL_JOLT = 0.25, GOLD_STUN = 0.6, PERFECT_SPIN_TIME = 6;
const VORTEX_TIME = 2.5, VORTEX_RADIUS = 4.5, VORTEX_PULL = 4.5, VORTEX_TICK = 0.5, VORTEX_DMG = 12;
const ballGeo = new THREE.SphereGeometry(0.09, 16, 12);
const ballGrooveGeo = new THREE.TorusGeometry(0.09, 0.012, 6, 20);
const ballMats = [
  new THREE.MeshStandardMaterial({ color: 0xdfe5ee, metalness: 0.95, roughness: 0.18 }),
  new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xb07a00, emissiveIntensity: 0.8, metalness: 0.9, roughness: 0.2 }),
];
const grooveMat = new THREE.MeshStandardMaterial({ color: 0x3a3f48, metalness: 0.8, roughness: 0.4 });
/** Steel ball with two grooves (they show the spin). */
function makeSteelBall(gold) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(ballGeo, ballMats[gold ? 1 : 0]));
  const a = new THREE.Mesh(ballGrooveGeo, grooveMat);
  const b = new THREE.Mesh(ballGrooveGeo, grooveMat);
  b.rotation.x = Math.PI / 2;
  g.add(a, b);
  return g;
}
function makeVortex() {
  const g = new THREE.Group();
  const ball = makeSteelBall(false);
  ball.scale.setScalar(2.2);
  g.add(ball);
  const mat = new THREE.MeshBasicMaterial({ color: 0xe0b040, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
  for (let i = 0; i < 3; i++) { // swirl rings shrinking toward the centre
    const r = new THREE.Mesh(new THREE.TorusGeometry(VORTEX_RADIUS * (0.35 + i * 0.3), 0.04, 6, 48, Math.PI * 1.4), mat);
    r.rotation.x = Math.PI / 2;
    r.rotation.z = i * 2.1;
    r.position.y = -0.25 + i * 0.05;
    g.add(r);
  }
  return g;
}
