import * as THREE from 'three';
import { SCRAP_CATALOG } from './scrapCatalog.js';
import { ANVIL_TOP_Y, ANVIL_Z, buildScrapyardScene } from './scrapyardScene.js';
import { ScrapFactory } from './deformableScrap.js';
import { HammerRig } from './hammerRig.js';
import { ImpactVfx } from './impactVfx.js';
import { ScrapyardAudio } from './audioEngine.js';
import { STRINGS, applyStaticI18n, getScrapName } from './i18n.js';
import { updateSpecialScrapVisuals } from './specialModels.js';

applyStaticI18n();

// === DOM REFS ===
const canvas = document.getElementById('game-canvas');
const loadingScreen = document.getElementById('loading-screen');
const loadingStatus = document.getElementById('loading-status');
const loadingBar = document.getElementById('loading-bar');
const btnStart = document.getElementById('btn-start');
const btnSound = document.getElementById('btn-sound');
const btnNext = document.getElementById('btn-next');
const iconSoundOn = document.getElementById('icon-sound-on');
const iconSoundOff = document.getElementById('icon-sound-off');
const scrapLabel = document.getElementById('scrap-label');
const donePopup = document.getElementById('done-popup');
const doneTitle = document.getElementById('done-title');
const doneSub = document.getElementById('done-sub');
const hintBar = document.getElementById('hint-bar');
const impactFlash = document.getElementById('impact-flash');
const blastFlash = document.getElementById('blast-flash');
const impactVignette = document.getElementById('impact-vignette');
const deathOverlay = document.getElementById('death-overlay');
const btnRestart = document.getElementById('btn-restart');
const reticleEl = document.getElementById('reticle');
const chargeArc = document.getElementById('charge-arc');

const CHARGE_CIRCUMFERENCE = 2 * Math.PI * 22;

// === RENDERER, SCENE, CAMERA ===
const URL_PARAMS = new URLSearchParams(window.location.search);
const IS_PROMO = URL_PARAMS.get('promo') === '1';
const IS_MOBILE =
  !IS_PROMO && (
    window.matchMedia?.('(pointer: coarse)')?.matches ||
    /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
  );

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: IS_PROMO,
});
renderer.setPixelRatio(IS_PROMO ? (window.devicePixelRatio || 1) : (IS_MOBILE ? Math.min(window.devicePixelRatio || 1, 1.25) : Math.min(window.devicePixelRatio || 1, 2)));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = !IS_MOBILE;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(56, window.innerWidth / Math.max(1, window.innerHeight), 0.05, 40);
const CAMERA_BASE_POS = new THREE.Vector3(0, 1.66, 0.14);
const BASE_PITCH = -0.375;
camera.position.copy(CAMERA_BASE_POS);
camera.rotation.order = 'YXZ';
scene.add(camera);

let baseFov = 56;
function updateCameraViewport() {
  const w = window.innerWidth;
  const h = Math.max(1, window.innerHeight);
  const aspect = w / h;
  camera.aspect = aspect;
  // Widen FOV cleanly on vertical phone screens so anvil + hammer + full scrap sit comfortably in view
  baseFov = aspect < 0.9 ? THREE.MathUtils.clamp(55 + (0.92 - aspect) * 30, 55, 70) : 54;
  camera.fov = baseFov;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  hammer?.updateViewportLayout(aspect);
}

// === CORE SUBSYSTEMS ===
const audio = new ScrapyardAudio();
const vfx = new ImpactVfx(scene);
const hammer = new HammerRig(camera);
const scrapFactory = new ScrapFactory(renderer);
let scrapyard = null;

// === CAMERA LOOK & IMPACT SHAKE STATE ===
let userYaw = 0;
let userPitch = 0;
let targetYaw = 0;
let targetPitch = 0;
let mouseHoverYaw = 0;
let mouseHoverPitch = 0;

let shakeTrauma = 0;
let shakeKickPitch = 0;
let shakeKickRoll = 0;
let shakeKickPosZ = 0;
let shakeFovPunch = 0;
let flashOpacity = 0;
let blastFlashOpacity = 0;
let playerDead = false;
let deathTime = 0;
let deathOverlayTimer = null;
let vignetteTimeout = null;
let reticleKickTimeout = null;

