import * as THREE from 'three';

let sharedMetalNormal = null;
let sharedMetalArm = null;

function getSharedMetalMaps() {
  if (!sharedMetalNormal) {
    const loader = new THREE.TextureLoader();
    sharedMetalNormal = loader.load('./assets/textures/metal_plate_02/nor_gl.jpg');
    sharedMetalArm = loader.load('./assets/textures/metal_plate_02/arm.jpg');
    for (const t of [sharedMetalNormal, sharedMetalArm]) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(2, 2);
    }
  }
  return { normalMap: sharedMetalNormal, armMap: sharedMetalArm };
}

function makeGrimeOverlay(ctx, w, h, count = 420) {
  for (let i = 0; i < count; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const r = 1 + Math.random() * 10;
    ctx.fillStyle = Math.random() > 0.45
      ? `rgba(65, 36, 18, ${0.08 + Math.random() * 0.16})`
      : `rgba(18, 16, 14, ${0.08 + Math.random() * 0.15})`;
    ctx.fillRect(x, y, r * (1 + Math.random() * 2), 1 + Math.random() * 3);
  }
}

function createMissileBodyTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Olive-drab weathered military fuselage
  ctx.fillStyle = '#47513b';
  ctx.fillRect(0, 0, 512, 512);

  // Panel seams & rivets
  ctx.strokeStyle = 'rgba(20, 22, 16, 0.55)';
  ctx.lineWidth = 3;
  for (const y of [96, 210, 340, 430]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Yellow & black live ordnance hazard band near nose section
  ctx.fillStyle = '#d99c1e';
  ctx.fillRect(0, 108, 512, 46);
  ctx.fillStyle = '#1b1916';
  for (let x = -48; x < 560; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 108);
    ctx.lineTo(x + 24, 108);
    ctx.lineTo(x + 6, 154);
    ctx.lineTo(x - 18, 154);
    ctx.closePath();
    ctx.fill();
  }

  // Crimson warhead stripe
  ctx.fillStyle = '#a32820';
  ctx.fillRect(0, 0, 512, 92);

  // Military stencil lettering
  ctx.fillStyle = 'rgba(235, 224, 188, 0.82)';
  ctx.font = 'bold 28px monospace';
  ctx.fillText('UXO-09  LIVE WARHEAD', 42, 265);
  ctx.font = 'bold 22px monospace';
  ctx.fillStyle = '#e6b23a';
  ctx.fillText('DANGER  NO IMPACT', 68, 305);

  makeGrimeOverlay(ctx, 512, 512, 500);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRocketBodyTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Weathered aerospace off-white / silver aluminum hull
  ctx.fillStyle = '#c8c4ba';
  ctx.fillRect(0, 0, 512, 512);

  // Red nose fairing & tail band
  ctx.fillStyle = '#b43426';
  ctx.fillRect(0, 0, 512, 118);
  ctx.fillRect(0, 418, 512, 52);

  // Iconic black & white roll-pattern checkerboard interstage band
  const bandY = 175;
  const bandH = 68;
  const cols = 8;
  const cellW = 512 / cols;
  for (let i = 0; i < cols; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1c1c1e' : '#dcd8ce';
    ctx.fillRect(i * cellW, bandY, cellW, bandH * 0.5);
    ctx.fillStyle = i % 2 === 0 ? '#dcd8ce' : '#1c1c1e';
    ctx.fillRect(i * cellW, bandY + bandH * 0.5, cellW, bandH * 0.5);
  }

  // Dark soot & panel lines
  ctx.strokeStyle = 'rgba(30, 28, 26, 0.5)';
  ctx.lineWidth = 2.5;
  for (const y of [118, 175, 243, 330, 418]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Reentry scorch gradient near engine base
  const grad = ctx.createLinearGradient(0, 380, 0, 512);
  grad.addColorStop(0, 'rgba(30,24,20,0)');
  grad.addColorStop(1, 'rgba(26,20,16,0.72)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 380, 512, 132);

  // Hull code stencil
  ctx.fillStyle = '#252422';
  ctx.font = 'bold 34px monospace';
  ctx.fillText('R-77  SCRAP', 110, 310);

  makeGrimeOverlay(ctx, 512, 512, 460);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRustyCarPaintTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Faded junkyard steel-blue/teal car paint
  ctx.fillStyle = '#486872';
  ctx.fillRect(0, 0, 512, 512);

  // Big rust patches & peeled paint blotches
  for (let i = 0; i < 48; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const rx = 12 + Math.random() * 44;
    const ry = 8 + Math.random() * 26;
    const g = ctx.createRadialGradient(x, y, 2, x, y, rx);
    g.addColorStop(0, 'rgba(128, 62, 28, 0.85)');
    g.addColorStop(0.6, 'rgba(92, 46, 22, 0.55)');
    g.addColorStop(1, 'rgba(92, 46, 22, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  makeGrimeOverlay(ctx, 512, 512, 520);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 1. LIVE SCRAP MISSILE — Horizontal military cruise/artillery missile on iron chocks,
 *    with unmistakable red warhead nose, hazard stripes, fins, and blinking red armed LED!
 */
function buildScrapMissile() {
  const { normalMap, armMap } = getSharedMetalMaps();
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();

  // Lathe fuselage along +Y, then rotated horizontal along X
  const profile = [
    new THREE.Vector2(0.001, 0.52), // fuse tip
    new THREE.Vector2(0.022, 0.50), // brass nose contact switch
    new THREE.Vector2(0.055, 0.44),
    new THREE.Vector2(0.092, 0.35),
    new THREE.Vector2(0.115, 0.24), // warhead shoulder
    new THREE.Vector2(0.118, 0.14),
    new THREE.Vector2(0.118, -0.34), // cylindrical fuselage
    new THREE.Vector2(0.105, -0.42), // boat-tail taper
    new THREE.Vector2(0.072, -0.47),
    new THREE.Vector2(0.092, -0.52), // exhaust nozzle flare
    new THREE.Vector2(0.055, -0.52),
    new THREE.Vector2(0.001, -0.46),
  ];
  const fuselageGeo = new THREE.LatheGeometry(profile, 28);
  const bodyTex = createMissileBodyTexture();
  const fuselageMat = new THREE.MeshStandardMaterial({
    map: bodyTex,
    normalMap,
    aoMap: armMap,
    roughnessMap: armMap,
    metalnessMap: armMap,
    roughness: 0.72,
    metalness: 0.78,
  });
  const fuselage = new THREE.Mesh(fuselageGeo, fuselageMat);
  bodyGroup.add(fuselage);

  // Brass impact fuse pin at tip
  const fuseMat = new THREE.MeshStandardMaterial({
    color: 0xc8a14a,
    roughness: 0.35,
    metalness: 0.92,
  });
  const fusePin = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.045, 12), fuseMat);
  fusePin.position.y = 0.535;
  bodyGroup.add(fusePin);

  // Blinking armed red warning LED collar right behind the nose cone!
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xff2211,
    emissive: 0xff1e0a,
    emissiveIntensity: 3.2,
    roughness: 0.2,
    metalness: 0.1,
  });
  const ledBulb = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), ledMat);
  ledBulb.position.set(0, 0.34, 0.092);
  ledBulb.name = 'missile_armed_led';
  bodyGroup.add(ledBulb);

  // Riveted dark iron mounting collars
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x2c2e2b,
    normalMap,
    roughness: 0.65,
    metalness: 0.85,
  });
  for (const ry of [0.16, -0.14, -0.32]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.011, 8, 24), darkIronMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = ry;
    bodyGroup.add(ring);
  }

  // 4 Swept delta tail fins (cruciform at 45 deg so bottom fins rest stably!)
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(0.14, -0.05);
  finShape.lineTo(0.14, -0.17);
  finShape.lineTo(0, -0.20);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelSize: 0.003,
    bevelThickness: 0.003,
    bevelSegments: 1,
  });
  finGeo.translate(0, 0, -0.007);

  const finMat = new THREE.MeshStandardMaterial({
    color: 0x3b4232,
    normalMap,
    roughness: 0.68,
    metalness: 0.82,
  });

  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(finGeo, finMat);
    const angle = Math.PI * 0.25 + (i * Math.PI) / 2;
    fin.position.set(Math.cos(angle) * 0.095, -0.22, Math.sin(angle) * 0.095);
    fin.rotation.y = -angle;
    bodyGroup.add(fin);
  }

  // 4 smaller forward steering canards
  const canardGeo = new THREE.BoxGeometry(0.06, 0.08, 0.01);
  for (let i = 0; i < 4; i++) {
    const c = new THREE.Mesh(canardGeo, darkIronMat);
    const angle = Math.PI * 0.25 + (i * Math.PI) / 2;
    c.position.set(Math.cos(angle) * 0.125, 0.22, Math.sin(angle) * 0.125);
    c.rotation.y = -angle;
    bodyGroup.add(c);
  }

  // Orient missile horizontally pointing slightly forward-right across the anvil
  bodyGroup.rotation.z = -Math.PI / 2;
  bodyGroup.position.y = 0.20;
  root.add(bodyGroup);

  // Two heavy timber/iron cradle chocks underneath so it sits solidly on the anvil
  const chockMat = new THREE.MeshStandardMaterial({ color: 0x3a2f26, roughness: 0.9, metalness: 0.18 });
  for (const cx of [-0.20, 0.16]) {
    const chock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.24, 2, 2, 4), chockMat);
    chock.position.set(cx, 0.055, 0);
    root.add(chock);
  }

  return root;
}

