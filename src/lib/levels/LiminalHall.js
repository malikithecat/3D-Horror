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

function getActPalette(actIndex) {
  switch (actIndex) {
    case 1: // Act II: Vaporwave / Synthwave non-Euclidean dreamscape
      return {
        bg: 0x1a102b,
        fog: 0x24143d,
        hemiSky: 0xff77e9,
        hemiGround: 0x2de2e6,
        wall: 0x2f1b4e,
        trim: 0x6c3fb5,
        floor: 0x140d24,
        accent: 0x00f5d4,
        door: 0xff2a85
      };
    case 2: // Act III: Vast plains / megastructure / sub-levels
      return {
        bg: 0x4b5861,
        fog: 0x677680,
        hemiSky: 0xd8e2dc,
        hemiGround: 0x3a4042,
        wall: 0x5c666d,
        trim: 0x3c444a,
        floor: 0x464f54,
        accent: 0xf4a261,
        door: 0xe76f51
      };
    case 3: // Act IV: 3:14 AM collapse & time loop
      return {
        bg: 0x09090b,
        fog: 0x120c0e,
        hemiSky: 0x8d5b4c,
        hemiGround: 0x141214,
        wall: 0x26211d,
        trim: 0x171412,
        floor: 0x181513,
        accent: 0xd93829,
        door: 0xf2c14e
      };
    case 0:
    default: // Act I: Yellowrooms maze
      return {
        bg: 0xd8c784,
        fog: 0xd8c784,
        hemiSky: 0xfff4c2,
        hemiGround: 0x8d7e45,
        wall: 0xe5d592,
        trim: 0xb8a55c,
        floor: 0xc9b874,
        accent: 0x56b8be,
        door: 0x6e5a3b
      };
  }
}

// Non-Euclidean room mapping: creates loops, turn warps, and odd shortcuts
function resolveNonEuclideanTarget(roomIndex, exitSlot, actIndex) {
  // Every 6th room progression has a puzzle gate to advance deeper into the act
  const isGateRoom = roomIndex > 0 && roomIndex % 6 === 5;

  // Non-Euclidean twist: taking the "loop" door or every 4th turn warps room index or yaw
  if (exitSlot === 'loop') {
    const loopedRoom = roomIndex >= 2 ? roomIndex - 2 : roomIndex;
    return {
      targetRoom: loopedRoom,
      yawTwist: Math.PI * 0.5, // +90 deg disorienting turn shift
      label: 'NON-EUCLIDEAN LOOP'
    };
  }

  if (exitSlot === 'twist') {
    const jump = ((roomIndex * 3 + actIndex + 2) % 5) + 1;
    return {
      targetRoom: roomIndex + jump,
      yawTwist: -Math.PI * 0.5,
      label: 'SPATIAL FOLD'
    };
  }

  return {
    targetRoom: roomIndex + 1,
    yawTwist: isGateRoom ? 0 : ((roomIndex % 2 === 0) ? 0 : Math.PI * 0.25),
    label: 'FORWARD THRESHOLD'
  };
}

