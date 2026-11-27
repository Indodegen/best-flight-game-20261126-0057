// missions.js — logika 3 misi: cincin, supply drop, carrier landing + skor & debrief.
function createMissionManager() {
  const M = {
    id: 1, phase: 'fly', // fly | debrief | done
    score: 0, combo: 1, comboTimer: 0,
    ringsPassed: 0, dropsDone: 0, dropsTotal: 3,
    startTime: 0, elapsed: 0,
    message: '', messageTimer: 0,
    sinkRate: 0, centerlinePct: 0, wireCaught: 0,
    debrief: null, crashed: false,
  };
  M.start = function (id, now) {
    M.id = id; M.phase = 'fly'; M.score = 0; M.combo = 1;
    M.ringsPassed = 0; M.dropsDone = 0; M.elapsed = 0; M.startTime = now;
    M.debrief = null; M.crashed = false; M.wireCaught = 0;
    M.message = id === 1 ? 'LEWATI 8 CINCIN, LALU MENDARAT RWY 09'
      : id === 2 ? 'JATUHKAN SUPLAI DI ATAS SUAR ORANYE (SPASI)'
      : id === 4 ? 'TIME TRIAL: 8 CINCIN SECEPAT MUNGKIN — PAR 2:30'
      : id === 5 ? 'CARRIER DI BADAI — VISIBILITAS RENDAH, FLARE PELAN'
      : 'TANGKAP KAWAT DI CVN-07 — FLARE PELAN, TETAP DI GARIS TENGAH';
    M.messageTimer = 6;
  };
  M.addScore = function (pts, label) {
    const p = pts * M.combo;
    M.score += p;
    M.message = '+' + p.toLocaleString('en-US') + '  ' + label + (M.combo > 1 ? '  ·  COMBO x' + M.combo : '');
    M.messageTimer = 3.5;
    M.combo = Math.min(5, M.combo + 1); M.comboTimer = 8;
  };
  // Dipanggil tiap frame dari main.js.
  M.update = function (f, world, dt) {
    if (M.phase !== 'fly') return;
    M.elapsed += dt;
    if (M.comboTimer > 0) { M.comboTimer -= dt; if (M.comboTimer <= 0) M.combo = 1; }
    if (M.messageTimer > 0) M.messageTimer -= dt;
    const hdg = deg2rad(f.heading);

    if (M.id === 1 || M.id === 4) {
      // Cincin berikutnya
      const ring = world.rings[M.ringsPassed];
      if (ring) {
        const d = Math.hypot(f.x - ring.position.x, f.y - ring.position.y, f.z - ring.position.z);
        if (d < 30) {
          M.ringsPassed++;
          ring.visible = false;
          M.addScore(1200, 'CINCIN ' + M.ringsPassed + '/8');
          if (M.ringsPassed === 8) { M.message = 'SEMUA CINCIN! MENDARAT DI RWY 09 — GEAR (G), FLAPS (F)'; M.messageTimer = 6; }
        }
      }
      // Cek pendaratan runway
      checkRunwayLanding(M, f, world, dt);
    } else if (M.id === 2) {
      const zone = world.dropZones.find(z => !z.done);
      if (zone) {
        const d = Math.hypot(f.x - zone.x, f.z - zone.z);
        const alt = f.y - zone.y;
        if (d < 60 && alt > 25 && alt < 220) M.nearDrop = zone; else M.nearDrop = null;
      }
      checkCrash(M, f, world);
    } else if (M.id === 3 || M.id === 5) {
      checkCarrierLanding(M, f, world, dt);
      checkCrash(M, f, world);
    }
    // Fuel habis = darurat
    if (f.fuel <= 0 && M.phase === 'fly') {
      M.crashed = true; M.finishDebrief(f, 'FUEL HABIS — MESIN MATI');
    }
  };
  M.drop = function (f, world) {
    if (M.id !== 2 || M.phase !== 'fly') return;
    const zone = M.nearDrop;
    if (!zone) { M.message = 'BELUM DI ATAS POS — CARI SUAR ORANYE'; M.messageTimer = 2.5; return; }
    zone.done = true; zone.group.children[0].material.color.setHex(0x20C860);
    M.dropsDone++;
    M.addScore(2500, 'SUPLAI TIBA — POS ' + M.dropsDone + '/3');
    if (M.dropsDone === 3) {
      M.message = 'SEMUA SUPLAI TIBA! KEMBALI & MENDARAT RWY 09';
      M.messageTimer = 6;
      M.id = 2.5; // fase pulang: mendarat di runway
    }
  };
  // Fase pulang misi 2: mendarat runway juga menyelesaikan misi.
  M.tryFinishAfterDrop = function (f, world, dt) {
    if (M.id === 2.5) checkRunwayLanding(M, f, world, dt);
  };
  M.finishDebrief = function (f, note) {
    M.phase = 'debrief';
    const sink = Math.abs(M.sinkRate);
    let grade = 'C';
    if (!M.crashed && sink < 2.2 && M.centerlinePct > 85) grade = 'S';
    else if (!M.crashed && sink < 3.5 && M.centerlinePct > 70) grade = 'A';
    else if (!M.crashed && sink < 5) grade = 'B';
    const mins = Math.floor(M.elapsed / 60), secs = Math.floor(M.elapsed % 60);
    M.debrief = {
      grade, note: note || (M.crashed ? 'PESAWAT RUSAK' : 'PENDARATAN BERHASIL'),
      sinkRate: sink.toFixed(1) + ' m/s' + (sink < 2.2 ? '  (BUTTER)' : sink < 3.5 ? '  (HALUS)' : '  (KERAS)'),
      centerline: Math.round(M.centerlinePct) + '%',
      fuel: Math.round(f.fuel) + '%', hull: Math.round(f.hull) + '%',
      time: mins + ':' + String(secs).padStart(2, '0'),
      score: M.score.toLocaleString('en-US'),
      rings: M.ringsPassed + '/8', drops: M.dropsDone + '/3',
      wire: M.wireCaught ? 'KAWAT #' + M.wireCaught : '—',
    };
  };
  return M;
}

