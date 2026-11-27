// main.js — orkestrasi ARUNIKA: renderer, kamera, input, loop, misi, cuaca, shot mode.
(function () {
  const params = new URLSearchParams(location.search);
  const shotMode = params.get('shot') || null;
  const seed = parseInt(params.get('seed') || '1', 10);

  const canvas = document.getElementById('game-cv');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 1.0, 9000); // near 1.0: presisi depth di kejauhan membaik 10x — hilangkan bintik z-fight air/dasar laut shot 3. Kokpit terdekat ~1.9 m, aman.
  scene.add(camera);

  const H = buildHUD();
  let missionId = parseInt(params.get('mission') || '1', 10);
  let missionDef = CFG.missions[missionId - 1];
  let world = buildWorld(scene, missionDef.sky);
  let plane = buildPlane(scene);
  let cockpit = buildCockpit(camera);
  let M = createMissionManager();
  let f = initialFlight(missionId);
  let viewMode = 'chase';
  let started = false;
  let frozen = false; // shot mode: bekukan fisika setelah staging
  let camOrbit = { yaw: 0, pitch: 0.12 };
  let camDist = 13; // jarak chase default; shot 4 (R5) memundurkan ke 17
  let lastT = performance.now();
  let elapsed = 0;

  M.start(missionId, 0);
  applyFlightToMesh(plane, f);
  updateSkyForMission();
  window.__arunikaWorld = world;
  window.__arunikaPlane = plane;
  window.__arunikaView = viewMode;

  function updateSkyForMission() {
    world.rain.visible = missionDef.sky === 'storm';
  }

  // ---------- input ----------
  const keys = {};
  addEventListener('keydown', e => {
    if (e.repeat) return;
    keys[e.code] = true;
    if (e.code === 'KeyC') toggleView();
    if (e.code === 'KeyV') cycleMission();
    if (e.code === 'KeyG') f.gear = !f.gear;
    if (e.code === 'KeyF') f.flaps = (f.flaps + 1) % 3;
    if (e.code === 'KeyH') toggleHelp();
    if (e.code === 'KeyR') restart();
    if (e.code === 'Space') { e.preventDefault(); if (started) M.drop(f, world); }
    if (e.code === 'Enter') startGame();
    if (e.code === 'Digit1') setMission(1);
    if (e.code === 'Digit2') setMission(2);
    if (e.code === 'Digit3') setMission(3);
    if (e.code === 'Digit4') setMission(4);
    if (e.code === 'Digit5') setMission(5);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  addEventListener('mousedown', e => { if (e.target === canvas) startGame(); });
  // Mouse drag: orbit kamera chase
  let dragging = false, lx = 0, ly = 0;
  canvas.addEventListener('mousedown', e => { dragging = true; lx = e.clientX; ly = e.clientY; });
  addEventListener('mouseup', () => { dragging = false; });
  addEventListener('mousemove', e => {
    if (!dragging) return;
    camOrbit.yaw -= (e.clientX - lx) * 0.004;
    camOrbit.pitch = clamp(camOrbit.pitch + (e.clientY - ly) * 0.003, -0.15, 0.6);
    lx = e.clientX; ly = e.clientY;
  });
  // Mouse wheel = throttle
  addEventListener('wheel', e => {
    if (!started) return;
    f.throttle = clamp(f.throttle - Math.sign(e.deltaY) * 0.06, 0, 1);
    e.preventDefault();
  }, { passive: false });

  function startGame() {
    if (started) return;
    started = true;
    document.getElementById('hud-title').style.display = 'none';
  }
  function toggleView() {
    viewMode = viewMode === 'chase' ? 'cockpit' : 'chase';
    window.__arunikaView = viewMode;
    cockpit.rig.visible = viewMode === 'cockpit';
    // Di kokpit, badan pesawat sendiri disembunyikan — kalau tidak,
    // hidung & sayap menutupi pandangan ke depan.
    plane.group.visible = viewMode !== 'cockpit';
  }
  function toggleHelp() {
    const h = document.getElementById('hud-help');
    h.style.display = h.style.display === 'none' ? 'block' : 'none';
  }
  function setMission(id) {
    if (id === missionId) return;
    missionId = id; missionDef = CFG.missions[id - 1];
    // Bangun ulang dunia untuk suasana baru
    scene.remove(world.rain.parent === scene ? world.rain : world.rain);
    for (const o of [...scene.children]) {
      if (o !== camera && o !== plane.group) scene.remove(o);
    }
    world = buildWorld(scene, missionDef.sky);
    window.__arunikaWorld = world;
    scene.add(plane.group);
    f = initialFlight(id);
    applyFlightToMesh(plane, f);
    M.start(id, elapsed);
    updateSkyForMission();
    if (viewMode === 'cockpit') { cockpit.rig.visible = true; plane.group.visible = false; }
    else plane.group.visible = true;
  }
  function cycleMission() { setMission(missionId % CFG.missions.length + 1); }
  function restart() {
    f = initialFlight(missionId);
    applyFlightToMesh(plane, f);
    M.start(missionId, elapsed);
    document.getElementById('hud-title').style.display = started ? 'none' : 'block';
  }
  function nextMission() { setMission(missionId % CFG.missions.length + 1); }

  // ---------- kamera ----------
  function updateCamera(dt) {
    const hdg = deg2rad(f.heading);
    if (viewMode === 'cockpit') {
      camera.position.set(f.x, f.y + 0.9, f.z);
      camera.rotation.set(0, 0, 0);
      // Kamera melihat ke -z; pesawat menghadap +z -> tambah PI.
      camera.rotateY(deg2rad(f.heading) + Math.PI);
      camera.rotateX(-f.pitch * 0.9);
      camera.rotateZ(f.roll * 0.35);
      // Sedikit getar mesin
      camera.position.y += Math.sin(elapsed * 31) * 0.02 * f.throttle;
    } else {
      const dist = camDist, height = 4.2;
      const back = hdg + Math.PI + camOrbit.yaw;
      const cx = f.x + Math.sin(back) * Math.cos(camOrbit.pitch) * dist;
      const cz = f.z - Math.cos(back) * Math.cos(camOrbit.pitch) * dist;
      const cy = f.y + height + Math.sin(camOrbit.pitch) * dist;
      const target = new THREE.Vector3(cx, Math.max(cy, terrainH(cx, cz) + 2.5), cz);
      // Snap langsung bila kamera masih jauh (awal load / ganti shot),
      // kalau tidak lerp halus.
      if (camera.position.distanceTo(target) > 25) camera.position.copy(target);
      else camera.position.lerp(target, 1 - Math.pow(0.0001, dt));
      camera.lookAt(f.x + Math.sin(hdg) * 14, f.y + 0.4 - Math.sin(f.pitch) * 10, f.z - Math.cos(hdg) * 14);
      camera.rotateZ(f.roll * 0.12);
    }
  }

  // ---------- cuaca dinamis + VFX sprite ----------
  let fxTimer = 0;
  function updateWeather(dt) {
    // Asap knalpot saat throttle tinggi + spray saat rendah di atas laut
    fxTimer -= dt;
    if (fxTimer <= 0) {
      fxTimer = 0.09;
      const hdg = deg2rad(f.heading);
      const bx = f.x - Math.sin(hdg) * 4, bz = f.z + Math.cos(hdg) * 4;
      if (f.throttle > 0.55 && f.speed > 90) {
        world.fx.spawn(bx, f.y + 0.1, bz, { size: 2.5, color: 0xB8BEC4, opacity: 0.45, life: 1.1, grow: 5, vy: 0.5 });
      }
      const ground = terrainH(f.x, f.z);
      if (f.y - ground < 12 && ground < 2 && f.speed > 110) {
        world.fx.spawn(f.x, 1.5, f.z, { size: 5, color: 0xD8ECF2, opacity: 0.5, life: 0.9, grow: 8, vy: 2 });
      }
    }
    world.fx.update(dt);
    if (missionDef.sky === 'storm') {
      // Hujan mengikuti pesawat
      const p = world.rain.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) - 90 * dt;
        if (y < 0) y = 120;
        p.setY(i, y);
      }
      p.needsUpdate = true;
      world.rain.position.set(f.x, f.y - 40, f.z);
      // Kilat acak
      if (Math.random() < dt * 0.25) {
        world.lightning.intensity = 60;
        world.lightning.position.set(f.x + (Math.random() - 0.5) * 500, 320, f.z + (Math.random() - 0.5) * 500);
        setTimeout(() => { world.lightning.intensity = 0; }, 120);
      }
      // Goyangan angin
      f.roll += Math.sin(elapsed * 1.7) * 0.02 * dt * 10;
    }
    // Awan bergerak pelan
    for (const cl of world.clouds) { cl.position.x += dt * 2; if (cl.position.x > 1900) cl.position.x = -1900; }
    // Kincir angin berputar pelan
    if (world.turbines) for (const r of world.turbines) r.rotation.z += dt * 0.9;
  }

  // ---------- loop ----------
  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    elapsed += dt;
    if (!frozen) {
      const input = {
        pitch: (keys.ArrowUp ? -1 : 0) + (keys.ArrowDown ? 1 : 0),
        roll: (keys.ArrowLeft ? -1 : 0) + (keys.ArrowRight ? 1 : 0),
        throttleDelta: (keys.KeyW ? 1 : 0) + (keys.KeyS ? -1 : 0),
      };
      if (started && M.phase === 'fly') {
        stepFlight(f, input, dt, world);
        M.update(f, world, dt);
        if (M.id === 2.5) M.tryFinishAfterDrop(f, world, dt);
      } else if (M.phase === 'debrief') {
        // Pesawat melambat di tanah/dek
        f.speed = Math.max(0, f.speed - 60 * dt);
      } else {
        // Mode judul: terbang lurus pelan (attract mode)
        stepFlight(f, { pitch: 0, roll: 0, throttleDelta: 0 }, dt, world);
        f.heading = (f.heading + 2 * dt) % 360;
      }
      applyFlightToMesh(plane, f);
      updateWeather(dt);
    }
    if (plane.setAfterburner) plane.setAfterburner(f.throttle);
    updateCamera(dt);
    if (viewMode === 'cockpit') drawGauges(cockpit, f, M, world);
    updateHUD(H, f, M, world, viewMode, missionDef);
    renderer.render(scene, camera);
  }

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  // ---------- API untuk render shot & tombol debrief ----------
  window.Arunika = {
    get state() { return f; },
    get mission() { return M; },
    get missionId() { return missionId; },
    start: startGame, restart, nextMission, setMission, toggleView,
    stageShot(name) { stageShot(name); },
    setCamOrbit(yaw, pitch) { camOrbit.yaw = yaw; camOrbit.pitch = pitch; },
    setCamDist(d) { camDist = d; },
    freeze() { frozen = true; },
    unfreeze() { frozen = false; },
  };

  // Shot staging (lihat shots.js)
  if (shotMode) {
    started = true;
    document.getElementById('hud-title').style.display = 'none';
    stageShot(shotMode);
  }
  requestAnimationFrame(tick);
})();
