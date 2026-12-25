import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ENVIRONMENT_MODELS } from './scrapCatalog.js';

/**
 * First-Person Heavy Sledgehammer Rig (`sledgehammer_01`).
 * Implements authentic heavy melee kinesthetics:
 *  - Idle breathing & look-inertia sway
 *  - Hold-to-charge heavy overhead heave with physical iron weight tremble
 *  - Quick anticipation windup -> explosive quartic-accelerated downswing
 *  - Crisp impact HITSTOP freeze-frame (45-105ms) with iron-on-iron rattle
 *  - Steel-on-steel bounce-back RECOIL -> heavy damped recovery
 */
export class HammerRig {
  constructor(camera) {
    this.camera = camera;
    this.root = new THREE.Group();
    this.swingPivot = new THREE.Group();
    this.root.add(this.swingPivot);
    camera.add(this.root);

    this.state = 'idle'; // idle | charging | windup | downswing | hitstop | recoil | recover
    this.stateTime = 0;
    this.chargeLevel = 0; // 0..1
    this.swingPower = 1.0; // 1.0 (tap) .. 2.2 (full charge)
    this.aimSide = 0; // -1 (left) .. +1 (right)
    this.aimHeight = 0; // -1 (low/flat) .. +1 (tall)
    this.impactCallback = null;
    this.impactFired = false;
    this.isFinalHit = false;

    this.hitstopDuration = 0.06;
    this.windupDuration = 0.085;
    this.downswingDuration = 0.095;
    this.recoilDuration = 0.14;
    this.recoverDuration = 0.24;

    this.startPose = { pos: new THREE.Vector3(), rot: new THREE.Euler() };
    this.targetImpactPose = { pos: new THREE.Vector3(), rot: new THREE.Euler() };

    this.idlePhase = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.isPortrait = false;

    // Rest pose updated dynamically for portrait vs landscape mobile/desktop
    this.restPos = new THREE.Vector3(0.44, -0.54, -0.56);
    this.restRot = new THREE.Euler(-0.26, -0.32, 0.42);

    this.loaded = false;
  }

