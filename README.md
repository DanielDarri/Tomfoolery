# Arena Duel

A 3D first-person 1v1 arena shooter against an AI, built with Three.js + Vite.

## Run

```
npm install
npm run dev
```

Then open the URL Vite prints (usually http://localhost:5173).

## Menu

The title screen has three options, each with its own settings:

- **Play**: pick a mode (**Duel 1v1** or **Team Deathmatch**), your fighter and the difficulty. Duel: pick the opponent, first to 3 rounds. Team Deathmatch: pick team size (2v2–5v5) and kills to win.
- **Practice**: pick your fighter, dummy health (250–2000) and ultimate charge (Normal / Fast ×8 / Always full).
- **Customize**: equip skins per fighter with a live 3D preview, and set mouse sensitivity and aim assist.

`Esc` or **Back** returns to the title screen; `←` `→` browse fighters.

## Weapons

| Weapon | Health | Speed | Notes |
|--------|--------|-------|-------|
| Sword  | 200 | +45% | 85 damage melee, fastest fighter, **double jump** |
| Fists  | 300 | +35% | 60 damage melee, faster swings, more health |
| Pistol | 250 | +15% | 13 damage per bullet (26 headshot), 24-round mag, **right-click Fan Fire** dumps the whole mag, very high fire rate, hold to fire |
| Sniper | 200 | -15% | 80 body damage, 175 headshot, right-click to scope |
| Hammer | 400 | +15% | 90 damage overhead slam, slow swings |
| Bat | 300 | +25% | 70 damage melee |
| Laptop (support) | 225 | +10% | Keycap projectiles: **12 damage to enemies, 34 healing to teammates**, 20-key mag. Healing keycaps curve toward hurt teammates near their path and have a generous hit area on teammates |
| Spinner | 250 | +15% | Throws spinning steel balls: **65 damage** (x1.5 headshot) + 0.25s jolt, 2 in hand, 1.1s reload. Each ball ricochets off one wall |
| Staff (healer) | 275 | -15% | Hold to channel a 18m life beam: **55 HP/s healing to a teammate** or 30 DPS to an enemy. Passive **Deep Roots**: stand still 1s for +50% healing and 8 HP/s regen |
| Shotgun | 500 | -10% | Large (1.25x size and hitbox). LMB blast: 10 pellets x 15, full damage to 5m, down to 25% at 16m. RMB choke shot: 6 tight pellets x 10, no falloff to 20m. 6 shells |

## Abilities

Shift and E are on cooldowns. Q is the ultimate: it charges over time and from dealing/taking damage, and the charge carries over between rounds.

| Weapon | Shift | E | Q (Ultimate) |
|--------|-------|---|--------------|
| Sword  | **Swift Dash** (4s): dash forward, 40 dmg if you slice through the enemy | **Deflect** (8s): 1.2s of reflecting bullets back and parrying melee (stuns attacker) | **Blade Fury**: 7s of +1.5m reach, fast swings, +25% speed, 1s dash cooldown |
| Fists  | **Rocket Punch** (6s): charge forward, 45 dmg + knockback + stun | **Iron Skin** (10s): 120 HP shield for 4s | **Meteor Slam**: leap to where you aim, 70 dmg + 1.2s stun in 5.5m |
| Pistol | **Combat Roll** (4s): roll and instantly reload | **Flashbang** (9s): blind + 1s stun + 35 dmg in 5.5m | **Deadeye**: 5s of infinite ammo, +50% fire rate, lock-on near crosshair |
| Hammer | **Shockwave** (6s): ground slam in front, 40 dmg + knockback + short stun | **Fire Wave** (9s): 3m-wide wall of fire rolls 20m forward, 30 dmg + 24 burn over 3s | **Juggernaut**: 7s stun/knockback immunity, 40% damage reduction, +30% speed, swings hit all around |
| Shotgun | **Chain Hook** (7s): 22m hook, 20 dmg and yanks the enemy to you | **Patch Up** (16s): instantly heal 120 HP | **Dragon's Breath**: 6s of no reloading, 40% faster pumps, every hit sets the target on fire |
| Bat | **Boomerang** (6s): flies 18m where you aim and comes back, 35 dmg each way | **Home Run** (12s): dash to the nearest enemy within 10m, 110 crit dmg + knockback + stun | **Rewind**: fly back along your last 4 seconds and restore the health you had then; untouchable while rewinding |
| Laptop | **Alt+Tab** (6s): teleport 9m in your move direction | **Hotfix** (12s): heal yourself and teammates within 12m for 110, clear burn and stun | **Overclock**: 7s, the whole team attacks 40% faster (swings, fire rate, reloads, beams) |
| Spinner | **Spin Step** (5s): roll 7m and instantly reload | **Vortex Ball** (10s): lobbed ball spins in place for 2.5s, drags enemies within 4.5m in, 12 dmg every 0.5s | **Perfect Spin**: 6s of unlimited golden balls that curve toward enemies, 50% faster throws, hits stun 0.6s |
| Staff | **Healing Totem** (12s): totem heals teammates in 8m for 20 HP/s for 10s | **Barrier** (10s): 5m wall of vines for 5s that blocks every shot, both ways | **Sanctuary**: 7s grove (9m), teammates inside heal 40 HP/s and take 30% less damage |
| Sniper | **Grapple** (7s): zip to the surface you aim at (30m) | **Recon Pulse** (12s): see the enemy through walls for 6s | **Railgun**: 8s of wall-piercing shots, faster bolt, enemy revealed |

### Balance (tuned for 4v4 Team Deathmatch)

Damage per second is evened out (melee and pistol ~120–135 DPS), the sniper headshot no longer one-shots full-health fighters (175), crowd control is shorter (slam 1.2s, flashbang 1s), tanks are trimmed (Shotgun 500 HP, Patch Up 120, Juggernaut 40% reduction), and ultimates charge slower per damage point since 4v4 means more damage flying around. Healing teammates also charges your ultimate.

The AI uses its abilities too. AI supports heal the most-hurt teammate in reach first, and AI druids plant their feet to stay rooted. On Normal/Hard it also waits out your Deflect instead of shooting into it.

## Practice range

Hit **🎯 Practice Range** in the menu for a training ground with 8 dummies (close, mid, far sniper lane, one on a platform, one behind a wall). Dummies can't die: when "killed" their HP resets, and after 3s without damage they heal and return to their spot. Damage numbers float over hits, the top-left panel tracks combo damage and DPS, keys **1–9** switch fighter on the spot, and your ultimate charges 8x faster by default (configurable in the Practice screen).

## Team Deathmatch

You and AI teammates (blue) against an AI team (red) on **Winter Plaza**, a 96×96m snowy map: team bases at each end, three lanes split by long walls, ruined houses on the flanks, raised sniper platforms, Christmas trees and present crates.

- First team to the kill limit wins. Dead fighters respawn after 4s at their base with 1.5s of spawn protection.
- While dead, press **1–9** to pick a different fighter for your next life.
- Hold **Tab** for the scoreboard: kills, assists, deaths, healing done and allies saved.
- **Assist**: you damaged someone in the 10 seconds before a teammate killed them.
- **Ally saved**: you healed a teammate while they were under 10% HP, and they survived the next 4 seconds.
- Teammates have a blue marker over their heads that shows through walls; enemies have a red one. Visors glow in team colors.
- Bots find their way around the map with grid pathfinding (A*) and pick the nearest enemy they can see.

## Fighter looks

Every fighter has their own look, so you can tell them apart at a glance:

| Fighter | Look |
|---------|------|
| Sword | Ronin Coat: spiky silver hair, long teal coat, white sash |
| Fists | Street Brawler: mohawk, red headband, orange tank top |
| Pistol | Outlaw: cowboy hat, red bandana, mustard vest and gunbelt |
| Sniper | Night Owl: beanie, long red ponytail, purple cape |
| Hammer | Warlord: bald, braided red beard, plate armor |
| Shotgun | Commando: big afro, olive fatigues, shell bandolier |
| Bat | Varsity: backwards pink cap, teal hair, pink-and-white letter jacket |
| Laptop | Night Shift: messy hair, big green headphones, gray hoodie |
| Spinner | Ringmaster: tall top hat, waxed mustache, red tailcoat with gold buttons |
| Staff | Grove Keeper: leaf crown, long white hair, mossy robe with rope belt |

## Christmas skins

Every fighter has a unique Christmas skin (Customize screen). It changes the outfit, the weapon and your first-person hands, and the AI wears your pick for that fighter too.

| Fighter | Skin |
|---------|------|
| Sword | Candy Cane Elf: elf hat and ears, candy-cane blade with holly |
| Fists | Gingerbread Brawler: icing and gumdrop buttons, gingerbread gloves |
| Pistol | Nutcracker: shako hat, beard, gold braid, red-and-gold pistol |
| Sniper | Frosty: top hat, carrot nose, scarf, ice rifle with icicles |
| Hammer | Santa Claus: Santa hat and beard, red mallet with a pompom |
| Shotgun | Rudolph: antlers, glowing red nose, gift-wrapped shotgun with a bow |
| Bat | Tannenbaum: Christmas tree with baubles and a star, Yule-log bat |
| Laptop | Ugly Sweater Dev: ugly Christmas sweater, antler headband, red laptop with a Santa hat |
| Staff | Father Frost: tall fur-trimmed hat, beard to his belt, icy-blue robe, crystal staff |

## Controls

WASD move · Space jump · Mouse aim · Left click / **F** attack · Right click / **C** scope or alt fire (Fan Fire, Choke Shot) · R reload · Shift/E abilities · Q ultimate · Esc pause

### Playing on a TrackPoint or touchpad

Clicking while steering the camera with a laptop TrackPoint (the red nub) or touchpad is awkward, so:

- **F / C** fire and alt-fire from the keyboard, so your mouse hand only has to aim.
- **Aim assist** (menu: Off / Light / Strong): the camera slows down while your crosshair is over an enemy, and gently pulls toward the nearest target while you're firing.
- Mouse sensitivity goes up to **6.0** for slow pointing devices.

First to 3 rounds wins. Sides swap every round. The AI sniper shows a red laser while it aims, so break line of sight!
