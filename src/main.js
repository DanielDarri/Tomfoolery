import * as THREE from 'three';
import './style.css';
import { WEAPONS, DIFFICULTY, BASE_SPEED, GRAVITY, JUMP_VEL, ROUNDS_TO_WIN, ULT_RATE } from './config.js';
import { buildArena, buildLights } from './arena.js';
import { createCharacter } from './character.js';
import { ViewModel } from './viewmodel.js';
import { AIController } from './ai.js';
import { Effects } from './effects.js';
import { Abilities, resetAbilities, ultActive, SLOTS, atkSpeed, isRooted, ROOT_HEAL_BONUS } from './abilities.js';
import { sfx, initAudio } from './audio.js';
import { NavGrid } from './nav.js';
import { skinsFor, getSkin } from './skins.js';
import { EYE, HEAD_Y, RADIUS, rayVsEntity, resolveCircle, groundHeight, blockedAt, sizeOf } from './physics.js';

// ---------------------------------------------------------------- setup
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.autoClear = false;
document.getElementById('app').appendChild(renderer.domElement);
const canvas = renderer.domElement;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e1c);
scene.fog = new THREE.Fog(0x0b0e1c, 35, 90);

const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 300);
camera.rotation.order = 'YXZ';
scene.add(camera);

const sun = buildLights(scene);
const duelArena = buildArena(scene, 'duel');
const practiceArena = buildArena(scene, 'practice');
const tdmArena = buildArena(scene, 'tdm');
practiceArena.group.visible = false;
tdmArena.group.visible = false;
let arena = duelArena;
let nav = null; // pathfinding grid for the big map, built on first use
function useArena(a) {
  arena = a;
  for (const x of [duelArena, practiceArena, tdmArena]) x.group.visible = x === a;
  const big = a === tdmArena;
  scene.fog.near = big ? 45 : 35;
  scene.fog.far = big ? 150 : 90;
  scene.background.set(big ? 0x121a30 : a === duelArena ? 0x15112a : 0x0b0e1c);
  scene.fog.color.copy(scene.background);
  if (big && !nav) nav = new NavGrid(tdmArena.colliders, tdmArena.half);
}
const effects = new Effects(scene);
const viewModel = new ViewModel();
const raycaster = new THREE.Raycaster();
/** Sniper aim laser (one per bot). */
function makeLaser() {
  const l = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ color: 0xff2030, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  l.visible = false;
  l.renderOrder = 998;
  scene.add(l);
  return l;
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  viewModel.resize(innerWidth / innerHeight);
  renderer.setSize(innerWidth, innerHeight);
});

// ---------------------------------------------------------------- entities
function makeEntity() {
  const e = {
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), grounded: true,
    yaw: 0, pitch: 0, health: 1000, maxHealth: 1000, weapon: WEAPONS.sword,
    ammo: 0, cooldown: 0, reloadT: 0, alive: true, steerSide: 1,
  };
  resetAbilities(e, false);
  return e;
}
const player = makeEntity();
player.team = 0;
player.name = 'You';
player.scopeAmt = 0;
player.moving = false;
player.deathT = 0;
const enemy = makeEntity(); // the duel opponent (and the fighter in the menu backdrop)
enemy.team = 1;
enemy.name = 'AI';
enemy.model = createCharacter(0xe0413b);
scene.add(enemy.model.group);
enemy.ai = new AIController(enemy);
enemy.laser = makeLaser();
setupBot(enemy);
const ai = enemy.ai;

// ---------------------------------------------------------------- Team Deathmatch
const TEAM = [
  { name: 'BLUE', color: 0x3da5ff, css: '#3da5ff' },
  { name: 'RED', color: 0xff4d5e, css: '#ff4d5e' },
];
const BOT_NAMES = ['Holly', 'Jingle', 'Frost', 'Comet', 'Blitzen', 'Dasher', 'Cupid', 'Vixen', 'Pepper', 'Sprout', 'Tinsel', 'Nutmeg', 'Sleet', 'Ivy', 'Cocoa'];
const RESPAWN_TIME = 4, SPAWN_SHIELD = 1.5;
const tdmBots = [];   // all bots in the current Team Deathmatch (both teams)
const tdm = { score: [0, 0], limit: 20 };
let lastFoe = null, lastFoeT = -99; // enemy shown in the top health bar (Team Deathmatch)
const ASSIST_WINDOW = 10;   // damage within this many seconds before a kill earns an assist
const SAVE_HP = 0.1, SAVE_WINDOW = 4; // heal someone under 10% HP and they survive 4s more = ally saved
let gameT = 0;              // seconds of play (pauses don't count)
const saves = [];           // pending saves: { target, healer, life, t }

/** Per-bot AI context: who it's fighting, line of sight, and a path around walls. */
function setupBot(b) {
  const eye = new THREE.Vector3();
  b.target = null;
  b.retargetT = 0;
  b.path = null;
  b.pathT = 0;
  b.ctx = {
    target: null,
    los() {
      const t = b.target;
      eye.set(b.pos.x, b.pos.y + EYE * sizeOf(b), b.pos.z);
      return canSee(eye, t, HEAD_Y * sizeOf(t)) || canSee(eye, t, 1.0);
    },
    nav: () => navDir(b),
    /** How many teammates (including me) within r are below frac health. */
    alliesHurt(r, frac) {
      let n = 0;
      for (const a of alliesOf(b)) if (a.alive && a.health < a.maxHealth * frac && a.pos.distanceTo(b.pos) < r) n++;
      return n;
    },
  };
}

function makeBot(i) {
  const b = makeEntity();
  b.model = createCharacter(0xe0413b);
  b.model.group.visible = false;
  scene.add(b.model.group);
  b.ai = new AIController(b);
  b.laser = makeLaser();
  setupBot(b);
  return b;
}

/** Bots in play for the current mode. */
function activeBots() {
  return mode === 'tdm' ? tdmBots : mode === 'duel' ? [enemy] : [];
}

// ---------------------------------------------------------------- practice mode
let mode = 'duel'; // 'duel' | 'practice'
const dummies = [];
let lastDummy = null;
const practice = { combo: 0, comboStart: 0, lastHit: -99, best: 0 };
function makeDummy(home) {
  const d = makeEntity();
  d.dummy = true;
  d.home = home.clone();
  d.model = createCharacter(0xc9a26b);
  d.model.setWeapon('none');
  d.model.group.visible = false;
  scene.add(d.model.group);
  return d;
}
function resetDummy(d) {
  d.pos.copy(d.home);
  d.vel.set(0, 0, 0);
  d.maxHealth = d.health = +settings.dummyHp || 500;
  d.alive = true;
  resetAbilities(d, false);
  d.model.reset();
}
const duelPair = [];
function fighters() {
  if (mode === 'tdm') return [player, ...tdmBots];
  duelPair[0] = player; duelPair[1] = enemy;
  return duelPair;
}
function opponentsOf(ent) {
  if (mode === 'practice') return ent === player ? dummies : [player];
  if (mode !== 'tdm') return ent === player ? [enemy] : [player];
  return fighters().filter((f) => f.team !== ent.team);
}
function allEntities() {
  return mode === 'practice' ? [player, enemy, ...dummies] : fighters();
}

// ---------------------------------------------------------------- UI
const $ = (id) => document.getElementById(id);
const ui = {
  hud: $('hud'), menu: $('menu'), pause: $('pause'), end: $('end'),
  crosshair: $('crosshair'), hitmarker: $('hitmarker'), scope: $('scope'), vignette: $('vignette'),
  flash: $('flash'), tint: $('tint'), status: $('status'), feed: $('feed'),
  scoreP: $('score-p'), scoreA: $('score-a'), roundLabel: $('round-label'),
  enemyWeapon: $('enemy-weapon'), enemyHp: $('enemy-hp'), enemyShield: $('enemy-shield'), enemyStatus: $('enemy-status'),
  hpText: $('hp-text'), hpFill: $('hp-fill'), shieldFill: $('shield-fill'), weaponName: $('weapon-name'), ammo: $('ammo'),
  center: $('center'), centerMain: $('center-main'), centerSub: $('center-sub'),
  lockHint: $('lock-hint'), endTitle: $('end-title'), endSub: $('end-sub'),
  ppStats: $('pp-stats'), dmgLayer: $('dmg-layer'), enemyLabel: $('enemy-label'), enemyBox: document.querySelector('#top .enemy'),
};
const abEls = {};
for (const s of SLOTS) {
  const el = document.querySelector(`.ab[data-slot="${s}"]`);
  abEls[s] = { el, cd: el.querySelector('.cd'), ico: el.querySelector('.ico'), num: el.querySelector('.num'), nm: el.querySelector('.nm') };
}

const settings = {
  playerWeapon: 'sword', aiWeapon: 'random', difficulty: 'normal', sens: 1, assist: 'off',
  dummyHp: 500, practiceUlt: 'fast', skins: {},
  playMode: 'duel', teamSize: 4, killLimit: 20,
};
try { Object.assign(settings, JSON.parse(localStorage.getItem('arena-duel-settings') || '{}')); } catch {}
if (!settings.skins || typeof settings.skins !== 'object') settings.skins = {};
const skinOf = (weaponId) => getSkin(weaponId, settings.skins[weaponId]);
function saveSettings() {
  try { localStorage.setItem('arena-duel-settings', JSON.stringify(settings)); } catch {}
}

const KEY_LABEL = { shift: 'SHIFT', e: 'E', q: 'Q' };
const keyLabel = (w, slot) => (w.keys && w.keys[slot]) || KEY_LABEL[slot];
const PRACTICE_ULT = { normal: 1, fast: 8, infinite: 1 };
const WEAPON_IDS = Object.keys(WEAPONS);
if (!WEAPONS[settings.playerWeapon]) settings.playerWeapon = 'sword';
if (settings.aiWeapon !== 'random' && !WEAPONS[settings.aiWeapon]) settings.aiWeapon = 'random';

// ---------------------------------------------------------------- menu screens
let screen = 'home'; // 'home' | 'play' | 'practice' | 'customize'
let custWeapon = settings.playerWeapon; // fighter shown in Customize

function showScreen(name) {
  screen = name;
  for (const s of ['home', 'play', 'practice', 'customize']) $(`scr-${s}`).classList.toggle('hidden', s !== name);
  ui.menu.classList.toggle('cust', name === 'customize');
  if (name === 'play' || name === 'practice') $(`scr-${name}`).querySelector('.picker-slot').append($('picker'));
  if (name === 'customize') custWeapon = settings.playerWeapon;
  refreshMenu();
}

function segButtons(host, options, key) {
  for (const [val, label] of options) {
    const b = document.createElement('button');
    b.textContent = label;
    b.dataset.val = val;
    b.onclick = () => { settings[key] = val; refreshMenu(); };
    host.append(b);
  }
}

function buildMenu() {
  const roster = $('roster');
  const custRoster = $('cust-roster');
  for (const w of Object.values(WEAPONS)) {
    const el = document.createElement('button');
    el.className = 'tile';
    el.dataset.id = w.id;
    el.style.setProperty('--c', w.color);
    el.innerHTML = `<div class="tile-icon">${w.icon}</div><div class="tile-name">${w.name}</div><div class="tile-role">${w.role}</div><div class="tile-skin"></div>`;
    el.onclick = () => { settings.playerWeapon = w.id; refreshMenu(); };
    roster.append(el);
    const c = document.createElement('button');
    c.className = 'tile';
    c.dataset.id = w.id;
    c.style.setProperty('--c', w.color);
    c.innerHTML = `<div class="tile-icon">${w.icon}</div><div class="tile-name">${w.name}</div><div class="tile-skin"></div>`;
    c.onclick = () => { custWeapon = w.id; refreshMenu(); };
    custRoster.append(c);
  }
  const opp = $('ai-weapon');
  for (const [val, icon, label, color] of [['random', '🎲', 'Random', '#8b93b8'], ...Object.values(WEAPONS).map((w) => [w.id, w.icon, w.name, w.color])]) {
    const b = document.createElement('button');
    b.dataset.val = val;
    b.style.setProperty('--c', color);
    b.innerHTML = `<span>${icon}</span>${label}`;
    b.onclick = () => { settings.aiWeapon = val; refreshMenu(); };
    opp.append(b);
  }
  segButtons($('difficulty'), [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], 'difficulty');
  segButtons($('play-mode'), [['duel', '⚔️ Duel 1v1'], ['tdm', '🚩 Team Deathmatch']], 'playMode');
  segButtons($('team-size'), [[2, '2v2'], [3, '3v3'], [4, '4v4'], [5, '5v5']], 'teamSize');
  segButtons($('kill-limit'), [[10, '10'], [20, '20'], [30, '30'], [50, '50']], 'killLimit');
  segButtons($('assist'), [['off', 'Off'], ['light', 'Light'], ['strong', 'Strong']], 'assist');
  segButtons($('dummy-hp'), [[250, '250'], [500, '500'], [1000, '1000'], [2000, '2000']], 'dummyHp');
  segButtons($('practice-ult'), [['normal', 'Normal'], ['fast', 'Fast ×8'], ['infinite', 'Always full']], 'practiceUlt');
  const sens = $('sens');
  sens.value = settings.sens;
  sens.oninput = () => { settings.sens = +sens.value; refreshMenu(); };

  document.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => { initAudio(); sfx.beep(false); showScreen(b.dataset.go); }; });
  document.querySelectorAll('#menu .back').forEach((b) => { b.onclick = () => showScreen('home'); });

  addEventListener('keydown', (e) => {
    if (state !== 'menu') return;
    if (e.code === 'Escape' && screen !== 'home') { showScreen('home'); return; }
    if (e.code !== 'ArrowLeft' && e.code !== 'ArrowRight') return;
    const step = e.code === 'ArrowRight' ? 1 : -1;
    const cycle = (id) => WEAPON_IDS[(WEAPON_IDS.indexOf(id) + step + WEAPON_IDS.length) % WEAPON_IDS.length];
    if (screen === 'customize') custWeapon = cycle(custWeapon);
    else if (screen === 'play' || screen === 'practice') settings.playerWeapon = cycle(settings.playerWeapon);
    else return;
    refreshMenu();
  });
  refreshMenu();
}

