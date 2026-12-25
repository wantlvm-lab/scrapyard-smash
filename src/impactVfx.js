import * as THREE from 'three';
import { ANVIL_TOP_Y, ANVIL_Z } from './scrapyardScene.js';

const IS_MOBILE =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(pointer: coarse)')?.matches || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || ''));
const MAX_SPARKS = IS_MOBILE ? 96 : 200;
const MAX_SHARDS = IS_MOBILE ? 58 : 130;
const MAX_DUST = IS_MOBILE ? 14 : 30;

function createDustTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, 'rgba(210, 185, 155, 0.65)');
  g.addColorStop(0.45, 'rgba(155, 130, 105, 0.28)');
  g.addColorStop(1, 'rgba(90, 75, 60, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class ImpactVfx {
  constructor(scene) {
    this.scene = scene;
    this.dummy = new THREE.Object3D();
    this.tmpColor = new THREE.Color();
    this.upVec = new THREE.Vector3(0, 1, 0);
    this.velDir = new THREE.Vector3();

    // 1. HOT STEEL SPARK STREAKS (InstancedMesh, additive bright orange-white)
    const sparkGeo = new THREE.BoxGeometry(0.007, 0.075, 0.007);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      toneMapped: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.sparkMesh);

    this.sparks = Array.from({ length: MAX_SPARKS }, () => ({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 0.4,
      scale: 1,
    }));
    this.sparkCursor = 0;

    // 2. FLYING PAINT CHIPS, RUST FLAKES & TORN METAL SHARDS
    const shardGeo = new THREE.TetrahedronGeometry(0.018, 0);
    shardGeo.scale(1.4, 0.35, 1.0);
    const shardMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.52,
      metalness: 0.68,
    });
    this.shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, MAX_SHARDS);
    this.shardMesh.frustumCulled = false;
    this.shardMesh.castShadow = false;
    this.shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.shardMesh);

    this.shards = Array.from({ length: MAX_SHARDS }, () => ({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rot: new THREE.Euler(),
      angVel: new THREE.Vector3(),
      life: 0,
      maxLife: 1.5,
      scale: 1,
    }));
    this.shardCursor = 0;

    // Initialize hidden matrices offscreen
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
      this.sparkMesh.setColorAt(i, this.tmpColor.setHex(0xffc966));
    }
    for (let i = 0; i < MAX_SHARDS; i++) {
      this.shardMesh.setMatrixAt(i, this.dummy.matrix);
      this.shardMesh.setColorAt(i, this.tmpColor.setHex(0x8a5230));
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    this.sparkMesh.instanceColor.needsUpdate = true;
    this.shardMesh.instanceMatrix.needsUpdate = true;
    this.shardMesh.instanceColor.needsUpdate = true;

    // 3. RUST DUST PUFFS (pooled billboards)
    const dustTex = createDustTexture();
    this.dustPuffs = [];
    for (let i = 0; i < MAX_DUST; i++) {
      const mat = new THREE.SpriteMaterial({
        map: dustTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      scene.add(sp);
      this.dustPuffs.push({
        sprite: sp,
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.7,
        startScale: 0.25,
        endScale: 0.9,
      });
    }
    this.dustCursor = 0;

    // 4. EXPANDING ANVIL SHOCKWAVE RING (triggers on heavy & final slams!)
    const ringGeo = new THREE.RingGeometry(0.18, 0.24, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0xffc882,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.shockRing = new THREE.Mesh(ringGeo, this.ringMat);
    this.shockRing.position.set(0, ANVIL_TOP_Y + 0.012, ANVIL_Z);
    this.shockRing.visible = false;
    scene.add(this.shockRing);
    this.ringLife = 0;
    this.ringMaxLife = 0.28;

    // 5. TRANSIENT IMPACT SPARK FLASH LIGHT (illuminates freshly dented metal!)
    this.flashLight = new THREE.PointLight(0xffa642, 0, 3.6, 1.8);
    scene.add(this.flashLight);
    this.flashTimer = 0;
    this.flashPeak = 0;

    // 6. MISSILE EXPLOSION FIREBALL CORE + BLAST WAVE SPHERE
    this.fireballMat = new THREE.MeshBasicMaterial({
      color: 0xffaa33,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.fireball = new THREE.Mesh(new THREE.SphereGeometry(0.42, IS_MOBILE ? 12 : 20, IS_MOBILE ? 10 : 16), this.fireballMat);
    this.fireball.visible = false;
    scene.add(this.fireball);
    this.fireballLife = 0;
    this.fireballMaxLife = 0.72;
    this._dustTex = dustTex;
  }

  /**
   * Pre-compiles ALL impact & explosion shaders and uploads dust textures during loading
   * so the very first hammer strike and very first missile explosion NEVER hitch on mobile!
   */
  warmUp(renderer, scene, camera) {
    try {
      renderer.initTexture?.(this._dustTex);
    } catch {
      // ignore
    }
    const prevFb = this.fireball.visible;
    const prevRing = this.shockRing.visible;
    const prevDust = this.dustPuffs[0].sprite.visible;

    this.fireball.visible = true;
    this.fireball.scale.setScalar(0.001);
    this.shockRing.visible = true;
    this.shockRing.scale.setScalar(0.001);
    this.dustPuffs[0].sprite.visible = true;
    this.dustPuffs[0].sprite.scale.set(0.001, 0.001, 1);

    renderer.compile(scene, camera);

    this.fireball.visible = prevFb;
    this.shockRing.visible = prevRing;
    this.dustPuffs[0].sprite.visible = prevDust;
  }

  spawnExplosion(worldPos) {
    // Blinding expanding 3D fireball
    this.fireball.position.copy(worldPos).add(new THREE.Vector3(0, 0.12, 0));
    this.fireball.visible = true;
    this.fireballLife = this.fireballMaxLife;
    this.fireball.scale.setScalar(0.5);
    this.fireballMat.color.setHex(0xfff4d0);
    this.fireballMat.opacity = 1.0;

    // Massive blast illumination
    this.flashLight.position.copy(worldPos).add(new THREE.Vector3(0, 0.35, 0.25));
    this.flashLight.color.setHex(0xff7a1a);
    this.flashPeak = 85;
    this.flashTimer = 0.65;
    this.flashLight.intensity = 85;

    // Fire sparks outward violently (capped on mobile to avoid frame spike!)
    const blastSparks = IS_MOBILE ? Math.min(64, MAX_SPARKS) : MAX_SPARKS;
    for (let i = 0; i < blastSparks; i++) {
      const s = this.sparks[i];
      s.active = true;
      s.pos.copy(worldPos).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.22, Math.random() * 0.22, (Math.random() - 0.5) * 0.22)
      );
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.65;
      const speed = 4.5 + Math.random() * 10.5;
      s.vel.set(
        Math.cos(theta) * Math.sin(phi) * speed,
        Math.cos(phi) * speed * 0.85 + 1.5,
        Math.sin(theta) * Math.sin(phi) * speed
      );
      s.maxLife = 0.45 + Math.random() * 0.85;
      s.life = s.maxLife;
      s.scale = 1.4 + Math.random() * 1.8;
      this.tmpColor.setHex(Math.random() > 0.4 ? 0xffe48a : 0xff4c12);
      this.sparkMesh.setColorAt(i, this.tmpColor);
    }
    this.sparkMesh.instanceColor.needsUpdate = true;

    // Blast shrapnel chunks everywhere
    const colors = [0x2a2623, 0xa82e1e, 0xd88c22, 0x47513b];
    const blastShards = IS_MOBILE ? Math.min(36, MAX_SHARDS) : MAX_SHARDS;
    for (let i = 0; i < blastShards; i++) {
      const sh = this.shards[i];
      sh.active = true;
      sh.pos.copy(worldPos).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.25, Math.random() * 0.2, (Math.random() - 0.5) * 0.25)
      );
      const a = Math.random() * Math.PI * 2;
      const spd = 2.8 + Math.random() * 7.2;
      sh.vel.set(Math.cos(a) * spd, 2.2 + Math.random() * 6.5, Math.sin(a) * spd);
      sh.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      sh.angVel.set((Math.random() - 0.5) * 28, (Math.random() - 0.5) * 28, (Math.random() - 0.5) * 28);
      sh.maxLife = 1.2 + Math.random() * 1.3;
      sh.life = sh.maxLife;
      sh.scale = 1.2 + Math.random() * 1.9;
      this.tmpColor.setHex(colors[i % colors.length]);
      this.shardMesh.setColorAt(i, this.tmpColor);
    }
    this.shardMesh.instanceColor.needsUpdate = true;

    // Huge billowing blast smoke cloud
    const blastDust = IS_MOBILE ? Math.min(8, MAX_DUST) : MAX_DUST;
    for (let i = 0; i < blastDust; i++) {
      const d = this.dustPuffs[i];
      const a = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 3.4;
      d.active = true;
      d.pos.copy(worldPos).add(new THREE.Vector3(Math.cos(a) * 0.14, Math.random() * 0.25, Math.sin(a) * 0.14));
      d.vel.set(Math.cos(a) * spd, 0.8 + Math.random() * 2.2, Math.sin(a) * spd);
      d.maxLife = 1.0 + Math.random() * 1.1;
      d.life = d.maxLife;
      d.startScale = 0.45;
      d.endScale = (IS_MOBILE ? 1.8 : 2.4) + Math.random() * 0.9;
      d.sprite.visible = true;
      d.sprite.position.copy(d.pos);
    }

    // Giant shockwave ring
    this.shockRing.position.set(worldPos.x, ANVIL_TOP_Y + 0.03, worldPos.z);
    this.shockRing.visible = true;
    this.ringMaxLife = 0.45;
    this.ringLife = 0.45;
    this.ringMat.color.setHex(0xff8c28);
  }

  spawnImpact(worldPos, power = 1.0, flakeColors = [0x994422, 0x888c92], isFinal = false) {
    const p = Math.min(2.3, power);
    const sparkCount = Math.round((IS_MOBILE ? 14 + p * 14 : 22 + p * 24) * (isFinal ? 1.45 : 1.0));
    const shardCount = Math.round((IS_MOBILE ? 6 + p * 7 : 10 + p * 12) * (isFinal ? 1.35 : 1.0));

    // Flash light right at impact contact point
    this.flashLight.position.copy(worldPos).add(new THREE.Vector3(0, 0.09, 0.06));
    this.flashPeak = (18 + p * 16) * (isFinal ? 1.4 : 1.0);
    this.flashTimer = isFinal ? 0.12 : 0.085;
    this.flashLight.intensity = this.flashPeak;

    // Sparks burst tangentially outward & upward
    for (let i = 0; i < sparkCount; i++) {
      const s = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARKS;

      s.active = true;
      s.pos.copy(worldPos).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.05, 0.02 + Math.random() * 0.04, (Math.random() - 0.5) * 0.05)
      );
      const angle = Math.random() * Math.PI * 2;
      const speed = (1.8 + Math.random() * 4.4) * (0.75 + p * 0.35);
      const upSpeed = 0.8 + Math.random() * 3.1 * (0.75 + p * 0.3);
      s.vel.set(Math.cos(angle) * speed, upSpeed, Math.sin(angle) * speed);
      s.maxLife = 0.18 + Math.random() * 0.36;
      s.life = s.maxLife;
      s.scale = 0.7 + Math.random() * 1.1;

      // White-hot core to molten orange streaks
      const hot = Math.random();
      if (hot > 0.65) this.tmpColor.setHex(0xfff4c4);
      else if (hot > 0.25) this.tmpColor.setHex(0xffa838);
      else this.tmpColor.setHex(0xff5b1a);
      this.sparkMesh.setColorAt(this.sparkCursor === 0 ? MAX_SPARKS - 1 : this.sparkCursor - 1, this.tmpColor);
    }
    this.sparkMesh.instanceColor.needsUpdate = true;

    // Paint flakes, rust chunks & bent shards
    for (let i = 0; i < shardCount; i++) {
      const idx = this.shardCursor;
      const sh = this.shards[idx];
      this.shardCursor = (this.shardCursor + 1) % MAX_SHARDS;

      sh.active = true;
      sh.pos.copy(worldPos).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.12, 0.03 + Math.random() * 0.06, (Math.random() - 0.5) * 0.12)
      );
      const angle = Math.random() * Math.PI * 2;
      const speed = (0.7 + Math.random() * 2.4) * (0.8 + p * 0.28);
      sh.vel.set(Math.cos(angle) * speed, 1.3 + Math.random() * 2.5 * (0.75 + p * 0.25), Math.sin(angle) * speed);
      sh.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      sh.angVel.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18);
      sh.maxLife = 0.9 + Math.random() * 1.0;
      sh.life = sh.maxLife;
      sh.scale = (0.65 + Math.random() * 1.25) * (isFinal ? 1.2 : 1.0);

      const hex = flakeColors[Math.floor(Math.random() * flakeColors.length)] ?? 0x8b4d2b;
      this.tmpColor.setHex(hex);
      this.shardMesh.setColorAt(idx, this.tmpColor);
    }
    this.shardMesh.instanceColor.needsUpdate = true;

    // Rust-dust cloud puffing outward around base of crushed metal
    const dustCount = isFinal ? 10 : Math.round(4 + p * 2.5);
    for (let i = 0; i < dustCount; i++) {
      const d = this.dustPuffs[this.dustCursor];
      this.dustCursor = (this.dustCursor + 1) % MAX_DUST;
      const angle = Math.random() * Math.PI * 2;
      const speed = (0.55 + Math.random() * 1.15) * (isFinal ? 1.45 : 1.0);
      d.active = true;
      d.pos.set(
        worldPos.x + Math.cos(angle) * 0.08,
        Math.max(ANVIL_TOP_Y + 0.05, worldPos.y * 0.6 + ANVIL_TOP_Y * 0.4),
        worldPos.z + Math.sin(angle) * 0.08
      );
      d.vel.set(Math.cos(angle) * speed, 0.25 + Math.random() * 0.45, Math.sin(angle) * speed);
      d.maxLife = 0.45 + Math.random() * 0.45;
      d.life = d.maxLife;
      d.startScale = 0.22 + Math.random() * 0.12;
      d.endScale = (0.72 + Math.random() * 0.48) * (isFinal ? 1.35 : 1.0);
      d.sprite.visible = true;
      d.sprite.position.copy(d.pos);
    }

    // Shockwave ring on heavy charge slams or finishing pancake blow
    if (p >= 1.35 || isFinal) {
      this.shockRing.position.set(worldPos.x, ANVIL_TOP_Y + 0.015, worldPos.z);
      this.shockRing.visible = true;
      this.ringMaxLife = isFinal ? 0.34 : 0.24;
      this.ringLife = this.ringMaxLife;
      this.ringMat.color.setHex(isFinal ? 0xffbb66 : 0xffdfaa);
    }
  }

  update(dt) {
    // 1. Transient impact light decay
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      const denom = this.flashPeak > 40 ? 0.65 : 0.1;
      const t = Math.min(1, this.flashTimer / denom);
      this.flashLight.intensity = this.flashPeak * t * t;
    } else if (this.flashLight.intensity > 0) {
      this.flashLight.intensity = 0;
      this.flashLight.color.setHex(0xffa642);
    }

    // 1b. Explosion fireball expansion & cooling
    if (this.fireballLife > 0) {
      this.fireballLife = Math.max(0, this.fireballLife - dt);
      const p = 1 - this.fireballLife / this.fireballMaxLife;
      const sc = 0.55 + Math.pow(p, 0.42) * (IS_MOBILE ? 3.5 : 5.8);
      this.fireball.scale.setScalar(sc);
      if (p < 0.25) this.fireballMat.color.setHex(0xfff4d4);
      else if (p < 0.55) this.fireballMat.color.setHex(0xff7e1c);
      else this.fireballMat.color.setHex(0xaa1d0e);
      this.fireballMat.opacity = (1 - p) * (1 - p);
      if (this.fireballLife <= 0) this.fireball.visible = false;
    }

    // 2. Sparks physics
    let sparkDirty = false;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      sparkDirty = true;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      s.vel.y -= 13.5 * dt;
      s.pos.addScaledVector(s.vel, dt);

      // Bounce off steel anvil surface!
      if (s.pos.y < ANVIL_TOP_Y + 0.01 && Math.abs(s.pos.x) < 0.78 && Math.abs(s.pos.z - ANVIL_Z) < 0.6) {
        s.pos.y = ANVIL_TOP_Y + 0.01;
        s.vel.y = Math.abs(s.vel.y) * 0.48;
        s.vel.x *= 0.8;
        s.vel.z *= 0.8;
      }

      const lifeFrac = s.life / s.maxLife;
      const speed = s.vel.length();
      this.dummy.position.copy(s.pos);
      if (speed > 0.01) {
        this.velDir.copy(s.vel).divideScalar(speed);
        this.dummy.quaternion.setFromUnitVectors(this.upVec, this.velDir);
      }
      const stretch = Math.min(2.6, 0.55 + speed * 0.36) * s.scale;
      this.dummy.scale.set(0.65 * lifeFrac, stretch * (0.3 + 0.7 * lifeFrac), 0.65 * lifeFrac);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (sparkDirty) this.sparkMesh.instanceMatrix.needsUpdate = true;

    // 3. Shards physics
    let shardDirty = false;
    for (let i = 0; i < MAX_SHARDS; i++) {
      const sh = this.shards[i];
      if (!sh.active) continue;
      shardDirty = true;
      sh.life -= dt;
      if (sh.life <= 0) {
        sh.active = false;
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.shardMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      sh.vel.y -= 14.5 * dt;
      sh.pos.addScaledVector(sh.vel, dt);
      sh.rot.x += sh.angVel.x * dt;
      sh.rot.y += sh.angVel.y * dt;
      sh.rot.z += sh.angVel.z * dt;

      // Bounce & settle on steel anvil
      const onAnvil = Math.abs(sh.pos.x) < 0.72 && Math.abs(sh.pos.z - ANVIL_Z) < 0.56;
      const floorY = onAnvil ? ANVIL_TOP_Y + 0.012 : 0.015;
      if (sh.pos.y < floorY) {
        sh.pos.y = floorY;
        sh.vel.y = Math.abs(sh.vel.y) * 0.28;
        sh.vel.x *= 0.65;
        sh.vel.z *= 0.65;
        sh.angVel.multiplyScalar(0.55);
      }

      const fade = sh.life < 0.25 ? sh.life / 0.25 : 1.0;
      this.dummy.position.copy(sh.pos);
      this.dummy.rotation.copy(sh.rot);
      this.dummy.scale.setScalar(sh.scale * fade);
      this.dummy.updateMatrix();
      this.shardMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (shardDirty) this.shardMesh.instanceMatrix.needsUpdate = true;

    // 4. Rust dust puffs
    for (const d of this.dustPuffs) {
      if (!d.active) continue;
      d.life -= dt;
      if (d.life <= 0) {
        d.active = false;
        d.sprite.visible = false;
        continue;
      }
      const p = 1 - d.life / d.maxLife;
      d.vel.multiplyScalar(Math.pow(0.18, dt));
      d.pos.addScaledVector(d.vel, dt);
      d.sprite.position.copy(d.pos);
      const sc = THREE.MathUtils.lerp(d.startScale, d.endScale, Math.pow(p, 0.55));
      d.sprite.scale.set(sc, sc, 1);
      d.sprite.material.opacity = (1 - p) * (1 - p) * 0.48;
    }

    // 5. Shockwave ring
    if (this.ringLife > 0) {
      this.ringLife = Math.max(0, this.ringLife - dt);
      const p = 1 - this.ringLife / this.ringMaxLife;
      const sc = 0.65 + p * 3.1;
      this.shockRing.scale.setScalar(sc);
      this.ringMat.opacity = (1 - p) * (1 - p) * 0.55;
      if (this.ringLife <= 0) this.shockRing.visible = false;
    }
  }
}
