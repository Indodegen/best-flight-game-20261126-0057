// skyArt.js — R8: atmosfer golden-hour lebih kaya (fresh, prosedural).
// Additive: dipanggil world.js setelah matahari & kubah langit dibuat.
//  - Haze hangat: pita sprite lembut di horizon sisi matahari (kedalaman).
//  - Sun streak: garis cahaya horizontal tipis (anamorphic flare).
//  - Halo luar: lapisan glow kedua yang sangat lebar & redup.
// Semua deterministik (posisi literal / seeded); tanpa Math.random.
function addGoldenHaze(scene, sky, sunPos) {
  if (sky === 'storm') return; // badai tetap gelap & dingin
  const warm = sky === 'dusk' ? 0xFF9A70 : 0xFFB060;
  const hazeTex = softTexture('rgba(255,190,120,0.55)', 'rgba(255,190,120,0)');
  // Pita haze di horizon, menghadap matahari: 3 lapis melebar.
  const base = new THREE.Vector3(sunPos[0], 0, sunPos[2]).normalize();
  const px = -base.z, pz = base.x; // sumbu tegak lurus arah matahari
  const layers = [
    { d: 2600, y: 90, w: 2600, h: 260, o: 0.34 },
    { d: 3000, y: 150, w: 3400, h: 380, o: 0.22 },
    { d: 2200, y: 60, w: 1800, h: 170, o: 0.30 },
  ];
  layers.forEach((L, k) => {
    for (let s = -1; s <= 1; s++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: hazeTex, color: warm, transparent: true, opacity: L.o,
        depthWrite: false, fog: false,
      }));
      sp.scale.set(L.w, L.h, 1);
      sp.position.set(
        base.x * L.d + px * s * L.w * 0.55,
        L.y + k * 18,
        base.z * L.d + pz * s * L.w * 0.55);
      scene.add(sp);
    }
  });
  // Sun streak horizontal + halo luar lebar (di posisi matahari).
  const sunCv = document.createElement('canvas'); sunCv.width = 256; sunCv.height = 256;
  const sc = sunCv.getContext('2d');
  const sg = sc.createRadialGradient(128, 128, 4, 128, 128, 126);
  sg.addColorStop(0, 'rgba(255,240,190,1)');
  sg.addColorStop(0.3, 'rgba(255,200,110,0.7)');
  sg.addColorStop(0.6, 'rgba(255,140,70,0.28)');
  sg.addColorStop(1, 'rgba(255,100,50,0)');
  sc.fillStyle = sg; sc.fillRect(0, 0, 256, 256);
  const glowTex = new THREE.CanvasTexture(sunCv);
  const sunPos3 = new THREE.Vector3(sunPos[0] * 2.4, sunPos[1] * 2.2, sunPos[2] * 2.4);
  const halo2 = new THREE.Mesh(new THREE.PlaneGeometry(1900, 1900),
    new THREE.MeshBasicMaterial({
      map: glowTex, transparent: true, opacity: 0.4, fog: false, depthWrite: false,
    }));
  halo2.position.copy(sunPos3).multiplyScalar(0.998); halo2.lookAt(0, 60, 0);
  scene.add(halo2);
  // Streak: elips sangat lebar & tipis, sejajar horizon.
  const streak = new THREE.Mesh(new THREE.PlaneGeometry(1500, 90),
    new THREE.MeshBasicMaterial({
      map: glowTex, transparent: true, opacity: 0.5, fog: false, depthWrite: false,
    }));
  streak.position.copy(sunPos3).multiplyScalar(0.997); streak.lookAt(0, 60, 0);
  scene.add(streak);
}
