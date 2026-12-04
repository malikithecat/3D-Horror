import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCarpetTexture(rand) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#c4b164';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 4200; i++) {
    const x = Math.floor(rand() * 256);
    const y = Math.floor(rand() * 256);
    const dark = rand() > 0.45;
    ctx.fillStyle = dark ? 'rgba(92, 78, 32, 0.24)' : 'rgba(242, 228, 160, 0.18)';
    ctx.fillRect(x, y, 2, 2);
  }

  for (let p = 0; p < 7; p++) {
    const px = rand() * 256;
    const py = rand() * 256;
    const rad = 18 + rand() * 34;
    const grad = ctx.createRadialGradient(px, py, 2, px, py, rad);
    grad.addColorStop(0, 'rgba(62, 54, 24, 0.28)');
    grad.addColorStop(1, 'rgba(62, 54, 24, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(48, 48);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createYellowWallTexture(rand) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#efe096';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(138, 121, 58, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, 252, 252);

  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(120, 105, 48, 0.08)' : 'rgba(255, 250, 206, 0.1)';
    ctx.fillRect(rand() * 256, rand() * 256, 3, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 12);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAcousticCeilingTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ece1aa';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#b8ac74';
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, 64, 64);
  ctx.strokeRect(64, 0, 64, 64);
  ctx.strokeRect(0, 64, 64, 64);
  ctx.strokeRect(64, 64, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(58, 58);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildYellowroomsMaze(scene, camera, audioEngine, callbacks = {}) {
  const rand = mulberry32(20261204);
  const group = new THREE.Group();
  scene.add(group);

  const size = 29;
  const cellSize = 5.0;
  const wallHeight = 5.2;

  // 1 = solid yellow wall, 0 = walkable floor
  const grid = Array.from({ length: size }, () => Array(size).fill(1));
  // Track cells that are inside literal pitch-dark rooms/corridors
  const darkCellSet = new Set();
  const cellKey = (r, c) => `${r},${c}`;

  const inBounds = (r, c) => r > 0 && r < size - 1 && c > 0 && c < size - 1;

  // Recursive backtracker maze carving
  const stack = [[1, 1]];
  grid[1][1] = 0;
  const dirs = [
    [-2, 0],
    [2, 0],
    [0, -2],
    [0, 2]
  ];

  while (stack.length > 0) {
    const [r, c] = stack[stack.length - 1];
    const shuffled = [...dirs].sort(() => rand() - 0.5);
    let carved = false;

    for (const [dr, dc] of shuffled) {
      const nr = r + dr;
      const nc = c + dc;
      if (inBounds(nr, nc) && grid[nr][nc] === 1) {
        grid[r + dr / 2][c + dc / 2] = 0;
        grid[nr][nc] = 0;
        stack.push([nr, nc]);
        carved = true;
        break;
      }
    }
    if (!carved) stack.pop();
  }

  // Open extra non-Euclidean loops & cross-passages
  for (let r = 2; r < size - 2; r++) {
    for (let c = 2; c < size - 2; c++) {
      if (rand() < 0.14) grid[r][c] = 0;
    }
  }

  const openCells = [];
  const darkZones = [];

  // Carve rooms (some brightly lit, some literal pitch-dark rooms)
  const roomCenters = [
    { r: 5, c: 5, dark: false },
    { r: 5, c: 21, dark: true },
    { r: 15, c: 13, dark: false },
    { r: 23, c: 7, dark: true },
    { r: 23, c: 23, dark: true }
  ];

  roomCenters.forEach((rm) => {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        grid[rm.r + dr][rm.c + dc] = 0;
        if (rm.dark) {
          darkCellSet.add(cellKey(rm.r + dr, rm.c + dc));
        }
      }
    }
    if (rm.dark) {
      const wx = (rm.c - size / 2 + 0.5) * cellSize;
      const wz = (rm.r - size / 2 + 0.5) * cellSize;
      darkZones.push({
        x: wx,
        z: wz,
        radius: cellSize * 1.95
      });
    }
  });

  // Carve long dark corridors ending at a single distant lit doorway
  const longCorridors = [
    { startR: 9, startC: 3, endR: 9, endC: 15 },
    { startR: 13, startC: 21, endR: 25, endC: 21 }
  ];

  const litDistantDoors = [];
  longCorridors.forEach((cor) => {
    const rMin = Math.min(cor.startR, cor.endR);
    const rMax = Math.max(cor.startR, cor.endR);
    const cMin = Math.min(cor.startC, cor.endC);
    const cMax = Math.max(cor.startC, cor.endC);

    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        grid[r][c] = 0;
        if (!(r === cor.endR && c === cor.endC)) {
          darkCellSet.add(cellKey(r, c));
        }
      }
    }

    const endX = (cor.endC - size / 2 + 0.5) * cellSize;
    const endZ = (cor.endR - size / 2 + 0.5) * cellSize;
    const midX = ((cor.startC + cor.endC) / 2 - size / 2 + 0.5) * cellSize;
    const midZ = ((cor.startR + cor.endR) / 2 - size / 2 + 0.5) * cellSize;

    // Distant lit doorway at the end of the dark corridor
    const beacon = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 3.0, 0.35),
      new THREE.MeshBasicMaterial({ color: 0xfff8d6 })
    );
    beacon.position.set(endX, 1.5, endZ);
    group.add(beacon);

    const beaconLight = new THREE.PointLight(0xfff1ba, 3.8, 16);
    beaconLight.position.set(endX, 2.2, endZ);
    group.add(beaconLight);

    litDistantDoors.push({ x: endX, z: endZ, radius: 4.5 });
    darkZones.push({
      x: midX,
      z: midZ,
      radius: cellSize * 4.5
    });
  });

  // Collect all walkable cells
  for (let r = 1; r < size - 1; r++) {
    for (let c = 1; c < size - 1; c++) {
      if (grid[r][c] === 0) {
        openCells.push({
          r,
          c,
          x: (c - size / 2 + 0.5) * cellSize,
          z: (r - size / 2 + 0.5) * cellSize,
          isDark: darkCellSet.has(cellKey(r, c))
        });
      }
    }
  }

  // Bright fluorescent office lighting in normal areas
  const LIT_BG = new THREE.Color(0xe6d896);
  const DARK_BG = new THREE.Color(0x050506);
  scene.background = LIT_BG.clone();
  scene.fog = new THREE.FogExp2(0xe6d896, 0.032);

  const hemiLight = new THREE.HemisphereLight(0xfffbe6, 0xa8964e, 1.55);
  group.add(hemiLight);

  const overheadDir = new THREE.DirectionalLight(0xfff6d6, 0.65);
  overheadDir.position.set(12, 30, 8);
  group.add(overheadDir);

  // Player flashlight SpotLight (unlimited battery, 45s max on, 30s cooldown)
  const flashlight = new THREE.SpotLight(0xfff9e2, 0, 32, Math.PI / 4.8, 0.4, 1.1);
  flashlight.position.set(0, 0, 0);
  const flashlightTarget = new THREE.Object3D();
  flashlightTarget.position.set(0, 0, -10);
  camera.add(flashlight);
  camera.add(flashlightTarget);
  flashlight.target = flashlightTarget;

  const carpetTex = createCarpetTexture(rand);
  const wallTex = createYellowWallTexture(rand);
  const ceilTex = createAcousticCeilingTexture();

  const floorMat = new THREE.MeshStandardMaterial({ map: carpetTex, roughness: 0.9, metalness: 0.0 });
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.68, metalness: 0.02 });
  const ceilingMat = new THREE.MeshStandardMaterial({ map: ceilTex, roughness: 0.82 });

  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(size * cellSize, size * cellSize), floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  group.add(floorMesh);

  const ceilMesh = new THREE.Mesh(new THREE.PlaneGeometry(size * cellSize, size * cellSize), ceilingMat);
  ceilMesh.rotation.x = Math.PI / 2;
  ceilMesh.position.y = wallHeight;
  group.add(ceilMesh);

  // Fluorescent office light fixtures on the ceiling across all lit cells (and dead/off panels in dark rooms)
  const litCellsForFixtures = openCells.filter((cell, idx) => !cell.isDark && idx % 2 === 0);
  const deadCellsForFixtures = openCells.filter((cell, idx) => cell.isDark && idx % 2 === 0);

  const lightPanelGeo = new THREE.BoxGeometry(1.6, 0.08, 0.75);
  const litFixtureMat = new THREE.MeshBasicMaterial({ color: 0xfffef2 });
  const deadFixtureMat = new THREE.MeshStandardMaterial({ color: 0x1e1e1e, roughness: 0.7 });

  const litFixtures = new THREE.InstancedMesh(lightPanelGeo, litFixtureMat, litCellsForFixtures.length);
  const dummy = new THREE.Object3D();
  litCellsForFixtures.forEach((cell, i) => {
    dummy.position.set(cell.x, wallHeight - 0.05, cell.z);
    dummy.rotation.set(0, (cell.r + cell.c) % 2 === 0 ? 0 : Math.PI / 2, 0);
    dummy.updateMatrix();
    litFixtures.setMatrixAt(i, dummy.matrix);
  });
  litFixtures.instanceMatrix.needsUpdate = true;
  group.add(litFixtures);

  if (deadCellsForFixtures.length > 0) {
    const deadFixtures = new THREE.InstancedMesh(lightPanelGeo, deadFixtureMat, deadCellsForFixtures.length);
    deadCellsForFixtures.forEach((cell, i) => {
      dummy.position.set(cell.x, wallHeight - 0.05, cell.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      deadFixtures.setMatrixAt(i, dummy.matrix);
    });
    deadFixtures.instanceMatrix.needsUpdate = true;
    group.add(deadFixtures);
  }

  // Build yellow maze walls (instanced for high FPS)
  const colliders = [];
  const wallPositions = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c] === 1) {
        const wx = (c - size / 2 + 0.5) * cellSize;
        const wz = (r - size / 2 + 0.5) * cellSize;
        wallPositions.push([wx, wz]);

        colliders.push(
          new THREE.Box3(
            new THREE.Vector3(wx - cellSize / 2, 0, wz - cellSize / 2),
            new THREE.Vector3(wx + cellSize / 2, wallHeight, wz + cellSize / 2)
          )
        );
      }
    }
  }

  const wallGeo = new THREE.BoxGeometry(cellSize, wallHeight, cellSize);
  const instancedWalls = new THREE.InstancedMesh(wallGeo, wallMat, wallPositions.length);
  wallPositions.forEach(([wx, wz], i) => {
    dummy.position.set(wx, wallHeight / 2, wz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    instancedWalls.setMatrixAt(i, dummy.matrix);
  });
  instancedWalls.instanceMatrix.needsUpdate = true;
  group.add(instancedWalls);

  // Dark room shadow shrouds (black ceiling/wall liners inside literal dark rooms so they look pitch-dark)
  const darkCells = openCells.filter((c) => c.isDark);
  if (darkCells.length > 0) {
    const darkShroudGeo = new THREE.BoxGeometry(cellSize * 0.98, wallHeight * 0.98, cellSize * 0.98);
    const darkShroudMat = new THREE.MeshBasicMaterial({
      color: 0x030304,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.92
    });
    const darkShrouds = new THREE.InstancedMesh(darkShroudGeo, darkShroudMat, darkCells.length);
    darkCells.forEach((cell, i) => {
      dummy.position.set(cell.x, wallHeight / 2, cell.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      darkShrouds.setMatrixAt(i, dummy.matrix);
    });
    darkShrouds.instanceMatrix.needsUpdate = true;
    group.add(darkShrouds);
  }

  // Shadowed corners that ramp up bass drone buzz when approached
  const shadowCorners = [];
  for (let i = 0; i < 24; i++) {
    const cell = openCells[Math.floor(rand() * openCells.length)];
    shadowCorners.push({ x: cell.x, z: cell.z, radius: 5.5 });
  }

  const interactables = [];

  // Flashlight item spawned in a lit maze cell
  const litCells = openCells.filter((c) => !c.isDark);
  const flashlightCell = litCells[Math.floor(rand() * litCells.length)];
  const flashlightPickup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.13, 0.55, 10),
    new THREE.MeshStandardMaterial({ color: 0x222629, emissive: 0x6b602c, emissiveIntensity: 0.55 })
  );
  flashlightPickup.rotation.z = Math.PI / 2;
  flashlightPickup.position.set(flashlightCell.x, 0.9, flashlightCell.z);

  let hasFlashlight = false;
  let flashlightOn = false;
  let flashlightOnTimer = 0;
  let flashlightCooldownTimer = 0;
  const MAX_FLASHLIGHT_ON = 45;
  const FLASHLIGHT_COOLDOWN = 30;

  flashlightPickup.userData.interact = {
    prompt: '[E / CLICK] Pick Up Flashlight (45s On / 30s Cool)',
    onTrigger: () => {
      if (hasFlashlight) return;
      hasFlashlight = true;
      flashlightPickup.visible = false;
      const idx = interactables.indexOf(flashlightPickup);
      if (idx !== -1) interactables.splice(idx, 1);
      audioEngine?.playChime?.();
      callbacks?.onToast?.('FLASHLIGHT ACQUIRED // Press [F] to toggle (45s max, 30s cooldown)');
    }
  };
  group.add(flashlightPickup);
  interactables.push(flashlightPickup);

  // Single Exit Door that randomly spawns and changes location periodically
  const exitDoor = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 3.1, 0.25),
    new THREE.MeshStandardMaterial({
      color: 0x4b3822,
      emissive: 0xffd166,
      emissiveIntensity: 0.45,
      roughness: 0.4
    })
  );
  exitDoor.userData.interact = {
    prompt: '[E / CLICK] Open Exit Threshold',
    onTrigger: () => {
      audioEngine?.playChime?.();
      callbacks?.onToast?.('YOU FOUND THE SHIFTING EXIT THRESHOLD.');
      callbacks?.onExitFound?.();
    }
  };
  group.add(exitDoor);
  interactables.push(exitDoor);

  let exitMoveTimer = 55 + rand() * 45;
  function relocateExitDoor(announce = false) {
    const candidate = openCells[Math.floor(rand() * openCells.length)];
    exitDoor.position.set(candidate.x, 1.55, candidate.z);
    exitDoor.rotation.y = rand() * Math.PI * 2;
    exitMoveTimer = 50 + rand() * 55;
    if (announce) {
      audioEngine?.playClick?.(390);
      callbacks?.onToast?.('THE EXIT DOOR HAS SHIFTED SOMEWHERE IN THE MAZE.');
    }
  }
  relocateExitDoor(false);

  const prevPos = new THREE.Vector3(camera.position.x, camera.position.y, camera.position.z);
  let stepDistAccum = 0;

  let nextWhisperIn = 240 + rand() * 120;
  let whisperRemaining = 0;
  let whisperTotal = 0;

  let darkExposureTimer = 0;
  const FAINT_LIMIT = 20.0;
  let wakeStaticTimer = 0;

  function isInDarkCell(px, pz) {
    const c = Math.floor(px / cellSize + size / 2);
    const r = Math.floor(pz / cellSize + size / 2);
    if (darkCellSet.has(cellKey(r, c))) return true;
    for (const z of darkZones) {
      if (Math.hypot(px - z.x, pz - z.z) <= z.radius * 0.78) return true;
    }
    return false;
  }

  function isInLightSource(px, pz) {
    if (hasFlashlight && flashlightOn) return true;
    for (const d of litDistantDoors) {
      if (Math.hypot(px - d.x, pz - d.z) <= d.radius) return true;
    }
    return false;
  }

  function getShadowCornerIntensity(px, pz) {
    let maxInt = 0;
    for (const sc of shadowCorners) {
      const dist = Math.hypot(px - sc.x, pz - sc.z);
      if (dist < sc.radius) {
        const factor = 1 - dist / sc.radius;
        if (factor > maxInt) maxInt = factor;
      }
    }
    return maxInt;
  }

  function triggerFaintAndRespawn() {
    darkExposureTimer = 0;
    whisperRemaining = 0;
    wakeStaticTimer = 2.6;
    audioEngine?.playFaintThud?.();

    const safeCell = litCells[Math.floor(rand() * litCells.length)];
    const spawnPos = { x: safeCell.x, z: safeCell.z, yaw: rand() * Math.PI * 2 };
    prevPos.set(spawnPos.x, 1.65, spawnPos.z);
    stepDistAccum = 0;

    callbacks?.onFaintRespawn?.(spawnPos);
    callbacks?.onToast?.('YOU PASSED OUT IN THE DARK... WAKING ON THE FLOOR.');
  }

  function toggleFlashlight() {
    if (!hasFlashlight) {
      callbacks?.onToast?.('NO FLASHLIGHT FOUND YET.');
      return;
    }
    if (flashlightCooldownTimer > 0) {
      callbacks?.onToast?.(`FLASHLIGHT COOLING DOWN (${Math.ceil(flashlightCooldownTimer)}s)`);
      return;
    }
    flashlightOn = !flashlightOn;
    audioEngine?.playClick?.(flashlightOn ? 880 : 460);
    callbacks?.onToast?.(
      flashlightOn
        ? `FLASHLIGHT ON (${Math.ceil(MAX_FLASHLIGHT_ON - flashlightOnTimer)}s left)`
        : 'FLASHLIGHT OFF'
    );
  }

  const pickSpawn = () => {
    const startCell = openCells.find((c) => c.r === 1 && c.c === 1) || litCells[0];
    prevPos.set(startCell.x, 1.65, startCell.z);
    return { x: startCell.x, z: startCell.z, yaw: 0 };
  };

  return {
    spawn: pickSpawn(),
    colliders,
    interactables,
    toggleFlashlight,
    update(elapsed, dt = 0.016) {
      const px = camera.position.x;
      const pz = camera.position.z;

      const moved = Math.hypot(px - prevPos.x, pz - prevPos.z);
      if (moved < 15) {
        stepDistAccum += moved;
      }
      prevPos.set(px, camera.position.y, pz);

      if (stepDistAccum >= 1.85) {
        stepDistAccum = 0;
        audioEngine?.playSquelchStep?.(0.85 + rand() * 0.3);
      }

      if (flashlightOn) {
        flashlightOnTimer += dt;
        flashlight.intensity = 6.5;
        if (flashlightOnTimer >= MAX_FLASHLIGHT_ON) {
          flashlightOn = false;
          flashlightOnTimer = 0;
          flashlightCooldownTimer = FLASHLIGHT_COOLDOWN;
          flashlight.intensity = 0;
          audioEngine?.playClick?.(260);
          callbacks?.onToast?.('FLASHLIGHT OVERHEATED // COOLING FOR 30s');
        }
      } else {
        flashlight.intensity = 0;
        if (flashlightCooldownTimer > 0) {
          flashlightCooldownTimer = Math.max(0, flashlightCooldownTimer - dt);
        }
      }

      exitMoveTimer -= dt;
      if (exitMoveTimer <= 0) {
        relocateExitDoor(true);
      }
      exitDoor.position.y = 1.55 + Math.sin(elapsed * 2.0) * 0.05;

      if (whisperRemaining <= 0) {
        nextWhisperIn -= dt;
        if (nextWhisperIn <= 0) {
          whisperTotal = 5 + rand() * 5;
          whisperRemaining = whisperTotal;
          nextWhisperIn = 240 + rand() * 120;
        }
      } else {
        whisperRemaining = Math.max(0, whisperRemaining - dt);
      }

      const insideDarkGeometry = isInDarkCell(px, pz);
      const hasLight = isInLightSource(px, pz);
      const inUnlitDarkness = insideDarkGeometry && !hasLight;

      // Dynamically drop office lighting to pitch-black when stepping into a dark room/corridor
      const targetHemi = insideDarkGeometry ? (hasLight ? 0.25 : 0.03) : 1.55;
      const targetDir = insideDarkGeometry ? 0.0 : 0.65;
      const targetBg = insideDarkGeometry ? DARK_BG : LIT_BG;

      hemiLight.intensity += (targetHemi - hemiLight.intensity) * Math.min(1, dt * 8);
      overheadDir.intensity += (targetDir - overheadDir.intensity) * Math.min(1, dt * 8);
      scene.background.lerp(targetBg, Math.min(1, dt * 8));
      scene.fog.color.copy(scene.background);
      scene.fog.density += ((insideDarkGeometry ? 0.075 : 0.032) - scene.fog.density) * Math.min(1, dt * 8);

      const shadowLevel = getShadowCornerIntensity(px, pz);
      audioEngine?.setShadowDrone?.(shadowLevel);

      let whisperEnvelope = 0;
      if (whisperRemaining > 0) {
        const progress = 1 - whisperRemaining / whisperTotal;
        whisperEnvelope = Math.sin(Math.min(1, progress) * Math.PI);
      }

      let shakeAmp = 0;
      if (inUnlitDarkness) {
        darkExposureTimer += dt;
        audioEngine?.setWhisperLevel?.(Math.max(whisperEnvelope, 0.6), true);
        shakeAmp = 0.015 + Math.min(0.038, (darkExposureTimer / FAINT_LIMIT) * 0.032);

        if (darkExposureTimer >= FAINT_LIMIT) {
          triggerFaintAndRespawn();
        }
      } else {
        darkExposureTimer = Math.max(0, darkExposureTimer - dt * 2.5);
        audioEngine?.setWhisperLevel?.(whisperEnvelope, false);
        if (whisperEnvelope > 0.1) {
          shakeAmp = whisperEnvelope * 0.004;
        }
      }

      if (wakeStaticTimer > 0) {
        wakeStaticTimer = Math.max(0, wakeStaticTimer - dt);
      }

      if (shakeAmp > 0) {
        camera.position.x += (Math.random() - 0.5) * shakeAmp;
        camera.position.y += (Math.random() - 0.5) * shakeAmp;
      }

      callbacks?.onHudStatus?.({
        hasFlashlight,
        flashlightOn,
        flashlightLeft: Math.max(0, MAX_FLASHLIGHT_ON - flashlightOnTimer),
        flashlightCooldown: flashlightCooldownTimer,
        inDark: inUnlitDarkness,
        darkTimerLeft: inUnlitDarkness ? Math.max(0, FAINT_LIMIT - darkExposureTimer) : null,
        knockStatic: wakeStaticTimer > 0
      });
    },
    dispose() {
      camera.remove(flashlight);
      camera.remove(flashlightTarget);
      group.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      scene.remove(group);
    }
  };
}
