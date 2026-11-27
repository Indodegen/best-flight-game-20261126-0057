// mountainArt.js — R8: gunung craggy prosedural (fresh, tanpa aset luar).
// Menggantikan buildMountainMesh lama di world.js. Semua deterministik
// (mulberry32 + value noise dari sin-hash); tanpa Date.now / Math.random.
//
// Ide: punggung gunung bukan kerucut halus, melainkan ridgeline dengan
//  - crest multi-puncak + noise 4 harmonik (gerigi),
//  - spur lateral: bahu punggung kedua di sisi landai,
//  - gully dalam: alur jurang yang mengukir lereng,
//  - talus skirt: kaki melebar seperti kipas scree,
//  - warna vertex: strata melengkung (batas pita di-warp noise), tiga
//    palet batuan yang dibaur noise, snow cap dengan snowline bergerigi
//    (putih salju SAMA seperti sebelumnya: 0.96/0.98/1.0),
//  - tint hangat golden-hour pada normal yang menghadap matahari,
//    tint dingin ungu-abu pada sisi berbayang.
// Tekstur canvas 512: strata bergelombang + gully vertikal + bintik scree
// + patch hangat/dingin, plus bump map dari alur yang sama.
function hash1(x, s) {
  const v = Math.sin(x * 127.1 + s * 311.7) * 43758.5453;
  return v - Math.floor(v);
}
function vnoise1(x, s) {
  const xi = Math.floor(x), xf = x - xi;
  const a = hash1(xi, s), b = hash1(xi + 1, s);
  const u = xf * xf * (3 - 2 * xf);
  return a + (b - a) * u;
}
function fbm1(x, s) {
  return vnoise1(x, s) * 0.55 + vnoise1(x * 2.13 + 7.7, s) * 0.28
    + vnoise1(x * 4.31 + 3.1, s) * 0.17;
}
function hash2(x, z, s) {
  const v = Math.sin(x * 127.1 + z * 311.7 + s * 74.7) * 43758.5453;
  return v - Math.floor(v);
}
function vnoise2(x, z, s) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi, s), b = hash2(xi + 1, zi, s);
  const c = hash2(xi, zi + 1, s), d = hash2(xi + 1, zi + 1, s);
  return (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * v;
}

function craggyMountainTexture(seed) {
  const r = mulberry32(seed);
  const A = document.createElement('canvas'); A.width = 512; A.height = 512;
  const a = A.getContext('2d');
  // Basis: gradien vertikal kasar (atas = puncak) lalu dipecah noise.
  const base = a.createLinearGradient(0, 0, 0, 512);
  base.addColorStop(0, '#E9EEF3'); base.addColorStop(0.22, '#C9D2DC');
  base.addColorStop(0.34, '#8A7A6E'); base.addColorStop(0.55, '#7A6A5E');
  base.addColorStop(0.75, '#6E5A4C'); base.addColorStop(0.88, '#5A6B34');
  base.addColorStop(1, '#3A5230');
  a.fillStyle = base; a.fillRect(0, 0, 512, 512);
  // Patch hangat (terkena matahari) & dingin (berbayang) di zona batu.
  for (let i = 0; i < 240; i++) {
    const x = r() * 512, y = 150 + r() * 280, w = 14 + r() * 60, h = 8 + r() * 26;
    a.fillStyle = r() < 0.55 ? 'rgba(168,118,90,0.28)' : 'rgba(90,90,110,0.25)';
    a.beginPath(); a.ellipse(x, y, w, h, 0, 0, Math.PI * 2); a.fill();
  }
  // Snowline bergerigi: tambal salju & singkapan batu di batas salju.
  for (let i = 0; i < 340; i++) {
    const x = r() * 512, y = 88 + r() * 70, w = 5 + r() * 30, h = 3 + r() * 12;
    a.fillStyle = r() < 0.6 ? 'rgba(233,238,243,0.9)' : 'rgba(96,78,66,0.85)';
    a.beginPath(); a.ellipse(x, y, w, h, 0, 0, Math.PI * 2); a.fill();
  }
  // Strata batu: garis horizontal bergelombang, ketebalan bervariasi.
  for (let y = 190; y < 450; y += 9 + r() * 12) {
    a.lineWidth = 1.5 + r() * 3.5;
    a.strokeStyle = r() < 0.5 ? 'rgba(52,42,36,0.55)' : 'rgba(160,142,120,0.5)';
    a.beginPath();
    for (let x = 0; x <= 512; x += 16) {
      const yy = y + Math.sin(x * 0.03 + y * 0.7) * 5 + Math.sin(x * 0.11 + y) * 2;
      if (x === 0) a.moveTo(x, yy); else a.lineTo(x, yy);
    }
    a.stroke();
  }
  // Gully vertikal: alur jurang gelap dari puncak ke kaki.
  for (let i = 0; i < 130; i++) {
    const x = r() * 512, y0 = 130 + r() * 180, len = 40 + r() * 130;
    a.strokeStyle = 'rgba(46,38,32,0.45)'; a.lineWidth = 1.5 + r() * 4;
    a.beginPath(); a.moveTo(x, y0);
    a.lineTo(x + (r() - 0.5) * 18, y0 + len); a.stroke();
  }
  // Scree: bintik batu kecil padat di zona tengah-bawah.
  for (let i = 0; i < 6500; i++) {
    const x = r() * 512, y = 180 + r() * 332;
    a.fillStyle = r() < 0.5 ? 'rgba(38,30,24,0.35)' : 'rgba(198,182,158,0.32)';
    a.fillRect(x, y, 2, 2);
  }
  // Vegetasi kaki: rumpun hijau gelap/terang.
  for (let i = 0; i < 1400; i++) {
    const x = r() * 512, y = 440 + r() * 72;
    a.fillStyle = r() < 0.5 ? 'rgba(26,58,24,0.55)' : 'rgba(116,146,72,0.5)';
    a.fillRect(x, y, 3, 3);
  }
  const alb = new THREE.CanvasTexture(A);
  // Bump map: gully + noise kasar (relief lebih dalam dari sebelumnya).
  const B = document.createElement('canvas'); B.width = 256; B.height = 256;
  const b = B.getContext('2d');
  b.fillStyle = '#808080'; b.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 200; i++) {
    const x = r() * 256, y0 = r() * 200, len = 30 + r() * 100;
    b.strokeStyle = r() < 0.5 ? 'rgba(30,30,30,0.65)' : 'rgba(210,210,210,0.65)';
    b.lineWidth = 1 + r() * 4;
    b.beginPath(); b.moveTo(x, y0); b.lineTo(x + (r() - 0.5) * 10, y0 + len); b.stroke();
  }
  for (let i = 0; i < 2200; i++) {
    b.fillStyle = r() < 0.5 ? 'rgba(50,50,50,0.5)' : 'rgba(200,200,200,0.5)';
    b.fillRect(r() * 256, r() * 256, 2, 2);
  }
  const bmp = new THREE.CanvasTexture(B);
  // Roughness: salju agak halus, batu kasar.
  const R = document.createElement('canvas'); R.width = 128; R.height = 128;
  const rc = R.getContext('2d');
  rc.fillStyle = '#E8E8E8'; rc.fillRect(0, 0, 128, 128);
  rc.fillStyle = '#9A9A9A'; rc.fillRect(0, 0, 128, 28);
  for (let i = 0; i < 300; i++) {
    rc.fillStyle = r() < 0.5 ? 'rgba(120,120,120,0.5)' : 'rgba(255,255,255,0.4)';
    rc.fillRect(r() * 128, r() * 128, 3, 3);
  }
  const rgh = new THREE.CanvasTexture(R);
  return new THREE.MeshStandardMaterial({
    map: alb, roughnessMap: rgh, bumpMap: bmp, bumpScale: 7,
    roughness: 1, metalness: 0,
  });
}

