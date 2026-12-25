import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createSpecialModel } from './specialModels.js';

const GRID_N = 7;
const IS_MOBILE =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(pointer: coarse)')?.matches || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || ''));
const MAX_VERTS_PER_MESH = IS_MOBILE ? 5200 : 10500;
const SUBDIV_SKIP_VERTS = IS_MOBILE ? 1800 : 4200;

/**
 * Adaptive midpoint subdivision for coarse flat-panel glTF meshes so hammer hits
 * carve unmistakable, crisp localized dents anywhere on the surface.
 */
function ensureDeformationDensity(geometry, maxEdgeWorld, toRootMatrix) {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr) return geometry;

  // Quick check: if already dense enough, keep indexed geometry as-is
  if (posAttr.count >= SUBDIV_SKIP_VERTS) return geometry;

  // Compute maximum triangle edge length in root space
  const idx = geometry.getIndex();
  const triCount = idx ? idx.count / 3 : posAttr.count / 3;
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  let maxEdge = 0;
  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    vA.fromBufferAttribute(posAttr, i0).applyMatrix4(toRootMatrix);
    vB.fromBufferAttribute(posAttr, i1).applyMatrix4(toRootMatrix);
    vC.fromBufferAttribute(posAttr, i2).applyMatrix4(toRootMatrix);
    const d0 = vA.distanceTo(vB);
    const d1 = vB.distanceTo(vC);
    const d2 = vC.distanceTo(vA);
    if (d0 > maxEdge) maxEdge = d0;
    if (d1 > maxEdge) maxEdge = d1;
    if (d2 > maxEdge) maxEdge = d2;
  }

  if (maxEdge <= maxEdgeWorld) return geometry;

  // Work on a non-indexed copy for clean selective 1-to-4 splitting of large triangles
  let work = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  for (let pass = 0; pass < 2; pass++) {
    const pAttr = work.getAttribute('position');
    const nAttr = work.getAttribute('normal');
    const uvAttr = work.getAttribute('uv');
    const tris = pAttr.count / 3;

    const outPos = [];
    const outNor = nAttr ? [] : null;
    const outUv = uvAttr ? [] : null;

    let subdividedAny = false;
    let projectedVerts = pAttr.count;

    const pushVert = (px, py, pz, nx, ny, nz, u, v) => {
      outPos.push(px, py, pz);
      if (outNor) outNor.push(nx, ny, nz);
      if (outUv) outUv.push(u, v);
    };

    for (let t = 0; t < tris; t++) {
      const i0 = t * 3;
      const i1 = i0 + 1;
      const i2 = i0 + 2;

      const x0 = pAttr.getX(i0), y0 = pAttr.getY(i0), z0 = pAttr.getZ(i0);
      const x1 = pAttr.getX(i1), y1 = pAttr.getY(i1), z1 = pAttr.getZ(i1);
      const x2 = pAttr.getX(i2), y2 = pAttr.getY(i2), z2 = pAttr.getZ(i2);

      vA.set(x0, y0, z0).applyMatrix4(toRootMatrix);
      vB.set(x1, y1, z1).applyMatrix4(toRootMatrix);
      vC.set(x2, y2, z2).applyMatrix4(toRootMatrix);

      const longest = Math.max(vA.distanceTo(vB), vB.distanceTo(vC), vC.distanceTo(vA));

      const nx0 = nAttr ? nAttr.getX(i0) : 0, ny0 = nAttr ? nAttr.getY(i0) : 1, nz0 = nAttr ? nAttr.getZ(i0) : 0;
      const nx1 = nAttr ? nAttr.getX(i1) : 0, ny1 = nAttr ? nAttr.getY(i1) : 1, nz1 = nAttr ? nAttr.getZ(i1) : 0;
      const nx2 = nAttr ? nAttr.getX(i2) : 0, ny2 = nAttr ? nAttr.getY(i2) : 1, nz2 = nAttr ? nAttr.getZ(i2) : 0;

      const u0 = uvAttr ? uvAttr.getX(i0) : 0, v0 = uvAttr ? uvAttr.getY(i0) : 0;
      const u1 = uvAttr ? uvAttr.getX(i1) : 0, v1 = uvAttr ? uvAttr.getY(i1) : 0;
      const u2 = uvAttr ? uvAttr.getX(i2) : 0, v2 = uvAttr ? uvAttr.getY(i2) : 0;

      if (longest > maxEdgeWorld && projectedVerts + 9 <= MAX_VERTS_PER_MESH) {
        subdividedAny = true;
        projectedVerts += 9;

        // Midpoints m01, m12, m20
        const m01x = (x0 + x1) * 0.5, m01y = (y0 + y1) * 0.5, m01z = (z0 + z1) * 0.5;
        const m12x = (x1 + x2) * 0.5, m12y = (y1 + y2) * 0.5, m12z = (z1 + z2) * 0.5;
        const m20x = (x2 + x0) * 0.5, m20y = (y2 + y0) * 0.5, m20z = (z2 + z0) * 0.5;

        const mn01x = (nx0 + nx1) * 0.5, mn01y = (ny0 + ny1) * 0.5, mn01z = (nz0 + nz1) * 0.5;
        const mn12x = (nx1 + nx2) * 0.5, mn12y = (ny1 + ny2) * 0.5, mn12z = (nz1 + nz2) * 0.5;
        const mn20x = (nx2 + nx0) * 0.5, mn20y = (ny2 + ny0) * 0.5, mn20z = (nz2 + nz0) * 0.5;

        const mu01 = (u0 + u1) * 0.5, mv01 = (v0 + v1) * 0.5;
        const mu12 = (u1 + u2) * 0.5, mv12 = (v1 + v2) * 0.5;
        const mu20 = (u2 + u0) * 0.5, mv20 = (v2 + v0) * 0.5;

        // 4 child triangles
        pushVert(x0, y0, z0, nx0, ny0, nz0, u0, v0);
        pushVert(m01x, m01y, m01z, mn01x, mn01y, mn01z, mu01, mv01);
        pushVert(m20x, m20y, m20z, mn20x, mn20y, mn20z, mu20, mv20);

        pushVert(m01x, m01y, m01z, mn01x, mn01y, mn01z, mu01, mv01);
        pushVert(x1, y1, z1, nx1, ny1, nz1, u1, v1);
        pushVert(m12x, m12y, m12z, mn12x, mn12y, mn12z, mu12, mv12);

        pushVert(m20x, m20y, m20z, mn20x, mn20y, mn20z, mu20, mv20);
        pushVert(m12x, m12y, m12z, mn12x, mn12y, mn12z, mu12, mv12);
        pushVert(x2, y2, z2, nx2, ny2, nz2, u2, v2);

        pushVert(m01x, m01y, m01z, mn01x, mn01y, mn01z, mu01, mv01);
        pushVert(m12x, m12y, m12z, mn12x, mn12y, mn12z, mu12, mv12);
        pushVert(m20x, m20y, m20z, mn20x, mn20y, mn20z, mu20, mv20);
      } else {
        pushVert(x0, y0, z0, nx0, ny0, nz0, u0, v0);
        pushVert(x1, y1, z1, nx1, ny1, nz1, u1, v1);
        pushVert(x2, y2, z2, nx2, ny2, nz2, u2, v2);
      }
    }

    if (!subdividedAny) break;

    const next = new THREE.BufferGeometry();
    next.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
    if (outNor) next.setAttribute('normal', new THREE.Float32BufferAttribute(outNor, 3));
    if (outUv) next.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
    work.dispose();
    work = next;
  }

  // Weld coincident subdivided vertices so computeVertexNormals() renders smooth bent sheet metal
  // instead of faceted flat triangles (while preserving UV seams cleanly).
  work.deleteAttribute('tangent');
  const welded = BufferGeometryUtils.mergeVertices(work, 1e-4);
  work.dispose();
  return welded;
}

