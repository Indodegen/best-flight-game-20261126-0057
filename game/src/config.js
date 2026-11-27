// ARUNIKA — Golden Hour Sorties. Config + utilitas bersama.
// Semua angka & nama orisinal, ditulis fresh untuk bounty b73 R3.
const CFG = {
  title: 'ARUNIKA — Golden Hour Sorties',
  bounty: 'best-flight-game-20261126-0057',
  seaLevel: 0,
  gravity: 9.8,
  stallKt: 62,
  maxKt: 235,
  // Runway 09 di pulau utama: garis tengah sepanjang sumbu X,
  // threshold barat di x=-420, touchdown zone x=-260..-120, z=0.
  runway: { x0: -420, x1: 420, z: 0, width: 46, headingDeg: 90 },
  carrier: { x: 1500, z: -1050, deckY: 14, headingDeg: 90 },
  missions: [
    { id: 1, key: 'cincin', name: 'SORTIE 01 · CINCIN ARUNIKA', sub: 'RING RUN GOLDEN HOUR',
      sky: 'golden', windKt: 5, brief: '8 CINCIN → MENDARAT RWY 09' },
    { id: 2, key: 'badai', name: 'SORTIE 02 · BADAI KIRANA', sub: 'SUPPLY DROP MALAM',
      sky: 'storm', windKt: 16, brief: 'DROP 3 SUPLAI DI SUAR' },
    { id: 3, key: 'geladak', name: 'SORTIE 03 · GELADAK SAMUDRA', sub: 'CARRIER ARRESTED LANDING',
      sky: 'dusk', windKt: 9, brief: 'TANGKAP KAWAT CVN-07' },
    { id: 4, key: 'senja', name: 'SORTIE 04 · SENJA TIME TRIAL', sub: 'RING RUN DUSK · LAWAN WAKTU',
      sky: 'dusk', windKt: 7, brief: '8 CINCIN SECEPAT MUNGKIN' },
    { id: 5, key: 'badai-carrier', name: 'SORTIE 05 · BADAI GELADAK', sub: 'CARRIER LANDING IN STORM',
      sky: 'storm', windKt: 18, brief: 'MENDARAT CVN-07 DI BADAI' },
  ],
};

// Tekstur lembut (radial gradient) untuk sprite VFX: awan, asap, spray.
function softTexture(inner, outer) {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, inner); g.addColorStop(1, outer);
  c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
}

// Sistem partikel sprite: awan volumetrik, asap knalpot, spray laut.
function createSpriteFX(scene) {
  const tex = softTexture('rgba(255,255,255,0.85)', 'rgba(255,255,255,0)');
  const pool = [];
  for (let i = 0; i < 60; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false }));
    s.visible = false; scene.add(s);
    pool.push({ s, life: 0, max: 1, grow: 0, vy: 0 });
  }
  let idx = 0;
  return {
    spawn(x, y, z, opts) {
      const p = pool[idx]; idx = (idx + 1) % pool.length;
      p.s.position.set(x, y, z);
      const sc = opts.size || 6;
      p.s.scale.set(sc, sc, 1);
      p.s.material.color.setHex(opts.color || 0xCCCCCC);
      p.s.material.opacity = opts.opacity || 0.5;
      p.s.visible = true;
      p.life = 0; p.max = opts.life || 1.6; p.grow = opts.grow || 4; p.vy = opts.vy || 1;
    },
    update(dt) {
      for (const p of pool) {
        if (!p.s.visible) continue;
        p.life += dt;
        if (p.life >= p.max) { p.s.visible = false; continue; }
        const k = p.life / p.max;
        p.s.position.y += p.vy * dt;
        const sc = p.s.scale.x + p.grow * dt;
        p.s.scale.set(sc, sc, 1);
        p.s.material.opacity = (p.s.material.opacity) * (1 - k * 0.6);
      }
    },
  };
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function deg2rad(d) { return d * Math.PI / 180; }
function rad2deg(r) { return r * 180 / Math.PI; }
function angDiff(a, b) { // selisih sudut -180..180
  let d = (a - b) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d;
}
// Tinggi terrain: gabungan bukit gaussian. Dipakai world.js & fisika.
function terrainH(x, z) {
  const hills = [
    [0, -260, 520, 58], [420, 320, 420, 44], [-520, 300, 380, 40],
    [-260, -640, 420, 52], [760, -420, 360, 34], [-900, -420, 420, 46],
    [150, 700, 380, 30], [-1400, 500, 500, 55], [1250, 620, 420, 42],
    // Puncak besar jauh dari runway & jalur cincin — terbaca di horizon.
    [-800, -1600, 650, 190], [900, 1600, 700, 200], [-1700, 900, 600, 170],
  ];
  let h = 0;
  for (const [hx, hz, r, amp] of hills) {
    const dx = (x - hx) / r, dz = (z - hz) / r;
    const d2 = dx * dx + dz * dz;
    if (d2 < 9) h += amp * Math.exp(-d2 * 1.6);
  }
  // Dataran landasan: ratakan area runway agar bisa mendarat.
  const rw = CFG.runway;
  const dx = clamp(x, rw.x0 - 90, rw.x1 + 90), dz = clamp(z, rw.z - 120, rw.z + 120);
  const d = Math.hypot(x - dx, z - dz);
  const flat = 6.5; // elevasi landasan
  const w = clamp(1 - d / 170, 0, 1);
  return lerp(h, flat, w * w * (3 - 2 * w));
}