function triggerCameraImpact(power, aimSide, isFinal, screenXNorm = 0.5, screenYNorm = 0.54) {
  const p = Math.min(2.3, power);
  const mult = isFinal ? 1.45 : 1.0;

  shakeTrauma = Math.min(1.0, shakeTrauma + (0.48 + (p - 1.0) * 0.34) * mult);
  shakeKickPitch -= (0.044 + (p - 1.0) * 0.024) * mult;
  const sideSign = Math.abs(aimSide) > 0.12 ? Math.sign(aimSide) : (Math.random() > 0.5 ? 1 : -1);
  shakeKickRoll += sideSign * (0.028 + (p - 1.0) * 0.018) * mult;
  shakeKickPosZ += 0.032 * p * mult;
  shakeFovPunch += (2.4 + (p - 1.0) * 2.1) * mult;

  // Screen-space impact flash centered on the exact 3D hit location
  impactFlash.style.setProperty('--hit-x', `${(screenXNorm * 100).toFixed(1)}%`);
  impactFlash.style.setProperty('--hit-y', `${(screenYNorm * 100).toFixed(1)}%`);
  flashOpacity = Math.min(1.0, (0.58 + (p - 1.0) * 0.32) * (isFinal ? 1.25 : 1.0));
  impactFlash.style.opacity = String(flashOpacity);

  impactVignette.classList.add('punch');
  clearTimeout(vignetteTimeout);
  vignetteTimeout = setTimeout(() => impactVignette.classList.remove('punch'), isFinal ? 140 : 85);

  reticleEl.classList.add('impact-kick');
  clearTimeout(reticleKickTimeout);
  reticleKickTimeout = setTimeout(() => reticleEl.classList.remove('impact-kick'), 100);

  // Tactile mobile haptic pulse synced to metal impact
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      if (isFinal) navigator.vibrate([75, 22, 48]);
      else if (p >= 1.35) navigator.vibrate([52, 16, 26]);
      else navigator.vibrate(28);
    } catch {
      // Ignore unsupported browsers
    }
  }
}

// === INFINITE SCRAP CONVEYOR CYCLE ===
let scrapBag = [];
let lastScrapId = null;
let firstSpawn = true;
let promoTimeMs = 0;
const promoEvents = [];
let promoForcedQueue = null;

function emitPromoEvent(type, data = {}) {
  if (!IS_PROMO) return;
  promoEvents.push({ t: Number((promoTimeMs / 1000).toFixed(4)), type, ...data });
}

function ensureScrapBag() {
  if (scrapBag.length > 0) return;
  scrapBag = [...SCRAP_CATALOG];
  for (let i = scrapBag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [scrapBag[i], scrapBag[j]] = [scrapBag[j], scrapBag[i]];
  }
  if (scrapBag[scrapBag.length - 1].id === lastScrapId && scrapBag.length > 1) {
    [scrapBag[0], scrapBag[scrapBag.length - 1]] = [scrapBag[scrapBag.length - 1], scrapBag[0]];
  }
}

function seedOpeningQueue() {
  // Ensure the player encounters a great mix (including car, rocket, truck, missile) early!
  const featuredIds = ['scrap_sedan', 'scrap_rocket', 'scrap_missile', 'CesiumMilkTruck'];
  const featured = featuredIds
    .map((id) => SCRAP_CATALOG.find((s) => s.id === id))
    .filter(Boolean);
  const rest = SCRAP_CATALOG.filter((s) => s.id !== SCRAP_CATALOG[0].id && !featuredIds.includes(s.id));
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  // Stack order (pop() takes from the end): mix featured items into slots 2..8
  const topSlice = [rest.pop(), featured[0], rest.pop(), featured[1], rest.pop(), featured[2], featured[3]].filter(Boolean);
  scrapBag = [...rest, ...topSlice.reverse()];
}

function pickNextScrapSpec() {
  if (IS_PROMO && promoForcedQueue && promoForcedQueue.length > 0) {
    const id = promoForcedQueue.shift();
    const found = SCRAP_CATALOG.find((s) => s.id === id) || SCRAP_CATALOG[0];
    lastScrapId = found.id;
    return found;
  }
  if (firstSpawn) {
    firstSpawn = false;
    lastScrapId = SCRAP_CATALOG[0].id;
    seedOpeningQueue();
    return SCRAP_CATALOG[0]; // Always start with the iconic red rusted oil drum!
  }
  ensureScrapBag();
  const spec = scrapBag.pop();
  lastScrapId = spec.id;
  ensureScrapBag();
  return spec;
}

let currentScrap = null;
let ejectingScrap = null;
let cycleState = 'idle'; // delivering | active | admire | ejecting
let cycleTimer = 0;
let labelTimer = null;
let ejectVelY = 0;
let ejectTipped = false;
let hopperClattered = false;
let totalHits = 0;

const DONE_STAMPS = STRINGS.doneStamps;
let doneHideTimer = null;
let doneClearTimer = null;

function showDonePopup(spec) {
  const stamp = DONE_STAMPS[Math.floor(Math.random() * DONE_STAMPS.length)];
  doneTitle.textContent = stamp;
  doneSub.textContent = getScrapName(spec);

  clearTimeout(doneHideTimer);
  clearTimeout(doneClearTimer);
  donePopup.classList.remove('show', 'exit');
  void donePopup.offsetWidth;
  donePopup.classList.add('show');

  doneHideTimer = setTimeout(() => {
    donePopup.classList.remove('show');
    donePopup.classList.add('exit');
    doneClearTimer = setTimeout(() => donePopup.classList.remove('exit'), 340);
  }, 1050);
}

function showScrapLabel(text, isDanger = false) {
  scrapLabel.textContent = isDanger ? `⚠ ${text}` : text;
  scrapLabel.classList.toggle('danger', isDanger);
  scrapLabel.classList.add('visible');
  clearTimeout(labelTimer);
  labelTimer = setTimeout(() => scrapLabel.classList.remove('visible'), isDanger ? 4200 : 2400);
}

