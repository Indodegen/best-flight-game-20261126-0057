// world.js — membangun pulau, laut, langit, landasan, carrier, cincin, hujan.
// Satu-satunya sumber kebenaran tinggi tanah: terrainH() dari config.js.
function buildWorld(scene, sky) {
  const rng = mulberry32(20261127);
  const W = {};

  // ---- langit & cahaya per suasana
  const skies = {
    golden: { bg: 0x2a1e4a, fog: 0xE8875A, sun: 0xFFD9A0, sunPos: [650, 150, -850], amb: 0x8a6a9a, hemi: 0.85, sunI: 1.5 },
    storm:  { bg: 0x0b1220, fog: 0x1a2436, sun: 0x9fb4d8, sunPos: [400, 500, -300], amb: 0x3C4C68, hemi: 0.85, sunI: 0.75 },
    dusk:   { bg: 0x1c1440, fog: 0xC65A6E, sun: 0xFF9E7A, sunPos: [-800, 90, 600], amb: 0x5a4a7a, hemi: 0.7, sunI: 1.1 },
  };
  const S = skies[sky] || skies.golden;
  scene.background = new THREE.Color(S.bg);
  scene.fog = new THREE.Fog(S.fog, 500, 4200);
  // Kubah langit gradien (canvas): horizon terang → zenith gelap. Fog dimatikan
  // untuk kubah agar gradien golden-hour terlihat penuh.
  const skyCv = document.createElement('canvas'); skyCv.width = 4; skyCv.height = 256;
  const sc2 = skyCv.getContext('2d');
  const grad = sc2.createLinearGradient(0, 0, 0, 256);
  if (sky === 'golden') { grad.addColorStop(0, '#2A1B4E'); grad.addColorStop(0.45, '#7A3A6E'); grad.addColorStop(0.68, '#E86A4A'); grad.addColorStop(0.8, '#FFB020'); grad.addColorStop(1, '#FFD76A'); }
  else if (sky === 'storm') { grad.addColorStop(0, '#060A14'); grad.addColorStop(0.5, '#131E30'); grad.addColorStop(0.75, '#2A3A52'); grad.addColorStop(1, '#3A4A62'); }
  else { grad.addColorStop(0, '#1C1440'); grad.addColorStop(0.45, '#5A2A5E'); grad.addColorStop(0.68, '#C65A6E'); grad.addColorStop(0.82, '#FF8A5A'); grad.addColorStop(1, '#FFC46A'); }
  sc2.fillStyle = grad; sc2.fillRect(0, 0, 4, 256);
  const skyTex = new THREE.CanvasTexture(skyCv);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(4200, 24, 16),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }));
  scene.add(dome);
  const sun = new THREE.DirectionalLight(S.sun, sky === 'golden' ? 2.0 : S.sunI);
  sun.position.set(S.sunPos[0], S.sunPos[1], S.sunPos[2]);
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x3a2f28, sky === 'storm' ? 0.85 : S.hemi));
  // R6: badai butuh ambient lebih terang supaya terrain terbaca (bukan
  // sekadar gelap); salju TIDAK disentuh — hanya cahaya naik.
  scene.add(new THREE.AmbientLight(S.amb, sky === 'storm' ? 0.9 : 0.55));
  W.sun = sun; W.skyDef = S;
  W.fx = createSpriteFX(scene);

  // Matahari (cakram BERGRADASI + halo lembut) — golden hour & dusk.
  // R6: cakram datar R5 diganti tekstur radial: inti putih-kuning panas →
  // oranye → halo jingga transparan, tanpa tepi lingkaran keras.
  if (sky !== 'storm') {
    const sunCv = document.createElement('canvas'); sunCv.width = 256; sunCv.height = 256;
    const sc = sunCv.getContext('2d');
    const sg = sc.createRadialGradient(128, 128, 4, 128, 128, 126);
    sg.addColorStop(0, 'rgba(255,252,238,1)');
    sg.addColorStop(0.22, 'rgba(255,236,170,1)');
    sg.addColorStop(0.42, 'rgba(255,196,106,0.95)');
    sg.addColorStop(0.58, 'rgba(255,138,74,0.55)');
    sg.addColorStop(0.78, 'rgba(255,110,60,0.22)');
    sg.addColorStop(1, 'rgba(255,100,50,0)');
    sc.fillStyle = sg; sc.fillRect(0, 0, 256, 256);
    const sunTex = new THREE.CanvasTexture(sunCv);
    const sunPos3 = new THREE.Vector3(S.sunPos[0] * 2.4, S.sunPos[1] * 2.2, S.sunPos[2] * 2.4);
    // Inti terang (cakram bergradasi, ~260 m) + halo lebar lembut (~700 m).
    const core = new THREE.Mesh(new THREE.PlaneGeometry(300, 300),
      new THREE.MeshBasicMaterial({ map: sunTex, transparent: true, fog: false, depthWrite: false }));
    core.position.copy(sunPos3); core.lookAt(0, 60, 0);
    scene.add(core);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(760, 760),
      new THREE.MeshBasicMaterial({ map: sunTex, transparent: true, opacity: 0.55, fog: false, depthWrite: false }));
    halo.position.copy(sunPos3).multiplyScalar(0.999); halo.lookAt(0, 60, 0);
    scene.add(halo);
  }

  // ---- laut (PBR-ala: roughness rendah, kilau matahari) + terrain
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(7000, 7000),
    new THREE.MeshStandardMaterial({ color: sky === 'storm' ? 0x144A7A : 0x0E63B0, roughness: 0.1, metalness: 0.5, transparent: true, opacity: 0.97 }));
  water.rotation.x = -Math.PI / 2; water.position.y = 0;
  scene.add(water); W.water = water;

  const tg = new THREE.PlaneGeometry(3600, 3600, 130, 130);
  tg.rotateX(-Math.PI / 2);
  const pos = tg.attributes.position, colors = new Float32Array(pos.count * 3);
  const cSand = new THREE.Color(0xD9C08A), cGrass = new THREE.Color(0x4E8A3C),
        cForest = new THREE.Color(0x2E6B2A), cRock = new THREE.Color(0x8A7A72),
        cSnow = new THREE.Color(0xE8EDF2), cSnowBlue = new THREE.Color(0xB8C8D8),
        cSnowRock = new THREE.Color(0x5A5E66);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainH(x, z);
    pos.setY(i, h < 3 ? h - 1.6 : h - 0.4); // Dasar laut diturunkan: cegah z-fight air/dasar di kejauhan (bintik halus shot 3). Daratan/salju (h>=3) tidak berubah.
    if (h < 2.2) tmp.copy(cSand);
    else if (h < 26) tmp.copy(cGrass).lerp(cForest, clamp((h - 8) / 18, 0, 1));
    else if (h < 44) {
      tmp.copy(cRock);
      // Strata batu: pita gelap-terang mengikuti ketinggian (bukan polos).
      const strata = 0.88 + 0.12 * Math.sin(h * 0.9 + x * 0.02);
      tmp.multiplyScalar(strata);
    } else if (h < 52) {
      // Zona transisi: salju patchy bercampur batu & semak (bukan putih rata).
      const n3 = Math.sin(x * 0.21 + z * 0.17) * Math.sin(x * 0.09 - z * 0.13);
      if (n3 > 0.25) tmp.copy(cSnow).lerp(cSnowBlue, 0.35);
      else if (n3 < -0.2) tmp.copy(cRock);
      else tmp.copy(cGrass).lerp(cRock, 0.55);
    } else {
      tmp.copy(cRock).lerp(cSnow, clamp((h - 52) / 12, 0, 1));
      // Salju bervariasi kuat: patch biru-abu + bintik batu gelap (noise kedua).
      const n2 = Math.sin(x * 0.35 + z * 0.21) * Math.sin(x * 0.13 - z * 0.29);
      if (n2 > 0.45) tmp.lerp(cSnowBlue, clamp((n2 - 0.45) * 1.6, 0, 0.85));
      else if (n2 < -0.25) tmp.lerp(cSnowRock, clamp((-n2 - 0.25) * 1.6, 0, 0.85));
    }
    // variasi halus (lebih kuat di zona salju)
    const n = h > 44 ? 0.85 + 0.2 * Math.sin(x * 0.11 + z * 0.07) : 0.92 + 0.08 * Math.sin(x * 0.11 + z * 0.07);
    colors[i * 3] = tmp.r * n; colors[i * 3 + 1] = tmp.g * n; colors[i * 3 + 2] = tmp.b * n;
  }
  tg.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  tg.computeVertexNormals();
  // Material PBR-ala: warna vertex berlapis + roughness tinggi, kilau lembut.
  const terrain = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.02 }));
  scene.add(terrain);

  // ---- awan volumetrik: sprite berlapis (tekstur lembut), murah & tebal
  const cloudTex = softTexture('rgba(255,240,220,0.9)', 'rgba(255,240,220,0)');
  const cloudCol = sky === 'storm' ? 0x5A6A82 : sky === 'dusk' ? 0xFFC8A0 : 0xFFE8C8;
  W.clouds = [];
  for (let i = 0; i < 34; i++) {
    const g = new THREE.Group();
    const n = 3 + Math.floor(rng() * 4);
    for (let j = 0; j < n; j++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, color: cloudCol, transparent: true, opacity: 0.5 + rng() * 0.3, depthWrite: false }));
      const sc = 120 + rng() * 180;
      sp.scale.set(sc, sc * 0.42, 1);
      sp.position.set((rng() - 0.5) * 220, (rng() - 0.5) * 26, (rng() - 0.5) * 90);
      g.add(sp);
    }
    g.position.set((rng() - 0.5) * 3400, sky === 'storm' ? 240 + rng() * 180 : 280 + rng() * 240, (rng() - 0.5) * 3400);
    scene.add(g); W.clouds.push(g);
  }

  // Pohon 3D layak: batang + tajuk 2 lapis (kerucut bawah lebar + kerucut
  // atas), tetap instanced.
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6B4A2A });
  const leafMat = new THREE.MeshLambertMaterial({ color: 0x2F7A2E });
  const leafMat2 = new THREE.MeshLambertMaterial({ color: 0x3E9440 });
  const treeGeo = new THREE.ConeGeometry(6, 14, 7);
  const treeTopGeo = new THREE.ConeGeometry(4, 10, 7);
  const trunkGeo = new THREE.CylinderGeometry(1.1, 1.5, 5, 5);
  const trees = new THREE.InstancedMesh(treeGeo, leafMat, 420);
  const treeTops = new THREE.InstancedMesh(treeTopGeo, leafMat2, 420);
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, 420);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  let ti = 0;
  for (let i = 0; i < 900 && ti < 420; i++) {
    const x = (rng() - 0.5) * 3000, z = (rng() - 0.5) * 3000;
    const h = terrainH(x, z);
    if (h < 4 || h > 42) continue;
    if (Math.abs(z - CFG.runway.z) < 110 && x > CFG.runway.x0 - 160 && x < CFG.runway.x1 + 160) continue;
    const s = 0.7 + rng() * 0.9;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI * 2);
    m4.compose(new THREE.Vector3(x, h + 9 * s, z), q, new THREE.Vector3(s, s, s));
    trees.setMatrixAt(ti, m4);
    m4.compose(new THREE.Vector3(x, h + 16 * s, z), q, new THREE.Vector3(s, s, s));
    treeTops.setMatrixAt(ti, m4);
    m4.compose(new THREE.Vector3(x, h + 2.5 * s, z), q, new THREE.Vector3(s, s, s));
    trunks.setMatrixAt(ti, m4);
    ti++;
  }
  trees.count = ti; treeTops.count = ti; trunks.count = ti;
  scene.add(trees); scene.add(treeTops); scene.add(trunks);

  // R6: rumpun foreground shot 1 — lereng bukit utara (0,-260) yang di
  // frame R5 masih mulus polos kini ditanami pohon + batu + semak.
  // rng lokal sendiri (seed 606) supaya urutan rng dunia tidak bergeser.
  const fgRng = mulberry32(606);
  const fgRockMat = new THREE.MeshLambertMaterial({ color: 0x7A746E });
  const fgBushMat = new THREE.MeshLambertMaterial({ color: 0x2E5B2A });
  const fgGroup = new THREE.Group();
  for (let i = 0; i < 26; i++) {
    const fx = -450 + fgRng() * 390, fz = -400 + fgRng() * 250;
    const fh = terrainH(fx, fz);
    if (fh < 6 || fh > 58) continue;
    const fs = 0.9 + fgRng() * 1.1;
    const fTrunk = new THREE.Mesh(trunkGeo, trunkMat);
    fTrunk.position.set(fx, fh + 2.5 * fs, fz); fTrunk.scale.setScalar(fs); fgGroup.add(fTrunk);
    const fLeaf = new THREE.Mesh(treeGeo, fgRng() < 0.5 ? leafMat : leafMat2);
    fLeaf.position.set(fx, fh + 9 * fs, fz); fLeaf.scale.setScalar(fs); fgGroup.add(fLeaf);
    const fTop = new THREE.Mesh(treeTopGeo, leafMat2);
    fTop.position.set(fx, fh + 16 * fs, fz); fTop.scale.setScalar(fs); fgGroup.add(fTop);
  }
  for (let i = 0; i < 12; i++) {
    const fx = -430 + fgRng() * 370, fz = -390 + fgRng() * 230;
    const fh = terrainH(fx, fz);
    if (fh < 6) continue;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(2.5 + fgRng() * 3, 0), fgRockMat);
    rock.position.set(fx, fh + 0.8, fz);
    rock.scale.set(1 + fgRng() * 0.5, 0.55 + fgRng() * 0.2, 1 + fgRng() * 0.5);
    rock.rotation.y = fgRng() * Math.PI * 2;
    fgGroup.add(rock);
  }
  for (let i = 0; i < 10; i++) {
    const fx = -420 + fgRng() * 360, fz = -380 + fgRng() * 220;
    const fh = terrainH(fx, fz);
    if (fh < 6) continue;
    const bush = new THREE.Mesh(new THREE.SphereGeometry(2 + fgRng() * 1.6, 7, 6), fgBushMat);
    bush.position.set(fx, fh + 0.9, fz); bush.scale.y = 0.6;
    fgGroup.add(bush);
  }
  scene.add(fgGroup); W.fgHill = fgGroup;

  // Desa kecil di sisi selatan landasan: rumah + jalan
  const wallCols = [0xE8DCC8, 0xF2E6D0, 0xD8E4E8, 0xE8C8B0];
  const roofCols = [0xB04A2E, 0x8A3A28, 0x4A6A8A, 0xC07830];
  for (let i = 0; i < 26; i++) {
    const x = -360 + rng() * 480, z = 150 + rng() * 190;
    const h = terrainH(x, z), w = 9 + rng() * 8, d = 8 + rng() * 7, ht = 6 + rng() * 4;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, ht, d),
      new THREE.MeshLambertMaterial({ color: wallCols[i % 4] }));
    wall.position.set(x, h + ht / 2, z); scene.add(wall);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.75, 4.5, 4),
      new THREE.MeshLambertMaterial({ color: roofCols[i % 4] }));
    roof.position.set(x, h + ht + 2.2, z); roof.rotation.y = Math.PI / 4; scene.add(roof);
  }
  // Jalan desa (strip abu-abu)
  const road = new THREE.Mesh(new THREE.PlaneGeometry(760, 9),
    new THREE.MeshLambertMaterial({ color: 0x5A5A60 }));
  road.rotation.x = -Math.PI / 2; road.position.set(0, terrainH(0, 130) + 0.3, 130);
  scene.add(road);

  // ---- Kota Arunika: grid jalan + gedung tinggi bervariasi + jendela menyala
  // Tekstur jendela (canvas, deterministik): fasad gelap + jendela hangat.
  const winCv = document.createElement('canvas'); winCv.width = 64; winCv.height = 128;
  const wc = winCv.getContext('2d');
  wc.fillStyle = '#3A4148'; wc.fillRect(0, 0, 64, 128);
  const winRng = mulberry32(777);
  for (let wy = 6; wy < 122; wy += 12) for (let wx = 5; wx < 58; wx += 10) {
    wc.fillStyle = winRng() < 0.55 ? '#FFC86A' : '#1E2A3A';
    wc.fillRect(wx, wy, 6, 8);
  }
  const winTex = new THREE.CanvasTexture(winCv);
  const cityMats = [0x8A929C, 0x7A8894, 0x9AA2AC].map(col =>
    new THREE.MeshLambertMaterial({ color: col, map: winTex }));
  const city = new THREE.Group();
  // Jalan grid kota (x 120..560, z 180..460).
  const streetMat = new THREE.MeshLambertMaterial({ color: 0x3A3E46 });
  for (const sz of [200, 280, 360, 440]) {
    const st = new THREE.Mesh(new THREE.PlaneGeometry(440, 10), streetMat);
    st.rotation.x = -Math.PI / 2; st.position.set(340, terrainH(340, sz) + 0.4, sz); city.add(st);
  }
  for (const sx of [200, 320, 440]) {
    const st = new THREE.Mesh(new THREE.PlaneGeometry(10, 280), streetMat);
    st.rotation.x = -Math.PI / 2; st.position.set(sx, terrainH(sx, 320) + 0.4, 320); city.add(st);
  }
  // Gedung: blok grid dengan tinggi bervariasi, beberapa menara tinggi.
  const towerSpots = [[240, 240, 52], [360, 240, 44], [300, 320, 58], [420, 320, 38]];
  let bi = 0;
  for (let gx = 0; gx < 6; gx++) for (let gz = 0; gz < 4; gz++) {
    const bx = 160 + gx * 72, bz = 210 + gz * 72;
    const isTower = towerSpots.some(([tx, tz]) => tx === bx + 80 || (Math.abs(tx - bx) < 40 && Math.abs(tz - bz) < 40));
    const bh = isTower ? 38 + winRng() * 20 : 10 + winRng() * 18;
    const bw = 22 + winRng() * 10, bd = 20 + winRng() * 10;
    const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), cityMats[bi % 3]);
    b.position.set(bx, terrainH(bx, bz) + bh / 2, bz); city.add(b);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(bw + 1, 1.5, bd + 1),
      new THREE.MeshLambertMaterial({ color: 0x2A2F36 }));
    roof.position.set(bx, terrainH(bx, bz) + bh + 0.7, bz); city.add(roof);
    bi++;
  }
  // Menara kembar kota (landmark tinggi dekat bandara).
  for (const [tx, tz, th] of towerSpots) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(26, th, 26), cityMats[bi % 3]);
    t.position.set(tx, terrainH(tx, tz) + th / 2, tz); city.add(t);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(4, 8, 4),
      new THREE.MeshBasicMaterial({ color: 0xFF2020 }));
    tip.position.set(tx, terrainH(tx, tz) + th + 4, tz); city.add(tip);
    bi++;
  }
  // Lampu jalan kota (titik hangat di persimpangan).
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xFFD9A0 });
  for (const lx of [200, 320, 440]) for (const lz of [200, 280, 360, 440]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 8, 5),
      new THREE.MeshLambertMaterial({ color: 0x2A2F36 }));
    pole.position.set(lx + 6, terrainH(lx, lz) + 4, lz + 6); city.add(pole);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(1.2, 6, 6), lampMat);
    bulb.position.set(lx + 6, terrainH(lx, lz) + 8.5, lz + 6); city.add(bulb);
  }
  scene.add(city); W.city = city;

  // ---- landasan RWY 09/27 (tekstur canvas: aspal, marka, angka 09 & 27)
  W.runway = buildRunway(scene);

  // ---- cincin misi 1 (8 cincin emas di jalur approach barat -> runway)
  W.rings = [];
  const ringPath = [
    [-1500, 130, -260], [-1180, 115, -140], [-880, 100, -40],
    [-640, 85, 60], [-480, 70, -20], [-380, 55, 40], [-300, 40, -30], [-240, 30, 10],
  ];
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xFFB020, transparent: true, opacity: 0.92 });
  const ringMatNext = new THREE.MeshBasicMaterial({ color: 0xFF5A20, transparent: true, opacity: 0.95 });
  ringPath.forEach((p, i) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(26, 2.2, 10, 40), i === 0 ? ringMatNext : ringMat);
    ring.rotation.y = Math.PI / 2; // Cincin menghadap arah terbang (+x): dari chase cam terbaca lingkaran penuh, bukan elips menyamping.
    ring.position.set(p[0], p[1], p[2]);
    scene.add(ring); W.rings.push(ring);
  });

  // ---- pos drop misi 2 (3 pos pegunungan + suar oranye)
  W.dropZones = [];
  const dz = [[-260, -640, 0], [760, -420, 1], [-900, -420, 2]];
  dz.forEach(([x, z, idx]) => {
    const y = terrainH(x, z);
    const grp = new THREE.Group();
    // R6: target drop diperbesar ~40% supaya terbaca dari udara (pad,
    // suar, tenda & gubuk ikut membesar — posisi & warna tetap).
    const pad = new THREE.Mesh(new THREE.CircleGeometry(22, 24),
      new THREE.MeshBasicMaterial({ color: 0xFF7A20, transparent: true, opacity: 0.75 }));
    pad.rotation.x = -Math.PI / 2; pad.position.y = 0.4; grp.add(pad);
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 34, 8),
      new THREE.MeshBasicMaterial({ color: 0xFFB020, transparent: true, opacity: 0.55 }));
    beacon.position.y = 17; grp.add(beacon);
    const tent = new THREE.Mesh(new THREE.ConeGeometry(8, 9, 6),
      new THREE.MeshLambertMaterial({ color: 0xC8502E }));
    tent.position.set(13, 4.5, 8); grp.add(tent);
    const hut = new THREE.Mesh(new THREE.BoxGeometry(12, 6, 9),
      new THREE.MeshLambertMaterial({ color: 0xD8C8A8 }));
    hut.position.set(-15, 3, -10); grp.add(hut);
    grp.position.set(x, y, z);
    scene.add(grp);
    W.dropZones.push({ x, z, y, group: grp, done: false, idx });
  });

  // ---- carrier CVN-07 Arunika (misi 3)
  W.carrier = buildCarrier(scene);

  // ---- hujan misi badai (Points, digerakkan di main.js)
  const rainN = 1600, rainPos = new Float32Array(rainN * 3);
  for (let i = 0; i < rainN; i++) {
    rainPos[i * 3] = (rng() - 0.5) * 260;
    rainPos[i * 3 + 1] = rng() * 120;
    rainPos[i * 3 + 2] = (rng() - 0.5) * 260;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  // Tekstur streak vertikal (bukan bintik bulat) agar terbaca sebagai hujan,
  // dimiringkan ~13° searah angin (misi badai wind 16 kt).
  const rainCv = document.createElement('canvas'); rainCv.width = 8; rainCv.height = 64;
  const rc = rainCv.getContext('2d');
  const rg = rc.createLinearGradient(0, 0, 0, 64);
  rg.addColorStop(0, 'rgba(255,255,255,0)'); rg.addColorStop(0.5, 'rgba(255,255,255,0.9)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  rc.save(); rc.translate(4, 32); rc.rotate(0.23); rc.translate(-4, -32);
  rc.fillStyle = rg; rc.fillRect(3, 0, 2, 64); rc.restore();
  W.rain = new THREE.Points(rainGeo, new THREE.PointsMaterial({
    color: 0xC8DCF0, size: 6, map: new THREE.CanvasTexture(rainCv),
    transparent: true, opacity: 0.85, sizeAttenuation: true, depthWrite: false }));
  W.rain.visible = false;
  // Grup hujan juga dimiringkan searah angin.
  W.rain.rotation.z = -0.18;
  scene.add(W.rain);
  W.lightning = new THREE.PointLight(0xC8D8FF, 0, 900);
  W.lightning.position.set(0, 300, 0);
  scene.add(W.lightning);
  // Bolt kilat BERCABANG (R5): kanal utama zigzag lebar + 2 cabang —
  // sebelumnya garis tipis nyaris vertikal yang terbaca seperti goresan.
  // Offset literal (bukan rng) agar urutan rng dunia tidak bergeser.
  const boltMat = new THREE.LineBasicMaterial({ color: 0xEAF2FF, transparent: true, opacity: 0.95 });
  const boltBranchMat = new THREE.LineBasicMaterial({ color: 0xC8DCFF, transparent: true, opacity: 0.85 });
  function boltLine(pts, mat) {
    return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(p => new THREE.Vector3(p[0], p[1], p[2]))), mat);
  }
  W.bolt = new THREE.Group();
  // Kanal utama: 13 titik, y 520 → 110, zigzag lateral ±80.
  W.bolt.add(boltLine([
    [0, 520, 0], [-58, 486, 6], [44, 452, -8], [-82, 418, 4], [30, 384, -6],
    [-64, 350, 10], [78, 316, -4], [-40, 282, 8], [66, 248, -6], [-28, 214, 4],
    [52, 180, -8], [-18, 146, 6], [8, 110, 0],
  ], boltMat));
  // Cabang 1: bercabang di titik ke-5 (30,384), menjalar ke kanan-bawah.
  W.bolt.add(boltLine([
    [30, 384, -6], [86, 352, 0], [52, 318, 6], [118, 284, -2], [96, 246, 4],
  ], boltBranchMat));
  // Cabang 2: bercabang di titik ke-9 (66,248), menjalar ke kiri-bawah.
  W.bolt.add(boltLine([
    [66, 248, -6], [6, 218, 0], [-52, 190, 6], [-24, 158, -2],
  ], boltBranchMat));
  // Glow kecil di titik cabang utama (anak grup, ikut posisi grup).
  const forkGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture('rgba(230,240,255,0.9)', 'rgba(230,240,255,0)'), transparent: true, opacity: 0.6, depthWrite: false }));
  forkGlow.scale.set(70, 70, 1);
  forkGlow.position.set(30, 384, -6);
  W.bolt.add(forkGlow);
  W.bolt.visible = false;
  scene.add(W.bolt);
  W.boltGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture('rgba(230,240,255,0.9)', 'rgba(230,240,255,0)'), transparent: true, opacity: 0.75, depthWrite: false }));
  W.boltGlow.scale.set(110, 110, 1);
  W.boltGlow.visible = false;
  scene.add(W.boltGlow);

  // ---- pegunungan jauh PBR: tekstur prosedural deterministik (albedo +
  // roughness + bump) + displacement ridge — bukan kerucut polos. ----
  function mnoise(x, z, s) {
    return Math.sin(x * 0.021 + s) * Math.sin(z * 0.017 - s * 1.3)
      + 0.5 * Math.sin(x * 0.043 - s * 0.7) * Math.sin(z * 0.038 + s)
      + 0.25 * Math.sin(x * 0.091 + s * 2.1) * Math.sin(z * 0.083 - s);
  }
  // Tekstur gunung (canvas, seed tetap): atas canvas (v=1) = puncak salju.
  function mountainTextures(seed) {
    const r = mulberry32(seed);
    const A = document.createElement('canvas'); A.width = 512; A.height = 512;
    const a = A.getContext('2d');
    const bands = [
      [0, 112, '#E9EEF3', '#C9D6E2'],   // salju puncak
      [112, 205, '#8A7A6E', '#6E5A4E'], // scree transisi
      [205, 435, '#7A6A5E', '#5A4A42'], // batu berstrata
      [435, 512, '#4E6B34', '#3A5230'], // vegetasi kaki
    ];
    for (const [y0, y1, c1, c2] of bands) {
      const g = a.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, c1); g.addColorStop(1, c2);
      a.fillStyle = g; a.fillRect(0, y0, 512, y1 - y0);
    }
    // Batas salju ber-noise: tambal salju & singkapan batu (bukan garis lurus).
    for (let i = 0; i < 260; i++) {
      const x = r() * 512, y = 92 + r() * 55, w = 6 + r() * 26, h = 4 + r() * 12;
      a.fillStyle = r() < 0.55 ? 'rgba(233,238,243,0.85)' : 'rgba(90,74,66,0.8)';
      a.beginPath(); a.ellipse(x, y, w, h, 0, 0, Math.PI * 2); a.fill();
    }
    // Strata batu: garis horizontal bergelombang.
    a.lineWidth = 3;
    for (let y = 220; y < 430; y += 14 + r() * 10) {
      a.strokeStyle = r() < 0.5 ? 'rgba(60,48,40,0.5)' : 'rgba(150,134,118,0.45)';
      a.beginPath();
      for (let x = 0; x <= 512; x += 16) a.lineTo(x, y + Math.sin(x * 0.03 + y) * 4);
      a.stroke();
    }
    // Alur vertikal (jurang) + bintik scree di zona batu.
    for (let i = 0; i < 90; i++) {
      const x = r() * 512, y0 = 205 + r() * 200, len = 30 + r() * 90;
      a.strokeStyle = 'rgba(52,42,36,0.4)'; a.lineWidth = 2 + r() * 3;
      a.beginPath(); a.moveTo(x, y0); a.lineTo(x + (r() - 0.5) * 12, y0 + len); a.stroke();
    }
    for (let i = 0; i < 5200; i++) {
      const x = r() * 512, y = 200 + r() * 312;
      a.fillStyle = r() < 0.5 ? 'rgba(40,32,26,0.35)' : 'rgba(190,175,155,0.3)';
      a.fillRect(x, y, 2, 2);
    }
    // Vegetasi kaki: bintik hijau gelap/terang.
    for (let i = 0; i < 900; i++) {
      const x = r() * 512, y = 435 + r() * 77;
      a.fillStyle = r() < 0.5 ? 'rgba(28,60,26,0.5)' : 'rgba(110,140,70,0.45)';
      a.fillRect(x, y, 3, 3);
    }
    const alb = new THREE.CanvasTexture(A);
    // RoughnessMap: salju lebih halus (gelap), batu kasar (terang).
    const R = document.createElement('canvas'); R.width = 256; R.height = 256;
    const rc2 = R.getContext('2d');
    rc2.fillStyle = '#E8E8E8'; rc2.fillRect(0, 0, 256, 256);
    rc2.fillStyle = '#9A9A9A'; rc2.fillRect(0, 0, 256, 56);
    for (let i = 0; i < 500; i++) {
      rc2.fillStyle = r() < 0.5 ? 'rgba(120,120,120,0.5)' : 'rgba(255,255,255,0.4)';
      rc2.fillRect(r() * 256, r() * 256, 3, 3);
    }
    const rgh = new THREE.CanvasTexture(R);
    // BumpMap: alur vertikal + noise (relief).
    const B = document.createElement('canvas'); B.width = 256; B.height = 256;
    const b = B.getContext('2d');
    b.fillStyle = '#808080'; b.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 140; i++) {
      const x = r() * 256, y0 = r() * 200, len = 30 + r() * 90;
      b.strokeStyle = r() < 0.5 ? 'rgba(40,40,40,0.6)' : 'rgba(200,200,200,0.6)';
      b.lineWidth = 1 + r() * 3;
      b.beginPath(); b.moveTo(x, y0); b.lineTo(x + (r() - 0.5) * 8, y0 + len); b.stroke();
    }
    for (let i = 0; i < 1500; i++) {
      b.fillStyle = r() < 0.5 ? 'rgba(60,60,60,0.5)' : 'rgba(190,190,190,0.5)';
      b.fillRect(r() * 256, r() * 256, 2, 2);
    }
    const bmp = new THREE.CanvasTexture(B);
    return new THREE.MeshStandardMaterial({ map: alb, roughnessMap: rgh, bumpMap: bmp, bumpScale: 5, roughness: 1, metalness: 0 });
  }
  const mtnMats = [mountainTextures(1101), mountainTextures(2202), mountainTextures(3303), mountainTextures(4404)];
  const mtnDefs = [
    [0, 2700, 620, 520], [900, 2500, 700, 620], [1900, 1800, 560, 480],
    [2600, 600, 500, 560], [2700, -700, 440, 500], [2200, -1900, 540, 640],
    [1100, -2600, 620, 540], [-200, -2800, 680, 600], [-1400, -2400, 600, 520],
    [-2500, -1300, 660, 580], [-2800, 100, 590, 500], [-2600, 1400, 640, 560],
    [-1700, 2400, 600, 520], [1500, 2600, 560, 480],
  ];
  function buildMountainMesh(mx, mz, mh, mr, seed) {
    // RIDGELINE asli (BufferGeometry custom, bukan kerucut): punggung
    // memanjang (sumbu X lokal) dengan 3-5 puncak bergerigi yang tingginya
    // bervariasi, lereng asimetris (satu sisi curam, satu landai), crest
    // ber-noise + alur jurang, warna vertex strata + snow cap di atas
    // snowline ber-noise. Tekstur PBR canvas mountainTextures dipakai lagi
    // (UV v = fraksi ketinggian, seperti sebelumnya).
    const r = mulberry32(Math.floor(seed * 1000) + 1107);
    const p1 = r() * 6.28, p2 = r() * 6.28, p3 = r() * 6.28, p4 = r() * 6.28;
    const nPeaks = 3 + Math.floor(r() * 3);
    const pkT = [], pkH = [];
    const mid = Math.floor(nPeaks / 2);
    for (let k = 0; k < nPeaks; k++) {
      pkT.push((k + 0.5) / nPeaks + (r() - 0.5) * 0.09);
      // R6: puncak samping hampir setinggi puncak tengah di SEMUA sisi
      // (R5 hanya selatan) — siluet multi-puncak terbaca dari timur juga.
      pkH.push(k === mid ? 1 : 0.78 + r() * 0.2);
    }
    function crestAt(u) {
      let h;
      if (u <= pkT[0]) h = pkH[0];
      else if (u >= pkT[nPeaks - 1]) h = pkH[nPeaks - 1];
      else {
        let k = 0;
        while (k < nPeaks - 2 && u > pkT[k + 1]) k++;
        const t = clamp((u - pkT[k]) / (pkT[k + 1] - pkT[k]), 0, 1);
        const s = t * t * (3 - 2 * t);
        h = pkH[k] * (1 - s) + pkH[k + 1] * s;
      }
      // Ujung punggung meruncing (nose), bukan dinding tegak.
      const edge = clamp(Math.min(u, 1 - u) / 0.14, 0, 1);
      const taper = 0.3 + 0.7 * (edge * edge * (3 - 2 * edge));
      // Gerigi crest: 3 harmonik noise deterministik. R6: gerigi kuat
      // 2.6x di SEMUA gunung (R5 hanya selatan) — puncak kiri shot 1 yang
      // masih halus kini bergerigi juga.
      const jag = 2.6;
      const nz = jag * (0.05 * Math.sin(u * 23.7 + p1) + 0.03 * Math.sin(u * 47.3 + p2) + 0.02 * Math.sin(u * 11.1 + p3));
      return Math.max(0.05, h * taper + nz) * mh;
    }
    const NX = 56, NZ = 16;
    const L = mr * 2.3; // panjang punggung ~ diameter kerucut lama
    const posArr = [], uvArr = [], colArr = [], idx = [];
    for (let i = 0; i <= NX; i++) {
      const u = i / NX;
      const crest = crestAt(u);
      const wHalf = mr * 0.55 * (0.8 + 0.25 * Math.sin(u * 17.3 + p2) + 0.12 * Math.sin(u * 31.7 + p4));
      for (let j = 0; j <= NZ; j++) {
        const v = j / NZ;
        const d = Math.abs(v - 0.5) * 2; // 0 di crest, 1 di tepi dasar
        const steep = v < 0.5 ? 0.85 : 1.5; // lereng asimetris
        let prof = Math.pow(1 - d, steep);
        // Alur jurang vertikal: lekuk halus mengikuti lereng.
        const gully = 0.10 * Math.abs(Math.sin(u * 41.0 + p1 + v * 6.0)) * Math.sin(Math.PI * Math.min(d * 1.4, 1));
        prof *= (1 - gully);
        const y = crest * prof;
        posArr.push((u - 0.5) * L, y, (v - 0.5) * 2 * wHalf);
        uvArr.push(u, clamp(y / mh, 0, 1));
        // Warna vertex: strata batu + snow cap di atas snowline ber-noise.
        const t = y / mh;
        const snowline = 0.58 + 0.07 * Math.sin(u * 21.0 + p4) + 0.04 * Math.sin(v * 19.0 + p3);
        const patch = Math.sin(u * 33.0 + p2) * Math.sin(v * 23.0 + p1);
        let cr, cg, cb;
        if (t > snowline + 0.03 || (t > snowline - 0.03 && patch > 0.25)) { cr = 0.96; cg = 0.98; cb = 1.0; }
        else if (t < snowline - 0.05) {
          const strata = 0.82 + 0.10 * Math.sin(y * 0.22 + u * 9.0);
          cr = strata; cg = strata * 0.94; cb = strata * 0.88;
        } else { const b = 0.5 + 0.5 * patch; cr = 0.88 + 0.08 * b; cg = 0.88 + 0.08 * b; cb = 0.88 + 0.06 * b; }
        colArr.push(cr, cg, cb);
      }
    }
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
      const a = i * (NZ + 1) + j, b = (i + 1) * (NZ + 1) + j;
      const c = (i + 1) * (NZ + 1) + j + 1, d = i * (NZ + 1) + j + 1;
      idx.push(a, b, d, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = mtnMats[Math.abs(Math.floor(seed)) % 4].clone();
    mat.vertexColors = true;
    const mesh = new THREE.Mesh(geo, mat);
    // R6: SEMUA punggung berorientasi utara-selatan (dulu hanya selatan):
    // dari sudut end-on timur pun profil multi-puncak terbaca, bukan
    // satu kerucut — berlaku untuk gunung kiri shot 1 juga.
    const angle = Math.PI / 2 + (r() - 0.5) * 0.3;
    mesh.rotation.y = angle;
    mesh.userData.ridgeAngle = angle;
    mesh.position.set(mx, -30, mz);
    return mesh;
  }
  W.mountains = [];
  mtnDefs.forEach(([mx, mz, mh, mr], i) => {
    const ridge = buildMountainMesh(mx, mz, mh, mr, i * 1.31 + 0.7);
    scene.add(ridge); W.mountains.push(ridge);
    // Sub-puncak: ridge kecil di sepanjang garis punggung utama (memanjang
    // ke kedua ujung nose), sejajar sumbu punggung, bukan kerucut pendamping.
    const a = ridge.userData.ridgeAngle;
    const dx = Math.cos(a), dz = -Math.sin(a);
    const sub1 = buildMountainMesh(mx + dx * mr * 0.85, mz + dz * mr * 0.85, mh * 0.6, mr * 0.5, i * 2.17 + 1.3);
    sub1.rotation.y = a + (rng() - 0.5) * 0.3;
    scene.add(sub1); W.mountains.push(sub1);
    const sub2 = buildMountainMesh(mx - dx * mr * 0.85, mz - dz * mr * 0.85, mh * 0.5, mr * 0.45, i * 1.71 + 2.9);
    sub2.rotation.y = a + (rng() - 0.5) * 0.3;
    scene.add(sub2); W.mountains.push(sub2);
  });

  // ---- bandara RWY 09 (sisi selatan runway, z 80–140, x -100..200) ----
  const airport = new THREE.Group();
  const termMat = new THREE.MeshLambertMaterial({ color: 0xD8DCE2 });
  const glassMat = new THREE.MeshPhongMaterial({ color: 0x2A4A6A, shininess: 120, specular: 0xAAD4FF });
  const hangarMat = new THREE.MeshLambertMaterial({ color: 0x8A949E });
  // Terminal besar: box + pita kaca + jendela menyala + atap + sayap kedua.
  const terminal = new THREE.Mesh(new THREE.BoxGeometry(120, 18, 30), termMat);
  terminal.position.set(40, terrainH(40, 115) + 9, 115); airport.add(terminal);
  const termGlass = new THREE.Mesh(new THREE.BoxGeometry(120, 7, 1), glassMat);
  termGlass.position.set(40, terrainH(40, 115) + 10, 99.5); airport.add(termGlass);
  const winLit = new THREE.MeshBasicMaterial({ color: 0xFFC86A });
  for (let w = 0; w < 14; w++) {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 3.5), winLit);
    win.position.set(-16 + w * 8, terrainH(40, 115) + 10, 99.0); airport.add(win);
  }
  const termRoof = new THREE.Mesh(new THREE.BoxGeometry(126, 2, 34), new THREE.MeshLambertMaterial({ color: 0x4A5A6A }));
  termRoof.position.set(40, terrainH(40, 115) + 19, 115); airport.add(termRoof);
  const wing2 = new THREE.Mesh(new THREE.BoxGeometry(52, 12, 24), termMat);
  wing2.position.set(-70, terrainH(-70, 118) + 6, 118); airport.add(wing2);
  const wing2Glass = new THREE.Mesh(new THREE.BoxGeometry(52, 4, 1), glassMat);
  wing2Glass.position.set(-70, terrainH(-70, 118) + 7, 105.5); airport.add(wing2Glass);
  // 3 hangar besar: box + pintu besar gelap menghadap runway (utara).
  for (const [hx, hw] of [[-140, 44], [150, 44], [215, 40]]) {
    const hangar = new THREE.Mesh(new THREE.BoxGeometry(hw, 20, 30), hangarMat);
    hangar.position.set(hx, terrainH(hx, 122) + 10, 122); airport.add(hangar);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(hw - 6, 15),
      new THREE.MeshLambertMaterial({ color: 0x2A3138 }));
    door.position.set(hx, terrainH(hx, 122) + 7.5, 106.5); airport.add(door);
  }
  // Menara kontrol: silinder tinggi + kabin kaca + beacon merah.
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(4, 6, 44, 10),
    new THREE.MeshLambertMaterial({ color: 0xC8CCD2 }));
  tower.position.set(110, terrainH(110, 95) + 22, 95); airport.add(tower);
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(9, 6, 7, 8), glassMat);
  cab.position.set(110, terrainH(110, 95) + 47, 95); airport.add(cab);
  const cabLit = new THREE.Mesh(new THREE.CylinderGeometry(9.1, 9.1, 2.5, 8), winLit);
  cabLit.position.set(110, terrainH(110, 95) + 47, 95); airport.add(cabLit);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xFF2020 }));
  beacon.position.set(110, terrainH(110, 95) + 52, 95); airport.add(beacon);
  // Antena radar di puncak menara kontrol.
  const towerAntenna = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 10, 6),
    new THREE.MeshLambertMaterial({ color: 0x2A2F36 }));
  towerAntenna.position.set(110, terrainH(110, 95) + 57, 95); airport.add(towerAntenna);
  const towerBar = new THREE.Mesh(new THREE.BoxGeometry(12, 0.8, 1),
    new THREE.MeshLambertMaterial({ color: 0xC8CCD2 }));
  towerBar.position.set(110, terrainH(110, 95) + 62, 95); towerBar.rotation.y = 0.5; airport.add(towerBar);
  // Papan nama terminal "ARUNIKA" di fasad utara (menghadap runway).
  const signCv = document.createElement('canvas'); signCv.width = 512; signCv.height = 64;
  const sg2 = signCv.getContext('2d');
  sg2.fillStyle = '#1E3A5A'; sg2.fillRect(0, 0, 512, 64);
  sg2.fillStyle = '#FFD76A'; sg2.font = 'bold 40px sans-serif'; sg2.textAlign = 'center'; sg2.textBaseline = 'middle';
  sg2.fillText('ARUNIKA  ✈  TERMINAL 1', 256, 34);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(72, 9),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(signCv) }));
  sign.position.set(40, terrainH(40, 115) + 14.5, 98.9); airport.add(sign); // Di depan kaca (z 99.0), di bawah atap.
  // Jet bridge: 2 lengan dari terminal ke apron + unit AC atap.
  for (const [jx, jz] of [[-10, 90], [80, 90]]) {
    const jb = new THREE.Mesh(new THREE.BoxGeometry(5, 4, 20),
      new THREE.MeshLambertMaterial({ color: 0xC8CCD2 }));
    jb.position.set(jx, terrainH(jx, jz) + 8, jz); airport.add(jb);
    const jbHead = new THREE.Mesh(new THREE.BoxGeometry(7, 5, 6),
      new THREE.MeshLambertMaterial({ color: 0x9AA2AC }));
    jbHead.position.set(jx, terrainH(jx, jz) + 8, jz - 11); airport.add(jbHead);
  }
  for (const [ax, az] of [[0, 108], [40, 122], [80, 108]]) {
    const ac = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 6),
      new THREE.MeshLambertMaterial({ color: 0x6A7076 }));
    ac.position.set(ax, terrainH(40, 115) + 21.5, az); airport.add(ac);
  }
  // Truk bahan bakar + 2 gerobak bagasi di apron.
  const truck = new THREE.Group();
  const truckCab = new THREE.Mesh(new THREE.BoxGeometry(3, 2.6, 2.4),
    new THREE.MeshLambertMaterial({ color: 0xF2F2F2 }));
  truckCab.position.set(3.5, 1.6, 0); truck.add(truckCab);
  const truckTank = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 5, 10),
    new THREE.MeshLambertMaterial({ color: 0xE8B04A }));
  truckTank.rotation.z = Math.PI / 2; truckTank.position.set(-1.5, 1.6, 0); truck.add(truckTank);
  truck.position.set(-30, terrainH(-30, 62) + 0.5, 62); truck.rotation.y = 0.5; airport.add(truck);
  for (const [cx, cz] of [[95, 68], [105, 68]]) {
    const cart = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 2.4),
      new THREE.MeshLambertMaterial({ color: 0x2A6AB8 }));
    cart.position.set(cx, terrainH(cx, cz) + 1.2, cz); airport.add(cart);
  }
  // Apron beton besar di depan terminal + taxiway lebar ke runway.
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(280, 90),
    new THREE.MeshLambertMaterial({ color: 0x6A6E75 }));
  apron.rotation.x = -Math.PI / 2; apron.position.set(40, terrainH(40, 90) + 0.4, 90); airport.add(apron);
  const taxi = new THREE.Mesh(new THREE.PlaneGeometry(90, 70),
    new THREE.MeshLambertMaterial({ color: 0x3A3E46 }));
  taxi.rotation.x = -Math.PI / 2; taxi.position.set(40, terrainH(40, 55) + 0.5, 55); airport.add(taxi);
  // Garis tengah taxiway (kuning) apron → runway.
  const taxiLineMat = new THREE.MeshBasicMaterial({ color: 0xE8B020 });
  for (let tz = 30; tz <= 85; tz += 12) {
    const tl = new THREE.Mesh(new THREE.PlaneGeometry(2, 7), taxiLineMat);
    tl.rotation.x = -Math.PI / 2; tl.position.set(40, terrainH(40, tz) + 0.8, tz); airport.add(tl);
  }
  // Pesawat parkir di apron: 3 siluet Su-35 kecil (badan + sayap + ekor).
  function buildParkedJet(px, pz, rot) {
    const jet = new THREE.Group();
    const jm = new THREE.MeshLambertMaterial({ color: 0x9AA5B1 });
    const jd = new THREE.MeshLambertMaterial({ color: 0x2E3842 });
    const fus = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.9, 8, 10), jm);
    fus.rotation.x = Math.PI / 2; fus.position.y = 1.4; jet.add(fus);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(1.1, 3, 10), jm);
    nose.rotation.x = Math.PI / 2; nose.position.set(0, 1.4, 5.5); jet.add(nose);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(11, 0.3, 3), jm);
    wing.position.set(0, 1.2, -0.5); jet.add(wing);
    for (const s of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.2, 1.8), jd);
      fin.position.set(s * 1.2, 2.6, -3.6); fin.rotation.z = -s * 0.25; jet.add(fin);
    }
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8),
      new THREE.MeshPhongMaterial({ color: 0x0E1A26, shininess: 160 }));
    canopy.scale.set(0.9, 0.6, 2); canopy.position.set(0, 2.2, 2); jet.add(canopy);
    jet.position.set(px, terrainH(px, pz) + 0.5, pz);
    jet.rotation.y = rot;
    airport.add(jet);
  }
  buildParkedJet(-10, 78, 0.4);
  buildParkedJet(55, 88, -0.3);
  buildParkedJet(105, 74, 1.2);
  // Windsock: tiang + kerucut oranye-putih.
  const sockPole = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 12, 6),
    new THREE.MeshLambertMaterial({ color: 0xE8E8E8 }));
  sockPole.position.set(-60, terrainH(-60, 80) + 6, 80); airport.add(sockPole);
  const sock = new THREE.Mesh(new THREE.ConeGeometry(1.6, 6, 8),
    new THREE.MeshLambertMaterial({ color: 0xFF7A20 }));
  sock.rotation.z = Math.PI / 2; sock.position.set(-56, terrainH(-60, 80) + 11, 80); airport.add(sock);
  scene.add(airport); W.airport = airport;

  // ---- perkebunan & sawah: petak hijau/kuning berselang di dataran desa
  const fieldCols = [0x5A9A3A, 0xC8B84A, 0x3E8A4A, 0xD8C86A];
  const fields = new THREE.Group();
  for (let r = 0; r < 3; r++) for (let cIdx = 0; cIdx < 5; cIdx++) {
    const fx = -200 + cIdx * 62, fz = 210 + r * 52;
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(56, 44),
      new THREE.MeshLambertMaterial({ color: fieldCols[(r + cIdx) % 4] }));
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(fx, terrainH(fx, fz) + 0.6, fz);
    fields.add(patch);
    // Baris tanaman: strip gelap tipis di atas petak.
    for (let k = -2; k <= 2; k++) {
      const row = new THREE.Mesh(new THREE.PlaneGeometry(52, 1.6),
        new THREE.MeshLambertMaterial({ color: 0x2E6B2A }));
      row.rotation.x = -Math.PI / 2;
      row.position.set(fx, terrainH(fx, fz) + 0.9, fz + k * 8);
      fields.add(row);
    }
  }
  scene.add(fields); W.fields = fields;

  // ---- pulau lepas pantai: bukit ber-noise + vertex color alami (pasir /
  // rumput / batu), pohon bervariasi, batu pantai — bukan kerucut polos.
  W.islands = [];
  const islSand = new THREE.Color(0xD9C08A), islGrass = new THREE.Color(0x4E8A3C),
        islForest = new THREE.Color(0x2E6B2A), islRock = new THREE.Color(0x8A7A72),
        islTmp = new THREE.Color();
  for (const [ix, iz, ir] of [[2200, -100, 260], [-2300, 800, 300], [2300, 1100, 240]]) {
    const isl = new THREE.Group();
    const sandGeo = new THREE.CylinderGeometry(ir, ir * 1.15, 6, 24);
    const sp = sandGeo.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const sx = sp.getX(i), sz = sp.getZ(i);
      if (Math.hypot(sx, sz) > ir * 0.5) {
        const k = 1 + 0.08 * Math.sin(Math.atan2(sz, sx) * 5 + ix * 0.01);
        sp.setX(i, sx * k); sp.setZ(i, sz * k);
      }
    }
    sandGeo.computeVertexNormals();
    const sand = new THREE.Mesh(sandGeo, new THREE.MeshLambertMaterial({ color: 0xD9C08A }));
    sand.position.y = 1; isl.add(sand);
    const hillGeo = new THREE.ConeGeometry(ir * 0.82, 26, 24, 4);
    const hp = hillGeo.attributes.position, hcols = new Float32Array(hp.count * 3);
    for (let i = 0; i < hp.count; i++) {
      const hx = hp.getX(i), hy = hp.getY(i), hz = hp.getZ(i);
      const ht = (hy + 13) / 26;
      const hrr = Math.hypot(hx, hz);
      if (hrr > 0.01) {
        const hk = 1 + 0.14 * Math.sin(Math.atan2(hz, hx) * 4 + ix * 0.02) * Math.sin(Math.PI * ht);
        hp.setX(i, hx * hk); hp.setZ(i, hz * hk);
      }
      const hn = Math.sin(hx * 0.05 + ix) * Math.sin(hz * 0.04 - iz);
      if (ht < 0.2) islTmp.copy(islSand).lerp(islGrass, ht / 0.2);
      else if (ht < 0.75) islTmp.copy(islGrass).lerp(islForest, (hn * 0.5 + 0.5) * 0.7);
      else islTmp.copy(islForest).lerp(islRock, (ht - 0.75) / 0.25);
      hcols[i * 3] = islTmp.r; hcols[i * 3 + 1] = islTmp.g; hcols[i * 3 + 2] = islTmp.b;
    }
    hillGeo.setAttribute('color', new THREE.BufferAttribute(hcols, 3));
    hillGeo.computeVertexNormals();
    const grass = new THREE.Mesh(hillGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    grass.position.y = 14; isl.add(grass);
    for (let t = 0; t < 9; t++) {
      const a = t * 0.72 + ix * 0.01, rr2 = ir * (0.25 + (t % 3) * 0.12);
      const ts = 0.8 + (t % 4) * 0.25;
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.4, 6, 5), trunkMat);
      tr.position.set(Math.cos(a) * rr2, 24, Math.sin(a) * rr2); tr.scale.setScalar(ts); isl.add(tr);
      const cr = new THREE.Mesh(new THREE.ConeGeometry(5, 12, 6), leafMat);
      cr.position.set(Math.cos(a) * rr2, 32 * ts, Math.sin(a) * rr2); cr.scale.setScalar(ts); isl.add(cr);
    }
    for (let b = 0; b < 3; b++) {
      const a = b * 2.1 + 0.5, rr3 = ir * 0.95;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(6 + b * 2, 0),
        new THREE.MeshLambertMaterial({ color: 0x8A7A72 }));
      rock.position.set(Math.cos(a) * rr3, 2, Math.sin(a) * rr3);
      rock.scale.y = 0.6; isl.add(rock);
    }
    isl.position.set(ix, 0, iz);
    scene.add(isl); W.islands.push(isl);
  }

  // ---- jembatan cable-stayed Selat Timur: darat (1500,-100) → pulau
  // (2200,-100). Dek y≈18 di atas air, tiang sampai ke air (y≈-2),
  // ujung menapak di darat via ramp miring. Terlihat dari shot 1.
  const bridge = new THREE.Group();
  const deckMat = new THREE.MeshLambertMaterial({ color: 0x8A929C });
  const towerMat = new THREE.MeshLambertMaterial({ color: 0xE8542E }); // Oranye landmark: tembus kabut golden-hour.
  const deck = new THREE.Mesh(new THREE.BoxGeometry(700, 4, 16), deckMat);
  deck.position.set(1850, 18, -100); bridge.add(deck);
  for (const dz of [-7.5, 7.5]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(700, 1.2, 0.6),
      new THREE.MeshLambertMaterial({ color: 0xFFB020 }));
    rail.position.set(1850, 20.5, -100 + dz); bridge.add(rail);
  }
  // Lampu tepi dek jembatan (terbaca dari shot 1).
  const bLampMat = new THREE.MeshBasicMaterial({ color: 0xFFE8A0 });
  for (let lx = 1520; lx <= 2180; lx += 82) {
    for (const dz of [-7.5, 7.5]) {
      const bl = new THREE.Mesh(new THREE.SphereGeometry(1.3, 6, 6), bLampMat);
      bl.position.set(lx, 20.8, -100 + dz); bridge.add(bl);
    }
  }
  // Menara + kabel.
  function strutBetween(a, b, r, mat) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), mat);
    m.position.copy(a).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    bridge.add(m);
  }
  for (const tx of [1700, 2000]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(10, 130, 10), towerMat);
    tower.position.set(tx, 63, -100); bridge.add(tower);
    const topBand = new THREE.Mesh(new THREE.BoxGeometry(10.6, 10, 10.6),
      new THREE.MeshLambertMaterial({ color: 0xF2F2F2 }));
    topBand.position.set(tx, 122, -100); bridge.add(topBand);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 22), towerMat);
    beam.position.set(tx, 92, -100); bridge.add(beam);
    const navLight = new THREE.Mesh(new THREE.SphereGeometry(2.4, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xFF2020 }));
    navLight.position.set(tx, 130, -100); bridge.add(navLight);
    for (const dx of [-120, -60, 60, 120]) {
      strutBetween(new THREE.Vector3(tx, 122, -100), new THREE.Vector3(tx + dx, 20, -100), 0.6,
        new THREE.MeshLambertMaterial({ color: 0xD8DCE2 }));
    }
  }
  // Tiang penyangga ke air (y -2 → 17).
  for (const px of [1600, 1800, 1900, 2100]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(8, 20, 10),
      new THREE.MeshLambertMaterial({ color: 0x6A7076 }));
    pier.position.set(px, 7.5, -100); bridge.add(pier);
  }
  // Ramp ujung: darat barat (h≈0.5) naik ke dek, dan turun ke pulau.
  const rampW = new THREE.Mesh(new THREE.BoxGeometry(95, 2, 14), deckMat);
  rampW.position.set(1515, 9.5, -100); rampW.rotation.z = 0.19; bridge.add(rampW);
  const rampE = new THREE.Mesh(new THREE.BoxGeometry(95, 2, 14), deckMat);
  rampE.position.set(2185, 11, -100); rampE.rotation.z = -0.14; bridge.add(rampE);
  scene.add(bridge); W.bridge = bridge;

  // Jembatan kedua (jalan raya) di lembah selatan runway — terbaca jelas
  // di shot 1: dek y≈24 membentang timur-barat x 80..520 di z≈480,
  // tiang turun sampai terrain (terrainH dihitung per tiang).
  const bridge2 = new THREE.Group();
  const deck2 = new THREE.Mesh(new THREE.BoxGeometry(440, 2.5, 12), deckMat);
  deck2.position.set(300, 24, 480); bridge2.add(deck2);
  for (const dz of [-5.5, 5.5]) {
    const rail2 = new THREE.Mesh(new THREE.BoxGeometry(440, 1.1, 0.5),
      new THREE.MeshLambertMaterial({ color: 0xFFB020 }));
    rail2.position.set(300, 25.8, 480 + dz); bridge2.add(rail2);
  }
  for (const px of [140, 260, 380, 480]) {
    const gy = terrainH(px, 480);
    const pier2 = new THREE.Mesh(new THREE.BoxGeometry(7, 24 - gy + 2, 9),
      new THREE.MeshLambertMaterial({ color: 0x6A7076 }));
    pier2.position.set(px, (24 + gy) / 2 - 1, 480); bridge2.add(pier2);
  }
  for (const [rx, rz] of [[60, 480], [540, 480]]) {
    const ramp2 = new THREE.Mesh(new THREE.BoxGeometry(70, 2, 12), deckMat);
    ramp2.position.set(rx, 13, rz); ramp2.rotation.z = rx < 300 ? 0.3 : -0.3; bridge2.add(ramp2);
  }
  scene.add(bridge2); W.bridge2 = bridge2;

  // ---- kapal laut: 1 kapal besar di selat + perahu kecil
  W.ships = [];
  function buildShip(x, z, s, big) {
    const sh = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(46 * s, 6 * s, 12 * s),
      new THREE.MeshLambertMaterial({ color: big ? 0x8A2A2A : 0xE8E8E8 }));
    hull.position.y = 2 * s; sh.add(hull);
    const bow = new THREE.Mesh(new THREE.ConeGeometry(6 * s, 14 * s, 4),
      new THREE.MeshLambertMaterial({ color: big ? 0x8A2A2A : 0xE8E8E8 }));
    bow.rotation.z = -Math.PI / 2; bow.rotation.y = Math.PI / 4;
    bow.position.set(30 * s, 2 * s, 0); sh.add(bow);
    const sup = new THREE.Mesh(new THREE.BoxGeometry(12 * s, 8 * s, 9 * s),
      new THREE.MeshLambertMaterial({ color: 0xF2F2F2 }));
    sup.position.set(-8 * s, 8 * s, 0); sh.add(sup);
    if (big) {
      const contCols = [0x2A6AB8, 0xC86A2A, 0x3A8A4A, 0xB82A4A];
      for (let i = 0; i < 4; i++) {
        const cont = new THREE.Mesh(new THREE.BoxGeometry(7 * s, 4 * s, 10 * s),
          new THREE.MeshLambertMaterial({ color: contCols[i] }));
        cont.position.set((2 + i * 8) * s, 7 * s, 0); sh.add(cont);
      }
    }
    sh.position.set(x, 0, z);
    sh.rotation.y = 0.5;
    scene.add(sh); W.ships.push(sh);
    return sh;
  }
  buildShip(1050, -320, 1.8, true); // kapal kontainer besar di selat utara (shot 1)
  buildShip(1620, -880, 0.7, false); // perahu dekat carrier (shot 4)
  buildShip(1150, 350, 0.7, false);  // perahu di selatan (shot 1)
  buildShip(-1400, -900, 0.7, false);

  // ---- kincir angin: lebih besar + ujung bilah merah (terbaca dari shot 1)
  W.turbines = [];
  function buildTurbine(x, z) {
    const y = terrainH(x, z);
    const t = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.2, 72, 8),
      new THREE.MeshLambertMaterial({ color: 0xE8ECEF }));
    pole.position.y = 36; t.add(pole);
    const nacelle = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 4),
      new THREE.MeshLambertMaterial({ color: 0xD8DCE2 }));
    nacelle.position.set(0, 72, 0); t.add(nacelle);
    const rotor = new THREE.Group();
    rotor.position.set(0, 72, 2.8);
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(2.2, 32, 0.6),
        new THREE.MeshLambertMaterial({ color: 0xF2F2F2 }));
      blade.position.y = 16;
      const tip = new THREE.Mesh(new THREE.BoxGeometry(2.3, 6, 0.7),
        new THREE.MeshLambertMaterial({ color: 0xE84A2E }));
      tip.position.y = 29;
      const holder = new THREE.Group();
      holder.rotation.z = b * Math.PI * 2 / 3;
      holder.add(blade); holder.add(tip);
      rotor.add(holder);
    }
    t.add(rotor);
    t.position.set(x, y, z);
    t.rotation.y = -Math.PI / 2; // rotor menghadap barat (arah approach)
    scene.add(t);
    W.turbines.push(rotor);
    return t;
  }
  buildTurbine(700, 550); buildTurbine(820, 480); buildTurbine(580, 620);
  buildTurbine(850, 1550); buildTurbine(950, 1650);
  buildTurbine(420, 320); buildTurbine(560, 260); // deret dekat runway (shot 1)
  buildTurbine(700, -350); buildTurbine(950, -280); // deret utara runway (shot 1)

  return W;
}

