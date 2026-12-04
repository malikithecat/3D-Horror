import * as THREE from 'three';

const SAVE_KEY = 'liminal_tape_01_save_v1';

export class WorldStreamer {
  constructor(scene, camera, audioEngine, callbacks = {}) {
    this.scene = scene;
    this.camera = camera;
    this.audioEngine = audioEngine;
    this.callbacks = callbacks;

    this.activeGroup = new THREE.Group();
    this.scene.add(this.activeGroup);

    this.chunks = new Map(); // chunkIndex -> { index, act, group, colliders, interactables, update, dispose }
    this.currentChunkIndex = 0;
    this.actIndex = 0; // 0: Act I, 1: Act II, 2: Act III, 3: Act IV
    this.seedBase = 1337;
    this.solvedPuzzles = new Set();

    // ~90-degree total cone (45-deg half-angle) in world space to prevent edge popping
    this.coneCosThreshold = Math.cos(THREE.MathUtils.degToRad(45));
    this._camForward = new THREE.Vector3();
    this._toObj = new THREE.Vector3();
    this._objWorldPos = new THREE.Vector3();
  }

  loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      this.actIndex = Number.isInteger(data.actIndex) ? data.actIndex : 0;
      this.currentChunkIndex = Number.isInteger(data.currentChunkIndex) ? data.currentChunkIndex : 0;
      this.seedBase = Number.isFinite(data.seedBase) ? data.seedBase : 1337;
      this.solvedPuzzles = new Set(Array.isArray(data.solvedPuzzles) ? data.solvedPuzzles : []);
      return data;
    } catch {
      return null;
    }
  }

  saveProgress(extra = {}) {
    try {
      const payload = {
        actIndex: this.actIndex,
        currentChunkIndex: this.currentChunkIndex,
        seedBase: this.seedBase,
        solvedPuzzles: Array.from(this.solvedPuzzles),
        savedAt: Date.now(),
        ...extra
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }

  markPuzzleSolved(id) {
    this.solvedPuzzles.add(id);
    this.saveProgress();
  }

  isPuzzleSolved(id) {
    return this.solvedPuzzles.has(id);
  }

  getActTitle(actIdx = this.actIndex) {
    const titles = [
      'ACT I // ATRIUM & YELLOW HALLS',
      'ACT II // VAPOR-SYNTH DREAMSCAPE',
      'ACT III // MEGASTRUCTURE & SUB-LEVELS',
      'ACT IV // 3:14 AM COLLAPSE'
    ];
    return titles[actIdx] || titles[0];
  }

  // Builds a chunk via a builder function and keeps only [current - 1 .. current + 2]
  setWindow(centerIndex, chunkFactory) {
    this.currentChunkIndex = Math.max(0, centerIndex);
    const minKeep = Math.max(0, this.currentChunkIndex - 1);
    const maxKeep = this.currentChunkIndex + 2;

    for (const [idx, chunk] of this.chunks.entries()) {
      if (idx < minKeep || idx > maxKeep) {
        this.activeGroup.remove(chunk.group);
        chunk.dispose?.();
        this.chunks.delete(idx);
      }
    }

    const spawnCoords = [];
    for (let idx = minKeep; idx <= maxKeep; idx++) {
      if (!this.chunks.has(idx)) {
        const chunk = chunkFactory(idx, this.actIndex, this.seedBase + idx * 97);
        this.chunks.set(idx, chunk);
        this.activeGroup.add(chunk.group);
        if (idx === this.currentChunkIndex && chunk.spawn) {
          spawnCoords.push(chunk.spawn);
        }
      }
    }

    const colliders = [];
    const interactables = [];
    for (const chunk of this.chunks.values()) {
      if (chunk.colliders) colliders.push(...chunk.colliders);
      if (chunk.interactables) interactables.push(...chunk.interactables);
    }

    this.saveProgress();
    return {
      spawn: spawnCoords[0] || { x: 0, z: 7.5, yaw: 0 },
      colliders,
      interactables,
      zoneTitle: `${this.getActTitle()} // CHUNK ${String(this.currentChunkIndex + 1).padStart(3, '0')}`
    };
  }

  // Culls distant meshes outside the camera's forward cone using world-space coordinates
  applyConeCulling() {
    this.activeGroup.updateMatrixWorld(true);
    this.camera.getWorldDirection(this._camForward);
    const camPos = this.camera.position;

    for (const chunk of this.chunks.values()) {
      chunk.group.traverse((obj) => {
        if (!obj.isMesh || obj.userData?.noCull) return;
        obj.getWorldPosition(this._objWorldPos);
        this._toObj.subVectors(this._objWorldPos, camPos);
        const dist = this._toObj.length();
        if (dist < 7.5) {
          obj.visible = true;
          return;
        }
        this._toObj.divideScalar(dist || 1);
        const dot = this._camForward.dot(this._toObj);
        obj.visible = dot >= this.coneCosThreshold;
      });
    }
  }

  update(elapsed) {
    this.applyConeCulling();
    for (const chunk of this.chunks.values()) {
      chunk.update?.(elapsed);
    }
  }

  dispose() {
    for (const chunk of this.chunks.values()) {
      this.activeGroup.remove(chunk.group);
      chunk.dispose?.();
    }
    this.chunks.clear();
    this.scene.remove(this.activeGroup);
  }
}