let firstSpawnPending = true;
let spawningPromise = null;
async function spawnNextScrap() {
  if (spawningPromise) return spawningPromise;
  const spec = pickNextScrapSpec();
  const isFirst = firstSpawnPending;
  firstSpawnPending = false;

  spawningPromise = scrapFactory.createScrap(spec).then((scrap) => {
    currentScrap = scrap;
    // Start the very first barrel closer so it rolls onto the anvil briskly!
    scrap.root.position.set(isFirst ? -1.45 : -2.25, ANVIL_TOP_Y + 0.02, ANVIL_Z);
    scene.add(scrap.root);

    cycleState = 'delivering';
    cycleTimer = 0;
    audio.setConveyorActive(true);
    showScrapLabel(getScrapName(spec), Boolean(spec.explosive));
    spawningPromise = null;
  }).catch((err) => {
    console.error('Failed to spawn scrap:', err);
    spawningPromise = null;
  });

  return spawningPromise;
}

function beginEjectCurrentScrap() {
  if (!currentScrap || ejectingScrap) return;
  ejectingScrap = currentScrap;
  currentScrap = null;
  ejectVelY = 0;
  ejectTipped = false;
  hopperClattered = false;
  cycleState = 'ejecting';
  cycleTimer = 0;
  audio.setConveyorActive(true);
}

function updateCycle(dt) {
  let conveyorSpeed = 0;
  let beaconActive = false;

  // Handle outgoing flattened pancake gliding automatically off to the right recycling hopper
  if (ejectingScrap) {
    conveyorSpeed = 2.6;
    beaconActive = true;
    cycleTimer += dt;

    const pos = ejectingScrap.root.position;
    if (pos.x < 2.28) {
      // Smooth conveyor ramp-up right off the deck
      const speed = THREE.MathUtils.lerp(1.4, 3.2, Math.min(1, cycleTimer * 4));
      pos.x += dt * speed;
      pos.y = ANVIL_TOP_Y + Math.sin(pos.x * 24) * 0.004;
    } else {
      if (!ejectTipped) {
        ejectTipped = true;
      }
      pos.x += dt * 1.15;
      ejectVelY -= 12.5 * dt;
      pos.y += ejectVelY * dt;
      ejectingScrap.root.rotation.z -= dt * 4.4;

      if (!hopperClattered && pos.y < ANVIL_TOP_Y - 0.32) {
        hopperClattered = true;
        audio.playHopperClatter();
      }
    }

    // Start rolling in the next scrap as soon as the flattened piece clears the anvil center
    if (!currentScrap && !spawningPromise && pos.x > 0.72) {
      spawnNextScrap();
    }

    // Release flattened scrap back to pool once dropped inside the hopper
    if (pos.y < 0.18 || pos.x > 3.6) {
      scene.remove(ejectingScrap.root);
      ejectingScrap.release();
      ejectingScrap = null;
    }
  }

  // Handle incoming scrap gliding onto the smashing anvil
  if (currentScrap) {
    if (cycleState === 'delivering') {
      conveyorSpeed = Math.max(conveyorSpeed, 2.5);
      beaconActive = true;
      const pos = currentScrap.root.position;
      const dist = 0 - pos.x;
      const step = Math.min(dist, dt * 3.4);
      pos.x += step;
      // Subtle bounce as it rolls across conveyor rollers
      pos.y = ANVIL_TOP_Y + 0.015 * Math.min(1, Math.abs(pos.x) * 1.4) + Math.abs(Math.sin(pos.x * 14)) * 0.006;

      if (pos.x >= -0.005) {
        pos.x = 0;
        pos.y = ANVIL_TOP_Y;
        cycleState = 'active';
        cycleTimer = 0;
        // Crisp metallic settle thud onto the heavy steel anvil
        currentScrap.joltVelY = 0.22;
        currentScrap.joltScaleVelY = -1.6;
        audio.playScrapLand(currentScrap.spec.soundProfile);
        emitPromoEvent('land', { id: currentScrap.spec.id, profile: currentScrap.spec.soundProfile });
        if (!ejectingScrap) audio.setConveyorActive(false);
      }
    } else if (cycleState === 'admire') {
      cycleTimer += dt;
      if (cycleTimer >= 0.52 && !hammer.isInHitstop()) {
        beginEjectCurrentScrap();
      }
    } else if (!ejectingScrap) {
      audio.setConveyorActive(false);
    }
  }

  scrapyard.update(dt, conveyorSpeed, beaconActive);
}

// === AIMING & STRIKE EXECUTION ===
const raycaster = new THREE.Raycaster();
const ndcPointer = new THREE.Vector2();
const projectedHit = new THREE.Vector3();

function setNdcFromClient(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  ndcPointer.set(
    ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
    -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
  );
}

function isScrapHittable() {
  if (!currentScrap) return false;
  if (cycleState === 'active' || cycleState === 'admire') return true;
  // Also allow smashing incoming scrap as soon as it rolls within hammer reach (at 50% power!)
  if (cycleState === 'delivering' && currentScrap.root.position.x > -1.35) return true;
  return false;
}

