// plane.js — model Su-35S Flanker-E prosedural (blended wing-body, twin tail
// canted, LERX, intake kembar, nozzle afterburner, kamuflase abu-abu dua-tone,
// bintang merah) + model terbang arcade: throttle, pitch/roll, flaps, gear,
// fuel, hull. Semua primitif Three.js, offline, tanpa file model eksternal.
function buildPlane(scene) {
  const g = new THREE.Group();
  // Kamuflase Su-35: abu terang atas, abu-biru gelap bawah/panel.
  const top = new THREE.MeshPhongMaterial({ color: 0x9AA5B1, shininess: 55 });
  const top2 = new THREE.MeshPhongMaterial({ color: 0x8A97A6, shininess: 55 });
  const under = new THREE.MeshPhongMaterial({ color: 0x5A6B7D, shininess: 55 });
  const dark = new THREE.MeshPhongMaterial({ color: 0x2E3842, shininess: 40 });
  const darker = new THREE.MeshPhongMaterial({ color: 0x232B33, shininess: 30 });
  const glass = new THREE.MeshPhongMaterial({ color: 0x0E1A26, shininess: 260, specular: 0xD8F0FF });
  const metal = new THREE.MeshPhongMaterial({ color: 0x6A7076, shininess: 90 });

  // Fuselage blended wing-body: badan lebar pipih + hidung meruncing (+z).
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.8, 7.2, 14), top);
  body.rotation.x = Math.PI / 2; body.position.z = 0.2; body.scale.set(1.35, 1, 0.78); g.add(body);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.6, 14), top);
  nose.rotation.x = Math.PI / 2; nose.position.z = 5.1; nose.scale.set(1.35, 1, 0.78); g.add(nose);
  // Perut gelap (underside dua-tone) + punggung (spine) menonjol khas Flanker.
  const belly = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.81, 7.0, 14, 1, true, Math.PI, Math.PI), under);
  belly.rotation.x = Math.PI / 2; belly.position.set(0, -0.04, 0.2); belly.scale.set(1.35, 1, 0.78); g.add(belly);
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 4.6, 10), top2);
  spine.rotation.x = Math.PI / 2; spine.position.set(0, 0.55, -1.2); spine.scale.set(1.15, 1, 0.6); g.add(spine);
  // Radome hidung gelap (ujung) + probe pitot.
  const radome = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.1, 12), darker);
  radome.rotation.x = Math.PI / 2; radome.position.z = 6.75; radome.scale.set(1.35, 1, 0.78); g.add(radome);
  const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 6), metal);
  pitot.rotation.x = Math.PI / 2; pitot.position.set(0.35, 0.1, 6.6); g.add(pitot);
  // Kanopi gelap frameless khas Su-35 (bubble memanjang, tanpa frame tengah).
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.85, 16, 12), glass);
  canopy.scale.set(0.85, 0.62, 2.1); canopy.position.set(0, 0.82, 1.9); g.add(canopy);
  // Streak highlight: pantulan langit di kanopi (bidang putih tipis di atas
  // permukaan kanopi, sisi kiri) — kanopi tidak lagi hitam rata.
  const streak = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 1.5),
    new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.5, depthWrite: false }));
  streak.position.set(-0.28, 1.30, 2.35); streak.rotation.set(-0.9, 0.15, 0.35); g.add(streak);
  const streak2 = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.9),
    new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.35, depthWrite: false }));
  streak2.position.set(0.05, 1.31, 2.1); streak2.rotation.set(-0.9, 0.1, 0.3); g.add(streak2);
  const canopyBase = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.18, 3.2), top2);
  canopyBase.position.set(0, 0.52, 1.9); g.add(canopyBase);
  // LERX: leading-edge root extension — bidang segitiga pipih di pangkal sayap.
  for (const s of [-1, 1]) {
    const lerx = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 3.4), top);
    lerx.position.set(s * 1.55, 0.28, 1.7); lerx.rotation.y = s * 0.38; g.add(lerx);
  }
  // Sayap utama swept (tiap panel disapu ke belakang) + ujung sayap.
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.18, 2.4), top);
    wing.position.set(s * 3.35, -0.12, -0.15); wing.rotation.y = s * 0.42; g.add(wing);
    const wingTip = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.2, 1.7), top2);
    wingTip.position.set(s * 5.35, -0.12, -1.15); wingTip.rotation.y = s * 0.42; g.add(wingTip);
    // Pod/rail ujung sayap (ECM pod khas Flanker) + lampu nav.
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.6, 8), under);
    pod.rotation.x = Math.PI / 2; pod.position.set(s * 5.7, -0.12, -1.3); g.add(pod);
    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8),
      new THREE.MeshBasicMaterial({ color: s < 0 ? 0xFF2020 : 0x20FF60 }));
    nav.position.set(s * 5.7, -0.05, -0.5); g.add(nav);
  }
  // Stabilator all-moving (ekor horizontal, swept, di belakang sayap).
  for (const s of [-1, 1]) {
    const stab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 1.5), top);
    stab.position.set(s * 2.1, 0.18, -3.55); stab.rotation.y = s * 0.5; g.add(stab);
  }
  // Twin vertical tail miring ke luar ~15° (0.26 rad), dengan ujung gelap.
  for (const s of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.9, 1.6), top);
    fin.position.set(s * 1.05, 1.1, -3.3); fin.rotation.z = -s * 0.26; fin.rotation.x = -0.28; g.add(fin);
    const finTip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.4, 1.0), darker);
    finTip.position.set(s * 1.32, 1.95, -3.5); finTip.rotation.z = -s * 0.26; finTip.rotation.x = -0.28; g.add(finTip);
  }
  // Intake kembar di samping badan (di bawah LERX) + splitter gelap.
  for (const s of [-1, 1]) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.0, 2.6), under);
    intake.position.set(s * 1.35, -0.35, 1.6); g.add(intake);
    const mouth = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.9),
      new THREE.MeshBasicMaterial({ color: 0x0A0E12 }));
    mouth.position.set(s * 1.35, -0.35, 2.92); g.add(mouth);
  }
  // Dua nozzle afterburner + glow oranye (intensitas mengikuti throttle).
  const glows = [];
  for (const s of [-1, 1]) {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.62, 1.0, 12), metal);
    nozzle.rotation.x = Math.PI / 2; nozzle.position.set(s * 0.62, 0.05, -3.95); g.add(nozzle);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 12),
      new THREE.MeshBasicMaterial({ color: 0x1A0E08 }));
    inner.rotation.x = Math.PI / 2; inner.position.set(s * 0.62, 0.05, -4.45); g.add(inner);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.3, 16),
      new THREE.MeshBasicMaterial({ color: 0xFF7A20, transparent: true, opacity: 0.2 }));
    glow.position.set(s * 0.62, 0.05, -4.62); glow.rotation.y = Math.PI; g.add(glow);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.7, 10),
      new THREE.MeshBasicMaterial({ color: 0xFF8A20, transparent: true, opacity: 0.0 }));
    flame.rotation.x = -Math.PI / 2; flame.position.set(s * 0.62, 0.05, -5.15); g.add(flame);
    // Glow halo afterburner: sprite additive oranye di belakang nozzle —
    // terbaca sebagai api dari chase cam, bukan hanya cakram di muka nozzle.
    const abGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softTexture('rgba(255,170,60,0.95)', 'rgba(255,120,20,0)'),
      transparent: true, opacity: 0, depthWrite: false }));
    abGlow.scale.set(2.6, 2.6, 1); abGlow.position.set(s * 0.62, 0.05, -5.0); g.add(abGlow);
    glows.push({ glow, flame, abGlow });
  }
  // Panel lines gelap di sayap + punggung.
  for (const s of [-1, 1]) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 2.2), dark);
    line.position.set(s * 3.0, -0.11, -0.35); line.rotation.y = s * 0.42; g.add(line);
    // Garis chord sayap (2 per sayap, di permukaan atas sayap).
    for (const [wx, wz] of [[2.6, -0.55], [4.3, -0.85]]) {
      const wl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 1.9), dark);
      wl.position.set(s * wx, -0.02, wz); wl.rotation.y = s * 0.42; g.add(wl);
    }
    // Garis stabilator + garis fin vertikal (di wajah luar fin).
    const sl = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 1.2), dark);
    sl.position.set(s * 2.1, 0.26, -3.55); sl.rotation.y = s * 0.5; g.add(sl);
    const fl = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.5, 1.2), dark);
    fl.position.set(s * 1.16, 1.1, -3.3); fl.rotation.z = -s * 0.26; fl.rotation.x = -0.28; g.add(fl);
    // Garis panel punggung (spine) — 2 garis sejajar di atas fuselage.
    const spl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 3.6), dark);
    spl.position.set(s * 0.3, 0.92, -1.2); g.add(spl);
    // Garis panel hidung (di sisi fuselage depan).
    const nl = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 1.6), dark);
    nl.position.set(s * 0.95, 0.35, 3.6); g.add(nl);
  }
  // Roda (gear) — terlihat saat gear down; tinggi roda local y ≈ -1.85.
  const gear = new THREE.Group();
  const wheelMat = new THREE.MeshPhongMaterial({ color: 0x14161A });
  for (const [wx, wz] of [[-1.4, 1.4], [1.4, 1.4], [0, 4.2]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 6), dark);
    leg.position.set(wx, -1.3, wz); gear.add(leg);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 12), wheelMat);
    wheel.rotation.z = Math.PI / 2; wheel.position.set(wx, -1.85, wz); gear.add(wheel);
  }
  g.add(gear);
  // Insignia bintang merah (canvas: bintang merah outline putih) — sayap
  // atas + sisi fuselage. Bintang 5 simetris kiri-kanan, tidak bisa terbalik.
  const starTex = makeRedStarTexture();
  for (const s of [-1, 1]) {
    const star = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshBasicMaterial({ map: starTex, transparent: true }));
    star.rotation.x = -Math.PI / 2; star.rotation.z = 0;
    star.position.set(s * 3.3, 0.0, -0.2); g.add(star);
    const side = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1),
      new THREE.MeshBasicMaterial({ map: starTex, transparent: true }));
    side.position.set(s * 1.32, 0.15, -0.6);
    side.rotation.y = s * Math.PI / 2; g.add(side);
  }
  // Nomor "07" putih di ekor (Flanker bort number).
  const numTex = makeBortTexture('07');
  for (const s of [-1, 1]) {
    const num = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9),
      new THREE.MeshBasicMaterial({ map: numTex, transparent: true }));
    num.position.set(s * 1.28, 1.15, -3.35); num.rotation.y = s * Math.PI / 2; g.add(num);
  }
  scene.add(g);
  function setAfterburner(t) {
    const k = clamp(t, 0, 1);
    for (const { glow, flame, abGlow } of glows) {
      glow.material.opacity = 0.25 + k * 0.75;
      flame.material.opacity = k > 0.4 ? (k - 0.4) * 1.1 : 0;
      flame.scale.set(1, 1, 0.5 + k * 0.7);
      if (abGlow) abGlow.material.opacity = k > 0.4 ? (k - 0.4) * 0.9 : 0;
    }
  }
  return { group: g, gear, setAfterburner };
}

