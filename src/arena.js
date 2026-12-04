import * as THREE from 'three';

function gridTexture(pal = { a: '#1a1f33', b: '#1f2540', line: '#2f3a5e', edge: '#4a5c9a' }) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = pal.a;
  g.fillRect(0, 0, 512, 512);
  g.fillStyle = pal.b;
  g.fillRect(0, 0, 256, 256);
  g.fillRect(256, 256, 256, 256);
  g.strokeStyle = pal.line;
  g.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke();
  }
  g.strokeStyle = pal.edge;
  g.lineWidth = 4;
  g.strokeRect(2, 2, 508, 508);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Lights shared by every arena layout. */
export function buildLights(scene) {
  scene.add(new THREE.HemisphereLight(0x9aa8ff, 0x1a1626, 1.1));
  const sun = new THREE.DirectionalLight(0xfff1e0, 2.2);
  sun.position.set(14, 30, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.near = 1; sc.far = 80;
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  scene.add(sun.target);
  const corners = [[-17, -17, 0x00e5ff], [17, 17, 0xff3df2], [17, -17, 0x00e5ff], [-17, 17, 0xff3df2]];
  for (const [x, z, c] of corners) {
    const p = new THREE.PointLight(c, 60, 30, 2);
    p.position.set(x, 4, z);
    scene.add(p);
  }
  return sun;
}

/**
 * Builds an arena layout into its own group (toggle `group.visible` to swap layouts).
 * layout: 'duel' (symmetric 1v1 map) or 'practice' (training range with dummy spots).
 */
export function buildArena(scene, layout = 'duel') {
  const colliders = [];
  const meshes = [];
  const tdm = layout === 'tdm';
  const SIZE = tdm ? 96 : 40;
  const HALF = SIZE / 2;
  const group = new THREE.Group();
  scene.add(group);
  const practice = layout === 'practice';

  // Floor
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(SIZE, SIZE),
    new THREE.MeshStandardMaterial({
      map: practice ? gridTexture({ a: '#1c2421', b: '#212c27', line: '#2f4a3e', edge: '#3dffa2' })
        : tdm ? gridTexture({ a: '#8f9db3', b: '#97a5ba', line: '#a9b6c9', edge: '#c3cfe0' }) // packed snow
        : gridTexture(),
      roughness: 0.85, metalness: 0.1,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);
  meshes.push(floor);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x2a3050, roughness: 0.8 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x3b4470, roughness: 0.6, metalness: 0.2 });
  const coverMat = new THREE.MeshStandardMaterial({ color: 0x4b5a8c, roughness: 0.7 });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x9a6a3a, roughness: 0.8 });
  const trimBlue = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
  const trimPink = new THREE.MeshBasicMaterial({ color: 0xff3df2 });

  function addBox(x, z, w, h, d, mat, y0 = 0, trim = null) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y0 + h / 2, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    meshes.push(m);
    m.updateMatrixWorld();
    colliders.push(new THREE.Box3().setFromObject(m));
    if (trim) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.06, d + 0.02), trim);
      t.position.set(x, y0 + h - 0.03, z);
      group.add(t);
    }
    return m;
  }

  if (tdm) floor.material.map.repeat.set(12, 12);

  // Perimeter walls
  const H = HALF + 0.5, WH = tdm ? 7 : 5;
  addBox(0, -H, SIZE + 2, WH, 1, wallMat, 0, trimBlue);
  addBox(0, H, SIZE + 2, WH, 1, wallMat, 0, trimPink);
  addBox(-H, 0, 1, WH, SIZE, wallMat, 0, trimBlue);
  addBox(H, 0, 1, WH, SIZE, wallMat, 0, trimPink);

  if (tdm) return buildWinterPlaza({ group, colliders, meshes, addBox, wallMat, pillarMat, coverMat, crateMat, HALF });

  if (practice) {
    const trimGreen = new THREE.MeshBasicMaterial({ color: 0x3dffa2 });
    // distance markers every 5m down the lane (player spawns at z=16 facing -Z)
    for (let z = 11; z >= -19; z -= 5) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(6, 0.02, 0.08), trimGreen);
      line.position.set(0, 0.011, z);
      group.add(line);
    }
    addBox(-12, 4, 4, 2.4, 4, pillarMat, 0, trimGreen);                 // high platform (dummy on top)
    addBox(-12, 7, 1.6, 1.2, 1.6, crateMat);                             // step up to it
    addBox(12, 0, 6, 3, 0.7, coverMat, 0, trimGreen);                    // wall (dummy hides behind)
    addBox(12, -12, 1.4, 6, 1.4, pillarMat, 0, trimGreen);               // tall grapple pillar
    addBox(-5, 2, 1.6, 1, 1.6, crateMat);
    addBox(6, 9, 1.4, 1, 1.4, crateMat);
    return {
      group, colliders, meshes, half: HALF + 0.4,
      spawns: [new THREE.Vector3(0, 0, 16)],
      dummies: [
        [0, 0, 11], [-4, 0, 6], [4, 0, 6], [0, 0, -4],
        [-8, 0, -12], [8, 0, -14], [-12, 2.4, 4], [12, 0, -2],
      ].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    };
  }

  // Point-symmetric layout so both spawns are fair: (x,z) mirrors to (-x,-z)
  const sym = (fn) => { fn(1); fn(-1); };
  addBox(0, 0, 3, 4, 3, pillarMat, 0, trimBlue);                               // center block
  sym((s) => addBox(-7 * s, -8 * s, 5, 2.2, 0.7, coverMat, 0, s > 0 ? trimBlue : trimPink)); // long cover walls
  sym((s) => addBox(9 * s, -4 * s, 0.7, 2.2, 4, coverMat, 0, s > 0 ? trimBlue : trimPink));
  sym((s) => addBox(-13 * s, -3 * s, 1.4, 4, 1.4, pillarMat));                 // pillars
  sym((s) => addBox(6 * s, -14 * s, 1.4, 4, 1.4, pillarMat));
  // Crates (1m tall: jumpable, headshots possible over them)
  sym((s) => addBox(-3 * s, -11 * s, 1.6, 1, 1.6, crateMat));
  sym((s) => addBox(4 * s, -5 * s, 1.4, 1, 1.4, crateMat));
  sym((s) => {
    addBox(13 * s, -13 * s, 1.8, 1, 1.8, crateMat);
    addBox(13.3 * s, -13.3 * s, 1.1, 0.8, 1.1, crateMat, 1);                  // stacked perch
  });

  return {
    group,
    colliders,
    meshes,
    half: HALF + 0.4,
    spawns: [new THREE.Vector3(0, 0, -17), new THREE.Vector3(0, 0, 17)],
  };
}

