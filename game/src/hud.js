// hud.js — HUD DOM: panel misi, kompas, tape SPD/ALT, fuel/hull, minimap, debrief.
function buildHUD() {
  const root = document.getElementById('hud');
  root.innerHTML = `
  <div class="panel mission" id="hud-mission">
    <div class="m-name" id="hud-mname"></div>
    <div class="m-obj" id="hud-mobj"></div>
    <div class="m-sub" id="hud-msub"></div>
    <div class="m-score">SCORE <b id="hud-score">0</b> &nbsp; COMBO <b id="hud-combo">x1</b> &nbsp; <span id="hud-sky"></span></div>
  </div>
  <div class="compass" id="hud-compass"><canvas id="compass-cv" width="460" height="46"></canvas></div>
  <div class="hdg-chip" id="hud-hdg">HDG 090° E</div>
  <div class="panel topright" id="hud-topright">WIND <span id="hud-wind">5 KT</span> · <span id="hud-view">CHASE (C)</span> · KEYS/WHEEL (V) · HELP (H)</div>
  <div class="tape left" id="hud-spd"><div class="tape-label">SPD KT</div><div class="tape-val" id="hud-spd-val">150</div><div class="tape-bar"><div class="tape-fill" id="hud-thr-fill"></div></div><div class="tape-pct" id="hud-thr-pct">72%</div></div>
  <div class="tape right" id="hud-alt"><div class="tape-label">ALT FT</div><div class="tape-val" id="hud-alt-val">0</div><div class="tape-sub" id="hud-agl">AGL 0 FT</div><div class="tape-sub" id="hud-vsi">VSI 0</div></div>
  <div class="panel bottomleft" id="hud-bl">
    <canvas id="att-cv" width="86" height="86"></canvas>
    <div class="bl-rows">
      <div class="bl-row"><span>FUEL</span><div class="bar"><div id="hud-fuel" class="fill fuel"></div></div><b id="hud-fuel-pct">100%</b></div>
      <div class="bl-row"><span>HULL</span><div class="bar"><div id="hud-hull" class="fill hull"></div></div><b id="hud-hull-pct">100%</b></div>
      <div class="bl-row chips"><span class="chip" id="hud-gear">GEAR UP</span><span class="chip" id="hud-flp">FLP T/O</span><span class="chip" id="hud-g">1.0G</span></div>
    </div>
  </div>
  <div class="minimap" id="hud-map"><canvas id="map-cv" width="150" height="150"></canvas></div>
  <div class="toast" id="hud-toast"></div>
  <div class="cross" id="hud-cross">+</div>
  <div class="debrief" id="hud-debrief" style="display:none"></div>
  <div class="help" id="hud-help" style="display:none">
    <b>ARUNIKA — KONTROL</b><br>
    ↑/↓ pitch · ←/→ roll · W/S throttle · A/D rudder<br>
    G gear · F flaps · C kamera · V ganti misi · Spasi drop suplai<br>
    R ulang misi · H bantuan · Mouse drag = lihat sekitar
  </div>
  <div class="title" id="hud-title">
    <div class="t-big">ARUNIKA</div>
    <div class="t-sub">GOLDEN HOUR SORTIES · 5 MISI · KEPULAUAN NUSANTARA</div>
    <div class="t-btn">KLIK / TEKAN ENTER UNTUK TERBANG — [1] CINCIN · [2] BADAI · [3] CARRIER · [4] SENJA · [5] BADAI GELADAK</div>
  </div>`;
  return {
    el: id => document.getElementById(id),
    compassCv: document.getElementById('compass-cv'),
    attCv: document.getElementById('att-cv'),
    mapCv: document.getElementById('map-cv'),
  };
}

const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
function dirName(hdg) { return DIRS[Math.round(((hdg % 360) + 360) % 360 / 45) % 8]; }

