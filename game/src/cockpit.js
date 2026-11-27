// cockpit.js — kokpit 3D: dashboard dengan gauge analog (canvas texture),
// rangka kanopi, dan HUD proyeksi (pitch ladder + flight path marker).
function buildCockpit(camera) {
  const rig = new THREE.Group();
  // Dashboard (panel gelap melengkung di bawah)
  const dashMat = new THREE.MeshPhongMaterial({ color: 0x1C2128, shininess: 30 });
  const dash = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.85, 0.5), dashMat);
  dash.position.set(0, -1.52, -2.2); dash.rotation.x = 0.25; rig.add(dash);
  // Glare shield — bibir tipis di atas panel, bukan balok tebal.
  const shield = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.05, 0.18), dashMat);
  shield.position.set(0, -0.34, -2.0); shield.rotation.x = -0.25; rig.add(shield);
  // Konsol samping Su-35: panel miring kiri/kanan dengan baris tombol.
  const btnDark = new THREE.MeshPhongMaterial({ color: 0x3A4048 });
  const btnLit = new THREE.MeshPhongMaterial({ color: 0x1E7A3A });
  for (const s of [-1, 1]) {
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.4, 1.2), dashMat);
    consoleBox.position.set(s * 1.75, -1.15, -1.95); consoleBox.rotation.x = 0.12; rig.add(consoleBox);
    for (let r = 0; r < 2; r++) for (let b = 0; b < 4; b++) {
      const btn = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.13), (r + b) % 3 === 0 ? btnLit : btnDark);
      btn.position.set(s * 1.75 + (r === 0 ? -0.13 : 0.13), -0.93, -2.32 + b * 0.24);
      btn.rotation.x = 0.12; rig.add(btn);
    }
  }
  // Pedestal tengah (antara dua MFD) + layar MCDU (R6: layar standby
  // biru polos R5 diganti halaman MCDU F-PLN — rencana rute, waypoint,
  // constraint & data perf, seperti MCDU Su-35 sungguhan).
  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.55, 0.3), dashMat);
  pedestal.position.set(0, -1.15, -1.95); rig.add(pedestal);
  const stbyCv = document.createElement('canvas'); stbyCv.width = 256; stbyCv.height = 192;
  const sg = stbyCv.getContext('2d');
  sg.fillStyle = '#03120C'; sg.fillRect(0, 0, 256, 192);
  sg.strokeStyle = '#20E8A0'; sg.lineWidth = 3; sg.strokeRect(4, 4, 248, 184);
  sg.fillStyle = '#FFB020'; sg.font = 'bold 22px monospace'; sg.textAlign = 'center'; // R7: judul MCDU 20→22px
  sg.fillText('MCDU · F-PLN', 128, 30);
  sg.strokeStyle = '#20E8A0'; sg.lineWidth = 1;
  sg.beginPath(); sg.moveTo(12, 40); sg.lineTo(244, 40); sg.stroke();
  sg.font = 'bold 17px monospace'; sg.textAlign = 'left'; // R7: baris MCDU 15→17px
  const mcduRows = [
    ['#E8F2E8', 'DEP  ARUNIKA', 'RWY 09'],
    ['#20E8A0', 'GATE1  RING RUN', '8.2 NM'],
    ['#20E8A0', 'GATE4  RIDGE', '4.6 NM'],
    ['#20E8A0', 'GATE8  FINAL', '0.3 NM'],
    ['#FFB020', 'DEST RWY 09', 'ILS 109.9'],
    ['#7AE8A0', 'SPD 148 KT', 'ALT 340 FT'],
  ];
  mcduRows.forEach(([col, left, right], i) => {
    const y = 62 + i * 19; // R7: spasi baris MCDU 18→19 (font lebih besar)
    sg.fillStyle = col; sg.fillText(left, 14, y);
    sg.textAlign = 'right'; sg.fillText(right, 242, y); sg.textAlign = 'left';
  });
  sg.strokeStyle = '#20E8A0'; sg.beginPath(); sg.moveTo(12, 168); sg.lineTo(244, 168); sg.stroke();
  sg.fillStyle = '#FFB020'; sg.fillText('FUEL 78% · WIND 05KT', 14, 185);
  const stbyTex = new THREE.CanvasTexture(stbyCv);
  const stby = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.36), // R7: layar MCDU diperbesar 0.42→0.5 (teks lebih terbaca di shot 2)
    new THREE.MeshBasicMaterial({ map: stbyTex, transparent: true }));
  stby.position.set(0, -0.70, -1.79); stby.rotation.x = 0.25; rig.add(stby); // R7: layar MCDU naik & maju — semua baris lolos dari pedestal & grip stick
  // Rangka kanopi: satu busur tipis di depan + tiang samping (R5: tube
  // 0.02 → 0.012 — strut hitam sebelumnya terlalu tebal di frame kokpit).
  const frameMat = new THREE.MeshPhongMaterial({ color: 0x2E343C, shininess: 20 });
  const arch = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.012, 8, 24, Math.PI), frameMat);
  arch.position.set(0, -0.55, -2.3);
  rig.add(arch);
  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 2.4, 6), frameMat);
    side.position.set(s * 2.32, 0.3, -2.3); side.rotation.z = s * 0.12; rig.add(side);
  }
  // Stick di tengah bawah (center stick Su-35) + throttle kiri.
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.9, 8), frameMat);
  stick.position.set(0, -1.35, -1.6); stick.rotation.x = 0.3; rig.add(stick);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 0.16), new THREE.MeshPhongMaterial({ color: 0x2A2F36 }));
  grip.position.set(0, -1.05, -1.72); rig.add(grip); // R7: grip stick turun 0.1 — tidak lagi menutupi baris bawah MCDU
  // Throttle quadrant kiri (Su-35: throttle di konsol kiri).
  const thrBase = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.5, 0.9), dashMat);
  thrBase.position.set(-1.55, -1.25, -1.6); rig.add(thrBase);
  const thrLever = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.55, 8), frameMat);
  thrLever.position.set(-1.55, -0.95, -1.75); thrLever.rotation.x = 0.5; rig.add(thrLever);
  const thrGrip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 0.3), new THREE.MeshPhongMaterial({ color: 0x3A4048 }));
  thrGrip.position.set(-1.55, -0.72, -1.88); rig.add(thrGrip);
  // HUD combiner tengah: kaca transparan di garis pandang (pitch ladder
  // digambar per frame di canvas HUD).
  const hudCv = document.createElement('canvas'); hudCv.width = 512; hudCv.height = 256;
  const hudTex = new THREE.CanvasTexture(hudCv);
  const hud = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.66),
    new THREE.MeshBasicMaterial({ map: hudTex, transparent: true, opacity: 0.96, depthWrite: false }));
  hud.position.set(0, 0.3, -2.05); // R7: kaca HUD naik 0.24→0.30 — baris status bawah tidak lagi tertutup dash
  rig.add(hud);
  // Penyangga combiner HUD (batang tipis di bawah kaca HUD).
  const hudBar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.05, 0.1), dashMat);
  hudBar.position.set(0, -0.06, -2.05); // R7: penyangga ikut naik bersama kaca HUD rig.add(hudBar);
  // MFD kiri (radar terrain) + MFD kanan (data misi) — glass cockpit Su-35:
  // dua layar warna besar kiri-kanan, tanpa gauge analog bundar.
  const lMfdCv = document.createElement('canvas'); lMfdCv.width = 512; lMfdCv.height = 256;
  const lMfdTex = new THREE.CanvasTexture(lMfdCv);
  const lMfd = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.59),
    new THREE.MeshBasicMaterial({ map: lMfdTex, transparent: true }));
  lMfd.position.set(-1.08, -0.52, -1.7); lMfd.rotation.x = 0.25;
  rig.add(lMfd);
  // MFD (multi-function display) kanan — radar terrain + data misi hidup.
  const mfdCv = document.createElement('canvas'); mfdCv.width = 512; mfdCv.height = 256;
  const mfdTex = new THREE.CanvasTexture(mfdCv);
  const mfd = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.59),
    new THREE.MeshBasicMaterial({ map: mfdTex, transparent: true }));
  mfd.position.set(1.08, -0.52, -1.7); mfd.rotation.x = 0.25;
  rig.add(mfd);
  // Bezel MFI-35: bingkai + tombol samping khas Su-35 di tiap MFD.
  const bezelMat = new THREE.MeshPhongMaterial({ color: 0x23282E, shininess: 25 });
  const bezBtnMat = new THREE.MeshPhongMaterial({ color: 0x4A525A });
  for (const mx of [-1.08, 1.08]) {
    const bezTop = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.06, 0.05), bezelMat);
    bezTop.position.set(mx, -0.2, -1.71); bezTop.rotation.x = 0.25; rig.add(bezTop);
    const bezBot = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.06, 0.05), bezelMat);
    bezBot.position.set(mx, -0.84, -1.71); bezBot.rotation.x = 0.25; rig.add(bezBot);
    for (const sx of [-1, 1]) {
      const bezSide = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.7, 0.05), bezelMat);
      bezSide.position.set(mx + sx * 0.61, -0.52, -1.71); bezSide.rotation.x = 0.25; rig.add(bezSide);
      for (let b = 0; b < 3; b++) {
        const bezBtn = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.04), bezBtnMat);
        bezBtn.position.set(mx + sx * 0.66, -0.72 + b * 0.2, -1.71); bezBtn.rotation.x = 0.25; rig.add(bezBtn);
      }
    }
  }
  rig.visible = false;
  camera.add(rig);
  return { rig, mfdCanvas: mfdCv, mfdTex, lMfdCanvas: lMfdCv, lMfdTex, hudCanvas: hudCv, hudTex, stbyCanvas: stbyCv, stbyTex };
}

