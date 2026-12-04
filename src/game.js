/**
 * LAUNDRY RUSH: LOST PHONE — Main 60 FPS 3D Game Engine
 * Uses ONLY real, PBR-textured .glb 3D models for clothes, phones, and room props.
 * Features Smooth First-Person (FPS) camera at standing eye height, clamped drag-to-look,
 * subtle breathing bob, touch swipe-to-fling controls, Find My Phone detector & upgrade dock.
 */

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { SoundEngine } from "./audio.js";
import {
  applyPhoneRarity,
  cloneWithUniqueMaterials,
  cloneSharedCloth,
  createCoinTexture,
  createWoodFloorTextures,
  decimateGeometry,
  extractInstancedMeshData,
  getRarityDef,
  normalizeModel,
  rollRarity,
  tintClothModel,
  updateRarityAnimation,
  capRendererPixelRatio,
} from "./pbr.js";
import { PhoneVault } from "./vault.js";

const SAVE_KEY = "laundry_rush_state_v1";

const FABRIC_PALETTE = [
  "#dc2626", "#0d9488", "#d97706", "#2563eb",
  "#16a34a", "#db2777", "#7c3aed", "#475569",
  "#ea580c", "#0891b2", "#be123c", "#65a30d",
];

const MODEL_SPECS = [
  { key: "sheen_cloth", path: "./models/sheen_cloth.glb", targetSize: 0.82, groundAlign: false, gridSteps: 22, castShadow: true },
  { key: "shirt", path: "./models/shirt.glb", targetSize: 0.78, groundAlign: false, gridSteps: 24, castShadow: true },
  { key: "clothes2", path: "./models/clothes2.glb", targetSize: 0.72, groundAlign: false, gridSteps: 22, castShadow: true },
  { key: "sneaker", path: "./models/sneaker.glb", targetSize: 0.48, groundAlign: false, gridSteps: 20, castShadow: false },
  { key: "sunglasses", path: "./models/sunglasses.glb", targetSize: 0.36, groundAlign: false, gridSteps: 18, castShadow: false },
  { key: "watch", path: "./models/watch.glb", targetSize: 0.28, groundAlign: false, gridSteps: 16, castShadow: false },
  { key: "chair", path: "./models/chair.glb", targetSize: 1.6, groundAlign: true, gridSteps: 28, castShadow: true },
  { key: "sofa", path: "./models/sofa.glb", targetSize: 3.3, groundAlign: true, gridSteps: 30, castShadow: true },
  { key: "lamp", path: "./models/lamp.glb", targetSize: 1.7, groundAlign: true, gridSteps: 26, castShadow: true },
  { key: "phone", path: "./models/phone.glb", targetSize: 0.56, groundAlign: false, gridSteps: 28, castShadow: true },
];

function formatCash(cents) {
  return `$${(Math.max(0, Math.round(cents)) / 100).toFixed(2)}`;
}

class LaundryRushGame {
  constructor() {
    this.canvas = document.getElementById("game-canvas");
    this.sound = new SoundEngine();

    this.dom = {
      loadingOverlay: document.getElementById("loading-overlay"),
      loadingBar: document.getElementById("loading-bar"),
      loadingDetail: document.getElementById("loading-detail"),
      hud: document.getElementById("hud"),
      hudRound: document.getElementById("hud-round"),
      hudPile: document.getElementById("hud-pile"),
      hudCash: document.getElementById("hud-cash"),
      signalPct: document.getElementById("signal-pct"),
      signalBar: document.getElementById("signal-bar"),
      centerBanner: document.getElementById("center-banner"),
      btnVault: document.getElementById("btn-vault"),
      btnSettings: document.getElementById("btn-settings"),
      btnMute: document.getElementById("btn-mute"),
      btnDetector: document.getElementById("btn-detector"),
      detectorRingFg: document.getElementById("detector-ring-fg"),
      detectorStatus: document.getElementById("detector-status"),
      // Dock
      toolTongs: document.getElementById("tool-tongs"),
      lvlTongs: document.getElementById("lvl-tongs"),
      subTongs: document.getElementById("sub-tongs"),
      buyTongs: document.getElementById("buy-tongs"),
      toolBlower: document.getElementById("tool-blower"),
      lvlBlower: document.getElementById("lvl-blower"),
      subBlower: document.getElementById("sub-blower"),
      buyBlower: document.getElementById("buy-blower"),
      holdBlower: document.getElementById("hold-blower"),
      toolSorter: document.getElementById("tool-sorter"),
      lvlSorter: document.getElementById("lvl-sorter"),
      subSorter: document.getElementById("sub-sorter"),
      buySorter: document.getElementById("buy-sorter"),
      toolDrone: document.getElementById("tool-drone"),
      lvlDrone: document.getElementById("lvl-drone"),
      subDrone: document.getElementById("sub-drone"),
      buyDrone: document.getElementById("buy-drone"),
      // Victory
      victoryModal: document.getElementById("victory-modal"),
      victoryBadge: document.getElementById("victory-badge"),
      victoryTitle: document.getElementById("victory-title"),
      victoryDesc: document.getElementById("victory-desc"),
      btnVictoryVault: document.getElementById("btn-victory-vault"),
      btnNextRound: document.getElementById("btn-next-round"),
      // Settings
      settingsModal: document.getElementById("settings-modal"),
      settingsClose: document.getElementById("settings-close"),
      importPhone: document.getElementById("import-phone-glb"),
      importCloth: document.getElementById("import-cloth-glb"),
      importStatus: document.getElementById("import-status"),
      btnReshuffle: document.getElementById("btn-reshuffle"),
      btnResetSave: document.getElementById("btn-reset-save"),
      manifestList: document.getElementById("manifest-list"),
    };

    this.vault = new PhoneVault({
      modalEl: document.getElementById("vault-modal"),
      canvasEl: document.getElementById("vault-canvas"),
      listEl: document.getElementById("vault-list"),
      titleEl: document.getElementById("vault-title"),
      metaEl: document.getElementById("vault-meta"),
      countEl: document.getElementById("vault-count"),
      closeBtn: document.getElementById("vault-close"),
    });

    this.state = this._loadState();
    this.models = {};
    this.instancedSources = {};
    this.instancedBatches = [];
    this.laundryItems = [];
    this.coins = [];
    this.sonarRings = [];
    this.confetti = null;
    this.windSystem = null;
    this.sorterAnimItems = [];
    this.shadowDirty = true;
    this.lastShadowRenderAt = 0;
    this.tempDummy = new THREE.Object3D();

    this.phoneEntity = null;
    this.phoneRarity = getRarityDef("common");
    this.phoneAnimatedMats = [];
    this.phoneAuraRing = null;
    this.phoneCoverage = 1.0;
    this.phoneFoundThisRound = false;
    this.customPhoneLabel = "Smartphone";

    this.detectorCooldown = 0;
    this.blowerActive = false;
    this.blowerModeToggle = false;
    this.sorterTimer = 0;
    this.dronePickTimer = 0;
    this.cameraZoomState = null;
    this.timeScale = 1.0;

    // Smooth First-Person (FPS) camera & touch swipe controls
    this.camPos = new THREE.Vector3(0, 1.65, 3.6); // Standing eye height
    this.camYaw = 0;
    this.camPitch = -0.22; // Looking down at pile

    this.pointer = {
      down: false,
      ndc: new THREE.Vector2(),
      prevX: 0,
      prevY: 0,
      currWorld: new THREE.Vector3(),
      prevWorld: new THREE.Vector3(),
      hasPrev: false,
      startTime: 0,
      movedDist: 0,
    };

    this.raycaster = new THREE.Raycaster();
    this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.55);
    this.clock = new THREE.Clock();