function updateHUD(H, f, M, world, viewMode, missionDef) {
  const $ = id => document.getElementById(id);
  $('hud-mname').textContent = missionDef.name;
  $('hud-mobj').textContent = M.phase === 'debrief' ? 'SORTIE SELESAI — LIHAT DEBRIEF' : missionDef.brief;
  $('hud-msub').textContent = missionStatus(M);
  $('hud-score').textContent = M.score.toLocaleString('en-US');
  $('hud-combo').textContent = 'x' + M.combo;
  $('hud-sky').textContent = missionDef.sky.toUpperCase();
  $('hud-wind').textContent = missionDef.windKt + ' KT';
  $('hud-view').textContent = (viewMode === 'cockpit' ? 'COCKPIT' : 'CHASE') + ' (C)';
  $('hud-hdg').textContent = 'HDG ' + String(Math.round(f.heading)).padStart(3, '0') + '° ' + dirName(f.heading);
  $('hud-spd-val').textContent = Math.round(f.speed);
  $('hud-thr-fill').style.height = (f.throttle * 100) + '%';
  $('hud-thr-pct').textContent = Math.round(f.throttle * 100) + '%';
  const altFt = Math.round(f.y * 3.28);
  $('hud-alt-val').textContent = altFt;
  const agl = Math.max(0, Math.round((f.y - terrainH(f.x, f.z)) * 3.28));
  $('hud-agl').textContent = 'AGL ' + agl + ' FT';
  $('hud-vsi').textContent = 'VSI ' + Math.round((f.vs || 0) * 196.85);
  $('hud-fuel').style.width = f.fuel + '%';
  $('hud-fuel-pct').textContent = Math.round(f.fuel) + '%';
  $('hud-hull').style.width = f.hull + '%';
  $('hud-hull-pct').textContent = Math.round(f.hull) + '%';
  $('hud-gear').textContent = f.gear ? 'GEAR DN' : 'GEAR UP';
  $('hud-gear').style.color = f.gear ? '#7AE8A0' : '#E8B04A';
  $('hud-flp').textContent = f.flaps === 0 ? 'FLP UP' : f.flaps === 1 ? 'FLP T/O' : 'FLP LAND';
  $('hud-g').textContent = (1 + Math.abs(Math.sin(f.roll)) * 0.6).toFixed(1) + 'G';
  const toast = $('hud-toast');
  if (M.messageTimer > 0 && M.message) { toast.style.opacity = 1; toast.textContent = M.message; }
  else toast.style.opacity = 0;
  drawCompass(H, f.heading);
  drawAttitude(H, f);
  drawMinimap(H, f, world, M);
  // Debrief
  const db = $('hud-debrief');
  const debriefOn = M.phase === 'debrief' && M.debrief;
  $('hud-topright').style.display = debriefOn ? 'none' : 'block';
  $('hud-alt').style.display = debriefOn ? 'none' : 'block';
  // Di kokpit, panel DOM kiri bawah + minimap disembunyikan — gauge 3D & MFD yang tampil.
  $('hud-bl').style.display = viewMode === 'cockpit' ? 'none' : 'flex';
  $('hud-map').style.display = viewMode === 'cockpit' ? 'none' : 'block';
  if (debriefOn) {
    db.style.display = 'block';
    db.innerHTML = debriefHTML(M, missionDef);
  } else db.style.display = 'none';
}

function missionStatus(M) {
  if (M.id === 1 || M.id === 4) return 'CINCIN ' + M.ringsPassed + '/8 · ' + (M.ringsPassed < 8 ? 'GATE BERIKUTNYA DI DEPAN' : 'FINAL APPROACH RWY 09');
  if (M.id === 2) return 'DROP ' + M.dropsDone + '/3 · ' + (M.nearDrop ? 'DI ATAS POS — TEKAN SPASI!' : 'MENUJU SUAR ORANYE');
  if (M.id === 2.5) return 'SUPLAI LENGKAP · MENDARAT RWY 09';
  if (M.id === 3 || M.id === 5) return M.wireCaught ? 'KAWAT #' + M.wireCaught + ' DITANGKAP' : 'FINAL KE CVN-07 · FLARE PELAN';
  return '';
}