function drawGauges(cockpit, f, M, world) {
  if (M && world) {
    drawLeftMFD(cockpit, f, M, world);
    drawRightMFD(cockpit, f, M, world);
  }
  drawMCDU(cockpit, f, M);
  drawHUD(cockpit, f, M);
}

// MCDU tengah: digambar ulang tiap frame — SPD/ALT/FUEL & jarak target hidup.
function drawMCDU(cockpit, f, M) {
  const sg = cockpit.stbyCanvas.getContext('2d');
  sg.fillStyle = '#03120C'; sg.fillRect(0, 0, 256, 192);
  sg.strokeStyle = '#20E8A0'; sg.lineWidth = 3; sg.strokeRect(4, 4, 248, 184);
  sg.fillStyle = '#FFB020'; sg.font = 'bold 22px monospace'; sg.textAlign = 'center'; // R7: judul MCDU 20→22px
  sg.fillText('MCDU · F-PLN', 128, 30);
  sg.strokeStyle = '#20E8A0'; sg.lineWidth = 1;
  sg.beginPath(); sg.moveTo(12, 40); sg.lineTo(244, 40); sg.stroke();
  sg.font = 'bold 17px monospace'; sg.textAlign = 'left'; // R7: baris MCDU 15→17px
  const ringLabel = (M && M.ringsPassed >= 8) ? 'FINAL RWY09' : 'GATE ' + ((M ? M.ringsPassed : 0) + 1) + '/8';
  const tgtKm = M && M.id === 2 ? 'DROP ' + Math.max(0, 3 - M.dropsDone) + '/3'
    : (M && (M.id === 1 || M.id === 4)) ? ringLabel : 'CVN-07';
  const mcduRows = [
    ['#E8F2E8', 'DEP  ARUNIKA', 'RWY 09'],
    ['#20E8A0', 'NEXT ' + tgtKm, 'ILS 109.9'],
    ['#20E8A0', 'SPD ' + Math.round(f.speed) + ' KT', 'ALT ' + Math.round(f.y * 3.28) + ' FT'],
    ['#20E8A0', 'HDG ' + String(Math.round(f.heading)).padStart(3, '0') + '°', 'VSI ' + Math.round((f.vs || 0) * 196.85)],
    ['#FFB020', 'DEST RWY 09', 'FLP ' + (f.flaps === 2 ? 'LAND' : f.flaps === 1 ? 'T/O' : 'UP')],
    ['#7AE8A0', 'FUEL ' + Math.round(f.fuel) + '%', 'HULL ' + Math.round(f.hull) + '%'],
  ];
  mcduRows.forEach(([col, left, right], i) => {
    const y = 62 + i * 19; // R7: spasi baris MCDU 18→19 (font lebih besar)
    sg.fillStyle = col; sg.fillText(left, 14, y);
    sg.textAlign = 'right'; sg.fillText(right, 242, y); sg.textAlign = 'left';
  });
  sg.strokeStyle = '#20E8A0'; sg.beginPath(); sg.moveTo(12, 168); sg.lineTo(244, 168); sg.stroke();
  sg.fillStyle = '#FFB020'; sg.fillText((f.gear ? 'GEAR DN' : 'GEAR UP') + ' · WIND ' + CFG.missions[M ? M.id - 1 : 0].windKt + 'KT', 14, 185);
  cockpit.stbyTex.needsUpdate = true;
}

