export const BASE_SPEED = 6.5;   // m/s
export const GRAVITY = 22;
export const JUMP_VEL = 7.5;     // ~1.28m jump height (enough to hop onto crates)
export const ROUNDS_TO_WIN = 3;

// stats.* are 0-10 values only used for the menu bars
export const WEAPONS = {
  sword: {
    id: 'sword', name: 'Sword', icon: '🗡️', type: 'melee',
    damage: 85, range: 2.7, cooldown: 0.7, windup: 0.1,
    speedMult: 1.45, maxHealth: 200, doubleJump: true,
    extra: { key: 'SPACE ×2', icon: '🪽', name: 'Double Jump', desc: 'Passive: jump again in mid-air.' },
    role: 'Duelist', color: '#00e5ff',
    desc: 'Big 85 damage swings and +45% movement speed. Fast, fragile, deadly.',
    stats: { damage: 10, speed: 10, health: 4, range: 4 },
    abilities: {
      shift: { name: 'Swift Dash', icon: '💨', cd: 4, desc: 'Dash forward, slicing through the enemy for 40 damage.' },
      e: { name: 'Deflect', icon: '🌀', cd: 8, desc: 'For 1.2s, reflect bullets back at the shooter and parry melee (stuns the attacker).' },
      q: { name: 'Blade Fury', icon: '🔥', desc: '7s: +1.5m reach, very fast swings, +25% speed, dash recharges in 1s.' },
    },
  },
  fists: {
    id: 'fists', name: 'Fists', icon: '👊', type: 'melee',
    damage: 60, range: 2.3, cooldown: 0.45, windup: 0.08,
    speedMult: 1.35, maxHealth: 300,
    role: 'Brawler', color: '#ff8a3d',
    desc: 'Rapid punches and lots of health. Gets in your face and stays there.',
    stats: { damage: 7, speed: 9, health: 7, range: 3 },
    abilities: {
      shift: { name: 'Rocket Punch', icon: '🚀', cd: 6, desc: 'Charge forward. On contact: 45 damage, knockback and a short stun.' },
      e: { name: 'Iron Skin', icon: '🪨', cd: 10, desc: 'Gain a 120 HP shield for 4s.' },
      q: { name: 'Meteor Slam', icon: '☄️', desc: 'Leap to where you aim and slam down: 70 damage + 1.2s stun in a 5.5m radius.' },
    },
  },
  pistol: {
    id: 'pistol', name: 'Pistol', icon: '🔫', type: 'gun',
    damage: 13, headMult: 2, cooldown: 0.1, auto: true,
    mag: 24, reload: 1.1, spread: 0.007, moveSpread: 0.009,
    speedMult: 1.15, maxHealth: 250, fan: { cooldown: 0.045, spread: 0.035 },
    extra: { key: 'RMB', icon: '🌪️', name: 'Fan Fire', desc: 'Empty your whole magazine in a rapid, less accurate burst.' }, tracer: 0xffd36b,
    role: 'Gunslinger', color: '#ffd23f',
    desc: 'Hold to fire a fast, accurate stream of bullets. Big magazine, quick reload, mobile.',
    stats: { damage: 4, speed: 7, health: 5, range: 7 },
    abilities: {
      shift: { name: 'Combat Roll', icon: '🤸', cd: 4, desc: 'Roll in your move direction and instantly reload.' },
      e: { name: 'Flashbang', icon: '💥', cd: 9, desc: 'Throw a grenade: blinds and stuns for 1s + 35 damage in a 5.5m radius.' },
      q: { name: 'Deadeye', icon: '💀', desc: '5s: infinite ammo, +50% fire rate, shots lock on to enemies near your crosshair.' },
    },
  },
  sniper: {
    id: 'sniper', name: 'Sniper', icon: '🎯', type: 'gun',
    damage: 80, headDamage: 175, cooldown: 1.3, auto: false,
    mag: 5, reload: 2.4, spread: 0.045, scopedSpread: 0, moveSpread: 0.025,
    speedMult: 0.85, maxHealth: 200, scope: true, tracer: 0x7fd8ff,
    role: 'Marksman', color: '#b388ff',
    desc: '80 per body shot, 175 per headshot: enough to delete anyone already hurt. Right-click to scope.',
    stats: { damage: 10, speed: 4, health: 4, range: 10 },
    abilities: {
      shift: { name: 'Grapple', icon: '🪝', cd: 7, desc: 'Fire a grappling hook where you aim (up to 30m) and zip to it.' },
      e: { name: 'Recon Pulse', icon: '📡', cd: 12, desc: 'Reveal the enemy through walls for 6s.' },
      q: { name: 'Railgun', icon: '⚡', desc: '8s: shots pierce walls, bolt cycles 2x faster, enemy revealed.' },
    },
  },
  hammer: {
    id: 'hammer', name: 'Hammer', icon: '🔨', type: 'melee', heavy: true,
    damage: 90, range: 3.0, cooldown: 1.0, windup: 0.22,
    speedMult: 1.15, maxHealth: 400,
    role: 'Juggernaut', color: '#ff4d6d',
    desc: 'Slow, crushing overhead swings and the most health in the arena. Hard to stop.',
    stats: { damage: 9, speed: 5, health: 10, range: 5 },
    abilities: {
      shift: { name: 'Shockwave', icon: '🌋', cd: 6, desc: 'Slam the ground: 40 damage, knockback and a short stun to anyone within 5.5m in front of you.' },
      e: { name: 'Fire Wave', icon: '🔥', cd: 9, desc: 'Slam out a 3m-wide wall of fire that rolls 20m forward: 30 damage and burns for 24 more over 3s.' },
      q: { name: 'Juggernaut', icon: '🛡️', desc: '7s: immune to stuns and knockback, take 40% less damage, +30% speed, swings hit all around you.' },
    },
  },
  shotgun: {
    id: 'shotgun', name: 'Shotgun', icon: '💥', type: 'gun', scale: 1.25,
    cooldown: 0.85, auto: true, mag: 6, reload: 2.0, moveSpread: 0.01,
    speedMult: 0.9, maxHealth: 500, tracer: 0xffb35c,
    // LMB: wide close-range blast. RMB: tight choke shot for range.
    blast: { pellets: 10, damage: 15, spread: 0.085, falloff: [5, 16], minMult: 0.25 },
    choke: { pellets: 6, damage: 10, spread: 0.022, falloff: [20, 40], minMult: 0.5 },
    headMult: 1.5,
    role: 'Heavy', color: '#9ccc65',
    desc: 'A huge brawler with a huge gun. Left click: devastating point-blank blast. Bigger target, but 500 HP.',
    stats: { damage: 10, speed: 3.5, health: 10, range: 4.5 },
    extra: { key: 'RMB', icon: '🎯', name: 'Choke Shot', desc: 'Tight, longer-range spread: less damage per shot, no falloff until 20m.' },
    abilities: {
      shift: { name: 'Chain Hook', icon: '⛓️', cd: 7, desc: 'Throw a hook (22m). If it catches an enemy: 20 damage and they get yanked right up to you.' },
      e: { name: 'Patch Up', icon: '🩹', cd: 16, desc: 'Instantly heal 120 HP.' },
      q: { name: "Dragon's Breath", icon: '🐉', desc: '6s: no reloading, 40% faster pumps, every pellet hit sets the target on fire.' },
    },
  },
  bat: {
    id: 'bat', name: 'Bat', icon: '🏏', type: 'melee',
    damage: 70, range: 2.6, cooldown: 0.6, windup: 0.1,
    speedMult: 1.25, maxHealth: 300,
    role: 'Trickster', color: '#f48fb1',
    desc: 'Bat in hand, boomerang on the belt and a stopwatch in his pocket. Hit, vanish, rewind.',
    stats: { damage: 7, speed: 8, health: 7, range: 4 },
    abilities: {
      shift: { name: 'Boomerang', icon: '🪃', cd: 6, desc: 'Throw a boomerang where you aim (18m). It comes back to you: 35 damage on the way out and again on the way back.' },
      e: { name: 'Home Run', icon: '⚾', cd: 12, desc: 'Dash to the nearest enemy within 10m and land a critical hit: 110 damage, knockback and a short stun.' },
      q: { name: 'Rewind', icon: '⏪', desc: 'Reverse your own time by 4 seconds: you fly back along your path and get back the health you had then. Untouchable while rewinding.' },
    },
  },
  laptop: {
    id: 'laptop', name: 'Laptop', icon: '💻', type: 'gun', support: true,
    proj: { speed: 50, damage: 12, heal: 34 }, // keycaps: hurt enemies, heal teammates (healing is worth more)
    cooldown: 0.16, auto: true, mag: 20, reload: 1.5, spread: 0.008, moveSpread: 0.008,
    speedMult: 1.1, maxHealth: 225, tracer: 0x76ff03,
    role: 'Vibe Coder', color: '#76ff03',
    desc: 'Support. Fires keycaps: 12 damage to enemies, 34 healing to teammates. Healing keycaps curve toward teammates. Keeps the team alive and fast.',
    stats: { damage: 3, speed: 7, health: 4.5, range: 7 },
    extra: { key: 'LMB', icon: '⌨️', name: 'Keycaps', desc: 'Projectiles that heal teammates for 34 and hit enemies for 12. They curve toward hurt teammates near their path.' },
    abilities: {
      shift: { name: 'Alt+Tab', icon: '🔀', cd: 6, desc: 'Teleport 9m in your move direction (stops at walls).' },
      e: { name: 'Hotfix', icon: '🩹', cd: 12, desc: 'Heal yourself and every teammate within 12m for 110 HP and clear burning and stuns.' },
      q: { name: 'Overclock', icon: '⚡', desc: '7s: your whole team attacks 40% faster (swings, fire rate, reloads, beams).' },
    },
  },
  spinner: {
    id: 'spinner', name: 'Spinner', icon: '🔘', type: 'gun',
    proj: { speed: 38, damage: 65, ball: true }, headMult: 1.5, // thrown steel balls (see Abilities.fireBall)
    cooldown: 0.35, auto: false, mag: 2, reload: 1.1, spread: 0.004, moveSpread: 0.006,
    speedMult: 1.15, maxHealth: 250, tracer: 0xc0c8d8,
    role: 'Ringmaster', color: '#e0b040',
    desc: 'A showman who throws two spinning steel balls. They bounce off walls and every hit jolts the target for a split second.',
    stats: { damage: 8, speed: 7, health: 5, range: 6 },
    extra: { key: 'LMB', icon: '🔘', name: 'Steel Balls', desc: '2 balls in hand: 65 damage (x1.5 headshot) and a 0.25s jolt. Each ball ricochets off one wall, so you can bank shots around corners.' },
    abilities: {
      shift: { name: 'Spin Step', icon: '💫', cd: 5, desc: 'Pirouette 7m in your move direction and catch both balls (instant reload).' },
      e: { name: 'Vortex Ball', icon: '🌪️', cd: 10, desc: 'Lob a ball that spins in place for 2.5s where it lands: drags enemies within 4.5m toward it and deals 12 damage every 0.5s.' },
      q: { name: 'Perfect Spin', icon: '✨', desc: '6s: unlimited golden balls that curve toward enemies, 50% faster throws, every hit stuns for 0.6s.' },
    },
  },
  staff: {
    id: 'staff', name: 'Staff', icon: '🌿', type: 'gun', support: true,
    beam: { range: 18, dps: 30, hps: 55 }, // hold to channel: heals teammates, drains enemies
    cooldown: 0, auto: true,
    speedMult: 0.85, maxHealth: 275, tracer: 0x7dffb0,
    role: 'Druid', color: '#26a69a',
    desc: 'Healer who holds his ground. Channel a life beam, plant healing totems and raise barriers. Heals 50% more when rooted (standing still).',
    stats: { damage: 2, speed: 3.5, health: 5.5, range: 6 },
    extra: { key: 'STILL 1s', icon: '🌱', name: 'Deep Roots', desc: 'Passive: after standing still for 1s, your healing is +50% and you regenerate 8 HP/s.' },
    abilities: {
      shift: { name: 'Healing Totem', icon: '🪵', cd: 12, desc: 'Plant a totem for 10s: heals teammates within 8m for 20 HP/s. One at a time.' },
      e: { name: 'Barrier', icon: '🛡️', cd: 10, desc: 'Raise a 5m-wide wall of vines in front of you for 5s. It blocks every shot and projectile, both ways.' },
      q: { name: 'Sanctuary', icon: '🌳', desc: 'Grow a sacred grove for 7s (9m): teammates inside heal 40 HP/s and take 30% less damage.' },
    },
  },
};

