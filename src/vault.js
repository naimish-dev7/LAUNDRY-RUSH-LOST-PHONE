/**
 * 3D Interactive Phone Vault cabinet modal + localStorage persistence
 * for LAUNDRY RUSH: LOST PHONE.
 */

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  applyPhoneRarity,
  cloneWithUniqueMaterials,
  getRarityDef,
  updateRarityAnimation,
} from "./pbr.js";

const STORAGE_KEY = "laundry_rush_vault_v1";

export class PhoneVault {
  constructor(dom) {
    this.modalEl = dom.modalEl;
    this.canvasEl = dom.canvasEl;
    this.listEl = dom.listEl;
    this.titleEl = dom.titleEl;
    this.metaEl = dom.metaEl;
    this.countEl = dom.countEl;
    this.closeBtn = dom.closeBtn;

    this.items = this._loadFromStorage();
    this.basePhoneModel = null;
    this.selectedIndex = 0;

    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.controls = null;
    this.showcaseGroup = null;
    this.activeMats = [];
    this.activeRarity = "common";
    this.rafId = null;
    this.clock = new THREE.Clock();

    this.closeBtn?.addEventListener("click", () => this.close());
    this.modalEl?.addEventListener("click", (e) => {
      if (e.target === this.modalEl) this.close();
    });
  }

  _loadFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  _saveToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.items));
    } catch {
      // Ignore storage quota errors
    }
  }

  setBasePhoneModel(normalizedModel) {
    this.basePhoneModel = normalizedModel;
    if (this.modalEl && !this.modalEl.classList.contains("hidden")) {
      this._renderSelectedModel();
    }
  }

  addUnlockedPhone({ round, rarityKey, modelLabel }) {
    const def = getRarityDef(rarityKey);
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      round,
      rarityKey: def.key,
      rarityName: def.name,
      subtitle: def.subtitle,
      badgeColor: def.badgeColor,
      rewardCents: def.rewardCents,
      modelLabel: modelLabel || "Smartphone",
      foundAt: new Date().toISOString(),
    };
    this.items.unshift(entry);
    this._saveToStorage();
    this.updateCountBadge();
    return entry;
  }

  updateCountBadge() {
    if (this.countEl) {
      this.countEl.textContent = String(this.items.length);
    }
  }

  open(selectIndex = 0) {
    if (!this.modalEl) return;
    this.modalEl.classList.remove("hidden");
    this.selectedIndex = Math.max(0, Math.min(selectIndex, Math.max(0, this.items.length - 1)));
    this._ensureRenderer();
    this._resize();
    this._renderList();
    this._renderSelectedModel();
    this._startLoop();
  }

  close() {
    if (!this.modalEl) return;
    this.modalEl.classList.add("hidden");
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  _ensureRenderer() {
    if (this.renderer) return;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvasEl,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 30);
    this.camera.position.set(0, 0.45, 2.25);

    this.controls = new OrbitControls(this.camera, this.canvasEl);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = false;
    this.controls.minDistance = 1.25;
    this.controls.maxDistance = 4.0;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 1.6;

    const keyLight = new THREE.DirectionalLight("#fff7ed", 2.2);
    keyLight.position.set(2.5, 3.5, 3.0);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight("#60a5fa", 1.1);
    rimLight.position.set(-2.5, 1.2, -2.5);
    this.scene.add(rimLight);

    // Sleek glowing cabinet turntable ring (RingGeometry only, no primitive box/sphere/cylinder)
    const ringGeo = new THREE.RingGeometry(0.55, 0.62, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: "#38bdf8",
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.5,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.52;
    this.scene.add(ring);
    this.pedestalRing = ring;

    this.showcaseGroup = new THREE.Group();
    this.scene.add(this.showcaseGroup);

    window.addEventListener("resize", () => {
      if (!this.modalEl.classList.contains("hidden")) {
        this._resize();
      }
    });
  }

  _resize() {
    if (!this.renderer || !this.canvasEl) return;
    const rect = this.canvasEl.parentElement.getBoundingClientRect();
    const w = Math.max(200, Math.floor(rect.width));
    const h = Math.max(200, Math.floor(rect.height));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _renderList() {
    if (!this.listEl) return;
    this.listEl.innerHTML = "";

    if (this.items.length === 0) {
      const empty = document.createElement("div");
      empty.className = "vault-empty";
      empty.textContent = "No phones recovered yet. Uncover the buried phone in the laundry pile!";
      this.listEl.appendChild(empty);
      return;
    }

    this.items.forEach((item, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `vault-card${idx === this.selectedIndex ? " active" : ""}`;
      btn.innerHTML = `
        <span class="vault-dot" style="background:${item.badgeColor}"></span>
        <span class="vault-card-info">
          <strong>${item.rarityName}</strong>
          <small>Round ${item.round} · $${(item.rewardCents / 100).toFixed(2)}</small>
        </span>
      `;
      btn.addEventListener("click", () => {
        this.selectedIndex = idx;
        this._renderList();
        this._renderSelectedModel();
      });
      this.listEl.appendChild(btn);
    });
  }

  _renderSelectedModel() {
    if (!this.showcaseGroup) return;
    while (this.showcaseGroup.children.length > 0) {
      this.showcaseGroup.remove(this.showcaseGroup.children[0]);
    }
    this.activeMats = [];

    const entry = this.items[this.selectedIndex];
    if (!entry) {
      if (this.titleEl) this.titleEl.textContent = "Vault Preview (Locked)";
      if (this.metaEl) this.metaEl.textContent = "Find your first lost phone to unlock 3D cabinet inspection.";
      if (this.basePhoneModel) {
        const preview = cloneWithUniqueMaterials(this.basePhoneModel);
        preview.scale.setScalar(1.35);
        this.activeMats = applyPhoneRarity(preview, "common");
        this.activeRarity = "common";
        this.showcaseGroup.add(preview);
      }
      return;
    }

    const def = getRarityDef(entry.rarityKey);
    if (this.titleEl) {
      this.titleEl.textContent = `${def.name} · ${def.subtitle}`;
      this.titleEl.style.color = def.badgeColor;
    }
    if (this.metaEl) {
      const dateStr = new Date(entry.foundAt).toLocaleDateString();
      this.metaEl.textContent = `Round ${entry.round} · Value $${(entry.rewardCents / 100).toFixed(2)} · Found ${dateStr} · Drag to spin 360°`;
    }
    if (this.pedestalRing) {
      this.pedestalRing.material.color.set(def.badgeColor);
    }

    if (this.basePhoneModel) {
      const model = cloneWithUniqueMaterials(this.basePhoneModel);
      model.scale.setScalar(1.45);
      this.activeMats = applyPhoneRarity(model, entry.rarityKey);
      this.activeRarity = entry.rarityKey;
      this.showcaseGroup.add(model);
    }
  }

  _startLoop() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    const tick = () => {
      if (this.modalEl.classList.contains("hidden")) return;
      const t = this.clock.getElapsedTime();
      if (this.showcaseGroup) {
        this.showcaseGroup.position.y = Math.sin(t * 2.1) * 0.05;
      }
      updateRarityAnimation(this.activeMats, this.activeRarity, t);
      this.controls?.update();
      this.renderer?.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }
}