function resolveStrikeTarget(clientX, clientY) {
  setNdcFromClient(clientX, clientY);
  raycaster.setFromCamera(ndcPointer, camera);

  // 1. Direct precision raycast on the active or incoming scrap metal mesh
  if (isScrapHittable()) {
    const hits = raycaster.intersectObjects(currentScrap.raycastMeshes, false);
    if (hits.length > 0) {
      return {
        hitScrap: true,
        point: hits[0].point.clone(),
        aimSide: THREE.MathUtils.clamp(hits[0].point.x / 0.42, -1, 1),
      };
    }

    // 2. Smart mobile-forgiving assist: if tapped anywhere near the center/anvil area,
    // snap cleanly onto the tallest remaining uncrushed region of the scrap!
    const anvilHits = raycaster.intersectObject(scrapyard.anvilTop, false);
    const centerDistNdc = Math.hypot(ndcPointer.x, ndcPointer.y + 0.08);
    if (centerDistNdc < 0.72 || (anvilHits.length > 0 && anvilHits[0].point.distanceTo(currentScrap.root.position) < 0.65)) {
      const smartPoint = currentScrap.getTallestSpotWorld();
      return {
        hitScrap: true,
        point: smartPoint,
        aimSide: THREE.MathUtils.clamp(smartPoint.x / 0.42, -1, 1),
      };
    }

    // 3. Direct strike on bare steel anvil surface!
    if (anvilHits.length > 0) {
      return {
        hitScrap: false,
        point: anvilHits[0].point.clone(),
        aimSide: THREE.MathUtils.clamp(anvilHits[0].point.x / 0.55, -1, 1),
      };
    }
  } else if (scrapyard) {
    const anvilHits = raycaster.intersectObject(scrapyard.anvilTop, false);
    if (anvilHits.length > 0) {
      return {
        hitScrap: false,
        point: anvilHits[0].point.clone(),
        aimSide: THREE.MathUtils.clamp(anvilHits[0].point.x / 0.55, -1, 1),
      };
    }
  }

  // Fallback strike straight at anvil center
  return {
    hitScrap: isScrapHittable(),
    point: isScrapHittable() ? currentScrap.getTallestSpotWorld() : new THREE.Vector3(0, ANVIL_TOP_Y, ANVIL_Z),
    aimSide: THREE.MathUtils.clamp(ndcPointer.x, -1, 1),
  };
}

function detonateMissile(worldPoint) {
  if (playerDead) return;
  playerDead = true;
  deathTime = 0;

  // Vaporize missile right off the steel anvil
  if (currentScrap) {
    scene.remove(currentScrap.root);
    currentScrap.release();
    currentScrap = null;
  }
  cycleState = 'idle';
  audio.setConveyorActive(false);
  audio.updateChargeTension(0);
  updateChargeUI(0);
  scrapLabel.classList.remove('visible', 'danger');

  // Hide sledgehammer (blasted out of your hands!)
  hammer.root.visible = false;

  // Massive fireball VFX, seismic blast sound, blinding flash & phone shake!
  vfx.spawnExplosion(worldPoint);
  audio.playMissileExplosion();
  emitPromoEvent('explosion', {});
  scrapyard.triggerAnvilRecoil(3.2);
  shakeTrauma = 1.0;
  shakeFovPunch = 14;
  blastFlashOpacity = 1.0;
  blastFlash.style.opacity = '1';

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([180, 40, 260, 50, 380]);
    } catch {
      // ignore
    }
  }

  clearTimeout(deathOverlayTimer);
  deathOverlayTimer = setTimeout(() => {
    deathOverlay.classList.add('visible');
  }, 540);
}

function restartAfterDeath() {
  if (!playerDead) return;
  clearTimeout(deathOverlayTimer);
  playerDead = false;
  deathTime = 0;
  deathOverlay.classList.remove('visible');
  audio.stopTinnitus();
  audio.unlock();

  // Clear any lingering scraps & reset camera cleanly upright
  if (currentScrap) {
    scene.remove(currentScrap.root);
    currentScrap.release();
    currentScrap = null;
  }
  if (ejectingScrap) {
    scene.remove(ejectingScrap.root);
    ejectingScrap.release();
    ejectingScrap = null;
  }

  targetYaw = 0;
  targetPitch = 0;
  userYaw = 0;
  userPitch = 0;
  shakeTrauma = 0;
  shakeKickPitch = 0;
  shakeKickRoll = 0;
  shakeKickPosZ = 0;
  shakeFovPunch = 0;
  blastFlashOpacity = 0;
  blastFlash.style.opacity = '0';

  // Restore hammer cleanly to ready stance and start fresh with a safe scrap item
  hammer.state = 'idle';
  hammer.chargeLevel = 0;
  hammer.root.visible = true;
  firstSpawn = true;
  firstSpawnPending = true;
  spawnNextScrap();
}