function renderSkins() {
  const host = $('skin-list');
  const w = WEAPONS[custWeapon];
  const equipped = skinOf(custWeapon).id;
  host.innerHTML = '';
  for (const sk of skinsFor(custWeapon)) {
    const b = document.createElement('button');
    b.className = 'skin' + (sk.id === equipped ? ' equipped' : '') + (sk.id !== 'default' ? ' festive' : '');
    b.innerHTML = `<div class="skin-ico">${sk.icon}</div>
      <div class="skin-text"><b>${sk.name}</b><p>${sk.desc}</p></div>
      <div class="skin-tag">${sk.id === equipped ? 'EQUIPPED' : 'EQUIP'}</div>`;
    b.onclick = () => { settings.skins[custWeapon] = sk.id; refreshMenu(); };
    host.append(b);
  }
  const sk = skinOf(custWeapon);
  $('preview-label').innerHTML = `<span>${w.icon} ${w.name.toUpperCase()}</span><b>${sk.name}</b>`;
}

let shownFighter = null;
function renderFighter(w) {
  const host = $('fighter');
  host.style.setProperty('--c', w.color);
  const stat = (label, v) =>
    `<div class="stat"><span>${label}</span><div class="pips">${Array.from({ length: 10 }, (_, i) =>
      `<i class="${i < Math.floor(v) ? 'on' : i < v ? 'half' : ''}"></i>`).join('')}</div></div>`;
  const abl = SLOTS.map((s) => {
    const a = w.abilities[s];
    const cd = s === 'q' ? 'ULTIMATE' : `${a.cd}s`;
    return `<div class="ability${s === 'q' ? ' ult' : ''}">
      <div class="ability-icon">${a.icon}<kbd>${keyLabel(w, s)}</kbd></div>
      <div class="ability-text"><div class="ability-top"><b>${a.name}</b><small>${cd}</small></div><p>${a.desc}</p></div>
    </div>`;
  }).join('');
  host.innerHTML = `
    <div class="portrait">
      <div class="portrait-icon">${w.icon}</div>
      <div class="portrait-info">
        <div class="portrait-name">${w.name}</div>
        <div class="chips"><span class="chip role">${w.role}</span><span class="chip">${w.maxHealth} HP</span><span class="chip">${w.type === 'melee' ? 'Melee' : 'Ranged'}</span></div>
        <p class="portrait-desc">${w.desc}</p>
        <div class="stats">${stat('Damage', w.stats.damage)}${stat('Speed', w.stats.speed)}${stat('Health', w.stats.health)}${stat('Range', w.stats.range)}</div>
      </div>
    </div>
    <div class="abilities-list">${abl}${w.extra ? `<div class="ability extra">
      <div class="ability-icon">${w.extra.icon}<kbd>${w.extra.key}</kbd></div>
      <div class="ability-text"><div class="ability-top"><b>${w.extra.name}</b><small>${w.extra.key === 'RMB' ? 'RIGHT CLICK' : 'PASSIVE'}</small></div><p>${w.extra.desc}</p></div>
    </div>` : ''}</div>`;
  host.classList.remove('enter');
  void host.offsetWidth; // restart the entrance animation
  host.classList.add('enter');
}

function refreshMenu() {
  document.querySelectorAll('#roster .tile').forEach((c) => c.classList.toggle('selected', c.dataset.id === settings.playerWeapon));
  document.querySelectorAll('#cust-roster .tile').forEach((c) => c.classList.toggle('selected', c.dataset.id === custWeapon));
  document.querySelectorAll('.tile .tile-skin').forEach((el) => {
    const sk = skinOf(el.parentElement.dataset.id);
    el.textContent = sk.id === 'default' ? '' : sk.icon;
    el.title = sk.name;
  });
  document.querySelectorAll('#play-mode button').forEach((b) => b.classList.toggle('active', b.dataset.val === settings.playMode));
  document.querySelectorAll('#team-size button').forEach((b) => b.classList.toggle('active', +b.dataset.val === +settings.teamSize));
  document.querySelectorAll('#kill-limit button').forEach((b) => b.classList.toggle('active', +b.dataset.val === +settings.killLimit));
  const isTdm = settings.playMode === 'tdm';
  $('duel-opts').classList.toggle('hidden', isTdm);
  $('tdm-opts').classList.toggle('hidden', !isTdm);
  $('start').textContent = isTdm ? 'START TEAM DEATHMATCH' : 'START MATCH';
  $('play-sub').textContent = isTdm
    ? `${settings.teamSize}v${settings.teamSize} with AI teammates · big map · first team to ${settings.killLimit} kills`
    : 'Duel vs AI · first to 3 rounds';
  document.querySelectorAll('#dummy-hp button').forEach((b) => b.classList.toggle('active', +b.dataset.val === +settings.dummyHp));
  document.querySelectorAll('#practice-ult button').forEach((b) => b.classList.toggle('active', b.dataset.val === settings.practiceUlt));
  document.querySelectorAll('#ai-weapon button').forEach((b) => b.classList.toggle('active', b.dataset.val === settings.aiWeapon));
  document.querySelectorAll('#difficulty button').forEach((b) => b.classList.toggle('active', b.dataset.val === settings.difficulty));
  document.querySelectorAll('#assist button').forEach((b) => b.classList.toggle('active', b.dataset.val === settings.assist));
  $('sens-val').textContent = (+settings.sens).toFixed(1);
  if (shownFighter !== settings.playerWeapon) {
    shownFighter = settings.playerWeapon;
    renderFighter(WEAPONS[shownFighter]);
  }
  if (screen === 'customize') renderSkins();
  if (!ui.menu.classList.contains('hidden')) previewFighter(screen === 'customize' ? custWeapon : settings.playerWeapon);
  saveSettings();
}
/** The character standing in the menu backdrop shows the selected fighter in its equipped skin. */
let previewId = null, previewSkin = null;
function previewFighter(id) {
  const sk = skinOf(id);
  if (previewId === id && previewSkin === sk) return;
  previewId = id; previewSkin = sk;
  enemy.weapon = WEAPONS[id];
  enemy.model.setSkin(sk);
  enemy.model.setWeapon(id);
}

buildMenu();

let centerT = 0;
function showCenter(main, sub = '', cls = '', duration = 0) {
  ui.centerMain.textContent = main;
  ui.centerSub.textContent = sub;
  ui.center.className = 'show ' + cls;
  centerT = duration;
}
function hideCenter() { ui.center.className = ''; }

let hitT = 0;
function showHitmarker(big) {
  ui.hitmarker.className = 'show' + (big ? ' kill' : '');
  hitT = big ? 0.3 : 0.12;
}

/** In Team Deathmatch, only show combat messages the player is part of. */
function feedFor(actor, target, text, cls = '') {
  if (mode !== 'tdm' || actor === player || target === player) feed(text, cls);
}

function feed(text, cls = '') {
  const el = document.createElement('div');
  el.className = 'msg ' + cls;
  el.textContent = text;
  ui.feed.prepend(el);
  while (ui.feed.children.length > 4) ui.feed.lastChild.remove();
  setTimeout(() => el.classList.add('fade'), 2200);
  setTimeout(() => el.remove(), 2700);
}

// ---------------------------------------------------------------- input
const keys = {};
const CLICK_BUFFER = 0.3; // seconds a semi-auto click stays queued
// Keyboard fire keys, so TrackPoint / touchpad players don't have to click while steering the camera
const FIRE_KEY = 'KeyF', ALT_KEY = 'KeyC';
const fireHeld = () => mouseDown || !!keys[FIRE_KEY];
const altHeld = () => rightDown || !!keys[ALT_KEY];
let triggerT = 0;
let mouseDown = false, rightDown = false, triggerQueued = false, rightQueued = false, jumpQueued = false;
let devLock = false; // dev-only: lets automated tests act without pointer lock
const isLocked = () => devLock || document.pointerLockElement === canvas;
/** Which ability slot a key triggers for this fighter (the Bat has his second ability on R). */
function abilitySlotFor(w, code) {
  for (const s of SLOTS) {
    const k = keyLabel(w, s);
    if (k === 'SHIFT' ? code === 'ShiftLeft' || code === 'ShiftRight' : code === `Key${k}`) return s;
  }
  return null;
}

function lockPointer() {
  try {
    const p = canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
  } catch {}
}

addEventListener('keydown', (e) => {
  if (e.repeat) return;
  keys[e.code] = true;
  if (e.code === 'Space') { e.preventDefault(); jumpQueued = true; }
  if (e.code === 'Backquote') { e.preventDefault(); toggleAimbot(); }
  if (e.code === FIRE_KEY) triggerQueued = true;
  if (e.code === ALT_KEY) rightQueued = true;
  if (e.code === 'Tab') { e.preventDefault(); if (mode === 'tdm' && state !== 'menu') showBoard(true); }
  if (state !== 'playing') return;
  const digitId = /^Digit\d$/.test(e.code) ? WEAPON_IDS[(+e.code.slice(5) + 9) % 10] : null; // 1-9, then 0 = 10th fighter
  if (mode === 'tdm' && !player.alive && digitId) {
    const id = digitId;
    if (id) { settings.playerWeapon = id; feed(`NEXT LIFE: ${WEAPONS[id].icon} ${WEAPONS[id].name.toUpperCase()}`, 'good'); }
  }
  const slot = abilitySlotFor(player.weapon, e.code);
  if (e.code === 'KeyR' && !slot) { player.dumpLeft = 0; startReload(player); }
  if (mode === 'practice' && digitId) switchPlayerWeapon(digitId);
  if (slot && player.alive) abilities.use(player, slot, { dir: playerMoveDir(true) });
});
addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'Tab') showBoard(false);
});
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouseDown = rightDown = false; });
addEventListener('contextmenu', (e) => e.preventDefault());

addEventListener('mousedown', (e) => {
  if (!isLocked()) return;
  if (e.button === 0) { mouseDown = true; triggerQueued = true; }
  if (e.button === 2) { rightDown = true; rightQueued = true; }
});
addEventListener('mouseup', (e) => {
  if (e.button === 0) mouseDown = false;
  if (e.button === 2) rightDown = false;
});
addEventListener('mousemove', (e) => {
  if (!isLocked() || !player.alive) return;
  const s = 0.0022 * settings.sens * (player.scopeAmt > 0.5 ? 0.3 : 1) * assistSlow;
  player.yaw -= e.movementX * s;
  player.pitch = Math.max(-1.5, Math.min(1.5, player.pitch - e.movementY * s));
  viewModel.sway(e.movementX, e.movementY);
});

canvas.addEventListener('click', () => {
  if (['playing', 'countdown', 'roundEnd'].includes(state) && !isLocked()) lockPointer();
});

document.addEventListener('pointerlockchange', () => {
  if (isLocked()) {
    ui.lockHint.classList.add('hidden');
    if (state === 'paused') resume();
  } else {
    mouseDown = rightDown = false;
    if (['playing', 'countdown', 'roundEnd'].includes(state)) pause();
  }
});

const startSelected = () => (settings.playMode === 'tdm' ? startTdm() : startMatch());
$('start').onclick = () => {
  initAudio();
  ui.menu.classList.add('hidden');
  ui.hud.classList.remove('hidden');
  startSelected();
  lockPointer();
};
$('practice').onclick = () => {
  initAudio();
  ui.menu.classList.add('hidden');
  ui.hud.classList.remove('hidden');
  startPractice();
  lockPointer();
};
$('resume').onclick = () => lockPointer();
$('quit').onclick = () => toMenu();
$('rematch').onclick = () => {
  ui.end.classList.add('hidden');
  ui.hud.classList.remove('hidden');
  if (mode === 'tdm') startTdm(); else startMatch();
  lockPointer();
};
$('to-menu').onclick = () => toMenu();

/** Movement-key direction in world XZ (forward if none and fallbackForward). */
function playerMoveDir(fallbackForward) {
  const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  let x = -sin * f + cos * s, z = -cos * f - sin * s;
  const l = Math.hypot(x, z);
  if (l > 0) return [x / l, z / l];
  return fallbackForward ? [-sin, -cos] : [0, 0];
}

// ---------------------------------------------------------------- game state
let state = 'menu';
let prevState = null;
let stateT = 0;
let round = 0;
let lastBeep = 0;
const score = { player: 0, ai: 0 };
let pending = [];   // delayed melee strikes
let hurtFlash = 0;
let flashAmt = 0;
let camKick = 0;
let shakeAmt = 0;
let fovKick = 0;
let wasUltReady = false;

function pause() {
  prevState = state;
  state = 'paused';
  ui.pause.classList.remove('hidden');
}
function resume() {
  if (state !== 'paused') return;
  state = prevState;
  ui.pause.classList.add('hidden');
}
function toMenu() {
  state = 'menu';
  if (isLocked()) document.exitPointerLock();
  ui.pause.classList.add('hidden');
  ui.end.classList.add('hidden');
  ui.hud.classList.add('hidden');
  ui.menu.classList.remove('hidden');
  hideLasers();
  showBoard(false);
  // put the backdrop character back on its feet at the preview spot
  resetEntity(enemy, settings.playerWeapon, MENU_SPOT, 0);
  enemy.model.reset();
  previewId = null;
  showScreen('home');
  abilities.clear();
  enemy.model.setStatus({});
  enemy.model.setTeam(null);
  hideCenter();
  setMode('duel');
  clearDmgNumbers();
}