export class ScrapFactory {
  constructor(renderer = null) {
    this.renderer = renderer;
    this.loader = new GLTFLoader();
    this.pool = new Map(); // spec.id -> pre-built reusable DeformableScrap instance!
    this.templateCache = new Map();
    this.loadingPromises = new Map();
  }

  _warmTextures(root, immediate = false) {
    if (!this.renderer || typeof this.renderer.initTexture !== 'function') return;
    const seen = new Set();
    const textures = [];
    root.traverse((child) => {
      if (!child.isMesh || !child.material) return;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        for (const val of Object.values(m)) {
          if (val && val.isTexture && !seen.has(val)) {
            seen.add(val);
            textures.push(val);
          }
        }
      }
    });
    if (immediate) {
      for (const tex of textures) {
        try {
          this.renderer.initTexture(tex);
        } catch {
          // ignore
        }
      }
      return;
    }
    let idx = 0;
    const uploadNext = () => {
      if (idx >= textures.length) return;
      try {
        this.renderer.initTexture(textures[idx]);
      } catch {
        // ignore if context lost
      }
      idx++;
      if (idx < textures.length) {
        requestAnimationFrame(uploadNext);
      }
    };
    if (textures.length > 0) requestAnimationFrame(uploadNext);
  }

  _prepareTemplate(templateRoot, spec) {
    const tmpGroup = new THREE.Group();
    tmpGroup.add(templateRoot);
    const [rx, ry, rz] = spec.initialRotation || [0, 0, 0];
    templateRoot.rotation.set(rx, ry, rz);
    templateRoot.updateMatrixWorld(true);

    const rawBox = new THREE.Box3().setFromObject(templateRoot);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001);
    let scale = spec.targetSize / maxDim;
    if (rawSize.y * scale > 0.68) scale = 0.68 / rawSize.y;
    if (rawSize.x * scale > 0.78) scale = Math.min(scale, 0.78 / rawSize.x);
    if (rawSize.z * scale > 0.64) scale = Math.min(scale, 0.64 / rawSize.z);
    templateRoot.scale.setScalar(scale);
    templateRoot.updateMatrixWorld(true);

    const restHeight = Math.max(0.18, rawSize.y * scale);
    const maxEdgeTarget = Math.max(IS_MOBILE ? 0.11 : 0.072, restHeight * (IS_MOBILE ? 0.21 : 0.145));
    const rootInv = tmpGroup.matrixWorld.clone().invert();

    templateRoot.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const toRoot = new THREE.Matrix4().multiplyMatrices(rootInv, child.matrixWorld);
      const prepared = ensureDeformationDensity(child.geometry, maxEdgeTarget, toRoot);
      if (prepared !== child.geometry) {
        child.geometry.dispose();
        child.geometry = prepared;
      }
      const count = child.geometry.getAttribute('position').count;
      if (!child.geometry.getAttribute('color')) {
        const colors = new Float32Array(count * 3);
        colors.fill(1.0);
        child.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      }
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        m.vertexColors = true;
        if (m.userData.baseRoughness === undefined) {
          m.userData.baseRoughness = m.roughness ?? 0.6;
        }
      }
    });

    tmpGroup.remove(templateRoot);
    templateRoot.rotation.set(0, 0, 0);
    templateRoot.scale.setScalar(1);
    templateRoot.position.set(0, 0, 0);
    templateRoot.updateMatrixWorld(true);

    this._warmTextures(templateRoot, true);
    return templateRoot;
  }

  /**
   * Preloads & builds every scrap item in small batches so the loading bar stays responsive
   * and all geometry, textures, and pool instances are 100% resident before gameplay starts!
   */
  async preloadAll(specs, onProgress) {
    const total = specs.length;
    let done = 0;
    const batchSize = 4;
    for (let i = 0; i < total; i += batchSize) {
      const batch = specs.slice(i, i + batchSize);
      await Promise.allSettled(
        batch.map((spec) =>
          this.preload(spec).finally(() => {
            done++;
            onProgress?.(done, total);
          })
        )
      );
      // Yield 1 frame between batches so mobile UI repaints smoothly
      await new Promise((r) => requestAnimationFrame(r));
    }
  }

  /**
   * Pre-compiles every pooled scrap item's WebGL shaders & uploads VBOs once during loading
   * so no item EVER causes a first-frame stutter when rolling onto the conveyor!
   */
  warmAll(renderer, scene, camera) {
    const tempGroup = new THREE.Group();
    tempGroup.position.set(0, -8, -2);
    tempGroup.scale.setScalar(0.001);
    const added = [];
    for (const inst of this.pool.values()) {
      if (!inst.root.parent) {
        tempGroup.add(inst.root);
        added.push(inst.root);
      }
    }
    scene.add(tempGroup);
    try {
      renderer.compile(scene, camera);
    } catch {
      // ignore
    }
    for (const r of added) {
      tempGroup.remove(r);
    }
    scene.remove(tempGroup);
  }

  async preload(spec) {
    if (this.pool.has(spec.id)) return this.pool.get(spec.id);
    if (this.loadingPromises.has(spec.id)) return this.loadingPromises.get(spec.id);

    const buildFromScene = (rawScene) => {
      const prepared = this._prepareTemplate(rawScene, spec);
      this.templateCache.set(spec.id, prepared);
      // Pre-build the ready-to-use DeformableScrap instance during background idle time
      // so spawnNextScrap() does ZERO Box3/clone/VBO allocation!
      const instance = new DeformableScrap(prepared, spec);
      this.pool.set(spec.id, instance);
      return instance;
    };

    if (spec.proceduralId) {
      return buildFromScene(createSpecialModel(spec.proceduralId));
    }

    const p = this.loader.loadAsync(spec.url).then((gltf) => {
      const inst = buildFromScene(gltf.scene);
      this.loadingPromises.delete(spec.id);
      return inst;
    });
    this.loadingPromises.set(spec.id, p);
    return p;
  }

  async createScrap(spec) {
    const pooled = await this.preload(spec);
    if (!pooled.inUse) {
      pooled.reset();
      pooled.inUse = true;
      return pooled;
    }
    // Fallback only if somehow the exact same spec is still on screen
    const fresh = new DeformableScrap(this.templateCache.get(spec.id), spec);
    fresh.inUse = true;
    fresh.isPooled = false;
    return fresh;
  }
}