function executeSwingAt(clientX, clientY, power) {
  if (!gameReady || playerDead) return;
  const target = resolveStrikeTarget(clientX, clientY);
  const aimDepth = THREE.MathUtils.clamp((target.point.y - ANVIL_TOP_Y) / 0.65, 0, 1);

  // Gently drift gaze back toward the workbench if player had panned off to the side
  targetYaw *= 0.68;
  targetPitch *= 0.72;

  hammer.triggerSwing({
    power,
    aimSide: target.aimSide,
    aimDepth,
    onWhoosh: (p) => {
      audio.playSwingWhoosh(p);
      emitPromoEvent('whoosh', { power: Number(p.toFixed(2)) });
    },
    onImpact: (p) => {
      // Project 3D hit point to normalized screen coords for impact flash alignment
      projectedHit.copy(target.point).project(camera);
      const sx = THREE.MathUtils.clamp((projectedHit.x + 1) * 0.5, 0.15, 0.85);
      const sy = THREE.MathUtils.clamp((1 - projectedHit.y) * 0.5, 0.2, 0.85);

      if (target.hitScrap && isScrapHittable()) {
        // LIVE MISSILE! Smashing it blows you sky high and forces a restart!
        if (currentScrap.spec.explosive) {
          detonateMissile(target.point);
          return { isFinal: true };
        }

        // Items still gliding in before settling take half crush effectiveness per blow
        const isMovingIn = cycleState === 'delivering';
        const effectivePower = isMovingIn ? p * 0.5 : p;
        // Re-sample hit point if moving so sparks/dents track the sliding scrap cleanly
        const hitPoint = isMovingIn ? currentScrap.getTallestSpotWorld() : target.point;
        const res = currentScrap.applyStrike(hitPoint, p, { isDelivering: isMovingIn });
        const isFinal = res.isFinal;

        vfx.spawnImpact(hitPoint, effectivePower, currentScrap.spec.flakeColors, isFinal);
        audio.playImpact({
          power: effectivePower,
          soundProfile: currentScrap.spec.soundProfile,
          crushRatio: res.crushProgress,
          isFinal,
          hasGlass: currentScrap.spec.hasGlass,
          hitAnvilOnly: false,
        });
        emitPromoEvent('impact', {
          power: Number(effectivePower.toFixed(2)),
          profile: currentScrap.spec.soundProfile,
          crush: Number(res.crushProgress.toFixed(2)),
          isFinal,
          hasGlass: Boolean(currentScrap.spec.hasGlass),
          id: currentScrap.spec.id,
        });
        scrapyard.triggerAnvilRecoil(effectivePower * (isFinal ? 1.35 : 1.0));
        triggerCameraImpact(effectivePower, target.aimSide, isFinal, sx, sy);

        totalHits++;
        if (totalHits === 2) {
          hintBar.classList.add('fade-out');
        }

        if (isFinal && (cycleState === 'active' || cycleState === 'delivering')) {
          cycleState = 'admire';
          cycleTimer = 0;
          if (!ejectingScrap) audio.setConveyorActive(false);
          showDonePopup(currentScrap.spec);
          audio.playFinishBell();
          emitPromoEvent('stamp', { id: currentScrap.spec.id });
        }
        return { isFinal };
      }

      // Struck the bare forged steel anvil!
      vfx.spawnImpact(target.point, p * 0.9, [0xb0b6bc, 0x777c82], false);
      audio.playImpact({ power: p, hitAnvilOnly: true });
      scrapyard.triggerAnvilRecoil(p * 1.15);
      triggerCameraImpact(p * 0.92, target.aimSide, false, sx, sy);
      return { isFinal: false };
    },
  });
}

// === UNIFIED MOBILE TOUCH & DESKTOP POINTER INPUT ===
let gameReady = false;
let activePointerId = null;
let pointerDownX = 0;
let pointerDownY = 0;
let lastPointerX = 0;
let lastPointerY = 0;
let isDraggingLook = false;
let chargeDelayTimer = null;
let isChargingInput = false;
let lastAimX = window.innerWidth * 0.5;
let lastAimY = window.innerHeight * 0.52;

function setReticlePos(x, y) {
  reticleEl.style.left = `${x}px`;
  reticleEl.style.top = `${y}px`;
}
setReticlePos(lastAimX, lastAimY);

function updateChargeUI(level) {
  const offset = CHARGE_CIRCUMFERENCE * (1 - THREE.MathUtils.clamp(level, 0, 1));
  chargeArc.style.strokeDashoffset = offset.toFixed(2);
  if (level > 0.04) {
    reticleEl.classList.add('charging');
  } else {
    reticleEl.classList.remove('charging');
  }
}

canvas.addEventListener('pointerdown', (e) => {
  if (!gameReady || playerDead) return;
  if (e.button === 2) return; // Ignore right-click menu
  e.preventDefault();
  audio.unlock();

  if (activePointerId !== null) return;
  activePointerId = e.pointerId;
  canvas.setPointerCapture?.(e.pointerId);

  pointerDownX = e.clientX;
  pointerDownY = e.clientY;
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;
  lastAimX = e.clientX;
  lastAimY = e.clientY;
  isDraggingLook = false;
  isChargingInput = false;

  if (e.pointerType !== 'mouse') {
    setReticlePos(e.clientX, e.clientY);
  }

  // Begin overhead power-slam charge if held still > 140ms
  clearTimeout(chargeDelayTimer);
  chargeDelayTimer = setTimeout(() => {
    if (activePointerId === e.pointerId && !isDraggingLook && hammer.canStartAction()) {
      isChargingInput = hammer.startCharge();
    }
  }, 140);
});