const MENU_SPOT = new THREE.Vector3(0, 0, 6);

function setMode(m) {
  mode = m;
  const p = m === 'practice';
  useArena(p ? practiceArena : m === 'tdm' ? tdmArena : duelArena);
  for (const d of dummies) d.model.group.visible = p;
  enemy.model.group.visible = m === 'duel';
  for (const b of tdmBots) b.model.group.visible = m === 'tdm' && b.inMatch;
  ui.hud.classList.toggle('practice', p);
  ui.hud.classList.toggle('tdm', m === 'tdm');
  $('lbl-p').textContent = m === 'tdm' ? 'BLUE' : 'YOU';
  $('lbl-a').textContent = m === 'tdm' ? 'RED' : 'AI';
}

function hideLasers() {
  hideBeams();
  enemy.laser.visible = false;
  for (const b of tdmBots) b.laser.visible = false;
}

// ---------------------------------------------------------------- Team Deathmatch flow
function shuffled(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function teamStyle(ent) {
  const t = TEAM[ent.team];
  return { color: t.color, marker: ent.team === player.team ? 'ally' : 'enemy' };
}

function startTdm() {
  const size = +settings.teamSize || 4;
  const need = size * 2 - 1;
  while (tdmBots.length < need) tdmBots.push(makeBot(tdmBots.length));
  for (const b of tdmBots) { b.inMatch = false; b.model.group.visible = false; }
  tdmBots.length = need;
  // fighters: varied within each team where possible
  const names = shuffled(BOT_NAMES);
  const picks = [shuffled(WEAPON_IDS.filter((id) => id !== settings.playerWeapon)), shuffled(WEAPON_IDS)];
  tdmBots.forEach((b, i) => {
    b.team = i < size - 1 ? 0 : 1;
    const k = b.team === 0 ? i : i - (size - 1);
    b.botWeapon = picks[b.team][k % picks[b.team].length];
    b.name = names[i % names.length];
    b.inMatch = true;
    b.kills = b.deaths = b.healed = b.assists = b.saves = 0;
    b.ult = 0;
  });
  setMode('tdm');
  clearDmgNumbers();
  tdm.score = [0, 0];
  tdm.limit = +settings.killLimit || 20;
  player.kills = player.deaths = player.healed = player.assists = player.saves = 0;
  saves.length = 0;
  player.ult = 0;
  pending = [];
  effects.clear();
  abilities.clear();
  hurtFlash = flashAmt = 0;
  hideLasers();
  lastFoe = null;
  const d = DIFFICULTY[settings.difficulty];
  for (const f of fighters()) f.alive = false; // so spawn picks don't use stale positions
  spawnFighter(player, settings.playerWeapon, 0);
  const slots = [1, 0];
  for (const b of tdmBots) {
    spawnFighter(b, b.botWeapon, slots[b.team]++);
    b.ai.reset(d);
    b.model.setTeam(teamStyle(b));
  }
  state = 'countdown';
  stateT = 3;
  lastBeep = 4;
  wasUltReady = false;
  applyPlayerWeaponUI();
  updateScoreUI();
}

/**
 * Put a fighter at one of its team's spawn points. slot: fixed spot for the match start,
 * otherwise the spot farthest from living enemies.
 */
function spawnFighter(ent, weaponId, slot = null) {
  const spots = tdmArena.teamSpawns[ent.team];
  let best = spots[0], bestD = -1;
  if (slot != null) best = spots[[3, 2, 4, 1, 5, 0, 6][slot % 7]];
  else for (const sp of shuffled(spots)) {
    let near = Infinity;
    for (const o of fighters()) if (o.team !== ent.team && o.alive) near = Math.min(near, o.pos.distanceTo(sp));
    if (near > bestD) { bestD = near; best = sp; }
  }
  const pos = best.clone();
  pos.x += (Math.random() - 0.5) * 2;
  resetEntity(ent, weaponId, pos, ent.team === 0 ? 0 : Math.PI);
  ent.spawnT = SPAWN_SHIELD;
  ent.respawnT = 0;
  if (ent === player) {
    player.scopeAmt = 0;
    player.deathT = 0;
    applyPlayerWeaponUI();
  } else {
    ent.model.reset();
    ent.model.setSkin(skinOf(weaponId));
    ent.model.setWeapon(weaponId);
    ent.model.setTeam(teamStyle(ent));
    ent.target = null;
    ent.path = null;
    ent.laser.visible = false;
    ent.model.group.visible = true;
  }
}

/** Credit "ally saved" when a teammate healed at under 10% HP survives the next few seconds. */
function updateSaves(dt) {
  for (let i = saves.length - 1; i >= 0; i--) {
    const sv = saves[i];
    if (!sv.target.alive || sv.target.lifeId !== sv.life) { saves.splice(i, 1); continue; }
    sv.t -= dt;
    if (sv.t > 0) continue;
    saves.splice(i, 1);
    sv.healer.saves = (sv.healer.saves || 0) + 1;
    if (sv.healer === player) {
      feed(`💚 ALLY SAVED · ${sv.target.name}`, 'good kill');
      showCenter('ALLY SAVED', sv.target.name, 'win', 1.0);
      sfx.ultReady();
    } else if (sv.target === player) {
      feed(`💚 SAVED BY ${sv.healer.name.toUpperCase()}`, 'good');
    }
  }
}

function updateRespawns(dt) {
  for (const f of fighters()) {
    f.spawnT = Math.max(0, (f.spawnT || 0) - dt);
    if (f.alive) continue;
    f.respawnT -= dt;
    if (f === player) {
      const n = Math.max(1, Math.ceil(f.respawnT));
      showCenter('ELIMINATED', `Respawning in ${n} · press 1–${WEAPON_IDS.length} to change fighter`, 'lose', 0.2);
    }
    if (f.respawnT <= 0) spawnFighter(f, f === player ? settings.playerWeapon : f.botWeapon);
  }
}

function onTdmKill(victim, killer, head) {
  victim.deaths = (victim.deaths || 0) + 1;
  victim.respawnT = RESPAWN_TIME;
  victim.laser && (victim.laser.visible = false);
  const valid = killer && killer !== victim && killer.team !== victim.team;
  if (valid) {
    killer.kills = (killer.kills || 0) + 1;
    tdm.score[killer.team]++;
  }
  // assists: everyone else on the other team who hurt the victim recently
  for (const [a, t] of victim.dmgBy) {
    if (a === killer || a === victim || a.team === victim.team || gameT - t > ASSIST_WINDOW) continue;
    a.assists = (a.assists || 0) + 1;
    if (a === player) { feed(`🤝 ASSIST · ${victim.name}`, 'good'); sfx.hitmark(); }
  }
  const kn = valid ? killer.name : '💀';
  const icon = valid ? killer.weapon.icon : '';
  const mine = valid && killer.team === player.team;
  feed(`${kn} ${icon}${head ? '🎯' : ''} ${victim.name}`, victim === player ? 'bad' : killer === player ? 'good kill' : mine ? 'good' : 'bad');
  if (killer === player && victim !== player) { sfx.headshot(); showCenter('ELIMINATED', victim.name, 'win', 0.9); }
  if (victim === player) {
    showCenter('ELIMINATED', valid ? `by ${killer.name} ${killer.weapon.icon}` : '', 'lose', 1);
    sfx.roundLose();
  }
  updateScoreUI();
  if (tdm.score[0] >= tdm.limit || tdm.score[1] >= tdm.limit) {
    state = 'roundEnd';
    stateT = 3;
    hideLasers();
    const won = tdm.score[player.team] >= tdm.limit;
    showCenter(won ? 'VICTORY' : 'DEFEAT', `${TEAM[0].name} ${tdm.score[0]} — ${tdm.score[1]} ${TEAM[1].name}`, won ? 'win' : 'lose');
    won ? sfx.roundWin() : sfx.roundLose();
  }
}

/** Hold Tab: scoreboard with both teams. */
function showBoard(on) {
  const el = $('board');
  if (!on || mode !== 'tdm') { el.classList.add('hidden'); return; }
  const rows = (team) => fighters().filter((f) => f.team === team)
    .sort((a, b) => (b.kills || 0) - (a.kills || 0))
    .map((f) => `<tr class="${f === player ? 'me' : ''}${f.alive ? '' : ' dead'}"><td>${f.weapon.icon}</td><td>${f.name}</td><td>${f.kills || 0}</td><td>${f.assists || 0}</td><td>${f.deaths || 0}</td><td>${Math.round(f.healed || 0) || ''}</td><td>${f.saves || ''}</td></tr>`).join('');
  el.innerHTML = [0, 1].map((t) => `<div class="board-team" style="--tc:${TEAM[t].css}">
    <div class="board-head"><b>${TEAM[t].name}</b><span>${tdm.score[t]}</span></div>
    <table><tr><th></th><th>Fighter</th><th>K</th><th>A</th><th>D</th><th>Heal</th><th title="Allies saved">Saves</th></tr>${rows(t)}</table></div>`).join('');
  el.classList.remove('hidden');
}

function startPractice() {
  if (!dummies.length) for (const h of practiceArena.dummies) dummies.push(makeDummy(h));
  setMode('practice');
  for (const d of dummies) resetDummy(d);
  lastDummy = null;
  Object.assign(practice, { combo: 0, comboStart: 0, lastHit: -99, best: 0 });
  enemy.alive = false;
  enemy.pos.set(0, -50, 0);
  resetEntity(player, settings.playerWeapon, practiceArena.spawns[0], 0);
  player.ult = 100;
  player.scopeAmt = 0;
  player.deathT = 0;
  pending = [];
  effects.clear();
  abilities.clear();
  clearDmgNumbers();
  hurtFlash = flashAmt = 0;
  hideLasers();
  applyPlayerWeaponUI();
  ui.roundLabel.textContent = 'PRACTICE RANGE';
  ui.enemyWeapon.textContent = '🎯 Training dummy';
  state = 'playing';
  wasUltReady = true;
  const ultTxt = { normal: 'Normal ult charge', fast: 'Ult charges fast', infinite: 'Ult always full' }[settings.practiceUlt] || '';
  showCenter('PRACTICE', `Dummies can't die · 1–${WEAPON_IDS.length} switch fighter · ${ultTxt}`, 'fight', 2.5);
}

/** Practice only: swap fighter on the spot. */
function switchPlayerWeapon(id) {
  if (player.weapon.id === id) return;
  const w = WEAPONS[id];
  player.weapon = w;
  player.maxHealth = player.health = w.maxHealth;
  player.ammo = w.mag || 0;
  player.cooldown = player.reloadT = 0;
  player.force = null;
  resetAbilities(player, true);
  settings.playerWeapon = id;
  refreshMenu();
  applyPlayerWeaponUI();
  feed(`${w.icon} ${w.name.toUpperCase()}`, 'good');
}

function applyPlayerWeaponUI() {
  viewModel.set(player.weapon.id, skinOf(player.weapon.id));
  ui.crosshair.className = player.weapon.type === 'melee' ? 'melee' : player.weapon.id;
  for (const s of SLOTS) {
    const a = player.weapon.abilities[s];
    abEls[s].ico.textContent = a.icon;
    abEls[s].nm.textContent = a.name;
    abEls[s].el.querySelector('kbd').textContent = keyLabel(player.weapon, s);
  }
  ui.weaponName.textContent = `${player.weapon.icon} ${player.weapon.name.toUpperCase()}`;
}

function pickAiWeapon() {
  if (settings.aiWeapon !== 'random') return settings.aiWeapon;
  const ids = Object.keys(WEAPONS);
  return ids[Math.floor(Math.random() * ids.length)];
}

function resetEntity(ent, weaponId, spawn, yaw) {
  const w = WEAPONS[weaponId];
  ent.weapon = w;
  ent.maxHealth = ent.health = w.maxHealth;
  ent.ammo = w.mag || 0;
  ent.cooldown = 0;
  ent.reloadT = 0;
  ent.alive = true;
  ent.pos.copy(spawn);
  ent.vel.set(0, 0, 0);
  ent.yaw = yaw;
  ent.pitch = 0;
  ent.grounded = true;
  resetAbilities(ent, true); // ult charge carries over between rounds
}

function startMatch() {
  setMode('duel');
  clearDmgNumbers();
  score.player = score.ai = 0;
  round = 0;
  player.ult = enemy.ult = 0;
  startRound();
}

function startRound() {
  round++;
  // swap sides every round
  const flip = round % 2 === 0;
  const [sp, se] = flip ? [arena.spawns[1], arena.spawns[0]] : [arena.spawns[0], arena.spawns[1]];
  resetEntity(player, settings.playerWeapon, sp, flip ? 0 : Math.PI);
  resetEntity(enemy, pickAiWeapon(), se, flip ? Math.PI : 0);
  player.scopeAmt = 0;
  player.deathT = 0;
  enemy.model.reset();
  enemy.model.setSkin(skinOf(enemy.weapon.id));
  enemy.model.setWeapon(enemy.weapon.id);
  previewId = null;
  ai.reset(DIFFICULTY[settings.difficulty]);
  pending = [];
  effects.clear();
  abilities.clear();
  hurtFlash = flashAmt = 0;
  hideLasers();
  enemy.model.setTeam(null);
  enemy.target = player;
  state = 'countdown';
  stateT = 3;
  lastBeep = 4;
  wasUltReady = player.ult >= 100;
  applyPlayerWeaponUI();
  updateScoreUI();
}

function endRound(winner, head, weapon) {
  score[winner]++;
  state = 'roundEnd';
  stateT = 3;
  hideLasers();
  const won = winner === 'player';
  const how = (head ? 'HEADSHOT · ' : '') + (won ? `You beat the AI with the ${weapon.name}` : `The AI got you with the ${weapon.name}`);
  showCenter(won ? 'ROUND WON' : 'ROUND LOST', how, won ? 'win' : 'lose');
  won ? sfx.roundWin() : sfx.roundLose();
  updateScoreUI();
}

function endMatch() {
  state = 'matchEnd';
  hideCenter();
  if (isLocked()) document.exitPointerLock();
  showBoard(false);
  const won = mode === 'tdm' ? tdm.score[player.team] > tdm.score[1 - player.team] : score.player > score.ai;
  ui.endTitle.textContent = won ? 'VICTORY' : 'DEFEAT';
  ui.endTitle.className = won ? 'win' : 'lose';
  ui.endSub.textContent = mode === 'tdm'
    ? `${TEAM[0].name} ${tdm.score[0]} — ${tdm.score[1]} ${TEAM[1].name}  ·  You: ${player.kills} kills, ${player.assists} assists, ${player.deaths} deaths` +
      (player.saves ? `, ${player.saves} allies saved` : '')
    : `You ${score.player} — ${score.ai} AI  ·  ${settings.difficulty.toUpperCase()}`;
  ui.hud.classList.add('hidden');
  ui.end.classList.remove('hidden');
  won ? sfx.win() : sfx.lose();
}

function updateScoreUI() {
  if (mode === 'tdm') {
    ui.scoreP.textContent = tdm.score[0];
    ui.scoreA.textContent = tdm.score[1];
    ui.roundLabel.textContent = `FIRST TO ${tdm.limit}`;
    if ($('board').classList.contains('hidden') === false) showBoard(true);
  } else {
    ui.scoreP.textContent = score.player;
    ui.scoreA.textContent = score.ai;
    ui.roundLabel.textContent = `ROUND ${round}`;
    ui.enemyWeapon.textContent = `${enemy.weapon.icon} ${enemy.weapon.name}`;
  }
  ui.weaponName.textContent = `${player.weapon.icon} ${player.weapon.name.toUpperCase()}`;
}

// ---------------------------------------------------------------- physics helpers
function moveEntity(ent, wishX, wishZ, speed, wantJump, dt) {
  if (ent.stunT > 0) { wishX = wishZ = 0; wantJump = false; }
  const f = ent.force;
  if (f) {
    f.t -= dt;
    if (f.type === 'rewind') {
      // fly back along the recorded path, ignoring collisions and gravity
      const k = Math.min(1, 1 - Math.max(0, f.t) / f.dur) * (f.path.length - 1);
      const i = Math.min(f.path.length - 2, Math.floor(k));
      const a = f.path[Math.max(0, i)], b = f.path[Math.min(f.path.length - 1, i + 1)], u = k - Math.max(0, i);
      ent.pos.set(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, a.z + (b.z - a.z) * u);
      ent.vel.set(0, 0, 0);
      if (f.t <= 0) {
        ent.force = null;
        const last = f.path[f.path.length - 1];
        ent.pos.set(last.x, last.y, last.z);
        ent.grounded = false;
        f.onEnd();
      }
      return;
    }
    if (f.type === 'lunge') {
      // Home Run: rush to the target, then hit
      const tg = f.target;
      const dx = tg.pos.x - ent.pos.x, dz = tg.pos.z - ent.pos.z;
      const d = Math.hypot(dx, dz);
      const stop = RADIUS * (sizeOf(tg) + sizeOf(ent)) + 0.5;
      if (d <= stop + 0.05 || f.t <= 0 || !tg.alive) {
        ent.force = null;
        ent.vel.x *= 0.2;
        ent.vel.z *= 0.2;
        f.onArrive(d <= stop + 0.6 && Math.abs(tg.pos.y - ent.pos.y) < 2);
      } else {
        const sp = Math.min(30, (d - stop) / Math.max(dt, 1e-3));
        ent.vel.x = (dx / d) * sp;
        ent.vel.z = (dz / d) * sp;
        if (tg.pos.y - ent.pos.y > 0.6 && ent.grounded) { ent.vel.y = JUMP_VEL; ent.grounded = false; }
        ent.yaw = Math.atan2(-dx, -dz);
      }
    } else if (f.type === 'grapple') {
      const dx = f.point.x - ent.pos.x, dy = f.point.y - ent.pos.y, dz = f.point.z - ent.pos.z;
      const d = Math.hypot(dx, dy, dz);
      if (d < 1.2 || f.t <= 0) {
        ent.force = null;
        ent.vel.multiplyScalar(0.35);
        ent.vel.y = 5;
      } else {
        ent.vel.set((dx / d) * 24, (dy / d) * 24, (dz / d) * 24);
      }
    } else if (f.type === 'leap') {
      ent.vel.x = f.vx;
      ent.vel.z = f.vz;
      if (f.t <= 0) ent.force = null;
    } else if (f.type === 'pull') {
      // yanked toward the hook's owner until right in front of them
      const o = f.owner;
      const dx = o.pos.x - ent.pos.x, dz = o.pos.z - ent.pos.z;
      const d = Math.hypot(dx, dz);
      const stop = RADIUS * (sizeOf(o) + sizeOf(ent)) + 0.9;
      if (d <= stop + 0.05 || f.t <= 0 || !o.alive) {
        ent.force = null;
        ent.vel.x *= 0.15;
        ent.vel.z *= 0.15;
      } else {
        const sp = Math.min(24, (d - stop) / Math.max(dt, 1e-3)); // don't overshoot the stop point
        ent.vel.x = (dx / d) * sp;
        ent.vel.z = (dz / d) * sp;
      }
    } else {
      ent.vel.x = f.vx;
      ent.vel.z = f.vz;
      if (f.vy) ent.vel.y = f.vy;
      if (f.t <= 0) {
        ent.force = null;
        ent.vel.x *= 0.3;
        ent.vel.z *= 0.3;
        if (f.vy) ent.vel.y *= 0.3;
      }
    }
  } else {
    const k = 1 - Math.exp(-(ent.grounded ? 14 : 3) * dt);
    ent.vel.x += (wishX * speed - ent.vel.x) * k;
    ent.vel.z += (wishZ * speed - ent.vel.z) * k;
    const airJump = ent.airJump;
    ent.airJump = false;
    if (wantJump && ent.grounded) {
      ent.vel.y = JUMP_VEL;
      ent.grounded = false;
    } else if (airJump && !ent.grounded && ent.weapon.doubleJump && !ent.doubleUsed && ent.stunT <= 0) {
      ent.vel.y = JUMP_VEL;
      ent.doubleUsed = true;
      effects.ring(ent.pos, 0x9fe8ff, 1.3, 0.3);
      sfx.dash(ent === player ? 0.5 : Math.max(0.15, 0.5 - ent.pos.distanceTo(player.pos) / 60));
    }
  }
  const noGravity = ent.force && (ent.force.type === 'grapple' || ent.force.vy);
  if (!noGravity) ent.vel.y -= GRAVITY * dt;
  ent.pos.x += ent.vel.x * dt;
  ent.pos.z += ent.vel.z * dt;
  const rad = RADIUS * sizeOf(ent);
  resolveCircle(ent.pos, rad, arena.colliders);
  const AH = arena.half;
  ent.pos.x = Math.max(-AH, Math.min(AH, ent.pos.x));
  ent.pos.z = Math.max(-AH, Math.min(AH, ent.pos.z));
  const prevY = ent.pos.y;
  ent.pos.y += ent.vel.y * dt;
  const g = groundHeight(ent.pos, prevY, rad, arena.colliders);
  if (ent.pos.y <= g) {
    ent.pos.y = g;
    if (ent.vel.y < 0) ent.vel.y = 0;
    ent.grounded = true;
    ent.doubleUsed = false;
  } else {
    ent.grounded = false;
  }
  // meteor slam landing
  const lf = ent.force;
  if (lf && lf.type === 'leap') {
    if (!ent.grounded) lf.air = true;
    else if (lf.air) {
      ent.force = null;
      ent.vel.x = ent.vel.z = 0;
      lf.onLand();
    }
  }
}

function separate(a, b) {
  const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
  const d = Math.hypot(dx, dz);
  const min = RADIUS * (sizeOf(a) + sizeOf(b));
  if (d < min && d > 1e-4 && Math.abs(a.pos.y - b.pos.y) < 1.7) {
    const push = (min - d) / 2;
    a.pos.x -= (dx / d) * push; a.pos.z -= (dz / d) * push;
    b.pos.x += (dx / d) * push; b.pos.z += (dz / d) * push;
  }
}

const STEER = [0.45, 0.9, 1.4, 2.0, 2.6];
function steer(ent, dx, dz) {
  const tryDir = (a, far) => {
    const c = Math.cos(a), s = Math.sin(a);
    const x = dx * c - dz * s, z = dx * s + dz * c;
    if (blockedAt(ent.pos.x + x * 0.9, ent.pos.z + z * 0.9, ent.pos.y, RADIUS + 0.05, arena.colliders)) return null;
    if (far && blockedAt(ent.pos.x + x * 1.8, ent.pos.z + z * 1.8, ent.pos.y, RADIUS, arena.colliders)) return null;
    return [x, z];
  };
  for (const far of [true, false]) {
    const r = tryDir(0, far);
    if (r) return r;
    for (const a of STEER) {
      for (const side of [ent.steerSide, -ent.steerSide]) {
        const r2 = tryDir(a * side, far);
        if (r2) { ent.steerSide = side; return r2; }
      }
    }
  }
  return [dx, dz];
}

const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Vector3();
const _end = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();

const blockers = []; // temporary walls (Staff Barrier) that stop shots
function worldHit(origin, dir, far) {
  raycaster.set(origin, dir);
  raycaster.far = far;
  const h = raycaster.intersectObjects(blockers.length ? [...arena.meshes, ...blockers] : arena.meshes, false);
  return h.length ? h[0] : null;
}

function clearLine(from, to) {
  _c.subVectors(to, from);
  const dist = _c.length();
  if (dist < 0.01) return true;
  _c.divideScalar(dist);
  return !worldHit(from, _c, dist - 0.05);
}

function canSee(from, ent, h) {
  _a.set(ent.pos.x, ent.pos.y + h, ent.pos.z);
  return clearLine(from, _a);
}

function jitter(dir, amount) {
  if (amount <= 0) return dir;
  const r = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.8;
  dir.x += r() * amount; dir.y += r() * amount; dir.z += r() * amount;
  return dir.normalize();
}

/** Is `def` facing toward `att` (for deflect / parry)? */
function facing(def, att) {
  const dx = att.pos.x - def.pos.x, dz = att.pos.z - def.pos.z;
  const d = Math.hypot(dx, dz) || 1;
  return (dx * -Math.sin(def.yaw) + dz * -Math.cos(def.yaw)) / d > 0.2;
}

// ---------------------------------------------------------------- abilities context
const abilities = new Abilities({
  scene, effects, player,
  opponents: opponentsOf,
  entities: allEntities,
  heal: (t, amt, h, quiet) => heal(t, amt, h, quiet),
  allies: (ent) => alliesOf(ent),
  addBlocker(m) { blockers.push(m); },
  removeBlocker(m) { const i = blockers.indexOf(m); if (i >= 0) blockers.splice(i, 1); },
  ultMult: () => (mode === 'practice' ? PRACTICE_ULT[settings.practiceUlt] || 8 : 1),
  applyDamage: (t, dmg, a, head, crit) => applyDamage(t, dmg, a, head, crit),
  worldHit, clearLine,
  aimRay(ent, o, d) {
    if (ent === player) {
      camera.updateMatrixWorld();
      camera.getWorldPosition(o);
      camera.getWorldDirection(d);
    } else {
      o.set(ent.pos.x, ent.pos.y + EYE * sizeOf(ent), ent.pos.z);
      d.set(-Math.sin(ent.yaw) * Math.cos(ent.pitch), Math.sin(ent.pitch), -Math.cos(ent.yaw) * Math.cos(ent.pitch));
    }
  },
  ropeOrigin(ent, out) {
    if (ent === player) return camera.localToWorld(out.set(0.25, -0.3, -0.4));
    return ent.model.getMuzzle(out);
  },
  flash(a) { flashAmt = Math.max(flashAmt, a); },
  shake(a) { shakeAmt = Math.max(shakeAmt, a); },
  feed,
  feedFor,
  vmAttack: () => viewModel.attack(),
});

// ---------------------------------------------------------------- combat
function addUlt(ent, amount) {
  if (!ultActive(ent)) ent.ult = Math.min(100, ent.ult + amount);
}

function alliesOf(ent) {
  if (mode === 'practice') return ent === player ? [player] : [ent];
  if (mode !== 'tdm') return [ent];
  return fighters().filter((f) => f.team === ent.team);
}

/** Heal a fighter. Returns HP actually restored. Healing others charges your ultimate. */
function heal(target, amount, healer, quiet = false) {
  if (!target.alive || state !== 'playing' || target.dummy) return 0;
  const got = Math.min(amount, target.maxHealth - target.health);
  if (got <= 0) return 0;
  if (mode === 'tdm' && healer && healer !== target && target.health < target.maxHealth * SAVE_HP &&
      !saves.some((sv) => sv.target === target && sv.healer === healer && sv.life === target.lifeId)) {
    saves.push({ target, healer, life: target.lifeId, t: SAVE_WINDOW });
  }
  target.health += got;
  if (healer && healer !== target) addUlt(healer, got * ULT_RATE.healed);
  if (healer) healer.healed = (healer.healed || 0) + got;
  if (!quiet && healer === player && target !== player) spawnHealNumber(target, got);
  if (target === player && healer && healer !== player) healGlow = Math.min(1, healGlow + got / 60);
  return got;
}
let healGlow = 0;

// ---------------------------------------------------------------- Staff life beam
const beams = new Map(); // ent -> mesh
const BEAM_TICK = 0.2;
function beamMesh(ent) {
  let m = beams.get(ent);
  if (!m) {
    m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.geometry.rotateX(Math.PI / 2);
    m.renderOrder = 996;
    scene.add(m);
    beams.set(ent, m);
  }
  return m;
}
function hideBeams() { for (const m of beams.values()) m.visible = false; }

const _bo = new THREE.Vector3(), _bd = new THREE.Vector3(), _bc = new THREE.Vector3(), _bm = new THREE.Vector3();
/**
 * Hold to channel: locks onto the fighter nearest the aim line within range (teammates or enemies),
 * heals teammates / drains enemies every tick.
 */
function updateBeam(ent, firing, dt) {
  const w = ent.weapon.beam;
  const mesh = w ? beamMesh(ent) : beams.get(ent);
  if (!w || !firing || !ent.alive || ent.stunT > 0 || state !== 'playing') {
    ent.beamTarget = null;
    if (mesh) mesh.visible = false;
    return;
  }
  // aim
  if (ent === player) {
    camera.updateMatrixWorld();
    camera.getWorldPosition(_bo);
    camera.getWorldDirection(_bd);
  } else {
    _bo.set(ent.pos.x, ent.pos.y + EYE * sizeOf(ent), ent.pos.z);
    _bd.set(-Math.sin(ent.yaw) * Math.cos(ent.pitch), Math.sin(ent.pitch), -Math.cos(ent.yaw) * Math.cos(ent.pitch));
  }
  const cands = mode === 'practice' ? dummies : fighters();
  const pick = (t, cone) => {
    if (!t || t === ent || !t.alive) return Infinity;
    _bc.set(t.pos.x, t.pos.y + 1.1 * sizeOf(t), t.pos.z).sub(_bo);
    const dist = _bc.length();
    if (dist > w.range) return Infinity;
    const ang = Math.acos(Math.min(1, _bc.dot(_bd) / dist));
    if (ang > cone + Math.atan2(0.5, dist)) return Infinity;
    if (!canSee(_bo, t, 1.1 * sizeOf(t))) return Infinity;
    return ang;
  };
  // keep the current target while it's roughly in view; otherwise pick the closest to the aim line
  let t = ent.beamTarget;
  if (pick(t, 0.35) === Infinity) {
    t = null;
    let best = Infinity;
    const want = ent === player ? null : ent.target;
    if (want && pick(want, 0.5) < Infinity) t = want;
    else for (const c of cands) { const a = pick(c, 0.12); if (a < best) { best = a; t = c; } }
  }
  if (t !== ent.beamTarget) ent.beamTick = 0;
  ent.beamTarget = t;
  if (!t) { mesh.visible = false; return; }
  const ally = t.team === ent.team && !t.dummy;
  ent.beamTick -= dt * atkSpeed(ent);
  if (ent.beamTick <= 0) {
    ent.beamTick += BEAM_TICK;
    if (ally) heal(t, w.hps * BEAM_TICK * (isRooted(ent) ? ROOT_HEAL_BONUS : 1), ent);
    else applyDamage(t, w.dps * BEAM_TICK, ent, false);
  }
  // draw from the staff orb to the target's chest
  if (ent === player) viewModel.getMuzzleWorld(_bm, camera); else ent.model.getMuzzle(_bm);
  _bc.set(t.pos.x, t.pos.y + 1.1 * sizeOf(t), t.pos.z);
  const len = _bm.distanceTo(_bc);
  mesh.visible = true;
  mesh.position.copy(_bm).lerp(_bc, 0.5);
  mesh.lookAt(_bc);
  const wob = 0.03 + Math.sin(performance.now() / 60) * 0.008;
  mesh.scale.set(wob, wob, len);
  mesh.material.color.set(ally ? 0x7dffb0 : 0xc07bff);
}

function applyDamage(target, dmg, attacker, head, crit = false) {
  if (!target.alive || state !== 'playing') return;
  if (target.force && target.force.type === 'rewind') return; // untouchable while rewinding
  if (target.spawnT > 0) return; // spawn protection (Team Deathmatch)
  if (target.juggT > 0) dmg *= 0.6;
  if (abilities.inSanctuary(target)) dmg *= 0.7;
  let rem = dmg;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, rem);
    target.shield -= absorbed;
    rem -= absorbed;
  }
  target.health = Math.max(0, target.health - rem);
  target.lastHurtT = 0;
  if (attacker && attacker !== target && attacker.team !== target.team && target.dmgBy) target.dmgBy.set(attacker, gameT);
  const charge = Math.min(dmg, 100);
  if (attacker && attacker !== target) addUlt(attacker, charge * ULT_RATE.dealt);
  addUlt(target, charge * ULT_RATE.taken);

  let killed = target.health <= 0;
  if (target !== player) {
    target.model.flash();
    if (attacker === player) {
      showHitmarker(killed || head || crit);
      head || crit ? sfx.headshot() : sfx.hitmark();
      spawnDmgNumber(target, dmg, head, crit);
      if (mode === 'tdm') { lastFoe = target; lastFoeT = performance.now() / 1000; }
    }
  } else {
    hurtFlash = Math.min(1, hurtFlash + 0.3 + rem / 120);
    camKick += 0.02;
    sfx.hurt();
  }
  if (target.dummy) {
    lastDummy = target;
    const now = performance.now() / 1000;
    if (now - practice.lastHit > 2) { practice.combo = 0; practice.comboStart = now; }
    practice.combo += dmg;
    practice.lastHit = now;
    practice.best = Math.max(practice.best, practice.combo);
    if (killed) {
      target.health = target.maxHealth;
      effects.burst(new THREE.Vector3(target.pos.x, target.pos.y + 1.2, target.pos.z), 0x3dffa2, 20, 5);
      feed('DUMMY "KILLED" — HP RESET', 'good');
    }
    return;
  }
  if (mode === 'practice' && target === player) { target.health = Math.max(1, target.health); return; }
  if (killed) {
    target.alive = false;
    target.force = null;
    if (target.model) target.model.die();
    if (mode === 'tdm') onTdmKill(target, attacker, head);
    else endRound(attacker === player ? 'player' : 'ai', head, (attacker || enemy).weapon);
  }
}