function drawCompass(H, heading) {
  const c = H.compassCv.getContext('2d');
  c.clearRect(0, 0, 460, 46);
  // R6: latar lebih pekat (0.72 → 0.88) + border lebih tegas — puncak
  // gunung bersalju di belakang strip tidak lagi menembus/menutupi angka.
  c.fillStyle = 'rgba(8,14,24,0.88)';
  c.beginPath(); c.roundRect(0, 0, 460, 46, 10); c.fill();
  c.strokeStyle = '#6A7A8A'; c.lineWidth = 1.5; c.stroke();
  c.font = 'bold 13px sans-serif'; c.textAlign = 'center';
  const cx = 230;
  // Tick minor tiap 15°
  for (let d = -120; d <= 120; d += 15) {
    const h = Math.round((heading + d + 360) % 360);
    const x = cx + d * 1.9;
    const major = h % 45 === 0;
    c.strokeStyle = major ? '#E8F2F8' : '#5A6A7A';
    c.beginPath(); c.moveTo(x, major ? 8 : 16); c.lineTo(x, 26); c.stroke();
  }
  // Label pada heading absolut kelipatan 45° (selalu ada, tak tergantung grid)
  for (let mh = Math.floor((heading - 120) / 45) * 45; mh <= heading + 120; mh += 45) {
    const h = ((mh % 360) + 360) % 360;
    const d = angDiff(mh, heading);
    const x = cx + d * 1.9;
    c.fillStyle = h === 0 ? '#FF5A4A' : '#E8F2F8';
    c.fillText(h === 0 ? 'N' : h === 90 ? 'E' : h === 180 ? 'S' : h === 270 ? 'W' : String(h).padStart(2, '0'), x, 42);
  }
  // Penanda tengah (heading pesawat)
  c.fillStyle = '#FFB020';
  c.beginPath(); c.moveTo(cx, 2); c.lineTo(cx - 7, 12); c.lineTo(cx + 7, 12); c.closePath(); c.fill();
}