/**
 * 2. SCRAP BOOSTER ROCKET — Standing retro aerospace booster rocket with checkerboard
 *    roll pattern, 4 swept fins, riveted interstage rings, and dark titanium nozzle!
 */
function buildScrapRocket() {
  const { normalMap, armMap } = getSharedMetalMaps();
  const root = new THREE.Group();

  const profile = [
    new THREE.Vector2(0.001, 0.88), // probe tip
    new THREE.Vector2(0.012, 0.84),
    new THREE.Vector2(0.016, 0.78),
    new THREE.Vector2(0.058, 0.72), // ogive nose cone
    new THREE.Vector2(0.105, 0.62),
    new THREE.Vector2(0.135, 0.48),
    new THREE.Vector2(0.145, 0.32),
    new THREE.Vector2(0.142, 0.14),
    new THREE.Vector2(0.118, 0.08), // engine skirt taper
    new THREE.Vector2(0.075, 0.07),
    new THREE.Vector2(0.105, 0.01), // engine bell rim
    new THREE.Vector2(0.065, 0.01),
    new THREE.Vector2(0.001, 0.06),
  ];
  const bodyGeo = new THREE.LatheGeometry(profile, 30);
  const bodyMat = new THREE.MeshStandardMaterial({
    map: createRocketBodyTexture(),
    normalMap,
    aoMap: armMap,
    roughnessMap: armMap,
    metalnessMap: armMap,
    roughness: 0.62,
    metalness: 0.74,
  });
  const hull = new THREE.Mesh(bodyGeo, bodyMat);
  root.add(hull);

  // Dark scorched steel engine bell & structural bands
  const nozzleMat = new THREE.MeshStandardMaterial({
    color: 0x333538,
    normalMap,
    roughness: 0.48,
    metalness: 0.9,
  });
  for (const ry of [0.52, 0.34, 0.16]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.144, 0.009, 8, 26), nozzleMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = ry;
    root.add(band);
  }

  // Side porthole hatch on upper stage
  const hatchRing = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.01, 8, 16), nozzleMat);
  hatchRing.position.set(0, 0.44, 0.136);
  root.add(hatchRing);
  const hatchGlass = new THREE.Mesh(
    new THREE.CircleGeometry(0.036, 16),
    new THREE.MeshStandardMaterial({ color: 0x1d2b36, roughness: 0.18, metalness: 0.6 })
  );
  hatchGlass.position.set(0, 0.44, 0.137);
  root.add(hatchGlass);

  // 4 Swept red-metal aerodynamic stabilizer fins resting flush at y = 0
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0.28);
  finShape.lineTo(0.13, 0.14);
  finShape.lineTo(0.15, 0.0);
  finShape.lineTo(0.06, 0.0);
  finShape.lineTo(0.02, 0.08);
  finShape.lineTo(0, 0.10);
  finShape.closePath();

  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelSize: 0.004,
    bevelThickness: 0.004,
    bevelSegments: 1,
  });
  finGeo.translate(0, 0, -0.009);

  const finMat = new THREE.MeshStandardMaterial({
    color: 0xa43326,
    normalMap,
    roughness: 0.64,
    metalness: 0.68,
  });

  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(finGeo, finMat);
    const angle = Math.PI * 0.25 + (i * Math.PI) / 2;
    fin.position.set(Math.cos(angle) * 0.11, 0, Math.sin(angle) * 0.11);
    fin.rotation.y = -angle;
    root.add(fin);
  }

  return root;
}