  async load() {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(ENVIRONMENT_MODELS.sledgehammer);
    const model = gltf.scene;

    // In sledgehammer_01: handle runs along Y (-0.747 bottom .. +0.259 head top),
    // iron striking faces point along +X / -X.
    // Place grip pivot at the lower handle (y = +0.58 shift) and rotate Y = PI/2
    // so flat forged iron striking face aims straight forward (-Z) along the swing!
    const holder = new THREE.Group();
    model.position.set(0, 0.56, 0);
    model.rotation.set(0, Math.PI / 2, 0);
    model.scale.setScalar(0.86);

    model.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        // Prevent near-frustum clipping & improve metallic gleam under foundry lamp
        child.frustumCulled = false;
        if (child.material) {
          child.material.roughness = Math.min(child.material.roughness ?? 0.5, 0.62);
        }
      }
    });

    holder.add(model);
    this.swingPivot.add(holder);
    this.model = model;
    this.loaded = true;
    this.updateViewportLayout(window.innerWidth / Math.max(1, window.innerHeight));
  }

  updateViewportLayout(aspect) {
    this.isPortrait = aspect < 0.88;
    if (this.isPortrait) {
      // Portrait phone framing: keep sledgehammer off to right foreground so scrap stays unobstructed
      this.restPos.set(0.31, -0.55, -0.56);
      this.restRot.set(-0.24, -0.26, 0.36);
    } else {
      this.restPos.set(0.45, -0.53, -0.56);
      this.restRot.set(-0.26, -0.32, 0.42);
    }
  }

  addLookSway(dx, dy) {
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.06, -0.055, 0.055);
    this.swayY = THREE.MathUtils.clamp(this.swayY - dy * 0.05, -0.045, 0.045);
  }

  canStartAction() {
    return this.state === 'idle' || (this.state === 'recover' && this.stateTime > this.recoverDuration * 0.45);
  }

  startCharge() {
    if (!this.canStartAction()) return false;
    this.state = 'charging';
    this.stateTime = 0;
    this.chargeLevel = 0;
    return true;
  }

  cancelCharge() {
    if (this.state === 'charging') {
      this.state = 'recover';
      this.stateTime = 0;
      this.chargeLevel = 0;
      this.startPose.pos.copy(this.swingPivot.position);
      this.startPose.rot.copy(this.swingPivot.rotation);
    }
  }

  /**
   * Triggers a sledgehammer swing aimed at normalized screen-space/target offsets.
   * @param {object} opts { power, aimSide (-1..1), aimDepth (0..1), onImpact, onWhoosh }
   */
  triggerSwing({ power = 1.0, aimSide = 0, aimDepth = 0.5, onImpact, onWhoosh } = {}) {
    if (this.state !== 'charging' && !this.canStartAction()) return false;

    const fromCharge = this.state === 'charging';
    this.swingPower = THREE.MathUtils.clamp(power, 0.95, 2.25);
    this.aimSide = THREE.MathUtils.clamp(aimSide, -1, 1);
    this.aimHeight = THREE.MathUtils.clamp(aimDepth, 0, 1);
    this.impactCallback = onImpact;
    this.whooshCallback = onWhoosh;
    this.impactFired = false;
    this.isFinalHit = false;

    this.startPose.pos.copy(this.swingPivot.position);
    this.startPose.rot.copy(this.swingPivot.rotation);

    // Impact pose drives the forged iron head straight into the targeted spot while keeping grip anchored low-right
    const xOffset = this.aimSide * (this.isPortrait ? 0.12 : 0.20) + (this.isPortrait ? 0.14 : 0.18);
    const yDip = -0.46 - (1 - this.aimHeight) * 0.14;
    this.targetImpactPose.pos.set(xOffset, yDip, -0.64 - this.swingPower * 0.03);
    this.targetImpactPose.rot.set(
      -1.36 - (1 - this.aimHeight) * 0.16, // iron face tilted squarely downward into metal!
      -this.aimSide * 0.22 - 0.12,
      0.18 - this.aimSide * 0.18
    );

    if (fromCharge && this.chargeLevel > 0.25) {
      // Already heaved high behind shoulder -> unleash immediate devastating downswing!
      this.state = 'downswing';
      this.stateTime = 0;
      this.downswingDuration = THREE.MathUtils.lerp(0.105, 0.078, this.chargeLevel);
      this.whooshCallback?.(this.swingPower);
    } else {
      // Quick snappy wind-up before explosive slam
      this.state = 'windup';
      this.stateTime = 0;
      this.windupDuration = 0.088;
      this.downswingDuration = 0.092;
    }
    this.chargeLevel = 0;
    return true;
  }

  getCameraDrive() {
    // Subtle procedural body motion synced to hammer heave & slam
    let pitch = 0;
    let roll = 0;
    let fovDelta = 0;

    if (this.state === 'charging') {
      const c = this.chargeLevel;
      pitch = c * 0.055; // lean slightly back as you heave the 12lb iron hammer overhead
      roll = -c * 0.028;
      fovDelta = -c * 3.2; // subtle focus zoom-in tension
    } else if (this.state === 'windup') {
      const t = Math.min(1, this.stateTime / this.windupDuration);
      pitch = Math.sin(t * Math.PI * 0.5) * 0.032;
      roll = -t * 0.018;
    } else if (this.state === 'downswing') {
      const t = Math.min(1, this.stateTime / this.downswingDuration);
      const accel = t * t * t;
      pitch = (1 - accel) * 0.045 - accel * 0.065;
      fovDelta = accel * 2.4 * this.swingPower;
    }
    return { pitch, roll, fovDelta };
  }

  isInHitstop() {
    return this.state === 'hitstop';
  }

  update(dt) {
    this.idlePhase += dt;
    this.swayX = THREE.MathUtils.lerp(this.swayX, 0, Math.min(1, dt * 8));
    this.swayY = THREE.MathUtils.lerp(this.swayY, 0, Math.min(1, dt * 8));

    const pivot = this.swingPivot;

    if (this.state === 'idle') {
      const bobX = Math.sin(this.idlePhase * 1.45) * 0.011;
      const bobY = Math.sin(this.idlePhase * 2.9) * 0.009;
      const targetPos = new THREE.Vector3(
        this.restPos.x + bobX + this.swayX,
        this.restPos.y + bobY + this.swayY,
        this.restPos.z
      );
      pivot.position.lerp(targetPos, Math.min(1, dt * 11));
      pivot.rotation.x = THREE.MathUtils.lerp(pivot.rotation.x, this.restRot.x + bobY * 0.9, Math.min(1, dt * 11));
      pivot.rotation.y = THREE.MathUtils.lerp(pivot.rotation.y, this.restRot.y + this.swayX * 1.4, Math.min(1, dt * 11));
      pivot.rotation.z = THREE.MathUtils.lerp(pivot.rotation.z, this.restRot.z + bobX * 1.2, Math.min(1, dt * 11));
      return;
    }

    this.stateTime += dt;

    if (this.state === 'charging') {
      // Smoothly heave heavy sledgehammer high over right shoulder (~0.62s to max power)
      this.chargeLevel = Math.min(1, this.stateTime / 0.62);
      const ease = 1 - Math.pow(1 - this.chargeLevel, 2.2);

      // Authentic physical arm tremble under the 12lb iron head when charged
      const tremble = this.chargeLevel > 0.35 ? (this.chargeLevel - 0.35) * 0.011 : 0;
      const jx = (Math.random() - 0.5) * tremble;
      const jy = (Math.random() - 0.5) * tremble;

      const heavePos = new THREE.Vector3(
        THREE.MathUtils.lerp(this.restPos.x, this.isPortrait ? 0.16 : 0.24, ease) + jx,
        THREE.MathUtils.lerp(this.restPos.y, -0.08, ease) + jy,
        THREE.MathUtils.lerp(this.restPos.z, -0.34, ease)
      );
      pivot.position.lerp(heavePos, Math.min(1, dt * 14));
      pivot.rotation.x = THREE.MathUtils.lerp(pivot.rotation.x, 0.88 * ease - 0.15 * (1 - ease), Math.min(1, dt * 14));
      pivot.rotation.y = THREE.MathUtils.lerp(pivot.rotation.y, -0.06, Math.min(1, dt * 12));
      pivot.rotation.z = THREE.MathUtils.lerp(pivot.rotation.z, 0.14 + jx * 4, Math.min(1, dt * 14));
      return;
    }

    if (this.state === 'windup') {
      const t = Math.min(1, this.stateTime / this.windupDuration);
      const ease = 1 - (1 - t) * (1 - t);
      const upPos = new THREE.Vector3(
        this.restPos.x + (this.aimSide < 0 ? 0.08 : -0.03),
        this.restPos.y + 0.24,
        this.restPos.z + 0.16
      );
      pivot.position.lerpVectors(this.startPose.pos, upPos, ease);
      pivot.rotation.x = THREE.MathUtils.lerp(this.startPose.rot.x, 0.58, ease);
      pivot.rotation.y = THREE.MathUtils.lerp(this.startPose.rot.y, -0.14 - this.aimSide * 0.12, ease);
      pivot.rotation.z = THREE.MathUtils.lerp(this.startPose.rot.z, 0.26 - this.aimSide * 0.1, ease);

      if (t >= 1) {
        this.state = 'downswing';
        this.stateTime = 0;
        this.startPose.pos.copy(pivot.position);
        this.startPose.rot.copy(pivot.rotation);
        this.whooshCallback?.(this.swingPower);
      }
      return;
    }

    if (this.state === 'downswing') {
      const t = Math.min(1, this.stateTime / this.downswingDuration);
      // Quartic acceleration: heavy iron head whips explosively into contact!
      const whip = Math.pow(t, 2.8);
      pivot.position.lerpVectors(this.startPose.pos, this.targetImpactPose.pos, whip);
      pivot.rotation.x = THREE.MathUtils.lerp(this.startPose.rot.x, this.targetImpactPose.rot.x, whip);
      pivot.rotation.y = THREE.MathUtils.lerp(this.startPose.rot.y, this.targetImpactPose.rot.y, whip);
      pivot.rotation.z = THREE.MathUtils.lerp(this.startPose.rot.z, this.targetImpactPose.rot.z, whip);

      if (t >= 1) {
        // EXACT MILLISECOND OF METAL-ON-METAL CONTACT!
        const result = this.impactCallback?.(this.swingPower) || {};
        this.isFinalHit = Boolean(result.isFinal);
        this.state = 'hitstop';
        this.stateTime = 0;
        // Crisp hitstop freeze duration scales with strike power & final pancake blow
        this.hitstopDuration = this.isFinalHit
          ? 0.105
          : THREE.MathUtils.clamp(0.044 + (this.swingPower - 1.0) * 0.036, 0.044, 0.088);
        this.startPose.pos.copy(pivot.position);
        this.startPose.rot.copy(pivot.rotation);
      }
      return;
    }

    if (this.state === 'hitstop') {
      // Micro high-frequency iron-on-iron impact vibration while embedded in the dent!
      const t = Math.min(1, this.stateTime / this.hitstopDuration);
      const vib = (1 - t) * 0.018 * Math.min(1.8, this.swingPower);
      pivot.position.set(
        this.startPose.pos.x + (Math.random() - 0.5) * vib,
        this.startPose.pos.y - 0.018 * (1 - t) + (Math.random() - 0.5) * vib,
        this.startPose.pos.z + (Math.random() - 0.5) * vib
      );
      pivot.rotation.set(
        this.startPose.rot.x - 0.04 * (1 - t) + (Math.random() - 0.5) * vib * 2.5,
        this.startPose.rot.y + (Math.random() - 0.5) * vib * 2,
        this.startPose.rot.z + (Math.random() - 0.5) * vib * 3
      );

      if (t >= 1) {
        this.state = 'recoil';
        this.stateTime = 0;
        this.recoilDuration = this.isFinalHit ? 0.17 : 0.13;
        this.startPose.pos.copy(pivot.position);
        this.startPose.rot.copy(pivot.rotation);
      }
      return;
    }

    if (this.state === 'recoil') {
      // Heavy steel bounces sharply upward off the crushed iron & anvil!
      const t = Math.min(1, this.stateTime / this.recoilDuration);
      const bounce = 1 - Math.pow(1 - t, 2.4);
      const kick = 0.24 + (this.swingPower - 1.0) * 0.14;
      const recoilPos = new THREE.Vector3(
        this.startPose.pos.x + 0.08,
        this.startPose.pos.y + 0.16 + kick * 0.25,
        this.startPose.pos.z + 0.14
      );
      pivot.position.lerpVectors(this.startPose.pos, recoilPos, bounce);
      pivot.rotation.x = THREE.MathUtils.lerp(this.startPose.rot.x, this.startPose.rot.x + 0.58 + kick * 0.55, bounce);
      pivot.rotation.y = THREE.MathUtils.lerp(this.startPose.rot.y, this.restRot.y * 0.8, bounce);
      pivot.rotation.z = THREE.MathUtils.lerp(this.startPose.rot.z, this.restRot.z + 0.08, bounce);

      if (t >= 1) {
        this.state = 'recover';
        this.stateTime = 0;
        this.recoverDuration = 0.22;
        this.startPose.pos.copy(pivot.position);
        this.startPose.rot.copy(pivot.rotation);
      }
      return;
    }

    if (this.state === 'recover') {
      const t = Math.min(1, this.stateTime / this.recoverDuration);
      const ease = 1 - Math.pow(1 - t, 2.6);
      pivot.position.lerpVectors(this.startPose.pos, this.restPos, ease);
      pivot.rotation.x = THREE.MathUtils.lerp(this.startPose.rot.x, this.restRot.x, ease);
      pivot.rotation.y = THREE.MathUtils.lerp(this.startPose.rot.y, this.restRot.y, ease);
      pivot.rotation.z = THREE.MathUtils.lerp(this.startPose.rot.z, this.restRot.z, ease);

      if (t >= 1) {
        this.state = 'idle';
        this.stateTime = 0;
      }
    }
  }
}