function drawAttitude(H, f) {
  const c = H.attCv.getContext('2d');
  const s = 86, cx = 43, cy = 43, r = 38;
  c.clearRect(0, 0, s, s);
  c.save();
  c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.clip();
  c.translate(cx, cy); c.rotate(f.roll);
  c.translate(0, f.pitch * 60);
  c.fillStyle = '#3A7AC8'; c.fillRect(-r, -r, r * 2, r);
  c.fillStyle = '#8A5A2E'; c.fillRect(-r, 0, r * 2, r);
  c.strokeStyle = '#F2F2F2'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(-r, 0); c.lineTo(r, 0); c.stroke();
  c.lineWidth = 1;
  for (const dy of [-20, 20]) { c.beginPath(); c.moveTo(-14, dy); c.lineTo(14, dy); c.stroke(); }
  c.restore();
  // Sayap tetap
  c.strokeStyle = '#FFB020'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(cx - 26, cy); c.lineTo(cx - 8, cy); c.moveTo(cx + 8, cy); c.lineTo(cx + 26, cy); c.stroke();
  c.fillStyle = '#FFB020'; c.beginPath(); c.arc(cx, cy, 3, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#3A4A5A'; c.lineWidth = 2;
  c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke();
}

function drawMinimap(H, f, world, M) {
  const c = H.mapCv.getContext('2d');
  const s = 150, sc = s / 4400;
  c.clearRect(0, 0, s, s);
  c.fillStyle = 'rgba(8,18,28,0.8)'; c.beginPath(); c.arc(75, 75, 73, 0, Math.PI * 2); c.fill();
  c.save(); c.beginPath(); c.arc(75, 75, 73, 0, Math.PI * 2); c.clip();
  // Laut & darat kasar
  c.fillStyle = '#12384A'; c.fillRect(0, 0, s, s);
  c.fillStyle = '#2E6B3A';
  for (let gx = -22; gx <= 22; gx++) for (let gz = -22; gz <= 22; gz++) {
    if (terrainH(gx * 100, gz * 100) > 3) c.fillRect(75 + gx * 100 * sc, 75 + gz * 100 * sc, 4, 4);
  }
  // Runway
  c.strokeStyle = '#F2F2E8'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(75 + CFG.runway.x0 * sc, 75); c.lineTo(75 + CFG.runway.x1 * sc, 75); c.stroke();
  // Carrier
  c.fillStyle = '#E8B04A'; c.fillRect(75 + CFG.carrier.x * sc - 4, 75 + CFG.carrier.z * sc - 2, 8, 4);
  // Target aktif
  let tx = null, tz = null;
  if (M.id === 1 && world.rings[M.ringsPassed]) { tx = world.rings[M.ringsPassed].position.x; tz = world.rings[M.ringsPassed].position.z; }
  if (M.id === 2) { const z = world.dropZones.find(z => !z.done); if (z) { tx = z.x; tz = z.z; } }
  if (M.id === 3) { tx = CFG.carrier.x; tz = CFG.carrier.z; }
  if (tx !== null) {
    c.strokeStyle = '#FFB020'; c.lineWidth = 2;
    c.beginPath(); c.arc(75 + tx * sc, 75 + tz * sc, 7, 0, Math.PI * 2); c.stroke();
  }
  // Pesawat + sapuan radar
  const sweep = (performance.now() / 1400) % (Math.PI * 2);
  c.strokeStyle = 'rgba(32,232,160,0.5)'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(75 + f.x * sc, 75 + f.z * sc);
  c.lineTo(75 + f.x * sc + Math.cos(sweep) * 72, 75 + f.z * sc + Math.sin(sweep) * 72); c.stroke();
  const px = 75 + f.x * sc, py = 75 + f.z * sc;
  c.save(); c.translate(px, py); c.rotate(deg2rad(f.heading));
  c.fillStyle = '#FFFFFF';
  c.beginPath(); c.moveTo(0, -7); c.lineTo(5, 5); c.lineTo(0, 2); c.lineTo(-5, 5); c.closePath(); c.fill();
  c.restore();
  c.restore();
  c.strokeStyle = '#3A6A8A'; c.lineWidth = 2;
  c.beginPath(); c.arc(75, 75, 73, 0, Math.PI * 2); c.stroke();
  c.fillStyle = '#FF5A4A'; c.font = 'bold 12px sans-serif'; c.textAlign = 'left';
  c.fillText('N', 70, 14);
}

function debriefHTML(M, def) {
  const d = M.debrief;
  const gradeCol = d.grade === 'S' ? '#20E8A0' : d.grade === 'A' ? '#7AE8A0' : d.grade === 'B' ? '#E8B04A' : '#FF6A5A';
  const objLabel = (def.id === 3 || def.id === 5) ? 'ARRESTING WIRE' : (def.id === 2 ? 'SUPPLY DROP' : 'RINGS');
  const objVal = (def.id === 3 || def.id === 5) ? d.wire : (def.id === 2 ? d.drops : d.rings);
  return `
  <div class="db-head"><span>SORTIE ${String(def.id).padStart(2, '0')} · ${def.sub}</span><span class="db-grade" style="color:${gradeCol};border-color:${gradeCol}">${d.grade}</span></div>
  <div class="db-title">${d.note}</div>
  <div class="db-grid">
    <div class="db-cell"><span>SINK RATE</span><b>${d.sinkRate}</b></div>
    <div class="db-cell"><span>CENTERLINE</span><b>${d.centerline}</b></div>
    <div class="db-cell"><span>FUEL LEFT</span><b>${d.fuel}</b></div>
    <div class="db-cell"><span>HULL</span><b>${d.hull}</b></div>
    <div class="db-cell"><span>${objLabel}</span><b>${objVal}</b></div>
    <div class="db-cell"><span>FLIGHT TIME</span><b>${d.time}</b></div>
  </div>
  <div class="db-score">TOTAL SORTIE SCORE <b>${d.score}</b></div>
  <div class="db-btns"><button onclick="window.Arunika.nextMission()">NEXT SORTIE ▸</button><button onclick="window.Arunika.restart()">FLY AGAIN (R)</button></div>`;
}