function fireHitscan(shooter, origin, dir, muzzle, extraWidth = 1) {
  const w = shooter.weapon;
  const pierce = shooter.railT > 0;
  const wh = worldHit(origin, dir, 300);
  let eh = null, target = null;
  for (const t of opponentsOf(shooter)) {
    if (!t.alive) continue;
    const h = rayVsEntity(origin, dir, t);
    if (h && (!eh || h.dist < eh.dist)) { eh = h; target = t; }
  }
  const sniper = w.id === 'sniper';
  const color = pierce ? 0xc07bff : w.tracer;
  const width = (pierce ? 0.06 : sniper ? 0.035 : 0.014) * extraWidth;

  if (eh && (pierce || !wh || eh.dist < wh.distance)) {
    _end.copy(eh.point);
    const head = eh.part === 'head';
    if (target.deflectT > 0 && facing(target, shooter)) {
      // Deflect: send the bullet back at the shooter (body damage)
      effects.tracer(muzzle, _end, color, 0.06, width);
      _a.set(shooter.pos.x, shooter.pos.y + 1.2, shooter.pos.z);
      effects.tracer(_end, _a, 0x66f0ff, 0.15, 0.03);
      effects.burst(_end, 0x66f0ff, 10, 3);
      sfx.deflect();
      if (shooter === player) feed('DEFLECTED!', 'bad');
      applyDamage(shooter, w.damage, target, false);
      return;
    }
    const dmg = head ? (w.headDamage ?? w.damage * w.headMult) : w.damage;
    effects.burst(_end, head ? 0xfff080 : 0xff2a3a, head ? 16 : 7, 3);
    applyDamage(target, dmg, shooter, head);
  } else if (wh) {
    _end.copy(wh.point);
    effects.burst(_end, 0xbfd6ff, 5, 2);
  } else {
    _end.copy(origin).addScaledVector(dir, 300);
  }
  effects.tracer(muzzle, _end, color, sniper ? 0.3 : 0.06, width);
}

