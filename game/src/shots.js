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
    // R8: orbit pitch 0.12 → 0.06 — kamera lebih rendah, pandangan lebih
    // mendatar: massa salju foreground menyusut, langit & gunung naik.
    if (A.setCamOrbit) A.setCamOrbit(-0.11, 0.06);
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
    // R8: TARGET PINDAH ke pos ke-2 (760,-420, bukit hijau — BUKAN bukit
    // salju): pos pertama ditandai selesai (dropsDone 1/3 konsisten),
    // pesawat naik (200 → 210) & kamera menunduk (orbit +0.12) supaya
    // suar naik ke tengah frame; salju hanya jadi puncak jauh di latar.
    // Salju TIDAK diubah — hanya staging/posisi/kamera yang disentuh.
    A.setMission(2);
    f = A.state;
    // R9: pesawat geser selatan lagi (z -180 → -150) + kamera menunduk
    // lebih landai (orbit 0.06 → 0.02): pad target bergeser ke kiri frame
    // (px ~340-430) menjauh dari ekor/nozzle & glow afterburner, suar +
    // pad turun menjauhi garis sayap; lereng batu pucat bawah ikut turun
    // keluar frame. Turbin sudah dipindah di world.js. Salju TIDAK diubah.
    Object.assign(f, { x: 430, y: 240, z: -150, heading: 75, pitch: -0.03, roll: -0.18, speed: 121, throttle: 0.64, flaps: 0, gear: false, fuel: 36, hull: 72, vs: -3.8 });
    M.dropsDone = 1; M.score = 3750; M.combo = 1;
    // Hujan mengelilingi pesawat + satu kilat membeku di frame.
    if (window.__arunikaWorld) {
      // Pos pertama (bukit salju) sudah selesai di-drop → target aktif
      // berikutnya adalah pos ke-2 di bukit hijau (760,-420).
      window.__arunikaWorld.dropZones[0].done = true;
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
      // R7: kilat kedua di KIRI-depan pesawat (cerminan bolt kanan di
      // sumbu terbang: 634 m maju + 300 m ke kiri) + lampu kilatnya —
      // badai kini berbingkai kilat di kedua sisi.
      const hl = deg2rad(f.heading);
      const blx = f.x + Math.sin(hl) * 634 - Math.cos(hl) * 300;
      const blz = f.z - Math.cos(hl) * 634 - Math.sin(hl) * 300;
      if (window.__arunikaWorld.boltLeft) {
        window.__arunikaWorld.boltLeft.position.set(blx, 0, blz);
        window.__arunikaWorld.boltLeft.visible = true;
      }
      if (window.__arunikaWorld.boltGlowLeft) {
        window.__arunikaWorld.boltGlowLeft.position.set(blx, 500, blz);
        window.__arunikaWorld.boltGlowLeft.visible = true;
      }
      if (window.__arunikaWorld.lightningL) {
        window.__arunikaWorld.lightningL.intensity = 6;
        window.__arunikaWorld.lightningL.position.set(blx, 520, blz);
      }
      // R9: orbit pitch 0.06 → 0.02 — kamera lebih rendah, pandangan
      // lebih mendatar: lereng batu pucat foreground turun keluar frame,
      // langit & suar naik; pad menjauh dari garis sayap.
      if (A.setCamOrbit) A.setCamOrbit(0, 0.02);
    }
    M.message = 'OUTPOST CHARLIE · BUKIT ARUNIKA · 0.43 KM'; M.messageTimer = 99;
  } else if (name === '4') {
    // Shot 4: carrier touchdown + debrief grade S. Pesawat di x≈1330,
    // kamera chase digeser ke sisi utara dek (yaw +0.5) sehingga island
    // (sisi selatan dek, x=1460) jatuh di kiri-tengah frame — lolos dari
    // panel debrief kanan — dan pelat "07" di wajah barat island terbaca.
    A.setMission(3);
    f = A.state;
    Object.assign(f, { x: 1330, y: 16.5, z: -1060, heading: 90, pitch: 0, roll: 0, speed: 54, throttle: 0.1, flaps: 2, gear: true, fuel: 44, hull: 92 });
    // R9: orbit yaw 0.55 → 0.25 + pitch 0.14 → 0.05 — kamera lebih
    // membelakangi pesawat: ekor + ujung sayap kiri keluar dari bawah
    // panel debrief (proyeksi R8: wingL px 976, panel mulai 888; kini
    // wingL px ~888, panel dipersempit ke 340 px → tepi kiri 928,
    // jarak ~40 px), crane tetap lolos di kiri panel, dan pandangan
    // lebih mendatar → pita langit di atas gunung melebar.
    if (A.setCamOrbit) A.setCamOrbit(0.25, 0.05);
    // (kamera lebih tinggi malah mendorong pesawat turun di frame) +
    // kamera chase dimundurkan 13 → 17 m supaya hidung utuh di frame.
    // R9: dimundurkan lagi 17 → 19 m — pesawat mengecil, ekor + sayap
    // makin jauh dari panel debrief kanan.
    if (A.setCamDist) A.setCamDist(19);
    M.score = 14850; M.elapsed = 168;
    M.sinkRate = -1.9; M.centerlinePct = 97; M.wireCaught = 2;
    M.finishDebrief(f, 'KAWAT #2 DITANGKAP DI CVN-07 ARUNIKA PADA 54 KT (FLARE +2.0°). SWEEP DRONE PENUH & CADANGAN BAHAN BAKAR DISIPLIN.');
    M.message = ''; M.messageTimer = 0;
  }
  applyFlightToMesh(window.__arunikaPlane, f);
  A.freeze();
}