export class DeformableScrap {
  constructor(templateScene, spec) {
    this.spec = spec;
    this.inUse = false;
    this.isPooled = true;
    this.root = new THREE.Group();
    this.root.name = `scrap_${spec.id}`;

    const model = templateScene.clone(true);
    this.joltGroup = new THREE.Group();
    this.modelWrapper = new THREE.Group();
    this.modelWrapper.add(model);
    this.joltGroup.add(this.modelWrapper);
    this.root.add(this.joltGroup);

    // Apply initial catalog rotation (random yaw is applied cleanly per-spawn in reset()!)
    const [rx, ry, rz] = spec.initialRotation || [0, 0, 0];
    this.modelWrapper.rotation.set(rx, ry, rz);
    this.root.updateMatrixWorld(true);

    // Measure and normalize size so item sits heroically on the anvil
    const rawBox = new THREE.Box3().setFromObject(this.modelWrapper);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001);
    let scale = spec.targetSize / maxDim;

    // Guard dimensions so tall or wide objects stay framed comfortably on mobile & desktop
    if (rawSize.y * scale > 0.68) scale = 0.68 / rawSize.y;
    if (rawSize.x * scale > 0.78) scale = Math.min(scale, 0.78 / rawSize.x);
    if (rawSize.z * scale > 0.64) scale = Math.min(scale, 0.64 / rawSize.z);