canvas.addEventListener('pointermove', (e) => {
  if (!gameReady) return;

  // Desktop cursor hover look & reticle tracking
  if (e.pointerType === 'mouse' && activePointerId === null) {
    lastAimX = e.clientX;
    lastAimY = e.clientY;
    setReticlePos(e.clientX, e.clientY);

    const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
    mouseHoverYaw = -nx * 0.14;
    mouseHoverPitch = -ny * 0.10;
    return;
  }

  if (e.pointerId !== activePointerId) return;
  e.preventDefault();

  const dx = e.clientX - lastPointerX;
  const dy = e.clientY - lastPointerY;
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;

  const totalDrag = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);

  // Dragging > 16px pans first-person view smoothly (unless already deep in a heavy charge)
  if (!isDraggingLook && totalDrag > 16 && (!isChargingInput || hammer.chargeLevel < 0.2)) {
    isDraggingLook = true;
    clearTimeout(chargeDelayTimer);
    if (isChargingInput) {
      hammer.cancelCharge();
      audio.updateChargeTension(0);
      isChargingInput = false;
    }
  }

  if (isDraggingLook) {
    const sens = e.pointerType === 'touch' ? 0.0036 : 0.0028;
    targetYaw = THREE.MathUtils.clamp(targetYaw - dx * sens, -0.62, 0.62);
    targetPitch = THREE.MathUtils.clamp(targetPitch - dy * sens, -0.30, 0.34);
    hammer.addLookSway(dx * 0.015, dy * 0.015);
  } else {
    lastAimX = e.clientX;
    lastAimY = e.clientY;
    setReticlePos(e.clientX, e.clientY);
  }
});

function handlePointerEnd(e) {
  if (e.pointerId !== activePointerId) return;
  clearTimeout(chargeDelayTimer);
  activePointerId = null;

  if (!isDraggingLook && gameReady) {
    const charge = isChargingInput ? hammer.chargeLevel : 0;
    const power = charge > 0.06
      ? 1.18 + charge * 1.07
      : 1.02 + Math.random() * 0.12;
    executeSwingAt(e.clientX, e.clientY, power);
  }

  isDraggingLook = false;
  isChargingInput = false;
  audio.updateChargeTension(0);
  updateChargeUI(0);
}

canvas.addEventListener('pointerup', handlePointerEnd);
canvas.addEventListener('pointercancel', (e) => {
  if (e.pointerId !== activePointerId) return;
  clearTimeout(chargeDelayTimer);
  activePointerId = null;
  isDraggingLook = false;
  if (isChargingInput) {
    hammer.cancelCharge();
    isChargingInput = false;
  }
  audio.updateChargeTension(0);
  updateChargeUI(0);
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Keyboard shortcuts (Space to charge/smash, N for next scrap, M to mute)
let spaceDown = false;
window.addEventListener('keydown', (e) => {
  if (!gameReady || e.repeat) return;
  if (playerDead) {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      restartAfterDeath();
    }
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    audio.unlock();
    spaceDown = true;
    hammer.startCharge();
  } else if (e.code === 'KeyN') {
    audio.unlock();
    if (currentScrap && (cycleState === 'active' || cycleState === 'delivering')) beginEjectCurrentScrap();
  } else if (e.code === 'KeyM') {
    toggleMuteUI();
  }
});

window.addEventListener('keyup', (e) => {
  if (!gameReady) return;
  if (e.code === 'Space' && spaceDown) {
    e.preventDefault();
    spaceDown = false;
    const power = 1.06 + hammer.chargeLevel * 1.18;
    audio.updateChargeTension(0);
    updateChargeUI(0);
    executeSwingAt(lastAimX, lastAimY, power);
  }
});

// === HUD BUTTONS ===
function toggleMuteUI() {
  audio.unlock();
  const muted = audio.toggleMute();
  iconSoundOn.classList.toggle('hidden', muted);
  iconSoundOff.classList.toggle('hidden', !muted);
}

btnSound.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleMuteUI();
});

btnNext.addEventListener('click', (e) => {
  e.stopPropagation();
  if (playerDead) return;
  audio.unlock();
  if (currentScrap && (cycleState === 'active' || cycleState === 'admire' || cycleState === 'delivering')) {
    beginEjectCurrentScrap();
  }
});

btnRestart.addEventListener('click', (e) => {
  e.stopPropagation();
  restartAfterDeath();
});

// Global capture-phase touch/pointer unlock guarantees iOS Safari & Android Chrome unlock audio on the very first touch!
function unlockAudioGesture() {
  audio.unlock();
}
window.addEventListener('touchstart', unlockAudioGesture, { capture: true, passive: true });
window.addEventListener('touchend', unlockAudioGesture, { capture: true, passive: true });
window.addEventListener('pointerdown', unlockAudioGesture, { capture: true, passive: true });

// Pause/resume Web Audio cleanly when mobile browser backgrounds tab
document.addEventListener('visibilitychange', () => {
  if (!audio.ctx) return;
  if (document.hidden) {
    audio.ctx.suspend().catch(() => {});
  } else if (!audio.muted) {
    audio.unlock();
  }
});

