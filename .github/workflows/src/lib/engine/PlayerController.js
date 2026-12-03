import * as THREE from 'three';

export class PlayerController {
  constructor(camera, domElement, audioEngine) {
    this.camera = camera;
    this.domElement = domElement;
    this.audio = audioEngine;

    this.eyeHeight = 1.65;
    this.radius = 0.42;
    this.walkSpeed = 3.1;
    this.sprintSpeed = 4.4;

    this.position = new THREE.Vector3(0, this.eyeHeight, 7);
    this.velocity = new THREE.Vector3();

    this.targetYaw = 0;
    this.targetPitch = 0;
    this.currentYaw = 0;
    this.currentPitch = 0;

    this.keys = {};
    this.isLocked = false;
    this.isZoomed = false;
    this.currentFov = 72;

    this.bobTimer = 0;
    this.stepAccum = 0;
    this.colliders = [];
    this.interactables = [];

    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 3.2;
    this.hoveredObject = null;

    this.onHoverChange = null;
    this.onInteract = null;
    this.onZoomChange = null;

    this.bindEvents();
  }

  bindEvents() {
    window.addEventListener('keydown', (e) => {
      this.keys[e.code] = true;
      if (e.code === 'KeyE' && this.isLocked && this.hoveredObject) {
        this.onInteract?.(this.hoveredObject);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });

    document.addEventListener('pointerlockchange', () => {
      this.isLocked = document.pointerLockElement === this.domElement;
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.isLocked) return;
      const sens = this.isZoomed ? 0.0011 : 0.0021;
      this.targetYaw -= e.movementX * sens;
      this.targetPitch -= e.movementY * sens;
      this.targetPitch = Math.max(-Math.PI * 0.46, Math.min(Math.PI * 0.46, this.targetPitch));
    });

    window.addEventListener('mousedown', (e) => {
      if (!this.isLocked) return;
      if (e.button === 2) {
        this.isZoomed = true;
        this.audio?.playClick(880);
        this.onZoomChange?.(true);
      } else if (e.button === 0 && this.hoveredObject) {
        this.onInteract?.(this.hoveredObject);
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 2 && this.isZoomed) {
        this.isZoomed = false;
        this.audio?.playClick(620);
        this.onZoomChange?.(false);
      }
    });

    window.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  lock() {
    this.domElement.requestPointerLock();
  }

  setWorldData({ spawn, colliders, interactables }) {
    if (spawn) {
      this.position.set(spawn.x, this.eyeHeight, spawn.z);
      this.targetYaw = spawn.yaw ?? 0;
      this.currentYaw = this.targetYaw;
      this.targetPitch = 0;
      this.currentPitch = 0;
    }
    this.colliders = colliders || [];
    this.interactables = interactables || [];
  }

  update(dt, elapsed) {
    const lookLerp = Math.min(1, dt * 16);
    this.currentYaw += (this.targetYaw - this.currentYaw) * lookLerp;
    this.currentPitch += (this.targetPitch - this.currentPitch) * lookLerp;

    const desiredFov = this.isZoomed ? 42 : 72;
    this.currentFov += (desiredFov - this.currentFov) * Math.min(1, dt * 10);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.01) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    let forward = 0;
    let strafe = 0;
    if (this.isLocked) {
      if (this.keys['KeyW'] || this.keys['ArrowUp']) forward += 1;
      if (this.keys['KeyS'] || this.keys['ArrowDown']) forward -= 1;
      if (this.keys['KeyD'] || this.keys['ArrowRight']) strafe += 1;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) strafe -= 1;
    }

    const inputDir = new THREE.Vector3(strafe, 0, -forward);
    if (inputDir.lengthSq() > 0) inputDir.normalize();
    inputDir.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.currentYaw);

    const speed = this.keys['ShiftLeft'] ? this.sprintSpeed : this.walkSpeed;
    const accel = Math.min(1, dt * 10);
    this.velocity.x += (inputDir.x * speed - this.velocity.x) * accel;
    this.velocity.z += (inputDir.z * speed - this.velocity.z) * accel;

    this.position.x += this.velocity.x * dt;
    this.resolveCollisions('x');
    this.position.z += this.velocity.z * dt;
    this.resolveCollisions('z');

    const planarSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (planarSpeed > 0.15) {
      this.bobTimer += dt * planarSpeed * 2.7;
      this.stepAccum += dt * planarSpeed;
      if (this.stepAccum > 1.45) {
        this.stepAccum = 0;
        this.audio?.playFootstep();
      }
    } else {
      this.bobTimer += dt * 1.4;
      this.stepAccum = 0.9;
    }

    const bobAmp = planarSpeed > 0.15 ? 0.032 : 0.006;
    const tremor = this.isZoomed ? 0.0022 : 0.0006;
    const swayY = Math.sin(this.bobTimer * 2) * bobAmp;

    this.camera.position.set(
      this.position.x + Math.sin(elapsed * 3.1) * tremor,
      this.eyeHeight + swayY + Math.cos(elapsed * 2.7) * tremor,
      this.position.z
    );

    const euler = new THREE.Euler(
      this.currentPitch + Math.sin(elapsed * 2.3) * tremor,
      this.currentYaw + Math.cos(elapsed * 1.9) * tremor,
      -strafe * 0.014 + Math.cos(this.bobTimer) * 0.004,
      'YXZ'
    );
    this.camera.quaternion.setFromEuler(euler);

    this.updateInteractionRaycast();
  }

  resolveCollisions(axis) {
    const playerBox = new THREE.Box3(
      new THREE.Vector3(this.position.x - this.radius, 0, this.position.z - this.radius),
      new THREE.Vector3(this.position.x + this.radius, 2.0, this.position.z + this.radius)
    );

    for (const box of this.colliders) {
      if (playerBox.intersectsBox(box)) {
        if (axis === 'x') {
          if (this.velocity.x > 0) this.position.x = box.min.x - this.radius - 0.001;
          else if (this.velocity.x < 0) this.position.x = box.max.x + this.radius + 0.001;
          this.velocity.x = 0;
        } else {
          if (this.velocity.z > 0) this.position.z = box.min.z - this.radius - 0.001;
          else if (this.velocity.z < 0) this.position.z = box.max.z + this.radius + 0.001;
          this.velocity.z = 0;
        }
        playerBox.min.x = this.position.x - this.radius;
        playerBox.max.x = this.position.x + this.radius;
        playerBox.min.z = this.position.z - this.radius;
        playerBox.max.z = this.position.z + this.radius;
      }
    }
  }

  updateInteractionRaycast() {
    if (!this.isLocked || this.interactables.length === 0) {
      if (this.hoveredObject) {
        this.hoveredObject = null;
        this.onHoverChange?.(null);
      }
      return;
    }

    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const hits = this.raycaster.intersectObjects(this.interactables, true);
    let found = null;

    if (hits.length > 0) {
      let obj = hits[0].object;
      while (obj && !obj.userData?.interact) {
        obj = obj.parent;
      }
      found = obj || null;
    }

    if (found !== this.hoveredObject) {
      this.hoveredObject = found;
      this.onHoverChange?.(found ? found.userData.interact : null);
    }
  }
}