// MFD kiri: radar terrain (hijau) + sapuan + target.
function drawLeftMFD(cockpit, f, M, world) {
  const c = cockpit.lMfdCanvas.getContext('2d');
  const W = 512, H = 256;
  c.clearRect(0, 0, W, H);
  c.fillStyle = 'rgba(4,12,8,0.95)'; c.fillRect(0, 0, W, H);
  const sc = 220 / 4400, ox = 18, oy = 18;
  c.save(); c.beginPath(); c.rect(ox, oy, 220, 220); c.clip();
  c.fillStyle = '#04140C'; c.fillRect(ox, oy, 220, 220);
  c.fillStyle = '#1E7A3A';
  for (let gx = -36; gx <= 36; gx++) for (let gz = -36; gz <= 36; gz++) {
    if (terrainH(gx * 60, gz * 60) > 3) c.fillRect(ox + 110 + gx * 60 * sc, oy + 110 + gz * 60 * sc, 2, 2);
  }
  // Range ring radar (1 / 2 / 3 KM) berpusat di posisi pesawat.
  const px0 = ox + 110 + f.x * sc, py0 = oy + 110 + f.z * sc;
  c.strokeStyle = 'rgba(32,232,160,0.4)'; c.lineWidth = 1;
  for (const rr of [50, 100, 150]) { c.beginPath(); c.arc(px0, py0, rr, 0, Math.PI * 2); c.stroke(); }
  c.fillStyle = 'rgba(32,232,160,0.8)'; c.font = '11px monospace'; c.textAlign = 'left';
  c.fillText('1KM', px0 + 4, py0 - 50); c.fillText('2KM', px0 + 4, py0 - 100);
  c.strokeStyle = '#E8F2E8'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(ox + 110 + CFG.runway.x0 * sc, oy + 110); c.lineTo(ox + 110 + CFG.runway.x1 * sc, oy + 110); c.stroke();
  c.fillStyle = '#FFB020'; c.fillRect(ox + 110 + CFG.carrier.x * sc - 3, oy + 110 + CFG.carrier.z * sc - 2, 6, 4);
  let tx = null, tz = null;
  if ((M.id === 1 || M.id === 4) && world.rings[M.ringsPassed]) { tx = world.rings[M.ringsPassed].position.x; tz = world.rings[M.ringsPassed].position.z; }
  if (M.id === 2) { const z = world.dropZones.find(z => !z.done); if (z) { tx = z.x; tz = z.z; } }
  if (M.id === 3 || M.id === 5) { tx = CFG.carrier.x; tz = CFG.carrier.z; }
  if (tx !== null) {
    c.strokeStyle = '#FFB020'; c.lineWidth = 2;
    c.beginPath(); c.arc(ox + 110 + tx * sc, oy + 110 + tz * sc, 6, 0, Math.PI * 2); c.stroke();
    c.fillStyle = '#FFB020'; c.beginPath(); c.arc(ox + 110 + tx * sc, oy + 110 + tz * sc, 2, 0, Math.PI * 2); c.fill();
  }
  const sweep = (performance.now() / 1400) % (Math.PI * 2);
  const px = ox + 110 + f.x * sc, py = oy + 110 + f.z * sc;
  c.strokeStyle = 'rgba(32,232,160,0.55)'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.cos(sweep) * 130, py + Math.sin(sweep) * 130); c.stroke();
  c.save(); c.translate(px, py); c.rotate(deg2rad(f.heading));
  c.fillStyle = '#FFFFFF';
  c.beginPath(); c.moveTo(0, -6); c.lineTo(4, 4); c.lineTo(0, 1); c.lineTo(-4, 4); c.closePath(); c.fill();
  c.restore();
  c.restore();
  // Tombol bezel MFI (baris atas/bawah layar radar, di luar area clip).
  c.fillStyle = '#3A4A3A';
  for (let b = 0; b < 10; b++) { c.fillRect(ox + 8 + b * 21, oy - 12, 14, 7); c.fillRect(ox + 8 + b * 21, oy + 226, 14, 7); }
  c.strokeStyle = '#20E8A0'; c.lineWidth = 2; c.strokeRect(ox, oy, 220, 220);
  // Data kanan MFD kiri: label radar + jarak target.
  c.fillStyle = '#FFB020'; c.font = 'bold 17px monospace'; c.textAlign = 'left';
  c.fillText('MFD-L · RADAR', 258, 44);
  c.fillStyle = '#20E8A0';
  c.fillText('IRBIS-E · TWS', 258, 74);
  c.fillText('RNG 4.4 KM', 258, 104);
  c.fillText('HDG ' + String(Math.round(f.heading)).padStart(3, '0') + '°', 258, 134);
  c.fillText('ALT ' + Math.round(f.y * 3.28) + ' FT', 258, 164);
  c.fillText('TGT ' + (tx !== null ? Math.round(Math.hypot(tx - f.x, tz - f.z) / 100) / 10 + ' KM' : '--'), 258, 194);
  c.fillText('WIND ' + CFG.missions[M.id - 1].windKt + ' KT', 258, 224);
  cockpit.lMfdTex.needsUpdate = true;
}