/** Shotgun: many pellets, each with distance falloff; damage is summed per target and applied once. */
const _pd = new THREE.Vector3();
function fireShotgun(shooter, origin, dir, muzzle, mode) {
  const w = shooter.weapon, cfg = w[mode] || w.blast;
  const fire = shooter.breathT > 0;
  const totals = new Map();
  for (let i = 0; i < cfg.pellets; i++) {
    _pd.copy(dir);
    jitter(_pd, cfg.spread);
    const wh = worldHit(origin, _pd, 120);
    let eh = null, target = null;
    for (const t of opponentsOf(shooter)) {
      if (!t.alive) continue;
      const h = rayVsEntity(origin, _pd, t);
      if (h && (!eh || h.dist < eh.dist)) { eh = h; target = t; }
    }
    let end;
    if (eh && (!wh || eh.dist < wh.distance)) {
      end = eh.point;
      const [near, far] = cfg.falloff;
      const k = Math.min(1, Math.max(0, (eh.dist - near) / (far - near)));
      const head = eh.part === 'head';
      const dmg = cfg.damage * (1 - (1 - cfg.minMult) * k) * (head ? w.headMult : 1);
      const tot = totals.get(target) || { dmg: 0, head: false };
      tot.dmg += dmg;
      tot.head = tot.head || head;
      totals.set(target, tot);
      effects.burst(end, fire ? 0xff7a1a : head ? 0xfff080 : 0xff2a3a, 3, 2.5);
    } else if (wh) {
      end = wh.point.clone();
      effects.burst(end, fire ? 0xff7a1a : 0xbfd6ff, 2, 1.5);
    } else {
      end = origin.clone().addScaledVector(_pd, 120);
    }
    effects.tracer(muzzle, end, fire ? 0xff5a1a : w.tracer, 0.07, mode === 'choke' ? 0.014 : 0.011);
  }
  for (const [t, { dmg, head }] of totals) {
    if (t.deflectT > 0 && facing(t, shooter)) {
      _a.set(shooter.pos.x, shooter.pos.y + 1.2, shooter.pos.z);
      _b.set(t.pos.x, t.pos.y + 1.2, t.pos.z);
      effects.tracer(_b, _a, 0x66f0ff, 0.15, 0.03);
      effects.burst(_b, 0x66f0ff, 12, 3);
      sfx.deflect();
      if (shooter === player) feed('DEFLECTED!', 'bad');
      applyDamage(shooter, dmg * 0.5, t, false);
      continue;
    }
    if (fire) abilities.ignite(t, shooter);
    applyDamage(t, dmg, shooter, head);
  }
}

function startReload(ent) {
  const w = ent.weapon;
  if (!w.mag || ent.reloadT > 0 || ent.ammo >= w.mag || ent.stormT > 0 || ent.breathT > 0) return;
  ent.reloadT = w.reload / atkSpeed(ent);
  if (ent === player) sfx.reload();
}

function meleeRange(ent) {
  return ent.weapon.range + (ent.furyT > 0 ? 1.5 : 0) + (ent.juggT > 0 ? 0.6 : 0);
}

function resolveMelee(a, t) {
  if (!a.alive || !t.alive || a.stunT > 0) return;
  const w = a.weapon;
  const dx = t.pos.x - a.pos.x, dz = t.pos.z - a.pos.z, dy = t.pos.y - a.pos.y;
  const dist = Math.hypot(dx, dz);
  const volume = a === player ? 1 : Math.max(0.15, 1 - dist / 25);
  if (a !== player) (w.id === 'fists' ? sfx.punch(volume) : sfx.swing(volume));
  if (dist > meleeRange(a) + RADIUS * sizeOf(t) || Math.abs(dy) > 1.5) return;
  const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw);
  if (dist > 0.5 && a.juggT <= 0 && (dx * fx + dz * fz) / dist < 0.5) return;
  _o.set(a.pos.x, a.pos.y + 1.2, a.pos.z);
  _m.set(t.pos.x, t.pos.y + 1.2, t.pos.z);
  _d.subVectors(_m, _o);
  const len = _d.length();
  _d.divideScalar(len || 1);
  if (worldHit(_o, _d, len)) return;
  if (t.deflectT > 0 && facing(t, a)) {
    a.stunT = Math.max(a.stunT, 1);
    effects.burst(_m, 0x66f0ff, 14, 3);
    sfx.parry();
    feedFor(a, t, a === player ? 'PARRIED — STUNNED!' : 'PARRY!', a === player ? 'bad' : 'good');
    return;
  }
  effects.burst(_m, 0xff2a3a, w.heavy ? 20 : 12, w.heavy ? 5 : 3.5);
  w.id === 'sword' ? sfx.slash() : sfx.thud();
  if (w.heavy) shakeAmt = Math.max(shakeAmt, t === player ? 0.45 : 0.2);
  applyDamage(t, w.damage, a, false);
}

function gunCooldown(ent) {
  const w = ent.weapon;
  const k = 1 / atkSpeed(ent);
  if (ent.railT > 0) return 0.6 * k;
  if (ent.breathT > 0) return w.cooldown * 0.6 * k;
  if (ent.stormT > 0) return (w.cooldown / 1.5) * k;
  return w.cooldown * k;
}