// Canvas bintang merah outline putih (transparan di luar bintang).
function makeRedStarTexture() {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
  const c = cv.getContext('2d');
  c.clearRect(0, 0, 128, 128);
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 58 : 24, a = -Math.PI / 2 + i * Math.PI / 5;
    const x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r;
    if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
  }
  c.closePath();
  c.fillStyle = '#D81E1E'; c.fill();
  c.lineWidth = 6; c.strokeStyle = '#FFFFFF'; c.stroke();
  return new THREE.CanvasTexture(cv);
}
function makeBortTexture(txt) {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
  const c = cv.getContext('2d');
  c.clearRect(0, 0, 128, 128);
  c.fillStyle = '#F2F2F2'; c.font = 'bold 84px sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, 64, 68);
  return new THREE.CanvasTexture(cv);
}

// State terbang awal per misi.
function initialFlight(missionId) {
  if (missionId === 1 || missionId === 4) return { x: -1700, y: 150, z: -320, heading: 90, pitch: 0, roll: 0, speed: 150, throttle: 0.72, flaps: 0, gear: false, fuel: 100, hull: 100 };
  if (missionId === 2) return { x: -900, y: 380, z: -100, heading: 75, pitch: 0, roll: 0, speed: 140, throttle: 0.66, flaps: 0, gear: false, fuel: 100, hull: 100 };
  return { x: 300, y: 260, z: -1050, heading: 90, pitch: 0, roll: 0, speed: 165, throttle: 0.7, flaps: 1, gear: true, fuel: 100, hull: 100 };
}

