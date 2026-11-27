// groundArt.js — R8: variasi ground prosedural (fresh, deterministik).
//  - varyTerrainColors: pasca-proses warna vertex terrain — patch tanah,
//    singkapan batu & jitter rumput via value noise 2-oktaf. HANYA zona
//    h < 44 (rumput/batu); zona salju (h >= 44) TIDAK DIUBAH SAMA SEKALI
//    (tekstur & warna salju tetap seperti R7, perintah Kairo).
//  - scatterOutcrops: gugus batu & rumpun kering sebagai GEOMETRI di atas
//    terrain (termasuk di bukit salju utara — batunya geometri, saljunya
//    tidak disentuh). Posisi seeded, tidak menabrak runway.
// Dipakai world.js tepat setelah mesh terrain dibuat.
function gHash2(x, z, s) {
  const v = Math.sin(x * 127.1 + z * 311.7 + s * 74.7) * 43758.5453;
  return v - Math.floor(v);
}
function gNoise2(x, z, s) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = gHash2(xi, zi, s), b = gHash2(xi + 1, zi, s);
  const c = gHash2(xi, zi + 1, s), d = gHash2(xi + 1, zi + 1, s);
  return (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * v;
}
function gFbm2(x, z, s) {
  return gNoise2(x, z, s) * 0.65 + gNoise2(x * 2.17 + 11.3, z * 2.17 + 5.9, s) * 0.35;
}
function varyTerrainColors(geo) {
  const pos = geo.attributes.position, col = geo.attributes.color;
  const dirt = [0.54, 0.42, 0.29], rock = [0.48, 0.46, 0.44];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const h = y + 0.4; // terrain ditulis h-0.4 (h>=3) / h-1.6 (laut)
    if (h >= 44 || h < 2.2) continue; // salju & pasir pantai: jangan sentuh
    let r = col.getX(i), g = col.getY(i), b = col.getZ(i);
    // Patch tanah kering (noise frekuensi rendah, ambang tegas).
    const nDirt = gFbm2(x * 0.012, z * 0.012, 3.7);
    if (nDirt > 0.60) {
      const k = clamp((nDirt - 0.60) * 2.2, 0, 0.75);
      r = r * (1 - k) + dirt[0] * k; g = g * (1 - k) + dirt[1] * k; b = b * (1 - k) + dirt[2] * k;
    }
    // Singkapan batu (noise frekuensi menengah, di zona berbukit).
    const nRock = gFbm2(x * 0.03 + 31, z * 0.03 + 17, 8.2);
    if (h > 20 && nRock > 0.66) {
      const k = clamp((nRock - 0.66) * 2.4, 0, 0.7);
      r = r * (1 - k) + rock[0] * k; g = g * (1 - k) + rock[1] * k; b = b * (1 - k) + rock[2] * k;
    }
    // Jitter rumput: variasi hijau-kuning halus (hanya di zona hijau).
    if (g > r && h < 26) {
      const nGrass = gNoise2(x * 0.11, z * 0.11, 5.5);
      const m = 0.86 + 0.28 * nGrass;
      r *= m; g *= (0.9 + 0.2 * nGrass); b *= m;
    }
    // Strata halus di zona batu (h 26-44): pita vertikal samar.
    if (h >= 26) {
      const s = 0.92 + 0.08 * Math.sin(y * 0.35 + x * 0.02 + gNoise2(x * 0.05, z * 0.05, 9.1) * 3);
      r *= s; g *= s; b *= s;
    }
    col.setXYZ(i, clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1));
  }
  col.needsUpdate = true;
}
function scatterOutcrops(scene) {
  const rng = mulberry32(4242);
  const rockMat = new THREE.MeshLambertMaterial({ color: 0x6E6862 });
  const rockMat2 = new THREE.MeshLambertMaterial({ color: 0x7D7468 });
  const dryMat = new THREE.MeshLambertMaterial({ color: 0xB8A860 });
  const group = new THREE.Group();
  // Gugus batu di bukit salju utara (foreground shot 1): geometri di atas
  // salju — salju di bawahnya tidak diubah.
  for (let i = 0; i < 26; i++) {
    const x = -480 + rng() * 760, z = -520 + rng() * 420;
    const h = terrainH(x, z);
    if (h < 30) continue;
    const n = 1 + Math.floor(rng() * 2);
    for (let k = 0; k < n; k++) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(2.2 + rng() * 3.4, 0),
        rng() < 0.5 ? rockMat : rockMat2);
      rock.position.set(x + (rng() - 0.5) * 14, h + 0.6, z + (rng() - 0.5) * 14);
      rock.scale.set(1 + rng() * 0.6, 0.5 + rng() * 0.25, 1 + rng() * 0.6);
      rock.rotation.y = rng() * Math.PI * 2;
      group.add(rock);
    }
  }
  // Gugus batu di lereng timur-barat runway (foreground shot 1 kiri-bawah).
  for (let i = 0; i < 16; i++) {
    const x = -820 + rng() * 360, z = -80 + rng() * 260;
    if (Math.abs(z) < 32) continue;
    const h = terrainH(x, z);
    if (h < 5) continue;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(2 + rng() * 3, 0), rockMat2);
    rock.position.set(x, h + 0.6, z);
    rock.scale.set(1 + rng() * 0.5, 0.5 + rng() * 0.2, 1 + rng() * 0.5);
    rock.rotation.y = rng() * Math.PI * 2;
    group.add(rock);
  }
  // Rumpun kering (kerucut jerami kecil) di dataran rumput sekitar desa.
  for (let i = 0; i < 30; i++) {
    const x = -350 + rng() * 700, z = 150 + rng() * 220;
    const h = terrainH(x, z);
    if (h < 4 || h > 26) continue;
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(1.6 + rng() * 1.2, 3 + rng() * 2, 6), dryMat);
    tuft.position.set(x, h + 1.6, z);
    tuft.rotation.z = (rng() - 0.5) * 0.3;
    group.add(tuft);
  }
  scene.add(group);
  return group;
}