/** fan: true = Pistol Fan Fire shot; 'blast' / 'choke' = Shotgun fire mode. */
function playerAttack(fan = false) {
  const w = player.weapon;
  if (player.cooldown > 0 || player.reloadT > 0 || player.stunT > 0 || player.deflectT > 0) return;
  if (w.type === 'melee') {
    player.cooldown = (player.furyT > 0 ? 0.4 : w.cooldown) / atkSpeed(player);
    viewModel.attack();
    w.id === 'fists' ? sfx.punch() : sfx.swing();
    pending.push({ attacker: player, target: null, t: w.windup });
    return;
  }
  if (player.ammo <= 0) {
    player.dumpLeft = 0;
    sfx.empty();
    startReload(player);
    return;
  }
  if (player.stormT <= 0 && player.breathT <= 0) player.ammo--;
  player.cooldown = fan === true ? w.fan.cooldown / atkSpeed(player) : gunCooldown(player);
  if (w.proj) {
    // Laptop: keycap projectile along the aim ray
    camera.updateMatrixWorld();
    camera.getWorldPosition(_o);
    camera.getWorldDirection(_d);
    jitter(_d, w.spread + (player.moving ? w.moveSpread : 0));
    viewModel.getMuzzleWorld(_m, camera);
    abilities.fireKey(player, _o, _d, _m);
    viewModel.recoil();
    camKick += 0.006;
    if (!w.proj.ball) sfx.empty(); // balls play their own throw sound
    if (player.ammo <= 0) startReload(player);
    return;
  }
  if (w.blast) {
    camera.updateMatrixWorld();
    camera.getWorldPosition(_o);
    camera.getWorldDirection(_d);
    if (player.moving) jitter(_d, w.moveSpread);
    viewModel.getMuzzleWorld(_m, camera);
    fireShotgun(player, _o, _d, _m, fan);
    viewModel.recoil();
    camKick += fan === 'choke' ? 0.035 : 0.055;
    shakeAmt = Math.max(shakeAmt, 0.12);
    sfx.shotgun();
    if (player.ammo > 0 || player.breathT > 0) sfx.pump();
    if (player.ammo <= 0) startReload(player);
    return;
  }
  camera.updateMatrixWorld();
  camera.getWorldPosition(_o);
  camera.getWorldDirection(_d);
  const SCOPED = 0.6; // same threshold that shows the scope overlay
  let spread = w.scope && player.scopeAmt > SCOPED ? w.scopedSpread : w.spread;
  if (player.moving) spread += w.moveSpread;
  if (!player.grounded) spread += w.moveSpread * 2;
  if (fan) { spread += w.fan.spread; player.dumpLeft--; }

  // Deadeye: lock on to the target closest to the crosshair
  if (player.stormT > 0) {
    let best = Math.cos(0.3);
    for (const t of opponentsOf(player)) {
      if (!t.alive) continue;
      _c.set(t.pos.x, t.pos.y + 1.0 * sizeOf(t), t.pos.z).sub(_o).normalize();
      const dot = _c.dot(_d);
      if (dot > best) {
        const dirToT = _c.clone(); // canSee() reuses the scratch vectors
        if (canSee(_o, t, 1.0)) { best = dot; _b.copy(dirToT); }
      }
    }
    if (best > Math.cos(0.3)) { _d.copy(_b); spread = 0.004; }
  }
  if (aimbot) spread = 0;
  jitter(_d, spread);
  if (player.scopeAmt > 0.6) camera.localToWorld(_m.set(0.06, -0.15, -0.5));
  else viewModel.getMuzzleWorld(_m, camera);
  fireHitscan(player, _o, _d, _m, fan ? 1.4 : 1);
  viewModel.recoil();
  camKick += w.id === 'sniper' ? 0.06 : fan ? 0.022 : 0.012;
  if (player.railT > 0) sfx.rail(); else w.id === 'pistol' ? sfx.pistol() : sfx.sniper();
  if (player.ammo <= 0) { player.dumpLeft = 0; startReload(player); }
}

function botShoot(b, fan = false, mode = 'blast') {
  const w = b.weapon, d = b.ai.d;
  if (b.stormT <= 0 && b.breathT <= 0) b.ammo--;
  if (w.proj) {
    b.cooldown = gunCooldown(b) * d.fireRateMult;
    _o.set(b.pos.x, b.pos.y + EYE * sizeOf(b), b.pos.z);
    _d.subVectors(b.ai.aimPoint, _o).normalize();
    jitter(_d, d.aimErr + w.spread);
    b.model.getMuzzle(_m);
    abilities.fireKey(b, _o, _d, _m);
    b.model.recoil();
    if (b.ammo <= 0) startReload(b);
    return;
  }
  if (w.blast) {
    b.cooldown = gunCooldown(b);
    _o.set(b.pos.x, b.pos.y + EYE * sizeOf(b), b.pos.z);
    _d.subVectors(b.ai.aimPoint, _o).normalize();
    jitter(_d, d.aimErr);
    b.model.getMuzzle(_m);
    fireShotgun(b, _o, _d, _m, mode);
    b.model.recoil();
    const v = Math.max(0.25, 1 - b.pos.distanceTo(player.pos) / 50);
    sfx.shotgun(v);
    if (b.ammo > 0 || b.breathT > 0) sfx.pump(v);
    if (b.ammo <= 0) startReload(b);
    return;
  }
  b.cooldown = fan ? w.fan.cooldown : gunCooldown(b) * (w.id === 'pistol' && b.stormT <= 0 ? d.fireRateMult : 1);
  if (fan) b.dumpLeft--;
  _o.set(b.pos.x, b.pos.y + EYE * sizeOf(b), b.pos.z);
  if (b.stormT > 0 && canSee(_o, b.target, 1.0)) {
    _d.set(b.target.pos.x, b.target.pos.y + 1.0 * sizeOf(b.target), b.target.pos.z).sub(_o).normalize();
    jitter(_d, 0.006);
  } else {
    _d.subVectors(b.ai.aimPoint, _o).normalize();
    jitter(_d, d.aimErr + (w.id === 'pistol' ? w.spread : 0) + (fan ? w.fan.spread : 0));
  }
  b.model.getMuzzle(_m);
  fireHitscan(b, _o, _d, _m, fan ? 1.4 : 1);
  b.model.recoil();
  const vol = Math.max(0.25, 1 - b.pos.distanceTo(player.pos) / 50);
  if (b.railT > 0) sfx.rail(vol); else w.id === 'pistol' ? sfx.pistol(vol) : sfx.sniper(vol);
  if (b.ammo <= 0) { b.dumpLeft = 0; startReload(b); }
}

// ---------------------------------------------------------------- per-frame updates
// ---------------------------------------------------------------- aim assist
// Light/Strong: the camera slows down while the crosshair is over a target ("sticky" aim)
// and, while you're firing, gently pulls toward the nearest target close to the crosshair.
const ASSIST = {
  off: null,
  light: { slow: 0.6, cone: 0.06, pull: 3 },
  strong: { slow: 0.4, cone: 0.11, pull: 7 },
};
let assistSlow = 1;
const wrapAng = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// Secret aimbot (toggle with the ` key). Session-only, never saved or shown in the menu.
let aimbot = false;
function toggleAimbot() {
  aimbot = !aimbot;
  document.getElementById('bot-dot').classList.toggle('on', aimbot);
}
function runAimbot(dt) {
  const s = sizeOf(player);
  _o.set(player.pos.x, player.pos.y + EYE * s, player.pos.z);
  const w = player.weapon;
  let best = null, bestErr = Infinity, aimYaw = 0, aimPitch = 0;
  for (const t of opponentsOf(player)) {
    if (!t.alive) continue;
    const ts = sizeOf(t);
    // guns go for the head (shotgun goes center-mass so the whole spread lands), melee for the chest
    const h = (w.type === 'gun' && !w.blast ? HEAD_Y : 1.1) * ts;
    if (!canSee(_o, t, h)) continue;
    const dx = t.pos.x - _o.x, dz = t.pos.z - _o.z, dist = Math.hypot(dx, dz);
    const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(t.pos.y + h - _o.y, Math.max(0.01, dist));
    const err = Math.hypot(wrapAng(yaw - player.yaw), pitch - player.pitch);
    if (err < bestErr) { best = t; bestErr = err; aimYaw = yaw; aimPitch = pitch; }
  }
  if (!best) return;
  const k = Math.min(1, 30 * dt); // very fast, but not a one-frame teleport
  player.yaw += wrapAng(aimYaw - player.yaw) * k;
  player.pitch += (aimPitch - player.pitch) * k;
}

function aimAssist(dt, act) {
  assistSlow = 1;
  if (aimbot && act && state === 'playing') { runAimbot(dt); return; }
  const cfg = ASSIST[settings.assist];
  if (!cfg || !act || state !== 'playing') return;
  const s = sizeOf(player);
  _o.set(player.pos.x, player.pos.y + EYE * s, player.pos.z);
  let best = null, bestErr = Infinity, bestYaw = 0, bestPitch = 0, bestRadius = 0;
  for (const t of opponentsOf(player)) {
    if (!t.alive) continue;
    const ts = sizeOf(t);
    const dx = t.pos.x - _o.x, dz = t.pos.z - _o.z, dist = Math.hypot(dx, dz);
    if (dist < 0.5 || dist > 60) continue;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = Math.atan2(t.pos.y + 1.1 * ts - _o.y, dist);
    const dyaw = wrapAng(yaw - player.yaw), dpitch = pitch - player.pitch;
    const err = Math.hypot(dyaw * Math.cos(player.pitch), dpitch);
    const radius = Math.atan2(0.55 * ts, dist); // angular size of the body
    if (err > radius + cfg.cone || err >= bestErr) continue;
    if (!canSee(_o, t, 1.1 * ts)) continue;
    best = t; bestErr = err; bestYaw = dyaw; bestPitch = dpitch; bestRadius = radius;
  }
  if (!best) return;
  if (bestErr < bestRadius * 1.2) assistSlow = cfg.slow;
  const firing = fireHeld() || (altHeld() && (player.weapon.blast || player.weapon.fan));
  if (firing) {
    const k = Math.min(1, cfg.pull * dt);
    player.yaw += bestYaw * k;
    player.pitch += bestPitch * k;
  }
}

function updatePlayer(dt, canAct) {
  const w = player.weapon;
  const act = canAct && player.alive && player.stunT <= 0;
  const [fx, fz] = act ? playerMoveDir(false) : [0, 0];
  const speed = BASE_SPEED * w.speedMult * (player.scopeAmt > 0.5 ? 0.55 : 1) * (player.furyT > 0 ? 1.25 : 1) * (player.juggT > 0 ? 1.3 : 1);
  player.airJump = act && jumpQueued;
  jumpQueued = false;
  moveEntity(player, fx, fz, speed, act && keys.Space, dt);
  const hs = Math.hypot(player.vel.x, player.vel.z);
  player.moving = hs > 1;

  player.cooldown -= dt;
  if (player.reloadT > 0) {
    player.reloadT -= dt;
    if (player.reloadT <= 0) { player.reloadT = 0; player.ammo = w.mag; }
  }

  const scoped = act && w.scope && altHeld() && player.reloadT <= 0 && !player.force;
  player.scopeAmt += ((scoped ? 1 : 0) - player.scopeAmt) * (1 - Math.exp(-16 * dt));

  // camera
  camKick *= Math.exp(-dt * 9);
  shakeAmt *= Math.exp(-dt * 6);
  const moving = player.force && player.force.type !== 'leap';
  fovKick += ((moving ? 14 : 0) - fovKick) * Math.min(1, dt * 12);
  if (!player.alive) player.deathT += dt;
  const deathF = Math.min(1, player.deathT / 0.7);
  const bob = player.moving && player.grounded ? Math.sin(performance.now() / 1000 * (8 + hs)) * 0.03 : 0;
  const sx = (Math.random() - 0.5) * shakeAmt * 0.3, sy = (Math.random() - 0.5) * shakeAmt * 0.3;
  camera.position.set(player.pos.x + sx, player.pos.y + EYE * sizeOf(player) + bob + sy - deathF * 1.2, player.pos.z);
  aimAssist(dt, act);
  camera.rotation.set(player.pitch + camKick, player.yaw, deathF * 0.7);
  const fov = 75 + (18 - 75) * player.scopeAmt + fovKick * (1 - player.scopeAmt);
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }

  if (!act) player.dumpLeft = 0;
  if (act && isLocked()) {
    // Fan Fire: right-click dumps the whole magazine
    if (w.fan && rightQueued && player.dumpLeft <= 0 && player.reloadT <= 0 && player.ammo > 0) {
      player.dumpLeft = player.stormT > 0 ? w.mag : player.ammo;
    }
    if (w.beam) {
      // handled by updateBeam below
    } else if (player.dumpLeft > 0) {
      playerAttack(true);
    } else if (w.blast) {
      if (fireHeld()) playerAttack('blast');
      else if (altHeld()) playerAttack('choke');
    } else if (w.type === 'gun' && !w.auto) {
      if (triggerQueued) triggerT = CLICK_BUFFER;
      if (triggerT > 0 && player.cooldown <= 0 && player.reloadT <= 0) { triggerT = 0; playerAttack(); }
    } else if (fireHeld()) {
      playerAttack();
    }
  }
  updateBeam(player, act && isLocked() && !!w.beam && fireHeld() && player.deflectT <= 0, dt);
  triggerQueued = false;
  rightQueued = false;
  triggerT = Math.max(0, triggerT - dt);
  if (!act) triggerT = 0;

  viewModel.setGlow(player.furyT > 0 || player.juggT > 0 ? 0xff3322 : 0x9fe8ff);
  viewModel.update(dt, {
    visible: player.alive,
    moving: player.moving && player.grounded,
    speed: hs,
    scopeAmt: player.scopeAmt,
    deflect: player.deflectT > 0,
    reloadFrac: player.reloadT > 0 ? 1 - player.reloadT / w.reload : -1,
  });
}

