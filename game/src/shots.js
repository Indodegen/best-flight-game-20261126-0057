// shots.js — staging deterministik untuk 4 screenshot entry.
// Dipanggil dari main.js saat URL membawa ?shot=N. Menempatkan pesawat,
// misi, kamera & cuaca pada momen trailer, lalu membekukan fisika.
// PENTING: setMission dulu (mengganti objek flight), baru ambil A.state.
function stageShot(name) {
  const A = window.Arunika;
  const M = A.mission;
  A.start();
  let f;
  if (name === '1') {
    // Shot 1: chase golden-hour, cincin terakhir di depan, laut utara +
    // jembatan + kapal + kota di frame (pesawat agak ke utara, heading 86°).
    A.setMission(1);
    f = A.state;
    Object.assign(f, { x: -520, y: 105, z: -140, heading: 86, pitch: -0.02, roll: -0.12, speed: 148, throttle: 0.72, flaps: 0, gear: false, fuel: 78, hull: 96, vs: -4.8 });
    M.ringsPassed = 7; M.score = 9450; M.combo = 1;
    if (window.__arunikaWorld) window.__arunikaWorld.rings.forEach((r, i) => { r.visible = i === 7; });
    if (window.__arunikaView === 'cockpit') A.toggleView();
    M.message = 'GATE 8 · FINAL APPROACH RWY 09 · 0.28 KM'; M.messageTimer = 99;
  } else if (name === '2') {
    // Shot 2: kokpit, final approach runway 09, gear down, flaps land.
    // R5: pesawat dimajukan (-700 → -560) & direndahkan (42 → 30) supaya
    // angka "09" & threshold jauh lebih besar di frame.
    A.setMission(1);
    f = A.state;
    Object.assign(f, { x: -560, y: 30, z: 6, heading: 90, pitch: -0.06, roll: 0.01, speed: 87, throttle: 0.46, flaps: 2, gear: true, fuel: 69, hull: 96, vs: -2.8 });
    M.ringsPassed = 8; M.score = 11850; M.combo = 1;
    if (window.__arunikaWorld) window.__arunikaWorld.rings.forEach(r => { r.visible = false; });
    if (window.__arunikaView !== 'cockpit') A.toggleView();
    M.message = 'LAND AT RWY 09 · GEAR DN · FLAPS LAND · 0.30 KM'; M.messageTimer = 99;
  } else if (name === '3') {
    // Shot 3: badai malam, hujan, suar drop zone di depan.
    A.setMission(2);
    f = A.state;
    Object.assign(f, { x: -640, y: 330, z: -520, heading: 68, pitch: -0.03, roll: -0.18, speed: 121, throttle: 0.64, flaps: 0, gear: false, fuel: 36, hull: 72, vs: -3.8 });
    M.dropsDone = 1; M.score = 3750; M.combo = 1;
    // Hujan mengelilingi pesawat + satu kilat membeku di frame.
    if (window.__arunikaWorld) {
      window.__arunikaWorld.rain.position.set(f.x, f.y - 40, f.z);
      window.__arunikaWorld.lightning.intensity = 8;
      window.__arunikaWorld.lightning.position.set(f.x + 700, 520, f.z + 40);
      // Bolt kilat di kanan-depan pesawat (tidak lagi melintasi kompas/toast),
      // plus glow di pangkalnya agar terbaca sebagai kilat, bukan goresan.
      if (window.__arunikaWorld.bolt) {
        window.__arunikaWorld.bolt.position.set(f.x + 700, 0, f.z + 40);
        window.__arunikaWorld.bolt.visible = true;
      }
      if (window.__arunikaWorld.boltGlow) {
        window.__arunikaWorld.boltGlow.position.set(f.x + 700, 500, f.z + 40);
        window.__arunikaWorld.boltGlow.visible = true;
      }
      // R5: orbit kamera direndahkan (pitch 0.12 → -0.10) — pandangan lebih
      // mendatar, horizon turun di frame, porsi salju bawah berkurang.
      // Tekstur/warna salju TIDAK diubah, hanya framing.
      if (A.setCamOrbit) A.setCamOrbit(0, -0.10);
    }
    M.message = 'OUTPOST BRAVO · GLACIER CAMP · 0.29 KM'; M.messageTimer = 99;
  } else if (name === '4') {
    // Shot 4: carrier touchdown + debrief grade S. Pesawat di x≈1330,
    // kamera chase digeser ke sisi utara dek (yaw +0.5) sehingga island
    // (sisi selatan dek, x=1460) jatuh di kiri-tengah frame — lolos dari
    // panel debrief kanan — dan pelat "07" di wajah barat island terbaca.
    A.setMission(3);
    f = A.state;
    Object.assign(f, { x: 1330, y: 16.5, z: -1060, heading: 90, pitch: 0, roll: 0, speed: 54, throttle: 0.1, flaps: 2, gear: true, fuel: 44, hull: 92 });
    if (A.setCamOrbit) A.setCamOrbit(0.55, 0.14); // R5: pitch 0.17 → 0.14
    // (kamera lebih tinggi malah mendorong pesawat turun di frame) +
    // kamera chase dimundurkan 13 → 17 m supaya hidung utuh di frame.
    if (A.setCamDist) A.setCamDist(17);
    M.score = 14850; M.elapsed = 168;
    M.sinkRate = -1.9; M.centerlinePct = 97; M.wireCaught = 2;
    M.finishDebrief(f, 'KAWAT #2 DITANGKAP DI CVN-07 ARUNIKA PADA 54 KT (FLARE +2.0°). SWEEP DRONE PENUH & CADANGAN BAHAN BAKAR DISIPLIN.');
    M.message = ''; M.messageTimer = 0;
  }
  applyFlightToMesh(window.__arunikaPlane, f);
  A.freeze();
}