    this._initThree();
    this._bindUI();
    this._boot();
  }

  _loadState() {
    const defaults = {
      round: 1,
      cashCents: 0,
      tongsLvl: 1,
      blowerLvl: 0,
      sorterLvl: 0,
      droneLvl: 0,
    };
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return defaults;
      return { ...defaults, ...JSON.parse(raw) };
    } catch {
      return defaults;
    }
  }

  _saveState() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore storage errors
    }
  }

  _initThree() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    capRendererPixelRatio(this.renderer);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#161b26");
    this.scene.fog = new THREE.Fog("#161b26", 13, 24);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 45);
    this._updateCameraTransform(0);

    // Warm bedroom sunlight with cached shadows
    this.sunLight = new THREE.DirectionalLight("#ffe8c8", 2.45);
    this.sunLight.position.set(5.2, 8.2, 4.6);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(512, 512);
    this.sunLight.shadow.camera.near = 1.0;
    this.sunLight.shadow.camera.far = 20;
    this.sunLight.shadow.camera.left = -5.5;
    this.sunLight.shadow.camera.right = 5.5;
    this.sunLight.shadow.camera.top = 5.0;
    this.sunLight.shadow.camera.bottom = -5.0;
    this.sunLight.shadow.bias = -0.0008;
    this.scene.add(this.sunLight);

    // Soft ambient bedroom fill
    const hemi = new THREE.HemisphereLight("#fff1d6", "#1e293b", 0.52);
    this.scene.add(hemi);

    // Warm stained-glass lamp accent light
    this.lampLight = new THREE.PointLight("#ffb35c", 3.2, 9.5, 1.6);
    this.lampLight.position.set(-4.8, 1.55, -2.5);
    this.scene.add(this.lampLight);

    // Wooden bedroom floor (PlaneGeometry with procedural PBR oak plank maps, receives shadows)
    const woodTex = createWoodFloorTextures();
    const floorMat = new THREE.MeshStandardMaterial({
      map: woodTex.map,
      roughnessMap: woodTex.roughnessMap,
      bumpMap: woodTex.bumpMap,
      bumpScale: 0.015,
      roughness: 0.58,
      metalness: 0.04,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 14), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.matrixAutoUpdate = false;
    floor.updateMatrix();
    this.scene.add(floor);

    // Subtle bedroom walls
    const wallMat = new THREE.MeshStandardMaterial({
      color: "#2b3242",
      roughness: 0.9,
      metalness: 0.02,
    });
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(20, 7), wallMat);
    backWall.position.set(0, 3.5, -5.2);
    backWall.matrixAutoUpdate = false;
    backWall.updateMatrix();
    this.scene.add(backWall);

    const sideWallL = new THREE.Mesh(new THREE.PlaneGeometry(14, 7), wallMat);
    sideWallL.position.set(-8.2, 3.5, 0);
    sideWallL.rotation.y = Math.PI / 2;
    sideWallL.matrixAutoUpdate = false;
    sideWallL.updateMatrix();
    this.scene.add(sideWallL);

    const sideWallR = new THREE.Mesh(new THREE.PlaneGeometry(14, 7), wallMat);
    sideWallR.position.set(8.2, 3.5, 0);
    sideWallR.rotation.y = -Math.PI / 2;
    sideWallR.matrixAutoUpdate = false;
    sideWallR.updateMatrix();
    this.scene.add(sideWallR);

    // Groups
    this.propsGroup = new THREE.Group();
    this.pileGroup = new THREE.Group();
    this.coinGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();
    this.automationGroup = new THREE.Group();
    this.scene.add(this.propsGroup, this.pileGroup, this.coinGroup, this.fxGroup, this.automationGroup);

    this.coinTexture = createCoinTexture();
    this._buildWindParticles();
    this._buildAutomationVisuals();

    window.addEventListener("resize", () => this._onResize());
  }

  _updateCameraTransform(elapsed = 0) {
    // Breathing bob offset on Y
    const bob = Math.sin(elapsed * 2.1) * 0.02;
    const curPos = this.camPos.clone();
    curPos.y += bob;
    this.camera.position.copy(curPos);

    // Compute lookAt target from yaw & pitch
    const dir = new THREE.Vector3(
      Math.sin(this.camYaw) * Math.cos(this.camPitch),
      Math.sin(this.camPitch),
      -Math.cos(this.camYaw) * Math.cos(this.camPitch)
    );
    const target = curPos.clone().add(dir.multiplyScalar(5.0));
    this.camera.lookAt(target);
  }

  _onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    capRendererPixelRatio(this.renderer);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _buildWindParticles() {
    const count = 90;
    const positions = new Float32Array(count * 3);
    const velocities = [];
    for (let i = 0; i < count; i++) {
      positions[i * 3] = 999;
      positions[i * 3 + 1] = 999;
      positions[i * 3 + 2] = 999;
      velocities.push({ vx: 0, vy: 0, vz: 0, life: 0 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: "#bae6fd",
      size: 0.08,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.fxGroup.add(points);
    this.windSystem = { points, geo, velocities, cursor: 0 };
  }

  _emitWindParticles(origin) {
    if (!this.windSystem) return;
    const posAttr = this.windSystem.geo.getAttribute("position");
    const vels = this.windSystem.velocities;
    for (let n = 0; n < 4; n++) {
      const i = this.windSystem.cursor;
      this.windSystem.cursor = (i + 1) % vels.length;
      const angle = Math.random() * Math.PI * 2;
      const speed = 2.8 + Math.random() * 2.4;
      posAttr.setXYZ(i, origin.x + (Math.random() - 0.5) * 0.25, origin.y + 0.25, origin.z + (Math.random() - 0.5) * 0.25);
      vels[i].vx = Math.cos(angle) * speed;
      vels[i].vy = 0.6 + Math.random() * 1.4;
      vels[i].vz = Math.sin(angle) * speed;
      vels[i].life = 0.42;
    }
    posAttr.needsUpdate = true;
  }

  _buildAutomationVisuals() {
    this.sorterRig = new THREE.Group();
    this.sorterRig.position.set(-3.75, 0.02, 0.35);

    const beltCanvas = document.createElement("canvas");
    beltCanvas.width = 256;
    beltCanvas.height = 64;
    const bCtx = beltCanvas.getContext("2d");
    bCtx.fillStyle = "#1e293b";
    bCtx.fillRect(0, 0, 256, 64);
    bCtx.strokeStyle = "#38bdf8";
    bCtx.lineWidth = 6;
    for (let x = 16; x < 256; x += 48) {
      bCtx.beginPath();
      bCtx.moveTo(x - 10, 12);
      bCtx.lineTo(x + 8, 32);
      bCtx.lineTo(x - 10, 52);
      bCtx.stroke();
    }
    const beltTex = new THREE.CanvasTexture(beltCanvas);
    beltTex.wrapS = THREE.RepeatWrapping;
    beltTex.wrapT = THREE.ClampToEdgeWrapping;
    beltTex.repeat.set(3, 1);
    beltTex.colorSpace = THREE.SRGBColorSpace;
    this.beltTex = beltTex;

    const beltMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.72),
      new THREE.MeshStandardMaterial({
        map: beltTex,
        roughness: 0.45,
        metalness: 0.4,
      })
    );
    beltMesh.rotation.x = -Math.PI / 2;
    beltMesh.receiveShadow = true;
    this.sorterRig.add(beltMesh);

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.035, 12, 36),
      new THREE.MeshStandardMaterial({
        color: "#38bdf8",
        metalness: 0.9,
        roughness: 0.15,
        emissive: "#0284c7",
        emissiveIntensity: 0.6,
      })
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0.65, 0.45, 0);
    this.sorterRig.add(halo);
    this.sorterHalo = halo;

    this.sorterRig.visible = false;
    this.automationGroup.add(this.sorterRig);

    this.droneRig = new THREE.Group();
    const bodyRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.038, 12, 32),
      new THREE.MeshStandardMaterial({
        color: "#e2e8f0",
        metalness: 0.88,
        roughness: 0.2,
      })
    );
    bodyRing.rotation.x = Math.PI / 2;
    this.droneRig.add(bodyRing);

    const coreRing = new THREE.Mesh(
      new THREE.RingGeometry(0.06, 0.14, 24),
      new THREE.MeshBasicMaterial({ color: "#34d399", side: THREE.DoubleSide })
    );
    coreRing.rotation.x = -Math.PI / 2;
    this.droneRig.add(coreRing);

    this.droneRotors = [];
    const offsets = [
      [-0.28, -0.28],
      [0.28, -0.28],
      [-0.28, 0.28],
      [0.28, 0.28],
    ];
    offsets.forEach(([ox, oz]) => {
      const rotor = new THREE.Mesh(
        new THREE.RingGeometry(0.04, 0.14, 16),
        new THREE.MeshBasicMaterial({
          color: "#38bdf8",
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.72,
        })
      );
      rotor.rotation.x = -Math.PI / 2;
      rotor.position.set(ox, 0.03, oz);
      this.droneRig.add(rotor);
      this.droneRotors.push(rotor);
    });

    this.droneRig.position.set(0, 2.2, 0);
    this.droneRig.visible = false;
    this.automationGroup.add(this.droneRig);
  }

  async _boot() {
    const loader = new GLTFLoader();
    const total = MODEL_SPECS.length;
    let done = 0;

    for (const spec of MODEL_SPECS) {
      this.dom.loadingDetail.textContent = `Loading & optimizing ${spec.path}…`;
      try {
        const gltf = await loader.loadAsync(spec.path);
        const norm = normalizeModel(gltf, spec.targetSize, {
          groundAlign: spec.groundAlign,
          castShadow: spec.castShadow,
          receiveShadow: spec.targetSize > 0.55,
          gridSteps: spec.gridSteps,
        });
        this.models[spec.key] = norm;
        if (spec.key === "sheen_cloth" || spec.key === "shirt" || spec.key === "clothes2") {
          const instData = extractInstancedMeshData(norm);
          if (instData) this.instancedSources[spec.key] = instData;
        }
      } catch (err) {
        console.error(`Failed loading ${spec.path}:`, err);
      }
      done += 1;
      this.dom.loadingBar.style.width = `${Math.round((done / total) * 100)}%`;
    }

    this._loadManifestInfo();
    this._furnishBedroom();

    if (this.models.phone) {
      this.vault.setBasePhoneModel(this.models.phone);
    }
    this.vault.updateCountBadge();

    this._setupRound();
    this._updateDockUI();

    this.dom.loadingOverlay.classList.add("hidden");
    this.dom.hud.classList.remove("hidden");

    this._animate();
  }

  async _loadManifestInfo() {
    try {
      const res = await fetch("./models/manifest.json");
      if (!res.ok) return;
      const manifest = await res.json();
      const lines = Object.entries(manifest.models || {}).map(([name, info]) => {
        const kb = ((info.bytes || 0) / 1024).toFixed(1);
        return `• ${name} (${kb} KB) — ${info.status}`;
      });
      this.dom.manifestList.innerHTML = lines.join("<br>") || "No manifest entries.";
      if (manifest.phone_source?.startsWith("backup_hero_relic:")) {
        this.customPhoneLabel = manifest.phone_source.split(":")[1].replace(".glb", "");
      }
    } catch {
      this.dom.manifestList.textContent = "Manifest loaded locally.";
    }
  }

  _furnishBedroom() {
    while (this.propsGroup.children.length > 0) {
      this.propsGroup.remove(this.propsGroup.children[0]);
    }

    const placeStaticProp = (model, pos, rotY) => {
      if (!model) return;
      const prop = model.clone(true);
      prop.position.copy(pos);
      prop.rotation.y = rotY;
      prop.traverse((o) => {
        o.matrixAutoUpdate = false;
        o.updateMatrix();
      });
      prop.updateMatrixWorld(true);
      this.propsGroup.add(prop);
    };

    placeStaticProp(this.models.sofa, new THREE.Vector3(-3.9, 0, -2.55), 0.42);
    placeStaticProp(this.models.chair, new THREE.Vector3(4.15, 0, -1.2), -0.88);
    if (this.models.lamp) {
      placeStaticProp(this.models.lamp, new THREE.Vector3(-5.4, 0, -3.15), 0.35);
      this.lampLight.position.set(-5.3, 1.5, -3.0);
    }
  }

  _clearRoundObjects() {
    for (const batch of this.instancedBatches) {
      this.pileGroup.remove(batch.instMesh);
      batch.instMesh.dispose();
    }
    this.instancedBatches = [];

    for (const item of this.laundryItems) {
      if (item.mesh) this.pileGroup.remove(item.mesh);
    }
    this.laundryItems = [];

    for (const anim of this.sorterAnimItems) {
      if (anim.tempMesh) this.pileGroup.remove(anim.tempMesh);
    }
    this.sorterAnimItems = [];

    for (const c of this.coins) {
      this.coinGroup.remove(c.mesh);
    }
    this.coins = [];

    if (this.phoneEntity) {
      this.pileGroup.remove(this.phoneEntity.mesh);
      this.phoneEntity = null;
    }
    if (this.phoneAuraRing) {
      this.fxGroup.remove(this.phoneAuraRing);
      this.phoneAuraRing = null;
    }
    this.phoneAnimatedMats = [];
    this.phoneFoundThisRound = false;
    this.cameraZoomState = null;
    this.timeScale = 1.0;
    this.shadowDirty = true;
    this.camYaw = 0;
    this.camPitch = -0.22;
    this._updateCameraTransform(0);
    this.dom.centerBanner.classList.add("hidden");
    this.dom.victoryModal.classList.add("hidden");
  }

  _syncInstancedItem(item) {
    if (!item.batch) return;
    const d = this.tempDummy;
    d.position.copy(item.pos);
    d.rotation.copy(item.rot);
    d.scale.setScalar(item.hidden ? 0 : item.scale);
    d.updateMatrix();
    item.batch.instMesh.setMatrixAt(item.instanceIdx, d.matrix);
    item.batch.dirty = true;
  }

  _setupRound() {
    this._clearRoundObjects();

    this.phoneRarity = rollRarity(this.state.round);
    const phoneBase = this.models.phone || this.models.watch || this.models.sheen_cloth;
    const phoneMesh = cloneWithUniqueMaterials(phoneBase);
    this.phoneAnimatedMats = applyPhoneRarity(phoneMesh, this.phoneRarity.key);

    const pAngle = Math.random() * Math.PI * 2;
    const pRadius = 0.2 + Math.random() * 0.72;
    const phonePos = new THREE.Vector3(
      Math.cos(pAngle) * pRadius,
      0.16,
      Math.sin(pAngle) * pRadius * 0.8
    );
    phoneMesh.position.copy(phonePos);
    phoneMesh.rotation.set(
      (Math.random() - 0.5) * 0.45,
      Math.random() * Math.PI * 2,
      (Math.random() - 0.5) * 0.45
    );
    this.pileGroup.add(phoneMesh);

    this.phoneEntity = {
      mesh: phoneMesh,
      pos: phonePos,
      radius: 0.34,
    };

    if (this.phoneRarity.key === "mythic") {
      const aura = new THREE.Mesh(
        new THREE.RingGeometry(0.28, 0.4, 32),
        new THREE.MeshBasicMaterial({
          color: "#ec4899",
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.55,
        })
      );
      aura.rotation.x = -Math.PI / 2;
      aura.position.set(phonePos.x, 0.04, phonePos.z);
      this.fxGroup.add(aura);
      this.phoneAuraRing = aura;
    }

    const spawnPlan = [];
    for (let i = 0; i < 36; i++) spawnPlan.push("sheen_cloth");
    for (let i = 0; i < 24; i++) spawnPlan.push("shirt");
    for (let i = 0; i < 14; i++) spawnPlan.push("clothes2");
    for (let i = 0; i < 5; i++) spawnPlan.push("sneaker");
    for (let i = 0; i < 3; i++) spawnPlan.push("sunglasses");
    for (let i = 0; i < 2; i++) spawnPlan.push("watch");

    for (let i = spawnPlan.length - 1; i > 0; i--) {
      const j = (i * 17 + this.state.round * 13) % (i + 1);
      [spawnPlan[i], spawnPlan[j]] = [spawnPlan[j], spawnPlan[i]];
    }

    const batchMap = {};
    const counts = {};
    for (const k of spawnPlan) counts[k] = (counts[k] || 0) + 1;

    for (const key of ["sheen_cloth", "shirt", "clothes2"]) {
      const src = this.instancedSources[key];
      const count = counts[key] || 0;
      if (src && count > 0) {
        const instMesh = new THREE.InstancedMesh(src.geometry, src.material, count);
        instMesh.castShadow = true;
        instMesh.receiveShadow = true;
        instMesh.frustumCulled = false;
        this.pileGroup.add(instMesh);
        const batch = { key, instMesh, nextIdx: 0, dirty: true, size: src.normalizedSize };
        this.instancedBatches.push(batch);
        batchMap[key] = batch;
      }
    }

    const totalPieces = spawnPlan.length;
    const tintColor = new THREE.Color();

    for (let i = 0; i < totalPieces; i++) {
      const key = spawnPlan[i];
      const isFabric = key === "sheen_cloth" || key === "shirt" || key === "clothes2";

      const layerRatio = i / totalPieces;
      const maxR = 2.45 * (1 - layerRatio * 0.52);
      const angle = i * 2.39996 + Math.random() * 0.45;
      const r = Math.sqrt(Math.random()) * maxR;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r * 0.85;
      const moundHeight = 0.22 + layerRatio * 1.18 + Math.max(0, 1 - r / 2.4) * 0.32;

      const sizeScale = 0.88 + Math.random() * 0.28;
      const pos = new THREE.Vector3(x, moundHeight, z);
      const rot = new THREE.Euler(
        (Math.random() - 0.5) * 1.4,
        Math.random() * Math.PI * 2,
        (Math.random() - 0.5) * 1.4
      );

      const batch = batchMap[key];
      if (batch) {
        const idx = batch.nextIdx++;
        const hex = FABRIC_PALETTE[(i * 7 + this.state.round) % FABRIC_PALETTE.length];
        tintColor.set(hex).lerp(new THREE.Color("#ffffff"), 0.22);
        batch.instMesh.setColorAt(idx, tintColor);

        const normSize = batch.size || new THREE.Vector3(0.5, 0.3, 0.5);
        const halfH = Math.max(0.08, normSize.y * sizeScale * 0.32);

        const item = {
          key,
          batch,
          instanceIdx: idx,
          mesh: null,
          pos,
          rot,
          scale: sizeScale,
          hidden: false,
          vel: new THREE.Vector3(),
          angVel: new THREE.Vector3(),
          halfH,
          radius: Math.max(0.24, normSize.length() * sizeScale * 0.28),
          weight: 0.45,
          inPile: true,
          sleeping: true,
          beingSorted: false,
        };
        this._syncInstancedItem(item);
        this.laundryItems.push(item);
      } else {
        const base = this.models[key] || this.models.sheen_cloth;
        if (!base) continue;
        // Share geometries and materials across cloned clothes
        const mesh = cloneSharedCloth(base);
        mesh.scale.setScalar(sizeScale);
        mesh.position.copy(pos);
        mesh.rotation.copy(rot);
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        this.pileGroup.add(mesh);

        const normSize = base.userData.normalizedSize || new THREE.Vector3(0.45, 0.25, 0.45);
        const halfH = Math.max(0.08, normSize.y * sizeScale * 0.32);

        this.laundryItems.push({
          key,
          batch: null,
          instanceIdx: -1,
          mesh,
          pos: mesh.position,
          rot: mesh.rotation,
          scale: sizeScale,
          hidden: false,
          vel: new THREE.Vector3(),
          angVel: new THREE.Vector3(),
          halfH,
          radius: Math.max(0.24, normSize.length() * sizeScale * 0.28),
          weight: isFabric ? 0.45 : 0.75,
          inPile: true,
          sleeping: true,
          beingSorted: false,
        });
      }
    }

    for (const batch of this.instancedBatches) {
      batch.instMesh.instanceMatrix.needsUpdate = true;
      if (batch.instMesh.instanceColor) batch.instMesh.instanceColor.needsUpdate = true;
      batch.dirty = false;
    }

    const coinGeo = new THREE.CircleGeometry(0.14, 20);
    const coinRimGeo = new THREE.RingGeometry(0.125, 0.148, 20);
    const coinMat = new THREE.MeshStandardMaterial({
      map: this.coinTexture,
      color: "#fde047",
      metalness: 0.92,
      roughness: 0.16,
      side: THREE.DoubleSide,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: "#f59e0b",
      metalness: 0.95,
      roughness: 0.12,
      side: THREE.DoubleSide,
    });
    const coinValues = [25, 25, 50, 50, 100, 250];
    for (let c = 0; c < 14; c++) {
      const group = new THREE.Group();
      const face = new THREE.Mesh(coinGeo, coinMat);
      face.rotation.x = -Math.PI / 2;
      const rim = new THREE.Mesh(coinRimGeo, rimMat);
      rim.rotation.x = -Math.PI / 2;
      rim.position.y = 0.002;
      group.add(face, rim);

      const angle = Math.random() * Math.PI * 2;
      const dist = 0.45 + Math.random() * 1.65;
      group.position.set(Math.cos(angle) * dist, 0.12, Math.sin(angle) * dist * 0.82);
      this.coinGroup.add(group);

      this.coins.push({
        mesh: group,
        pos: group.position,
        cents: coinValues[c % coinValues.length],
        collected: false,
        popping: false,
        velY: 0,
      });
    }

    this.shadowDirty = true;
    this._updateSignalMeter();
    this._updateHUD();
  }

  _bindUI() {
    this.canvas.addEventListener("pointerdown", (e) => this._onPointerDown(e));
    window.addEventListener("pointermove", (e) => this._onPointerMove(e));
    window.addEventListener("pointerup", () => this._onPointerUp());
    window.addEventListener("pointercancel", () => this._onPointerUp());

    this.dom.btnMute.addEventListener("click", () => {
      this.sound.setMuted(!this.sound.muted);
      this.dom.btnMute.textContent = this.sound.muted ? "🔇" : "🔊";
    });
    this.dom.btnVault.addEventListener("click", () => {
      this.sound.unlock();
      this.vault.open(0);
    });
    this.dom.btnSettings.addEventListener("click", () => {
      this.sound.unlock();
      this.dom.settingsModal.classList.remove("hidden");
    });
    this.dom.settingsClose.addEventListener("click", () => {
      this.dom.settingsModal.classList.add("hidden");
    });
    this.dom.settingsModal.addEventListener("click", (e) => {
      if (e.target === this.dom.settingsModal) this.dom.settingsModal.classList.add("hidden");
    });

    this.dom.btnDetector.addEventListener("click", () => this._triggerDetector());

    this.dom.btnNextRound.addEventListener("click", () => {
      this.state.round += 1;
      this._saveState();
      this._setupRound();
    });
    this.dom.btnVictoryVault.addEventListener("click", () => {
      this.dom.victoryModal.classList.add("hidden");
      this.vault.open(0);
    });

    this.dom.buyTongs.addEventListener("click", () => this._buyUpgrade("tongs"));
    this.dom.buyBlower.addEventListener("click", () => this._buyUpgrade("blower"));
    this.dom.buySorter.addEventListener("click", () => this._buyUpgrade("sorter"));
    this.dom.buyDrone.addEventListener("click", () => this._buyUpgrade("drone"));

    const startHoldBlower = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.state.blowerLvl <= 0) return;
      this.blowerActive = true;
      this.dom.holdBlower.classList.add("on");
      this.sound.startHairdryer();
    };
    const stopHoldBlower = () => {
      this.blowerActive = false;
      this.dom.holdBlower.classList.remove("on");
      if (!this.blowerModeToggle || !this.pointer.down) {
        this.sound.stopHairdryer();
      }
    };
    this.dom.holdBlower.addEventListener("pointerdown", startHoldBlower);
    window.addEventListener("pointerup", stopHoldBlower);
    window.addEventListener("pointercancel", stopHoldBlower);

    this.dom.toolTongs.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      this.blowerModeToggle = false;
      this.dom.toolTongs.classList.add("active-tool");
      this.dom.toolBlower.classList.remove("active-tool");
      this.sound.stopHairdryer();
    });
    this.dom.toolBlower.addEventListener("click", (e) => {
      if (e.target.closest("button") || this.state.blowerLvl <= 0) return;
      this.blowerModeToggle = !this.blowerModeToggle;
      this.dom.toolBlower.classList.toggle("active-tool", this.blowerModeToggle);
      this.dom.toolTongs.classList.toggle("active-tool", !this.blowerModeToggle);
      if (!this.blowerModeToggle) this.sound.stopHairdryer();
    });

    this.dom.btnReshuffle.addEventListener("click", () => {
      this.dom.settingsModal.classList.add("hidden");
      this._setupRound();
    });
    this.dom.btnResetSave.addEventListener("click", () => {
      localStorage.removeItem(SAVE_KEY);
      localStorage.removeItem("laundry_rush_vault_v1");
      location.reload();
    });

    this.dom.importPhone.addEventListener("change", (e) => this._handleCustomGlbImport(e, "phone"));
    this.dom.importCloth.addEventListener("change", (e) => this._handleCustomGlbImport(e, "cloth"));
  }

  async _handleCustomGlbImport(event, targetType) {
    const file = event.target.files?.[0];
    if (!file) return;
    this.dom.importStatus.textContent = `Loading ${file.name}…`;

    const url = URL.createObjectURL(file);
    const loader = new GLTFLoader();
    try {
      const gltf = await loader.loadAsync(url);
      if (targetType === "phone") {
        const norm = normalizeModel(gltf, 0.56, { groundAlign: false });
        this.models.phone = norm;
        this.customPhoneLabel = file.name;
        this.vault.setBasePhoneModel(norm);
        this.dom.importStatus.textContent = `Loaded custom phone "${file.name}"! Reshuffling round…`;
        this._setupRound();
      } else {
        const norm = normalizeModel(gltf, 0.78, { groundAlign: false, gridSteps: 22 });
        this.models.shirt = norm;
        this.models.clothes2 = norm;
        const instData = extractInstancedMeshData(norm);
        if (instData) {
          this.instancedSources.shirt = instData;
          this.instancedSources.clothes2 = instData;
        } else {
          delete this.instancedSources.shirt;
          delete this.instancedSources.clothes2;
        }
        this.dom.importStatus.textContent = `Loaded custom cloth "${file.name}" into the pile!`;
        this._setupRound();
      }
    } catch (err) {
      this.dom.importStatus.textContent = `Failed to load .glb: ${err.message || err}`;
    } finally {
      URL.revokeObjectURL(url);
      event.target.value = "";
    }
  }

  _getUpgradeCost(kind) {
    if (kind === "tongs") return 150 * Math.pow(2, this.state.tongsLvl - 1);
    if (kind === "blower") return this.state.blowerLvl === 0 ? 300 : 350 * Math.pow(2, this.state.blowerLvl);
    if (kind === "sorter") return this.state.sorterLvl === 0 ? 600 : 700 * Math.pow(2, this.state.sorterLvl);
    if (kind === "drone") return this.state.droneLvl === 0 ? 1000 : 1100 * Math.pow(2, this.state.droneLvl);
    return 999999;
  }

  _buyUpgrade(kind) {
    this.sound.unlock();
    const cost = this._getUpgradeCost(kind);
    if (this.state.cashCents < cost) return;

    this.state.cashCents -= cost;
    if (kind === "tongs") this.state.tongsLvl += 1;
    if (kind === "blower") this.state.blowerLvl += 1;
    if (kind === "sorter") this.state.sorterLvl += 1;
    if (kind === "drone") this.state.droneLvl += 1;

    this.sound.playCoin();
    this._saveState();
    this._updateHUD();
    this._updateDockUI();
  }

  _updateDockUI() {
    const cash = this.state.cashCents;

    const tongsCost = this._getUpgradeCost("tongs");
    const radiusMult = (1 + (this.state.tongsLvl - 1) * 0.35).toFixed(2);
    this.dom.lvlTongs.textContent = `Lv ${this.state.tongsLvl}`;
    this.dom.subTongs.textContent = `Radius ${radiusMult}x`;
    this.dom.buyTongs.textContent = `Upgrade ${formatCash(tongsCost)}`;
    this.dom.buyTongs.disabled = cash < tongsCost;

    const blowerCost = this._getUpgradeCost("blower");
    this.dom.lvlBlower.textContent = this.state.blowerLvl > 0 ? `Lv ${this.state.blowerLvl}` : "Locked";
    this.dom.buyBlower.textContent = `${this.state.blowerLvl > 0 ? "Up" : "Buy"} ${formatCash(blowerCost)}`;
    this.dom.buyBlower.disabled = cash < blowerCost;
    if (this.state.blowerLvl > 0) {
      this.dom.holdBlower.classList.remove("hidden");
      this.dom.subBlower.textContent = `Power ${(1 + this.state.blowerLvl * 0.3).toFixed(1)}x`;
    }

    const sorterCost = this._getUpgradeCost("sorter");
    this.dom.lvlSorter.textContent = this.state.sorterLvl > 0 ? `Lv ${this.state.sorterLvl}` : "Locked";
    this.dom.buySorter.textContent = `${this.state.sorterLvl > 0 ? "Up" : "Buy"} ${formatCash(sorterCost)}`;
    this.dom.buySorter.disabled = cash < sorterCost;
    this.sorterRig.visible = this.state.sorterLvl > 0;
    if (this.state.sorterLvl > 0) {
      this.dom.toolSorter.classList.add("active-tool");
      const interval = Math.max(0.65, 2.4 - (this.state.sorterLvl - 1) * 0.35).toFixed(1);
      this.dom.subSorter.textContent = `1 item / ${interval}s`;
    }

    const droneCost = this._getUpgradeCost("drone");
    this.dom.lvlDrone.textContent = this.state.droneLvl > 0 ? `Lv ${this.state.droneLvl}` : "Locked";
    this.dom.buyDrone.textContent = `${this.state.droneLvl > 0 ? "Up" : "Buy"} ${formatCash(droneCost)}`;
    this.dom.buyDrone.disabled = cash < droneCost;
    this.droneRig.visible = this.state.droneLvl > 0;
    if (this.state.droneLvl > 0) {
      this.dom.toolDrone.classList.add("active-tool");
      this.dom.subDrone.textContent = `Speed ${(1 + (this.state.droneLvl - 1) * 0.35).toFixed(1)}x`;
    }
  }

  _updateHUD() {
    this.dom.hudRound.textContent = String(this.state.round);
    const inPileCount = this.laundryItems.filter((it) => it.inPile).length;
    this.dom.hudPile.textContent = String(inPileCount);
    this.dom.hudCash.textContent = formatCash(this.state.cashCents);
  }

  _updatePointerWorld(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer.ndc, this.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.dragPlane, hit)) {
      this.pointer.currWorld.copy(hit);
      return true;
    }
    return false;
  }

  _onPointerDown(e) {
    this.sound.unlock();
    if (this.phoneFoundThisRound) return;

    this.pointer.down = true;
    this.pointer.startTime = performance.now();
    this.pointer.movedDist = 0;
    this.pointer.prevX = e.clientX;
    this.pointer.prevY = e.clientY;

    this._updatePointerWorld(e);
    this.pointer.prevWorld.copy(this.pointer.currWorld);
    this.pointer.hasPrev = true;

    this.raycaster.setFromCamera(this.pointer.ndc, this.camera);

    const coinMeshes = this.coins.filter((c) => !c.collected).map((c) => c.mesh);
    if (coinMeshes.length > 0) {
      const coinHits = this.raycaster.intersectObjects(coinMeshes, true);
      if (coinHits.length > 0) {
        const hitRoot = this._findCoinFromChild(coinHits[0].object);
        if (hitRoot) {
          this._collectCoin(hitRoot);
          return;
        }
      }
    }

    if (this.phoneEntity && this._isPhoneHitOrUncovered()) {
      this._recoverPhone();
      return;
    }

    if (this.blowerModeToggle && this.state.blowerLvl > 0) {
      this.sound.startHairdryer();
    }
  }

  _isPhoneHitOrUncovered() {
    if (!this.phoneEntity) return false;
    this.raycaster.setFromCamera(this.pointer.ndc, this.camera);
    const phoneHits = this.raycaster.intersectObject(this.phoneEntity.mesh, true);
    if (phoneHits.length === 0) return false;
    if (this.phoneCoverage <= 0.45) return true;
    const clothHits = this.raycaster.intersectObjects(this.pileGroup.children, true);
    if (clothHits.length === 0) return true;
    let cur = clothHits[0].object;
    while (cur) {
      if (cur === this.phoneEntity.mesh) return true;
      cur = cur.parent;
    }
    return false;
  }

  _onPointerMove(e) {
    if (!this.pointer.down || this.phoneFoundThisRound) return;

    const dx = e.clientX - this.pointer.prevX;
    const dy = e.clientY - this.pointer.prevY;
    this.pointer.prevX = e.clientX;
    this.pointer.prevY = e.clientY;

    // Smooth clamped drag-to-look angles
    this.camYaw -= dx * 0.005;
    this.camPitch -= dy * 0.005;
    this.camPitch = Math.max(-0.65, Math.min(0.25, this.camPitch));
    this.camYaw = Math.max(-0.75, Math.min(0.75, this.camYaw));
    this._updateCameraTransform(this.clock.elapsedTime);

    if (!this._updatePointerWorld(e)) return;

    if (!this.pointer.hasPrev) {
      this.pointer.prevWorld.copy(this.pointer.currWorld);
      this.pointer.hasPrev = true;
      return;
    }

    const delta = new THREE.Vector3().subVectors(this.pointer.currWorld, this.pointer.prevWorld);
    const dist = delta.length();
    this.pointer.movedDist += dist;

    if (dist > 0.02) {
      this._flingNearPointer(this.pointer.currWorld, delta);
      this.pointer.prevWorld.copy(this.pointer.currWorld);
    }
  }

  _onPointerUp() {
    if (this.pointer.down && !this.phoneFoundThisRound && this.pointer.movedDist < 0.18) {
      if (this._isPhoneHitOrUncovered()) {
        this._recoverPhone();
      }
    }
    this.pointer.down = false;
    this.pointer.hasPrev = false;
    if (!this.blowerActive) {
      this.sound.stopHairdryer();
    }
  }

  _findCoinFromChild(obj) {
    let cur = obj;
    while (cur) {
      const found = this.coins.find((c) => c.mesh === cur && !c.collected);
      if (found) return found;
      cur = cur.parent;
    }
    return null;
  }

  _collectCoin(coin) {
    if (coin.collected) return;
    coin.collected = true;
    coin.popping = true;
    coin.velY = 3.8;
    this.state.cashCents += coin.cents;
    this.sound.playCoin();
    this._saveState();
    this._updateHUD();
    this._updateDockUI();
  }

  _flingNearPointer(worldPos, dragDelta) {
    const grabRadius = 0.72 * (1 + (this.state.tongsLvl - 1) * 0.35);
    const dir = dragDelta.clone();
    dir.y = 0;
    const speed = Math.min(dir.length * 24, 9.5);
    if (dir.lengthSq() > 1e-6) dir.normalize();

    let hitAny = false;
    for (const item of this.laundryItems) {
      if (item.beingSorted) continue;
      const dx = item.pos.x - worldPos.x;
      const dz = item.pos.z - worldPos.z;
      const distSq = dx * dx + dz * dz;
      if (distSq <= grabRadius * grabRadius) {
        hitAny = true;
        const dist = Math.max(0.05, Math.sqrt(distSq));
        const pushOutX = dx / dist;
        const pushOutZ = dz / dist;

        const force = (0.7 + Math.random() * 0.55) * (speed * 0.65 + 2.6);
        item.vel.x = dir.x * force * 0.72 + pushOutX * force * 0.52;
        item.vel.z = dir.z * force * 0.72 + pushOutZ * force * 0.52;
        item.vel.y = 2.6 + Math.random() * 2.5;

        item.angVel.set(
          (Math.random() - 0.5) * 9,
          (Math.random() - 0.5) * 9,
          (Math.random() - 0.5) * 9
        );
        item.sleeping = false;
      }
    }

    if (hitAny) {
      this.sound.playFabricRustle(Math.min(1, speed / 7));
    }
  }

  _applyHairdryerBlast(center, dt) {
    const blastRadius = 1.45 + this.state.blowerLvl * 0.25;
    const strength = (12 + this.state.blowerLvl * 3.5) * dt;
    this._emitWindParticles(center);

    for (const item of this.laundryItems) {
      if (item.beingSorted) continue;
      const dx = item.pos.x - center.x;
      const dz = item.pos.z - center.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < blastRadius * blastRadius) {
        const d = Math.max(0.12, Math.sqrt(d2));
        const falloff = 1 - d / blastRadius;
        item.vel.x += (dx / d) * strength * (0.7 + falloff);
        item.vel.z += (dz / d) * strength * (0.7 + falloff);
        item.vel.y += strength * 0.65 * falloff;
        item.angVel.x += (Math.random() - 0.5) * 12 * dt;
        item.angVel.z += (Math.random() - 0.5) * 12 * dt;
        item.sleeping = false;
      }
    }
  }

  _triggerDetector() {
    if (this.detectorCooldown > 0 || !this.phoneEntity || this.phoneFoundThisRound) return;
    this.sound.unlock();
    this.detectorCooldown = 5.0;
    this.dom.btnDetector.disabled = true;

    const p = this.phoneEntity.pos;
    const panX = Math.max(-1, Math.min(1, p.x / 2.5));
    this.sound.playSonarAndVibration(this.phoneCoverage, panX);

    for (let i = 0; i < 3; i++) {
      const ringGeo = new THREE.RingGeometry(0.12, 0.2, 40);
      const ringMat = new THREE.MeshBasicMaterial({
        color: this.phoneRarity.badgeColor || "#38bdf8",
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        depthTest: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(p.x, p.y + 0.08, p.z);
      ring.renderOrder = 10;
      this.fxGroup.add(ring);

      this.sonarRings.push({
        mesh: ring,
        delay: i * 0.22,
        age: 0,
        duration: 1.35,
      });
    }
  }

  _updateSignalMeter() {
    if (!this.phoneEntity) return;
    const p = this.phoneEntity.pos;
    let covering = 0;
    for (const item of this.laundryItems) {
      if (!item.inPile) continue;
      const dx = item.pos.x - p.x;
      const dz = item.pos.z - p.z;
      const horizDist = Math.hypot(dx, dz);
      if (horizDist < item.radius + 0.55 && item.pos.y >= p.y - 0.05) {
        covering += 1;
      }
    }

    this.phoneCoverage = Math.min(1, covering / 14);
    const pct = Math.round((1 - this.phoneCoverage) * 100);
    this.dom.signalPct.textContent = `${pct}%`;
    this.dom.signalBar.style.width = `${Math.max(4, pct)}%`;

    if (this.phoneCoverage <= 0.42 && !this.phoneFoundThisRound) {
      this.dom.centerBanner.classList.remove("hidden");
    } else {
      this.dom.centerBanner.classList.add("hidden");
    }

    for (const coin of this.coins) {
      if (coin.collected) continue;
      let coinCovered = 0;
      for (const item of this.laundryItems) {
        if (!item.inPile) continue;
        const d = Math.hypot(item.pos.x - coin.pos.x, item.pos.z - coin.pos.z);
        if (d < item.radius + 0.35 && item.pos.y >= coin.pos.y) {
          coinCovered += 1;
          if (coinCovered >= 2) break;
        }
      }
      if (coinCovered === 0) {
        this._collectCoin(coin);
      }
    }
  }

  _spawnConfetti(origin) {
    const count = 110;
    const geo = new THREE.PlaneGeometry(0.08, 0.045);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const palette = ["#38bdf8", "#fbbf24", "#ec4899", "#34d399", "#a855f7", "#ffffff"];
    const particles = [];

    for (let i = 0; i < count; i++) {
      const color = new THREE.Color(palette[i % palette.length]);
      inst.setColorAt(i, color);
      const a = Math.random() * Math.PI * 2;
      const spd = 1.5 + Math.random() * 4.2;
      particles.push({
        pos: new THREE.Vector3(origin.x, origin.y + 0.2, origin.z),
        vel: new THREE.Vector3(Math.cos(a) * spd, 3.2 + Math.random() * 4.5, Math.sin(a) * spd),
        rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        rVel: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
      });
      dummy.position.copy(particles[i].pos);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceColor.needsUpdate = true;
    this.fxGroup.add(inst);
    this.confetti = { inst, particles, dummy, age: 0, maxAge: 3.2 };
  }

  _recoverPhone() {
    if (this.phoneFoundThisRound || !this.phoneEntity) return;
    this.phoneFoundThisRound = true;
    this.blowerActive = false;
    this.sound.stopHairdryer();
    this.dom.centerBanner.classList.add("hidden");

    this.timeScale = 0.32;
    this.sound.playVictoryFanfare();
    this._spawnConfetti(this.phoneEntity.pos);

    const p = this.phoneEntity.pos;
    this.cameraZoomState = {
      startPos: this.camera.position.clone(),
      endPos: new THREE.Vector3(p.x + 0.4, p.y + 1.15, p.z + 1.55),
      target: p.clone(),
      progress: 0,
    };

    const reward = this.phoneRarity.rewardCents;
    this.state.cashCents += reward;
    this._saveState();
    this._updateHUD();
    this._updateDockUI();

    this.vault.addUnlockedPhone({
      round: this.state.round,
      rarityKey: this.phoneRarity.key,
      modelLabel: this.customPhoneLabel,
    });

    setTimeout(() => {
      this.timeScale = 1.0;
      this.dom.victoryBadge.textContent = `${this.phoneRarity.name} · ${this.phoneRarity.subtitle}`;
      this.dom.victoryBadge.style.background = this.phoneRarity.badgeColor;
      this.dom.victoryBadge.style.color = "#090d16";
      this.dom.victoryTitle.textContent = `Round ${this.state.round} Complete!`;
      this.dom.victoryDesc.textContent = `Saved to your 3D Interactive Phone Vault (+${formatCash(reward)})`;
      this.dom.victoryModal.classList.remove("hidden");
    }, 950);
  }

  _stepAutomation(dt) {
    if (this.phoneFoundThisRound) return;

    if (this.state.blowerLvl > 0) {
      if (this.blowerModeToggle && this.pointer.down) {
        this._applyHairdryerBlast(this.pointer.currWorld, dt);
      } else if (this.blowerActive) {
        const t = this.clock.elapsedTime * 2.2;
        const sweep = new THREE.Vector3(Math.sin(t) * 1.15, 0.55, Math.cos(t * 1.4) * 0.85);
        this._applyHairdryerBlast(sweep, dt);
      }
    }

    if (this.state.sorterLvl > 0) {
      this.beltTex.offset.x -= dt * 0.9;
      this.sorterHalo.rotation.z += dt * 1.8;

      const interval = Math.max(0.65, 2.4 - (this.state.sorterLvl - 1) * 0.35);
      this.sorterTimer += dt;
      if (this.sorterTimer >= interval) {
        this.sorterTimer = 0;
        const candidate = this.laundryItems.find((it) => it.inPile && !it.beingSorted);
        if (candidate) {
          candidate.beingSorted = true;
          candidate.inPile = false;
          candidate.sleeping = true;
          let tempMesh = candidate.mesh;
          if (candidate.batch) {
            candidate.hidden = true;
            this._syncInstancedItem(candidate);
            const base = this.models[candidate.key] || this.models.sheen_cloth;
            tempMesh = base.clone(true);
            tempMesh.position.copy(candidate.pos);
            tempMesh.rotation.copy(candidate.rot);
            tempMesh.scale.setScalar(candidate.scale);
            this.pileGroup.add(tempMesh);
          } else if (tempMesh) {
            tempMesh.matrixAutoUpdate = true;
          }
          this.sorterAnimItems.push({
            item: candidate,
            tempMesh,
            startPos: candidate.pos.clone(),
            t: 0,
            duration: 0.72,
          });
        }
      }

      for (let i = this.sorterAnimItems.length - 1; i >= 0; i--) {
        const anim = this.sorterAnimItems[i];
        anim.t += dt / anim.duration;
        const u = Math.min(1, anim.t);
        const target = new THREE.Vector3(-3.75, 0.45, 0.35);
        anim.tempMesh.position.lerpVectors(anim.startPos, target, u);
        anim.tempMesh.position.y += Math.sin(u * Math.PI) * 0.9;
        anim.tempMesh.scale.setScalar(Math.max(0.05, anim.item.scale * (1 - u * 0.85)));
        if (u >= 1) {
          this.pileGroup.remove(anim.tempMesh);
          this.laundryItems = this.laundryItems.filter((it) => it !== anim.item);
          this.sorterAnimItems.splice(i, 1);
          this.shadowDirty = true;
          const cashGain = 20 + this.state.sorterLvl * 15;
          this.state.cashCents += cashGain;
          this.sound.playSorterTick();
          this._saveState();
          this._updateHUD();
          this._updateDockUI();
        }
      }
    }

    if (this.state.droneLvl > 0) {
      const t = this.clock.elapsedTime * (0.9 + (this.state.droneLvl - 1) * 0.28);
      this.droneRig.position.x = Math.sin(t) * 1.9;
      this.droneRig.position.z = Math.sin(t * 2) * 1.15;
      this.droneRig.position.y = 2.05 + Math.sin(t * 3.1) * 0.14;
      this.droneRig.rotation.z = -Math.cos(t) * 0.18;
      for (const r of this.droneRotors) r.rotation.z += dt * 22;

      const droneInterval = Math.max(0.55, 1.8 - (this.state.droneLvl - 1) * 0.25);
      this.dronePickTimer += dt;
      if (this.dronePickTimer >= droneInterval) {
        this.dronePickTimer = 0;
        const dxPos = this.droneRig.position.x;
        const dzPos = this.droneRig.position.z;
        let closest = null;
        let minD = 999;
        for (const it of this.laundryItems) {
          if (!it.inPile || it.beingSorted) continue;
          const d = Math.hypot(it.pos.x - dxPos, it.pos.z - dzPos);
          if (d < minD) {
            minD = d;
            closest = it;
          }
        }
        if (closest && minD < 2.2) {
          const outAngle = Math.atan2(closest.pos.z, closest.pos.x) + (Math.random() - 0.5) * 0.6;
          closest.vel.set(Math.cos(outAngle) * 5.2, 3.6, Math.sin(outAngle) * 5.2);
          closest.angVel.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
          closest.sleeping = false;
          this.sound.playFabricRustle(0.5);
        }
      }
    }
  }

  _stepPhysics(dt) {
    let pileChanged = false;
    let anyMoved = false;
    const gravity = -15.5;

    for (const item of this.laundryItems) {
      if (item.sleeping || item.beingSorted) continue;
      anyMoved = true;

      item.vel.y += gravity * dt;
      item.pos.addScaledVector(item.vel, dt);
      item.rot.x += item.angVel.x * dt;
      item.rot.y += item.angVel.y * dt;
      item.rot.z += item.angVel.z * dt;

      if (item.pos.y <= item.halfH) {
        item.pos.y = item.halfH;
        if (Math.abs(item.vel.y) > 1.1) {
          item.vel.y = -item.vel.y * 0.28;
          this.sound.playBounce(item.weight);
        } else {
          item.vel.y = 0;
        }
        item.vel.x *= 0.84;
        item.vel.z *= 0.84;
        item.angVel.multiplyScalar(0.82);
      } else {
        item.vel.x *= 0.992;
        item.vel.z *= 0.992;
      }

      if (item.pos.x > 6.4) { item.pos.x = 6.4; item.vel.x *= -0.5; }
      if (item.pos.x < -6.4) { item.pos.x = -6.4; item.vel.x *= -0.5; }
      if (item.pos.z > 4.2) { item.pos.z = 4.2; item.vel.z *= -0.5; }
      if (item.pos.z < -3.9) { item.pos.z = -3.9; item.vel.z *= -0.5; }

      const distCenter = Math.hypot(item.pos.x, item.pos.z);
      const wasInPile = item.inPile;
      item.inPile = distCenter < 2.55;
      if (wasInPile !== item.inPile) pileChanged = true;

      if (item.pos.y <= item.halfH + 0.005 && item.vel.lengthSq() < 0.015) {
        item.vel.set(0, 0, 0);
        item.angVel.set(0, 0, 0);
        item.sleeping = true;
        pileChanged = true;
      }

      if (item.batch) {
        this._syncInstancedItem(item);
      } else if (item.mesh) {
        item.mesh.updateMatrix();
      }
    }

    if (anyMoved) {
      this.shadowDirty = true;
      for (const batch of this.instancedBatches) {
        if (batch.dirty) {
          batch.instMesh.instanceMatrix.needsUpdate = true;
          batch.dirty = false;
        }
      }
    }

    if (pileChanged) {
      this._updateSignalMeter();
      this._updateHUD();
    }

    for (const c of this.coins) {
      if (!c.popping) continue;
      c.velY -= 12 * dt;
      c.pos.y += c.velY * dt;
      c.mesh.rotation.y += dt * 10;
      if (c.pos.y > 1.6 || c.velY < -3.5) {
        c.popping = false;
        this.coinGroup.remove(c.mesh);
      }
    }
  }

  _stepFX(dt, elapsed) {
    updateRarityAnimation(this.phoneAnimatedMats, this.phoneRarity.key, elapsed);
    if (this.phoneAuraRing) {
      const s = 1 + Math.sin(elapsed * 3.5) * 0.14;
      this.phoneAuraRing.scale.setScalar(s);
    }

    if (this.detectorCooldown > 0) {
      this.detectorCooldown = Math.max(0, this.detectorCooldown - dt);
      const ratio = this.detectorCooldown / 5.0;
      this.dom.detectorRingFg.style.strokeDashoffset = String(88 * ratio);
      if (this.detectorCooldown > 0) {
        this.dom.detectorStatus.textContent = `${this.detectorCooldown.toFixed(1)}s`;
      } else {
        this.dom.btnDetector.disabled = false;
        this.dom.detectorRingFg.style.strokeDashoffset = "0";
        this.dom.detectorStatus.textContent = "Ready (5s)";
      }
    }

    for (let i = this.sonarRings.length - 1; i >= 0; i--) {
      const r = this.sonarRings[i];
      if (r.delay > 0) {
        r.delay -= dt;
        continue;
      }
      r.age += dt;
      const u = Math.min(1, r.age / r.duration);
      const scale = 1 + u * 16;
      r.mesh.scale.setScalar(scale);
      r.mesh.position.y = 0.18 + u * 1.1;
      r.mesh.material.opacity = (1 - u) * 0.85;
      if (u >= 1) {
        this.fxGroup.remove(r.mesh);
        r.mesh.geometry.dispose();
        r.mesh.material.dispose();
        this.sonarRings.splice(i, 1);
      }
    }

    if (this.windSystem) {
      const posAttr = this.windSystem.geo.getAttribute("position");
      const vels = this.windSystem.velocities;
      let anyMoved = false;
      for (let i = 0; i < vels.length; i++) {
        if (vels[i].life > 0) {
          vels[i].life -= dt;
          const x = posAttr.getX(i) + vels[i].vx * dt;
          const y = posAttr.getY(i) + vels[i].vy * dt;
          const z = posAttr.getZ(i) + vels[i].vz * dt;
          posAttr.setXYZ(i, x, y, z);
          if (vels[i].life <= 0) posAttr.setXYZ(i, 999, 999, 999);
          anyMoved = true;
        }
      }
      if (anyMoved) posAttr.needsUpdate = true;
    }

    if (this.confetti) {
      const c = this.confetti;
      c.age += dt;
      for (let i = 0; i < c.particles.length; i++) {
        const p = c.particles[i];
        p.vel.y -= 9.8 * dt;
        p.pos.addScaledVector(p.vel, dt);
        p.rot.x += p.rVel.x * dt;
        p.rot.y += p.rVel.y * dt;
        p.rot.z += p.rVel.z * dt;
        if (p.pos.y < 0.03) {
          p.pos.y = 0.03;
          p.vel.multiplyScalar(0.5);
        }
        c.dummy.position.copy(p.pos);
        c.dummy.rotation.copy(p.rot);
        c.dummy.updateMatrix();
        c.inst.setMatrixAt(i, c.dummy.matrix);
      }
      c.inst.instanceMatrix.needsUpdate = true;
      if (c.age >= c.maxAge) {
        this.fxGroup.remove(c.inst);
        c.inst.geometry.dispose();
        c.inst.material.dispose();
        this.confetti = null;
      }
    }

    if (this.cameraZoomState) {
      const z = this.cameraZoomState;
      z.progress = Math.min(1, z.progress + dt * 1.4);
      const ease = 1 - Math.pow(1 - z.progress, 3);
      this.camera.position.lerpVectors(z.startPos, z.endPos, ease);
      const look = new THREE.Vector3().lerpVectors(new THREE.Vector3(0, 1.65, 3.6), z.target, ease);
      this.camera.lookAt(look);
    } else {
      // Keep FPS camera updated with breathing bob
      this._updateCameraTransform(elapsed);
    }
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const rawDt = Math.min(this.clock.getDelta(), 0.05);

    if (!this.vault.modalEl.classList.contains("hidden")) {
      return;
    }

    const dt = rawDt * this.timeScale;
    const elapsed = this.clock.elapsedTime;

    this._stepPhysics(dt);
    this._stepAutomation(dt);
    this._stepFX(rawDt, elapsed);

    const nowMs = performance.now();
    if (this.shadowDirty && nowMs - this.lastShadowRenderAt > 40) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowDirty = false;
      this.lastShadowRenderAt = nowMs;
    }

    this.renderer.render(this.scene, this.camera);
  }
}

window.addEventListener("DOMContentLoaded", () => {
  new LaundryRushGame();
});