// ---------------------------------------------------------------- bot targeting + navigation (Team Deathmatch)
const _beye = new THREE.Vector3();
/** Choose who to fight: the nearest enemy, strongly preferring ones in sight. Re-evaluated a few times a second. */
function pickTarget(b, dt) {
  b.retargetT -= dt;
  const cur = b.target;
  if (cur && cur.alive && b.retargetT > 0) return;
  b.retargetT = 0.4 + Math.random() * 0.3;
  _beye.set(b.pos.x, b.pos.y + EYE * sizeOf(b), b.pos.z);
  let best = null, bestScore = Infinity;
  // supports: the most hurt teammate in reach comes first
  if (b.weapon.support) {
    for (const a of alliesOf(b)) {
      if (a === b || !a.alive) continue;
      const frac = a.health / a.maxHealth;
      if (frac > 0.85) continue;
      const d = a.pos.distanceTo(b.pos);
      if (d > 30) continue;
      const score = frac * 40 + d * 0.5 - (a === cur ? 5 : 0);
      if (score < bestScore) { bestScore = score; best = a; }
    }
    if (best) { if (best !== cur) b.path = null; b.target = best; return; }
  }
  for (const t of opponentsOf(b)) {
    if (!t.alive) continue;
    const d = t.pos.distanceTo(b.pos);
    const seen = d < 70 && canSee(_beye, t, 1.0);
    const score = d + (seen ? 0 : 30) - (t === cur ? 6 : 0);
    if (score < bestScore) { bestScore = score; best = t; }
  }
  if (best !== cur) b.path = null;
  b.target = best;
}

/** Direction (x, z) to walk toward the bot's target around obstacles, using the nav grid. */
function navDir(b) {
  const t = b.target;
  const dx0 = t.pos.x - b.pos.x, dz0 = t.pos.z - b.pos.z;
  const d0 = Math.hypot(dx0, dz0) || 1;
  if (!nav) return [dx0 / d0, dz0 / d0];
  const now = performance.now() / 1000;
  const moved = b.pathGoal ? Math.hypot(b.pathGoal[0] - t.pos.x, b.pathGoal[1] - t.pos.z) : 99;
  if (!b.path || now > b.pathT || moved > 4) {
    b.path = nav.path(b.pos.x, b.pos.z, t.pos.x, t.pos.z);
    b.pathGoal = [t.pos.x, t.pos.z];
    b.pathT = now + 0.6 + Math.random() * 0.3;
  }
  const path = b.path;
  if (!path || !path.length) return [dx0 / d0, dz0 / d0];
  // drop reached waypoints, then head for the farthest one we can walk to in a straight line
  while (path.length > 1 && Math.hypot(path[0][0] - b.pos.x, path[0][1] - b.pos.z) < 0.9) path.shift();
  let wp = path[0];
  for (let i = Math.min(path.length - 1, 14); i > 0; i--) {
    if (nav.walkable(b.pos.x, b.pos.z, path[i][0], path[i][1])) { wp = path[i]; break; }
  }
  const dx = wp[0] - b.pos.x, dz = wp[1] - b.pos.z;
  const d = Math.hypot(dx, dz) || 1;
  return [dx / d, dz / d];
}

function updateBot(b, dt) {
  const w = b.weapon, d = b.ai.d;
  b.cooldown -= dt;
  if (b.reloadT > 0) {
    b.reloadT -= dt;
    if (b.reloadT <= 0) { b.reloadT = 0; b.ammo = w.mag; }
  }
  if (!b.alive) { moveEntity(b, 0, 0, 0, false, dt); b.laser.visible = false; updateBeam(b, false, dt); return; }

  if (mode === 'tdm') pickTarget(b, dt);
  else b.target = player;
  if (!b.target) { moveEntity(b, 0, 0, 0, false, dt); b.laser.visible = false; updateBeam(b, false, dt); return; }
  b.ctx.target = b.target;
  b.ctx.nav = mode === 'tdm' ? b.ctx.navFn || (b.ctx.navFn = () => navDir(b)) : null;
  const out = b.ai.update(dt, b.ctx);
  if (out.ability) abilities.use(b, out.ability.slot, out.ability);

  let mx = out.moveX, mz = out.moveZ;
  const l = Math.hypot(mx, mz);
  if (l > 0.01) { mx /= l; mz /= l; [mx, mz] = steer(b, mx, mz); }
  const speed = l > 0.01 ? BASE_SPEED * w.speedMult * d.speedMult * (b.furyT > 0 ? 1.25 : 1) * (b.juggT > 0 ? 1.3 : 1) * Math.min(1, l) : 0;
  const bx = b.pos.x, bz = b.pos.z;
  b.airJump = out.airJump;
  moveEntity(b, mx, mz, speed, out.jump, dt);

  // unstick: flip strafe and hop
  const moved = Math.hypot(b.pos.x - bx, b.pos.z - bz);
  if (speed > 1 && !b.force && b.stunT <= 0 && moved < speed * dt * 0.3) b.ai.stuckT += dt;
  else b.ai.stuckT = Math.max(0, b.ai.stuckT - dt);
  if (b.ai.stuckT > 0.35) {
    b.ai.stuckT = 0;
    b.ai.strafeDir *= -1;
    b.steerSide *= -1;
    if (b.grounded) { b.vel.y = JUMP_VEL; b.grounded = false; }
  }

  if (w.beam) updateBeam(b, out.attack && b.stunT <= 0, dt);
  if (out.reload) startReload(b);
  if (out.fan && w.fan && b.dumpLeft <= 0 && b.ammo > 0 && b.reloadT <= 0) b.dumpLeft = b.ammo;
  if (b.stunT > 0) b.dumpLeft = 0;
  if (b.dumpLeft > 0) {
    if (b.cooldown <= 0 && b.reloadT <= 0 && (b.ammo > 0 || b.stormT > 0)) botShoot(b, true);
  } else if (out.attack && b.stunT <= 0 && b.deflectT <= 0 && !w.beam) {
    if (w.type === 'melee') {
      if (b.cooldown <= 0) {
        const base = d.meleeWindup + (w.heavy ? 0.1 : 0);
        const windup = b.furyT > 0 ? base * 0.6 : base;
        b.cooldown = (b.furyT > 0 ? 0.4 : w.cooldown) / atkSpeed(b) + windup;
        b.model.windup(windup);
        pending.push({ attacker: b, target: b.target, t: windup });
      }
    } else if (b.cooldown <= 0 && b.ammo > 0 && b.reloadT <= 0) {
      botShoot(b, false, out.alt ? 'choke' : 'blast');
    }
  }

  // sniper laser telegraph (visible through walls during Railgun)
  b.laser.visible = out.laser && b.stunT <= 0;
  if (b.laser.visible) {
    const rail = b.railT > 0;
    b.model.getMuzzle(_o);
    _d.subVectors(b.ai.aimPoint, _o).normalize();
    const wh = rail ? null : worldHit(_o, _d, 200);
    const eh = rayVsEntity(_o, _d, b.target);
    let dist = wh ? wh.distance : 200;
    if (eh && eh.dist < dist) dist = eh.dist;
    _end.copy(_o).addScaledVector(_d, dist);
    b.laser.position.copy(_o).lerp(_end, 0.5);
    b.laser.lookAt(_end);
    const wdt = 0.012 + out.laserStrength * 0.02;
    b.laser.scale.set(wdt, wdt, dist);
    b.laser.material.opacity = 0.25 + out.laserStrength * 0.6;
    b.laser.material.color.set(rail ? 0xc07bff : mode === 'tdm' && b.team === player.team ? 0x3da5ff : 0xff2030);
    b.laser.material.depthTest = !rail;
  }
}

function updateMelee(dt) {
  for (let i = pending.length - 1; i >= 0; i--) {
    const p = pending[i];
    p.t -= dt;
    if (p.t <= 0) {
      pending.splice(i, 1);
      if (state !== 'playing') continue;
      if (p.target) resolveMelee(p.attacker, p.target);
      else for (const t of opponentsOf(p.attacker)) resolveMelee(p.attacker, t);
    }
  }
}

function updateBotVisual(enemy, dt) {
  if (!enemy.model.group.visible) return;
  const g = enemy.model.group;
  g.position.copy(enemy.pos);
  g.scale.setScalar(sizeOf(enemy));
  g.rotation.y = enemy.yaw;
  enemy.model.setStatus({
    shield: enemy.shield > 0 || enemy.spawnT > 0,
    deflect: enemy.deflectT > 0,
    stun: enemy.stunT > 0 && enemy.alive,
    fury: enemy.furyT > 0,
    jugg: enemy.juggT > 0,
    reveal: enemy.alive && enemy.team !== player.team && (player.reconT > 0 || player.railT > 0),
    ult: enemy.ult >= 100,
  });
  enemy.model.update(dt, {
    speed: Math.hypot(enemy.vel.x, enemy.vel.z),
    pitch: enemy.pitch,
    type: enemy.weapon.type,
  });
}

const fmt = (t) => t.toFixed(1) + 's';
function statusList(ent) {
  const s = [];
  if (ent.stunT > 0) s.push(['STUNNED', 'bad']);
  if (ent.deflectT > 0.05) s.push(['DEFLECT ' + fmt(ent.deflectT), 'cyan']);
  if (ent.shield > 0) s.push([`SHIELD ${Math.ceil(ent.shield)}`, 'gold']);
  if (ent.furyT > 0.05) s.push(['BLADE FURY ' + fmt(ent.furyT), 'ult']);
  if (ent.stormT > 0.05) s.push(['DEADEYE ' + fmt(ent.stormT), 'ult']);
  if (ent.railT > 0.05) s.push(['RAILGUN ' + fmt(ent.railT), 'ult']);
  if (ent.juggT > 0.05) s.push(['JUGGERNAUT ' + fmt(ent.juggT), 'ult']);
  if (ent.burnT > 0.05) s.push(['BURNING ' + fmt(ent.burnT), 'fire']);
  if (ent.breathT > 0.05) s.push(["DRAGON'S BREATH " + fmt(ent.breathT), 'ult']);
  if (ent.reconT > 0.05) s.push(['RECON ' + fmt(ent.reconT), 'cyan']);
  if (ent.force && ent.force.type === 'rewind') s.push(['⏪ REWINDING', 'cyan']);
  if (ent.overclockT > 0.05) s.push(['⚡ OVERCLOCK ' + fmt(ent.overclockT), 'heal']);
  if (isRooted(ent)) s.push(['🌱 ROOTED', 'heal']);
  if (abilities.inSanctuary(ent)) s.push(['🌳 SANCTUARY', 'heal']);
  if (ent.spawnT > 0.05) s.push(['SPAWN SHIELD', 'gold']);
  return s;
}
const pill = ([t, c]) => `<span class="pill ${c}">${t}</span>`;

/** Enemy under the crosshair (Team Deathmatch health bar). */
function aimedFoe() {
  if (!player.alive) return null;
  camera.getWorldPosition(_o);
  camera.getWorldDirection(_d);
  let best = null, bd = 90;
  for (const t of opponentsOf(player)) {
    if (!t.alive) continue;
    const h = rayVsEntity(_o, _d, t);
    if (h && h.dist < bd) { bd = h.dist; best = t; }
  }
  if (best && worldHit(_o, _d, bd)) return null;
  return best;
}