// Satu langkah fisika arcade (dt detik). input: {pitch, roll, throttleDelta, flaps, gearToggle}
function stepFlight(f, input, dt, world) {
  const M = 0.514; // 1 kt -> m/s
  f.throttle = clamp(f.throttle + (input.throttleDelta || 0) * dt * 0.55, 0, 1);
  if (input.flaps !== undefined) f.flaps = input.flaps;
  if (input.gearToggle) f.gear = !f.gear;
  // Target kecepatan dari throttle + flap drag
  const flapDrag = f.flaps * 22;
  const targetKt = 40 + f.throttle * (CFG.maxKt - 40) - flapDrag;
  f.speed += clamp(targetKt - f.speed, -26 * dt, 18 * dt);
  // Pitch & roll dari input (dengan sedikit inersia)
  const pitchRate = (input.pitch || 0) * 0.55;
  const rollRate = (input.roll || 0) * 1.5;
  f.pitch = clamp(f.pitch + pitchRate * dt, -0.55, 0.55);
  f.roll = clamp(f.roll + rollRate * dt, -1.1, 1.1);
  if (!input.pitch) f.pitch *= Math.pow(0.4, dt);
  if (!input.roll) f.roll *= Math.pow(0.25, dt);
  // Belok mengikuti roll
  f.heading = (f.heading + rad2deg(-Math.sin(f.roll) * 0.55 * (f.speed / 150)) * dt + 360) % 360;
  // Kecepatan vertikal: pitch + sink saat lambat + efek flaps
  const vs = Math.sin(f.pitch) * f.speed * M + (f.speed < CFG.stallKt ? (CFG.stallKt - f.speed) * -0.35 : 0);
  f.vs = vs;
  const hdg = deg2rad(f.heading);
  const v = f.speed * M;
  f.x += Math.sin(hdg) * Math.cos(f.pitch) * v * dt;
  f.z += -Math.cos(hdg) * Math.cos(f.pitch) * v * dt;
  f.y += vs * dt;
  // Bahan bakar & batas dunia
  f.fuel = Math.max(0, f.fuel - dt * (0.02 + f.throttle * 0.05));
  f.x = clamp(f.x, -2200, 2200); f.z = clamp(f.z, -2200, 2200);
  f.y = clamp(f.y, 2, 900);
  // Terapkan ke mesh
  return f;
}

function applyFlightToMesh(plane, f) {
  plane.group.position.set(f.x, f.y, f.z);
  plane.group.rotation.set(0, 0, 0);
  plane.group.rotateY(deg2rad(f.heading));
  plane.group.rotateX(-f.pitch);
  plane.group.rotateZ(f.roll);
  plane.gear.visible = f.gear;
}