function checkRunwayLanding(M, f, world, dt) {
  const rw = CFG.runway;
  const ground = terrainH(f.x, f.z);
  const onStrip = f.x > rw.x0 - 10 && f.x < rw.x1 + 10 && Math.abs(f.z - rw.z) < rw.width / 2 + 4;
  if (!onStrip) { checkCrash(M, f, world); return; }
  if (f.y <= ground + 2.2) {
    // Sudah di tanah: evaluasi pendaratan
    const sink = Math.abs(f.vs || 0);
    M.sinkRate = f.vs || -1;
    const center = clamp(1 - Math.abs(f.z - rw.z) / (rw.width / 2), 0, 1);
    M.centerlinePct = Math.max(M.centerlinePct, center * 100);
    const speedOk = f.speed < 130;
    const gearOk = f.gear;
    if (f.speed < 145 && sink < 6 && f.y <= ground + 2.2) {
      if (!gearOk) { f.hull -= 25; M.message = 'GEAR UP! PENDARATAN PERUT — HULL -25%'; M.messageTimer = 3; }
      if (f.hull <= 0) { M.crashed = true; M.finishDebrief(f, 'HULL HANCUR'); return; }
      M.addScore(3000 + (gearOk ? 800 : 0) + (speedOk ? 700 : 0), 'MENDARAT RWY 09');
      M.finishDebrief(f, 'MENDARAT DI RWY 09 — ' + (M.id === 1 ? 'SORTIE 01 SELESAI' : 'SUPLAI SELESAI, PULANG DENGAN SELAMAT'));
    } else if (f.speed >= 145) {
      // Terlalu cepat: terpeleset, rusak
      f.hull -= 18; f.speed *= 0.94;
      M.message = 'TERLALU CEPAT! REM — HULL -18%'; M.messageTimer = 2;
      if (f.hull <= 0) { M.crashed = true; M.finishDebrief(f, 'HULL HANCUR'); }
    }
  }
}

function checkCarrierLanding(M, f, world, dt) {
  const C = CFG.carrier;
  const relX = f.x - C.x, relZ = f.z - C.z;
  const onDeck = Math.abs(relX) < 160 && Math.abs(relZ) < 34;
  if (!onDeck) { checkCrash(M, f, world); return; }
  if (f.y <= C.deckY + 2.4) {
    M.sinkRate = f.vs || -1;
    const sink = Math.abs(f.vs || 0);
    const center = clamp(1 - Math.abs(relZ) / 34, 0, 1);
    M.centerlinePct = Math.max(M.centerlinePct, center * 100);
    if (f.speed > 150 || sink > 7) {
      f.hull -= 20; f.speed *= 0.9;
      M.message = 'TERLALU KERAS — BOLTER! NAIK LAGI'; M.messageTimer = 2.5;
      if (f.hull <= 0) { M.crashed = true; M.finishDebrief(f, 'HULL HANCUR DI DEK'); }
      return;
    }
    // Tangkap kawat: makin dekat garis tengah makin bagus
    M.wireCaught = center > 0.85 ? 2 : center > 0.6 ? 3 : 1;
    M.addScore(4000, 'ARRESTED LANDING — KAWAT #' + M.wireCaught);
    M.finishDebrief(f, 'KAWAT #' + M.wireCaught + ' DITANGKAP DI CVN-07 ARUNIKA');
  }
}

function checkCrash(M, f, world) {
  // Tabrak terrain / laut (kecuali di runway/carrier yang sudah ditangani)
  const ground = terrainH(f.x, f.z);
  if (f.y <= ground + 1.5) {
    f.hull -= 60;
    if (f.hull <= 0) { M.crashed = true; M.finishDebrief(f, 'MENABRAK TANAH'); }
    else { f.y = ground + 8; f.speed *= 0.5; M.message = 'SENTUHAN TANAH! HULL -60%'; M.messageTimer = 2.5; }
  }
  if (f.y <= 1.2 && f.speed > 90) { // jatuh ke laut
    f.hull -= 40;
    if (f.hull <= 0) { M.crashed = true; M.finishDebrief(f, 'JATUH KE LAUT'); }
  }
}
