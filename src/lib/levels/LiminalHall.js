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
    case 1: // Act II: Vaporwave / Synthwave dreamscape
      return {
        bg: 0x1a102b,
        fog: 0x24143d,
        hemiSky: 0xff77e9,
        hemiGround: 0x2de2e6,
        wall: 0x2f1b4e,
        accent: 0x00f5d4,
        door: 0xff2a85
      };
    case 2: // Act III: Vast horizon / megastructure / sub-levels
      return {
        bg: 0x4b5861,
        fog: 0x677680,
        hemiSky: 0xd8e2dc,
        hemiGround: 0x3a4042,
        wall: 0x5c666d,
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
        accent: 0xd93829,
        door: 0xf2c14e
      };
    case 0:
    default: // Act I: Yellow halls & liminal corridor
      return {
        bg: 0xd6c78c,
        fog: 0xd6c78c,
        hemiSky: 0xfff3c4,
        hemiGround: 0x8f824e,
        wall: 0xe3d498,
        accent: 0x6ec6ca,
        door: 0x5c4d3c
      };
  }
}

export function buildActChunk(scene, audioEngine, streamer, chunkIndex, actIndex, seed, callbacks) {
  const rand = mulberry32(seed);
  const pal = getActPalette(actIndex);
  const group = new THREE.Group();
  const zOffset = -chunkIndex * 18;
  group.position.set(0, 0, zOffset);

  if (chunkIndex === streamer.currentChunkIndex) {
    scene.background = new THREE.Color(pal.bg);
    scene.fog = new THREE.FogExp2(pal.fog, actIndex === 2 ? 0.018 : 0.035);
  }

  const hemi = new THREE.HemisphereLight(pal.hemiSky, pal.hemiGround, 1.1);
  hemi.userData = { noCull: true };
  group.add(hemi);

  const wallMat = new THREE.MeshStandardMaterial({ color: pal.wall, roughness: 0.65 });
  const floorMat = new THREE.MeshStandardMaterial({
    color: actIndex === 1 ? 0x140d24 : 0xc8ba82,
    roughness: actIndex === 1 ? 0.25 : 0.6
  });

  const colliders = [];
  const interactables = [];

  const addBox = (w, h, d, lx, ly, lz, mat = wallMat, solid = true) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(lx, ly, lz);
    group.add(mesh);
    if (solid) {
      const box = new THREE.Box3().setFromObject(mesh);
      colliders.push(box);
    }
    return mesh;
  };

  // Corridor floor, ceiling, and side walls
  addBox(12, 0.4, 18, 0, -0.2, 0, floorMat, false);
  addBox(12, 0.4, 18, 0, 6.2, 0, wallMat, false);
  addBox(0.6, 6.2, 18, -6, 3.1, 0, wallMat, true);
  addBox(0.6, 6.2, 18, 6, 3.1, 0, wallMat, true);

  // Seeded pillars / partitions for environmental puzzles & sightlines
  const pillarCount = 2 + Math.floor(rand() * 3);
  for (let i = 0; i < pillarCount; i++) {
    const px = (rand() > 0.5 ? 1 : -1) * (2.2 + rand() * 1.8);
    const pz = -4 + i * 3.6;
    addBox(0.8, 6.0, 0.8, px, 3.0, pz, wallMat, true);
  }

  // Optional tape log / note inside every 3rd chunk
  if (chunkIndex % 3 === 1) {
    const note = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.05, 0.55),
      new THREE.MeshStandardMaterial({ color: 0xf4ecd8, emissive: 0x2b2416, emissiveIntensity: 0.3 })
    );
    note.position.set(2.5, 0.9, 2.0);
    addBox(1.1, 0.85, 0.8, 2.5, 0.425, 2.0, wallMat, true);

    const noteId = `note_${actIndex}_${chunkIndex}`;
    note.userData.interact = {
      prompt: '[E / CLICK] Inspect Tape Log',
      onTrigger: () => {
        audioEngine?.playClick(520);
        streamer.markPuzzleSolved(noteId);
        callbacks?.onShowNote?.({
          title: `LOG // ${streamer.getActTitle(actIndex)} — SECTOR ${chunkIndex + 1}`,
          body:
            actIndex === 0
              ? 'Fluorescent hum stays constant at 60 Hz even when the fixtures are dark. Keep moving north through the markers.'
              : actIndex === 1
                ? 'Angles here bend back on themselves. Trust the door threshold rather than the horizon.'
                : actIndex === 2
                  ? 'The towers above cast shadows that do not match the sun. Lower levels grow colder and narrower.'
                  : 'Tape counter reads 03:14:00. Do not stop walking if the hallway starts repeating.'
        });
      }
    };
    group.add(note);
    interactables.push(note);
  }

  // Relay switch every 2nd chunk that unlocks the forward passage
  const puzzleId = `relay_${actIndex}_${chunkIndex}`;
  let unlocked = streamer.isPuzzleSolved(puzzleId);

  const switchMat = new THREE.MeshStandardMaterial({
    color: unlocked ? pal.accent : 0x888888,
    emissive: unlocked ? pal.accent : 0x222222,
    emissiveIntensity: unlocked ? 0.8 : 0.2
  });
  const relayNode = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), switchMat);
  relayNode.position.set(-2.5, 1.4, -3.5);
  addBox(0.8, 1.0, 0.8, -2.5, 0.5, -3.5, wallMat, true);

  const exitDoor = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 3.2, 0.25),
    new THREE.MeshStandardMaterial({
      color: pal.door,
      emissive: unlocked ? pal.accent : 0x000000,
      emissiveIntensity: unlocked ? 0.35 : 0
    })
  );
  exitDoor.position.set(0, 1.6, -8.7);

  const updateDoorPrompt = () => {
    exitDoor.userData.interact.prompt = unlocked
      ? '[E / CLICK] Advance Through Threshold'
      : '[E / CLICK] Locked — Engage Relay Switch';
  };

  relayNode.userData.interact = {
    prompt: unlocked ? '[E / CLICK] Relay Engaged' : '[E / CLICK] Engage Relay Switch',
    onTrigger: () => {
      unlocked = true;
      streamer.markPuzzleSolved(puzzleId);
      audioEngine?.playChime?.() || audioEngine?.playClick(780);
      switchMat.color.setHex(pal.accent);
      switchMat.emissive.setHex(pal.accent);
      switchMat.emissiveIntensity = 0.85;
      exitDoor.material.emissive.setHex(pal.accent);
      exitDoor.material.emissiveIntensity = 0.35;
      relayNode.userData.interact.prompt = '[E / CLICK] Relay Engaged';
      updateDoorPrompt();
      callbacks?.onToast?.('Relay locked in. Forward threshold unsealed.');
    }
  };
  group.add(relayNode);
  interactables.push(relayNode);

  exitDoor.userData.interact = {
    prompt: '',
    onTrigger: () => {
      if (!unlocked) {
        audioEngine?.playClick(240);
        callbacks?.onToast?.('Threshold sealed. Engage the nearby relay switch first.');
        return;
      }
      audioEngine?.playClick(640);
      callbacks?.onAdvanceChunk?.(chunkIndex + 1);
    }
  };
  updateDoorPrompt();
  group.add(exitDoor);
  interactables.push(exitDoor);

  return {
    index: chunkIndex,
    act: actIndex,
    group,
    spawn: { x: 0, z: zOffset + 7.2, yaw: 0 },
    colliders,
    interactables,
    update(elapsed) {
      relayNode.rotation.y = elapsed * 1.4 + chunkIndex;
      relayNode.position.y = 1.4 + Math.sin(elapsed * 2.2 + chunkIndex) * 0.06;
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