// Cache 4 varian material bersama — SATU tekstur per varian, bukan per
// mesh (42 mesh × canvas 512² membuat load timeout di SwiftShader).
const _craggyTexCache = {};
function craggyMountainMaterial(seed) {
  const key = Math.abs(Math.floor(seed)) % 4;
  if (!_craggyTexCache[key]) {
    const m = craggyMountainTexture(key * 1301 + 5101);
    m.vertexColors = true;
    _craggyTexCache[key] = m;
  }
  return _craggyTexCache[key];
}

// Geometri ridgeline craggy. mx/mz: posisi, mh: tinggi, mr: radius dasar,
// seed: angka; warmAmt 0..0.4: kuat tint hangat golden-hour (0 = badai).
function buildCraggyMountain(mx, mz, mh, mr, seed, warmAmt) {
  const r = mulberry32(Math.floor(seed * 1000) + 1107);
  const s1 = r() * 100, s2 = r() * 100, s3 = r() * 100, s4 = r() * 100;
  const nPeaks = 3 + Math.floor(r() * 3);
  const pkT = [], pkH = [];
  const mid = Math.floor(nPeaks / 2);
  for (let k = 0; k < nPeaks; k++) {
    pkT.push((k + 0.5) / nPeaks + (r() - 0.5) * 0.09);
    pkH.push(k === mid ? 1 : 0.8 + r() * 0.18);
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
    const edge = clamp(Math.min(u, 1 - u) / 0.14, 0, 1);
    const taper = 0.3 + 0.7 * (edge * edge * (3 - 2 * edge));
    // Gerigi crest 4 harmonik — siluet tidak lagi kerucut halus.
    const jag = 0.055 * Math.sin(u * 23.7 + s1) + 0.035 * Math.sin(u * 47.3 + s2)
      + 0.022 * Math.sin(u * 71.9 + s3) + 0.014 * Math.sin(u * 11.1 + s4);
    return Math.max(0.05, h * taper + jag) * mh;
  }
  const NX = 64, NZ = 20;
  const L = mr * 2.3;
  const posArr = [], uvArr = [], colArr = [], idx = [];
  // Tiga palet batuan yang dibaur noise (bukan satu cokelat datar).
  const rockA = [0.62, 0.52, 0.44]; // oker hangat
  const rockB = [0.48, 0.44, 0.42]; // abu-cokelat
  const rockC = [0.42, 0.40, 0.48]; // slate dingin
  for (let i = 0; i <= NX; i++) {
    const u = i / NX;
    const crest = crestAt(u);
    const wHalf = mr * 0.55 * (0.8 + 0.25 * Math.sin(u * 17.3 + s2) + 0.12 * Math.sin(u * 31.7 + s4));
    // Spur lateral: bahu punggung di sisi landai (v ~0.8).
    const spurC = 0.55 + 0.45 * fbm1(u * 3.1, s3);
    for (let j = 0; j <= NZ; j++) {
      const v = j / NZ;
      const d = Math.abs(v - 0.5) * 2; // 0 crest, 1 tepi dasar
      const steep = v < 0.5 ? 0.85 : 1.5; // lereng asimetris
      let prof = Math.pow(1 - d, steep);
      // Gully: alur jurang yang mengukir lereng (ridged noise).
      const gully = 0.16 * Math.pow(Math.abs(Math.sin(u * 41.0 + s1 + v * 7.0)), 0.6)
        * Math.sin(Math.PI * Math.min(d * 1.3, 1));
      prof *= (1 - gully);
      // Talus skirt: kaki melebar & merata (kipas scree).
      if (d > 0.82) prof = prof * 0.55 + 0.02 * (1 - (d - 0.82) / 0.18);
      let y = crest * prof;
      // Bahu spur: tonjolan sekunder di sisi landai.
      const spur = 0.30 * crest * spurC
        * Math.exp(-Math.pow((v - 0.78) / 0.09, 2))
        * (0.6 + 0.4 * fbm1(u * 5.7, s2));
      y += spur * (1 - d * 0.4);
      posArr.push((u - 0.5) * L, y, (v - 0.5) * 2 * wHalf);
      uvArr.push(u, clamp(y / mh, 0, 1));
      // Warna vertex: strata melengkung + baur 3 palet + snow cap.
      const t = y / mh;
      const warp = 0.06 * fbm1(u * 6.3 + v * 4.0, s4);
      const snowline = 0.50 + 0.07 * Math.sin(u * 21.0 + s4) + 0.04 * Math.sin(v * 19.0 + s3);
      const patch = Math.sin(u * 33.0 + s2) * Math.sin(v * 23.0 + s1);
      let cr, cg, cb;
      if (t > snowline + 0.03 || (t > snowline - 0.03 && patch > 0.25)) {
        cr = 0.96; cg = 0.98; cb = 1.0; // salju: putih sama seperti R7
      } else if (t < snowline - 0.05) {
        // Strata: pita gelap-terang mengikuti ketinggian + warp.
        const strata = 0.80 + 0.13 * Math.sin(y * 0.24 + u * 9.0 + warp * 30);
        const mix = 0.5 + 0.5 * vnoise2(u * 7.0, v * 5.0, s1);
        const mix2 = 0.5 + 0.5 * vnoise2(u * 3.0 + 40, v * 3.0, s2);
        cr = (rockA[0] * (1 - mix) + rockB[0] * mix) * (1 - mix2) + rockC[0] * mix2;
        cg = (rockA[1] * (1 - mix) + rockB[1] * mix) * (1 - mix2) + rockC[1] * mix2;
        cb = (rockA[2] * (1 - mix) + rockB[2] * mix) * (1 - mix2) + rockC[2] * mix2;
        cr *= strata; cg *= strata; cb *= strata;
      } else {
        const b = 0.5 + 0.5 * patch;
        cr = 0.88 + 0.08 * b; cg = 0.88 + 0.08 * b; cb = 0.88 + 0.06 * b;
      }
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
  // Tint golden-hour dari normal: sisi menghadap matahari (+x/-z, posisi
  // matahari golden 650,150,-850) jadi hangat oranye; sisi lawan dingin.
  if (warmAmt > 0) {
    const nrm = geo.attributes.normal, col = geo.attributes.color;
    const sd = [0.59, 0.14, -0.79];
    for (let i = 0; i < nrm.count; i++) {
      const dot = nrm.getX(i) * sd[0] + nrm.getY(i) * sd[1] + nrm.getZ(i) * sd[2];
      const w = clamp(dot, 0, 1) * warmAmt;
      const c = clamp(-dot, 0, 1) * warmAmt * 0.7;
      col.setXYZ(i,
        clamp(col.getX(i) * (1 + w * 0.55) - c * 0.10, 0, 1),
        clamp(col.getY(i) * (1 + w * 0.18) - c * 0.02, 0, 1),
        clamp(col.getZ(i) * (1 - w * 0.25) + c * 0.12, 0, 1));
    }
    col.needsUpdate = true;
  }
  const mat = craggyMountainMaterial(seed);
  const mesh = new THREE.Mesh(geo, mat);
  const angle = Math.PI / 2 + (r() - 0.5) * 0.3;
  mesh.rotation.y = angle;
  mesh.userData.ridgeAngle = angle;
  mesh.position.set(mx, -30, mz);
  return mesh;
}