// MFD kanan: data mesin + penerbangan digital (glass cockpit Su-35).
function drawRightMFD(cockpit, f, M, world) {
  const c = cockpit.mfdCanvas.getContext('2d');
  const W = 512, H = 256;
  c.clearRect(0, 0, W, H);
  c.fillStyle = 'rgba(4,12,8,0.95)'; c.fillRect(0, 0, W, H);
  c.strokeStyle = '#20E8A0'; c.lineWidth = 2; c.strokeRect(8, 8, W - 16, H - 16);
  // Tombol bezel MFI (baris atas layar).
  c.fillStyle = '#3A4A3A';
  for (let b = 0; b < 10; b++) c.fillRect(20 + b * 47, 12, 30, 6);
  c.fillStyle = '#FFB020'; c.font = 'bold 19px monospace'; c.textAlign = 'left';
  c.fillText('MFD-R · ENGINE DATA', 24, 40);
  // Kolom kiri: bar mesin AL-41F-1S (N1 kiri/kanan, EGT, FUEL).
  const n1L = Math.round(f.throttle * 100), n1R = Math.round(f.throttle * 97);
  const egt = Math.round(480 + f.throttle * 380);
  const bars = [
    ['ENG L', n1L, 100, '%'], ['ENG R', n1R, 100, '%'],
    ['EGT', egt, 1000, 'C'], ['FUEL', Math.round(f.fuel), 100, '%'],
  ];
  bars.forEach(([label, val, max, unit], i) => {
    const y = 70 + i * 32;
    c.fillStyle = '#20E8A0'; c.font = 'bold 15px monospace'; c.textAlign = 'left';
    c.fillText(label, 24, y);
    c.fillStyle = '#0A2A1A'; c.fillRect(96, y - 12, 150, 14);
    c.fillStyle = val < 40 && label === 'FUEL' ? '#FF5A4A' : '#20E8A0';
    c.fillRect(96, y - 12, Math.max(2, 150 * clamp(val / max, 0, 1)), 14);
    c.fillStyle = '#E8F2E8'; c.font = 'bold 14px monospace';
    c.fillText(String(val) + unit, 252, y);
  });
  // Kolom kanan: data penerbangan digital.
  const lines = [
    'SPD ' + Math.round(f.speed) + ' KT',
    'ALT ' + Math.round(f.y * 3.28) + ' FT',
    'HDG ' + String(Math.round(f.heading)).padStart(3, '0') + '°',
    'HULL ' + Math.round(f.hull) + '%',
    'SCORE ' + M.score.toLocaleString('en-US'),
    f.gear ? 'GEAR DN · FLP ' + (f.flaps === 2 ? 'LAND' : f.flaps === 1 ? 'T/O' : 'UP') : 'GEAR UP · FLP ' + (f.flaps === 2 ? 'LAND' : f.flaps === 1 ? 'T/O' : 'UP'),
    'SYS NOMINAL',
  ];
  lines.forEach((t, i) => {
    c.fillStyle = i === 6 ? '#7AE8A0' : '#20E8A0';
    c.font = 'bold 15px monospace'; c.textAlign = 'left';
    c.fillText(t, 316, 70 + i * 22);
  });
  // Baris status misi (bawah, muat penuh).
  c.fillStyle = '#FFB020'; c.font = 'bold 15px monospace';
  c.fillText(missionStatus(M).slice(0, 34), 24, 232);
  cockpit.mfdTex.needsUpdate = true;
}