// ---------------------------------------------------------------- Team Deathmatch map
const TEAM_COLORS = [0x3da5ff, 0xff4d5e];

/**
 * "Winter Plaza": a 96x96m point-symmetric map. Blue base in the south (+Z), red base in the north (-Z),
 * three lanes split by long walls, ruined houses on the flanks, raised platforms, Christmas trees.
 */
function buildWinterPlaza({ group, colliders, meshes, addBox, wallMat, pillarMat, coverMat, crateMat, HALF }) {
  const trim = TEAM_COLORS.map((c) => new THREE.MeshBasicMaterial({ color: c }));
  const gold = new THREE.MeshBasicMaterial({ color: 0xffd23f });
  const presentMats = [0xc4161c, 0x1f8a3c, 0x3a7bd5, 0xe8508e].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }));
  const ribbon = new THREE.MeshStandardMaterial({ color: 0xf2c94c, roughness: 0.4, metalness: 0.4 });
  // point symmetry: (x, z) mirrors to (-x, -z); s = +1 is the blue (south) half
  const sym = (fn) => { fn(1, 0); fn(-1, 1); };

  function present(x, z, w, h, k) {
    const m = addBox(x, z, w, h, w, presentMats[k % presentMats.length]);
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, h + 0.02, 0.16), ribbon);
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, h + 0.02, w + 0.02), ribbon);
    r1.position.copy(m.position); r2.position.copy(m.position);
    group.add(r1, r2);
  }

  const leafMat = new THREE.MeshStandardMaterial({ color: 0x1d6b34, roughness: 0.8 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 1 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a3418, roughness: 0.9 });
  const baubleCols = [0xd6202c, 0xffd23f, 0x3a7bd5, 0xe040fb];
  function tree(x, z, scale = 1) {
    const t = new THREE.Group();
    t.position.set(x, 0, z);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35 * scale, 0.45 * scale, 1.6 * scale, 10), trunkMat);
    trunk.position.y = 0.8 * scale;
    t.add(trunk);
    [[2.6, 2.6, 2.4], [2.0, 2.2, 3.9], [1.3, 1.8, 5.2]].forEach(([r, h, y], i) => {
      const c = new THREE.Mesh(new THREE.ConeGeometry(r * scale, h * scale, 14), leafMat);
      c.position.y = y * scale;
      c.castShadow = true;
      t.add(c);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * scale * 0.55, h * scale * 0.3, 14), snowMat);
      cap.position.y = (y + h * 0.36) * scale;
      t.add(cap);
      for (let k = 0; k < 6 + i * -1; k++) {
        const a = (k / 6) * Math.PI * 2 + i;
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.17 * scale, 8, 6),
          new THREE.MeshStandardMaterial({ color: baubleCols[(k + i) % 4], emissive: baubleCols[(k + i) % 4], emissiveIntensity: 0.5, roughness: 0.2 }));
        b.position.set(Math.sin(a) * r * scale * 0.85, (y - h * 0.38) * scale, Math.cos(a) * r * scale * 0.85);
        t.add(b);
      }
    });
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.45 * scale, 0), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
    star.position.y = 6.5 * scale;
    t.add(star);
    t.traverse((o) => { if (o.isMesh) meshes.push(o); });
    group.add(t);
    // collider: the trunk plus the widest part of the lower boughs (bullets also hit the foliage)
    colliders.push(new THREE.Box3(new THREE.Vector3(x - 1.4 * scale, 0, z - 1.4 * scale), new THREE.Vector3(x + 1.4 * scale, 6 * scale, z + 1.4 * scale)));
    const light = new THREE.PointLight(0xffc870, 25, 14, 1.8);
    light.position.set(x, 3.5 * scale, z);
    group.add(light);
  }

  // ---- center plaza: a big monument with four Christmas trees around it
  addBox(0, 0, 6, 6, 6, pillarMat, 0, gold);
  tree(12, 12); tree(-12, -12); tree(12, -12); tree(-12, 12);
  sym((s) => {
    present(5 * s, -9 * s, 1.6, 1, 0); present(-6 * s, 8 * s, 1.4, 1, 1);
    addBox(9 * s, 3 * s, 0.8, 1.3, 5, coverMat);   // low cover around the plaza
    addBox(-3 * s, 10 * s, 5, 1.3, 0.8, coverMat);
  });

  // ---- lane walls: three lanes, with crossings at the middle
  sym((s, team) => {
    for (const x of [-17, 17]) addBox(x * s, 20 * s, 1, 3.2, 16, wallMat, 0, trim[team]);
    for (const x of [-30, 30]) addBox(x * s, 14 * s, 1, 3.2, 10, wallMat);
  });

  // ---- flank houses (open roof, two doors)
  sym((s) => {
    const cx = 36 * s, cz = -2 * s;
    addBox(cx, cz - 5, 9, 3.6, 0.7, wallMat);
    addBox(cx, cz + 5, 9, 3.6, 0.7, wallMat);
    addBox(cx + 4.5 * s, cz, 0.7, 3.6, 10, wallMat);
    addBox(cx - 4.5 * s, cz - 3.2, 0.7, 3.6, 3.6, wallMat); // door gap in the middle of the inner wall
    addBox(cx - 4.5 * s, cz + 3.2, 0.7, 3.6, 3.6, wallMat);
    present(cx + 1.5 * s, cz + 2.5, 1.4, 1, 2);
  });

  // ---- raised sniper platforms with a two-step crate stair
  sym((s) => {
    addBox(-24 * s, 3 * s, 5, 2.4, 5, pillarMat, 0, gold);
    addBox(-24 * s, 6.8 * s, 1.6, 1.2, 1.6, crateMat);
    addBox(24 * s, -30 * s, 4, 2.4, 4, pillarMat, 0, gold);
    addBox(21.2 * s, -30 * s, 1.6, 1.2, 1.6, crateMat);
  });

  // ---- scattered cover across the field
  const scatter = [
    [8, 24, 'p'], [-8, 26, 'c'], [24, 18, 'p'], [-24, 20, 'c'], [40, 18, 'p'], [-40, 22, 'c'],
    [12, 34, 'w'], [-12, 32, 'w'], [3, 18, 'p'], [-22, 36, 'c'], [26, 36, 'c'], [36, 30, 'p'], [-36, 34, 'p'],
    [18, 6, 'c'], [-20, -6, 'w'], [42, 6, 'c'], [-42, 4, 'p'], [30, -10, 'p'],
  ];
  let k = 0;
  sym((s) => {
    for (const [x, z, t] of scatter) {
      if (t === 'p') present(x * s, z * s, 1.6, 1, k++);
      else if (t === 'c') addBox(x * s, z * s, 1.6, 1, 1.6, crateMat);
      else addBox(x * s, z * s, 4, 1.4, 0.7, coverMat);
    }
    for (const [x, z] of [[-34, 26], [20, 28], [44, 40], [-6, 40]]) addBox(x * s, z * s, 1.4, 5, 1.4, pillarMat); // tall pillars
  });

  // ---- team bases: a wall line with three openings, team-colored glow
  sym((s, team) => {
    const z = 38 * s;
    for (const [x0, x1] of [[-46, -26], [-18, -5], [5, 18], [26, 46]]) addBox(((x0 + x1) / 2) * s, z, x1 - x0, 2.4, 0.8, wallMat, 0, trim[team]);
    const light = new THREE.PointLight(TEAM_COLORS[team], 90, 40, 1.6);
    light.position.set(0, 6, 44 * s);
    group.add(light);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(30, 0.02, 6), new THREE.MeshBasicMaterial({ color: TEAM_COLORS[team], transparent: true, opacity: 0.18 }));
    pad.position.set(0, 0.015, 44 * s);
    group.add(pad);
  });
  const warm = new THREE.PointLight(0xffd8a0, 60, 36, 1.5);
  warm.position.set(0, 9, 0);
  group.add(warm);

  // spawn points per team: blue (team 0) in the south, red (team 1) in the north
  const spawns = [0, 1].map((team) => {
    const s = team === 0 ? 1 : -1;
    return [-24, -14, -6, 0, 6, 14, 24].map((x) => new THREE.Vector3(x * s, 0, 44 * s));
  });
  return { group, colliders, meshes, half: HALF + 0.4, spawns: [spawns[0][3], spawns[1][3]], teamSpawns: spawns };
}
