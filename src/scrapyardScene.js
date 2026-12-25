import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ENVIRONMENT_MODELS } from './scrapCatalog.js';

export const ANVIL_TOP_Y = 0.88;
export const ANVIL_Z = -1.08;
export const ANVIL_WIDTH = 1.38;
export const ANVIL_DEPTH = 1.04;

function loadPbrSet(loader, basePath, repeatX = 1, repeatY = 1, maxAniso = 4) {
  const diff = loader.load(`${basePath}/diffuse.jpg`);
  diff.colorSpace = THREE.SRGBColorSpace;
  const nor = loader.load(`${basePath}/nor_gl.jpg`);
  const arm = loader.load(`${basePath}/arm.jpg`);

  for (const t of [diff, nor, arm]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.anisotropy = maxAniso;
  }
  return { map: diff, normalMap: nor, aoMap: arm, roughnessMap: arm, metalnessMap: arm };
}

function createHazardStripeTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#c88c1e';
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.fillStyle = '#1b1815';
  const stripeW = 48;
  for (let x = -128; x < c.width + 128; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + stripeW, 0);
    ctx.lineTo(x + stripeW - 64, c.height);
    ctx.lineTo(x - 64, c.height);
    ctx.closePath();
    ctx.fill();
  }

  // Gritty scratches and oil smudges
  for (let i = 0; i < 650; i++) {
    const x = Math.random() * c.width;
    const y = Math.random() * c.height;
    const w = 1 + Math.random() * 14;
    const h = 1 + Math.random() * 3;
    ctx.fillStyle = Math.random() > 0.45 ? 'rgba(28, 22, 18, 0.35)' : 'rgba(190, 175, 150, 0.22)';
    ctx.fillRect(x, y, w, h);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 1);
  return tex;
}

