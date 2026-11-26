// Senja — Golden Hour Flight: Airbus A320
// A 3D flight simulator written from scratch for the make.fun
// "Make the best flight game" bounty. Three.js (r149, vendored locally
// as three.min.js) renders the world; this file owns the aircraft, the
// flight model, the chase/cockpit/tower cameras, the mission and every
// HUD pixel. No network requests: all art is procedural geometry + canvas HUD.
//
// Controls: W/S pitch, A/D bank, Q/E rudder, Shift/Ctrl throttle,
// B brake, G gear, F flaps, V camera, P pause, R reset. Touch: left
// joystick steers, right slider is the throttle, GEAR / FLAP / SPOILER
// buttons on the right, CAM / PAUSE / BRAKE in the toolbar.
//
// Mission: take off from runway 09, fly through the 5 golden rings,
// then land back on runway 09. Rings +100, a clean landing +500.
// Free Flight mode hides the rings — just fly the coast and the city.

(function () {
  'use strict';

  // ---------------------------------------------------------------- config
  var WORLD = {
    groundSize: 2200,
    runway: { cx: 0, cz: 60, len: 420, wid: 30 }, // runway 09/27, along X
    seaEdgeX: -380,                               // sea lies west of this
    island: { x: -580, z: -100 },                 // Pulau Senja, off the coast
    startX: -170, startZ: 60, startHeading: 90,   // takeoff roll, east
    rotateSpeed: 72,                              // m/s, ~140 kt
    maxSpeed: 245,                                // m/s at full throttle
    ringRadius: 26,
    groundY: 1.6, // plane origin height on the runway: gear struts reach
    // the asphalt while the wings + engines stay above it (origin y=0
    // buried the wings under the runway slab in the landed shot).
  };

  // Seeded PRNG: every run (and every screenshot) places the same trees,
  // fields and houses. The state advances by the golden-ratio constant,
  // then two multiply-xorshift rounds scramble it.
  function scrambleWord(word) {
    var a = Math.imul(word ^ (word >>> 15), word | 1);
    var b = (a + Math.imul(a ^ (a >>> 7), a | 61)) ^ a;
    return b ^ (b >>> 14);
  }
  function hashRandom(seed) {
    var state = seed >>> 0;
    return function () {
      state = (state + 0x6D2B79F5) | 0;
      return (scrambleWord(state) >>> 0) / 4294967296;
    };
  }
  var rng = hashRandom(20261126);

  // ------------------------------------------------------------ live state
  var S = {
    pos: null,            // THREE.Vector3, metres, y = altitude
    heading: 90,          // degrees, 0 = north (-Z), 90 = east (+X)
    pitch: 0, roll: 0,    // degrees, eased toward targets
    pitchT: 0, rollT: 0,  // targets from input
    speed: 0,             // m/s
    throttle: 0,
    gearDown: true, flap: 0, spoiler: false,
    onGround: true,
    score: 0, ringsHit: 0, ringsTotal: 5,
    phase: 'takeoff',     // takeoff | cruise | approach | landed | complete
    message: '', messageUntil: 0,
    time: 0, crashed: false, crashUntil: 0,
    landedClean: false,
    camDist: 26, camHeight: 8.5, camSide: 0, // chase camera standoff, per shot
    camLookDrop: 0,       // staged shots: how far below the plane the chase camera aims (metres), so the ground fills the frame
    camMode: 0,           // 0 chase | 1 cockpit | 2 tower
    paused: false,
    mission: 'rings',     // rings | free
    fuel: 100,            // percent; empty tanks mean idle engines
    brake: false,         // held brake pedal (B key / BRAKE button)
  };

  // Shared input from keyboard + touch joystick + throttle slider.
  var input = { pitch: 0, roll: 0, throttle: null, rudder: 0 };

  var keys = {};
  var shots = {};
  try {
    var qp = new URLSearchParams(window.location.search);
    shots.name = qp.get('shot') || '';
  } catch (e) { shots.name = ''; }

  // ------------------------------------------------------------- DOM refs
  function el(id) { return document.getElementById(id); }
  var ui = {};
  var UI_IDS = ['gl', 'overlay', 'joyBase', 'joyKnob', 'thrTrack', 'thrKnob',
    'btnGear', 'btnFlap', 'btnSpoiler', 'btnReset', 'hudState',
    'menu', 'btnStart', 'mRings', 'mFree', 'setSound', 'setQuality',
    'btnCam', 'btnPause', 'btnBrake', 'btnMenu'];
  for (var u = 0; u < UI_IDS.length; u++) ui[UI_IDS[u]] = el(UI_IDS[u]);

  // ------------------------------------------------------------ three setup
  var scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xcf6a30, 2100, 5200); // haze starts past the coast so the turquoise sea keeps its colour from the air
  // Golden-hour sky dome: dusk-blue zenith melting into an orange
  // horizon, with a warm glow around the low sun — never a flat colour.
  var sky = new THREE.Mesh(
    new THREE.SphereGeometry(3200, 28, 18),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x1d2a5c) },
        midColor: { value: new THREE.Color(0xd25e22) },
        lowColor: { value: new THREE.Color(0xffa63e) },
        sunDir: { value: new THREE.Vector3(-0.78, 0.16, -0.58).normalize() },
        sunColor: { value: new THREE.Color(0xfff0b8) },
      },
      vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      // The dusk gradient is built from three bands — low orange at the
      // horizon, mid orange above it, deep blue at the zenith — plus a
      // tight and a wide glow lobe around the low sun.
      fragmentShader: [
        'varying vec3 vDir;',
        'uniform vec3 topColor; uniform vec3 midColor; uniform vec3 lowColor;',
        'uniform vec3 sunDir; uniform vec3 sunColor;',
        'void main() {',
        '  float h = clamp(vDir.y, -0.08, 1.0);',
        '  vec3 col = mix(lowColor, midColor, smoothstep(0.0, 0.16, h));',
        '  col = mix(col, topColor, smoothstep(0.10, 0.55, h));',
        '  float d = max(dot(normalize(vDir), normalize(sunDir)), 0.0);',
        '  col += sunColor * pow(d, 24.0) * 0.28;',
        '  col += sunColor * pow(d, 5.0) * 0.07;',
        '  gl_FragColor = vec4(col, 1.0);',
        '}',
      ].join('\n'),
    }));
  sky.renderOrder = -1;
  scene.add(sky);

  // Faint early stars near the zenith: the dusk-blue top of the dome is
  // deep enough for the first stars to show, so the upper sky is never
  // a blank gradient. Points sit just inside the dome, fixed in place.
  (function firstStars() {
    var count = 150;
    var pos = new Float32Array(count * 3);
    var placed = 0, guard = 0;
    while (placed < count && guard++ < 4000) {
      var ax = (rng() - 0.5) * 2, ay = rng(), az = (rng() - 0.5) * 2;
      var dist = Math.sqrt(ax * ax + ay * ay + az * az);
      if (dist < 0.2 || ay < 0.45) continue; // zenith band only, above the orange glow
      var rad = 3050 / dist;
      pos[placed * 3] = ax * rad;
      pos[placed * 3 + 1] = ay * rad;
      pos[placed * 3 + 2] = az * rad;
      placed++;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var stars = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xfff6e0, size: 2.4, sizeAttenuation: false,
      transparent: true, opacity: 0.55, fog: false, depthWrite: false }));
    stars.renderOrder = 0;
    scene.add(stars);
  })();

  // Camera factory: the chase lens lives here — 54° FOV for a wide
  // cinematic frame, near plane tight to the airframe, far plane past
  // the sky dome so no black hole ever opens in the upper sky.
  function makeCamera() {
    var fovDeg = 54, nearM = 0.5, farM = 8000;
    var cam = new THREE.PerspectiveCamera(fovDeg, 1280 / 720, nearM, farM);
    cam.position.set(-190, 12, 90);
    return cam;
  }
  var camera = makeCamera();

  // Renderer factory: one place owns pixel ratio, shadows and the
  // filmic grade, so the boot code stays a single call.
  function makeRenderer(canvas) {
    var r = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.setSize(window.innerWidth, window.innerHeight);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    // ACES filmic tone mapping keeps the low sun from blowing out the sky
    // while the terrain stays readable in the golden-hour grade.
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.12;
    r.outputEncoding = THREE.sRGBEncoding;
    return r;
  }
  var renderer = makeRenderer(ui.gl);

  // Golden-hour lighting: low warm sun from the west, soft sky fill.
  // Kept just under 2.0: any stronger and the warm light bleaches the
  // fields and the sea to pale pastel, however saturated the paint is.
  var sun = new THREE.DirectionalLight(0xffd9a3, 1.9);
  sun.position.set(-520, 130, -320);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  // Shadow frustum covers the airport + city from the low western sun.
  var shadeCam = sun.shadow.camera;
  shadeCam.left = -220; shadeCam.right = 220;
  shadeCam.top = 220; shadeCam.bottom = -220; shadeCam.far = 1400;
  shadeCam.updateProjectionMatrix();
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0xffd9b0, 0x3a5a28, 0.6));
  scene.add(new THREE.AmbientLight(0xffe0b8, 0.2));

  // Sun glow disc: a flat circle aimed at the airport from out over the
  // sea — the disc itself is solid, the halo the same shape made faint.
  function sunGlowDisc(radius, color, opacity, x, y, z) {
    var disc = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 40),
      new THREE.MeshBasicMaterial({
        color: color, transparent: opacity < 1, opacity: opacity, fog: false }));
    disc.position.set(x, y, z);
    disc.lookAt(0, 60, 0);
    return disc;
  }
  // Sun disc + halo, low over the sea to the west — big enough to read
  // as a disc in the cover shot once the HUD stops covering it.
  var sunDisc = sunGlowDisc(40, 0xfff2c0, 1, -980, 185, -720);
  var sunHalo = sunGlowDisc(80, 0xffb45e, 0.25, -990, 185, -720);
  sunDisc.scale.set(1.7, 1.7, 1.7); sunHalo.scale.set(1.7, 1.7, 1.7); // v9: bigger disc, reads in every shot
  scene.add(sunDisc); scene.add(sunHalo);

  // ------------------------------------------------------------ materials
  // One-liner material factory: most surfaces only differ by colour and
  // how shiny they are, so the defaults cover the common case.
  function mat(color, rough, metal) {
    var opts = { color: color };
    opts.roughness = (rough === undefined) ? 0.7 : rough;
    opts.metalness = (metal === undefined) ? 0.05 : metal;
    return new THREE.MeshStandardMaterial(opts);
  }
  var M = {
    white: mat(0xe6ebf0, 0.42, 0.3),
    blue: mat(0x14448f, 0.5, 0.25),
    dark: mat(0x22262b, 0.6, 0.4),
    glass: mat(0x101c2c, 0.15, 0.7),
    grey: mat(0x9aa0a6, 0.8, 0.1),
    tyre: mat(0x141414, 0.95, 0),
    gold: mat(0xffb300, 0.35, 0.7),
    belly: mat(0x5f7396, 0.55, 0.25),
    under: mat(0x4c5f7d, 0.7, 0.1),
    goldGlow: new THREE.MeshStandardMaterial({
      color: 0xffb300, emissive: 0xe07f00, emissiveIntensity: 1.0,
      roughness: 0.3, metalness: 0.6 }),
    green: mat(0x4f7d33, 0.95, 0),
  };
  // Glow material: one helper owns every lamp, beacon and light strip —
  // colour + emissive + strength in a single call, no repeated literals.
  function glowMat(color, strength) {
    return new THREE.MeshStandardMaterial({
      color: color, emissive: color, emissiveIntensity: strength,
      roughness: 0.4, metalness: 0.1 });
  }

  // Cockpit interior, parented to the camera: glareshield, instrument
  // panel with four glass displays, sidestick, A-pillars and an
  // overhead strip — so cockpit view looks out of a real flight deck,
  // not a floating camera. The camera only renders its children when
  // it is in the scene, so the camera joins the scene here; the rig is
  // hidden unless camMode is cockpit (stepCamera owns the toggle).
  // All dark parts are unlit: a flight deck is dark, and lit plastic
  // renders grey under the sunset. The rig sits ~2 m ahead of the
  // lens, small enough that the windshield view keeps the frame and
  // the panel only owns the bottom quarter.
  var cockpitRig = new THREE.Group();
  (function buildCockpitRig() {
    var dark = new THREE.MeshBasicMaterial({ color: 0x0a0e14 });
    var dark2 = new THREE.MeshBasicMaterial({ color: 0x161c24 });
    var bezelMat = new THREE.MeshBasicMaterial({ color: 0x05070a });
    var redBtn = new THREE.MeshBasicMaterial({ color: 0xd21f26 });
    // v10: real glass-cockpit faces painted on offscreen canvases —
    // horizon + tapes + FMA on the PFD, compass rose + pink route on
    // the ND, engine + system pages on the ECAMs, FCU readouts, MCDU.
    function mkCanvas(w, h) {
      var cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      return cv;
    }
    function paintPFD() {
      var cv = mkCanvas(1024, 640), c = cv.getContext('2d');
      c.fillStyle = '#000'; c.fillRect(0, 0, 1024, 640);
      var ax0 = 190, ax1 = 834, ay0 = 64, ay1 = 566, hy = 315;
      c.save();
      c.beginPath(); c.rect(ax0, ay0, ax1 - ax0, ay1 - ay0); c.clip();
      var sky = c.createLinearGradient(0, ay0, 0, hy);
      sky.addColorStop(0, '#1e5fae'); sky.addColorStop(1, '#7db8e8');
      c.fillStyle = sky; c.fillRect(ax0, ay0, ax1 - ax0, hy - ay0);
      var gnd = c.createLinearGradient(0, hy, 0, ay1);
      gnd.addColorStop(0, '#8a5a28'); gnd.addColorStop(1, '#3d2410');
      c.fillStyle = gnd; c.fillRect(ax0, hy, ax1 - ax0, ay1 - hy);
      // Pitch ladder.
      c.strokeStyle = '#fff'; c.lineWidth = 4; c.fillStyle = '#fff';
      c.font = 'bold 30px sans-serif'; c.textAlign = 'center';
      [[-110, '20'], [-55, '10'], [55, '10'], [110, '20']].forEach(function (st) {
        var y = hy + st[0], w = 160;
        c.beginPath(); c.moveTo(512 - w / 2, y); c.lineTo(512 + w / 2, y); c.stroke();
        c.fillText(st[1], 512 - w / 2 - 36, y + 10);
        c.fillText(st[1], 512 + w / 2 + 36, y + 10);
      });
      // Horizon line.
      c.lineWidth = 6;
      c.beginPath(); c.moveTo(ax0, hy); c.lineTo(ax1, hy); c.stroke();
      // Flight director (magenta cross, slightly above centre).
      c.strokeStyle = '#ff2fd6'; c.lineWidth = 7;
      c.beginPath(); c.moveTo(512, hy - 70); c.lineTo(512, hy + 70); c.stroke();
      c.beginPath(); c.moveTo(430, hy - 22); c.lineTo(594, hy - 22); c.stroke();
      // Fixed aircraft symbol (yellow).
      c.strokeStyle = '#ffd400'; c.lineWidth = 7;
      c.beginPath();
      c.moveTo(452, hy); c.lineTo(482, hy); c.lineTo(512, hy + 14);
      c.lineTo(542, hy); c.lineTo(572, hy); c.stroke();
      c.beginPath(); c.arc(512, hy, 10, 0, Math.PI * 2); c.stroke();
      c.restore();
      // Flight mode annunciator (green, top).
      c.fillStyle = '#39ff6a'; c.font = 'bold 34px monospace'; c.textAlign = 'left';
      c.fillText('A/THR', 200, 44);
      c.fillText('HDG', 470, 44);
      c.fillText('ALT', 700, 44);
      // Airspeed tape (left).
      c.fillStyle = '#0a1420'; c.fillRect(28, 64, 140, 502);
      c.strokeStyle = '#5a6a7a'; c.lineWidth = 2; c.strokeRect(28, 64, 140, 502);
      c.fillStyle = '#fff'; c.font = 'bold 34px monospace'; c.textAlign = 'right';
      for (var i = 0; i <= 7; i++) {
        var sp = 180 + i * 20, y = 566 - i * 70;
        c.fillText(String(sp), 120, y + 12);
        c.strokeStyle = '#fff'; c.lineWidth = 3;
        c.beginPath(); c.moveTo(150, y); c.lineTo(168, y); c.stroke();
      }
      c.fillStyle = '#000'; c.fillRect(24, 295, 148, 52);
      c.strokeStyle = '#39ff6a'; c.lineWidth = 3; c.strokeRect(24, 295, 148, 52);
      c.fillStyle = '#fff'; c.font = 'bold 44px monospace'; c.textAlign = 'center';
      c.fillText('250', 98, 333);
      // Altitude tape (right).
      c.fillStyle = '#0a1420'; c.fillRect(856, 64, 140, 502);
      c.strokeStyle = '#5a6a7a'; c.lineWidth = 2; c.strokeRect(856, 64, 140, 502);
      c.fillStyle = '#fff'; c.font = 'bold 34px monospace'; c.textAlign = 'left';
      for (var j = 0; j <= 6; j++) {
        var al = 4000 + j * 250, y2 = 566 - j * 80;
        c.fillText(String(al), 872, y2 + 12);
        c.strokeStyle = '#fff'; c.lineWidth = 3;
        c.beginPath(); c.moveTo(856, y2); c.lineTo(874, y2); c.stroke();
      }
      c.fillStyle = '#000'; c.fillRect(852, 220, 148, 52);
      c.strokeStyle = '#39ff6a'; c.lineWidth = 3; c.strokeRect(852, 220, 148, 52);
      c.fillStyle = '#fff'; c.font = 'bold 44px monospace'; c.textAlign = 'center';
      c.fillText('5000', 926, 258);
      // Heading strip (bottom).
      c.fillStyle = '#0a1420'; c.fillRect(190, 572, 644, 52);
      c.fillStyle = '#fff'; c.font = 'bold 30px monospace'; c.textAlign = 'center';
      ['06', '09', '12'].forEach(function (t, k) { c.fillText(t, 340 + k * 172, 608); });
      c.fillStyle = '#39ff6a';
      c.beginPath(); c.moveTo(512, 572); c.lineTo(496, 590); c.lineTo(528, 590); c.closePath(); c.fill();
      // Radio altitude.
      c.fillStyle = '#39ff6a'; c.font = 'bold 32px monospace'; c.textAlign = 'right';
      c.fillText('RA 1258', 1000, 52);
      return cv;
    }
    function paintND() {
      var cv = mkCanvas(1024, 640), c = cv.getContext('2d');
      c.fillStyle = '#04100a'; c.fillRect(0, 0, 1024, 640);
      c.fillStyle = '#39ff6a'; c.font = 'bold 34px monospace'; c.textAlign = 'left';
      c.fillText('GS 330   TAS 331', 30, 44);
      c.textAlign = 'right'; c.fillText('WIND 270/12', 994, 44);
      var cx = 512, cy = 340, R = 250;
      // Range rings.
      c.strokeStyle = '#1d5c33'; c.lineWidth = 2;
      [120, 250].forEach(function (r) {
        c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke();
      });
      // Compass rose: 09 at the top (heading 090).
      c.strokeStyle = '#cfe8d8'; c.lineWidth = 3;
      c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.stroke();
      c.fillStyle = '#fff'; c.font = 'bold 40px monospace'; c.textAlign = 'center';
      for (var k = 0; k < 12; k++) {
        var a = k * Math.PI / 6 - Math.PI / 2;
        c.beginPath();
        c.moveTo(cx + Math.cos(a) * (R - 16), cy + Math.sin(a) * (R - 16));
        c.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        c.stroke();
        var lbl = String(((k + 3) * 3) % 36).padStart(2, '0');
        c.fillText(lbl, cx + Math.cos(a) * (R - 48), cy + Math.sin(a) * (R - 48) + 14);
      }
      // Pink route ahead: aircraft -> RING1 -> RING2.
      c.strokeStyle = '#ff4dd2'; c.lineWidth = 6;
      c.beginPath(); c.moveTo(cx, cy); c.lineTo(470, 210); c.lineTo(430, 100); c.stroke();
      // Flown track behind (dashed white).
      c.strokeStyle = '#ffffff'; c.lineWidth = 4; c.setLineDash([14, 12]);
      c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx, 640); c.stroke();
      c.setLineDash([]);
      function wp(x, y, name) {
        c.save(); c.translate(x, y); c.rotate(Math.PI / 4);
        c.strokeStyle = '#ff4dd2'; c.lineWidth = 5; c.strokeRect(-16, -16, 32, 32);
        c.restore();
        c.fillStyle = '#ff4dd2'; c.font = 'bold 30px monospace'; c.textAlign = 'left';
        c.fillText(name, x + 28, y + 10);
      }
      wp(470, 210, 'RING1'); wp(430, 100, 'RING2');
      // Aircraft symbol at the centre.
      c.fillStyle = '#fff';
      c.beginPath();
      c.moveTo(cx, cy - 26); c.lineTo(cx + 18, cy + 16);
      c.lineTo(cx, cy + 6); c.lineTo(cx - 18, cy + 16);
      c.closePath(); c.fill();
      c.fillStyle = '#39ff6a'; c.font = 'bold 32px monospace'; c.textAlign = 'left';
      c.fillText('MAP   20 NM', 30, 620);
      c.textAlign = 'right'; c.fillText('HDG 090', 994, 620);
      return cv;
    }
    function paintECAMEng() {
      var cv = mkCanvas(1024, 640), c = cv.getContext('2d');
      c.fillStyle = '#050505'; c.fillRect(0, 0, 1024, 640);
      c.fillStyle = '#39ff6a'; c.font = 'bold 44px monospace'; c.textAlign = 'left';
      c.fillText('ENG', 30, 52);
      c.font = 'bold 30px monospace'; c.textAlign = 'right';
      c.fillText('N1  LIM  98.5', 994, 52);
      function engGauge(x, frac) {
        c.strokeStyle = '#2a4a3a'; c.lineWidth = 10;
        c.beginPath(); c.arc(x, 220, 110, Math.PI * 0.85, Math.PI * 2.15); c.stroke();
        c.strokeStyle = '#39ff6a'; c.lineWidth = 10;
        c.beginPath();
        c.arc(x, 220, 110, Math.PI * 0.85, Math.PI * 0.85 + Math.PI * 1.3 * 0.82);
        c.stroke();
        var a = Math.PI * 0.85 + Math.PI * 1.3 * 0.82;
        c.strokeStyle = '#fff'; c.lineWidth = 5;
        c.beginPath(); c.moveTo(x, 220);
        c.lineTo(x + Math.cos(a) * 92, 220 + Math.sin(a) * 92); c.stroke();
        c.fillStyle = '#fff'; c.font = 'bold 72px monospace'; c.textAlign = 'center';
        c.fillText('82.' + frac, x, 400);
        c.fillStyle = '#39ff6a'; c.font = 'bold 34px monospace';
        c.fillText('N1 %', x, 448);
        c.fillStyle = '#0a1420'; c.fillRect(x - 110, 480, 220, 26);
        c.fillStyle = '#39ff6a'; c.fillRect(x - 110, 480, 220 * 0.62, 26);
        c.fillStyle = '#fff'; c.font = 'bold 36px monospace';
        c.fillText('EGT 612', x, 552);
      }
      engGauge(256, '4'); engGauge(768, '1');
      c.fillStyle = '#39ff6a'; c.font = 'bold 36px monospace'; c.textAlign = 'left';
      c.fillText('FUEL  12.4 T', 30, 612);
      c.textAlign = 'right'; c.fillText('FF  2.4 / 2.4', 994, 612);
      return cv;
    }
    function paintECAMSys() {
      var cv = mkCanvas(1024, 640), c = cv.getContext('2d');
      c.fillStyle = '#050505'; c.fillRect(0, 0, 1024, 640);
      c.fillStyle = '#39ff6a'; c.font = 'bold 44px monospace'; c.textAlign = 'left';
      c.fillText('SYS', 30, 52);
      c.font = 'bold 34px monospace';
      c.fillText('HYD', 30, 120);
      ['G 3000', 'Y 3000', 'B 3000'].forEach(function (t, i) {
        var x = 30 + i * 170;
        c.strokeStyle = '#39ff6a'; c.lineWidth = 3; c.strokeRect(x, 140, 150, 60);
        c.fillStyle = '#39ff6a'; c.font = 'bold 32px monospace'; c.textAlign = 'center';
        c.fillText(t, x + 75, 180);
      });
      c.textAlign = 'left'; c.fillText('FLT CTL', 30, 260);
      c.strokeStyle = '#39ff6a'; c.lineWidth = 4;
      c.beginPath();
      c.moveTo(60, 300); c.lineTo(300, 300); c.lineTo(300, 340); c.lineTo(60, 340);
      c.closePath(); c.stroke();
      c.beginPath(); c.moveTo(180, 340); c.lineTo(180, 420); c.stroke();
      c.fillStyle = '#39ff6a'; c.font = 'bold 30px monospace';
      c.fillText('AIL  ELV  RUD', 60, 470);
      c.fillText('SPOILERS ARMED', 60, 510);
      c.fillText('GEAR', 560, 120);
      ['N', 'L', 'R'].forEach(function (t, i) {
        var x = 560 + i * 130;
        c.fillStyle = '#39ff6a'; c.fillRect(x, 140, 100, 60);
        c.fillStyle = '#000'; c.font = 'bold 34px monospace'; c.textAlign = 'center';
        c.fillText(t, x + 50, 182);
      });
      c.fillStyle = '#39ff6a'; c.textAlign = 'left'; c.font = 'bold 30px monospace';
      c.fillText('DOORS CLOSED', 560, 240);
      c.fillText('ELEC', 560, 300);
      c.fillText('GEN 1  115V', 560, 340);
      c.fillText('GEN 2  115V', 560, 380);
      c.fillText('BLEED', 560, 440);
      c.fillText('APU BLEED ON', 560, 480);
      c.fillText('PACK 1  PACK 2', 560, 520);
      c.fillStyle = '#ffd400'; c.font = 'bold 32px monospace';
      c.fillText('MEMO: SEAT BELTS  •  NO SMOKING', 30, 600);
      return cv;
    }
    function paintFCU() {
      var cv = mkCanvas(1024, 96), c = cv.getContext('2d');
      c.fillStyle = '#0a0a0c'; c.fillRect(0, 0, 1024, 96);
      c.textAlign = 'center';
      [['SPD', '250', '#ffa500'], ['HDG', '090', '#ffa500'],
       ['ALT', '5000', '#ffa500'], ['V/S', '0', '#39ff6a']].forEach(function (it, i) {
        var x = 128 + i * 256;
        c.fillStyle = '#8a94a0'; c.font = 'bold 24px monospace';
        c.fillText(it[0], x, 28);
        c.fillStyle = it[2]; c.font = 'bold 44px monospace';
        c.fillText(it[1], x, 78);
      });
      return cv;
    }
    function paintMCDU() {
      var cv = mkCanvas(512, 640), c = cv.getContext('2d');
      c.fillStyle = '#0a0f0a'; c.fillRect(0, 0, 512, 640);
      c.fillStyle = '#39ff6a'; c.font = 'bold 36px monospace'; c.textAlign = 'center';
      c.fillText('MCDU MENU', 256, 48);
      c.textAlign = 'left'; c.font = 'bold 32px monospace';
      ['FROM  SENJA', 'TO    —', 'FLT NO SEN320', 'CRZ FL 050', 'PERF  INIT',
       'FUEL  12.4 T'].forEach(function (t, i) { c.fillText(t, 30, 110 + i * 48); });
      var keys = ['1', '2', '3', '4', '5', 'A', 'B', 'C', 'D', 'E',
                  'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O'];
      for (var r = 0; r < 4; r++) for (var k2 = 0; k2 < 5; k2++) {
        var x = 30 + k2 * 92, y = 420 + r * 52;
        c.fillStyle = '#232a33'; c.fillRect(x, y, 76, 42);
        c.strokeStyle = '#4a5560'; c.lineWidth = 2; c.strokeRect(x, y, 76, 42);
        c.fillStyle = '#dfe6ec'; c.font = 'bold 28px monospace'; c.textAlign = 'center';
        c.fillText(keys[r * 5 + k2], x + 38, y + 31);
      }
      return cv;
    }
    // Glareshield: wide dark brow across the bottom of the windshield,
    // centre flat + two side wings angled back toward the pillars.
    var shield = box(3.5, 0.45, 0.08, dark, 0, -0.72, -2.2);
    shield.rotation.x = -0.35;
    cockpitRig.add(shield);
    [-1, 1].forEach(function (side) {
      var wing = box(0.85, 0.4, 0.08, dark, side * 1.72, -0.7, -2.05);
      wing.rotation.x = -0.35;
      wing.rotation.y = -side * 0.5;
      cockpitRig.add(wing);
    });
    // Instrument panel under the shield, tilted up toward the pilot.
    var panel = box(3.4, 0.62, 0.1, dark2, 0, -1.03, -2.15);
    panel.rotation.x = 0.25;
    cockpitRig.add(panel);
    // Four glass displays with bezels + a faint sheen: PFD, ND, ECAM
    // engine, ECAM system — real instrument faces, not flat colour.
    function glassScreen(w, h, cv, x, y, z) {
      var bz = box(w + 0.07, h + 0.07, 0.03, bezelMat, x, y, z - 0.02);
      bz.rotation.x = 0.25;
      cockpitRig.add(bz);
      var s = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ map: canvasTex(cv) }));
      s.position.set(x, y, z);
      s.rotation.x = 0.25;
      cockpitRig.add(s);
      var sheen = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.3, h * 1.2),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.05 }));
      sheen.position.set(x - w * 0.2, y, z + 0.012);
      sheen.rotation.x = 0.25;
      sheen.rotation.z = 0.45;
      cockpitRig.add(sheen);
    }
    glassScreen(0.72, 0.45, paintPFD(), -1.2, -0.78, -1.95);
    glassScreen(0.72, 0.45, paintND(), -0.4, -0.78, -1.95);
    glassScreen(0.72, 0.45, paintECAMEng(), 0.4, -0.78, -1.95);
    glassScreen(0.72, 0.45, paintECAMSys(), 1.2, -0.78, -1.95);
    // FCU on the glareshield: knob strip + orange/green readouts.
    var fcu = box(1.9, 0.26, 0.1, dark2, 0, -0.57, -2.12);
    fcu.rotation.x = -0.35;
    cockpitRig.add(fcu);
    var fcuFace = new THREE.Mesh(new THREE.PlaneGeometry(1.78, 0.12),
      new THREE.MeshBasicMaterial({ map: canvasTex(paintFCU()) }));
    fcuFace.position.set(0, -0.5, -2.06);
    fcuFace.rotation.x = -0.35;
    cockpitRig.add(fcuFace);
    [-0.68, -0.23, 0.23, 0.68].forEach(function (kx) {
      var knob = cyl(0.05, 0.05, 0.09, dark, kx, -0.65, -2.0, 12);
      knob.rotation.x = Math.PI / 2 - 0.35;
      cockpitRig.add(knob);
    });
    // Sidestick (captain, left): Airbus has no yoke — a small stick
    // on the left console, grip + red takeover button on top.
    cockpitRig.add(box(0.24, 0.1, 0.34, dark, -0.95, -1.06, -1.45));
    var stick = box(0.07, 0.42, 0.07, dark2, -0.95, -0.84, -1.45);
    stick.rotation.x = -0.28;
    cockpitRig.add(stick);
    var grip = box(0.1, 0.2, 0.13, dark2, -0.95, -0.64, -1.38);
    grip.rotation.x = -0.28;
    cockpitRig.add(grip);
    cockpitRig.add(box(0.05, 0.02, 0.05, redBtn, -0.95, -0.525, -1.35));
    cockpitRig.add(box(0.03, 0.06, 0.02,
      new THREE.MeshBasicMaterial({ color: 0x8a94a0 }), -0.95, -0.64, -1.31));
    // Centre pedestal: thrust levers + MCDU, tops peeking above the
    // panel's bottom edge in the shot. Lever grips are light grey so
    // they read against the dark panel (real A320 levers are pale).
    cockpitRig.add(box(0.6, 0.2, 0.7, dark2, 0.15, -1.28, -1.55));
    var leverGripMat = new THREE.MeshBasicMaterial({ color: 0x9aa4ae });
    [0.02, 0.28].forEach(function (lx) {
      var lev = box(0.055, 0.42, 0.055, dark, lx, -1.02, -1.6);
      lev.rotation.x = -0.35;
      cockpitRig.add(lev);
      var tgrip = box(0.09, 0.1, 0.17, leverGripMat, lx, -0.82, -1.67);
      tgrip.rotation.x = -0.35;
      cockpitRig.add(tgrip);
    });
    var mcduBase = box(0.4, 0.1, 0.45, dark2, 0.74, -1.04, -1.55);
    mcduBase.rotation.x = 0.4;
    cockpitRig.add(mcduBase);
    var mcduBz = box(0.38, 0.46, 0.02, bezelMat, 0.74, -0.86, -1.49);
    mcduBz.rotation.x = 0.4;
    cockpitRig.add(mcduBz);
    var mcdu = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.42),
      new THREE.MeshBasicMaterial({ map: canvasTex(paintMCDU()) }));
    mcdu.position.set(0.74, -0.86, -1.47);
    mcdu.rotation.x = 0.4;
    cockpitRig.add(mcdu);
    // A-pillars framing the windshield, leaning out toward the top.
    [-1, 1].forEach(function (side) {
      var pillar = box(0.12, 1.6, 0.12, dark, side * 1.9, 0.2, -2.2);
      pillar.rotation.z = -side * 0.2;
      cockpitRig.add(pillar);
    });
    // Overhead strip closing the top of the flight-deck frame.
    cockpitRig.add(box(2.6, 0.22, 0.08, dark, 0, 1.02, -2.15));
    cockpitRig.visible = false;
    camera.add(cockpitRig);
  })();
  scene.add(camera);

  // Box / cylinder shortcuts: build the geometry, wrap it in a mesh,
  // drop it where it belongs. Everything in the world goes through these.
  function box(w, h, d, material, x, y, z) {
    var geo = new THREE.BoxGeometry(w, h, d);
    var m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    return m;
  }
  function cyl(rt, rb, h, material, x, y, z, seg) {
    var geo = new THREE.CylinderGeometry(rt, rb, h, seg || 14);
    var m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    return m;
  }
  // Lay a mesh flat on the ground plane (rotation about X by -90 deg).
  function layFlat(m) { m.rotation.x = -Math.PI / 2; return m; }
  // Canvas texture with full anisotropy, so painted ground + runway
  // markings stay sharp when seen at a shallow angle from the air.
  function canvasTex(cv) {
    var t = new THREE.CanvasTexture(cv);
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  }

  // ---------------------------------------------------------------- terrain
  var world = new THREE.Group();
  scene.add(world);

  // Ground: one 1024px canvas texture — patchwork fields, crop rows,
  // roads, apron, and the coast + sea painted in world space, so the
  // terrain reads from altitude instead of a flat green slab.
  function groundTexture() {
    var S2 = 1024, cv = document.createElement('canvas');
    cv.width = S2; cv.height = S2;
    var c = cv.getContext('2d');
    var px = function (x) { return (x + 1100) / 2200 * S2; };
    var pz = function (z) { return (z + 1100) / 2200 * S2; };
    c.fillStyle = '#2f6b1c'; c.fillRect(0, 0, S2, S2);
    // Sea west of the coast: deep teal offshore fading to bright
    // turquoise at the beach, with a faint golden sun-glint lane running
    // toward the low western sun so the water reads as water, not paint.
    // Stops stay dark and saturated: a pale wash here made the whole
    // sea read grey in the cover shot, so the glint stays faint.
    var seaGrad = c.createLinearGradient(px(-1100), 0, px(-350), 0);
    seaGrad.addColorStop(0, '#032638');
    seaGrad.addColorStop(0.55, '#04648f');
    seaGrad.addColorStop(0.85, '#0a8fb8');
    seaGrad.addColorStop(1, '#0fc3e0');
    c.fillStyle = seaGrad; c.fillRect(0, 0, px(-350), S2);
    // Sun glint: a soft diagonal gold lane across the sea toward the sun.
    var glint = c.createLinearGradient(px(-900), pz(900), px(-380), pz(-700));
    glint.addColorStop(0, 'rgba(255,190,90,0)');
    glint.addColorStop(0.5, 'rgba(255,196,110,0.15)');
    glint.addColorStop(1, 'rgba(255,210,130,0)');
    c.fillStyle = glint; c.fillRect(0, 0, px(-350), S2);
    // Sand beach strip + white foam at the waterline.
    c.fillStyle = '#e0c88f'; c.fillRect(px(-384), 0, px(-348) - px(-384), S2);
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(px(-352), 0, 2, S2);
    c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 2;
    for (var w = 0; w < 40; w++) {
      var wy = rng() * S2;
      c.beginPath();
      c.moveTo(px(-460), wy);
      c.bezierCurveTo(px(-420), wy + 9, px(-396), wy - 9, px(-368), wy + 5);
      c.stroke();
    }
    // Patchwork fields east of the coast.
    var cols = ['#1e4d0e', '#0e3005', '#3f7d10', '#68a812', '#0a2805', '#c08a08', '#e8a80c', '#8a5212', '#2a7a12', '#17450c', '#a8760d', '#c98a12'];
    for (var q = 0; q < 190; q++) {
      var fx = -330 + rng() * 1400, fz = -1050 + rng() * 2100;
      var fw = 50 + rng() * 130, fh = 40 + rng() * 110;
      if (Math.abs(fz - WORLD.runway.cz) < 70 && Math.abs(fx) < 340) continue;
      c.fillStyle = cols[Math.floor(rng() * cols.length)];
      c.fillRect(px(fx), pz(fz), fw / 2200 * S2, fh / 2200 * S2);
      c.strokeStyle = 'rgba(8,28,6,0.85)'; c.lineWidth = 3;
      c.strokeRect(px(fx), pz(fz), fw / 2200 * S2, fh / 2200 * S2);
      if (rng() < 0.5) {
        c.strokeStyle = 'rgba(0,0,0,0.10)'; c.lineWidth = 2;
        for (var rr2 = 4; rr2 < fh / 2200 * S2; rr2 += 7) {
          c.beginPath();
          c.moveTo(px(fx), pz(fz) + rr2);
          c.lineTo(px(fx) + fw / 2200 * S2, pz(fz) + rr2);
          c.stroke();
        }
      }
      c.globalAlpha = 1;
    }
    // Airport apron + taxiway strip to the terminal.
    c.fillStyle = '#8f959a';
    c.fillRect(px(-140), pz(100), 140 / 2200 * S2, 70 / 2200 * S2);
    c.fillRect(px(-78), pz(60), 16 / 2200 * S2, 70 / 2200 * S2);
    // Roads: dark asphalt with a dashed centreline.
    function road(x1, z1, x2, z2) {
      c.strokeStyle = '#2e2e2e'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(px(x1), pz(z1)); c.lineTo(px(x2), pz(z2)); c.stroke();
      c.strokeStyle = '#e8e8e8'; c.lineWidth = 1;
      c.setLineDash([8, 8]);
      c.beginPath(); c.moveTo(px(x1), pz(z1)); c.lineTo(px(x2), pz(z2)); c.stroke();
      c.setLineDash([]);
    }
    road(-450, -260, 1050, -260);
    road(480, -750, 480, 750);
    // City street grid east of the airport (the skyline sits on these).
    road(440, -40, 780, -40);
    road(440, 140, 780, 140);
    road(600, -260, 600, 220);
    road(700, -260, 700, 220);
    // Taxiway centreline: dashed yellow from the runway to the apron.
    c.strokeStyle = '#e8c832'; c.lineWidth = 2;
    c.setLineDash([10, 8]);
    c.beginPath(); c.moveTo(px(-78), pz(60)); c.lineTo(px(-78), pz(102)); c.stroke();
    c.setLineDash([]);
    // Speckle so large flat areas never read as a solid colour.
    for (var n = 0; n < 9000; n++) {
      c.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.10)';
      c.fillRect(rng() * S2, rng() * S2, 2, 2);
    }
    var gtex = canvasTex(cv);
    return gtex;
  }
  var ground = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD.groundSize, WORLD.groundSize),
    new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 0.95, metalness: 0 }));
  layFlat(ground);
  ground.receiveShadow = true;
  world.add(ground);

  // Open sea, west of the beach: its own unlit plane, so the turquoise
  // stays deep and saturated no matter what the warm sunset light does
  // to the lit ground — the wash came from the sun + hemisphere light
  // on a standard material, not from the gradient. Fog is off for the
  // same reason: the colour must survive all the way to the horizon.
  (function openSea() {
    var sw = 256, sh = 1024;
    var cv = document.createElement('canvas');
    cv.width = sw; cv.height = sh;
    var c = cv.getContext('2d');
    var seaGrad = c.createLinearGradient(0, 0, sw, 0);
    seaGrad.addColorStop(0, '#02222f');
    seaGrad.addColorStop(0.45, '#035a80');
    seaGrad.addColorStop(0.75, '#0890b8');
    seaGrad.addColorStop(1, '#12c8e8');
    c.fillStyle = seaGrad; c.fillRect(0, 0, sw, sh);
    // Sun glint: a faint diagonal gold lane toward the low western sun.
    var glint = c.createLinearGradient(0, sh, sw, 0);
    glint.addColorStop(0, 'rgba(255,190,90,0)');
    glint.addColorStop(0.5, 'rgba(255,196,110,0.14)');
    glint.addColorStop(1, 'rgba(255,210,130,0)');
    c.fillStyle = glint; c.fillRect(0, 0, sw, sh);
    // Wave crests: short pale arcs scattered over the water.
    c.strokeStyle = 'rgba(255,255,255,0.20)';
    c.lineWidth = 2;
    for (var w = 0; w < 60; w++) {
      var wx = rng() * sw, wy = rng() * sh;
      c.beginPath();
      c.moveTo(wx - 14, wy);
      c.quadraticCurveTo(wx, wy - 5, wx + 14, wy);
      c.stroke();
    }
    var sea = new THREE.Mesh(
      new THREE.PlaneGeometry(716, 2200),
      new THREE.MeshBasicMaterial({ map: canvasTex(cv), fog: false, toneMapped: false }));
    layFlat(sea);
    sea.position.set(-742, 0.06, 0);
    world.add(sea);
  })();

  // Distant hills: smooth domes (not pyramids) ringing the horizon,
  // plus nearer hills so the terrain has depth from the air.
  var hillCols = [0x1c3f14, 0x183612, 0x224a18, 0x14300e];
  function hill(x, z, rx, ry, rz, col) {
    var h = new THREE.Mesh(
      new THREE.SphereGeometry(1, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2),
      mat(col, 0.95, 0));
    h.scale.set(rx, ry, rz);
    h.position.set(x, 0, z);
    world.add(h);
  }
  // Dome surface height: a scaled hemisphere, so rocks and trees planted
  // on a hill sit on its slope instead of buried in it or floating.
  function domeY(cx, cz, rx, ry, rz, x, z) {
    var nx = (x - cx) / rx, nz = (z - cz) / rz;
    var inside = 1 - nx * nx - nz * nz;
    return inside > 0 ? ry * Math.sqrt(inside) : 0;
  }
  var rockM = mat(0x8a8f94, 0.95, 0);
  var rockM2 = mat(0x6a6f74, 0.95, 0);
  function rock(x, y, z, s) {
    var r = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0),
      rng() < 0.5 ? rockM : rockM2);
    r.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    r.position.set(x, y + s * 0.4, z);
    world.add(r);
  }
  for (var hi = 0; hi < 14; hi++) {
    var ha = (hi / 14) * Math.PI * 2 + rng() * 0.3;
    var hr = 1150 + rng() * 250;
    var hx = Math.cos(ha) * hr, hz = Math.sin(ha) * hr - 250;
    if (hx < WORLD.seaEdgeX) continue;
    var hrx = 180 + rng() * 90, hry = 7 + rng() * 7, hrz = 180 + rng() * 90;
    var hcol = hillCols[hi % hillCols.length];
    hill(hx, hz, hrx, hry, hrz, hcol);
    // Satellite domes break the smooth ellipse silhouette: a smaller
    // shoulder dome on each flank, a shade darker or lighter.
    hill(hx + hrx * 0.55, hz + hrz * 0.3, hrx * 0.45, hry * 0.7, hrz * 0.4,
      hillCols[(hi + 1) % hillCols.length]);
    hill(hx - hrx * 0.5, hz - hrz * 0.35, hrx * 0.38, hry * 0.55, hrz * 0.36,
      hillCols[(hi + 2) % hillCols.length]);
    // Grey boulders on the slopes so the green never reads as flat paint.
    for (var rk = 0; rk < 3; rk++) {
      var rx2 = hx + (rng() - 0.5) * hrx * 1.2;
      var rz2 = hz + (rng() - 0.5) * hrz * 1.2;
      rock(rx2, domeY(hx, hz, hrx, hry, hrz, rx2, rz2), rz2, 2 + rng() * 3);
    }
  }
  // Low rolling hills only: tall smooth domes read as pale toy blobs
  // from the air. The coast island (below) carries the horizon interest.
  hill(-120, -820, 240, 9, 200, 0x183612);
  hill(150, 780, 160, 7, 140, 0x1c3f14);
  // Trees ringing the near hills, planted on the dome surface.
  (function hillTrees() {
    var hillLeaf = [0x1e5c16, 0x2a6b1e, 0x174d12, 0x3a7a26, 0x205a20];
    var nearHills = [[-120, -820, 240, 9, 200], [150, 780, 160, 7, 140]];
    for (var nh = 0; nh < nearHills.length; nh++) {
      var h0 = nearHills[nh];
      for (var nt = 0; nt < 9; nt++) {
        var ang = rng() * Math.PI * 2;
        var dist = 0.55 + rng() * 0.35; // mid-slope to rim, never the crown
        var tx = h0[0] + Math.cos(ang) * h0[2] * dist;
        var tz = h0[1] + Math.sin(ang) * h0[4] * dist;
        var ty = domeY(h0[0], h0[1], h0[2], h0[3], h0[4], tx, tz);
        tree(tx, tz, 0.9 + rng() * 0.9, mat(hillLeaf[nt % hillLeaf.length], 0.95, 0), ty);
      }
      for (var nr = 0; nr < 3; nr++) {
        var rx3 = h0[0] + (rng() - 0.5) * h0[2] * 1.1;
        var rz3 = h0[1] + (rng() - 0.5) * h0[4] * 1.1;
        rock(rx3, domeY(h0[0], h0[1], h0[2], h0[3], h0[4], rx3, rz3), rz3, 2 + rng() * 2.5);
      }
    }
  })();

  // Trees in clusters: trunk + two stacked smooth canopies, varied
  // height and green, kept off the runway and taxiway.
  var trunkM = mat(0x6b4a2a, 0.95, 0);
  var leafCols = [0x1e5c16, 0x2a6b1e, 0x174d12, 0x3a7a26, 0x205a20, 0x2f7a1a];
  function tree(x, z, s, leafM, y) {
    var t = new THREE.Group();
    t.add(cyl(0.35, 0.5, 2.4, trunkM, 0, 1.2, 0, 6));
    var c1 = new THREE.Mesh(new THREE.IcosahedronGeometry(2.6, 1), leafM);
    c1.position.y = 4.6; c1.scale.y = 1.15; t.add(c1);
    var c2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 1), leafM);
    c2.position.set(0.7, 6.8, 0.4); t.add(c2);
    // A third, smaller crown on some trees so the canopy is not the
    // same two-ball silhouette everywhere.
    if (rng() < 0.45) {
      var c3 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2, 1), leafM);
      c3.position.set(-0.9, 6.2, -0.5); t.add(c3);
    }
    t.scale.setScalar(s);
    t.position.set(x, y || 0, z);
    world.add(t);
  }
  // Low bushes fill the gaps between trees in a cluster.
  function bush(x, z, s, leafM) {
    var b = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 1), leafM);
    b.scale.set(1.3, 0.7, 1.3);
    b.position.set(x, 0.8, z);
    world.add(b);
  }
  for (var ti = 0; ti < 78; ti++) {
    var cx = (rng() - 0.5) * 1700, cz = (rng() - 0.5) * 1700;
    if (cx < WORLD.seaEdgeX + 30) continue;
    if (Math.abs(cz - WORLD.runway.cz) < 55 && Math.abs(cx) < 340) continue;
    var lm = mat(leafCols[ti % leafCols.length], 0.95, 0);
    var n = 3 + Math.floor(rng() * 4);
    for (var tj = 0; tj < n; tj++) {
      tree(cx + (rng() - 0.5) * 22, cz + (rng() - 0.5) * 22, 0.9 + rng() * 1.2, lm);
    }
    for (var tb = 0; tb < 3; tb++) {
      bush(cx + (rng() - 0.5) * 26, cz + (rng() - 0.5) * 26, 0.8 + rng() * 0.7, lm);
    }
  }

  // Pulau Senja: a real island off the coast — sand beach ring, green
  // hilltop, island trees, a few red-roofed houses and a striped
  // lighthouse, so the sea has a landmark instead of empty blue.
  (function island() {
    var ix = WORLD.island.x, iz = WORLD.island.z;
    var isle = new THREE.Group();
    var sand = new THREE.Mesh(
      new THREE.CylinderGeometry(150, 165, 7, 28), mat(0xe0c88f, 0.95, 0));
    sand.position.y = 3.5;
    isle.add(sand);
    var turf = new THREE.Mesh(
      new THREE.CylinderGeometry(128, 142, 8, 28), mat(0x2f6b1e, 0.95, 0));
    turf.position.y = 8;
    isle.add(turf);
    var top = new THREE.Mesh(
      new THREE.SphereGeometry(95, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      mat(0x3a7a26, 0.95, 0));
    top.scale.y = 0.22;
    top.position.y = 10;
    isle.add(top);
    // Lighthouse: white tower, red bands, glowing lamp room on the rim.
    var light = new THREE.Group();
    light.add(cyl(3.2, 4, 26, mat(0xf2f0ea, 0.6, 0.1), 0, 13, 0, 12));
    light.add(cyl(3.35, 3.35, 4, mat(0xc22a1e, 0.6, 0.1), 0, 8, 0, 12));
    light.add(cyl(3.35, 3.35, 4, mat(0xc22a1e, 0.6, 0.1), 0, 18, 0, 12));
    var lampRoom = new THREE.Mesh(new THREE.SphereGeometry(2.6, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xffe9a0, emissive: 0xffc233, emissiveIntensity: 2 }));
    lampRoom.position.y = 28;
    light.add(lampRoom);
    // Gallery deck + railing ring under the lamp room, red conical cap
    // above it, and a dark door at the tower base.
    light.add(cyl(4.6, 4.6, 0.8, mat(0x3a3f44, 0.8, 0.2), 0, 25.6, 0, 12));
    var rail = new THREE.Mesh(new THREE.TorusGeometry(4.3, 0.14, 6, 24), M.dark);
    rail.rotation.x = Math.PI / 2;
    rail.position.y = 26.8;
    light.add(rail);
    var cap = new THREE.Mesh(new THREE.ConeGeometry(3.1, 2.6, 12), mat(0xc22a1e, 0.6, 0.1));
    cap.position.y = 31.4;
    light.add(cap);
    light.add(box(1.6, 2.6, 0.3, M.dark, 0, 1.3, 4.05));
    light.position.set(110, 12, -55);
    isle.add(light);
    // Houses with warm walls + red roofs along the beach rim.
    var walls = [0xd8c8a8, 0xe0d8c8, 0xc8b090];
    for (var ih = 0; ih < 7; ih++) {
      var ang = (ih / 7) * Math.PI * 2 + 0.4;
      var hut = new THREE.Group();
      hut.add(box(10, 5, 8, mat(walls[ih % walls.length], 0.9, 0), 0, 2.5, 0));
      var hr2 = new THREE.Mesh(
        new THREE.ConeGeometry(7.5, 3.4, 4), mat(0x8a3a20, 0.9, 0));
      hr2.position.y = 6.7; hr2.rotation.y = Math.PI / 4;
      hut.add(hr2);
      hut.position.set(Math.cos(ang) * 95, 12, Math.sin(ang) * 95);
      isle.add(hut);
    }
    // Wooden pier stepping down from the south beach into the sea.
    (function pier() {
      var woodM = mat(0x8a6a42, 0.9, 0);
      for (var pk = 0; pk < 6; pk++) {
        var plank = box(7, 0.6, 9, woodM, -40, 6 - pk * 0.8, 152 + pk * 10);
        isle.add(plank);
        isle.add(cyl(0.25, 0.25, 3, woodM, -43, 4.5 - pk * 0.8, 152 + pk * 10, 6));
        isle.add(cyl(0.25, 0.25, 3, woodM, -37, 4.5 - pk * 0.8, 152 + pk * 10, 6));
      }
    })();
    // Sailboats anchored off the island: white hull + mast + triangle sail.
    function sailboat(x, z, sailCol) {
      var boat = new THREE.Group();
      boat.add(box(7, 1.4, 2.4, mat(0xf2f0ea, 0.6, 0.1), 0, 0.7, 0));
      var bow = new THREE.Mesh(new THREE.ConeGeometry(1.2, 2.4, 4), mat(0xf2f0ea, 0.6, 0.1));
      bow.rotation.x = Math.PI / 2; bow.rotation.y = Math.PI / 4;
      bow.position.set(4.6, 0.7, 0);
      boat.add(bow);
      boat.add(cyl(0.12, 0.12, 9, mat(0x6b4a2a, 0.9, 0), 0.5, 5, 0, 6));
      var sailShape = new THREE.Shape();
      sailShape.moveTo(0, 0); sailShape.lineTo(0, 7.5); sailShape.lineTo(4.2, 0.6); sailShape.lineTo(0, 0);
      var sail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape),
        new THREE.MeshStandardMaterial({ color: sailCol, side: THREE.DoubleSide, roughness: 0.8 }));
      sail.position.set(0.7, 1.6, 0);
      boat.add(sail);
      boat.position.set(x, 0.2, z);
      boat.rotation.y = rng() * Math.PI * 2;
      isle.add(boat);
    }
    sailboat(185, 55, 0xffffff);
    sailboat(-150, 185, 0xffd34d);
    // Beach umbrellas on the sand rim: bright canopy cones on poles.
    var umbCols = [0xe83a2a, 0xffd34d, 0x2a7ad2];
    for (var ub = 0; ub < 3; ub++) {
      var ua = 2.2 + ub * 1.1;
      var ux = Math.cos(ua) * 138, uz = Math.sin(ua) * 138;
      isle.add(cyl(0.12, 0.12, 3.4, mat(0x6b4a2a, 0.9, 0), ux, 8.7, uz, 6));
      var canopy = new THREE.Mesh(new THREE.ConeGeometry(3.2, 1.6, 10), mat(umbCols[ub], 0.8, 0));
      canopy.position.set(ux, 10.6, uz);
      isle.add(canopy);
    }
    // Island trees: trunk + canopy on the turf top.
    for (var it = 0; it < 12; it++) {
      var ta = rng() * Math.PI * 2, tr = 25 + rng() * 70;
      var palm = new THREE.Group();
      palm.add(cyl(0.3, 0.45, 3, trunkM, 0, 1.5, 0, 6));
      var crown = new THREE.Mesh(new THREE.IcosahedronGeometry(2.4, 1),
        mat(leafCols[it % leafCols.length], 0.95, 0));
      crown.position.y = 4.4; crown.scale.y = 1.1;
      palm.add(crown);
      palm.position.set(Math.cos(ta) * tr, 12, Math.sin(ta) * tr);
      isle.add(palm);
    }
    // Big island: the whole group is scaled up so the lighthouse, the
    // red roofs and the beach read from the air instead of a green dot.
    isle.scale.set(1.45, 1, 1.45); // v9: bigger island, lighthouse + beach read in cover
    isle.position.set(ix, 0, iz);
    world.add(isle);
  })();

  // Small town east of the airport: houses with warm roofs give the
  // terrain a human scale from the air (and a landmark on approach).
  (function town() {
    var walls = [0xd8c8a8, 0xc8b090, 0xe0d8c8, 0xb8a888, 0xd0b898];
    var roofs = [0x8a3a20, 0x6b2a18, 0x7a4a28, 0x93392a];
    for (var bi = 0; bi < 42; bi++) {
      var bx = 260 + (bi % 7) * 34 + (rng() - 0.5) * 14;
      var bz = 240 + Math.floor(bi / 7) * 36 + (rng() - 0.5) * 14;
      var bw = 12 + rng() * 8, bd = 10 + rng() * 7, bh = 5 + rng() * 5;
      var house = new THREE.Group();
      house.add(box(bw, bh, bd, mat(walls[bi % walls.length], 0.9, 0), 0, bh / 2, 0));
      var roof = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(bw, bd) * 0.72, 3.2 + rng() * 1.6, 4),
        mat(roofs[bi % roofs.length], 0.9, 0));
      roof.position.y = bh + 1.6; roof.rotation.y = Math.PI / 4;
      house.add(roof);
      if (rng() < 0.5) { // brick chimney on one roof slope
        house.add(box(1.2, 2.6, 1.2, mat(0x7a3a28, 0.9, 0), bw * 0.22, bh + 2.2, 0));
      }
      house.position.set(bx, 0, bz);
      world.add(house);
    }
  })();

  // City skyline east of the airport, along the main road: mid/high-rise
  // blocks with lit windows (one shared dusk window texture) plus a tall
  // glass landmark tower with a red beacon — the skyline must read as a
  // city from the air, not more houses.
  var cityBeacon = null;
  (function city() {
    // Two window textures: warm-lit (most blocks) and cool dusk (some),
    // so the skyline is not one repeating facade.
    function windowTexture(litChance, litColor) {
      var winCv = document.createElement('canvas');
      winCv.width = 64; winCv.height = 128;
      var wc = winCv.getContext('2d');
      wc.fillStyle = '#23272c'; wc.fillRect(0, 0, 64, 128); // v9: darker base, windows pop
      for (var wy = 8; wy < 120; wy += 12) {
        for (var wx = 6; wx < 58; wx += 12) {
          wc.fillStyle = rng() < litChance ? litColor : '#1d232a';
          wc.fillRect(wx, wy, 7, 8);
        }
      }
      return canvasTex(winCv);
    }
    var winMat = new THREE.MeshStandardMaterial({ map: windowTexture(0.55, '#ffd27a'), roughness: 0.6, metalness: 0.3 });
    var winMat2 = new THREE.MeshStandardMaterial({ map: windowTexture(0.3, '#9fd0ff'), roughness: 0.6, metalness: 0.3 });
    var winMat3 = new THREE.MeshStandardMaterial({ map: windowTexture(0.75, '#ffcf5e'), roughness: 0.55, metalness: 0.3 });
    var roofM = mat(0x2a2f33, 0.9, 0);
    var roofCols = [0x2a2f33, 0x7a2a20, 0x3a4a5a, 0x4a3a2a];
    var blocks = 0;
    for (var bz2 = -300; bz2 <= 240; bz2 += 34) {
      for (var bx2 = 0; bx2 < 3; bx2++) {
        if (rng() < 0.12) continue; // gaps keep the grid from looking solid
        var cx = 448 + bx2 * 62 + (rng() - 0.5) * 10;
        var cz = bz2 + (rng() - 0.5) * 10;
        if (Math.abs(cx - 560) < 26 && Math.abs(cz + 40) < 26) continue; // landmark plot stays clear
        var cw = 15 + rng() * 9, cd = 14 + rng() * 8;
        var ch = 14 + rng() * rng() * 48; // a few tall, most mid-rise
        var wPick = rng();
        var tower = box(cw, ch, cd, wPick < 0.5 ? winMat : wPick < 0.8 ? winMat2 : winMat3, cx, ch / 2, cz);
        tower.castShadow = true;
        world.add(tower);
        world.add(box(cw + 1, 1.2, cd + 1, mat(roofCols[blocks % roofCols.length], 0.9, 0), cx, ch + 0.6, cz));
        if (rng() < 0.4) { // rooftop plant box on some towers
          world.add(box(4 + rng() * 3, 2.2, 4 + rng() * 3, mat(0x6a7076, 0.9, 0), cx + (rng() - 0.5) * 6, ch + 2.3, cz + (rng() - 0.5) * 6));
        } else if (rng() < 0.5) { // rooftop antenna mast + red tip light
          world.add(cyl(0.18, 0.3, 7, mat(0x3a3f44, 0.7, 0.4), cx, ch + 4.5, cz, 6));
          var tip = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 8), glowMat(0xff2020, 1.6));
          tip.position.set(cx, ch + 8.2, cz);
          world.add(tip);
        } else if (rng() < 0.5) { // rooftop water tank on legs
          world.add(cyl(2, 2, 3.4, mat(0x7a6a4a, 0.8, 0.1), cx, ch + 3.4, cz, 10));
          world.add(cyl(0.2, 0.2, 1.8, mat(0x3a3f44, 0.8, 0.2), cx - 1.2, ch + 1, cz, 6));
          world.add(cyl(0.2, 0.2, 1.8, mat(0x3a3f44, 0.8, 0.2), cx + 1.2, ch + 1, cz, 6));
        }
        blocks++;
      }
    }
    // Low-rise district west of the towers: shops + offices that widen
    // the city footprint toward the airport so it reads from the air.
    for (var lx = 0; lx < 12; lx++) {
      var lxx = 372 + (lx % 4) * 20 + (rng() - 0.5) * 6;
      var lzz = -180 + Math.floor(lx / 4) * 90 + (rng() - 0.5) * 10;
      var lh = 6 + rng() * 5;
      var lPick = rng();
      world.add(box(12 + rng() * 5, lh, 11 + rng() * 4, lPick < 0.5 ? winMat : lPick < 0.8 ? winMat2 : winMat3, lxx, lh / 2, lzz));
      world.add(box(13 + rng() * 5, 1, 12 + rng() * 4, mat(roofCols[lx % roofCols.length], 0.9, 0), lxx, lh + 0.5, lzz));
    }
    // Landmark tower: 74 m of blue glass on the city edge, beacon on top.
    var lm = new THREE.MeshStandardMaterial({
      color: 0x2a4a6e, roughness: 0.25, metalness: 0.6,
      emissive: 0x0a1a30, emissiveIntensity: 0.5 });
    var landmark = box(16, 74, 16, lm, 560, 37, -40);
    landmark.castShadow = true;
    world.add(landmark);
    world.add(box(18, 2, 18, roofM, 560, 75, -40));
    var lmBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 8),
      glowMat(0xff2020, 2));
    lmBeacon.position.set(560, 77, -40);
    world.add(lmBeacon);
    cityBeacon = lmBeacon;
  })();

  // ---------------------------------------------------------------- airport
  var RW = WORLD.runway;
  var airport = new THREE.Group();
  world.add(airport);

  // Runway slab + shoulders.
  var slab = box(RW.len, 0.3, RW.wid, mat(0x1e2023, 0.9, 0), RW.cx, 0.12, RW.cz);
  slab.receiveShadow = true;
  airport.add(slab);
  airport.add(box(RW.len, 0.18, 3, mat(0x6b6f66, 0.95, 0), RW.cx, 0.08, RW.cz - RW.wid / 2 - 1.5));
  airport.add(box(RW.len, 0.18, 3, mat(0x6b6f66, 0.95, 0), RW.cx, 0.08, RW.cz + RW.wid / 2 + 1.5));

  // Runway paint in one canvas texture: asphalt grain + tyre marks,
  // centreline, threshold bars, touchdown zone + big 09 / 27 numbers.
  (function paintRunway() {
    var cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 80;
    var c = cv.getContext('2d');
    c.fillStyle = '#1e2023'; c.fillRect(0, 0, 1024, 80);
    for (var n = 0; n < 900; n++) {
      c.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.10)';
      c.fillRect(rng() * 1024, rng() * 80, 2, 2);
    }
    c.fillStyle = 'rgba(0,0,0,0.25)'; // tyre marks down the centre
    c.fillRect(60, 30, 900, 4); c.fillRect(60, 46, 900, 4);
    c.fillStyle = '#f8f8f0';
    c.fillRect(0, 2, 1024, 3); c.fillRect(0, 75, 1024, 3); // edge lines
    for (var x = 24; x < 1000; x += 40) c.fillRect(x, 37, 26, 6); // centreline
    [-1, 1].forEach(function (side) { // threshold bars at both ends
      var tx0 = side < 0 ? 8 : 1000;
      for (var b = -3; b <= 3; b++) c.fillRect(tx0 - 5, 40 + b * 10 - 4, 10, 7);
    });
    [-1, 1].forEach(function (side) { // touchdown zone bars
      var zx = side < 0 ? 150 : 874;
      c.fillRect(zx, 14, 26, 6); c.fillRect(zx, 60, 26, 6);
      c.fillRect(zx + 34, 14, 26, 6); c.fillRect(zx + 34, 60, 26, 6);
    });
    c.font = 'bold 44px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('09', 62, 40); c.fillText('27', 962, 40);
    var tex = canvasTex(cv);
    var paint = new THREE.Mesh(
      new THREE.PlaneGeometry(RW.len, RW.wid),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0 }));
    layFlat(paint);
    paint.position.set(RW.cx, 0.32, RW.cz);
    paint.receiveShadow = true;
    airport.add(paint);
  })();

  // PAPI: four lamps left of the runway, red / white glide-slope cue.
  var papiCols = [0xff3020, 0xff3020, 0xffffff, 0xffffff];
  papiCols.forEach(function (col, pi) {
    var lamp = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1, 1), glowMat(col, 1.6));
    lamp.position.set(-150 + pi * 4, 0.8, RW.cz + 24);
    airport.add(lamp);
  });
  // Threshold lights: green at the 09 (west) end, red at the 27 end.
  [-1, 1].forEach(function (side) {
    var tm = glowMat(side < 0 ? 0x20ff60 : 0xff3020, 1.8);
    for (var ti2 = -4; ti2 <= 4; ti2++) {
      var tl = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 8), tm);
      tl.position.set(side * (RW.len / 2 + 1), 0.6, RW.cz + ti2 * 3.4);
      airport.add(tl);
    }
  });

  // Approach lights: a row of small amber beacons west of threshold 27.
  var lightM = glowMat(0xffc860, 1.4);
  for (var li = 0; li < 6; li++) {
    var lamp = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 8), lightM);
    lamp.position.set(RW.len / 2 + 12 + li * 14, 1.1, RW.cz);
    airport.add(lamp);
    airport.add(cyl(0.18, 0.18, 1.1, M.dark, RW.len / 2 + 12 + li * 14, 0.55, RW.cz, 6));
  }

  // Terminal: long glass-front hall + control tower + hangars + jet bridge.
  var term = new THREE.Group();
  var hall = box(64, 10, 20, mat(0xdfe3e6, 0.6, 0.15), 0, 5, 0);
  hall.castShadow = true;
  term.add(hall);
  term.add(box(64, 3.4, 0.8, M.glass, 0, 6.4, -10.2));           // glass front
  term.add(box(0.6, 3.2, 14, M.glass, -32.2, 6, 0));            // v9: glass strip on the west face (seen in the landed shot)
  term.add(box(64, 2.4, 0.6, M.glass, 0, 2.6, -10.2));           // v9: lower glass band
  [-20, 0, 20].forEach(function (dx) { term.add(box(3, 4.6, 0.6, M.dark, dx, 2.3, -10.2)); }); // v9: entry doors
  term.add(box(66, 1.2, 22, M.blue, 0, 10.6, 0));                // blue roof band
  term.add(box(20, 5, 12, mat(0xc8ccd0, 0.7, 0.1), -24, 2.5, 14));
  var towerBase = cyl(2.4, 3.2, 15, mat(0xe8e8e8, 0.7, 0.1), 46, 7.5, 8, 10);
  towerBase.castShadow = true;
  term.add(towerBase);
  term.add(cyl(4.0, 3.4, 4, M.glass, 46, 17, 8, 10));            // tower cab
  term.add(cyl(4.4, 4.4, 0.7, M.blue, 46, 19.3, 8, 10));        // cab roof
  var hangarM = mat(0xb9c0c6, 0.7, 0.2);
  term.add(box(30, 12, 24, hangarM, 96, 6, 6));
  term.add(box(30, 12, 24, hangarM, 96, 6, 36));
  term.add(box(18, 4, 3, mat(0x8a9096, 0.8, 0.1), 60, 2, -8));   // jet bridge
  term.position.set(-70, 0, 130);
  airport.add(term);

  // Windsock on a pole near the runway.
  var sockPole = cyl(0.22, 0.22, 9, M.dark, -150, 4.5, 32, 6);
  airport.add(sockPole);
  var sock = new THREE.Mesh(
    new THREE.ConeGeometry(1.1, 5, 8), mat(0xff7a1a, 0.7, 0));
  sock.rotation.z = Math.PI / 2;
  sock.position.set(-147.5, 8.6, 32);
  airport.add(sock);

  // Runway edge lights: small white lamps down both sides, so the strip
  // reads as an airport at dusk, plus blue taxiway lights to the apron.
  var edgeM = glowMat(0xffffff, 1.2);
  for (var ex = -RW.len / 2 + 6; ex <= RW.len / 2 - 6; ex += 30) {
    [-1, 1].forEach(function (side) {
      var edge = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 8), edgeM);
      edge.position.set(ex, 0.55, RW.cz + side * (RW.wid / 2 + 3));
      airport.add(edge);
    });
  }
  var taxiM = glowMat(0x2080ff, 1.4);
  for (var tx = 66; tx <= 100; tx += 8) {
    var taxi = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 8), taxiM);
    taxi.position.set(-78, 0.5, tx);
    airport.add(taxi);
  }

  // Tower beacon: red lamp on the cab roof, blinking in stepFlight.
  var towerBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.8, 8, 8),
    glowMat(0xff2020, 2));
  towerBeacon.position.set(-24, 20.2, 138);
  airport.add(towerBeacon);

  // Ground traffic on the apron: a fuel truck that loops the apron, a
  // pushback tug and a baggage cart parked by the terminal.
  var apronTruck = null;
  function groundVehicle(kind, x, z, heading) {
    var g = new THREE.Group();
    if (kind === 'truck') {
      g.add(box(3.4, 1.6, 1.8, mat(0xf0f0f0, 0.6, 0.1), -1.2, 0.9, 0));
      g.add(cyl(0.85, 0.85, 3.2, mat(0xd8d8d8, 0.4, 0.5), 1.4, 1.1, 0, 12));
      g.children[1].rotation.z = Math.PI / 2;
      g.add(box(1.4, 1.4, 1.7, mat(0x14448f, 0.6, 0.1), -3.4, 0.8, 0));
      // Cab windshield + blue stripe band around the tank.
      g.add(box(0.1, 0.7, 1.4, M.glass, -4.14, 1.05, 0));
      g.add(box(3.0, 0.28, 1.74, M.blue, 1.4, 1.35, 0));
      g.add(box(0.5, 0.5, 0.5, M.gold, -3.4, 1.75, 0)); // cab roof marker
    } else if (kind === 'tug') {
      g.add(box(2.6, 1.1, 1.6, mat(0xffc233, 0.6, 0.2), 0, 0.65, 0));
      g.add(box(1.4, 0.9, 1.4, M.glass, 0.4, 1.5, 0));
      // Amber beacon on the cab roof + dark front grille.
      var tugBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), glowMat(0xff9a00, 1.8));
      tugBeacon.position.set(0.4, 2.1, 0);
      g.add(tugBeacon);
      g.add(box(0.12, 0.5, 1.2, M.dark, -1.32, 0.6, 0));
    } else {
      g.add(box(3.0, 0.5, 1.6, mat(0x8a9096, 0.8, 0.1), 0, 0.5, 0));
      g.add(box(1.2, 1.0, 1.2, mat(0x6b5a2a, 0.8, 0), -0.7, 1.2, 0));
      g.add(box(1.2, 1.0, 1.2, mat(0x4a5a6b, 0.8, 0), 0.7, 1.2, 0));
    }
    [-1, 1].forEach(function (side) {
      [-1, 1].forEach(function (end) {
        var wheel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10), M.tyre);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(end * 1.2, 0.42, side * 0.85);
        g.add(wheel);
      });
    });
    g.position.set(x, 0, z);
    g.rotation.y = heading;
    airport.add(g);
    return g;
  }
  apronTruck = groundVehicle('truck', -120, 150, 0);
  groundVehicle('tug', -50, 118, Math.PI / 2);
  groundVehicle('cart', -30, 160, -Math.PI / 4);

  // Parked airliner at the gate: a simplified A320 silhouette (white
  // tube, blue tail, two engines) so the apron is not empty.
  (function parkedPlane() {
    var p = new THREE.Group();
    var fus = cyl(1.05, 0.95, 12.5, M.white, 0, 1.6, 0, 16);
    fus.rotation.x = Math.PI / 2;
    p.add(fus);
    var pNose = new THREE.Mesh(new THREE.SphereGeometry(1.05, 16, 12), M.white);
    pNose.scale.set(1, 1, 1.9);
    pNose.position.set(0, 1.6, -6.4);
    p.add(pNose);
    p.add(box(24, 0.5, 3.2, M.white, 0, 1.3, -0.6));
    p.add(box(0.3, 3.6, 2.6, M.blue, 0, 3.4, 8.0));
    // Blue cheatline + dark cockpit windows so the parked jet reads as
    // an airliner, not a white tube.
    p.add(box(0.08, 0.45, 11.5, M.blue, -1.04, 1.5, -0.3));
    p.add(box(0.08, 0.45, 11.5, M.blue, 1.04, 1.5, -0.3));
    p.add(box(1.5, 0.5, 0.4, M.glass, 0, 1.95, -6.9));
    [-1, 1].forEach(function (side) {
      var eng = cyl(0.78, 0.72, 3.2, M.white, side * 4.4, 0.5, -0.9, 12);
      eng.rotation.x = Math.PI / 2;
      p.add(eng);
    });
    p.add(box(0.12, 0.5, 10.5, M.glass, -1.02, 1.9, -0.4));
    p.add(box(0.12, 0.5, 10.5, M.glass, 1.02, 1.9, -0.4));
    p.position.set(-16, 0, 152);
    p.rotation.y = Math.PI / 2;
    airport.add(p);
  })();

  // ------------------------------------------------------- Airbus A320
  // Twin-engine narrow-body, white fuselage, blue cheatline + tail.
  // Forward is -Z; nose at -Z, tail at +Z. One scene unit ~ 2.5 m.
  var plane = new THREE.Group();
  var gearGroup = new THREE.Group();
  var beacon = null;
  var wingL = null, wingR = null;

  (function buildAirbus() {
    // Fuselage: main tube + rounded nose + tapered tail cone.
    var fus = cyl(1.05, 0.95, 12.5, M.white, 0, 0, 0, 20);
    fus.rotation.x = Math.PI / 2;
    fus.castShadow = true;
    plane.add(fus);
    var nose = new THREE.Mesh(new THREE.SphereGeometry(1.05, 20, 14), M.white);
    nose.scale.set(1, 1, 1.9);
    nose.position.set(0, 0, -6.4);
    nose.castShadow = true;
    plane.add(nose);
    var tailCone = cyl(0.28, 0.95, 3.6, M.white, 0, 0.35, 7.9, 14);
    tailCone.rotation.x = Math.PI / 2 - 0.12;
    plane.add(tailCone);
    // APU tail-cone tip + roof antennas: small silhouettes that sell the
    // airframe at chase distance.
    var apu = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.2, 8), M.dark);
    apu.rotation.x = Math.PI / 2 - 0.12;
    apu.position.set(0, 0.55, 9.6);
    plane.add(apu);
    plane.add(box(0.08, 0.7, 0.5, M.dark, 0, 1.25, -2.5));
    plane.add(box(0.08, 0.5, 0.4, M.dark, 0, 1.2, 3.5));

    // Cockpit windows + passenger window strip (dark glass).
    var cockpit = box(1.7, 0.65, 0.5, M.glass, 0, 0.42, -7.05);
    cockpit.rotation.x = -0.35;
    plane.add(cockpit);
    plane.add(box(0.1, 0.5, 10.5, M.glass, -1.02, 0.32, -0.4));
    plane.add(box(0.1, 0.5, 10.5, M.glass, 1.02, 0.32, -0.4));

    // Blue cheatline along both sides + grey-blue belly (two-tone livery:
    // the belly shades the fuselage so it never reads as flat white).
    plane.add(box(0.08, 0.55, 12.2, M.blue, -1.04, -0.08, -0.3));
    plane.add(box(0.08, 0.55, 12.2, M.blue, 1.04, -0.08, -0.3));
    plane.add(box(1.7, 0.1, 12.2, M.belly, 0, -1.0, -0.3));
    // Doors: darker outlines fore + aft, both sides.
    [-5.2, 4.8].forEach(function (dz) {
      plane.add(box(0.06, 0.9, 0.7, M.glass, -1.03, 0.15, dz));
      plane.add(box(0.06, 0.9, 0.7, M.glass, 1.03, 0.15, dz));
    });
    // Airline titles on the forward fuselage: white "SENJA AIR" on a
    // solid blue ribbon, both sides, high on the white tube just under
    // the window strip — a blue band with white lettering reads at
    // chase distance, dark text on white does not. The low belly sits
    // under the fuselage curve from a high chase camera, so belly
    // titles never read. Proud of the window strip (x 1.12) so the
    // glass never swallows the lettering.
    (function fuselageTitles() {
      var cv = document.createElement('canvas');
      cv.width = 512; cv.height = 96;
      var c = cv.getContext('2d');
      c.fillStyle = '#14448f';
      c.fillRect(0, 0, 512, 96);
      c.font = 'bold 58px sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = '#ffffff';
      c.fillText('SENJA AIR', 256, 50);
      var tex = canvasTex(cv);
      [-1, 1].forEach(function (side) {
        var title = new THREE.Mesh(
          new THREE.PlaneGeometry(4.2, 0.8),
          new THREE.MeshStandardMaterial({
            map: tex, transparent: false, roughness: 0.5, metalness: 0.2 }));
        title.position.set(side * 1.12, 0.1, -3.2);
        title.rotation.y = side * Math.PI / 2;
        plane.add(title);
      });
    })();
    // Airline titles: white "SENJA AIR" lettering on both sides of the
    // tail fin, painted on a transparent canvas — the fin is flat, so
    // the titles sit flush and read as a real airline livery. The
    // lettering sits low on the fin, clear of any stripe.
    (function liveryTitles() {
      var cv = document.createElement('canvas');
      cv.width = 256; cv.height = 64;
      var c = cv.getContext('2d');
      c.clearRect(0, 0, 256, 64);
      c.font = 'bold 40px sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = '#ffffff';
      c.fillText('SENJA AIR', 128, 34);
      var tex = canvasTex(cv);
      [-1, 1].forEach(function (side) {
        var finGroup = new THREE.Group();
        finGroup.position.set(0, 2.0, 8.55);
        finGroup.rotation.x = -0.28; // same sweep as the fin
        var title = new THREE.Mesh(
          new THREE.PlaneGeometry(2.4, 0.6),
          new THREE.MeshStandardMaterial({
            map: tex, transparent: true, roughness: 0.5, metalness: 0.2 }));
        title.position.set(side * 0.18, 0, 0);
        title.rotation.y = side * Math.PI / 2;
        finGroup.add(title);
        plane.add(finGroup);
      });
    })();
    // Pitot probes under the nose + gear doors on the main struts.
    [-1, 1].forEach(function (side) {
      var pitot = cyl(0.05, 0.05, 0.9, M.dark, side * 0.55, -0.95, -5.6, 6);
      pitot.rotation.x = Math.PI / 2 - 0.25;
      plane.add(pitot);
    });

    // Wings: tapered, swept planform (root chord 3.6 m, tip chord 1.1 m,
    // leading edge swept back) extruded as one solid — a real Airbus
    // wing, not a flat white board. The sweep is baked into the shape,
    // so the group itself stays square to the fuselage.
    function wingHalf(side) {
      var g = new THREE.Group();
      var tipX = side * 12.6;
      var wShape = new THREE.Shape();
      wShape.moveTo(0, 2.2);
      wShape.lineTo(tipX, -0.2);
      wShape.lineTo(tipX, -1.3);
      wShape.lineTo(0, -1.4);
      wShape.closePath();
      var w = new THREE.Mesh(
        new THREE.ExtrudeGeometry(wShape, { depth: 0.5, bevelEnabled: false }), M.white);
      w.rotation.x = -Math.PI / 2;
      w.position.y = -0.5;
      w.castShadow = true;
      g.add(w);
      // Grey-blue underside so the wing reads in a bank, not as white card.
      var uShape = new THREE.Shape();
      uShape.moveTo(0, 2.0);
      uShape.lineTo(tipX, -0.3);
      uShape.lineTo(tipX, -1.2);
      uShape.lineTo(0, -1.3);
      uShape.closePath();
      var u = new THREE.Mesh(
        new THREE.ExtrudeGeometry(uShape, { depth: 0.08, bevelEnabled: false }), M.under);
      u.rotation.x = -Math.PI / 2;
      u.position.y = -0.52;
      g.add(u);
      // Flap-track fairings under the trailing edge.
      [-8.5, -5.5, -2.5].forEach(function (fx2) {
        var fair = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.6, 8), M.under);
        fair.rotation.x = Math.PI / 2;
        fair.position.set(side * -fx2, -0.45, 1.3);
        g.add(fair);
      });
      // Winglet: slim blue blade leaning out, not a flat slab.
      var tip = box(0.4, 1.9, 1.4, M.blue, side * 12.45, 0.75, 0.75);
      tip.rotation.z = -side * 0.15;
      g.add(tip);
      // Blue tip cap over the wing end so the winglet never reads detached.
      g.add(box(0.45, 0.55, 1.5, M.blue, side * 12.45, -0.25, 0.75));
      g.position.set(0, -0.32, -0.6);
      return g;
    }
    wingL = wingHalf(-1); wingR = wingHalf(1);
    plane.add(wingL); plane.add(wingR);

    // Tailplane + blue fin. The fin is a swept, tapered extrusion —
    // wide chord at the root, narrow at the tip, leading edge raked
    // back — so from behind it reads as an Airbus tail, not a blue
    // board nailed to a white cross.
    var hStab = box(8.6, 0.26, 2.1, M.white, 0, 0.55, 7.6);
    hStab.rotation.y = 0.12;
    plane.add(hStab);
    var finShape = new THREE.Shape();
    finShape.moveTo(6.4, 0.5);
    finShape.lineTo(8.6, 3.9);
    finShape.lineTo(9.6, 3.9);
    finShape.lineTo(9.9, 0.5);
    finShape.closePath();
    var fin = new THREE.Mesh(
      new THREE.ExtrudeGeometry(finShape, { depth: 0.3, bevelEnabled: false }), M.blue);
    fin.rotation.y = -Math.PI / 2;
    fin.position.x = 0.15;
    fin.castShadow = true;
    plane.add(fin);

    // Two under-wing engines with dark intakes. The nacelles are big
    // enough to read from the chase camera — a widebody look, not two
    // white bumps — with a blue band at the rear so they never melt
    // into the wing above them.
    // Engine mount height: the nacelle top tucks just under the wing
    // skin, the bottom clears the runway slab on the ground.
    var engY = -1.2;
    [-1, 1].forEach(function (side) {
      var eng = cyl(0.86, 0.8, 3.8, M.white, side * 4.4, engY, -0.9, 14);
      eng.rotation.x = Math.PI / 2;
      eng.castShadow = true;
      plane.add(eng);
      var band = cyl(0.88, 0.88, 0.35, M.blue, side * 4.4, engY, 0.75, 14);
      band.rotation.x = Math.PI / 2;
      plane.add(band);
      var intake = new THREE.Mesh(
        new THREE.CircleGeometry(0.72, 14),
        new THREE.MeshStandardMaterial({ color: 0x0c0e10, roughness: 0.4, metalness: 0.6 }));
      intake.position.set(side * 4.4, engY, -2.82);
      intake.rotation.y = Math.PI;
      plane.add(intake);
      var lip = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.1, 8, 20), M.blue);
      lip.position.set(side * 4.4, engY, -2.82);
      plane.add(lip);
      var fan = new THREE.Mesh(
        new THREE.CircleGeometry(0.46, 14),
        new THREE.MeshStandardMaterial({ color: 0x8b959e, roughness: 0.3, metalness: 0.9 }));
      fan.position.set(side * 4.4, engY, -2.84);
      fan.rotation.y = Math.PI;
      plane.add(fan);
      plane.add(box(0.5, 0.9, 1.6, M.white, side * 4.4, -0.55, -0.9)); // pylon
    });

    // Landing gear (three struts + wheels), toggled by GEAR.
    function strut(x, z) {
      var g = new THREE.Group();
      g.add(cyl(0.12, 0.12, 1.5, M.dark, 0, -0.75, 0, 6));
      var wheels = box(0.5, 0.5, 0.28, M.tyre, 0, -1.5, 0);
      g.add(wheels);
      // Gear door: a thin white panel hugging the strut, so the gear
      // reads as a mechanism instead of a bare stick + wheel.
      g.add(box(0.06, 1.3, 0.5, M.white, 0.22, -0.8, 0));
      g.position.set(x, -0.9, z);
      return g;
    }
    gearGroup.add(strut(0, -5.2));
    gearGroup.add(strut(-1.5, 1.4));
    gearGroup.add(strut(1.5, 1.4));
    plane.add(gearGroup);

    // Nav lights: red port, green starboard, white tail + red beacon.
    function lamp(color, x, y, z) {
      var m = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8),
        glowMat(color, 2));
      m.position.set(x, y, z);
      plane.add(m);
      return m;
    }
    lamp(0xff2020, -12.6, -0.2, -1.6);
    lamp(0x20ff40, 12.6, -0.2, -1.6);
    lamp(0xffffff, 0, 0.6, 9.6);
    beacon = lamp(0xff2020, 0, 1.15, 1.5);
    // Wing-root landing lights: bright white spots under the wings.
    var landM = glowMat(0xffffff, 2.4);
    [-1, 1].forEach(function (side) {
      var ll = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), landM);
      ll.position.set(side * 3.2, -0.55, -2.2);
      plane.add(ll);
    });
  })();
  scene.add(plane);

  // ------------------------------------------------------------- the rings
  var RING_SPOTS = [
    [260, 190, -160], [470, 330, -380], [360, 470, -680],
    [90, 560, -830], [-180, 430, -620],
  ];
  // Ring headings: each ring faces the flight path through it — the
  // torus normal points along the leg into the ring (yaw = 180 deg
  // minus that leg's heading), so the gold circle reads as a circle
  // from the chase camera instead of a thin edge-on ellipse.
  var RING_YAWS = [2.04, 2.38, -2.79, -2.08, -0.91];
  var rings = RING_SPOTS.map(function (p, ri) {
    var ring = new THREE.Mesh(
      new THREE.TorusGeometry(WORLD.ringRadius, 2.2, 12, 40), M.goldGlow);
    ring.position.set(p[0], p[1], p[2]);
    ring.rotation.y = RING_YAWS[ri];
    scene.add(ring);
    // A small glowing beacon orb above each ring so it is easy to spot —
    // a sphere, not a spike, so it never reads as a stray line in the sky.
    var post = new THREE.Mesh(
      new THREE.SphereGeometry(4.5, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xffd34d, emissive: 0xc07f00, emissiveIntensity: 1.2 }));
    post.position.set(p[0], p[1] + WORLD.ringRadius + 16, p[2]);
    scene.add(post);
    return { mesh: ring, post: post, pos: new THREE.Vector3(p[0], p[1], p[2]), hit: false };
  });

  // -------------------------------------------------------------- clouds
  // Clouds: layered multi-puff clusters with warm golden-hour tint,
  // some low over the fields for depth — never flat pills.
  var clouds = [];
  for (var ci = 0; ci < 28; ci++) {
    var cl = new THREE.Group();
    var puffs = 8 + Math.floor(rng() * 5);
    var cm = new THREE.MeshStandardMaterial({
      color: ci % 3 === 0 ? 0xffe9c8 : 0xfff6e6, roughness: 1, metalness: 0,
      transparent: true, opacity: 0.85,
      emissive: 0xff9a4d, emissiveIntensity: 0.12 });
    for (var pi = 0; pi < puffs; pi++) {
      var s = new THREE.Mesh(
        new THREE.SphereGeometry(12 + rng() * 20, 12, 10), cm);
      s.scale.y = 0.5 + rng() * 0.45; // v9: varied puff heights, less clip-art ellipse
      s.scale.x = 0.8 + rng() * 0.5; s.scale.z = 0.8 + rng() * 0.5;
      s.position.set((rng() - 0.5) * 52, (rng() - 0.5) * 6, (rng() - 0.5) * 22);
      cl.add(s);
    }
    // Darker shadow puffs underneath so the cluster has volume, not a flat pill.
    var shm = new THREE.MeshStandardMaterial({
      color: 0x7a5f52, roughness: 1, metalness: 0,
      transparent: true, opacity: 0.2 });
    for (var pj = 0; pj < 3; pj++) {
      var sh = new THREE.Mesh(new THREE.SphereGeometry(9 + rng() * 12, 10, 8), shm);
      sh.scale.y = 0.4;
      sh.position.set((rng() - 0.5) * 40, -6 - rng() * 3, (rng() - 0.5) * 16);
      cl.add(sh);
    }
    var low = ci < 8;
    var cx2 = (rng() - 0.5) * 1800, cy2 = low ? 200 + rng() * 60 : 250 + rng() * 110,
      cz2 = (rng() - 0.5) * 1800;
    if (low) {
      // Low cloud stays north of the staged southern cameras (cover /
      // turn sit at z 650-950): a puff down there fills the foreground.
      if (cz2 > 200) cz2 = 200 - rng() * 300;
      // Keep low cloud out of the approach + runway corridor (x -450..750,
      // z -140..260): a puff sitting in the final-approach view fills the
      // whole frame and hides the runway. Shift it north, never south.
      if (cx2 > -450 && cx2 < 750 && cz2 > -140 && cz2 < 260) {
        cz2 -= 360;
      }
    }
    cl.position.set(cx2, cy2, cz2);
    scene.add(cl);
    clouds.push(cl);
  }

  // High cirrus: thin, wide, faint streaks high over the world so the
  // upper sky has texture instead of empty orange. They drift with the
  // other clouds and never sit low enough to block a shot.
  for (var hi2 = 0; hi2 < 9; hi2++) {
    var cir = new THREE.Group();
    var cirM = new THREE.MeshStandardMaterial({
      color: 0xffe9c8, roughness: 1, metalness: 0,
      transparent: true, opacity: 0.32,
      emissive: 0xff9a4d, emissiveIntensity: 0.1 });
    var streaks = 4 + Math.floor(rng() * 3);
    for (var st = 0; st < streaks; st++) {
      var puff = new THREE.Mesh(new THREE.SphereGeometry(16 + rng() * 22, 10, 8), cirM);
      puff.scale.set(1.5 + rng() * 0.6, 0.6 + rng() * 0.25, 1); // v9: less flat
      puff.position.set((rng() - 0.5) * 160, (rng() - 0.5) * 5, (rng() - 0.5) * 30);
      puff.rotation.y = (rng() - 0.5) * 0.7;
      cir.add(puff);
    }
    // Kept near the middle of the world so the high streaks never sit
    // cut off in a top frame corner of the staged shots.
    cir.position.set((rng() - 0.5) * 1240, 500 + rng() * 150, (rng() - 0.5) * 1240);
    scene.add(cir);
    clouds.push(cir);
  }

  // v9: keep the staged sight-lines clear — any cloud sitting in the
  // northbound hero corridor (cover/turn: island + sun) or the eastbound
  // final-approach corridor (runway 09) is pushed far north, where it
  // reads as distant horizon cloud instead of blocking the shot.
  for (var ci2 = 0; ci2 < clouds.length; ci2++) {
    var cp = clouds[ci2].position;
    if (cp.x > -1150 && cp.x < 400 && cp.z > -650 && cp.z < 1050 && cp.y < 500) cp.z -= 900;
    else if (cp.x > -650 && cp.x < 1150 && cp.z > -300 && cp.z < 400 && cp.y < 420) cp.z -= 750;
  }

  // ----------------------------------------------------------- flight model
  // Unit forward vector from heading + pitch: heading 0 is north (-Z),
  // 90 is east (+X), pitch lifts the nose out of the horizontal plane.
  function forwardVector() {
    var hdg = THREE.MathUtils.degToRad(S.heading);
    var pit = THREE.MathUtils.degToRad(S.pitch);
    var flat = Math.cos(pit); // how much of the thrust stays horizontal
    var east = Math.sin(hdg) * flat;
    var north = -Math.cos(hdg) * flat;
    var up = Math.sin(pit);
    return new THREE.Vector3(east, up, north);
  }
  // Centre-screen banner for a few seconds (ring hits, gear, warnings).
  function showMessage(text, seconds) {
    S.message = text;
    S.messageUntil = S.time + seconds;
  }
  function resetToRunway() {
    S.pos.set(WORLD.startX, WORLD.groundY, WORLD.startZ);
    S.heading = WORLD.startHeading;
    S.pitch = 0; S.roll = 0; S.pitchT = 0; S.rollT = 0;
    S.speed = 0; S.throttle = 0; S.onGround = true;
    S.phase = 'takeoff'; S.crashed = false;
    S.fuel = 100; // full tanks on every new flight
    gearGroup.visible = true; S.gearDown = true;
    // input.throttle must go back to null (not 0): stepFlight() lets a
    // non-null input.throttle override the keyboard every frame, so
    // leaving it at 0 would lock the throttle at idle after any reset
    // and Shift could never spool the engines up again.
    input.throttle = null; input.pitch = 0; input.roll = 0;
    syncThrottleKnob();
  }
  // A hit ring turns green; one helper owns that material everywhere.
  function ringDoneMaterial() {
    return new THREE.MeshStandardMaterial({
      color: 0x2aff66, emissive: 0x0a8a2a, emissiveIntensity: 0.9,
      roughness: 0.3, metalness: 0.5 });
  }
  function ringHit(i) {
    rings[i].hit = true;
    rings[i].mesh.material = ringDoneMaterial();
    rings[i].post.visible = false;
    S.ringsHit++;
    S.score += 100;
    showMessage('RING ' + S.ringsHit + ' / ' + S.ringsTotal + '   +100', 2.2);
    if (S.ringsHit >= S.ringsTotal) {
      S.phase = 'approach';
      showMessage('ALL RINGS! NOW LAND ON RUNWAY 09', 3.5);
    }
  }

  // Pose the aircraft from the sim state: mesh nose is local -Z, so yaw
  // is -heading and pitch is +pitch to match forwardVector(); roll
  // stays -roll (right wing down for a right bank).
  function posePlane() {
    plane.position.copy(S.pos);
    plane.rotation.order = 'YXZ';
    plane.rotation.y = THREE.MathUtils.degToRad(-S.heading);
    plane.rotation.x = THREE.MathUtils.degToRad(S.pitch);
    plane.rotation.z = THREE.MathUtils.degToRad(-S.roll);
  }
  function stepFlight(dt) {
    S.time += dt;
    // --- gather input: joystick + keyboard, eased into targets
    var iRoll = input.roll;
    var iPitch = input.pitch;
    if (keys.KeyA || keys.ArrowLeft) iRoll -= 1;
    if (keys.KeyD || keys.ArrowRight) iRoll += 1;
    if (keys.KeyW || keys.ArrowUp) iPitch += 1;
    if (keys.KeyS || keys.ArrowDown) iPitch -= 1;
    if (keys.ShiftLeft || keys.ShiftRight) S.throttle = Math.min(1, S.throttle + dt * 0.5);
    if (keys.ControlLeft || keys.ControlRight) S.throttle = Math.max(0, S.throttle - dt * 0.5);
    if (input.throttle != null) S.throttle = input.throttle;
    // Fuel burns with throttle; empty tanks mean the engines quit.
    S.fuel = Math.max(0, S.fuel - S.throttle * dt * 0.45);
    if (S.fuel <= 0) S.throttle = 0;
    S.rollT = THREE.MathUtils.clamp(iRoll, -1, 1) * 34;
    // On the runway the nose can rise up to 8 deg: enough to rotate at
    // Vr, but the wheels stay planted until the speed is there.
    S.pitchT = THREE.MathUtils.clamp(iPitch, -1, 1) * (S.onGround ? 8 : 15);
    var ease = 1 - Math.exp(-dt * 3.2);
    S.roll += (S.rollT - S.roll) * ease;
    S.pitch += (S.pitchT - S.pitch) * ease;

    // --- speed: throttle pushes, drag + climb bleed it off
    var target = S.throttle * WORLD.maxSpeed;
    S.speed += (target - S.speed) * Math.min(1, dt * 0.35);
    S.speed -= Math.sin(THREE.MathUtils.degToRad(S.pitch)) * 9.8 * 0.55 * dt;
    if (S.spoiler) S.speed -= 14 * dt;
    if (S.brake || keys.KeyB) S.speed -= (S.onGround ? 30 : 4) * dt; // brake pedal
    S.speed = THREE.MathUtils.clamp(S.speed, 0, WORLD.maxSpeed);

    // --- rudder (Q/E): gentle yaw in the air, steering on the ground
    var rudder = (keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0) + (input.rudder || 0);
    if (rudder !== 0) {
      var yawRate = S.onGround ? S.speed * 0.05 : 9;
      S.heading = (S.heading + rudder * yawRate * dt + 360) % 360;
    }

    // --- turning: bank makes the heading swing, faster when slow
    if (!S.onGround) {
      var turnRate = (9.81 * Math.tan(THREE.MathUtils.degToRad(S.roll)))
        / Math.max(S.speed, 40); // rad/s, x1.6 for game feel
      S.heading = (S.heading + THREE.MathUtils.radToDeg(turnRate) * 1.6 * dt + 360) % 360;
    } else if (Math.abs(S.roll) > 4) {
      S.heading = (S.heading + S.roll * 0.02 * dt * 60 * 0.06 + 360) % 360;
    }

    // --- move: climb only when fast enough to fly; ALT is live
    var fwd = forwardVector();
    if (S.onGround) {
      if (S.speed >= WORLD.rotateSpeed && S.pitch > 2) {
        S.onGround = false;
        S.phase = 'cruise';
        showMessage('TAKEOFF! GEAR UP (G)', 2.5);
      }
      S.pos.addScaledVector(new THREE.Vector3(fwd.x, 0, fwd.z), S.speed * dt);
      S.pos.y = WORLD.groundY;
    } else {
      S.pos.addScaledVector(fwd, S.speed * dt);
      if (S.pos.y <= WORLD.groundY) { // touchdown / crash check (once per crash)
        S.pos.y = WORLD.groundY;
        if (!S.crashed) {
        var overRunway = Math.abs(S.pos.z - RW.cz) < RW.wid / 2 + 2
          && Math.abs(S.pos.x - RW.cx) < RW.len / 2;
        var vs = S.speed * Math.sin(THREE.MathUtils.degToRad(S.pitch));
        var gentle = vs > -7 && Math.abs(S.roll) < 20 && S.speed < 100;
        if (overRunway && gentle) {
          S.onGround = true;
          S.pitch = 0;
          if (!S.landedClean) {
            S.landedClean = true;
            var bonus = S.ringsHit >= S.ringsTotal ? 500 : 200;
            S.score += bonus;
            S.phase = 'complete';
            showMessage('MISSION COMPLETE — LANDED ON 09   +' + bonus, 6);
          } else {
            S.phase = 'landed';
          }
        } else {
          S.crashed = true; S.crashUntil = S.time + 1.6;
          showMessage(overRunway ? 'HARD LANDING!' : 'OFF-RUNWAY LANDING!', 1.6);
          S.speed *= 0.3;
        }
        }
      }
    }
    if (S.crashed && S.time > S.crashUntil) resetToRunway();

    // --- rings: fly through the torus centre
    for (var i = 0; i < rings.length; i++) {
      if (!rings[i].hit && S.pos.distanceTo(rings[i].pos) < WORLD.ringRadius - 3) ringHit(i);
    }

    // --- pose the aircraft from the sim state
    posePlane();
    // Flaps droop the wings a touch; spoiler pops the wing panels.
    wingL.rotation.x = S.flap * 0.03; wingR.rotation.x = S.flap * 0.03;
    gearGroup.visible = S.gearDown;
    if (beacon) beacon.visible = (S.time % 1.2) < 0.7;
    // Airport life: the fuel truck loops the apron, beacons blink.
    if (apronTruck) {
      var lt = (S.time * 0.025) % 1;
      var loop = [[-128, 112], [-12, 112], [-12, 166], [-128, 166]];
      var seg = Math.floor(lt * 4) % 4;
      var frac = lt * 4 - Math.floor(lt * 4);
      var la = loop[seg], lb = loop[(seg + 1) % 4];
      apronTruck.position.x = la[0] + (lb[0] - la[0]) * frac;
      apronTruck.position.z = la[1] + (lb[1] - la[1]) * frac;
      // The cab faces local -X, so yaw follows the travel direction.
      apronTruck.rotation.y = Math.atan2(lb[1] - la[1], -(lb[0] - la[0]));
    }
    var blink = (S.time % 1.4) < 0.7;
    if (towerBeacon) towerBeacon.visible = blink;
    if (cityBeacon) cityBeacon.visible = blink;
    // Clouds drift slowly east.
    for (var c = 0; c < clouds.length; c++) {
      clouds[c].position.x += dt * 1.5;
      if (clouds[c].position.x > 1100) clouds[c].position.x = -1100;
    }
    // Rings hold still: a tumbling torus is edge-on half the time and
    // reads as a stray gold line in the sky. The gold material catches
    // the low sun without any spin.
  }

  // ----------------------------------------------------------- chase camera
  var camPos = new THREE.Vector3(-190, 12, 90);
  var camLook = new THREE.Vector3(0, 4, 60);
  function chaseWant() {
    var fwd = forwardVector();
    var h = THREE.MathUtils.degToRad(S.heading);
    var right = new THREE.Vector3(Math.cos(h), 0, Math.sin(h));
    var behind = S.pos.clone().addScaledVector(fwd, -S.camDist);
    var offset = behind.addScaledVector(right, S.camSide);
    offset.y += S.camHeight;
    return offset;
  }
  // Three cameras: chase (default), cockpit, and the control tower.
  var towerEye = new THREE.Vector3(-24, 20, 138);
  function stepCamera(dt) {
    var fwd = forwardVector();
    var want, lookWant, stiff;
    // The cockpit rig only exists in cockpit view: chase and tower
    // must never see a glareshield floating in front of the lens.
    if (cockpitRig) cockpitRig.visible = (S.camMode === 1);
    if (S.camMode === 1) {
      // Cockpit: just ahead of the nose tip, looking down the nose —
      // the world ahead, instruments on the HUD, no airframe in the
      // way. The nose tip sits ~8.4 m ahead of the origin, so the want
      // point sits 12 m ahead and the follow is stiff (60/s): at cruise
      // speed a soft follow lags ~12 m behind its target and the lens
      // ends up inside the nose sphere, filling the frame with white.
      want = S.pos.clone().addScaledVector(fwd, 12);
      want.y += 1.3;
      lookWant = S.pos.clone().addScaledVector(fwd, 120);
      lookWant.y -= 26; // v9: aim down so the ground fills the lower frame, not empty sky
      stiff = 60;
    } else if (S.camMode === 2) {
      // Tower: fixed on the control tower cab, tracking the aircraft.
      want = towerEye.clone();
      lookWant = S.pos.clone();
      stiff = 3;
    } else {
      want = chaseWant();
      // Bank the camera a little with the plane for a dynamic chase feel.
      want.x += Math.sin(THREE.MathUtils.degToRad(-S.roll)) * 4;
      lookWant = S.pos.clone().addScaledVector(fwd, 34);
      lookWant.y += 1.5 - (S.camLookDrop || 0);
      stiff = 6;
    }
    var k = 1 - Math.exp(-dt * stiff);
    camPos.lerp(want, k);
    camLook.lerp(lookWant, 1 - Math.exp(-dt * 6));
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }

  // ------------------------------------------------------------- HUD overlay
  var overlay = ui.overlay;
  var octx = overlay ? overlay.getContext('2d') : null;
  function sizeOverlay() {
    var w = window.innerWidth, h = window.innerHeight;
    var canvasGrew = overlay.width !== w || overlay.height !== h;
    if (canvasGrew) {
      overlay.width = w;
      overlay.height = h;
    }
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  // Rounded-rect path on the HUD canvas: four arcTo corners walk the
  // panel clockwise from the top edge, so every panel shares the same
  // soft corners without repeating the corner math.
  function rr(x, y, w, h, r) {
    // Walk the four corners clockwise from the top edge: each corner
    // gets one arcTo, so the same path works for every HUD panel.
    var corners = [
      [x + w, y, x + w, y + h], [x + w, y + h, x, y + h],
      [x, y + h, x, y], [x, y, x + w, y],
    ];
    octx.beginPath();
    octx.moveTo(x + r, y);
    for (var ci = 0; ci < corners.length; ci++) {
      octx.arcTo(corners[ci][0], corners[ci][1], corners[ci][2], corners[ci][3], r);
    }
    octx.closePath();
  }
  // Instrument conversions: the sim flies in metres, the panel speaks
  // knots, feet and feet-per-minute like a real Airbus.
  var KT_PER_MS = 1.94384, FT_PER_M = 3.28084;
  function knots() { return Math.round(S.speed * KT_PER_MS); }
  function feet() { return Math.round(S.pos.y * FT_PER_M); }
  function climbRate() {
    var vertical = S.speed * Math.sin(THREE.MathUtils.degToRad(S.pitch));
    return Math.round(vertical * FT_PER_M * 60);
  }
  // Zero-pad a heading to three digits: 7 -> '007', 42 -> '042'.
  function pad3(n) { return (n < 10 ? '00' : n < 100 ? '0' : '') + n; }
  function heading3() {
    return pad3(Math.round(S.heading) % 360);
  }

  // --- analog dial helpers: every round gauge shares the same face,
  // tick ring and needle math; only the scale + value differ.
  // Dial sweep: 270 deg, zero at 135 deg (bottom-left), max at 45 deg
  // (bottom-right) through the top — the classic round-gauge layout.
  function dialFace(dx, dy, dr, label) {
    octx.fillStyle = 'rgba(8,14,22,0.92)';
    octx.beginPath(); octx.arc(dx, dy, dr, 0, Math.PI * 2); octx.fill();
    octx.strokeStyle = '#ffc233'; octx.lineWidth = 2;
    octx.beginPath(); octx.arc(dx, dy, dr, 0, Math.PI * 2); octx.stroke();
    octx.strokeStyle = 'rgba(255,255,255,0.35)'; octx.lineWidth = 1;
    octx.beginPath(); octx.arc(dx, dy, dr - 5, 0, Math.PI * 2); octx.stroke();
    octx.fillStyle = '#ffc233';
    octx.font = 'bold 9px sans-serif'; octx.textAlign = 'center';
    octx.fillText(label, dx, dy + dr + 11);
    octx.textAlign = 'left';
  }
  function dialTicks(dx, dy, dr, steps) {
    for (var i = 0; i <= steps; i++) {
      var a = (135 + i * 270 / steps) * Math.PI / 180;
      var major = i % Math.max(1, Math.round(steps / 5)) === 0;
      var e0 = dr - (major ? 10 : 6), e1 = dr - 2;
      octx.strokeStyle = major ? '#ffffff' : 'rgba(255,255,255,0.45)';
      octx.lineWidth = major ? 2 : 1;
      octx.beginPath();
      octx.moveTo(dx + Math.cos(a) * e0, dy + Math.sin(a) * e0);
      octx.lineTo(dx + Math.cos(a) * e1, dy + Math.sin(a) * e1);
      octx.stroke();
    }
  }
  function dialNeedle(dx, dy, dr, frac, color) {
    var f = Math.max(0, Math.min(1, frac));
    var a = (135 + f * 270) * Math.PI / 180;
    octx.strokeStyle = color || '#ff4040'; octx.lineWidth = 2.5;
    octx.beginPath();
    octx.moveTo(dx - Math.cos(a) * dr * 0.18, dy - Math.sin(a) * dr * 0.18);
    octx.lineTo(dx + Math.cos(a) * (dr - 8), dy + Math.sin(a) * (dr - 8));
    octx.stroke();
    octx.fillStyle = '#ffffff';
    octx.beginPath(); octx.arc(dx, dy, 3.5, 0, Math.PI * 2); octx.fill();
  }
  function dialValue(dx, dy, text, sub) {
    octx.fillStyle = '#ffffff';
    octx.font = 'bold 12px sans-serif'; octx.textAlign = 'center';
    octx.fillText(text, dx, dy + 13);
    if (sub) {
      octx.fillStyle = '#cfe3ff';
      octx.font = '9px sans-serif';
      octx.fillText(sub, dx, dy + 23);
    }
    octx.textAlign = 'left';
  }

  function drawHUD() {
    if (!octx) return;
    var W = overlay.width, H = overlay.height;
    octx.clearRect(0, 0, W, H);
    var gold = '#ffc233', white = '#ffffff', dim = '#cfe3ff';
    // Staged entry screenshots (?shot=...): the frame shows only the top
    // bar, the five gauges, the minimap and the compass tape. The mission
    // line, flight plan, centre banner and status strip are live-game
    // panels — they stay in the real game, they just never reach the
    // screenshots. (Cockpit view gets its instruments from the 3D rig
    // now, so the old 2D glareshield band is gone too.)
    var cleanShot = !!shots.name;

    // --- top bar: aircraft + live SPD / ALT / HDG / VS / THR / score
    var bw = 1050, bx = (W - bw) / 2;
    octx.fillStyle = 'rgba(8,14,24,0.86)';
    rr(bx, 12, bw, 56, 10); octx.fill();
    octx.strokeStyle = 'rgba(255,194,51,0.85)'; octx.lineWidth = 1.5;
    rr(bx, 12, bw, 56, 10); octx.stroke();
    octx.textBaseline = 'middle';
    octx.fillStyle = gold;
    octx.font = 'bold 19px sans-serif';
    octx.textAlign = 'left';
    octx.fillText('AIRBUS A320', bx + 18, 41);
    octx.fillStyle = white;
    octx.font = 'bold 19px sans-serif';
    var vs = climbRate();
    octx.fillText(
      'SPD ' + knots() + ' KT   ALT ' + feet().toLocaleString('en-US') + ' FT   HDG '
      + heading3() + '°   VS ' + (vs >= 0 ? '+' : '') + vs.toLocaleString('en-US')
      + ' FPM   THR ' + Math.round(S.throttle * 100) + '%',
      bx + 172, 41);
    octx.fillStyle = gold;
    octx.textAlign = 'right';
    octx.fillText('SCORE ' + S.score, bx + bw - 16, 41);
    octx.textAlign = 'left';

    // --- mission line under the bar (live game only, never the shots)
    if (!cleanShot) {
    octx.font = '15px sans-serif';
    octx.fillStyle = dim;
    var mission = S.mission === 'free'
      ? 'FREE FLIGHT — FLY THE COAST, THE CITY, THE SUNSET · LAND ON RUNWAY 09 ANY TIME'
      : S.phase === 'complete'
        ? 'MISSION COMPLETE — RINGS ' + S.ringsHit + '/' + S.ringsTotal + '  ·  LANDED ON RUNWAY 09'
        : 'MISSION: TAKE OFF · FLY THE ' + S.ringsTotal + ' GOLD RINGS (' + S.ringsHit + '/' + S.ringsTotal + ') · LAND ON RUNWAY 09';
    var mw = octx.measureText(mission).width;
    octx.fillStyle = 'rgba(8,14,24,0.7)';
    rr((W - mw) / 2 - 12, 76, mw + 24, 26, 8); octx.fill();
    octx.fillStyle = dim;
    octx.fillText(mission, (W - mw) / 2, 90);
    }

    // --- flight plan, bottom right (live game only, never the shots)
    if (!cleanShot) (function flightPlan() {
      var fpW = 252, fpX = W - fpW - 22, fpY = H - 276;
      var rows = [];
      rows.push({ label: 'TAKEOFF — RWY 09', done: S.phase !== 'takeoff', next: S.phase === 'takeoff' });
      var nextRing = -1;
      for (var ri = 0; ri < S.ringsTotal; ri++) {
        if (!rings[ri].hit && nextRing < 0) nextRing = ri;
      }
      for (var rj = 0; rj < S.ringsTotal; rj++) {
        rows.push({ label: 'RING ' + (rj + 1) + ' — +100', done: rings[rj].hit, next: rj === nextRing && S.phase !== 'takeoff' });
      }
      var landDone = S.phase === 'complete' || S.phase === 'landed';
      rows.push({ label: 'LAND — RWY 09  +500', done: landDone, next: !landDone && nextRing < 0 && S.phase !== 'takeoff' });
      var fpH = 34 + rows.length * 22;
      octx.fillStyle = 'rgba(8,14,24,0.72)';
      rr(fpX, fpY, fpW, fpH, 10); octx.fill();
      octx.strokeStyle = 'rgba(255,194,51,0.6)'; octx.lineWidth = 1;
      rr(fpX, fpY, fpW, fpH, 10); octx.stroke();
      octx.fillStyle = gold; octx.font = 'bold 12px sans-serif';
      octx.fillText('FLIGHT PLAN · SENJA 09', fpX + 12, fpY + 19);
      octx.textAlign = 'right';
      octx.fillText(S.ringsHit + '/' + S.ringsTotal, fpX + fpW - 12, fpY + 19);
      octx.textAlign = 'left';
      for (var rk = 0; rk < rows.length; rk++) {
        var ry = fpY + 34 + rk * 22;
        var row = rows[rk];
        if (S.mission === 'free' && rk > 0 && rk < rows.length - 1) {
          octx.fillStyle = 'rgba(207,227,255,0.4)';
          octx.font = '13px sans-serif';
          octx.fillText('–', fpX + 14, ry);
          octx.fillStyle = 'rgba(207,227,255,0.45)';
          octx.fillText(row.label, fpX + 34, ry);
          continue;
        }
        octx.font = 'bold 13px sans-serif';
        if (row.done) {
          octx.fillStyle = '#42ff70';
          octx.fillText('✓', fpX + 14, ry);
        } else if (row.next) {
          octx.fillStyle = gold;
          octx.fillText('►', fpX + 14, ry);
        } else {
          octx.fillStyle = 'rgba(207,227,255,0.5)';
          octx.fillText('○', fpX + 14, ry);
        }
        octx.font = '13px sans-serif';
        octx.fillStyle = row.done ? 'rgba(207,227,255,0.55)' : row.next ? white : 'rgba(207,227,255,0.75)';
        octx.fillText(row.label, fpX + 34, ry);
      }
    })();

    // --- centre message banner (live game only, never the shots)
    if (!cleanShot && S.message && S.time < S.messageUntil) {
      octx.font = 'bold 34px sans-serif';
      var tw = octx.measureText(S.message).width;
      octx.fillStyle = 'rgba(8,14,24,0.6)';
      rr((W - tw) / 2 - 20, H * 0.30 - 30, tw + 40, 58, 12); octx.fill();
      octx.strokeStyle = gold; octx.lineWidth = 2;
      rr((W - tw) / 2 - 20, H * 0.30 - 30, tw + 40, 58, 12); octx.stroke();
      octx.fillStyle = gold;
      octx.textAlign = 'center';
      octx.fillText(S.message, W / 2, H * 0.30);
      octx.textAlign = 'left';
    }

    // Paused overlay banner.
    if (S.paused) {
      octx.font = 'bold 30px sans-serif';
      var pw = octx.measureText('PAUSED — PRESS P TO RESUME').width;
      octx.fillStyle = 'rgba(8,14,24,0.75)';
      rr((W - pw) / 2 - 20, H * 0.44 - 28, pw + 40, 54, 12); octx.fill();
      octx.strokeStyle = gold; octx.lineWidth = 2;
      rr((W - pw) / 2 - 20, H * 0.44 - 28, pw + 40, 54, 12); octx.stroke();
      octx.fillStyle = gold;
      octx.textAlign = 'center';
      octx.fillText('PAUSED — PRESS P TO RESUME', W / 2, H * 0.44);
      octx.textAlign = 'left';
    }

    // --- minimap, top right
    var mx = W - 178, my = 118, ms = 158, sc = ms / 2200;
    octx.fillStyle = 'rgba(10,26,14,0.82)';
    rr(mx, my, ms, ms, 10); octx.fill();
    octx.strokeStyle = '#77dd77'; octx.lineWidth = 2;
    rr(mx, my, ms, ms, 10); octx.stroke();
    octx.save();
    rr(mx, my, ms, ms, 10); octx.clip();
    octx.fillStyle = '#0a7fa8'; // sea (west), same deep turquoise as the 3D water
    octx.fillRect(mx, my, (WORLD.seaEdgeX + 1100) * sc, ms);
    octx.fillStyle = '#d9c28a';
    octx.fillRect(mx + (WORLD.seaEdgeX + 1100) * sc - 4, my, 4, ms);
    octx.fillStyle = '#e8e8e8'; // runway
    octx.fillRect(mx + (RW.cx - RW.len / 2 + 1100) * sc, my + (RW.cz + 1100) * sc - 2,
      RW.len * sc, 4);
    // Town (tan) + city skyline (grey) + terminal (white square).
    octx.fillStyle = '#c8a06a';
    octx.fillRect(mx + (330 + 1100) * sc, my + (300 + 1100) * sc, 10, 8);
    octx.fillStyle = '#9aa0a6';
    octx.fillRect(mx + (480 + 1100) * sc, my + (-40 + 1100) * sc, 8, 22);
    octx.fillStyle = '#ffffff';
    octx.fillRect(mx + (-70 + 1100) * sc - 2, my + (130 + 1100) * sc - 2, 4, 4);
    octx.fillStyle = '#3a7a26'; // Pulau Senja
    octx.fillRect(mx + (WORLD.island.x + 1100) * sc - 3, my + (WORLD.island.z + 1100) * sc - 3, 6, 6);
    octx.fillStyle = dim;
    octx.font = '11px sans-serif';
    octx.fillText('SEA', mx + 8, my + 14);
    octx.fillText('APT', mx + (-70 + 1100) * sc + 6, my + (130 + 1100) * sc + 4);
    octx.fillText('CITY', mx + (480 + 1100) * sc + 10, my + (-40 + 1100) * sc + 4);
    rings.forEach(function (rg) { // rings as gold dots
      octx.fillStyle = rg.hit ? '#2aff66' : gold;
      octx.beginPath();
      octx.arc(mx + (rg.pos.x + 1100) * sc, my + (rg.pos.z + 1100) * sc, 4, 0, Math.PI * 2);
      octx.fill();
    });
    var px = mx + (S.pos.x + 1100) * sc, py = my + (S.pos.z + 1100) * sc;
    octx.fillStyle = '#ffffff';
    octx.save();
    octx.translate(px, py);
    octx.rotate(THREE.MathUtils.degToRad(S.heading));
    octx.beginPath();
    octx.moveTo(0, -8); octx.lineTo(5, 6); octx.lineTo(-5, 6); octx.closePath();
    octx.fill();
    octx.restore();
    octx.restore();
    octx.fillStyle = dim;
    octx.font = '12px sans-serif';
    octx.fillText('MAP', mx + 8, my + ms - 8);

    // --- analog gauge cluster, bottom left: five round dials (airspeed,
    // attitude, altimeter, heading, VSI) with live needles + a fuel bar.
    var hideGauges = cleanShot && S.camMode === 1; // v10 cockpit shot: 3D glass + sidestick own the frame, 2D dials + tape would cover them
    if (!hideGauges) {
    var ax = 22, ay = H - 150, aw = 388, ah = 134;
    octx.fillStyle = 'rgba(8,14,24,0.82)';
    rr(ax, ay, aw, ah, 10); octx.fill();
    octx.strokeStyle = 'rgba(255,194,51,0.85)'; octx.lineWidth = 1.5;
    rr(ax, ay, aw, ah, 10); octx.stroke();
    // Panel header: fuel state left, flight state right.
    octx.fillStyle = dim; octx.font = '11px sans-serif';
    octx.fillText('FUEL ' + Math.round(S.fuel) + '%', ax + 12, ay + 15);
    octx.fillStyle = gold; octx.font = 'bold 11px sans-serif';
    octx.textAlign = 'right';
    octx.fillText(S.onGround ? 'ON GROUND' : 'AIRBORNE', ax + aw - 12, ay + 15);
    octx.textAlign = 'left';
    var gr = 29, gy = ay + 50;
    var gx = function (i) { return ax + 43 + i * 76; };
    // Airspeed, 0-400 kt.
    dialFace(gx(0), gy, gr, 'AIRSPEED');
    dialTicks(gx(0), gy, gr, 8);
    dialNeedle(gx(0), gy, gr, knots() / 400);
    dialValue(gx(0), gy, '' + knots(), 'KT');
    // Attitude: artificial horizon inside the dial.
    dialFace(gx(1), gy, gr, 'ATTITUDE');
    (function () {
      var cx = gx(1), cy = gy, cr = gr - 6;
      octx.save();
      octx.beginPath(); octx.arc(cx, cy, cr, 0, Math.PI * 2); octx.clip();
      octx.translate(cx, cy);
      octx.rotate(THREE.MathUtils.degToRad(-S.roll));
      octx.translate(0, S.pitch * 1.2);
      octx.fillStyle = '#3f8fd2'; octx.fillRect(-cr - 4, -cr - 40, cr * 2 + 8, cr + 40);
      octx.fillStyle = '#8a5a28'; octx.fillRect(-cr - 4, 0, cr * 2 + 8, cr + 40);
      octx.strokeStyle = '#fff'; octx.lineWidth = 1.5;
      octx.beginPath(); octx.moveTo(-cr, 0); octx.lineTo(cr, 0); octx.stroke();
      octx.restore();
      octx.strokeStyle = gold; octx.lineWidth = 2;
      octx.beginPath(); octx.moveTo(cx - 11, cy); octx.lineTo(cx - 3, cy);
      octx.moveTo(cx + 3, cy); octx.lineTo(cx + 11, cy); octx.stroke();
    })();
    // Altimeter, 0-6000 ft.
    dialFace(gx(2), gy, gr, 'ALTIMETER');
    dialTicks(gx(2), gy, gr, 6);
    dialNeedle(gx(2), gy, gr, feet() / 6000);
    dialValue(gx(2), gy, feet().toLocaleString('en-US'), 'FT');
    // Heading: rotating compass rose, gold lubber line fixed at top.
    dialFace(gx(3), gy, gr, 'HEADING');
    (function () {
      var cx = gx(3), cy = gy, cr = gr - 6;
      octx.save();
      octx.beginPath(); octx.arc(cx, cy, cr, 0, Math.PI * 2); octx.clip();
      for (var b = 0; b < 360; b += 10) {
        var a = (b - S.heading) * Math.PI / 180 - Math.PI / 2;
        var major = b % 90 === 0, mid = b % 30 === 0;
        var r0 = cr - (major ? 8 : mid ? 6 : 4);
        octx.strokeStyle = major ? '#ffc233' : 'rgba(255,255,255,0.6)';
        octx.lineWidth = major ? 2 : 1;
        octx.beginPath();
        octx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        octx.lineTo(cx + Math.cos(a) * (cr - 2), cy + Math.sin(a) * (cr - 2));
        octx.stroke();
        if (major) {
          var lab = b === 0 ? 'N' : b === 90 ? 'E' : b === 180 ? 'S' : 'W';
          octx.fillStyle = '#ffc233';
          octx.font = 'bold 9px sans-serif'; octx.textAlign = 'center';
          octx.fillText(lab, cx + Math.cos(a) * (cr - 9), cy + Math.sin(a) * (cr - 9) + 3);
          octx.textAlign = 'left';
        }
      }
      octx.restore();
      octx.fillStyle = gold;
      octx.beginPath();
      octx.moveTo(cx - 5, cy - cr + 1); octx.lineTo(cx + 5, cy - cr + 1);
      octx.lineTo(cx, cy - cr + 8); octx.closePath(); octx.fill();
      octx.fillStyle = '#ffffff';
      octx.beginPath();
      octx.moveTo(cx, cy - 5); octx.lineTo(cx + 4, cy + 4); octx.lineTo(cx - 4, cy + 4);
      octx.closePath(); octx.fill();
    })();
    // Vertical speed, -2000..+2000 fpm.
    var vs = climbRate();
    dialFace(gx(4), gy, gr, 'VERT SPEED');
    dialTicks(gx(4), gy, gr, 8);
    dialNeedle(gx(4), gy, gr, (vs + 2000) / 4000);
    dialValue(gx(4), gy, (vs >= 0 ? '+' : '') + vs.toLocaleString('en-US'), 'FPM');
    // Fuel bar along the bottom of the instrument panel.
    var fuelW = aw - 24;
    octx.fillStyle = 'rgba(255,255,255,0.18)';
    rr(ax + 12, ay + ah - 18, fuelW, 9, 4); octx.fill();
    octx.fillStyle = S.fuel < 20 ? '#ff4040' : (S.fuel < 50 ? '#ffc233' : '#42ff70');
    if (S.fuel > 0) {
      rr(ax + 12, ay + ah - 18, Math.max(9, fuelW * S.fuel / 100), 9, 4); octx.fill();
    }
    } // hideGauges

    // --- compass tape, bottom centre above the status strip
    if (!hideGauges) {
    var tapeW = 460, tapeX = (W - tapeW) / 2, tapeY = (cleanShot && shots.name === 'approach') ? H - 150 : H - 66; // v9: raised in approach so the 09 numbers read
    octx.fillStyle = 'rgba(8,14,24,0.85)';
    rr(tapeX, tapeY, tapeW, 26, 8); octx.fill();
    octx.strokeStyle = 'rgba(255,194,51,0.6)'; octx.lineWidth = 1;
    rr(tapeX, tapeY, tapeW, 26, 8); octx.stroke();
    octx.save();
    rr(tapeX, tapeY, tapeW, 26, 8); octx.clip();
    var pxPerDeg = tapeW / 120; // 120 degrees visible on the tape
    octx.font = '11px sans-serif'; octx.textAlign = 'center';
    for (var d = -60; d <= 60; d += 5) {
      var hd = (Math.round(S.heading) + d + 360) % 360;
      var tx = tapeX + tapeW / 2 + d * pxPerDeg;
      var major = hd % 30 === 0;
      octx.strokeStyle = major ? '#ffffff' : 'rgba(255,255,255,0.4)';
      octx.lineWidth = 1;
      octx.beginPath();
      octx.moveTo(tx, tapeY + 4);
      octx.lineTo(tx, tapeY + (major ? 12 : 9));
      octx.stroke();
      if (major) {
        var clabel = hd === 0 ? 'N' : hd === 90 ? 'E' : hd === 180 ? 'S' : hd === 270 ? 'W' : '' + hd;
        octx.fillStyle = (hd % 90 === 0) ? gold : white;
        octx.fillText(clabel, tx, tapeY + 21);
      }
    }
    octx.restore();
    octx.textAlign = 'left';
    octx.fillStyle = gold;
    octx.beginPath();
    octx.moveTo(W / 2 - 6, tapeY); octx.lineTo(W / 2 + 6, tapeY); octx.lineTo(W / 2, tapeY + 8);
    octx.closePath(); octx.fill();
    } // hideGauges

    // --- status strip, bottom centre (live game only, never the shots)
    if (!cleanShot) {
    octx.font = '15px sans-serif';
    var camName = S.camMode === 1 ? 'COCKPIT' : S.camMode === 2 ? 'TOWER' : 'CHASE';
    var status = 'GEAR ' + (S.gearDown ? 'DOWN' : 'UP') + '   ·   FLAP ' + S.flap
      + '   ·   SPOILER ' + (S.spoiler ? 'ON' : 'OFF') + '   ·   CAM ' + camName;
    var sw = octx.measureText(status).width;
    octx.fillStyle = 'rgba(8,14,24,0.75)';
    rr((W - sw) / 2 - 12, H - 34, sw + 24, 24, 8); octx.fill();
    octx.fillStyle = dim;
    octx.fillText(status, (W - sw) / 2, H - 21);
    }
  }

  // ------------------------------------------------------------ input: DOM
  function syncThrottleKnob() {
    if (!ui.thrKnob || !ui.thrTrack) return;
    var h = ui.thrTrack.clientHeight || 140;
    ui.thrKnob.style.top = ((1 - S.throttle) * (h - 26)) + 'px';
  }
  function bindControls() {
    document.addEventListener('keydown', function (e) {
      keys[e.code] = true;
      if (e.code === 'KeyG') toggleGear();
      if (e.code === 'KeyF') cycleFlap();
      if (e.code === 'KeyR') resetToRunway();
      if (e.code === 'KeyV') cycleCamera();
      if (e.code === 'KeyP') togglePause();
      if (e.code === 'Space') e.preventDefault();
    });
    document.addEventListener('keyup', function (e) { keys[e.code] = false; });

    // Joystick: pointer events cover mouse + touch.
    var joy = { active: false, id: null };
    function joyMove(e) {
      var r = ui.joyBase.getBoundingClientRect();
      var dx = e.clientX - (r.left + r.width / 2);
      var dy = e.clientY - (r.top + r.height / 2);
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d > 45) { dx = dx / d * 45; dy = dy / d * 45; }
      ui.joyKnob.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
      input.roll = dx / 45;
      input.pitch = -dy / 45;
    }
    if (ui.joyBase) {
      ui.joyBase.addEventListener('pointerdown', function (e) {
        joy.active = true; joy.id = e.pointerId;
        ui.joyBase.setPointerCapture(e.pointerId);
        joyMove(e);
      });
      ui.joyBase.addEventListener('pointermove', function (e) {
        if (joy.active && e.pointerId === joy.id) joyMove(e);
      });
      var joyEnd = function () {
        joy.active = false;
        input.roll = 0; input.pitch = 0;
        ui.joyKnob.style.transform = 'translate(-50%,-50%)';
      };
      ui.joyBase.addEventListener('pointerup', joyEnd);
      ui.joyBase.addEventListener('pointercancel', joyEnd);
    }

    // Throttle slider: drag vertically, top = full.
    var thr = { active: false, id: null };
    function thrMove(e) {
      var r = ui.thrTrack.getBoundingClientRect();
      var y = Math.max(0, Math.min(r.height - 26, e.clientY - r.top));
      ui.thrKnob.style.top = y + 'px';
      input.throttle = 1 - (y / (r.height - 26 || 1));
    }
    if (ui.thrTrack) {
      ui.thrTrack.addEventListener('pointerdown', function (e) {
        thr.active = true; thr.id = e.pointerId;
        ui.thrTrack.setPointerCapture(e.pointerId);
        thrMove(e);
      });
      ui.thrTrack.addEventListener('pointermove', function (e) {
        if (thr.active && e.pointerId === thr.id) thrMove(e);
      });
      ui.thrTrack.addEventListener('pointerup', function () { thr.active = false; });
      ui.thrTrack.addEventListener('pointercancel', function () { thr.active = false; });
    }

    if (ui.btnGear) ui.btnGear.addEventListener('click', toggleGear);
    if (ui.btnFlap) ui.btnFlap.addEventListener('click', cycleFlap);
    if (ui.btnSpoiler) ui.btnSpoiler.addEventListener('click', toggleSpoiler);
    if (ui.btnReset) ui.btnReset.addEventListener('click', resetToRunway);
    if (ui.btnCam) ui.btnCam.addEventListener('click', cycleCamera);
    if (ui.btnPause) ui.btnPause.addEventListener('click', togglePause);
    if (ui.btnMenu) ui.btnMenu.addEventListener('click', showMenu);
    if (ui.btnStart) ui.btnStart.addEventListener('click', startFlight);
    if (ui.mRings) ui.mRings.addEventListener('click', function () { setMission('rings'); });
    if (ui.mFree) ui.mFree.addEventListener('click', function () { setMission('free'); });
    if (ui.setQuality) ui.setQuality.addEventListener('change', function () {
      var low = ui.setQuality.value === 'low';
      renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      sizeOverlay();
    });
    // Brake pedal: hold to brake (pointer down / up, mouse + touch).
    function brakeOn(e) { S.brake = true; if (e) e.preventDefault(); }
    function brakeOff() { S.brake = false; }
    if (ui.btnBrake) {
      ui.btnBrake.addEventListener('pointerdown', brakeOn);
      ui.btnBrake.addEventListener('pointerup', brakeOff);
      ui.btnBrake.addEventListener('pointercancel', brakeOff);
      ui.btnBrake.addEventListener('pointerleave', brakeOff);
    }
    window.addEventListener('resize', sizeOverlay);
  }
  function toggleGear() {
    if (!S.onGround) {
      S.gearDown = !S.gearDown;
      showMessage(S.gearDown ? 'GEAR DOWN' : 'GEAR UP', 1.4);
    }
  }
  function cycleFlap() {
    S.flap = (S.flap + 1) % 4;
    showMessage('FLAP ' + S.flap, 1.2);
  }
  function toggleSpoiler() {
    S.spoiler = !S.spoiler;
    showMessage(S.spoiler ? 'SPOILER ON' : 'SPOILER OFF', 1.2);
  }
  // Camera: chase -> cockpit -> tower -> chase. The toolbar button label
  // follows the mode so the state is always visible.
  var CAM_NAMES = ['CHASE', 'COCKPIT', 'TOWER'];
  function cycleCamera() {
    S.camMode = (S.camMode + 1) % 3;
    if (ui.btnCam) ui.btnCam.textContent = 'CAM: ' + CAM_NAMES[S.camMode];
    showMessage('CAMERA: ' + CAM_NAMES[S.camMode], 1.4);
  }
  // The pause button always shows the action it will take next: while
  // the sim runs it offers pause, while paused it offers resume. One
  // helper owns that label so the three call sites never spell it out.
  function paintPauseButton() {
    if (!ui.btnPause) return;
    ui.btnPause.textContent = S.paused ? '> RESUME' : 'II PAUSE';
  }
  function togglePause() {
    S.paused = !S.paused;
    paintPauseButton();
    if (!S.paused) showMessage('RESUMED', 1);
  }
  // Mission select from the main menu. Free Flight hides the rings and
  // the landing is worth +200 instead of the +500 ring bonus.
  function setMission(m) {
    S.mission = m;
    rings.forEach(function (rg) {
      rg.mesh.visible = (m === 'rings');
      rg.post.visible = (m === 'rings') && !rg.hit;
    });
    if (ui.mRings) ui.mRings.classList.toggle('on', m === 'rings');
    if (ui.mFree) ui.mFree.classList.toggle('on', m === 'free');
  }
  function showMenu() {
    S.paused = true;
    if (ui.menu) ui.menu.style.display = 'flex';
    paintPauseButton();
  }
  function startFlight() {
    if (ui.menu) ui.menu.style.display = 'none';
    resetToRunway();
    S.paused = false;
    paintPauseButton();
    startEngineHum();
    showMessage('TAKE OFF: FULL THROTTLE, PULL UP AT 140 KT', 5);
  }
  // Engine hum: two detuned low oscillators through a gain tied to the
  // throttle. Started only from a real click (Start button), wrapped in
  // try/catch so a missing AudioContext never breaks the game.
  var humCtx = null, humGain = null;
  function startEngineHum() {
    if (humCtx || !ui.setSound || !ui.setSound.checked) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      humCtx = new AC();
      humGain = humCtx.createGain();
      humGain.gain.value = 0.0;
      humGain.connect(humCtx.destination);
      var humBase = 55, humVoices = 2;
      for (var hv = 0; hv < humVoices; hv++) {
        var osc = humCtx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = humBase + hv * 0.7;
        var lp = humCtx.createBiquadFilter();
        lp.type = 'lowpass'; lp.frequency.value = 220;
        osc.connect(lp); lp.connect(humGain);
        osc.start();
      }
    } catch (e) { humCtx = null; humGain = null; }
  }
  function updateEngineHum() {
    if (!humCtx || !humGain) return;
    try {
      var want = S.paused ? 0 : 0.02 + S.throttle * 0.05;
      humGain.gain.setTargetAtTime(want, humCtx.currentTime, 0.2);
    } catch (e) { /* audio is cosmetic; never break the sim */ }
  }

  // ------------------------------------------------------------ shot presets
  // ?shot=cover|turn|approach|landed — deterministic staged states used
  // for the entry screenshots (and handy for testing in a browser).
  function applyShot(name) {
    if (name === 'cover') {
      S.pos.set(0, 300, 650); S.heading = 0; S.pitch = 2; S.roll = -6;
      S.speed = 150; S.throttle = 0.78; S.onGround = false; S.phase = 'cruise';
      S.gearDown = false; S.flap = 0;
      // HERO SHOT, northbound at 300 m: Pulau Senja + sea on the left,
      // the city skyline on the right, the airport dead ahead below —
      // all three landmarks in one frame, sunset glow on the left edge,
      // camera close so the Airbus fills the frame.
      S.camDist = 11; S.camHeight = 7; S.camSide = 11; S.camLookDrop = 9; // v9: closer, plane fills more frame
      input.pitch = 2 / 15; input.roll = -6 / 34; // hold the staged attitude
    } else if (name === 'turn') {
      S.pos.set(0, 380, 950); S.heading = 0; S.pitch = 3; S.roll = 18;
      S.speed = 165; S.throttle = 0.82; S.onGround = false; S.phase = 'cruise';
      S.gearDown = false; S.flap = 0;
      // High northbound bank: island left, city right, airport + rings
      // centre — sea, city and island in one frame. Shot in cockpit
      // view: glareshield + A-pillars + the 5 live gauges prove the
      // sim from the inside, the way the strongest rival shows it.
      S.camMode = 1;
      if (ui.btnCam) ui.btnCam.textContent = 'CAM: COCKPIT';
      S.camDist = 19; S.camHeight = 10; S.camSide = 10; S.camLookDrop = 16;
      input.pitch = 3 / 15; input.roll = 18 / 34; // hold the bank
      rings[0].hit = true; rings[1].hit = true; S.ringsHit = 2; S.score = 200;
      rings[0].mesh.material = ringDoneMaterial();
      rings[1].mesh.material = rings[0].mesh.material;
      rings[0].post.visible = false; rings[1].post.visible = false;
    } else if (name === 'approach') {
      S.pos.set(-420, 130, 60); S.heading = 90; S.pitch = -4; S.roll = 0; // v9: eastbound final for runway 09 (was 270/27 — wrong runway)
      S.speed = 82; S.throttle = 0.32; S.onGround = false; S.phase = 'approach';
      S.gearDown = true; S.flap = 2;
      S.camDist = 17; S.camHeight = 5; S.camSide = 7; // closer chase, slight 3/4 so the fin sits off-centre
      rings.forEach(function (rg, i) {
        rg.hit = true; rg.post.visible = false;
        rg.mesh.material = ringDoneMaterial();
      });
      S.ringsHit = 5; S.score = 500;
      input.pitch = -4 / 15; input.roll = 0; // hold the descent
      showMessage('FINAL APPROACH — RUNWAY 09', 60);
    } else if (name === 'landed') {
      // Just touched down in the touchdown zone (west end, near the
      // terminal): stopped dead on the centreline, heading 090, chase
      // camera dead behind on the centreline too — so the fuselage
      // reads parallel to the runway instead of slewed across it. The
      // old 3/4 offset camera made a parallel aeroplane look diagonal.
      S.pos.set(-120, WORLD.groundY, 60); S.heading = 90; S.pitch = 0; S.roll = 0;
      S.speed = 0; S.throttle = 0.05; S.onGround = true; S.phase = 'complete';
      S.gearDown = true; S.flap = 2; S.landedClean = true;
      input.pitch = 0; input.roll = 0;
      rings.forEach(function (rg) {
        rg.hit = true; rg.post.visible = false;
        rg.mesh.material = ringDoneMaterial();
      });
      S.ringsHit = 5; S.score = 1000;
      S.camDist = 22; S.camHeight = 8; S.camSide = 9; // v9: slight 3/4 so the SENJA AIR livery reads, not a white cross from dead behind
      S.camLookDrop = 6; // aim the chase camera down so the airframe sits
      // high in the frame, clear of the compass tape + status strip
      showMessage('MISSION COMPLETE — LANDED ON 09   +500', 60);
    }
    posePlane();
    // Snap the camera so frame 1 is already staged: cockpit view sits
    // at the windshield looking down the nose, chase sits behind the plane.
    var fwd = forwardVector();
    if (S.camMode === 1) {
      camPos.copy(S.pos).addScaledVector(fwd, 12); camPos.y += 1.3;
      camLook.copy(S.pos).addScaledVector(fwd, 120); camLook.y -= 26; // v9: aim down, ground in frame
    } else {
      camPos.copy(chaseWant());
      camLook.copy(S.pos).addScaledVector(fwd, 34);
    }
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    // v9: put the sun disc where the staged camera can see it — ahead-left,
    // high enough to clear the terrain, in every shot (the west sun sits
    // behind the camera on the eastbound approach/landed shots).
    var sunAt = { cover: [-520, 470, -500], turn: [-480, 540, -100], approach: [750, 330, -480], landed: [850, 180, -350] }[name]; // v9 landed sun lowered: was half-hidden behind the top bar
    if (sunAt) {
      sunDisc.position.set(sunAt[0], sunAt[1], sunAt[2]);
      sunHalo.position.set(sunAt[0] - 8, sunAt[1], sunAt[2] - 8);
      sunDisc.lookAt(camera.position); sunHalo.lookAt(camera.position);
    }
  }

  // ------------------------------------------------------------------ boot
  S.pos = new THREE.Vector3(WORLD.startX, WORLD.groundY, WORLD.startZ);
  sizeOverlay();
  bindControls();
  if (shots.name) {
    // Staged screenshots: menu hidden, sim running, chase camera.
    if (ui.menu) ui.menu.style.display = 'none';
    S.camMode = 0;
    applyShot(shots.name);
  } else {
    // Real players start at the main menu; the sim waits behind it.
    showMenu();
  }

  // Main loop: dt is clamped so a backgrounded tab never jumps the sim
  // forward; the tick callback re-arms itself each frame.
  var lastT = 0;
  function tick(now) {
    var dt = Math.min(0.05, (now - lastT) / 1000 || 0.016);
    lastT = now;
    if (!S.paused) {
      stepFlight(dt);
      stepCamera(dt);
    }
    updateEngineHum();
    drawHUD();
    renderer.render(scene, camera);
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tick);
  }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tick);

  // Public handle for the headless screenshot runner (and for debugging
  // in a browser console). The game itself never calls Node APIs.
  window.SenjaSim = {
    state: S,
    input: input,
    scene: scene,
    camera: camera,
    renderer: renderer,
    step: function (dt) {
      stepFlight(dt);
      stepCamera(dt);
      drawHUD();
      renderer.render(scene, camera);
    },
    overlay: overlay,
    applyShot: applyShot,
    cycleCamera: cycleCamera,
    togglePause: togglePause,
    setMission: setMission,
    startFlight: startFlight,
  };
})();