    this.modelWrapper.scale.setScalar(scale);
    this.root.updateMatrixWorld(true);

    // Center X/Z at 0 and sit bottom flush at Y = 0
    const scaledBox = new THREE.Box3().setFromObject(this.modelWrapper);
    const center = scaledBox.getCenter(new THREE.Vector3());
    this.modelWrapper.position.set(-center.x, -scaledBox.min.y, -center.z);
    this.root.updateMatrixWorld(true);

    const finalBox = new THREE.Box3().setFromObject(this.modelWrapper);
    this.restSize = finalBox.getSize(new THREE.Vector3());
    this.restHeight = Math.max(0.18, this.restSize.y);
    this.halfX = Math.max(0.14, this.restSize.x * 0.52);
    this.halfZ = Math.max(0.14, this.restSize.z * 0.52);
    this.footprintRadius = Math.hypot(this.halfX, this.halfZ);

    // Prepare every child mesh for continuous rest-space deformation
    // (subdivision & welding are already pre-baked on template, so spawn is instant!)
    this.meshEntries = [];
    this.raycastMeshes = [];
    const rootInv = this.root.matrixWorld.clone().invert();

    const meshes = [];
    this.modelWrapper.traverse((child) => {
      if (child.isMesh && child.geometry) {
        meshes.push(child);
      }
    });

    for (const mesh of meshes) {
      const toRoot = new THREE.Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld);
      const toLocal = toRoot.clone().invert();

      const preparedGeo = mesh.geometry.clone();
      const posAttr = preparedGeo.getAttribute('position');
      const norAttr = preparedGeo.getAttribute('normal');
      const count = posAttr.count;

      // Save original local positions & normals so reset() restores the mesh in <0.1ms with ZERO reallocation!
      const origLocalPos = new Float32Array(posAttr.array);
      const origLocalNor = norAttr ? new Float32Array(norAttr.array) : null;

      // Store rest positions in common scrap-root space (guarantees watertight seam-free deformation!)
      const rootRest = new Float32Array(count * 3);
      const tmp = new THREE.Vector3();
      for (let i = 0; i < count; i++) {
        tmp.fromBufferAttribute(posAttr, i).applyMatrix4(toRoot);
        rootRest[i * 3] = tmp.x;
        rootRest[i * 3 + 1] = tmp.y;
        rootRest[i * 3 + 2] = tmp.z;
      }

      // Ensure fresh white vertex color buffer for dynamic dent crease AO & scraped steel highlights
      const colors = new Float32Array(count * 3);
      colors.fill(1.0);
      preparedGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      mesh.geometry = preparedGeo;
      mesh.castShadow = true;
      mesh.receiveShadow = !IS_MOBILE;
      mesh.frustumCulled = false;