window.addEventListener('resize', updateCameraViewport);

// === MAIN RENDER & PHYSICS LOOP ===
let lastNow = performance.now();
let reticleCheckAccum = 0;

function stepFrame(rawDt, nowMs) {
  // Dramatic brief world time-dilation during sledgehammer hitstop!
  const worldDt = hammer.isInHitstop() ? rawDt * 0.14 : rawDt;

  // 1. Update hammer rig & charging feedback
  hammer.update(rawDt);
  if (hammer.state === 'charging') {
    updateChargeUI(hammer.chargeLevel);
    audio.updateChargeTension(hammer.chargeLevel);
  } else if (!spaceDown && !isChargingInput) {
    updateChargeUI(0);
  }

  // 2. Update active scrap physics, conveyor delivery/ejection & VFX
  if (scrapyard) {
    updateCycle(worldDt);
    scrapyard.updateContactShadow(currentScrap);
  }
  if (currentScrap) {
    currentScrap.update(worldDt);
    if (currentScrap.spec.proceduralId) {
      updateSpecialScrapVisuals(currentScrap.root, nowMs * 0.001);
    }
  }
  if (ejectingScrap) ejectingScrap.update(worldDt);
  vfx.update(worldDt);

  // 3. First-person camera pose + hammer body motion + damped impact shake (or blast knockback!)
  userYaw = THREE.MathUtils.lerp(userYaw, targetYaw + mouseHoverYaw, Math.min(1, rawDt * 12));
  userPitch = THREE.MathUtils.lerp(userPitch, targetPitch + mouseHoverPitch, Math.min(1, rawDt * 12));

  shakeTrauma = Math.max(0, shakeTrauma - rawDt * (playerDead ? 1.15 : 2.9));
  const shakeAmt = shakeTrauma * shakeTrauma;
  const jitterX = (Math.random() * 2 - 1) * (playerDead ? 0.065 : 0.022) * shakeAmt;
  const jitterY = (Math.random() * 2 - 1) * (playerDead ? 0.065 : 0.024) * shakeAmt;
  const jitterRot = (Math.random() * 2 - 1) * (playerDead ? 0.095 : 0.035) * shakeAmt;

  shakeKickPitch = THREE.MathUtils.lerp(shakeKickPitch, 0, Math.min(1, rawDt * 18));
  shakeKickRoll = THREE.MathUtils.lerp(shakeKickRoll, 0, Math.min(1, rawDt * 16));
  shakeKickPosZ = THREE.MathUtils.lerp(shakeKickPosZ, 0, Math.min(1, rawDt * 18));
  shakeFovPunch = THREE.MathUtils.lerp(shakeFovPunch, 0, Math.min(1, rawDt * (playerDead ? 4.5 : 14)));

  if (playerDead) {
    deathTime += rawDt;
    const fallT = Math.min(1, deathTime / 0.62);
    const easeFall = 1 - Math.pow(1 - fallT, 3);
    // Blasted backward and toppled onto the scrapyard concrete floor!
    camera.position.set(
      CAMERA_BASE_POS.x - easeFall * 0.24 + jitterX,
      THREE.MathUtils.lerp(CAMERA_BASE_POS.y, 0.36, easeFall) + jitterY,
      CAMERA_BASE_POS.z + easeFall * 0.85 + shakeKickPosZ
    );
    camera.rotation.set(
      THREE.MathUtils.lerp(BASE_PITCH, 0.28, easeFall) + jitterRot * 0.6,
      userYaw + easeFall * 0.22 + jitterRot * 0.5,
      easeFall * 0.88 + jitterRot
    );
  } else {
    const drive = hammer.getCameraDrive();

    // Subtle organic breathing motion
    const breath = Math.sin(nowMs * 0.0018) * 0.004;
    camera.position.set(
      CAMERA_BASE_POS.x + jitterX,
      CAMERA_BASE_POS.y + breath + jitterY,
      CAMERA_BASE_POS.z + shakeKickPosZ
    );
    camera.rotation.set(
      BASE_PITCH + userPitch + drive.pitch + shakeKickPitch + jitterRot * 0.5,
      userYaw + jitterRot * 0.4,
      drive.roll + shakeKickRoll + jitterRot * 0.75
    );
  }

  const desiredFov = baseFov + (playerDead ? 0 : hammer.getCameraDrive().fovDelta) + shakeFovPunch;
  if (Math.abs(camera.fov - desiredFov) > 0.04) {
    camera.fov = desiredFov;
    camera.updateProjectionMatrix();
  }

  // Decay screen impact flash & missile blast flash smoothly
  if (flashOpacity > 0.005) {
    flashOpacity *= Math.pow(0.0008, rawDt);
    impactFlash.style.opacity = flashOpacity < 0.01 ? '0' : flashOpacity.toFixed(3);
  }
  if (blastFlashOpacity > 0.005) {
    blastFlashOpacity *= Math.pow(0.025, rawDt);
    blastFlash.style.opacity = blastFlashOpacity < 0.01 ? '0' : blastFlashOpacity.toFixed(3);
  }

  // Periodically highlight reticle dot on desktop mouse hover (skipped on touch phones to avoid heavy triangle raycasting every 80ms!)
  if (!IS_MOBILE && !IS_PROMO) {
    reticleCheckAccum += rawDt;
    if (reticleCheckAccum > 0.08 && isScrapHittable()) {
      reticleCheckAccum = 0;
      setNdcFromClient(lastAimX, lastAimY);
      raycaster.setFromCamera(ndcPointer, camera);
      const hit = raycaster.intersectObjects(currentScrap.raycastMeshes, false);
      reticleEl.classList.toggle('on-target', hit.length > 0);
    }
  }

  renderer.render(scene, camera);
}