function createSteelScratchBump() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 512, 512);

  // Hammer pit marks in the center of the anvil
  for (let i = 0; i < 240; i++) {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.pow(Math.random(), 0.7) * 200;
    const x = 256 + Math.cos(angle) * r;
    const y = 256 + Math.sin(angle) * r;
    const rad = 4 + Math.random() * 16;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, 'rgba(30,30,30,0.45)');
    g.addColorStop(0.7, 'rgba(185,185,185,0.22)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Gouges and scratches
  for (let i = 0; i < 160; i++) {
    ctx.strokeStyle = Math.random() > 0.5 ? 'rgba(215,215,215,0.28)' : 'rgba(35,35,35,0.3)';
    ctx.lineWidth = 0.8 + Math.random() * 2;
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const len = 10 + Math.random() * 65;
    const a = Math.random() * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export async function buildScrapyardScene(scene, renderer, onProgress, isMobile = false) {
  const maxAniso = isMobile ? Math.min(2, renderer.capabilities.getMaxAnisotropy()) : Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const texLoader = new THREE.TextureLoader();

  // Warm dusty industrial atmosphere
  scene.background = new THREE.Color(0x171412);
  scene.fog = new THREE.FogExp2(0x191512, 0.085);

  // Load foundry HDRI for rich metal reflections
  const rgbeLoader = new RGBELoader();
  try {
    const hdr = await rgbeLoader.loadAsync('./assets/hdri/industrial_workshop_foundry_1k.hdr');
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    scene.environment = hdr;
    scene.environmentIntensity = 0.72;
  } catch (err) {
    console.warn('HDRI fallback:', err);
  }
  onProgress?.(0.35);

  // PBR texture sets
  const metalPlatePbr = loadPbrSet(texLoader, './assets/textures/metal_plate_02', 1.4, 1.1, maxAniso);
  const corrugatedPbr = loadPbrSet(texLoader, './assets/textures/rusty_corrugated_iron', 5, 2.2, maxAniso);
  const concretePbr = loadPbrSet(texLoader, './assets/textures/concrete_floor_damaged_01', 4.5, 4.5, maxAniso);
  const beltPbr = loadPbrSet(texLoader, './assets/textures/dashed_anti_skid_tiles', 6.5, 1.5, maxAniso);
  const hazardTex = createHazardStripeTexture();
  const anvilScuffBump = isMobile ? null : createSteelScratchBump();

  // Shared materials
  const steelAnvilMat = new THREE.MeshStandardMaterial({
    ...metalPlatePbr,
    color: new THREE.Color(0xb8b2a8),
    roughness: 0.85,
    metalness: 0.92,
    normalScale: new THREE.Vector2(1.2, 1.2),
    ...(anvilScuffBump ? { bumpMap: anvilScuffBump, bumpScale: 0.012 } : {}),
  });

  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x262422,
    roughness: 0.68,
    metalness: 0.85,
  });

  const rustedSteelMat = new THREE.MeshStandardMaterial({
    ...metalPlatePbr,
    color: new THREE.Color(0x7c5a46),
    roughness: 0.92,
    metalness: 0.75,
  });

  const hazardMat = new THREE.MeshStandardMaterial({
    map: hazardTex,
    roughness: 0.62,
    metalness: 0.25,
  });

  const beltMat = new THREE.MeshStandardMaterial({
    ...beltPbr,
    color: new THREE.Color(0x282726),
    roughness: 0.95,
    metalness: 0.12,
    normalScale: new THREE.Vector2(1.1, 1.1),
  });

  const rollerMat = new THREE.MeshStandardMaterial({
    color: 0x76797d,
    roughness: 0.36,
    metalness: 0.92,
  });

  // === LIGHTING ===
  const hemi = new THREE.HemisphereLight(0xb2bfd0, 0x453122, isMobile ? 0.62 : 0.45);
  scene.add(hemi);

  // Main overhead industrial lamp spotlight/directional key light
  const keyLight = new THREE.SpotLight(0xffe0b5, 22, 14, Math.PI * 0.34, 0.55, 1.4);
  keyLight.position.set(0.05, 2.55, ANVIL_Z + 0.15);
  keyLight.target.position.set(0, ANVIL_TOP_Y, ANVIL_Z);
  // Skip expensive real-time shadow map pass on mobile GPUs; use a crisp zero-cost contact shadow quad instead!
  keyLight.castShadow = !isMobile;
  if (!isMobile) {
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.018;
    keyLight.shadow.focus = 0.9;
  }
  scene.add(keyLight, keyLight.target);

  // Cool skylight rim from high factory window to carve sharp metallic dents
  const rimLight = new THREE.DirectionalLight(0x9ec0e6, 1.45);
  rimLight.position.set(3.2, 3.6, -2.8);
  rimLight.target.position.set(0, ANVIL_TOP_Y, ANVIL_Z);
  scene.add(rimLight, rimLight.target);

  // Desktop-only extra warm fill point light (mobile saves a per-fragment point light pass!)
  if (!isMobile) {
    const fillLeft = new THREE.PointLight(0xff9b45, 4.5, 6, 1.8);
    fillLeft.position.set(-2.1, 1.65, ANVIL_Z + 0.4);
    scene.add(fillLeft);
  }

  // === WORKSHOP STRUCTURE ===
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 12),
    new THREE.MeshStandardMaterial({
      ...concretePbr,
      color: 0x7e7870,
      roughness: 0.96,
      metalness: 0.05,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -1.2);
  floor.receiveShadow = true;
  scene.add(floor);

  const wallMat = new THREE.MeshStandardMaterial({
    ...corrugatedPbr,
    color: 0x877568,
    roughness: 0.92,
    metalness: 0.62,
  });

  // Back wall
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(12, 4.8), wallMat);
  backWall.position.set(0, 2.4, -3.7);
  backWall.receiveShadow = true;
  scene.add(backWall);

  // Side walls
  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(10, 4.8), wallMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-4.5, 2.4, -0.8);
  scene.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(10, 4.8), wallMat);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.position.set(4.5, 2.4, -0.8);
  scene.add(rightWall);

  // Ceiling dark corrugated roof
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 10),
    new THREE.MeshStandardMaterial({ color: 0x161412, roughness: 0.95, metalness: 0.4 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, 4.1, -1.2);
  scene.add(ceiling);

  // Structural steel H-columns & overhead truss beam
  const beamGeoV = new THREE.BoxGeometry(0.18, 4.1, 0.18);
  for (const bx of [-3.4, -1.45, 1.45, 3.4]) {
    const col = new THREE.Mesh(beamGeoV, darkIronMat);
    col.position.set(bx, 2.05, -3.55);
    scene.add(col);
  }
  const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.22, 0.22), darkIronMat);
  crossBeam.position.set(0, 3.65, ANVIL_Z);
  scene.add(crossBeam);

  // Back wall industrial factory window glow (cool overcast daylight)
  const windowGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 1.15),
    new THREE.MeshBasicMaterial({ color: 0x8ea7bf })
  );
  windowGlow.position.set(1.8, 2.95, -3.66);
  scene.add(windowGlow);
  // Window mullions
  for (let i = -2; i <= 2; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.2, 0.06), darkIronMat);
    bar.position.set(1.8 + i * 0.62, 2.95, -3.63);
    scene.add(bar);
  }

  // === HEAVY STEEL SMASHING ANVIL BENCH (with impact recoil group!) ===
  const anvilGroup = new THREE.Group();
  anvilGroup.position.set(0, 0, ANVIL_Z);
  scene.add(anvilGroup);

  // Main thick forged steel impact deck (top flush at ANVIL_TOP_Y)
  const slabThickness = 0.11;
  const anvilTop = new THREE.Mesh(
    new THREE.BoxGeometry(ANVIL_WIDTH, slabThickness, ANVIL_DEPTH),
    steelAnvilMat
  );
  anvilTop.position.set(0, ANVIL_TOP_Y - slabThickness / 2, 0);
  anvilTop.castShadow = true;
  anvilTop.receiveShadow = true;
  anvilGroup.add(anvilTop);

  // Beveled steel impact lip & front yellow/black hazard bumper
  const frontHazard = new THREE.Mesh(
    new THREE.BoxGeometry(ANVIL_WIDTH + 0.04, 0.095, 0.055),
    hazardMat
  );
  frontHazard.position.set(0, ANVIL_TOP_Y - 0.055, ANVIL_DEPTH / 2 + 0.022);
  frontHazard.castShadow = true;
  frontHazard.receiveShadow = true;
  anvilGroup.add(frontHazard);

  // Back guard plate (stops flying scrap & sparks cleanly)
  const backGuard = new THREE.Mesh(
    new THREE.BoxGeometry(ANVIL_WIDTH + 0.06, 0.24, 0.05),
    rustedSteelMat
  );
  backGuard.position.set(0, ANVIL_TOP_Y + 0.09, -ANVIL_DEPTH / 2 - 0.02);
  backGuard.castShadow = true;
  backGuard.receiveShadow = true;
  anvilGroup.add(backGuard);

  // Under-deck chassis & heavy bolted steel legs
  const underDeck = new THREE.Mesh(
    new THREE.BoxGeometry(ANVIL_WIDTH - 0.12, 0.16, ANVIL_DEPTH - 0.14),
    darkIronMat
  );
  underDeck.position.set(0, ANVIL_TOP_Y - slabThickness - 0.08, 0);
  anvilGroup.add(underDeck);

  const legGeo = new THREE.BoxGeometry(0.13, ANVIL_TOP_Y - slabThickness, 0.13);
  for (const lx of [-ANVIL_WIDTH / 2 + 0.12, ANVIL_WIDTH / 2 - 0.12]) {
    for (const lz of [-ANVIL_DEPTH / 2 + 0.12, ANVIL_DEPTH / 2 - 0.12]) {
      const leg = new THREE.Mesh(legGeo, darkIronMat);
      leg.position.set(lx, (ANVIL_TOP_Y - slabThickness) / 2, lz);
      leg.castShadow = true;
      leg.receiveShadow = true;
      anvilGroup.add(leg);

      // Floor anchor plate
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.22), rustedSteelMat);
      foot.position.set(lx, 0.015, lz);
      anvilGroup.add(foot);
    }
  }

  // Heavy steel crossbar brace
  const brace = new THREE.Mesh(new THREE.BoxGeometry(ANVIL_WIDTH - 0.24, 0.08, 0.08), darkIronMat);
  brace.position.set(0, 0.24, 0);
  anvilGroup.add(brace);

  // === LEFT INCOMING & RIGHT OUTGOING CONVEYOR BELTS ===
  const rollers = [];

  function buildConveyorSection(xStart, xEnd) {
    const len = Math.abs(xEnd - xStart);
    const cx = (xStart + xEnd) / 2;
    const beltW = 0.86;
    const beltY = ANVIL_TOP_Y - 0.045;

    const section = new THREE.Group();
    section.position.set(cx, 0, ANVIL_Z);
    scene.add(section);

    // Rubber belt top
    const beltMesh = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, beltW), beltMat);
    beltMesh.position.set(0, beltY, 0);
    beltMesh.receiveShadow = true;
    section.add(beltMesh);

    // Side steel frame rails
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.13, 0.055), rustedSteelMat);
      rail.position.set(0, beltY + 0.01, side * (beltW / 2 + 0.025));
      rail.castShadow = true;
      rail.receiveShadow = true;
      section.add(rail);

      // Guard lip on back side
      if (side === -1) {
        const guide = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 0.025), hazardMat);
        guide.position.set(0, beltY + 0.11, side * (beltW / 2 + 0.03));
        section.add(guide);
      }
    }

    // Steel support legs
    const numLegs = Math.max(2, Math.round(len / 1.1));
    for (let i = 0; i < numLegs; i++) {
      const lx = -len / 2 + 0.18 + (i / Math.max(1, numLegs - 1)) * (len - 0.36);
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, beltY, 0.08), darkIronMat);
        leg.position.set(lx, beltY / 2, side * (beltW / 2 - 0.04));
        section.add(leg);
      }
    }

    // Steel transition rollers
    const rollerGeo = new THREE.CylinderGeometry(0.034, 0.034, beltW - 0.04, 12);
    rollerGeo.rotateX(Math.PI / 2);
    const rollerCount = Math.max(3, Math.floor(len / 0.34));
    for (let i = 0; i < rollerCount; i++) {
      const rx = -len / 2 + 0.08 + (i / Math.max(1, rollerCount - 1)) * (len - 0.16);
      const r = new THREE.Mesh(rollerGeo, rollerMat);
      r.position.set(rx, beltY + 0.022, 0);
      section.add(r);
      rollers.push(r);
    }
  }

  buildConveyorSection(-3.75, -ANVIL_WIDTH / 2 - 0.02);
  buildConveyorSection(ANVIL_WIDTH / 2 + 0.02, 2.38);

  // Incoming scrap feeder tunnel shroud on the left (fresh scrap rolls out from here)
  const tunnelGroup = new THREE.Group();
  tunnelGroup.position.set(-2.95, ANVIL_TOP_Y, ANVIL_Z);
  scene.add(tunnelGroup);

  const tunnelTop = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 1.16), darkIronMat);
  tunnelTop.position.set(0, 0.96, 0);
  tunnelGroup.add(tunnelTop);
  for (const side of [-1, 1]) {
    const tWall = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.96, 0.08), rustedSteelMat);
    tWall.position.set(0, 0.48, side * 0.54);
    tunnelGroup.add(tWall);
  }
  const tunnelHazard = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 1.16), hazardMat);
  tunnelHazard.position.set(0.69, 0.96, 0);
  tunnelGroup.add(tunnelHazard);

  // Heavy rubber strip curtain at tunnel mouth
  const curtainMat = new THREE.MeshStandardMaterial({
    color: 0x1a1816,
    roughness: 0.9,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 6; i++) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.78, 0.145), curtainMat);
    strip.position.set(0.68, 0.51, -0.4 + i * 0.16);
    tunnelGroup.add(strip);
  }

  // Right-side open steel scrap recycling hopper bin (flattened pancakes drop in here!)
  const hopperGroup = new THREE.Group();
  hopperGroup.position.set(2.92, 0, ANVIL_Z);
  scene.add(hopperGroup);

  const hopperMat = new THREE.MeshStandardMaterial({
    ...metalPlatePbr,
    color: 0x4b534c,
    roughness: 0.88,
    metalness: 0.72,
  });
  const hopperW = 1.15;
  const hopperH = 0.78;
  const hopperD = 1.24;
  const hBack = new THREE.Mesh(new THREE.BoxGeometry(hopperW, hopperH, 0.06), hopperMat);
  hBack.position.set(0, hopperH / 2, -hopperD / 2);
  hopperGroup.add(hBack);
  const hFront = new THREE.Mesh(new THREE.BoxGeometry(hopperW, hopperH, 0.06), hopperMat);
  hFront.position.set(0, hopperH / 2, hopperD / 2);
  hopperGroup.add(hFront);
  const hRight = new THREE.Mesh(new THREE.BoxGeometry(0.06, hopperH, hopperD), hopperMat);
  hRight.position.set(hopperW / 2, hopperH / 2, 0);
  hopperGroup.add(hRight);
  const hLeft = new THREE.Mesh(new THREE.BoxGeometry(0.06, hopperH * 0.78, hopperD), hopperMat);
  hLeft.position.set(-hopperW / 2, hopperH * 0.39, 0);
  hopperGroup.add(hLeft);
  const hRim = new THREE.Mesh(new THREE.BoxGeometry(hopperW + 0.06, 0.07, 0.08), hazardMat);
  hRim.position.set(0, hopperH, hopperD / 2);
  hopperGroup.add(hRim);

  // Industrial warning beacon on left gantry post
  const beaconPost = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.5, 0.07), darkIronMat);
  beaconPost.position.set(-ANVIL_WIDTH / 2 - 0.14, ANVIL_TOP_Y + 0.75, ANVIL_Z - ANVIL_DEPTH / 2 - 0.06);
  scene.add(beaconPost);

  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xff8c1a,
    emissive: 0xff6a00,
    emissiveIntensity: 0.25,
    roughness: 0.25,
    metalness: 0.1,
  });
  const beaconDome = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.11, 14), beaconMat);
  beaconDome.position.set(-ANVIL_WIDTH / 2 - 0.14, ANVIL_TOP_Y + 1.55, ANVIL_Z - ANVIL_DEPTH / 2 - 0.06);
  scene.add(beaconDome);

  const beaconLight = isMobile ? null : new THREE.PointLight(0xff7700, 0, 3.2, 2);
  if (beaconLight) {
    beaconLight.position.copy(beaconDome.position).add(new THREE.Vector3(0, 0.05, 0.08));
    scene.add(beaconLight);
  }

  // Load real Poly Haven background scrapyard props asynchronously (lighter subset on mobile!)
  const gltfLoader = new GLTFLoader();
  const bgTasks = [
    gltfLoader.loadAsync(ENVIRONMENT_MODELS.lamp).then((g) => {
      const lamp = g.scene;
      lamp.position.set(0.0, 3.68, ANVIL_Z + 0.05);
      lamp.scale.setScalar(1.05);
      lamp.traverse((c) => {
        if (c.isMesh) {
          c.castShadow = false;
          c.receiveShadow = false;
        }
      });
      scene.add(lamp);
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.07, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xffebd0 })
      );
      bulb.position.set(0.0, 2.54, ANVIL_Z + 0.05);
      scene.add(bulb);
    }),
    gltfLoader.loadAsync(ENVIRONMENT_MODELS.barrel).then((g) => {
      const spots = isMobile
        ? [[0.42, 0, -3.05, 0.4], [-0.26, 0, -3.15, 1.9]]
        : [[0.45, 0, -3.05, 0.4], [-0.22, 0, -3.15, 1.9], [3.45, 0, -2.35, 2.5]];
      for (const [x, y, z, ry] of spots) {
        const b = g.scene.clone(true);
        b.position.set(x, y, z);
        b.rotation.y = ry;
        b.scale.setScalar(1.02);
        scene.add(b);
      }
    }),
  ];
  if (!isMobile) {
    bgTasks.push(
      gltfLoader.loadAsync(ENVIRONMENT_MODELS.rack).then((g) => {
        const rack1 = g.scene;
        rack1.position.set(-1.9, 0, -3.15);
        rack1.scale.setScalar(1.08);
        scene.add(rack1);

        const rack2 = g.scene.clone(true);
        rack2.position.set(2.1, 0, -3.15);
        rack2.rotation.y = -0.14;
        rack2.scale.setScalar(1.08);
        scene.add(rack2);
      }),
      gltfLoader.loadAsync(ENVIRONMENT_MODELS.tyre).then((g) => {
        const positions = [
          [-2.7, 0.12, -2.55, Math.PI / 2, 0.2],
          [-2.68, 0.30, -2.52, Math.PI / 2, 0.8],
          [-2.74, 0.48, -2.58, Math.PI / 2, 1.4],
          [1.15, 0.31, -2.95, 0.25, -0.5],
          [-1.35, 0.09, -0.35, Math.PI / 2, 0.4],
        ];
        for (const [x, y, z, rx, ry] of positions) {
          const t = g.scene.clone(true);
          t.position.set(x, y, z);
          t.rotation.set(rx, ry, 0);
          t.scale.setScalar(1.15);
          scene.add(t);
        }
      })
    );
  }
  await Promise.allSettled(bgTasks);
  onProgress?.(1.0);

  // Grounded soft contact shadow quad on the anvil (zero-cost shadow grounding for mobile!)
  let contactShadow = null;
  if (isMobile) {
    const sc = document.createElement('canvas');
    sc.width = sc.height = 128;
    const sctx = sc.getContext('2d');
    const sg = sctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    sg.addColorStop(0, 'rgba(0,0,0,0.62)');
    sg.addColorStop(0.6, 'rgba(0,0,0,0.28)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 128, 128);
    const sTex = new THREE.CanvasTexture(sc);
    contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.82, 0.82),
      new THREE.MeshBasicMaterial({ map: sTex, transparent: true, depthWrite: false, opacity: 0.9 })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0, ANVIL_TOP_Y + 0.004, 0);
    contactShadow.visible = false;
    anvilGroup.add(contactShadow);
  }

  // Dynamic anvil & conveyor animation state
  let anvilDropVel = 0;
  let anvilDropOffset = 0;
  let beaconPhase = 0;

  return {
    anvilGroup,
    anvilTop,
    updateContactShadow(scrap) {
      if (!contactShadow) return;
      if (!scrap || Math.abs(scrap.root.position.x) > 0.72) {
        contactShadow.visible = false;
        return;
      }
      contactShadow.visible = true;
      contactShadow.position.x = scrap.root.position.x;
      const spread = 1.0 + scrap.crushProgress * 0.34;
      const sx = Math.max(0.45, scrap.halfX * 2.4 * spread);
      const sz = Math.max(0.45, scrap.halfZ * 2.4 * spread);
      contactShadow.scale.set(sx, sz, 1);
    },
    triggerAnvilRecoil(power) {
      // Heavy iron workbench shudders downward slightly under hammer impact!
      anvilDropVel = Math.max(-0.55, anvilDropVel - 0.22 * Math.min(2.2, power));
    },
    update(dt, conveyorSpeed, beaconActive) {
      // Animate belt texture & steel rollers
      if (Math.abs(conveyorSpeed) > 0.001) {
        beltPbr.map.offset.x -= conveyorSpeed * dt * 1.15;
        beltPbr.normalMap.offset.x = beltPbr.map.offset.x;
        beltPbr.aoMap.offset.x = beltPbr.map.offset.x;
        for (const r of rollers) {
          r.rotation.z -= conveyorSpeed * dt * 7.5;
        }
      }

      // Beacon pulse
      if (beaconActive) {
        beaconPhase += dt * 10;
        const pulse = 0.5 + 0.5 * Math.sin(beaconPhase);
        beaconMat.emissiveIntensity = 0.35 + pulse * 2.4;
        if (beaconLight) beaconLight.intensity = 1.5 + pulse * 5.5;
      } else {
        beaconMat.emissiveIntensity = THREE.MathUtils.lerp(beaconMat.emissiveIntensity, 0.18, Math.min(1, dt * 6));
        if (beaconLight) beaconLight.intensity = THREE.MathUtils.lerp(beaconLight.intensity, 0.2, Math.min(1, dt * 6));
      }

      // Unconditionally stable substepped spring-damped anvil impact shudder
      const steps = Math.max(1, Math.ceil(dt / 0.008));
      const subDt = dt / steps;
      const stiffness = 540;
      const damping = 32;
      for (let i = 0; i < steps; i++) {
        anvilDropVel += (-stiffness * anvilDropOffset - damping * anvilDropVel) * subDt;
        anvilDropOffset += anvilDropVel * subDt;
      }
      anvilDropOffset = THREE.MathUtils.clamp(anvilDropOffset, -0.028, 0.012);
      if (Math.abs(anvilDropOffset) < 0.0001 && Math.abs(anvilDropVel) < 0.001) {
        anvilDropOffset = 0;
        anvilDropVel = 0;
      }
      anvilGroup.position.y = anvilDropOffset;
    },
  };
}