// HUD combiner tengah: pitch ladder + flight path marker + tape SPD/ALT/HDG.
function drawHUD(cockpit, f, M) {
  const c = cockpit.hudCanvas.getContext('2d');
  const W = 512, H = 256;
  c.clearRect(0, 0, W, H);
  const cx = W / 2, cy = H / 2 - 4; // Ladder naik sedikit: label bawah & baris status tidak terpotong dash.
  // Pita heading atas (tengah = heading pesawat).
  c.fillStyle = '#7AE8A0'; c.font = 'bold 13px monospace'; c.textAlign = 'center';
  c.strokeStyle = '#7AE8A0'; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(96, 30); c.lineTo(416, 30); c.stroke();
  for (let d = -30; d <= 30; d += 10) {
    const h = Math.round((f.heading + d + 360) % 360);
    const x = cx + d * 4.4;
    const major = d % 30 === 0;
    c.beginPath(); c.moveTo(x, 30); c.lineTo(x, major ? 18 : 24); c.stroke();
    if (major) c.fillText(h === 0 ? 'N' : h === 90 ? 'E' : h === 180 ? 'S' : h === 270 ? 'W' : String(h).padStart(3, '0'), x, 14);
  }
  c.fillStyle = '#FFB020';
  c.beginPath(); c.moveTo(cx, 32); c.lineTo(cx - 6, 42); c.lineTo(cx + 6, 42); c.closePath(); c.fill();
  // Pitch ladder (±30°) — berputar & bergeser mengikuti sikap pesawat.
  // R6: tiap garis & label digambar 2 lapis (bayangan gelap tebal di bawah,
  // hijau di atas) supaya ladder terbaca di atas gunung terang, bukan
  // tenggelam; lebar dipersempit 56 → 48 agar tidak menabrak tape.
  c.save();
  c.translate(cx, cy); c.rotate(f.roll * 0.6); c.translate(0, f.pitch * 130);
  c.font = 'bold 14px monospace'; c.textAlign = 'center';
  function hudLine(x0, y0, x1, y1) {
    c.strokeStyle = 'rgba(4,12,8,0.9)'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    c.strokeStyle = '#7AE8A0'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
  }
  function hudLabel(txt, x, y) {
    c.fillStyle = 'rgba(4,12,8,0.9)'; c.fillText(txt, x + 1, y + 1);
    c.fillStyle = '#7AE8A0'; c.fillText(txt, x, y);
  }
  // R7: ladder dipersempit 48→40 & garis horizon 90→70 — tidak lagi
  // menumpuk gunung selebar sebelumnya; label mendekat ke garis.
  for (const deg of [-30, -20, -10, 10, 20, 30]) {
    const y = -deg * 3.2;
    const w = 40;
    hudLine(-w, y, w, y);
    hudLabel(String(Math.abs(deg)), -w - 14, y + 5);
    hudLabel(String(Math.abs(deg)), w + 14, y + 5);
  }
  hudLine(-70, 0, 70, 0);
  c.restore();
  // Flight path marker (lingkaran + sayap) + braket AoA di bawahnya —
  // bayangan gelap yang sama supaya tidak hilang di atas terrain terang.
  c.strokeStyle = 'rgba(4,12,8,0.9)'; c.lineWidth = 5.5;
  c.beginPath(); c.arc(cx, cy, 12, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.moveTo(cx - 26, cy); c.lineTo(cx - 12, cy); c.moveTo(cx + 12, cy); c.lineTo(cx + 26, cy); c.stroke();
  c.beginPath(); c.moveTo(cx, cy - 12); c.lineTo(cx, cy - 24); c.stroke();
  c.beginPath(); c.moveTo(cx - 8, cy + 22); c.lineTo(cx, cy + 30); c.lineTo(cx + 8, cy + 22); c.stroke();
  c.strokeStyle = '#7AE8A0'; c.lineWidth = 2.5;
  c.beginPath(); c.arc(cx, cy, 12, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.moveTo(cx - 26, cy); c.lineTo(cx - 12, cy); c.moveTo(cx + 12, cy); c.lineTo(cx + 26, cy); c.stroke();
  c.beginPath(); c.moveTo(cx, cy - 12); c.lineTo(cx, cy - 24); c.stroke();
  c.beginPath(); c.moveTo(cx - 8, cy + 22); c.lineTo(cx, cy + 30); c.lineTo(cx + 8, cy + 22); c.stroke();
  // Tape SPD kiri (tengah = kecepatan sekarang).
  drawTape(c, 8, cy, Math.round(f.speed), 40, 20, 'KT');
  // Tape ALT kanan (tengah = ketinggian sekarang, langkah 200 FT).
  drawTape(c, W - 58, cy, Math.round(f.y * 3.28), 400, 200, 'FT');
  // Baris status bawah HUD: gear + flaps + throttle.
  c.fillStyle = '#7AE8A0'; c.font = 'bold 13px monospace'; c.textAlign = 'center';
  c.fillText((f.gear ? 'GEAR DN' : 'GEAR UP') + ' · FLP ' + (f.flaps === 2 ? 'LAND' : f.flaps === 1 ? 'T/O' : 'UP') + ' · THR ' + Math.round(f.throttle * 100) + '%', cx, H - 18);
  cockpit.hudTex.needsUpdate = true;
}

// Satu tape vertikal (SPD/ALT): garis + tick + kotak nilai tengah.
function drawTape(c, x, cy, val, span, step, unit) {
  const w = 50, h = 130, top = cy - h / 2;
  c.strokeStyle = '#7AE8A0'; c.lineWidth = 1.5;
  c.strokeRect(x, top, w, h);
  c.fillStyle = '#7AE8A0'; c.font = 'bold 11px monospace'; c.textAlign = 'center';
  c.fillText(unit, x + w / 2, top - 6);
  c.font = '11px monospace';
  for (let d = -span; d <= span; d += step) {
    const y = cy - (d / span) * (h / 2);
    c.beginPath(); c.moveTo(x + w - 10, y); c.lineTo(x + w, y); c.stroke();
    if (Math.abs(d) % (step * 2) === 0) c.fillText(String(Math.max(0, val + d)), x + w / 2 - 6, y + 4);
  }
  c.fillStyle = 'rgba(122,232,160,0.25)'; c.fillRect(x, cy - 11, w, 22);
  c.fillStyle = '#7AE8A0'; c.font = 'bold 15px monospace';
  c.fillText(String(val), x + w / 2, cy + 5);
}