function buildRunway(scene) {
  // Canvas 2048x256: aspal ber-noise + bekas ban + garis tengah + threshold
  // + TDZ + angka besar. Orientasi angka TERBUKTI benar (simulasi mapping):
  // "09" rotate +90° di ujung barat terbaca tegak dari approach heading 090°.
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 256;
  const c = cv.getContext('2d');
  const rrng = mulberry32(909);
  c.fillStyle = '#2E3138'; c.fillRect(0, 0, 2048, 256);
  // Noise aspal: bintik terang/gelap deterministik.
  for (let i = 0; i < 9000; i++) {
    const x = rrng() * 2048, y = rrng() * 256;
    c.fillStyle = rrng() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)';
    c.fillRect(x, y, 2 + rrng() * 3, 2);
  }
  // Tambalan aspal (persegi samar) + bekas ban gelap di jalur touchdown.
  for (let i = 0; i < 14; i++) {
    c.fillStyle = 'rgba(0,0,0,0.10)';
    c.fillRect(rrng() * 1900 + 40, rrng() * 200 + 20, 60 + rrng() * 120, 30 + rrng() * 40);
  }
  for (const bx of [300, 460, 620, 1428, 1588, 1748]) {
    const g2 = c.createLinearGradient(bx - 90, 0, bx + 90, 0);
    g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(0.5, 'rgba(0,0,0,0.35)'); g2.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g2;
    c.fillRect(bx - 90, 96, 180, 14); c.fillRect(bx - 90, 146, 180, 14);
  }
  // Garis tepi putih solid (bukan abu-abu samar).
  c.fillStyle = '#F2F2E8';
  c.fillRect(0, 8, 2048, 8); c.fillRect(0, 240, 2048, 8);
  // Garis tengah putus-putus (dash 30 m).
  for (let x = 120; x < 2048; x += 122) c.fillRect(x, 124, 73, 9);
  // Threshold bars (8 bar di tiap ujung).
  for (const bx of [24, 1990]) for (let y = 26; y < 232; y += 27) c.fillRect(bx, y, 34, 15);
  // Touchdown zone: 3 pasang bar di tiap sisi garis tengah.
  for (const tx of [440, 600, 760, 1288, 1448, 1608]) {
    c.fillRect(tx, 52, 68, 20); c.fillRect(tx, 184, 68, 20);
  }
  // Angka besar: "09" barat, "27" timur — rotasi sama seperti sebelumnya.
  c.font = 'bold 168px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.save(); c.translate(300, 128); c.rotate(Math.PI / 2); c.fillText('09', 0, 0); c.restore();
  c.save(); c.translate(1748, 128); c.rotate(-Math.PI / 2); c.fillText('27', 0, 0); c.restore();
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 8;
  const rw = CFG.runway;
  const len = rw.x1 - rw.x0;
  const rwyY = terrainH(0, 0) + 0.35;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(len, rw.width),
    new THREE.MeshLambertMaterial({ map: tex }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((rw.x0 + rw.x1) / 2, rwyY, rw.z);
  scene.add(mesh);
  // Lampu tepi landasan (di level runway, bukan mengikuti terrain).
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xFFF2B0 });
  for (let x = rw.x0; x <= rw.x1; x += 60) {
    for (const dz of [-rw.width / 2 - 2, rw.width / 2 + 2]) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.0, 6, 6), lampMat);
      lamp.position.set(x, rwyY + 1.0, rw.z + dz);
      scene.add(lamp);
    }
  }
  // PAPI di sisi threshold (level runway).
  const papi = new THREE.Group();
  [[0xFF3020], [0xFF3020], [0xF2F2F2], [0xF2F2F2]].forEach(([col], i) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 1.5),
      new THREE.MeshBasicMaterial({ color: col }));
    b.position.set(rw.x0 + 60, rwyY + 1.5, 34 + i * 5);
    papi.add(b);
  });
  scene.add(papi);
  // Approach lights (ALSF): bola KECIL di level runway + tiang ke tanah
  // (sebelumnya r=1.6 mengikuti terrain yang menanjak → terbaca gumpalan
  // putih melayang di shot 2).
  const alsfMat = new THREE.MeshBasicMaterial({ color: 0xFFF2B0 });
  const postMat = new THREE.MeshLambertMaterial({ color: 0x3A3E46 });
  for (let ax = rw.x0 - 30; ax >= rw.x0 - 270; ax -= 40) {
    for (const az of [-12, 0, 12]) {
      const gy = terrainH(ax, rw.z + az);
      const al = new THREE.Mesh(new THREE.SphereGeometry(0.8, 6, 6), alsfMat);
      al.position.set(ax, rwyY + 0.9, rw.z + az);
      scene.add(al);
      if (gy < rwyY + 0.9) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, rwyY + 0.9 - gy, 0.5), postMat);
        post.position.set(ax, (gy + rwyY + 0.9) / 2, rw.z + az);
        scene.add(post);
      }
    }
  }
  return { mesh, y: rwyY };
}