/**
 * 3. JUNKYARD SCRAP SEDAN CAR — Compact weathered steel car with subdivided body shell,
 *    cabin roof, windshield/windows, grille, headlights, bumpers, and 4 rubber tires!
 */
function buildScrapCar() {
  const { normalMap, armMap } = getSharedMetalMaps();
  const root = new THREE.Group();

  const paintMat = new THREE.MeshStandardMaterial({
    map: createRustyCarPaintTexture(),
    normalMap,
    aoMap: armMap,
    roughnessMap: armMap,
    metalnessMap: armMap,
    roughness: 0.74,
    metalness: 0.66,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x262524,
    normalMap,
    roughness: 0.72,
    metalness: 0.65,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0x9fa4a8,
    roughness: 0.34,
    metalness: 0.9,
  });

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1e2c34,
    roughness: 0.18,
    metalness: 0.72,
  });

  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x1b1a19,
    roughness: 0.92,
    metalness: 0.08,
  });

  // Main lower body chassis (subdivided so hammer dents cave the hood/fenders/trunk!)
  const bodyGeo = new THREE.BoxGeometry(0.74, 0.15, 0.34, 14, 4, 7);
  // Subtle automotive hood slope & fender taper
  const bPos = bodyGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    let x = bPos.getX(i);
    let y = bPos.getY(i);
    let z = bPos.getZ(i);
    if (y > 0.02) {
      // Taper slightly inward at beltline & drop hood nose gracefully
      z *= 0.94;
      if (x > 0.16) y -= (x - 0.16) * 0.14;
      if (x < -0.22) y -= (-0.22 - x) * 0.08;
    }
    bPos.setXYZ(i, x, y, z);
  }
  bodyGeo.computeVertexNormals();
  const lowerBody = new THREE.Mesh(bodyGeo, paintMat);
  lowerBody.position.set(0, 0.155, 0);
  root.add(lowerBody);

  // Upper cabin & roof (subdivided so hammering the roof collapses the passenger compartment!)
  const cabinGeo = new THREE.BoxGeometry(0.36, 0.145, 0.30, 10, 4, 6);
  const cPos = cabinGeo.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    let x = cPos.getX(i);
    let y = cPos.getY(i);
    let z = cPos.getZ(i);
    if (y > 0) {
      // Taper windshield, rear glass, and tumblehome sides
      x *= 0.74;
      z *= 0.84;
    }
    cPos.setXYZ(i, x, y, z);
  }
  cabinGeo.computeVertexNormals();
  const cabin = new THREE.Mesh(cabinGeo, paintMat);
  cabin.position.set(-0.03, 0.295, 0);
  root.add(cabin);

  // Dark tinted windshield, rear glass & side windows recessed slightly onto cabin
  const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.125, 4, 2), glassMat);
  frontGlass.position.set(0.132, 0.295, 0);
  frontGlass.rotation.y = Math.PI / 2;
  frontGlass.rotation.x = -0.34;
  root.add(frontGlass);

  const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.12, 4, 2), glassMat);
  rearGlass.position.set(-0.192, 0.295, 0);
  rearGlass.rotation.y = -Math.PI / 2;
  rearGlass.rotation.x = -0.34;
  root.add(rearGlass);

  for (const side of [-1, 1]) {
    const sideGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.10, 4, 2), glassMat);
    sideGlass.position.set(-0.03, 0.295, side * 0.139);
    sideGlass.rotation.y = side > 0 ? 0 : Math.PI;
    sideGlass.rotation.x = side * -0.15;
    root.add(sideGlass);
  }

  // Front & rear steel bumpers + radiator grille + headlights + tail lights
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.045, 0.35, 2, 2, 6), chromeMat);
  frontBumper.position.set(0.375, 0.105, 0);
  root.add(frontBumper);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.045, 0.35, 2, 2, 6), chromeMat);
  rearBumper.position.set(-0.375, 0.105, 0);
  root.add(rearBumper);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.06, 0.17, 1, 2, 4), darkTrimMat);
  grille.position.set(0.372, 0.155, 0);
  root.add(grille);

  const headlightMat = new THREE.MeshStandardMaterial({ color: 0xe8dec2, roughness: 0.2, metalness: 0.4 });
  const taillightMat = new THREE.MeshStandardMaterial({ color: 0x9c2018, roughness: 0.3, metalness: 0.3 });
  for (const lz of [-0.115, 0.115]) {
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.018, 12), headlightMat);
    hl.rotation.z = Math.PI / 2;
    hl.position.set(0.368, 0.162, lz);
    root.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.032, 0.055), taillightMat);
    tl.position.set(-0.372, 0.168, lz);
    root.add(tl);
  }

  // 4 chunky wheels with steel hubs (resting cleanly at y = 0)
  const wheelGeo = new THREE.CylinderGeometry(0.088, 0.088, 0.055, 18);
  wheelGeo.rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.06, 12);
  hubGeo.rotateX(Math.PI / 2);

  for (const wx of [-0.22, 0.23]) {
    for (const wz of [-0.165, 0.165]) {
      const tire = new THREE.Mesh(wheelGeo, rubberMat);
      tire.position.set(wx, 0.088, wz);
      root.add(tire);
      const hub = new THREE.Mesh(hubGeo, chromeMat);
      hub.position.set(wx, 0.088, wz);
      root.add(hub);
    }
  }

  return root;
}

export function createSpecialModel(proceduralId) {
  switch (proceduralId) {
    case 'scrap_missile':
      return buildScrapMissile();
    case 'scrap_rocket':
      return buildScrapRocket();
    case 'scrap_sedan':
      return buildScrapCar();
    default:
      throw new Error(`Unknown procedural scrap model: ${proceduralId}`);
  }
}

export function updateSpecialScrapVisuals(scrapRoot, elapsedSec) {
  const led = scrapRoot.getObjectByName('missile_armed_led');
  if (led && led.material) {
    // Ominous rapid red armed fuse blink!
    const pulse = Math.sin(elapsedSec * 9.5) > 0 ? 4.8 : 0.35;
    led.material.emissiveIntensity = pulse;
  }
}