function animate(now) {
  const rawDt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
  lastNow = now;
  stepFrame(rawDt, now);
}

// === BOOTSTRAP ===
async function init() {
  loadingBar.style.width = '6%';
  loadingStatus.textContent = STRINGS.loadingAnvil;

  scrapyard = await buildScrapyardScene(scene, renderer, (p) => {
    loadingBar.style.width = `${Math.round(6 + p * 16)}%`;
  }, IS_MOBILE);

  loadingStatus.textContent = STRINGS.loadingHammer;
  loadingBar.style.width = '24%';
  await hammer.load();

  // Preload & cache EVERY scrap item upfront (or selected promo list in ?promo=1 mode!)
  const preloadList = IS_PROMO
    ? ['Barrel_01', 'scrap_sedan', 'scrap_rocket', 'scrap_missile']
        .map((id) => SCRAP_CATALOG.find((s) => s.id === id))
        .filter(Boolean)
    : SCRAP_CATALOG;

  loadingStatus.textContent = STRINGS.loadingAll(0, preloadList.length);
  await scrapFactory.preloadAll(preloadList, (done, total) => {
    const pct = Math.round(25 + (done / total) * 68);
    loadingBar.style.width = `${pct}%`;
    loadingStatus.textContent = STRINGS.loadingAll(done, total);
  });

  loadingStatus.textContent = STRINGS.loadingCompile;
  loadingBar.style.width = '96%';
  updateCameraViewport();

  // Pre-compile ALL scene, VFX, explosion & scrap shaders on GPU before start!
  vfx.warmUp(renderer, scene, camera);
  scrapFactory.warmAll(renderer, scene, camera);

  loadingBar.style.width = '100%';
  loadingStatus.textContent = STRINGS.loadingReady;
  btnStart.classList.remove('hidden');

  if (IS_PROMO) {
    // Deterministic frame-step mode for 1080x1920@60fps promo capture
    loadingScreen.style.display = 'none';
    hintBar.style.display = 'none';
    document.querySelector('.hud-actions').style.display = 'none';
    reticleEl.style.opacity = '0.85';
    gameReady = true;
    promoForcedQueue = ['Barrel_01', 'scrap_sedan', 'scrap_rocket', 'scrap_missile'];
    await spawnNextScrap();
    stepFrame(1 / 60, 0);

    window.__promoApi = {
      ready: true,
      step(dtSec) {
        promoTimeMs += dtSec * 1000;
        stepFrame(dtSec, promoTimeMs);
        return {
          t: promoTimeMs / 1000,
          cycleState,
          scrapId: currentScrap?.spec?.id || null,
          scrapX: currentScrap?.root?.position?.x ?? null,
          crush: currentScrap?.crushProgress ?? 0,
          hammerState: hammer.state,
          playerDead,
        };
      },
      startCharge(nx = 0.5, ny = 0.56) {
        const x = nx * window.innerWidth;
        const y = ny * window.innerHeight;
        setReticlePos(x, y);
        isChargingInput = hammer.startCharge();
        emitPromoEvent('charge', {});
      },
      releaseSwing(nx = 0.5, ny = 0.56, powerOverride = null) {
        const x = nx * window.innerWidth;
        const y = ny * window.innerHeight;
        setReticlePos(x, y);
        const power = powerOverride !== null
          ? powerOverride
          : (isChargingInput ? 1.18 + hammer.chargeLevel * 1.07 : 1.08);
        isChargingInput = false;
        updateChargeUI(0);
        executeSwingAt(x, y, power);
      },
      setLook(yaw, pitch) {
        targetYaw = yaw;
        targetPitch = pitch;
      },
      showDeathNow() {
        deathOverlay.classList.add('visible');
      },
      hideDonePopup() {
        donePopup.classList.remove('show', 'exit');
      },
      getEvents() {
        return promoEvents;
      },
    };
    return;
  }

  // Start rendering live 3D scrapyard immediately behind the clean entry button
  renderer.setAnimationLoop(animate);

  const enterWorkshop = () => {
    if (gameReady) return;
    gameReady = true;
    audio.unlock();
    loadingScreen.classList.add('done');
    spawnNextScrap();
  };

  btnStart.addEventListener('click', enterWorkshop, { once: true });
  // Also allow tapping anywhere on the ready loading screen on mobile!
  loadingScreen.addEventListener('click', (e) => {
    if (!btnStart.classList.contains('hidden') && e.target !== btnStart) {
      enterWorkshop();
    }
  });
}

init().catch((err) => {
  console.error('Initialization error:', err);
  loadingStatus.textContent = STRINGS.loadingError;
});