// Ultimate charge (0-100): per second, per point of damage dealt, per point of damage taken
// (tuned for 4v4: more targets means more damage, so per-damage charge is lower; healing charges too)
export const ULT_RATE = { passive: 1.8, dealt: 0.35, taken: 0.2, healed: 0.3 };

// AI tuning per difficulty
export const DIFFICULTY = {
  easy: {
    reaction: 0.8, track: 2.5, lead: 0, aimErr: 0.03, turnRate: 4,
    sniperAim: 1.8, headChance: 0.15, fireRateMult: 1.8, speedMult: 0.85,
    meleeWindup: 0.32, zigFreq: 2, abilityChance: 0.35, respectDeflect: false,
  },
  normal: {
    reaction: 0.45, track: 4.5, lead: 0.6, aimErr: 0.018, turnRate: 7,
    sniperAim: 1.25, headChance: 0.35, fireRateMult: 1.3, speedMult: 0.95,
    meleeWindup: 0.24, zigFreq: 3, abilityChance: 0.7, respectDeflect: true,
  },
  hard: {
    reaction: 0.25, track: 7, lead: 0.9, aimErr: 0.01, turnRate: 11,
    sniperAim: 0.85, headChance: 0.6, fireRateMult: 1.0, speedMult: 1.0,
    meleeWindup: 0.16, zigFreq: 4, abilityChance: 1, respectDeflect: true,
  },
};