export function buildActChunk(scene, audioEngine, streamer, chunkIndex, actIndex, seed, callbacks) {
  const rand = mulberry32(seed);
  const pal = getActPalette(actIndex);
  const group = new THREE.Group();

  // Place each logical maze room cleanly in its own non-overlapping cell so adjacent tubes don't show raw open ends
  const cellSpacing = 28;
  const col = chunkIndex % 4;
  const row = Math.floor(chunkIndex / 4);
  const xOffset = (col - 1.5) * cellSpacing;
  const zOffset = -row * cellSpacing;
  group.position.set(xOffset, 0, zOffset);

  if (chunkIndex === streamer.currentChunkIndex) {
    scene.background = new THREE.Color(pal.bg);
    scene.fog = new THREE.FogExp2(pal.fog, actIndex === 2 ? 0.018 : 0.036);
  }

  const hemi = new THREE.HemisphereLight(pal.hemiSky, pal.hemiGround, 1.12);
  hemi.userData = { noCull: true };
  group.add(hemi);

  const wallMat = new THREE.MeshStandardMaterial({ color: pal.wall, roughness: 0.68 });
  const trimMat = new THREE.MeshStandardMaterial({ color: pal.trim, roughness: 0.55 });
  const floorMat = new THREE.MeshStandardMaterial({
    color: pal.floor,
    roughness: actIndex === 1 ? 0.25 : 0.62
  });

  const colliders = [];
  const interactables = [];

  const roomWidth = 14;
  const roomDepth = 14;
  const roomHeight = 6.2;
  const doorW = 2.2;
  const doorH = 3.2;

  const addBox = (w, h, d, lx, ly, lz, mat = wallMat, solid = true) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(lx, ly, lz);
    group.add(mesh);
    if (solid) {
      colliders.push(new THREE.Box3().setFromObject(mesh));
    }
    return mesh;
  };

  // Builds a wall along Z (north/south) with an optional centered doorway opening
  const addNorthSouthWallWithDoor = (zPos, hasDoor) => {
    if (!hasDoor) {
      addBox(roomWidth, roomHeight, 0.6, 0, roomHeight / 2, zPos, wallMat, true);
      return;
    }
    const sideW = (roomWidth - doorW) / 2;
    addBox(sideW, roomHeight, 0.6, -(doorW / 2 + sideW / 2), roomHeight / 2, zPos, wallMat, true);
    addBox(sideW, roomHeight, 0.6, doorW / 2 + sideW / 2, roomHeight / 2, zPos, wallMat, true);
    const headerH = roomHeight - doorH;
    addBox(doorW, headerH, 0.6, 0, doorH + headerH / 2, zPos, wallMat, true);
    // Doorframe posts
    addBox(0.18, doorH, 0.72, -doorW / 2, doorH / 2, zPos, trimMat, true);
    addBox(0.18, doorH, 0.72, doorW / 2, doorH / 2, zPos, trimMat, true);
  };

  // Builds a wall along X (west/east) with an optional centered doorway opening
  const addEastWestWallWithDoor = (xPos, hasDoor) => {
    if (!hasDoor) {
      addBox(0.6, roomHeight, roomDepth, xPos, roomHeight / 2, 0, wallMat, true);
      return;
    }
    const sideD = (roomDepth - doorW) / 2;
    addBox(0.6, roomHeight, sideD, xPos, roomHeight / 2, -(doorW / 2 + sideD / 2), wallMat, true);
    addBox(0.6, roomHeight, sideD, xPos, roomHeight / 2, doorW / 2 + sideD / 2, wallMat, true);
    const headerH = roomHeight - doorH;
    addBox(0.6, headerH, doorW, xPos, doorH + headerH / 2, 0, wallMat, true);
    addBox(0.72, doorH, 0.18, xPos, doorH / 2, -doorW / 2, trimMat, true);
    addBox(0.72, doorH, 0.18, xPos, doorH / 2, doorW / 2, trimMat, true);
  };

  // Enclosed floor & ceiling (no open tube cross-sections)
  addBox(roomWidth, 0.4, roomDepth, 0, -0.2, 0, floorMat, false);
  addBox(roomWidth, 0.4, roomDepth, 0, roomHeight + 0.2, 0, trimMat, false);

  const halfW = roomWidth / 2;
  const halfD = roomDepth / 2;

  // Maze walls: North door leads forward/deep, West & East doors create non-Euclidean branches/loops
  addNorthSouthWallWithDoor(-halfD, true); // North doorway
  addNorthSouthWallWithDoor(halfD, chunkIndex > 0); // South entry doorway after room 0
  addEastWestWallWithDoor(-halfW, true); // West doorway (non-Euclidean loop)
  addEastWestWallWithDoor(halfW, chunkIndex % 2 === 0); // East doorway (spatial fold)

  // Internal maze partitions / pillars to break up sightlines
  const partitionCount = 2 + Math.floor(rand() * 2);
  for (let i = 0; i < partitionCount; i++) {
    const px = (rand() - 0.5) * 7.5;
    const pz = (rand() - 0.5) * 7.5;
    if (Math.hypot(px, pz - 4.5) > 2.2) {
      addBox(0.75, roomHeight - 0.3, 0.75, px, (roomHeight - 0.3) / 2, pz, wallMat, true);
    }
  }

  // Optional note in select rooms (every 4th room)
  if (chunkIndex % 4 === 0) {
    addBox(1.2, 0.85, 0.8, 3.8, 0.425, 3.5, trimMat, true);
    const note = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.04, 0.55),
      new THREE.MeshStandardMaterial({ color: 0xf7f0da, emissive: 0x2b2416, emissiveIntensity: 0.25 })
    );
    note.position.set(3.8, 0.87, 3.5);
    note.userData.interact = {
      prompt: '[E / CLICK] Read Pencil Note',
      onTrigger: () => {
        audioEngine?.playClick(540);
        callbacks?.onShowNote?.({
          title: `SCRAP PAPER // ${streamer.getActTitle(actIndex)}`,
          body:
            actIndex === 0
              ? 'Four right turns do not bring you back to the same corner here. Some doors loop backward while the wall markings shift.'
              : actIndex === 1
                ? 'The neon geometry folds when you turn your back. Check both side doors—one loops, one skips ahead.'
                : actIndex === 2
                  ? 'Vast horizons outside, cramped rooms inside. Keep moving through the thresholds until the stairs go down.'
                  : '03:14 AM keeps repeating. Listen for the hum and watch which door actually moves you forward.'
        });
      }
    };
    group.add(note);
    interactables.push(note);
  }

  // Progression lock only every 6th room so players aren't stopped at every single door
  const needsLock = chunkIndex > 0 && chunkIndex % 6 === 5;
  const lockId = `lock_${actIndex}_${chunkIndex}`;
  let isUnlocked = !needsLock || streamer.isPuzzleSolved(lockId);

  let tunerOrb = null;
  if (needsLock) {
    addBox(0.85, 1.0, 0.85, -3.8, 0.5, -3.5, trimMat, true);
    const orbMat = new THREE.MeshStandardMaterial({
      color: isUnlocked ? pal.accent : 0xc2b280,
      emissive: isUnlocked ? pal.accent : 0x332200,
      emissiveIntensity: isUnlocked ? 0.85 : 0.25
    });
    tunerOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), orbMat);
    tunerOrb.position.set(-3.8, 1.45, -3.5);
    tunerOrb.userData.interact = {
      prompt: isUnlocked ? '[E / CLICK] Resonator Tuned' : '[E / CLICK] Tune Door Resonator',
      onTrigger: () => {
        isUnlocked = true;
        streamer.markPuzzleSolved(lockId);
        audioEngine?.playChime?.() || audioEngine?.playClick(760);
        orbMat.color.setHex(pal.accent);
        orbMat.emissive.setHex(pal.accent);
        orbMat.emissiveIntensity = 0.9;
        tunerOrb.userData.interact.prompt = '[E / CLICK] Resonator Tuned';
        callbacks?.onToast?.('Resonator aligned. The north threshold responds.');
      }
    };
    group.add(tunerOrb);
    interactables.push(tunerOrb);
  }

  const createDoorMesh = (lx, ly, lz, rotY, slotName, promptText) => {
    const doorMat = new THREE.MeshStandardMaterial({
      color: pal.door,
      roughness: 0.55
    });
    const door = new THREE.Mesh(new THREE.BoxGeometry(doorW - 0.22, doorH - 0.1, 0.16), doorMat);
    door.position.set(lx, ly, lz);
    door.rotation.y = rotY;
    door.userData.interact = {
      prompt: promptText,
      onTrigger: () => {
        if (slotName === 'forward' && !isUnlocked) {
          audioEngine?.playClick(240);
          callbacks?.onToast?.('This threshold is locked. Tune the room resonator first.');
          return;
        }
        const route = resolveNonEuclideanTarget(chunkIndex, slotName, actIndex);
        audioEngine?.playClick(620);
        callbacks?.onToast?.(`${route.label} // ROOM ${String(route.targetRoom + 1).padStart(3, '0')}`);
        callbacks?.onAdvanceChunk?.(route.targetRoom, route.yawTwist);
      }
    };
    group.add(door);
    interactables.push(door);
    return door;
  };

  // North door (forward progression)
  createDoorMesh(0, doorH / 2, -halfD, 0, 'forward', '[E / CLICK] North Door');
  // West door (non-Euclidean loop)
  createDoorMesh(-halfW, doorH / 2, 0, Math.PI / 2, 'loop', '[E / CLICK] West Door');
  // East door (non-Euclidean spatial fold) on even rooms
  if (chunkIndex % 2 === 0) {
    createDoorMesh(halfW, doorH / 2, 0, -Math.PI / 2, 'twist', '[E / CLICK] East Door');
  }

  return {
    index: chunkIndex,
    act: actIndex,
    group,
    spawn: { x: xOffset, z: zOffset + 4.8, yaw: 0 },
    colliders,
    interactables,
    update(elapsed) {
      if (tunerOrb) {
        tunerOrb.rotation.y = elapsed * 1.4;
        tunerOrb.position.y = 1.45 + Math.sin(elapsed * 2.2) * 0.06;
      }
    },
    dispose() {
      group.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }
  };
}