      // Clone material (sharing pre-warmed GPU textures!)
      const origMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const clonedMats = origMats.map((m) => {
        const cm = m.clone();
        cm.vertexColors = true;
        cm.userData.baseRoughness = m.userData.baseRoughness ?? cm.roughness ?? 0.6;
        return cm;
      });
      mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0];

      this.meshEntries.push({
        mesh,
        geometry: preparedGeo,
        materials: clonedMats,
        origLocalPos,
        origLocalNor,
        rootRest,
        toLocal,
        count,
      });
      this.raycastMeshes.push(mesh);
    }

    // 7x7 crush height-field grid (1.0 = full height, flatRatio = completely flattened)
    this.grid = new Float32Array(GRID_N * GRID_N).fill(1.0);
    this.stamps = [];
    this.noiseSeed = Math.random() * 50;
    this.crushProgress = 0;
    this.damageBudget = 0; // exact hit-count progress for heavyDuty items (5 normal / 2 heavy)
    this.isFlattened = false;
    this.hitCount = 0;

    // Impact squash-jolt physics spring (gives visceral weight on every strike!)
    this.joltY = 0;
    this.joltVelY = 0;
    this.joltScaleY = 1;
    this.joltScaleVelY = 0;
    this.joltRotX = 0;
    this.joltRotZ = 0;
    this.joltRotVelX = 0;
    this.joltRotVelZ = 0;
  }

  /**
   * Finds the world-space point on the tallest uncrushed region — used as a smart
   * forgiving target if the player taps near the scrap on a phone screen.
   */
  getTallestSpotWorld(outVec = new THREE.Vector3()) {
    let bestH = -1;
    let bestGx = Math.floor(GRID_N / 2);
    let bestGz = Math.floor(GRID_N / 2);
    for (let gz = 0; gz < GRID_N; gz++) {
      for (let gx = 0; gx < GRID_N; gx++) {
        const h = this.grid[gz * GRID_N + gx];
        if (h > bestH) {
          bestH = h;
          bestGx = gx;
          bestGz = gz;
        }
      }
    }
    const lx = ((bestGx / (GRID_N - 1)) * 2 - 1) * this.halfX * 0.72;
    const lz = ((bestGz / (GRID_N - 1)) * 2 - 1) * this.halfZ * 0.72;
    const ly = Math.max(0.05, bestH * this.restHeight * 0.92);
    outVec.set(lx, ly, lz);
    return this.root.localToWorld(outVec);
  }

  sampleGrid(x, z) {
    const u = THREE.MathUtils.clamp((x / this.halfX + 1) * 0.5, 0, 1) * (GRID_N - 1);
    const v = THREE.MathUtils.clamp((z / this.halfZ + 1) * 0.5, 0, 1) * (GRID_N - 1);
    const ix = Math.min(GRID_N - 2, Math.floor(u));
    const iz = Math.min(GRID_N - 2, Math.floor(v));
    const fx = u - ix;
    const fz = v - iz;

    const g00 = this.grid[iz * GRID_N + ix];
    const g10 = this.grid[iz * GRID_N + ix + 1];
    const g01 = this.grid[(iz + 1) * GRID_N + ix];
    const g11 = this.grid[(iz + 1) * GRID_N + ix + 1];

    const top = g00 + (g10 - g00) * fx;
    const bot = g01 + (g11 - g01) * fx;
    return top + (bot - top) * fz;
  }

  /**
   * Deforms the 3D scrap mesh permanently at the hammer strike point!
   * Supports exact hit-count budget for heavyDuty items (5 normal taps / 2 heavy charged slams),
   * and half-strength strikes when hit while still moving in (`isDelivering`).
   */
  applyStrike(worldHitPoint, rawPower = 1.0, { isDelivering = false } = {}) {
    this.hitCount++;
    const localHit = this.root.worldToLocal(worldHitPoint.clone());
    const hx = THREE.MathUtils.clamp(localHit.x, -this.halfX, this.halfX);
    const hz = THREE.MathUtils.clamp(localHit.z, -this.halfZ, this.halfZ);

    const flat = this.spec.flatRatio;
    const tough = this.spec.toughness;
    const power = isDelivering ? rawPower * 0.5 : rawPower;

    // Impact radius grows with charged slam power
    const hitRadius = this.footprintRadius * (0.52 + 0.18 * Math.min(power, 2.2));

    let localStrength = (0.44 * power) / tough;
    let globalStrength = (0.175 * power) / tough;
    let isFinal = false;

    if (this.spec.heavyDuty) {
      // Exact hit budget: 5 normal hits (0.20 each) or 2 heavy charged hits (0.50 each),
      // halved if struck mid-delivery before settling!
      const normalStep = 1.0 / (this.spec.requiredNormalHits || 5);
      const heavyStep = 1.0 / (this.spec.requiredHeavyHits || 2);
      const chargeT = THREE.MathUtils.clamp((rawPower - 1.24) / (1.68 - 1.24), 0, 1);
      const dmg = THREE.MathUtils.lerp(normalStep, heavyStep, chargeT) * (isDelivering ? 0.5 : 1.0);
      this.damageBudget = Math.min(1.0, this.damageBudget + dmg);

      // Scale visual denting cleanly so each hit caves in visibly in lockstep with damageBudget
      const span = 1.0 - flat;
      localStrength = dmg * span * 0.92;
      globalStrength = dmg * span * 0.62;
    }

    this.stamps.push({
      x: hx,
      z: hz,
      radius: hitRadius * 0.78,
      depth: Math.min(0.45, 0.16 * power),
      power,
    });
    const maxStamps = IS_MOBILE ? 5 : 8;
    if (this.stamps.length > maxStamps) this.stamps.shift();

    // Update 7x7 structural crush grid
    let sumH = 0;
    let maxH = 0;
    for (let gz = 0; gz < GRID_N; gz++) {
      const cz = ((gz / (GRID_N - 1)) * 2 - 1) * this.halfZ;
      for (let gx = 0; gx < GRID_N; gx++) {
        const cx = ((gx / (GRID_N - 1)) * 2 - 1) * this.halfX;
        const dist = Math.hypot(cx - hx, cz - hz);
        const normD = dist / Math.max(0.08, hitRadius);
        const falloff = Math.exp(-normD * normD * 1.35);
        const jitter = 0.92 + Math.random() * 0.16;

        const drop = (falloff * localStrength + globalStrength) * jitter;
        const idx = gz * GRID_N + gx;
        this.grid[idx] = Math.max(flat, this.grid[idx] - drop);

        sumH += this.grid[idx];
        if (this.grid[idx] > maxH) maxH = this.grid[idx];
      }
    }

    const avgH = sumH / (GRID_N * GRID_N);
    const gridProgress = THREE.MathUtils.clamp((1.0 - avgH) / (1.0 - flat), 0, 1);
    this.crushProgress = this.spec.heavyDuty ? this.damageBudget : gridProgress;

    const shouldFinish = this.spec.heavyDuty
      ? this.damageBudget >= 0.995
      : (gridProgress >= 0.80 || maxH <= flat + 0.17);

    if (!this.isFlattened && shouldFinish) {
      this.isFlattened = true;
      isFinal = true;
      this.crushProgress = 1.0;
      for (let i = 0; i < this.grid.length; i++) {
        this.grid[i] = flat * (0.85 + Math.random() * 0.24);
      }
    }

    // Recompute every vertex continuously from rest-space coords -> ZERO seam tears!
    this._rebuildVertices(hx, hz, hitRadius, power);

    // Trigger realistic micro impact hop & steel rattle (kept upright on anvil!)
    const clampedP = Math.min(2.2, power);
    this.joltScaleVelY = Math.max(-4.2, this.joltScaleVelY - 2.6 * clampedP);
    this.joltVelY = (0.28 + 0.14 * clampedP) * (isFinal ? 1.18 : 1.0);
    this.joltRotVelZ = THREE.MathUtils.clamp((-hx / this.halfX) * 0.95 * clampedP, -1.6, 1.6);
    this.joltRotVelX = THREE.MathUtils.clamp((hz / this.halfZ) * 0.85 * clampedP, -1.4, 1.4);

    return {
      crushProgress: this.crushProgress,
      isFinal,
      remainingHeight: avgH * this.restHeight,
    };
  }

  _rebuildVertices(lastHx, lastHz, lastRadius, lastPower) {
    const H0 = this.restHeight;
    const invH0 = 1.0 / H0;
    const flat = this.spec.flatRatio;
    const invSpan = 1.0 / Math.max(0.001, 1.0 - flat);
    const seed = this.noiseSeed;
    const stamps = this.stamps;
    const stampLen = stamps.length;
    const lastR2Inv = 1.0 / Math.max(0.002, lastRadius * lastRadius * 0.55);
    const lastPowerScale = Math.min(1.4, lastPower * 0.7);
    const halfX = this.halfX;
    const halfZ = this.halfZ;
    const grid = this.grid;
    const gridMax = GRID_N - 1;

    for (let eIdx = 0; eIdx < this.meshEntries.length; eIdx++) {
      const entry = this.meshEntries[eIdx];
      const { geometry, rootRest, toLocal, count, materials } = entry;
      const posAttr = geometry.getAttribute('position');
      const colAttr = geometry.getAttribute('color');
      const posArr = posAttr.array;
      const colArr = colAttr.array;

      // Inline 3x4 affine toLocal matrix elements for zero per-vertex Vector3 overhead
      const m = toLocal.elements;
      const m0 = m[0], m4 = m[4], m8 = m[8], m12 = m[12];
      const m1 = m[1], m5 = m[5], m9 = m[9], m13 = m[13];
      const m2 = m[2], m6 = m[6], m10 = m[10], m14 = m[14];

      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        const x0 = rootRest[i3];
        const y0 = rootRest[i3 + 1];
        const z0 = rootRest[i3 + 2];

        // Inlined bilinear grid sampling
        let u = (x0 / halfX + 1) * 0.5;
        let v = (z0 / halfZ + 1) * 0.5;
        if (u < 0) u = 0; else if (u > 1) u = 1;
        if (v < 0) v = 0; else if (v > 1) v = 1;
        const gu = u * gridMax;
        const gv = v * gridMax;
        const ix = gu >= gridMax ? gridMax - 1 : gu | 0;
        const iz = gv >= gridMax ? gridMax - 1 : gv | 0;
        const fx = gu - ix;
        const fz = gv - iz;
        const row0 = iz * GRID_N + ix;
        const row1 = row0 + GRID_N;
        const gTop = grid[row0] + (grid[row0 + 1] - grid[row0]) * fx;
        const gBot = grid[row1] + (grid[row1 + 1] - grid[row1]) * fx;
        const hFactor = gTop + (gBot - gTop) * fz;

        let crush = (1.0 - hFactor) * invSpan;
        if (crush < 0) crush = 0; else if (crush > 1) crush = 1;
        let yn = y0 * invH0;
        if (yn < 0) yn = 0; else if (yn > 1) yn = 1;

        // 1. Base vertical flattening
        let y = y0 * hFactor;

        // 2. Fast branchless polynomial hammer-face crater dents (zero Math.exp/sqrt per vertex!)
        let craterBoost = 0;
        let lateralPushX = 0;
        let lateralPushZ = 0;
        for (let s = 0; s < stampLen; s++) {
          const st = stamps[s];
          const dx = x0 - st.x;
          const dz = z0 - st.z;
          const d2 = dx * dx + dz * dz;
          const r2 = st.radius * st.radius * 1.65;
          if (d2 < r2) {
            const t = 1.0 - d2 / r2;
            const w = t * t;
            y -= w * st.depth * H0 * (0.28 + 0.72 * yn) * (0.55 + 0.45 * (1 - crush));
            craterBoost += w * 0.55;
            const push = w * (1 - w) * st.depth * 1.45 * (0.3 + 0.7 * yn);
            lateralPushX += dx * push;
            lateralPushZ += dz * push;
          }
        }

        // 3. Volume-conserving radial metal splay (flattening squeezes sheet metal outward!)
        const bulgeProfile = yn * (1.0 - yn) * 2.1 + yn * 0.48;
        const splay = 1.0 + crush * (0.24 + 0.16 * bulgeProfile);
        let x = x0 * splay + lateralPushX;
        let z = z0 * splay + lateralPushZ;

        // 4. Deterministic sheet-metal buckling & sharp folded crease ridges
        const f1 =
          Math.sin(x0 * 16.5 + y0 * 11.2 + z0 * 13.7 + seed) *
          Math.cos(z0 * 18.4 - x0 * 9.8 + seed * 0.7);
        const f2 = Math.abs(Math.sin(x0 * 29.0 - z0 * 25.5 + y0 * 17.5 + seed)) - 0.5;
        const buckleAmp = crush * H0 * (0.04 + 0.065 * yn);

        const invRad = 1.0 / (Math.sqrt(x0 * x0 + z0 * z0) + 0.001);
        x += x0 * invRad * f1 * buckleAmp * 0.85 + f2 * buckleAmp * 0.45;
        z += z0 * invRad * f1 * buckleAmp * 0.85 - f2 * buckleAmp * 0.45;
        y += f2 * buckleAmp * 0.55 * (0.25 + 0.75 * yn);

        const minSurfaceY = 0.007 + yn * 0.016;
        if (y < minSurfaceY) y = minSurfaceY;

        posArr[i3] = m0 * x + m4 * y + m8 * z + m12;
        posArr[i3 + 1] = m1 * x + m5 * y + m9 * z + m13;
        posArr[i3 + 2] = m2 * x + m6 * y + m10 * z + m14;

        // 5. Fast vertex-color crease AO + bare-metal scrape gleam
        const ldx = x0 - lastHx;
        const ldz = z0 - lastHz;
        const ldNorm = 1.0 - (ldx * ldx + ldz * ldz) * lastR2Inv;
        const freshHit = ldNorm > 0 ? ldNorm * ldNorm * lastPowerScale : 0;

        const shade = 1.0 - crush * 0.16 + f1 * crush * 0.12 - (craterBoost > 1.8 ? 0.22 : craterBoost * 0.12);
        let scrape = (freshHit * 0.22 + (f2 > 0.18 ? crush * 0.18 : 0)) * (0.3 + 0.7 * yn);
        if (scrape > 0.28) scrape = 0.28;

        let cr = shade + scrape * 1.05;
        let cg = shade + scrape * 1.02;
        let cb = shade + scrape * 1.08;
        colArr[i3] = cr < 0.52 ? 0.52 : (cr > 1.32 ? 1.32 : cr);
        colArr[i3 + 1] = cg < 0.50 ? 0.50 : (cg > 1.30 ? 1.30 : cg);
        colArr[i3 + 2] = cb < 0.48 ? 0.48 : (cb > 1.34 ? 1.34 : cb);
      }

      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      geometry.computeVertexNormals();

      for (const mat of materials) {
        const baseR = mat.userData.baseRoughness ?? 0.6;
        mat.roughness = THREE.MathUtils.lerp(baseR, Math.max(0.26, baseR * 0.72), this.crushProgress * 0.65);
      }
    }
  }

  update(dt) {
    // Substepped unconditionally-stable impact hop & rattle spring physics
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const subDt = dt / steps;
    const g = -18.0;
    const kScale = 280;
    const dScale = 26;
    const kRot = 220;
    const dRot = 24;

    for (let i = 0; i < steps; i++) {
      if (this.joltY > 0 || this.joltVelY > 0) {
        this.joltVelY += g * subDt;
        this.joltY += this.joltVelY * subDt;
        if (this.joltY <= 0) {
          this.joltY = 0;
          if (Math.abs(this.joltVelY) > 0.42) {
            this.joltVelY = -this.joltVelY * 0.22;
          } else {
            this.joltVelY = 0;
          }
        }
      }

      this.joltScaleVelY += (-kScale * (this.joltScaleY - 1.0) - dScale * this.joltScaleVelY) * subDt;
      this.joltScaleY = THREE.MathUtils.clamp(this.joltScaleY + this.joltScaleVelY * subDt, 0.82, 1.12);

      this.joltRotVelX += (-kRot * this.joltRotX - dRot * this.joltRotVelX) * subDt;
      this.joltRotVelZ += (-kRot * this.joltRotZ - dRot * this.joltRotVelZ) * subDt;
      this.joltRotX = THREE.MathUtils.clamp(this.joltRotX + this.joltRotVelX * subDt, -0.14, 0.14);
      this.joltRotZ = THREE.MathUtils.clamp(this.joltRotZ + this.joltRotVelZ * subDt, -0.16, 0.16);
    }

    // Apply impact hop & squash-rebound cleanly at bottom-center anchor (y = 0)
    this.joltGroup.scale.y = this.joltScaleY;
    this.joltGroup.position.y = this.joltY;
    this.joltGroup.rotation.x = this.joltRotX;
    this.joltGroup.rotation.z = this.joltRotZ;
  }

  reset() {
    // Restore original un-deformed vertices & normals in <0.1ms with zero GPU buffer re-creation!
    if (this.hitCount > 0) {
      for (const entry of this.meshEntries) {
        const { geometry, origLocalPos, origLocalNor, materials } = entry;
        const posAttr = geometry.getAttribute('position');
        posAttr.array.set(origLocalPos);
        posAttr.needsUpdate = true;

        const norAttr = geometry.getAttribute('normal');
        if (norAttr && origLocalNor) {
          norAttr.array.set(origLocalNor);
          norAttr.needsUpdate = true;
        }

        const colAttr = geometry.getAttribute('color');
        if (colAttr) {
          colAttr.array.fill(1.0);
          colAttr.needsUpdate = true;
        }

        for (const m of materials) {
          m.roughness = m.userData.baseRoughness ?? 0.6;
        }
      }
    }

    this.grid.fill(1.0);
    this.stamps.length = 0;
    this.noiseSeed = Math.random() * 50;
    this.crushProgress = 0;
    this.damageBudget = 0;
    this.isFlattened = false;
    this.hitCount = 0;

    this.joltY = 0;
    this.joltVelY = 0;
    this.joltScaleY = 1;
    this.joltScaleVelY = 0;
    this.joltRotX = 0;
    this.joltRotZ = 0;
    this.joltRotVelX = 0;
    this.joltRotVelZ = 0;

    this.root.rotation.set(0, (Math.random() - 0.5) * 0.44, 0);
    this.joltGroup.position.set(0, 0, 0);
    this.joltGroup.rotation.set(0, 0, 0);
    this.joltGroup.scale.set(1, 1, 1);
  }

  release() {
    this.inUse = false;
    if (!this.isPooled) {
      this.dispose();
    }
  }

  dispose() {
    for (const entry of this.meshEntries) {
      entry.geometry.dispose();
      for (const m of entry.materials) {
        m.dispose();
      }
    }
  }
}