function buildCarrier(scene) {
  const C = CFG.carrier;
  const g = new THREE.Group();
  // Lambung + garis air + nomor lambung + dek bertekstur (bukan pelat gelap).
  const hull = new THREE.Mesh(new THREE.BoxGeometry(330, 16, 74),
    new THREE.MeshLambertMaterial({ color: 0x3A4148 }));
  hull.position.y = C.deckY - 8; g.add(hull);
  const waterlineMat = new THREE.MeshLambertMaterial({ color: 0x8A2A22 });
  for (const s of [-1, 1]) {
    const wl = new THREE.Mesh(new THREE.BoxGeometry(330, 2.2, 0.8), waterlineMat);
    wl.position.set(0, 1.2, s * 37.2); g.add(wl);
    const bootTop = new THREE.Mesh(new THREE.BoxGeometry(330, 1, 0.8),
      new THREE.MeshLambertMaterial({ color: 0xE8E8E8 }));
    bootTop.position.set(0, 3.4, s * 37.2); g.add(bootTop);
  }
  // Nomor lambung "07" di kedua sisi haluan.
  const hullNumCv = document.createElement('canvas'); hullNumCv.width = 128; hullNumCv.height = 64;
  const hn = hullNumCv.getContext('2d');
  hn.fillStyle = '#E8E8E8'; hn.font = 'bold 52px sans-serif'; hn.textAlign = 'center'; hn.textBaseline = 'middle';
  hn.fillText('07', 64, 34);
  const hullNumTex = new THREE.CanvasTexture(hullNumCv);
  for (const s of [-1, 1]) {
    const hp = new THREE.Mesh(new THREE.PlaneGeometry(22, 11),
      new THREE.MeshBasicMaterial({ map: hullNumTex, transparent: true }));
    hp.position.set(120, 7, s * 37.6); if (s < 0) hp.rotation.y = Math.PI; g.add(hp);
  }
  // Dek: tekstur canvas — tie-down, garis tepi, landing box miring 9°.
  const dc = document.createElement('canvas'); dc.width = 1024; dc.height = 256;
  const d2 = dc.getContext('2d');
  const drng = mulberry32(707);
  d2.fillStyle = '#262B31'; d2.fillRect(0, 0, 1024, 256);
  for (let i = 0; i < 4000; i++) {
    d2.fillStyle = drng() < 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.15)';
    d2.fillRect(drng() * 1024, drng() * 256, 2, 2);
  }
  d2.fillStyle = 'rgba(0,0,0,0.5)';
  for (let x = 16; x < 1024; x += 32) for (let y = 16; y < 256; y += 32) {
    d2.beginPath(); d2.arc(x, y, 2.5, 0, Math.PI * 2); d2.fill();
  }
  d2.fillStyle = '#E8E8D8';
  d2.fillRect(0, 6, 1024, 5); d2.fillRect(0, 245, 1024, 5);
  // Landing lane miring 9°: kotak putih + garis tengah putus-putus.
  d2.save(); d2.translate(512, 128); d2.rotate(0.16);
  d2.strokeStyle = '#E8E8D8'; d2.lineWidth = 4;
  d2.strokeRect(-330, -52, 660, 104);
  d2.fillStyle = '#E8E8D8';
  for (let x = -320; x < 320; x += 56) d2.fillRect(x, -3, 34, 6);
  d2.restore();
  // Zona helikopter di haluan (lingkaran H).
  d2.strokeStyle = '#E8B04A'; d2.lineWidth = 4;
  d2.beginPath(); d2.arc(880, 128, 44, 0, Math.PI * 2); d2.stroke();
  d2.fillStyle = '#E8B04A'; d2.font = 'bold 56px sans-serif'; d2.textAlign = 'center'; d2.textBaseline = 'middle';
  d2.fillText('H', 880, 130);
  // R6: marka dek tengah-kiri (area yang di R5 gelap kosong): kotak
  // kuning putus-putus + stencil FUEL + garis melintang putih.
  d2.strokeStyle = '#E8B04A'; d2.lineWidth = 4;
  d2.setLineDash([18, 12]);
  d2.strokeRect(250, 30, 210, 80);
  d2.setLineDash([]);
  d2.fillStyle = '#E8B04A'; d2.font = 'bold 30px monospace'; d2.textAlign = 'center';
  d2.fillText('FUEL', 355, 74);
  d2.strokeStyle = '#E8E8D8'; d2.lineWidth = 3;
  d2.setLineDash([24, 16]);
  d2.beginPath(); d2.moveTo(480, 20); d2.lineTo(480, 236); d2.stroke();
  d2.setLineDash([]);
  const deckTex = new THREE.CanvasTexture(dc);
  deckTex.anisotropy = 8;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(330, 2.4, 74),
    new THREE.MeshLambertMaterial({ map: deckTex }));
  deck.position.y = C.deckY; g.add(deck);
  // Angka "07" besar di dek haluan (bidang terpisah, orientasi seperti runway).
  const dkCv = document.createElement('canvas'); dkCv.width = 256; dkCv.height = 128;
  const dk = dkCv.getContext('2d');
  dk.fillStyle = '#F2F2E8'; dk.font = 'bold 96px sans-serif'; dk.textAlign = 'center'; dk.textBaseline = 'middle';
  dk.save(); dk.translate(128, 64); dk.rotate(Math.PI / 2); dk.fillText('07', 0, 0); dk.restore();
  const deckNum = new THREE.Mesh(new THREE.PlaneGeometry(30, 15),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(dkCv), transparent: true }));
  deckNum.rotation.x = -Math.PI / 2; deckNum.position.set(120, C.deckY + 1.3, 0); g.add(deckNum);
  // 4 kawat penahan
  const wireMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
  for (let i = 0; i < 4; i++) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 60), wireMat);
    w.position.set(40 + i * 12, C.deckY + 1.6, 0); g.add(w);
  }
  // Island (anjungan) kapal induk ASLI: menara berlantai (dasar + tengah +
  // jembatan), strip jendela menyala di wajah BARAT (ke arah kamera
  // approach), UTARA, dan SELATAN, funnel, tiang radar + antena putar.
  const islMat = new THREE.MeshLambertMaterial({ color: 0x4A525A });
  const islMat2 = new THREE.MeshLambertMaterial({ color: 0x5A626A });
  const islandBase = new THREE.Mesh(new THREE.BoxGeometry(34, 16, 16), islMat);
  islandBase.position.set(-40, C.deckY + 8, 26); g.add(islandBase);
  const islandMid = new THREE.Mesh(new THREE.BoxGeometry(26, 10, 14), islMat2);
  islandMid.position.set(-40, C.deckY + 21, 26); g.add(islandMid);
  const islandBridge = new THREE.Mesh(new THREE.BoxGeometry(30, 8, 15), islMat);
  islandBridge.position.set(-40, C.deckY + 30, 26); g.add(islandBridge);
  // Strip jendela menyala — 3 sisi (barat/utara/selatan), 2 baris tiap sisi.
  const islWinMat = new THREE.MeshBasicMaterial({ color: 0xFFE0A0 });
  function islWindows(face, y0, y1) {
    const wins = [];
    if (face === 'S') for (let w = 0; w < 8; w++) wins.push([-54 + w * 4, 34.2, 0]);
    if (face === 'N') for (const wx of [-54, -50, -30, -26]) wins.push([wx, 17.8, Math.PI]); // Lewati tengah: di sana pelat "07" utara.
    if (face === 'W') for (let w = 0; w < 3; w++) wins.push([-53.2, 21 + w * 5, -Math.PI / 2]);
    if (face === 'N2') for (let w = 0; w < 4; w++) wins.push([-52 + w * 4, 17.8, Math.PI]);
    for (const [a, b, ry] of wins) {
      for (const yy of [y0, y1]) {
        const win = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.8), islWinMat);
        if (face === 'W') win.position.set(a, yy, b);
        else win.position.set(a, yy, b);
        win.rotation.y = ry; g.add(win);
      }
    }
  }
  islWindows('S', C.deckY + 5, C.deckY + 10);
  islWindows('N', C.deckY + 5, C.deckY + 10);
  islWindows('W', C.deckY + 18, C.deckY + 22);
  // Pita kaca jembatan (3 sisi blok atas).
  const bridgeGlassMat = new THREE.MeshPhongMaterial({ color: 0x1E3A5A, shininess: 140, specular: 0xAAD4FF });
  const bgS = new THREE.Mesh(new THREE.BoxGeometry(30, 3, 1), bridgeGlassMat);
  bgS.position.set(-40, C.deckY + 30, 33.7); g.add(bgS);
  const bgN = new THREE.Mesh(new THREE.BoxGeometry(30, 3, 1), bridgeGlassMat);
  bgN.position.set(-40, C.deckY + 30, 18.3); g.add(bgN);
  const bgW = new THREE.Mesh(new THREE.BoxGeometry(1, 3, 13), bridgeGlassMat);
  bgW.position.set(-55.2, C.deckY + 30, 26); g.add(bgW);
  // Nomor lambung "07" di island — wajah BARAT (ke arah approach) + UTARA.
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
  const cc = cv.getContext('2d');
  cc.fillStyle = '#FFB020'; cc.fillRect(0, 0, 128, 128);
  cc.fillStyle = '#1A1E24'; cc.font = 'bold 84px sans-serif';
  cc.textAlign = 'center'; cc.textBaseline = 'middle'; cc.fillText('07', 64, 70);
  const numTex = new THREE.CanvasTexture(cv);
  const num = new THREE.Mesh(new THREE.PlaneGeometry(14, 14),
    new THREE.MeshBasicMaterial({ map: numTex }));
  num.position.set(-57.3, C.deckY + 9, 26); num.rotation.y = -Math.PI / 2; g.add(num);
  const numN = new THREE.Mesh(new THREE.PlaneGeometry(12, 12),
    new THREE.MeshBasicMaterial({ map: numTex }));
  numN.position.set(-40, C.deckY + 9, 17.8); numN.rotation.y = Math.PI; g.add(numN);
  // Tiang utama + lampu navigasi merah + dome radar + bar antena putar.
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.8, 22, 6),
    new THREE.MeshLambertMaterial({ color: 0x333A42 }));
  mast.position.set(-46, C.deckY + 45, 22); g.add(mast);
  const navRed = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xFF2020 }));
  navRed.position.set(-46, C.deckY + 57, 22); g.add(navRed);
  const radar = new THREE.Mesh(new THREE.SphereGeometry(4, 10, 8),
    new THREE.MeshLambertMaterial({ color: 0xD8DCE2 }));
  radar.position.set(-34, C.deckY + 38, 30); g.add(radar);
  const rotBar = new THREE.Mesh(new THREE.BoxGeometry(14, 0.8, 1),
    new THREE.MeshLambertMaterial({ color: 0xC8CCD2 }));
  rotBar.position.set(-34, C.deckY + 43.5, 30); rotBar.rotation.y = 0.6; g.add(rotBar);
  // Funnel (cerobong) di atap island + tutup hitam + pita kuning.
  const funnel = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 6),
    new THREE.MeshLambertMaterial({ color: 0x2A3138 }));
  funnel.position.set(-26, C.deckY + 38, 24); g.add(funnel);
  const funnelBand = new THREE.Mesh(new THREE.BoxGeometry(8.2, 2, 6.2),
    new THREE.MeshLambertMaterial({ color: 0xE8B04A }));
  funnelBand.position.set(-26, C.deckY + 36, 24); g.add(funnelBand);
  const funnelCap = new THREE.Mesh(new THREE.BoxGeometry(8.5, 1.5, 6.5),
    new THREE.MeshLambertMaterial({ color: 0x111111 }));
  funnelCap.position.set(-26, C.deckY + 42.5, 24); g.add(funnelCap);
  // Tiang kedua + dome radar kedua.
  const mast2 = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.4, 16, 6),
    new THREE.MeshLambertMaterial({ color: 0x333A42 }));
  mast2.position.set(-52, C.deckY + 41, 22); g.add(mast2);
  const radar2 = new THREE.Mesh(new THREE.SphereGeometry(2.6, 10, 8),
    new THREE.MeshLambertMaterial({ color: 0xD8DCE2 }));
  radar2.position.set(-52, C.deckY + 50, 22); g.add(radar2);
  // Antena cambuk di atap jembatan.
  for (const [ax, az] of [[-50, 20], [-28, 20], [-50, 32]]) {
    const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 12, 5),
      new THREE.MeshLambertMaterial({ color: 0x22282E }));
    whip.position.set(ax, C.deckY + 40, az); g.add(whip);
  }
  // Sekoci oranye di davit (wajah selatan island).
  const boat = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 7, 8),
    new THREE.MeshLambertMaterial({ color: 0xE86A2A }));
  boat.rotation.z = Math.PI / 2; boat.position.set(-30, C.deckY + 12, 35.4); g.add(boat);
  for (const dx of [-2.5, 2.5]) {
    const davit = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 2.5),
      new THREE.MeshLambertMaterial({ color: 0x333A42 }));
    davit.position.set(-30 + dx, C.deckY + 12, 34.6); g.add(davit);
  }
  // R6: crane dek BERDETAIL — bukan lagi kotak oranye polos: alas garis
  // hazard, tiang berpalang silang, kabin kaca, penyeimbang, lengan
  // ber-rangka + kabel & kait, lampu puncak.
  const craneMat = new THREE.MeshLambertMaterial({ color: 0xC86A2A });
  const craneDark = new THREE.MeshLambertMaterial({ color: 0x2A2F36 });
  const hazardCv = document.createElement('canvas'); hazardCv.width = 128; hazardCv.height = 32;
  const hz = hazardCv.getContext('2d');
  hz.fillStyle = '#E8B04A'; hz.fillRect(0, 0, 128, 32);
  hz.fillStyle = '#1A1E24';
  for (let hx = -32; hx < 128; hx += 32) {
    hz.beginPath(); hz.moveTo(hx, 32); hz.lineTo(hx + 16, 0); hz.lineTo(hx + 32, 0); hz.lineTo(hx + 16, 32); hz.closePath(); hz.fill();
  }
  const hazardTex = new THREE.CanvasTexture(hazardCv);
  const craneBase = new THREE.Mesh(new THREE.BoxGeometry(8, 6, 8),
    new THREE.MeshLambertMaterial({ map: hazardTex }));
  craneBase.position.set(-120, C.deckY + 4, 24); g.add(craneBase);
  const craneBaseTop = new THREE.Mesh(new THREE.BoxGeometry(8.4, 1, 8.4), craneDark);
  craneBaseTop.position.set(-120, C.deckY + 7.2, 24); g.add(craneBaseTop);
  const craneMast = new THREE.Mesh(new THREE.BoxGeometry(3, 18, 3), craneMat);
  craneMast.position.set(-120, C.deckY + 15, 24); g.add(craneMast);
  // Palang silang tiang (4 diagonal, dua sisi).
  for (let b = 0; b < 4; b++) {
    const by = C.deckY + 9 + b * 4;
    for (const s of [-1, 1]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.7, 5.2, 0.7), craneDark);
      brace.position.set(-120, by, 24 + s * 1.6);
      brace.rotation.x = (b % 2 === 0 ? 1 : -1) * 0.55;
      g.add(brace);
    }
  }
  // Kabin operator + kaca depan.
  const craneCab = new THREE.Mesh(new THREE.BoxGeometry(5, 3.4, 4), craneMat);
  craneCab.position.set(-120, C.deckY + 22, 27.5); g.add(craneCab);
  const cabGlass = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.2),
    new THREE.MeshPhongMaterial({ color: 0x1E3A5A, shininess: 140 }));
  cabGlass.position.set(-120, C.deckY + 22.2, 29.6); g.add(cabGlass);
  // Lengan ber-rangka: balok atas + bawah + diagonal kecil di bawahnya.
  const craneArm = new THREE.Mesh(new THREE.BoxGeometry(26, 1.4, 1.6), craneMat);
  craneArm.position.set(-108, C.deckY + 24.5, 24); craneArm.rotation.z = 0.2; g.add(craneArm);
  const armUnder = new THREE.Mesh(new THREE.BoxGeometry(24, 0.7, 0.7), craneDark);
  armUnder.position.set(-108, C.deckY + 22.6, 24); armUnder.rotation.z = 0.2; g.add(armUnder);
  for (let b = 0; b < 5; b++) {
    const diag = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.6, 0.5), craneDark);
    diag.position.set(-118 + b * 5, C.deckY + 23.5 + b * 0.5, 24);
    diag.rotation.z = 0.5; g.add(diag);
  }
  // Penyeimbang di ujung belakang lengan + lampu puncak tiang.
  const counterW = new THREE.Mesh(new THREE.BoxGeometry(4, 4.5, 3), craneDark);
  counterW.position.set(-122, C.deckY + 22.5, 24); g.add(counterW);
  const craneBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xFFB020 }));
  craneBeacon.position.set(-120, C.deckY + 25.5, 24); g.add(craneBeacon);
  // Kabel dari ujung lengan + blok kait.
  const cableTop = new THREE.Vector3(-96.5, C.deckY + 26.5, 24);
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 9, 5), craneDark);
  cable.position.set(cableTop.x, cableTop.y - 4.5, cableTop.z); g.add(cable);
  const hook = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.2, 1.2), craneDark);
  hook.position.set(cableTop.x, cableTop.y - 10, cableTop.z); g.add(hook);
  function deckJet(jx, jz, rot) {
    const jet = new THREE.Group();
    const jm = new THREE.MeshLambertMaterial({ color: 0x6A7682 }); // Lebih gelap: di cahaya dusk tidak lagi pink.
    const jd = new THREE.MeshLambertMaterial({ color: 0x2E3842 });
    const glass = new THREE.MeshPhongMaterial({ color: 0x0E1A26, shininess: 160 });
    const fus = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.85, 7, 10), jm);
    fus.rotation.x = Math.PI / 2; fus.position.y = 1.2; jet.add(fus);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(1, 2.6, 10), jm);
    nose.rotation.x = Math.PI / 2; nose.position.set(0, 1.2, 4.8); jet.add(nose);
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 8), glass);
    canopy.scale.set(0.85, 0.55, 1.9); canopy.position.set(0, 2.0, 1.8); jet.add(canopy);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(10, 0.25, 2.6), jm);
    wing.position.set(0, 1, -0.4); jet.add(wing);
    for (const s of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.8, 1.5), jd);
      fin.position.set(s * 1.1, 2.4, -3.2); fin.rotation.z = -s * 0.25; jet.add(fin);
    }
    jet.position.set(jx, C.deckY + 1.2, jz); jet.rotation.y = rot;
    g.add(jet);
  }
  deckJet(-100, -14, 0.9); // Parkir menyerong: hidung + sayap terbaca dari kamera chase.
  deckJet(-62, 16, -0.9);
  // R6: peralatan dek tengah-kiri (area gelap kosong di R5): traktor derek
  // kuning + 2 peti + kerucut lalu lintas — sisi utara dek, dekat kamera.
  const tractor = new THREE.Group();
  const trBody = new THREE.Mesh(new THREE.BoxGeometry(5.5, 1.6, 2.6),
    new THREE.MeshLambertMaterial({ color: 0xE8B04A }));
  trBody.position.y = 1.1; tractor.add(trBody);
  const trCab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 2.2),
    new THREE.MeshLambertMaterial({ color: 0x2A2F36 }));
  trCab.position.set(-0.8, 2.7, 0); tractor.add(trCab);
  const trGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.1),
    new THREE.MeshPhongMaterial({ color: 0x1E3A5A, shininess: 140 }));
  trGlass.position.set(0.35, 2.8, 0); trGlass.rotation.y = Math.PI / 2; tractor.add(trGlass);
  for (const [wx, wz] of [[-1.9, -1.2], [-1.9, 1.2], [1.9, -1.2], [1.9, 1.2]]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.5, 10),
      new THREE.MeshLambertMaterial({ color: 0x14181C }));
    wheel.rotation.x = Math.PI / 2; wheel.position.set(wx, 0.7, wz); tractor.add(wheel);
  }
  tractor.position.set(-30, C.deckY + 1.2, -18); tractor.rotation.y = 0.4; g.add(tractor);
  for (const [cx2, cz2, cw, ch] of [[-55, -12, 4, 3], [-48, -24, 3.4, 2.4]]) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(cw, ch, cw),
      new THREE.MeshLambertMaterial({ color: 0x5A6B3A }));
    crate.position.set(cx2, C.deckY + 1.2 + ch / 2, cz2); crate.rotation.y = 0.3; g.add(crate);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.3, 0.3, cw + 0.3),
      new THREE.MeshLambertMaterial({ color: 0x3A4A2A }));
    lid.position.set(cx2, C.deckY + 1.2 + ch + 0.15, cz2); lid.rotation.y = 0.3; g.add(lid);
  }
  for (const [kx, kz] of [[-15, -25], [-5, -20], [5, -26]]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.2, 8),
      new THREE.MeshLambertMaterial({ color: 0xFF7A20 }));
    cone.position.set(kx, C.deckY + 1.2 + 1.1, kz); g.add(cone);
  }
  // Helikopter: badan + kaca kokpit + boom ekor + rotor ekor + skid.
  const helo = new THREE.Group();
  const heloBody = new THREE.Mesh(new THREE.BoxGeometry(7, 2.4, 2.6),
    new THREE.MeshLambertMaterial({ color: 0x5A6B3A }));
  heloBody.position.y = 1.6; helo.add(heloBody);
  const heloGlass = new THREE.Mesh(new THREE.SphereGeometry(1.2, 10, 8),
    new THREE.MeshPhongMaterial({ color: 0x1E3A5A, shininess: 140 }));
  heloGlass.scale.set(1, 0.8, 1); heloGlass.position.set(3.4, 1.8, 0); helo.add(heloGlass);
  const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 6, 8),
    new THREE.MeshLambertMaterial({ color: 0x5A6B3A }));
  tailBoom.rotation.z = Math.PI / 2; tailBoom.position.set(-6, 1.9, 0); helo.add(tailBoom);
  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.2, 1.4),
    new THREE.MeshLambertMaterial({ color: 0x5A6B3A }));
  tailFin.position.set(-8.8, 2.6, 0); helo.add(tailFin);
  const tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.6, 0.3),
    new THREE.MeshLambertMaterial({ color: 0x22282E }));
  tailRotor.position.set(-9, 2.4, 0.6); helo.add(tailRotor);
  const rotor = new THREE.Mesh(new THREE.BoxGeometry(12, 0.2, 0.8),
    new THREE.MeshLambertMaterial({ color: 0x22282E }));
  rotor.position.y = 3.2; helo.add(rotor);
  const rotor2 = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.2, 12),
    new THREE.MeshLambertMaterial({ color: 0x22282E }));
  rotor2.position.y = 3.2; helo.add(rotor2);
  for (const s of [-1, 1]) {
    const skid = new THREE.Mesh(new THREE.BoxGeometry(7, 0.25, 0.3),
      new THREE.MeshLambertMaterial({ color: 0x22282E }));
    skid.position.set(0, 0.3, s * 1.2); helo.add(skid);
  }
  helo.position.set(120, C.deckY + 1.2, 18); helo.rotation.y = 0.5; g.add(helo);
  // Lampu tepi dek sisi utara (putih, KECIL — r=1.1 terbaca gumpalan kapas
  // karena paling dekat kamera chase) melengkapi sisi selatan (hijau).
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0xD8E8D8 });
  for (let x = -150; x <= 150; x += 30) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.55, 6, 6), edgeMat);
    l.position.set(x, C.deckY + 1.6, -36); g.add(l);
  }
  // Lampu dek
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x7AE8A0 });
  for (let x = -150; x <= 150; x += 30) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(1.1, 6, 6), lampMat);
    l.position.set(x, C.deckY + 1.6, 36); g.add(l);
  }
  // Asap tipis di zona touchdown (bekas ban / steam dek) — sprite statis
  const smokeTex = softTexture('rgba(220,225,230,0.7)', 'rgba(220,225,230,0)');
  for (let i = 0; i < 5; i++) {
    const sm = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0.28, depthWrite: false }));
    const sc = 14 + i * 6;
    sm.scale.set(sc, sc * 0.6, 1);
    sm.position.set(30 + i * 12, C.deckY + 3 + (i % 2) * 2, -4 + (i % 3) * 4);
    g.add(sm);
  }
  g.position.set(C.x, 0, C.z);
  scene.add(g);
  return { group: g, deckY: C.deckY, x: C.x, z: C.z };
}