function updateHUD(dt) {
  const w = player.weapon;
  ui.hpText.textContent = Math.ceil(player.health) + (player.shield > 0 ? ` +${Math.ceil(player.shield)}` : '');
  ui.hpFill.style.width = `${(player.health / player.maxHealth) * 100}%`;
  ui.shieldFill.style.width = `${Math.min(100, (player.shield / player.maxHealth) * 100)}%`;
  ui.hpFill.classList.toggle('low', player.health / player.maxHealth < 0.35);
  const nowS = performance.now() / 1000;
  if (mode === 'tdm') {
    const aimed = aimedFoe();
    if (aimed) { lastFoe = aimed; lastFoeT = nowS; }
  }
  const foe = mode === 'practice' ? (lastDummy || dummies[0]) : mode === 'tdm' ? (lastFoe || enemy) : enemy;
  const showFoe = mode !== 'tdm' || (lastFoe && nowS - lastFoeT < 3);
  ui.enemyBox.classList.toggle('gone', !showFoe);
  ui.enemyHp.style.width = `${(foe.health / foe.maxHealth) * 100}%`;
  ui.enemyShield.style.width = `${Math.min(100, (foe.shield / foe.maxHealth) * 100)}%`;
  ui.enemyLabel.textContent = mode === 'practice' ? `DUMMY ${Math.ceil(foe.health)}` : mode === 'tdm' ? foe.name.toUpperCase() : 'ENEMY';
  if (mode === 'tdm') ui.enemyWeapon.textContent = `${foe.weapon.icon} ${foe.weapon.name}`;
  if (mode === 'practice') {
    const now = performance.now() / 1000;
    const live = now - practice.lastHit <= 2;
    const dur = Math.max(0.5, practice.lastHit - practice.comboStart);
    ui.ppStats.innerHTML =
      `<div><span>Combo</span><b class="${live ? 'live' : ''}">${Math.round(practice.combo)}</b></div>` +
      `<div><span>DPS</span><b>${practice.combo ? Math.round(practice.combo / dur) : 0}</b></div>` +
      `<div><span>Best combo</span><b>${Math.round(practice.best)}</b></div>`;
  }
  updateDmgNumbers(dt);
  if (w.type === 'melee') ui.ammo.innerHTML = '<span class="inf">MELEE</span>';
  else if (w.beam) ui.ammo.innerHTML = `<span class="inf">${player.beamTarget ? (player.beamTarget.team === player.team && !player.beamTarget.dummy ? 'HEALING' : 'DRAINING') : 'BEAM'}</span>`;
  else if (player.stormT > 0 || player.breathT > 0) ui.ammo.innerHTML = '<span class="inf">∞</span>';
  else if (player.reloadT > 0) ui.ammo.innerHTML = '<span class="reloading">RELOADING</span>';
  else ui.ammo.innerHTML = `<b>${player.ammo}</b><span>/ ${w.mag}</span>`;

  // ability bar
  for (const s of SLOTS) {
    const a = abEls[s];
    if (s === 'q') {
      const active = ultActive(player);
      a.cd.style.height = active ? '0%' : `${100 - player.ult}%`;
      a.el.classList.toggle('ready', player.ult >= 100 && !active);
      a.el.classList.toggle('active', active);
      a.num.textContent = active || player.ult >= 100 ? '' : `${Math.floor(player.ult)}%`;
    } else {
      const cd = player.cd[s];
      const max = abilities.cooldownFor(player, s);
      a.cd.style.height = `${Math.min(100, (cd / max) * 100)}%`;
      a.num.textContent = cd > 0 ? Math.ceil(cd) : '';
      a.el.classList.toggle('ready', cd <= 0);
    }
    a.el.classList.toggle('blocked', player.stunT > 0);
  }
  const ultReady = player.ult >= 100;
  if (ultReady && !wasUltReady && state === 'playing') { sfx.ultReady(); feed('ULTIMATE READY — press Q', 'good'); }
  wasUltReady = ultReady;

  const pStatus = statusList(player);
  if (mode === 'duel' && (enemy.reconT > 0 || enemy.railT > 0)) pStatus.push(['⚠ REVEALED', 'bad']);
  ui.status.innerHTML = pStatus.map(pill).join('');
  const eStatus = statusList(foe);
  if (mode === 'duel' && enemy.ult >= 100 && !ultActive(enemy)) eStatus.push(['ULT READY', 'warn']);
  ui.enemyStatus.innerHTML = eStatus.map(pill).join('');

  const rewinding = player.force && player.force.type === 'rewind';
  healGlow = Math.max(0, healGlow - dt * 1.5);
  ui.tint.className = healGlow > 0.15 ? 'heal' : player.deflectT > 0 || rewinding ? 'cyan' : ultActive(player) ? 'ult' : player.shield > 0 ? 'gold' : player.stunT > 0 ? 'stun' : '';

  ui.scope.classList.toggle('show', player.scopeAmt > 0.6);
  ui.crosshair.style.opacity = player.scopeAmt > 0.3 || !player.alive ? 0 : 1;

  hurtFlash = Math.max(0, hurtFlash - dt * 1.5);
  const low = player.alive ? Math.max(0, 1 - player.health / player.maxHealth / 0.35) * 0.35 : 0.6;
  ui.vignette.style.opacity = Math.min(1, hurtFlash + low);
  flashAmt = Math.max(0, flashAmt - dt * 0.7);
  ui.flash.style.opacity = Math.min(1, flashAmt * 1.3);

  if (hitT > 0) { hitT -= dt; if (hitT <= 0) ui.hitmarker.className = ''; }
  if (centerT > 0) { centerT -= dt; if (centerT <= 0) hideCenter(); }
  ui.lockHint.classList.toggle('hidden', isLocked() || state === 'menu' || state === 'paused' || state === 'matchEnd');
}

function update(dt) {
  stateT -= dt;
  if (state === 'playing') gameT += dt;
  if (state === 'countdown') {
    const n = Math.ceil(stateT);
    if (n !== lastBeep && n > 0) {
      lastBeep = n;
      sfx.beep(false);
      if (mode === 'tdm') {
        showCenter(String(n), `TEAM DEATHMATCH · ${settings.teamSize}v${settings.teamSize} · first team to ${tdm.limit} kills · hold Tab for scores`, 'count');
      } else {
        const vs = `${player.weapon.icon} ${player.weapon.name}  vs  ${enemy.weapon.icon} ${enemy.weapon.name}`;
        showCenter(String(n), round === 1 ? vs : `Round ${round} · ${vs}`, 'count');
      }
    }
    updatePlayer(dt, false);
    for (const b of activeBots()) idleBot(b);
    if (stateT <= 0) {
      state = 'playing';
      sfx.beep(true);
      showCenter('FIGHT!', '', 'fight', 0.8);
    }
  } else if (state === 'playing' && mode === 'practice') {
    if (settings.practiceUlt === 'infinite' && !ultActive(player)) player.ult = 100;
    updatePlayer(dt, true);
    updateDummies(dt);
    updateMelee(dt);
  } else if (state === 'playing') {
    updatePlayer(dt, true);
    for (const b of activeBots()) updateBot(b, dt);
    separateAll();
    updateMelee(dt);
    if (mode === 'tdm') { updateRespawns(dt); updateSaves(dt); }
  } else if (state === 'roundEnd') {
    updatePlayer(dt, false);
    for (const b of activeBots()) { moveEntity(b, 0, 0, 0, false, dt); b.laser.visible = false; }
    if (stateT <= 0) {
      if (mode === 'tdm') endMatch();
      else if (score.player >= ROUNDS_TO_WIN || score.ai >= ROUNDS_TO_WIN) endMatch();
      else { hideCenter(); startRound(); }
    }
  }
  abilities.update(dt, state === 'playing');
  for (const b of activeBots()) updateBotVisual(b, dt);
  if (mode === 'tdm') followSun();
  arena.update?.(dt);
  effects.update(dt);
  updateHUD(dt);
}

function updateDummies(dt) {
  const reveal = player.reconT > 0 || player.railT > 0;
  for (const d of dummies) {
    d.yaw = Math.atan2(-(player.pos.x - d.pos.x), -(player.pos.z - d.pos.z));
    moveEntity(d, 0, 0, 0, false, dt);
    // dummies are planted: only the player gets pushed out
    const dx = player.pos.x - d.pos.x, dz = player.pos.z - d.pos.z, dd = Math.hypot(dx, dz);
    const minD = RADIUS * (1 + sizeOf(player));
    if (dd < minD && dd > 1e-4 && Math.abs(player.pos.y - d.pos.y) < 1.7) {
      player.pos.x = d.pos.x + (dx / dd) * minD;
      player.pos.z = d.pos.z + (dz / dd) * minD;
    }
    // after 3s without damage: heal up and walk back home
    if (d.lastHurtT > 3 && !d.force && d.burnT <= 0) {
      d.health = d.maxHealth;
      if (d.pos.distanceTo(d.home) > 0.3 && d.grounded) { d.pos.copy(d.home); d.vel.set(0, 0, 0); }
    }
    const g = d.model.group;
    g.position.copy(d.pos);
    g.rotation.y = d.yaw;
    d.model.setStatus({ shield: d.shield > 0, deflect: false, stun: d.stunT > 0, reveal });
    d.model.update(dt, { speed: Math.hypot(d.vel.x, d.vel.z), pitch: 0, type: 'melee' });
  }
}

const dmgNums = [];
const _p = new THREE.Vector3();
function spawnDmgNumber(target, amount, head, crit) {
  if (amount < 0.5) return;
  const el = document.createElement('div');
  el.className = 'dmg' + (crit ? ' crit' : head ? ' head' : target.burnT > 0 && amount <= 4 ? ' burn' : '');
  el.textContent = crit ? `CRIT ${Math.round(amount)}` : Math.round(amount);
  ui.dmgLayer.append(el);
  dmgNums.push({ el, t: 0, pos: new THREE.Vector3(target.pos.x + (Math.random() - 0.5) * 0.7, target.pos.y + 2.05, target.pos.z + (Math.random() - 0.5) * 0.7) });
}
function spawnHealNumber(target, amount) {
  if (amount < 0.5) return;
  const el = document.createElement('div');
  el.className = 'dmg heal';
  el.textContent = '+' + Math.round(amount);
  ui.dmgLayer.append(el);
  dmgNums.push({ el, t: 0, pos: new THREE.Vector3(target.pos.x + (Math.random() - 0.5) * 0.7, target.pos.y + 2.05, target.pos.z + (Math.random() - 0.5) * 0.7) });
}
function updateDmgNumbers(dt) {
  for (let i = dmgNums.length - 1; i >= 0; i--) {
    const n = dmgNums[i];
    n.t += dt;
    n.pos.y += dt * 0.9;
    _p.copy(n.pos).project(camera);
    if (n.t > 0.9) { n.el.remove(); dmgNums.splice(i, 1); continue; }
    const visible = _p.z < 1;
    n.el.style.opacity = visible ? Math.min(1, (0.9 - n.t) / 0.3) : 0;
    n.el.style.transform = `translate(${(_p.x * 0.5 + 0.5) * innerWidth}px, ${(-_p.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -50%) scale(${1 + Math.max(0, 0.15 - n.t) * 3})`;
  }
}
function clearDmgNumbers() {
  for (const n of dmgNums) n.el.remove();
  dmgNums.length = 0;
}

// During the countdown bots stand still: the duel bot faces the player, TDM bots face the enemy base
function idleBot(b) {
  if (mode === 'tdm') b.yaw = b.team === 0 ? 0 : Math.PI;
  else b.yaw = Math.atan2(-(player.pos.x - b.pos.x), -(player.pos.z - b.pos.z));
  b.vel.set(0, 0, 0);
}

/** Push overlapping fighters apart. */
function separateAll() {
  const f = fighters();
  for (let i = 0; i < f.length; i++) {
    if (!f[i].alive) continue;
    for (let j = i + 1; j < f.length; j++) if (f[j].alive) separate(f[i], f[j]);
  }
}

/** The sun's shadow camera only covers ~50m, so on the big map it follows the player. */
function followSun() {
  sun.position.set(player.pos.x + 14, 30, player.pos.z + 8);
  sun.target.position.set(player.pos.x, 0, player.pos.z);
  sun.target.updateMatrixWorld();
}

// ---------------------------------------------------------------- loop
let last = performance.now();
let menuT = 0;
const camLook = new THREE.Vector3();
let custT = 0;
// key light on the fighter in the Customize preview
const previewLight = new THREE.PointLight(0xfff4e8, 0, 12, 1.6);
previewLight.position.set(-1.6, 2.6, 3.4);
scene.add(previewLight);
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (state === 'menu') {
    if (screen === 'customize') {
      // close-up turntable of the fighter, framed in the right half of the screen
      custT += dt;
      enemy.yaw = Math.sin(custT * 0.6) * 0.75; // sway, so you mostly see the front
      const wide = innerWidth > 900;
      _a.set(MENU_SPOT.x, 1.25, MENU_SPOT.z - (wide ? 3.6 : 4.6));
      camera.position.lerp(_a, 1 - Math.exp(-dt * 5));
      camLook.lerp(_b.set(MENU_SPOT.x + (wide ? 1.15 : 0), 1.0, MENU_SPOT.z), 1 - Math.exp(-dt * 5));
    } else {
      menuT += dt * 0.12;
      enemy.yaw += (0 - wrapAng(enemy.yaw)) * Math.min(1, dt * 3);
      _a.set(Math.sin(menuT) * 24, 11, Math.cos(menuT) * 24);
      camera.position.lerp(_a, 1 - Math.exp(-dt * 3));
      camLook.lerp(_b.set(0, 0, 0), 1 - Math.exp(-dt * 3));
    }
    camera.lookAt(camLook);
    previewLight.intensity += ((screen === 'customize' ? 30 : 0) - previewLight.intensity) * Math.min(1, dt * 4);
    if (camera.fov !== 75) { camera.fov = 75; camera.updateProjectionMatrix(); }
    updateBotVisual(enemy, dt);
  } else if (state !== 'paused' && state !== 'matchEnd') {
    update(dt);
  }

  renderer.clear();
  renderer.render(scene, camera);
  if (state !== 'menu' && state !== 'matchEnd') {
    renderer.clearDepth();
    renderer.render(viewModel.scene, viewModel.camera);
  }
}

// initial pose for the menu backdrop
resetEntity(enemy, settings.playerWeapon, MENU_SPOT, 0);
camera.position.set(0, 11, 24);
previewId = null;
refreshMenu();
requestAnimationFrame(frame);

if (import.meta.env.DEV) {
  window.__game = {
    player, enemy, dummies, abilities, keys, WEAPONS, tdmBots, tdm, startTdm, camera, spawnFighter, fighters,
    get state() { return state; }, get mode() { return mode; },
    startPractice, startMatch, switchPlayerWeapon,
    lock() { devLock = true; },
    rightClick() { rightDown = true; rightQueued = true; },
    rightUp() { rightDown = false; },
    aimAt(t, h = 1.0) { const s = sizeOf(player); const dx = t.pos.x - player.pos.x, dz = t.pos.z - player.pos.z, dy = t.pos.y + h - (player.pos.y + EYE * s); player.yaw = Math.atan2(-dx, -dz); player.pitch = Math.atan2(dy, Math.hypot(dx, dz)); },
    jump() { jumpQueued = true; keys.Space = true; setTimeout(() => (keys.Space = false), 30); },
    mouse(down) { mouseDown = down; if (down) triggerQueued = true; },
  };
}
